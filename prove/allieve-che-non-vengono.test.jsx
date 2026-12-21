// CHI NON VIENE PIU' AL CORSO, O VIENE SPOSTATA (21/12/2026).
//
// Il titolare: «se cancellano la ragazza dal corso, i soldi dell'acconto
// si devono gestire», «se rimane li' perche' nessuno la cancella Raf le
// prepara il pacco», e «le master devono vedere che quella tizia e' stata
// spostata, non calcolarla negli incassi, e deve esserci gia' segnato che
// e' un kit da riconsegnare».
//
// TRE LIVELLI: le regole (ritiro.js), i gesti (il pannello della scheda e
// la pagina della master montati per davvero), e le guardie che
// rileggono App.jsx e la migrazione — perche' il difetto di questo genere
// sta nel collegamento: un conto giusto che nessuno chiama.
import { describe, it, expect } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { monta, clicca, scrivi, scegli, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";
import {
  iscrittiPerIlConto, iscrittiDaPreparare, kitDiChiNonViene, esitoAccontoPer,
  paccoGiaPartito, spostamentiDaClasse, accontoTrattenutoDi, quotaVenditoreDovuta,
} from "../src/iscrizioni/ritiro.js";
import { iscrizioneAttiva } from "../src/iscrizioni/stato.js";
import PannelloRitiro from "../src/iscrizioni/PannelloRitiro.jsx";
import { VistaMaster, daIncassareAlCorsoDi } from "../src/App.jsx";

const PRIMA = "11111111-1111-1111-1111-111111111111";
const DOPO = "99999999-9999-9999-9999-999999999999";
const MARIA = "22222222-2222-2222-2222-222222222222";

function maria(extra = {}) {
  return {
    id: MARIA, nome: "MARIA", cognome: "ROSSI", corso_data_id: PRIMA, stato: "confermato",
    pacchetto_kit: "KIT BASE", taglia_divisa: "M",
    acconto_totale: 500, acconto_imponibile: 409.84, acconto_pagato: true, acconto_metodo: "Bonifico",
    saldo_totale: 1500, saldo_imponibile: 1229.51, saldo_metodo: "Cash no iva", incassato: false,
    ...extra,
  };
}

describe("le regole", () => {
  it("chi non verra' libera il posto, come il recesso", () => {
    expect(iscrizioneAttiva(maria())).toBe(true);
    expect(iscrizioneAttiva(maria({ stato: "ritirata" }))).toBe(false);
    expect(iscrizioneAttiva(maria({ stato: "recesso" }))).toBe(false);
  });

  it("chi non si presenta perde l'acconto: niente da scegliere", () => {
    expect(esitoAccontoPer("non_presentata", "rimborsare")).toBe("perso");
    expect(esitoAccontoPer("annullato", "tenuto")).toBe("tenuto");
    expect(esitoAccontoPer("annullato", "")).toBe(null);
  });

  it("in aula chi non verra' non paga niente", () => {
    expect(daIncassareAlCorsoDi(maria())).toBe(1500);
    expect(daIncassareAlCorsoDi(maria({ stato: "ritirata", ritiro_acconto: "perso", ritirata_il: "x" }))).toBe(0);
  });

  it("il kit: non si prepara, tranne se il pacco era gia' partito", () => {
    const ritirata = maria({ stato: "ritirata", ritiro_acconto: "perso" });
    expect(iscrittiDaPreparare([maria(), ritirata])).toHaveLength(1);
    expect(iscrittiDaPreparare([{ ...ritirata, ritiro_kit_spedito: true }])).toHaveLength(1);
    expect(iscrittiDaPreparare([maria({ stato: "recesso" })])).toHaveLength(0);
  });

  it("l'avviso per Raf distingue «non preparare» da «far rientrare»", () => {
    const a = kitDiChiNonViene(
      [maria({ stato: "ritirata" }), { ...maria({ id: "x", nome: "ANNA", stato: "ritirata" }), ritiro_kit_spedito: true }],
      [{ iscritto_id: "y", nome: "LUCIA BIANCHI", pacchetto_kit: "KIT PRO", kit_spedito: true }],
    );
    expect(a.daNonPreparare.map((v) => v.nome)).toEqual(["MARIA ROSSI"]);
    expect(a.daFarRientrare.map((v) => v.motivo)).toEqual(["non verrà", "spostata"]);
  });

  it("il pacco e' partito quando il corriere l'ha preso, o in sede quando e' sceso in aula", () => {
    expect(paccoGiaPartito({ fase: "da_preparare" })).toBe(false);
    expect(paccoGiaPartito({ fase: "ritirato_corriere" })).toBe(false);
    expect(paccoGiaPartito({ fase: "consegna_verificata" })).toBe(true);
    expect(paccoGiaPartito({ fase: "completato" })).toBe(true);
    expect(paccoGiaPartito({ allestito_ts: "x" }, true)).toBe(true);
    expect(paccoGiaPartito({ fase: "completato" }, true)).toBe(false);
  });

  it("lo spostamento si legge solo se oggi e' davvero altrove", () => {
    const sp = [{ iscritto_id: MARIA, da_corso_data_id: PRIMA, a_corso_data_id: DOPO, spostata_il: "2026-12-21", kit_spedito: false }];
    expect(spostamentiDaClasse(sp, [maria({ corso_data_id: DOPO })], PRIMA)).toHaveLength(1);
    expect(spostamentiDaClasse(sp, [maria({ corso_data_id: PRIMA })], PRIMA)).toHaveLength(0);
  });
});

describe("i soldi: a quale corso va l'acconto", () => {
  const somma = (righe, campo) => righe.reduce((s, r) => s + (Number(r[campo]) || 0), 0);

  it("acconto perso: resta al corso, ma senza saldo da incassare", () => {
    const righe = iscrittiPerIlConto([maria({ stato: "ritirata", ritiro_acconto: "perso" })], PRIMA);
    expect(somma(righe, "acconto_totale")).toBe(500);
    expect(somma(righe, "saldo_totale")).toBe(0);
  });

  it("acconto tenuto o da rimborsare: non e' di questo corso", () => {
    expect(iscrittiPerIlConto([maria({ stato: "ritirata", ritiro_acconto: "tenuto" })], PRIMA)).toHaveLength(0);
    expect(iscrittiPerIlConto([maria({ stato: "ritirata", ritiro_acconto: "rimborsare" })], PRIMA)).toHaveLength(0);
  });

  it("spostata con 150 trattenuti: 150 al corso di prima, 350 al nuovo, e la somma torna", () => {
    const spostata = maria({ corso_data_id: DOPO, acconto_trattenuto: 150, acconto_trattenuto_corso_data_id: PRIMA });
    expect(accontoTrattenutoDi(spostata)).toBe(150);
    const prima = iscrittiPerIlConto([spostata], PRIMA);
    const dopo = iscrittiPerIlConto([spostata], DOPO);
    expect(somma(prima, "acconto_totale")).toBe(150);
    expect(somma(prima, "saldo_totale")).toBe(0);
    expect(prima[0]._solo_conto).toBe(true);
    expect(somma(dopo, "acconto_totale")).toBe(350);
    expect(somma(dopo, "saldo_totale")).toBe(1500);
    expect(somma(prima, "acconto_totale") + somma(dopo, "acconto_totale")).toBe(500);
  });

  it("chi frequenta normalmente resta com'e'", () => {
    const m = maria();
    expect(iscrittiPerIlConto([m], PRIMA)).toEqual([m]);
  });
});

describe("la quota del venditore segue il corso che si fa", () => {
  const quote = (righe) => righe.reduce((s, r) => s + quotaVenditoreDovuta(r), 0);

  it("chi non verra' o ha receduto non porta nessuna quota, nemmeno con l'acconto perso", () => {
    for (const r of [
      maria({ stato: "ritirata", ritiro_acconto: "perso", quota_venditore: 80 }),
      maria({ stato: "ritirata", ritiro_acconto: "tenuto", quota_venditore: 80 }),
      maria({ stato: "recesso", quota_venditore: 80 }),
    ]) expect(quotaVenditoreDovuta(r)).toBe(0);
    expect(quote(iscrittiPerIlConto([maria({ stato: "ritirata", ritiro_acconto: "perso", quota_venditore: 80 })], PRIMA))).toBe(0);
  });

  it("chi e' spostata porta la quota intera sul corso nuovo, niente su quello di prima", () => {
    const spostata = maria({ corso_data_id: DOPO, quota_venditore: 80, acconto_trattenuto: 150, acconto_trattenuto_corso_data_id: PRIMA });
    expect(quote(iscrittiPerIlConto([spostata], PRIMA))).toBe(0);
    expect(quote(iscrittiPerIlConto([spostata], DOPO))).toBe(80);
  });

  it("chi frequenta la porta com'e'", () => {
    expect(quotaVenditoreDovuta(maria({ quota_venditore: 80 }))).toBe(80);
  });

  it("nessun punto di App.jsx somma le quote a mano", () => {
    const app = fs.readFileSync(path.resolve(__dirname, "../src/App.jsx"), "utf8");
    expect(app).not.toMatch(/\+ \((i|iscritto)\.quota_venditore \|\| 0\)/);
    expect(app).not.toMatch(/\+= iscritto\.quota_venditore/);
    expect(app).not.toMatch(/const quota = i\.quota_venditore \|\| 0/);
  });
});

describe("il pannello della scheda, montato", () => {
  it("non presentata: l'acconto e' perso senza chiedere, e si scrive lo stato", async () => {
    const scritti = [];
    rispondiCon({ "rest/v1/iscritti": (corpo) => { scritti.push(corpo); return [{ id: MARIA }]; } });
    const p = await monta(<PannelloRitiro iscritto={maria()} corsoData={{ id: PRIMA }} statoLogistica={{ fase: "da_preparare" }} chiOpera="STEFANO" onFatto={() => {}} />);
    await clicca(p.nodo.querySelector("[data-apri-ritiro]"));
    await scegli(p.nodo.querySelector("[data-causa]"), "non_presentata");
    expect(p.nodo.querySelector("[data-acconto-imposto]")).not.toBeNull();
    await clicca([...p.nodo.querySelectorAll("button")].find((b) => b.textContent === "Conferma"));
    await attendi();
    expect(scritti).toHaveLength(1);
    expect(scritti[0]).toMatchObject({ stato: "ritirata", ritiro_causa: "non_presentata", ritiro_acconto: "perso", ritiro_kit_spedito: false, ritirata_da: "STEFANO", stato_prima_ritiro: "confermato" });
    await p.smonta();
  });

  it("ha annullato: senza scegliere l'acconto non si conferma; col pacco partito il kit rientra", async () => {
    const scritti = [];
    rispondiCon({ "rest/v1/iscritti": (corpo) => { scritti.push(corpo); return [{ id: MARIA }]; } });
    const p = await monta(<PannelloRitiro iscritto={maria()} corsoData={{ id: PRIMA }} statoLogistica={{ fase: "consegna_verificata" }} onFatto={() => {}} />);
    await clicca(p.nodo.querySelector("[data-apri-ritiro]"));
    await scegli(p.nodo.querySelector("[data-causa]"), "annullato");
    const conferma = () => [...p.nodo.querySelectorAll("button")].find((b) => b.textContent === "Conferma");
    expect(conferma().disabled).toBe(true);
    expect(p.testo()).toContain("kit da far rientrare");
    const rimborso = [...p.nodo.querySelectorAll("label")].find((l) => l.textContent.includes("Da rimborsare"));
    await clicca(rimborso.querySelector("input"));
    await clicca(conferma());
    await attendi();
    expect(scritti[0]).toMatchObject({ ritiro_acconto: "rimborsare", ritiro_kit_spedito: true });
    await p.smonta();
  });

  it("spostata con una parte trattenuta: cambia classe e lascia lo storico", async () => {
    const iscritti = [];
    const storico = [];
    rispondiCon({
      "rest/v1/iscritti_spostamenti": (corpo) => { storico.push(corpo); return []; },
      "rest/v1/iscritti": (corpo) => { iscritti.push(corpo); return [{ id: MARIA }]; },
    });
    const destinazione = { id: DOPO, data_inizio: "2027-02-01", data_fine: "2027-02-03" };
    const p = await monta(<PannelloRitiro iscritto={maria()} corsoData={{ id: PRIMA }} statoLogistica={{ fase: "da_preparare" }}
      renderSelettore={(sc) => <button data-data-nuova onClick={() => sc(destinazione)}>febbraio</button>} onFatto={() => {}} />);
    await clicca(p.nodo.querySelector("[data-apri-ritiro]"));
    await scegli(p.nodo.querySelector("[data-causa]"), "spostata");
    await clicca(p.nodo.querySelector("[data-data-nuova]"));
    const parte = [...p.nodo.querySelectorAll("label")].find((l) => l.textContent.includes("Una parte resta"));
    await clicca(parte.querySelector("input"));
    await scrivi(p.nodo.querySelector("[data-trattenuto]"), "150");
    await clicca([...p.nodo.querySelectorAll("button")].find((b) => b.textContent === "Conferma"));
    await attendi();
    expect(iscritti[0]).toEqual({ corso_data_id: DOPO, acconto_trattenuto: 150, acconto_trattenuto_corso_data_id: PRIMA });
    expect(storico[0]).toMatchObject({ iscritto_id: MARIA, da_corso_data_id: PRIMA, a_corso_data_id: DOPO, acconto_trattenuto: 150, kit_spedito: false });
    await p.smonta();
  });

  it("gia' ritirata: si legge cosa e' successo", async () => {
    const p = await monta(<PannelloRitiro iscritto={maria({ stato: "ritirata", ritiro_causa: "annullato", ritiro_acconto: "tenuto", ritirata_il: "2026-12-21T09:00:00Z" })} corsoData={{ id: PRIMA }} />);
    expect(p.testo()).toContain("Ha annullato prima del corso");
    expect(p.testo()).toContain("Annulla il ritiro");
    await p.smonta();
  });
});

describe("la pagina della master, montata", () => {
  it("chi non verra' e chi e' spostata stanno a parte, senza incasso, col kit da riconsegnare", async () => {
    rispondiCon({
      "rpc/master_vista": {
        corso_data: { id: PRIMA, data_inizio: "2027-01-10", data_fine: "2027-01-12" },
        corso: { nome: "PMU BASE" }, location: { nome: "ROMA" },
        iscritti: [
          maria({ id: "a", nome: "ANNA", cognome: "VERDI" }),
          maria({ stato: "ritirata", ritiro_kit_spedito: true }),
          { id: "c", nome: "LUCIA", cognome: "BIANCHI", stato: "spostata", spostata_a_inizio: "2027-02-01", spostata_a_fine: "2027-02-03", pacchetto_kit: "KIT PRO", ritiro_kit_spedito: false },
        ],
      },
    });
    const p = await monta(<VistaMaster param={"c".repeat(64)} />);
    const sezione = p.nodo.querySelector("[data-non-verranno]");
    expect(sezione).not.toBeNull();
    expect(sezione.textContent).toContain("MARIA ROSSI");
    expect(sezione.textContent).toContain("NON VERRÀ");
    expect(sezione.textContent).toContain("va riconsegnato intero");
    expect(sezione.textContent).toContain("SPOSTATA");
    // nessuna fascia d'incasso per chi non c'e'
    expect(p.nodo.querySelector(`[data-incasso="${MARIA}"]`)).toBeNull();
    expect(p.nodo.querySelector(`[data-incasso="a"]`)).not.toBeNull();
    await p.smonta();
  });
});

describe("le guardie", () => {
  const app = fs.readFileSync(path.join(__dirname, "../src/App.jsx"), "utf8");
  const migr = fs.readFileSync(path.join(__dirname, "../supabase/migrations/20261221100000_allieve_che_non_vengono_o_si_spostano.sql"), "utf8");

  it("il conto della classe passa da iscrittiPerIlConto in tutti i punti", () => {
    const chiamate = app.split("contiRiepilogoClasse({").length - 2; // meno la definizione
    const conLaRegola = (app.match(/contiRiepilogoClasse\(\{[\s\S]{0,400}?listaIscritti: iscrittiPerIlConto\(/g) || []).length;
    expect(chiamate).toBeGreaterThan(0);
    expect(conLaRegola).toBe(chiamate);
  });

  it("i kit della logistica non contano chi non verra'", () => {
    expect(app).toMatch(/function kitRichiestiEdizione[\s\S]{0,200}iscrittiDaPreparare\(iscrittiEdizione\)/);
    expect(app).toMatch(/function dermografiRichiestiEdizione[\s\S]{0,120}iscrittiDaPreparare\(iscrittiEdizione\)/);
  });

  it("la migrazione ammette 'recesso' e 'ritirata' e la master non incassa chi non c'e'", () => {
    expect(migr).toMatch(/'recesso','ritirata'/);
    expect(migr).toMatch(/master_segna_incassato[\s\S]*not in \('ritirata', 'recesso'\)/);
    expect(migr).toMatch(/iscritti_spostamenti/);
  });
});
