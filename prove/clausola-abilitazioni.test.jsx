// LA DICHIARAZIONE SULLE ABILITAZIONI PROFESSIONALI (31/12/2026).
//
// Il modulo vero, montato e premuto: il testo si legge per intero, la
// casella e' sua e parte vuota, senza spunta non si spedisce, con la
// spunta parte al server; il server la pretende e la salva col suo testo;
// e le iscrizioni di prima si aprono e dicono «clausola non presente»,
// mai «accettata».
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import { act } from "react";
import PaginaModulo from "../src/iscrizione/PaginaModulo.jsx";
import Fascicolo from "../src/iscrizioni/Fascicolo.jsx";
import { ABILITAZIONI, testoAbilitazioni, statoAbilitazioni, FRASE_NON_PRESENTE } from "../src/iscrizione/clausola-abilitazioni.js";
import { rispondiCon } from "./preparazione.js";
import { monta, clicca, attendi } from "./aiuto.js";

const TESTO_DETTATO = [
  "Il/La sottoscritto/a dichiara di essere consapevole che i corsi di Elitederma Srl hanno esclusivamente finalità formativa e di perfezionamento, non sono abilitanti e non rilasciano alcuna qualifica o abilitazione professionale prevista dalla legge.",
  "Dichiara di sapere che, per eseguire su terzi i trattamenti oggetto del corso, è necessario possedere le abilitazioni e i requisiti richiesti dalla normativa vigente, e che per ottenerli o verificarli deve rivolgersi agli organi competenti.",
  "Si impegna a non esercitare l'attività in mancanza di tali requisiti, assumendosi ogni responsabilità in caso di violazione.",
];

// tutti i dati gia' scritti dal venditore: cosi' quello che manca per
// spedire sono solo le dichiarazioni e la firma, cioe' quello che si prova
const VISTA = {
  nome: "ANNA PROVA", stato: "modulo_inviato", scaduto: false, ricevuto: false,
  contratto: {},
  corso: { nome: "PMU BASE", citta: "BARI", sede: "BARI", indirizzo: "Via Finta 1", inizio: "2027-05-23", fine: "2027-05-28" },
  campi: [
    { chiave: "nome", valore: "ANNA", bloccato: true, obbligatorio: true },
    { chiave: "cognome", valore: "PROVA", bloccato: true, obbligatorio: true },
    { chiave: "email", valore: "anna@esempio.it", bloccato: true, obbligatorio: true },
    { chiave: "tipo_cliente", valore: "privato", bloccato: true, obbligatorio: true },
  ],
};
const TOKEN = "h".repeat(40);
afterEach(() => {
  try { window.localStorage.removeItem(`modulo-bozza-${TOKEN.slice(0, 16)}`); } catch { /* niente */ }
});

async function apri(salva) {
  const chiamate = [];
  rispondiCon({
    "/rest/v1/rpc/modulo_vista": VISTA,
    "/rest/v1/rpc/modulo_salva": (corpo) => { chiamate.push(corpo); return salva ? salva(corpo) : { ok: true }; },
    "/storage/v1/object": { Key: "x" },
  });
  const p = await monta(<PaginaModulo token={TOKEN} />);
  await clicca(p.tasto("Leggi il regolamento"));
  await clicca(p.tasto("Chiudi il regolamento"));
  return { p, chiamate };
}
const casellaAbil = (p) => p.nodo.querySelector('[data-clausola-abilitazioni] input[type="checkbox"]');

// la firma col dito: un tratto vero sulla tela, e la tela che consegna un file
async function firma(p) {
  window.HTMLCanvasElement.prototype.toBlob = (cb) => cb(new Blob(["x"], { type: "image/png" }));
  const tela = p.nodo.querySelector("canvas");
  await act(async () => {
    for (const [tipo, x] of [["pointerdown", 5], ["pointermove", 20], ["pointermove", 40], ["pointerup", 40]]) {
      const e = new window.MouseEvent(tipo, { bubbles: true, clientX: x, clientY: 10 });
      tela.dispatchEvent(e);
    }
  });
  await attendi();
}
async function spuntaObbligatorie(p, conAbilitazioni) {
  const tutte = [...p.nodo.querySelectorAll('input[type="checkbox"]')];
  for (const c of tutte) {
    if (c === casellaAbil(p)) continue;
    const testo = c.closest("label")?.textContent || "";
    if (/Regolamento|1341|Privacy/.test(testo)) await clicca(c);
  }
  if (conAbilitazioni) await clicca(casellaAbil(p));
}

describe("la clausola sulle abilitazioni, nel modulo", () => {
  it("il testo e' quello dettato, alla lettera, e si legge per intero", async () => {
    expect(ABILITAZIONI.paragrafi).toEqual(TESTO_DETTATO);
    expect(ABILITAZIONI.titolo).toBe("Dichiarazione sulle abilitazioni professionali");
    expect(ABILITAZIONI.etichetta).toBe("Ho letto e accetto la dichiarazione sulle abilitazioni professionali");
    expect(ABILITAZIONI.errore).toBe("Per iscriverti devi accettare la dichiarazione sulle abilitazioni professionali.");
    const { p } = await apri();
    const blocco = p.nodo.querySelector("[data-clausola-abilitazioni]");
    expect(blocco).toBeTruthy();
    for (const par of TESTO_DETTATO) expect(blocco.textContent).toContain(par);
    // nessun tasto che la apra o la chiuda: e' sempre visibile
    expect(blocco.querySelector("button, details, a")).toBeFalsy();
  });

  it("ha una casella sua, mai spuntata in partenza, con la sua etichetta", async () => {
    const { p } = await apri();
    const c = casellaAbil(p);
    expect(c).toBeTruthy();
    expect(c.checked).toBe(false);
    expect(c.closest("label").textContent).toBe(ABILITAZIONI.etichetta);
  });

  it("sta subito sotto la casella del regolamento e prima della firma", async () => {
    const { p } = await apri();
    const etichette = [...p.nodo.querySelectorAll("label")].map((l) => l.textContent);
    const iReg = etichette.findIndex((t) => t.includes("Prendo atto che l’attestato"));
    const iAbil = etichette.findIndex((t) => t === ABILITAZIONI.etichetta);
    expect(iReg).toBeGreaterThanOrEqual(0);
    expect(iAbil).toBe(iReg + 1);
    const blocco = p.nodo.querySelector("[data-clausola-abilitazioni]");
    const tela = p.nodo.querySelector("canvas");
    expect(blocco.compareDocumentPosition(tela) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // e la frase sopra la firma dice che la firma copre anche le dichiarazioni
    expect(p.testo()).toContain("Firmando accetti il regolamento, l'informativa e le dichiarazioni qui sopra.");
  });

  it("senza la spunta l'invio e' bloccato, e lo dice con la frase del titolare", async () => {
    const { p, chiamate } = await apri();
    await spuntaObbligatorie(p, false);
    await firma(p);
    expect(p.testo()).toMatch(/Manca ancora:.*Dichiarazione sulle abilitazioni professionali/);
    expect(p.testo()).toContain(ABILITAZIONI.errore);
    const invio = p.tasto("Accetto e Invio");
    expect(invio.disabled).toBe(true);
    await clicca(invio);
    expect(chiamate.length).toBe(0);
  });

  it("con la spunta il modulo parte, con la spunta e il testo della clausola", async () => {
    const { p, chiamate } = await apri();
    await spuntaObbligatorie(p, true);
    await firma(p);
    expect(p.testo()).not.toContain("Manca ancora");
    expect(p.testo()).not.toContain(ABILITAZIONI.errore);
    const invio = p.tasto("Accetto e Invio");
    expect(invio.disabled).toBe(false);
    await clicca(invio);
    await attendi(150);
    expect(chiamate.length).toBe(1);
    expect(chiamate[0].p_consensi.abilitazioni).toBe(true);
    expect(chiamate[0].p_contratto.abilitazioni.testo).toBe(TESTO_DETTATO.join("\n\n"));
    expect(chiamate[0].p_contratto.abilitazioni.versione).toBe(ABILITAZIONI.versione);
  });

  it("se il server la rifiuta, l'errore resta sopra il modulo", async () => {
    const { p } = await apri(() => ({ ok: false, motivo: "senza_abilitazioni", errore: ABILITAZIONI.errore }));
    await spuntaObbligatorie(p, true);
    await firma(p);
    await clicca(p.tasto("Accetto e Invio"));
    await attendi(150);
    expect(p.tasto("Accetto e Invio")).toBeTruthy();
    expect(p.testo()).toContain(ABILITAZIONI.errore);
  });
});

describe("la clausola sulle abilitazioni, nel database", () => {
  const sql = fs.readFileSync(process.cwd() + "/supabase/migrations/20261231100000_clausola_abilitazioni.sql", "utf8");

  it("il testo che salva il server e' identico a quello che la pagina mostra", () => {
    const corpo = sql.slice(sql.indexOf("'testo',"), sql.indexOf("  );\n$$;"));
    const pezzi = [...corpo.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'")).slice(1).filter((x) => x !== "\\n\\n");
    expect(pezzi.join("\n\n")).toBe(testoAbilitazioni());
    expect(sql).toContain(`'versione', '${ABILITAZIONI.versione}'`);
  });

  it("modulo_salva la pretende prima di scrivere, e salva ora, versione e testo", () => {
    const fn = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.modulo_salva"));
    const controllo = fn.indexOf("'senza_abilitazioni'");
    expect(controllo).toBeGreaterThan(0);
    expect(fn).toContain("(p_consensi->>'abilitazioni')::boolean");
    expect(fn).toContain("'Per iscriverti devi accettare la dichiarazione sulle abilitazioni professionali.'");
    expect(controllo).toBeLessThan(fn.indexOf("update public.iscritti set\n    firma_path"));
    for (const col of ["abilitazioni_accettata    = true", "abilitazioni_accettata_il = abil_il", "abilitazioni_versione", "abilitazioni_testo"]) {
      expect(fn).toContain(col);
    }
    // l'ora e' del server
    expect(fn).toContain("abil_il timestamptz := now()");
  });

  it("le iscrizioni esistenti non si toccano: nessun update, nessun default", () => {
    const prima = sql.slice(0, sql.indexOf("CREATE OR REPLACE FUNCTION public.modulo_salva"));
    expect(prima).not.toMatch(/\bupdate\s+public\.iscritti/i);
    expect(prima).not.toMatch(/abilitazioni_accettata\s+boolean\s+(not null|default)/i);
  });
});

describe("le iscrizioni di prima", () => {
  it("si leggono come «clausola non presente», mai «accettata»", () => {
    expect(statoAbilitazioni({ modulo_ricevuto_il: "2026-11-02T10:00:00Z" }).stato).toBe("non_presente");
    expect(statoAbilitazioni({ stato: "confermato" }).stato).toBe("non_presente");
    expect(statoAbilitazioni({ stato: "modulo_inviato" }).stato).toBe("in_attesa");
    expect(statoAbilitazioni({ abilitazioni_accettata_il: "2027-01-02T10:00:00Z", abilitazioni_versione: "abilitazioni-v1" }).stato).toBe("accettata");
  });

  it("il fascicolo di una vecchia iscrizione si apre com'era: nessun riferimento alla clausola", async () => {
    rispondiCon({});
    const p = await monta(<Fascicolo iscritto={{ id: 1, nome: "MARIA", stato: "confermato", modulo_ricevuto_il: "2026-11-02T10:00:00Z", modulo_pdf_path: "" }} />);
    expect(p.nodo.querySelector("[data-abilitazioni]")).toBeNull();
    expect(p.testo()).not.toContain("abilitazioni professionali");
    expect(p.testo()).not.toContain(FRASE_NON_PRESENTE);
  });

  it("la copia firmata di una vecchia iscrizione non nomina la clausola", () => {
    const pdf = fs.readFileSync(process.cwd() + "/supabase/functions/_shared/modulo-pdf.ts", "utf8");
    expect(pdf).not.toContain('scrivi("Clausola non presente');
    const blocco = pdf.slice(pdf.indexOf("if (abil?.testo && abilIl)"), pdf.indexOf("// ----", pdf.indexOf("if (abil?.testo && abilIl)")));
    expect(blocco).toContain('titolo("Dichiarazione sulle abilitazioni professionali")');
  });

  it("e una nuova dice quando, quale versione e cosa", async () => {
    rispondiCon({});
    const p = await monta(<Fascicolo iscritto={{
      id: 2, nome: "ANNA", stato: "modulo_ricevuto", modulo_ricevuto_il: "2027-01-02T10:00:00Z",
      abilitazioni_accettata: true, abilitazioni_accettata_il: "2027-01-02T10:00:00Z",
      abilitazioni_versione: "abilitazioni-v1", abilitazioni_testo: testoAbilitazioni(),
    }} />);
    const r = p.nodo.querySelector("[data-abilitazioni]");
    expect(r.getAttribute("data-abilitazioni")).toBe("accettata");
    expect(r.textContent).toContain("abilitazioni-v1");
    expect(r.textContent).toContain(TESTO_DETTATO[2]);
  });
});
