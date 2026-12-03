// SPEDIRE A GRUPPI SENZA MANDARE DOPPIONI. 24/11/2026.
//
// Il titolare, dopo che la prima campagna si e' fermata al tetto
// giornaliero di Resend con 200 mail partite su 5.291: «nella pagina di
// invio dovrebbe esserci un filtro extra che si chiama "escludi quelle
// gia' spedite", in modo che non mando doppioni se dovessi sospendere e
// riprendere». E: «un tasto salva campagna, che non e' bozza… un'area in
// cui ci sono le campagne in corso, anche se stoppate, dove posso
// rientrare e terminare la spedizione se voglio dividere il pubblico a
// gruppi».
//
// Due cose da tenere distinte, ed e' il senso di queste prove:
//   * dentro la STESSA campagna il doppione era gia' impossibile (la
//     ri-preparazione salta chi c'e' gia', il lotto prende solo le righe
//     in coda). La pagina adesso lo DICE, perche' la paura era quella;
//   * fra campagne diverse no, e li' serve la spunta — che scrive nei
//     filtri della campagna, perche' la regola vive in
//     `crm_campagna_prepara` e non nel browser.
import { describe, it, expect } from "vitest";
import React from "react";
import { act } from "react";
import ComponiMail, { fraseEsclusi, ElencoCampagne, creaCampagnaDaTesto } from "../src/crm/ComponiMail.jsx";
import { monta, attendi, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

// quella su cui si LAVORA: pronta, i destinatari congelati, niente ancora
// partito. Una campagna «in invio» e' bloccata apposta — il testo non si
// cambia dopo che duecento persone l'hanno ricevuto — e la prova in fondo
// a questo file lo inchioda.
const CAMPAGNA = {
  id: "c1", nome: "Campagna del 24/11/2026", oggetto: "{nome}, ci tenevamo ad aggiornarti",
  corpo_html: "<p>Ciao {nome}</p>", stato: "pronta", inviate: 0, fallite: 0,
  totale_destinatari: 5291, filtri: { trattato_da: "Katia" }, creata_il: "2026-11-24T11:48:07Z",
};
const IN_CORSO = { ...CAMPAGNA, stato: "in_invio", inviate: 200 };
// jsdom non ha sempre i separatori di migliaia: si guarda il numero, non il punto
const cifra = (n) => new RegExp(String(n).replace(/(\d)(?=(\d{3})+$)/g, "$1\\.?"));

describe("il filtro «escludi quelle già spedite»", () => {
  it("la frase degli esclusi nomina chi ha già ricevuto un'altra campagna", () => {
    expect(fraseEsclusi({ gia_ricevute: 24 })).toBe("Fuori: 24 che hanno già ricevuto un'altra campagna.");
    expect(fraseEsclusi({ gia_ricevute: 0 })).toBe("Nessuno escluso.");
  });

  it("la spunta c'è, nasce SPENTA e dice che dentro questa campagna non serve", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const riquadro = contenitore.querySelector("[data-escludi-gia-spedite]");
    expect(riquadro).toBeTruthy();
    expect(riquadro.querySelector("input").checked).toBe(false);
    expect(riquadro.textContent).toContain("Escludi quelle già spedite");
    // la risposta alla paura vera: sospendere e riprendere non duplica
    expect(riquadro.textContent).toContain("riprendendo l’invio non riceve due volte");
  });

  it("se la campagna la porta già accesa, la spunta è accesa", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(
      <ComponiMail campagnaIniziale={{ ...CAMPAGNA, filtri: { trattato_da: "Katia", escludi_gia_spedite: true } }} />,
    );
    expect(contenitore.querySelector("[data-escludi-gia-spedite] input").checked).toBe(true);
  });

  it("accesa, finisce nei FILTRI della campagna: è là che la legge il database", async () => {
    const scritture = [];
    rispondiCon({
      intestazione_societa: {},
      crm_campagne: (corpo, url) => {
        if (corpo) scritture.push({ corpo, url });
        return [{ ...CAMPAGNA, filtri: { ...CAMPAGNA.filtri, escludi_gia_spedite: true } }];
      },
      crm_campagna_prepara: { inseriti: 5067, gia_ricevute: 24, contatti_filtrati: 5291 },
      crm_campagne_destinatari: [],
    });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    await clicca(contenitore.querySelector("[data-escludi-gia-spedite] input"));
    const tasti = [...contenitore.querySelectorAll("button")];
    await clicca(tasti.find((b) => /destinatari/i.test(b.textContent) && !/Cancella|Seleziona/i.test(b.textContent)));
    await attendi();
    const conFiltri = scritture.find((s) => s.corpo?.filtri);
    expect(conFiltri, "nessuna scrittura ha portato i filtri").toBeTruthy();
    expect(conFiltri.corpo.filtri.escludi_gia_spedite).toBe(true);
    // e i filtri di prima non si perdono per strada
    expect(conFiltri.corpo.filtri.trattato_da).toBe("Katia");
  });

  it("spenta, la chiave vale false e non resta scritta a metà", async () => {
    const scritture = [];
    rispondiCon({
      intestazione_societa: {},
      crm_campagne: (corpo) => { if (corpo) scritture.push(corpo); return [CAMPAGNA]; },
      crm_campagna_prepara: { inseriti: 5291 },
      crm_campagne_destinatari: [],
    });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const tasti = [...contenitore.querySelectorAll("button")];
    await clicca(tasti.find((b) => /^Salva campagna$/i.test(b.textContent)));
    await attendi();
    const conFiltri = scritture.find((c) => c.filtri);
    expect(conFiltri.filtri.escludi_gia_spedite).toBe(false);
  });
});

// UNA CAMPAGNA NATA DA «USA QUESTO TESTO» NON HA UN PUBBLICO, ed e'
// voluto. Ma allora «Prepara i destinatari» vuol dire TUTTO L'ARCHIVIO —
// 23.213 persone il 24/11/2026 — e succedeva senza dire niente, mentre
// chi lo premeva credeva di andare a scegliere i filtri. Il titolare:
// «quando vado a cliccare su prepara i destinatari non mi entra più nella
// schermata dove posso selezionare i filtri».
describe("senza filtri, «prepara» vuol dire tutti — e lo dice", () => {
  const COPIATA = { ...CAMPAGNA, id: "c9", stato: "bozza", totale_destinatari: 0, filtri: { escludi_gia_spedite: true } };

  it("il tasto si chiama «Prepara: TUTTI i contatti»", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={COPIATA} onSelezionaDestinatari={() => {}} />);
    const testi = [...contenitore.querySelectorAll("button")].map((b) => b.textContent.trim());
    expect(testi).toContain("Prepara: TUTTI i contatti");
    expect(testi).toContain("Scegli i destinatari");
  });

  it("con un pubblico scelto torna a chiamarsi «Prepara i destinatari»", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(
      <ComponiMail campagnaIniziale={{ ...COPIATA, filtri: { escludi_gia_spedite: true, trattato_da: "Katia" } }} onSelezionaDestinatari={() => {}} />,
    );
    const testi = [...contenitore.querySelectorAll("button")].map((b) => b.textContent.trim());
    expect(testi).toContain("Prepara i destinatari");
    expect(testi).not.toContain("Prepara: TUTTI i contatti");
  });

  it("premuto chiede conferma col numero, e col «no» non congela niente", async () => {
    const chiamate = [];
    rispondiCon({
      intestazione_societa: {},
      "rpc/crm_cerca_contatti": () => [{ totale: 24866 }],
      "rpc/crm_campagna_prepara": (corpo) => { chiamate.push(corpo); return { inseriti: 23213 }; },
      crm_campagne_destinatari: [],
    });
    let domanda = "";
    window.confirm = (t) => { domanda = t; return false; };
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={COPIATA} onSelezionaDestinatari={() => {}} />);
    await clicca([...contenitore.querySelectorAll("button")].find((b) => b.textContent.trim() === "Prepara: TUTTI i contatti"));
    await attendi();
    expect(domanda).toContain("24.866");
    expect(domanda).toContain("Scegli i destinatari");
    expect(chiamate.length, "ha congelato i destinatari nonostante il «no»").toBe(0);
    window.confirm = () => true;
  });

  it("«Scegli i destinatari» porta alla lista: è il gesto che si cercava", async () => {
    let portata = null;
    rispondiCon({ intestazione_societa: {}, crm_campagne: [COPIATA], crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={COPIATA} onSelezionaDestinatari={(c) => { portata = c.id; }} />);
    await clicca([...contenitore.querySelectorAll("button")].find((b) => b.textContent.trim() === "Scegli i destinatari"));
    await attendi();
    expect(portata).toBe("c9");
  });
});

describe("«Salva campagna», e l'area da cui si riprende", () => {
  it("il tasto non si chiama più «Salva bozza» e dice dove la si ritrova", async () => {
    rispondiCon({
      intestazione_societa: {},
      crm_campagne: (corpo) => (corpo ? [CAMPAGNA] : [CAMPAGNA]),
      crm_campagne_destinatari: [],
    });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const testi = [...contenitore.querySelectorAll("button")].map((b) => b.textContent);
    expect(testi).toContain("Salva campagna");
    expect(testi.join(" ")).not.toContain("Salva bozza");
    await clicca([...contenitore.querySelectorAll("button")].find((b) => /^Salva campagna$/.test(b.textContent)));
    await attendi();
    expect(contenitore.textContent).toContain("La ritrovi in «Campagne»");
  });

  it("e dalla composizione si va alle Campagne con un tasto", async () => {
    let aperto = false;
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={IN_CORSO} onApriCampagne={() => { aperto = true; }} />);
    const tasto = [...contenitore.querySelectorAll("button")].find((b) => b.textContent === "Campagne");
    expect(tasto, "il tasto per l'area delle campagne non c'è").toBeTruthy();
    await clicca(tasto);
    expect(aperto).toBe(true);
  });
});

describe("una campagna in invio: il testo SI riscrive, il pubblico no", () => {
  // IL 24/11/2026 QUESTA PROVA DICEVA IL CONTRARIO, e la regola era
  // giusta per il motivo scritto allora: duecento persone hanno gia'
  // ricevuto QUEL testo, e cambiarlo a meta' vuol dire due mail diverse
  // spedite con lo stesso nome.
  //
  // Il 03/12/2026 il titolare, con 4.508 mail ancora in coda: «se
  // volessi cambiare una parte del testo prima di fare "riprendi
  // l'invio", per favore mi attivi la possibilita' di scrivere nel
  // messaggio: perche' non me lo fa fare». La ragione di prima resta
  // vera, ma il rimedio non e' tenere la porta chiusa: e' ARCHIVIARE il
  // testo di prima (`crm_campagna_cambia_testo`), cosi' dopo si sa
  // ancora chi ha ricevuto cosa.
  it("il testo si corregge, e la pagina dice cosa vuol dire", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [], crm_campagne_riepilogo: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={IN_CORSO} onApriCampagne={() => {}} />);
    await attendi();
    const testi = [...contenitore.querySelectorAll("button")].map((b) => b.textContent);
    expect(testi).toContain("Salva campagna");
    expect(contenitore.querySelector("[data-oggetto]").disabled).toBe(false);
    // e lo DICE, invece di lasciarlo scoprire dopo
    const avviso = contenitore.querySelector("[data-testo-in-invio]");
    expect(avviso, "manca la riga che spiega cosa succede").toBeTruthy();
    expect(avviso.textContent).toContain("il testo si può ancora correggere");
    expect(avviso.textContent).toContain("archiviato sulla campagna");
  });

  it("salvando, il testo passa dalla funzione che ARCHIVIA quello di prima", async () => {
    // un update normale su `crm_campagne` lascerebbe una campagna sola
    // con due contenuti e nessun modo di sapere chi ha ricevuto cosa:
    // e' esattamente il guasto che il blocco del 24/11 evitava
    const chiamate = [];
    rispondiCon({
      intestazione_societa: {}, crm_campagne_destinatari: [],
      crm_campagne_riepilogo: [{ campagna_id: IN_CORSO.id, in_coda: 4508, destinatari: 4609 }],
      "rpc/crm_campagna_cambia_testo": (corpo) => { chiamate.push(corpo); return { ok: true, gia_partite: 101, versioni: 1 }; },
      crm_campagne: [{ ...IN_CORSO, oggetto: "Oggetto nuovo" }],
    });
    window.confirm = () => true;
    const { nodo: contenitore, ...p } = await monta(<ComponiMail campagnaIniziale={IN_CORSO} onApriCampagne={() => {}} />);
    await attendi();
    // la riga dice i numeri veri, presi dal riepilogo del database
    expect(contenitore.querySelector("[data-testo-in-invio]").textContent).toMatch(cifra(4508));
    const campo = contenitore.querySelector("[data-oggetto]");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    await act(async () => { setter.call(campo, "Oggetto nuovo"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicca([...contenitore.querySelectorAll("button")].find((b) => b.textContent === "Salva campagna"));
    await attendi(120);
    expect(chiamate.length, "il salvataggio non e' passato da crm_campagna_cambia_testo").toBe(1);
    expect(chiamate[0].p_oggetto).toBe("Oggetto nuovo");
    expect(chiamate[0].p_campagna).toBe(IN_CORSO.id);
  });

  it("ma il PUBBLICO resta congelato: non si rifanno i destinatari", async () => {
    // cambiare il testo tocca chi deve ancora ricevere; rifare i
    // destinatari tocca chi ha gia' ricevuto, ed e' un'altra cosa
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [], crm_campagne_riepilogo: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={IN_CORSO} onApriCampagne={() => {}} />);
    await attendi();
    expect(contenitore.querySelector("[data-escludi-gia-spedite]")).toBeNull();
    const testi = [...contenitore.querySelectorAll("button")].map((b) => b.textContent);
    expect(testi).not.toContain("Scegli i destinatari");
    expect(testi.join(" ")).not.toContain("destinatari pronti");
    expect(testi).toContain("Campagne");
    expect(testi.join(" ")).toContain("Riprendi l'invio");
  });
});

describe("l'elenco delle campagne", () => {
  const DUE = [
    { ...CAMPAGNA, id: "c1" },
    { id: "c2", nome: "Campagna di ottobre", oggetto: "Bologna", stato: "inviata", inviate: 120, fallite: 0, totale_destinatari: 120, creata_il: "2026-10-30T20:23:23Z" },
  ];
  // dal 01/12/2026 i numeri arrivano da `v_email_consegne`: consegnate e
  // aperte stanno gia' insieme, e «non lo sappiamo» e' un esito a parte
  const RIEPILOGO = [
    { campagna_id: "c1", in_coda: 5091, consegnate: 40, aperte: 0, non_arrivate: 3, mai_partite: 0, in_viaggio: 157, non_lo_sappiamo: 0, destinatari: 5291 },
    { campagna_id: "c2", in_coda: 0, consegnate: 110, aperte: 10, non_arrivate: 0, mai_partite: 0, in_viaggio: 10, non_lo_sappiamo: 0, destinatari: 120 },
  ];

  it("mette in cima quelle DA FINIRE, con quante mail restano in coda", async () => {
    rispondiCon({ v_email_consegne: RIEPILOGO, crm_campagne: DUE });
    const { nodo: contenitore } = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi();
    const banda = contenitore.querySelector("[data-da-finire]");
    expect(banda, "la banda «Da finire» non c'è").toBeTruthy();
    expect(banda.textContent).toContain("una campagna");
    expect(banda.textContent).toMatch(cifra(5091));
    // la campagna da finire viene PRIMA di quella chiusa
    const ordine = [...contenitore.querySelectorAll("[data-campagna]")].map((n) => n.getAttribute("data-campagna"));
    expect(ordine).toEqual(["c1", "c2"]);
    expect(contenitore.querySelector('[data-campagna="c1"]').textContent).toContain("Riprendi");
    expect(contenitore.querySelector('[data-campagna="c2"]').textContent).not.toContain("Riprendi");
  });

  it("i numeri vengono dalla VISTA del database, non dalle righe (PostgREST ne serve mille)", async () => {
    const chiamate = [];
    rispondiCon({
      v_email_consegne: (corpo, url) => { chiamate.push(url); return RIEPILOGO; },
      crm_campagne_destinatari: (corpo, url) => { chiamate.push(url); return []; },
      crm_campagne: DUE,
    });
    const { nodo: contenitore } = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi();
    expect(chiamate.some((u) => u.includes("v_email_consegne"))).toBe(true);
    expect(chiamate.some((u) => u.includes("crm_campagne_destinatari"))).toBe(false);
    expect(contenitore.querySelector('[data-campagna="c1"]').textContent).toMatch(/5\.?091 ancora in coda/);
    expect(contenitore.querySelector('[data-campagna="c2"]').textContent).toContain("110 consegnate");
  });

  it("premere una riga apre quella campagna", async () => {
    let apertaId = null;
    rispondiCon({ v_email_consegne: RIEPILOGO, crm_campagne: DUE });
    const { nodo: contenitore } = await monta(<ElencoCampagne onApri={(c) => { apertaId = c.id; }} onChiudi={() => {}} />);
    await attendi();
    await clicca(contenitore.querySelector('[data-campagna="c1"]'));
    expect(apertaId).toBe("c1");
  });
});

// «USA QUESTO TESTO PER UNA CAMPAGNA NUOVA» (chiesto dal titolare lo
// stesso giorno: «nelle campagne già usate… nello storico delle
// campagne»). E' il gesto che rende praticabile lo spedire a gruppi: lo
// stesso testo a scaglioni diversi, senza riscriverlo e senza rimetterlo
// dentro una campagna gia' partita, che e' chiusa in scrittura apposta.
describe("«Usa questo testo» nello storico", () => {
  const SPEDITA = {
    id: "c2", nome: "Campagna di ottobre", oggetto: "Bologna, nuove date",
    corpo_html: "<p>Ciao {nome}</p>", stato: "inviata", inviate: 120, fallite: 0,
    totale_destinatari: 120, filtri: { trattato_da: "Katia" }, creata_il: "2026-10-30T20:23:23Z",
  };
  const VUOTA = { id: "c3", nome: "Mai scritta", oggetto: "", corpo_html: "", stato: "bozza", inviate: 0, fallite: 0, totale_destinatari: 0, creata_il: "2026-10-01T10:00:00Z" };

  it("copia SOLO oggetto e testo, nasce bozza e con l'esclusione accesa", async () => {
    const scritte = [];
    rispondiCon({
      "rest/v1/crm_campagne": (corpo) => {
        if (corpo) { scritte.push(corpo); return [{ id: "nuova", ...corpo }]; }
        return [];
      },
    });
    const nuova = await creaCampagnaDaTesto(SPEDITA, "Elena");
    expect(scritte.length).toBe(1);
    const scritta = scritte[0];
    expect(scritta.oggetto).toBe("Bologna, nuove date");
    expect(scritta.corpo_html).toBe("<p>Ciao {nome}</p>");
    expect(scritta.nome).toContain("Copia di");
    // il pubblico NON si porta dietro: il senso e' mandarla a un altro gruppo
    expect(scritta.filtri.trattato_da).toBeUndefined();
    expect(scritta.filtri.escludi_gia_spedite).toBe(true);
    // e non puo' partire niente per sbaglio: nessun destinatario, nessuno stato
    expect(scritta.totale_destinatari).toBeUndefined();
    expect(scritta.stato).toBeUndefined();
    expect(nuova.id).toBe("nuova");
  });

  it("se il database non scrive niente lo dice, invece di aprire una campagna che non esiste", async () => {
    rispondiCon({ "rest/v1/crm_campagne": () => null });
    await expect(creaCampagnaDaTesto(SPEDITA, "Elena")).rejects.toThrow(/non è stata scritta/);
  });

  it("il tasto c'è su una campagna con un testo, e non su una mai scritta", async () => {
    rispondiCon({ "rest/v1/v_email_consegne": [], "rest/v1/crm_campagne": [SPEDITA, VUOTA] });
    const { nodo: contenitore } = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} onUsaTesto={() => {}} />);
    await attendi();
    expect(contenitore.querySelector('[data-usa-testo="c2"]')).toBeTruthy();
    expect(contenitore.querySelector('[data-usa-testo="c3"]')).toBeNull();
  });

  it("premerlo chiede il testo di QUELLA campagna e non apre quella vecchia", async () => {
    let usata = null; let aperta = null;
    rispondiCon({ "rest/v1/crm_campagne_riepilogo": [], "rest/v1/crm_campagne": [SPEDITA] });
    const { nodo: contenitore } = await monta(
      <ElencoCampagne onApri={(c) => { aperta = c.id; }} onChiudi={() => {}} onUsaTesto={(c) => { usata = c.id; }} />,
    );
    await attendi();
    await clicca(contenitore.querySelector('[data-usa-testo="c2"]'));
    expect(usata).toBe("c2");
    // il tasto sta dentro una riga che si preme: senza fermare il tocco
    // si aprirebbe anche la campagna di prima
    expect(aperta).toBeNull();
  });

  it("c'è anche DENTRO la campagna aperta, dove il testo si ha davanti", async () => {
    let usata = null;
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={IN_CORSO} onUsaTesto={(c) => { usata = c.id; }} />);
    const tasto = [...contenitore.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usa questo testo");
    expect(tasto, "il tasto non c'è nella campagna aperta").toBeTruthy();
    await clicca(tasto);
    expect(usata).toBe("c1");
  });

  it("ma non su una campagna che si sta ancora scrivendo: lì il testo è quello", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo: contenitore } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} onUsaTesto={() => {}} />);
    const tasto = [...contenitore.querySelectorAll("button")].find((b) => b.textContent.trim() === "Usa questo testo");
    expect(tasto).toBeFalsy();
  });

  it("senza la prop il tasto non c'è: chi monta l'elenco decide se quel gesto esiste", async () => {
    rispondiCon({ "rest/v1/crm_campagne_riepilogo": [], "rest/v1/crm_campagne": [SPEDITA] });
    const { nodo: contenitore } = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi();
    expect(contenitore.querySelector("[data-usa-testo]")).toBeNull();
  });
});

describe("la guardia: la regola di chi entra fra i destinatari sta in SQL", () => {
  it("la migrazione esclude chi ha già ricevuto, e solo da ALTRE campagne", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const file = path.resolve(__dirname, "../supabase/migrations/20261124140000_campagne_escludi_gia_spedite_e_riepilogo.sql");
    const sql = fs.readFileSync(file, "utf8");
    expect(sql).toContain("escludi_gia_spedite");
    expect(sql).toContain("d.campagna_id <> p_campagna");
    // «fallita» NON conta come spedita: quella mail non e' arrivata
    const blocco = sql.slice(sql.indexOf("escludi_gia_spedite:"), sql.indexOf("delete from _cand x using"));
    expect(blocco).toContain("'inviata', 'consegnata', 'aperta'");
    expect(blocco).not.toContain("'fallita'");
  });

  it("e il browser non rifà quel conto per conto suo", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const sorgente = fs.readFileSync(path.resolve(__dirname, "../src/crm/ComponiMail.jsx"), "utf8");
    // la spunta scrive una chiave nei filtri: non filtra i destinatari qui
    expect(sorgente).toContain("escludi_gia_spedite: escludiGiaSpedite");
    expect(sorgente).not.toContain('select("campagna_id, stato")');   // la lettura che contava mille righe su 58.000
  });
});
