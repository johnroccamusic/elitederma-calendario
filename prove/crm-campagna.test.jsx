// COMPONI MAIL E DISISCRIZIONE (Fase 4 del CRM, 30/10/2026): la campagna
// si scrive al primo gesto che ne ha bisogno, i destinatari li congela il
// database, l'invio richiama la funzione finche' la coda e' vuota, e il
// link in fondo alla mail disiscrive a un tocco.
import { describe, it, expect } from "vitest";
import React from "react";
import { act } from "react";
import ComponiMail, { fraseEsclusi, nomeProposto, ElencoCampagne } from "../src/crm/ComponiMail.jsx";
import PaginaDisiscrizione from "../src/crm/PaginaDisiscrizione.jsx";
import { componiCampagna, htmlInTesto } from "../supabase/functions/_shared/email.js";
import { monta, attendi, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

function scrivi(input, valore) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, valore);
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
}

describe("componiCampagna", () => {
  it("riempie i segnaposti, protegge l'HTML e chiude con il piede fisso", () => {
    const m = componiCampagna({
      oggetto: "{nome}, novità a {comune}", corpoHtml: "<p>Ciao <b>{nome}</b></p>",
      valori: { nome: "Giulia <3", comune: "Roma" },
      societa: { nome: "ELITEDERMA Srl", indirizzo: "Via Terni 90/a, 00182 ROMA" },
      linkDisiscrizione: "https://app/?disiscrizione=abc",
    });
    expect(m.oggetto).toBe("Giulia <3, novità a Roma");
    expect(m.html).toContain("Ciao <b>Giulia &lt;3</b>");
    expect(m.html).toContain("Non voglio più ricevere queste mail");
    expect(m.html).toContain('href="https://app/?disiscrizione=abc"');
    expect(m.html).toContain("ELITEDERMA Srl");
    expect(m.testo).toContain("Ciao Giulia <3");
    expect(m.testo).toContain("Per non ricevere più queste mail: https://app/?disiscrizione=abc");
  });
  it("il testo semplice tiene i link e gli elenchi", () => {
    expect(htmlInTesto('<h2>Titolo</h2><ul><li>uno</li><li>due</li></ul><p>vai <a href="https://x.it">qui</a></p>')).toBe("Titolo\n• uno\n• due\nvai qui (https://x.it)");
  });
  it("le frasi di servizio", () => {
    expect(fraseEsclusi({ senza_email: 3, disiscritti: 1, doppioni_email: 2 })).toBe("Fuori: 3 senza email, 1 disiscritto, 2 con la stessa email di un altro.");
    expect(fraseEsclusi({})).toBe("Nessuno escluso.");
    expect(nomeProposto("Microblading · LAZIO")).toMatch(/^Microblading · LAZIO · \d{2}\/\d{2}\/\d{4}$/);
  });
});

describe("Componi mail", () => {
  it("prepara i destinatari creando la campagna dai filtri, poi spedisce a lotti finché la coda è vuota", async () => {
    const scritture = []; const rpc = []; const invii = [];
    let campagna = null;
    rispondiCon({
      "rest/v1/intestazione_societa": { nome: "ELITEDERMA Srl", indirizzo: "Via Terni 90/a, 00182 ROMA" },
      "rest/v1/crm_campagne?": (corpo, url) => {
        if (corpo && !campagna) { campagna = { id: "camp1", stato: "bozza", totale_destinatari: 0, inviate: 0, fallite: 0, ...corpo }; scritture.push({ tipo: "insert", corpo }); return campagna; }
        if (corpo) { campagna = { ...campagna, ...corpo }; scritture.push({ tipo: "update", corpo }); return campagna; }
        return campagna;
      },
      "rpc/crm_campagna_prepara": (corpo) => { rpc.push(corpo); campagna = { ...campagna, stato: "pronta", totale_destinatari: 230 }; return { inseriti: 230, contatti_filtrati: 240, senza_email: 7, disiscritti: 2, da_verificare: 1, rimbalzate_prima: 0, doppioni_email: 0 }; },
      "functions/v1/crm-campagna-invia": (corpo) => {
        invii.push(corpo);
        const restanti = Math.max(0, 230 - invii.length * 100);
        campagna = { ...campagna, stato: restanti ? "in_invio" : "inviata", inviate: 230 - restanti };
        return { ok: true, inviate: Math.min(100, 230 - (invii.length - 1) * 100), fallite: 0, restanti, stato: restanti ? "in_invio" : "inviata" };
      },
    });
    const p = await monta(<ComponiMail filtri={{ regione: "LAZIO", corso: "Microblading" }} riassunto="Microblading · LAZIO" totale={240} utente="Elena" onChiudi={() => {}} />);
    await attendi(150);
    expect(p.testo()).toContain("Destinatari dai filtri: Microblading · LAZIO");
    await act(async () => { scrivi(p.nodo.querySelector("[data-oggetto]"), "{nome}, a novembre Microblading a {comune}"); });
    // l'anteprima usa un nome di prova e la stessa funzione del server
    expect(p.nodo.querySelector("[data-anteprima-oggetto]").textContent).toBe("Giulia, a novembre Microblading a Roma");
    expect(p.nodo.querySelector("[data-anteprima]").innerHTML).toContain("Non voglio più ricevere queste mail");

    await clicca(p.tasto("Prepara i destinatari"));
    await attendi(200);
    expect(scritture[0].tipo).toBe("insert");
    expect(scritture[0].corpo).toMatchObject({ filtri: { regione: "LAZIO", corso: "Microblading" }, riassunto_filtri: "Microblading · LAZIO", creata_da: "Elena", oggetto: "{nome}, a novembre Microblading a {comune}" });
    expect(rpc[0]).toEqual({ p_campagna: "camp1" });
    expect(p.testo()).toContain("Destinatari pronti: 230. Fuori: 7 senza email, 2 disiscritti, 1 da verificare.");

    await clicca(p.tasto("Invia a 230"));
    await attendi(400);
    expect(invii.length).toBe(3);
    expect(invii[0]).toEqual({ campagna_id: "camp1", lotto: 100 });
    expect(p.testo()).toContain("Spedite 230 mail");
    await p.smonta();
  });

  it("un rifiuto temporaneo di Resend (429) non segna nessuno come fallito: si aspetta e si riprova", async () => {
    const invii = [];
    let campagna = null;
    rispondiCon({
      "rest/v1/intestazione_societa": { nome: "ELITEDERMA Srl", indirizzo: "Via Terni 90/a, 00182 ROMA" },
      "rest/v1/crm_campagne?": (corpo) => {
        if (corpo && !campagna) { campagna = { id: "camp1", stato: "bozza", totale_destinatari: 0, inviate: 0, fallite: 0, ...corpo }; return campagna; }
        if (corpo) { campagna = { ...campagna, ...corpo }; return campagna; }
        return campagna;
      },
      "rpc/crm_campagna_prepara": () => { campagna = { ...campagna, stato: "pronta", totale_destinatari: 50 }; return { inseriti: 50, contatti_filtrati: 50, senza_email: 0, disiscritti: 0, da_verificare: 0 }; },
      "functions/v1/crm-campagna-invia": () => {
        invii.push(1);
        if (invii.length === 1) return { ok: false, temporaneo: true, riprova_tra: 0.05, restanti: 50, stato: "in_invio", errore: "Resend 429: troppe richieste" };
        return { ok: true, inviate: 50, fallite: 0, restanti: 0, stato: "inviata" };
      },
    });
    const p = await monta(<ComponiMail filtri={{ regione: "LAZIO" }} riassunto="LAZIO" totale={50} utente="Elena" onChiudi={() => {}} />);
    await attendi(150);
    await act(async () => { scrivi(p.nodo.querySelector("[data-oggetto]"), "Ciao {nome}"); });
    await clicca(p.tasto("Prepara i destinatari"));
    await attendi(200);
    await clicca(p.tasto("Invia a 50"));
    await attendi(500);
    expect(invii.length).toBe(2);
    expect(p.testo()).toContain("Spedite 50 mail");
    expect(p.testo()).not.toContain("non riuscite");
    await p.smonta();
  });

  it("l'elenco delle campagne mostra stato e conteggi", async () => {
    rispondiCon({
      "rest/v1/crm_campagne?": [{ id: "c1", nome: "Microblading · LAZIO · 30/10/2026", oggetto: "Ciao", stato: "inviata", totale_destinatari: 230, inviate: 228, fallite: 2, creata_il: "2026-10-30T10:00:00Z", creata_da: "Elena" }],
      // dal 24/11/2026 i conteggi li fa il database: leggendo le righe,
      // PostgREST ne serviva mille su 58.000 e i numeri di questa pagina
      // erano falsi senza dirlo. Dall'01/12/2026 la vista e'
      // `v_email_consegne`, che separa «consegnate» da «non lo sappiamo».
      "rest/v1/v_email_consegne": [{ campagna_id: "c1", destinatari: 230, consegnate: 2, aperte: 1, non_arrivate: 1, mai_partite: 2, in_coda: 0, in_viaggio: 0, non_lo_sappiamo: 225 }],
    });
    const p = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi(200);
    const t = p.testo().replace(/\s+/g, " ");
    expect(t).toContain("Microblading · LAZIO · 30/10/2026");
    expect(t).toContain("Inviata");
    // i numeri dicono cosa e' successo, non «spedite»: 225 partite senza
    // esito stanno in una pastiglia loro e non si sommano alle consegnate
    expect(t).toContain("230 destinatari · 2 consegnate · 1 aperte · 1 non arrivate · 2 mai partite");
    expect(t).toContain("225 senza esito");
    await p.smonta();
  });
});

describe("la pagina di disiscrizione", () => {
  it("aprire il link NON disiscrive: serve il tasto (gli antivirus aprono i link da soli)", async () => {
    const chiamate = [];
    rispondiCon({ "rpc/crm_disiscrivi": (corpo) => { chiamate.push(corpo); return { ok: true, gia: false, nome: "Giulia", email: "g…@esempio.it" }; } });
    const p = await monta(<PaginaDisiscrizione token="abcdefghijklmnopqrstuvwxyz0123456789" />);
    await attendi(150);
    expect(chiamate.length).toBe(0);
    expect(p.nodo.querySelector("[data-titolo]").textContent).toBe("Non vuoi più ricevere le nostre mail?");
    await p.smonta();
  });
  it("col tasto disiscrive e lo dice con il nome", async () => {
    const chiamate = [];
    rispondiCon({ "rpc/crm_disiscrivi": (corpo) => { chiamate.push(corpo); return { ok: true, gia: false, nome: "Giulia", email: "g…@esempio.it" }; } });
    const p = await monta(<PaginaDisiscrizione token="abcdefghijklmnopqrstuvwxyz0123456789" />);
    await attendi(50);
    p.nodo.querySelector("[data-conferma]").click();
    await attendi(150);
    expect(chiamate[0]).toEqual({ p_token: "abcdefghijklmnopqrstuvwxyz0123456789", p_come: "link" });
    expect(p.nodo.querySelector("[data-titolo]").textContent).toBe("Fatto");
    expect(p.nodo.querySelector("[data-testo]").textContent).toContain("Giulia, non riceverai più le nostre mail a g…@esempio.it");
    await p.smonta();
  });
  it("con un link sbagliato lo dice senza inventare", async () => {
    rispondiCon({ "rpc/crm_disiscrivi": { ok: false, errore: "link non valido" } });
    const p = await monta(<PaginaDisiscrizione token="x" />);
    await attendi(50);
    p.nodo.querySelector("[data-conferma]").click();
    await attendi(150);
    expect(p.nodo.querySelector("[data-titolo]").textContent).toBe("Questo link non funziona");
    await p.smonta();
  });
});

describe("i destinatari si scelgono anche dopo, e si cancellano", () => {
  it("«Cancella destinatari» svuota la coda e la campagna torna bozza", async () => {
    const cancellazioni = [];
    let campagna = { id: "c9", nome: "Prova", oggetto: "Ciao", corpo_html: "<p>x</p>", stato: "pronta", totale_destinatari: 22306, inviate: 0, fallite: 0, filtri: {} };
    rispondiCon({
      "rest/v1/intestazione_societa": { nome: "ELITEDERMA Srl" },
      "rest/v1/crm_campagne_destinatari": (corpo, url) => { cancellazioni.push(url); return []; },
      "rest/v1/crm_campagne?": (corpo) => { if (corpo) campagna = { ...campagna, ...corpo }; return campagna; },
    });
    const p = await monta(<ComponiMail campagnaIniziale={campagna} onChiudi={() => {}} onSelezionaDestinatari={() => {}} />);
    await attendi(200);
    expect(p.tasto("Cancella destinatari")).toBeTruthy();
    // dal 24/11/2026 si chiama «Scegli i destinatari»: il titolare, davanti
    // a una campagna copiata, non capiva quale dei due tasti portasse ai filtri
    expect(p.tasto("Scegli i destinatari")).toBeTruthy();
    await clicca(p.tasto("Cancella destinatari"));
    await attendi(200);
    expect(cancellazioni.some((u) => u.includes("stato=eq.in_coda"))).toBe(true);
    expect(campagna.stato).toBe("bozza");
    expect(campagna.totale_destinatari).toBe(0);
    expect(p.testo()).toContain("Destinatari tolti");
    await p.smonta();
  });
});

describe("chi ha aperto", () => {
  it("il pannello dei destinatari conta per stato e mostra i nomi con lo stato", async () => {
    const { DestinatariCampagna } = await import("../src/crm/ComponiMail.jsx");
    const RIGHE = [
      { id: "d1", nome: "Giulia Rossi", email: "giulia@esempio.it", stato: "aperta", inviata_il: "2026-10-30T20:00:00Z", ultimo_evento_il: "2026-10-30T20:15:00Z" },
      { id: "d2", nome: "Marco Bianchi", email: "marco@esempio.it", stato: "rimbalzata", inviata_il: "2026-10-30T20:00:00Z", ultimo_evento_il: "2026-10-30T20:01:00Z" },
    ];
    rispondiCon({
      "rest/v1/crm_campagne_destinatari": (corpo, url) => {
        // i conteggi per stato chiedono solo la testa; la lista chiede le righe
        if (url.includes("select=id&")) return [];
        if (url.includes("stato=eq.aperta")) return [RIGHE[0]];
        return RIGHE;
      },
    });
    // Range/Content-Range: la finta risposta non li ha, quindi i conteggi
    // restano a zero: qui si prova la lista, non PostgREST
    const p = await monta(<DestinatariCampagna campagnaId="c1" />);
    await attendi(100);
    expect(p.testo()).toContain("Destinatari, uno per uno");
    await clicca(p.tasto("Destinatari, uno per uno"));
    await attendi(250);
    const t = p.testo().replace(/\s+/g, " ");
    expect(t).toContain("Giulia Rossi");
    expect(t).toContain("Marco Bianchi");
    expect(p.nodo.querySelectorAll('[data-destinatario="aperta"]').length).toBe(1);
    expect(p.nodo.querySelectorAll('[data-destinatario="rimbalzata"]').length).toBe(1);
    expect(t).toContain("È una tendenza, non una prova di lettura");
    await clicca(p.tasto("Aperta"));
    await attendi(250);
    expect(p.testo()).toContain("Giulia Rossi");
    expect(p.testo()).not.toContain("Marco Bianchi");
    await p.smonta();
  });
});
