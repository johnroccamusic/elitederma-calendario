// LA CONTABILITA' DELLA MASTER CONTA ANCHE LA MERCE (29/11/2026).
//
// Il titolare: «la master Andrea Paura non e' riuscita a mettere pagato
// nella scheda della contabilita' corso di un allievo. L'allievo ha
// pagato e il tasto non funzionava». E poi, sul rimedio: «sistema la
// faccenda del totale inclusi i prodotti».
//
// I NUMERI DI QUESTE PROVE SONO VERI: sono quelli di GIUSEPPA PENNINO,
// PMU BASE ROMA del 30/11/2026, la classe di ANDREA PAURA — 390 di
// saldo, una modella, un dermografo da 650 «con il corso» e due aghi
// prenotati da 30. Fa 1.160 euro, e la contabilita' della master ne
// diceva 450: `master_vista` non mandava i campi del dermografo e del
// materiale, e un campo che non arriva vale zero senza dare nessun
// errore (la trappola del 16/11/2026, qui scritta in jsonb).
//
// TRE LIVELLI.
//
// IL CONTO: la riga COM'ERA, senza quei campi, contro la riga come
// arriva adesso. E' la prova che inchioda il guasto: se un giorno la
// funzione smette di mandarli, il primo caso torna a essere l'unico.
//
// IL GESTO: la pagina della master montata per davvero — il totale, le
// due voci della merce lette una per una, e la frase che dice cosa c'e'
// dentro quella cifra. Piu' i due casi che il titolare ha incontrato:
// il tasto che a zero non si preme e adesso dice perche', e il tasto
// che non riesce e adesso lo dice invece di tacere.
//
// LA GUARDIA, che e' la parte che dura: rilegge la migrazione e pretende
// le dieci chiavi della merce — e pretende che costi, sconti e
// imponibili restino FUORI, perche' quella pagina sta in mano a chi non
// deve leggere i margini.
import { describe, it, expect, beforeEach, vi } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { monta, clicca, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";
import { VistaMaster, daIncassareAlCorsoDi } from "../src/App.jsx";

const TOKEN = "c".repeat(64);
const CLASSE = "11111111-1111-1111-1111-111111111111";
const PENNINO = "22222222-2222-2222-2222-222222222222";
const LABANCA = "33333333-3333-3333-3333-333333333333";

// la riga di Giuseppa Pennino come la manda `master_vista` da oggi
function pennino(extra = {}) {
  return {
    id: PENNINO, ts: "2026-10-01T10:00:00Z", nome: "GIUSEPPA", cognome: "PENNINO",
    tutor: "ANDREA", incassato: false,
    saldo_totale: 390, saldo_metodo: "Cash no iva",
    numero_modelle: 1, prezzo_speciale_modelle: null, richiede_modelle: true,
    dermografo: "tekna", dermografo_scelta: "tekna", dermografo_pagamento: "con_corso",
    dermografo_totale: 650, dermografo_metodo: "Cash no iva",
    dermografo_consegna: "corso", dermografo_pagato: false,
    materiale_prenotato: [
      { prodotto_id: "a", nome: "Gold Master - Precision - 3RL 0.25 LT - 20pz", prezzo: 30, quantita: 1 },
      { prodotto_id: "b", nome: "Gold Master - Precision - 1RL 0.25 LT - 20pz", prezzo: 30, quantita: 1 },
    ],
    materiale_metodo: "Cash no iva", materiale_pagato: false,
    ...extra,
  };
}

// quella senza niente scritto in scheda: il caso di MARZIA PIA LABANCA
const labanca = {
  id: LABANCA, ts: "2026-10-02T10:00:00Z", nome: "MARZIA PIA", cognome: "LABANCA",
  incassato: false, saldo_totale: null, numero_modelle: null,
};

function vista(iscritti) {
  return {
    corso_data: { id: CLASSE, data_inizio: "2026-11-30", data_fine: "2026-12-05" },
    corso: { nome: "PMU BASE" },
    location: { nome: "ROMA" },
    iscritti,
  };
}

describe("il conto: la merce dentro il totale", () => {
  it("1.160 e non 450 — e senza quei campi tornerebbe 450", () => {
    expect(daIncassareAlCorsoDi(pennino())).toBe(1160);

    // la riga COM'ERA: `master_vista` non mandava il dermografo ne' il
    // materiale. Nessun errore, nessun segno: 710 euro spariti
    const comeEra = { ...pennino() };
    for (const chiave of Object.keys(comeEra)) {
      if (chiave.startsWith("dermografo") || chiave.startsWith("materiale")) delete comeEra[chiave];
    }
    expect(daIncassareAlCorsoDi(comeEra)).toBe(450);
  });

  it("la merce gia' pagata esce dal totale, il saldo resta", () => {
    expect(daIncassareAlCorsoDi(pennino({ dermografo_pagato: true }))).toBe(510);
    expect(daIncassareAlCorsoDi(pennino({ materiale_pagato: true }))).toBe(1100);
    expect(daIncassareAlCorsoDi(pennino({ dermografo_pagato: true, materiale_pagato: true }))).toBe(450);
  });

  it("un dermografo che NON si paga col corso non e' soldi della classe", () => {
    // comprato a parte e gia' ricevuto a casa: la master non deve esigerlo
    expect(daIncassareAlCorsoDi(pennino({ dermografo_pagamento: "a_parte" }))).toBe(510);
  });
});

describe("la pagina della master, montata", () => {
  beforeEach(() => {
    rispondiCon({ "rpc/master_vista": vista([pennino()]) });
  });

  it("mostra 1.160 e la merce voce per voce", async () => {
    const p = await monta(<VistaMaster param={TOKEN} />);
    const testo = p.testo();
    // il punto delle migliaia dipende da ICU, che in jsdom e' ridotto: si
    // guarda la cifra, non come la scrive la libreria di sistema
    expect(testo).toMatch(/1\.?160,00/);
    // le due voci, col loro nome e il loro prezzo: la fascia dice
    // quanto, non cosa
    expect(testo).toContain("Dermografo col corso");
    expect(testo).toContain("650,00");
    expect(testo).toContain("Materiale prenotato");
    expect(testo).toContain("Gold Master - Precision - 3RL 0.25 LT - 20pz");
    expect(testo).toContain("60,00");
    // e la fascia richiama cosa c'e' dentro la cifra
    expect(testo).toContain("comprende il dermografo e il materiale prenotato");
    // il numero di prima non deve comparire da nessuna parte
    expect(testo).not.toMatch(/\b450,00/);
    await p.smonta();
  });

  it("il tasto scrive, e la fascia diventa verde", async () => {
    const chiamate = [];
    rispondiCon({
      "rpc/master_vista": vista([pennino()]),
      "rpc/master_segna_incassato": (corpo) => { chiamate.push(corpo); return true; },
    });
    const p = await monta(<VistaMaster param={TOKEN} />);
    expect(p.testo()).toContain("Da incassare");
    await clicca(p.nodo.querySelector(`[data-incasso="${PENNINO}"]`));
    expect(chiamate).toEqual([{ p_token: TOKEN, p_iscritto: PENNINO, p_valore: true }]);
    expect(p.testo()).toContain("Incassato");
    await p.smonta();
  });

  it("se non riesce lo DICE, invece di restare muto", async () => {
    // `false` vuol dire che questo link non raggiunge piu' quell'allievo
    rispondiCon({
      "rpc/master_vista": vista([pennino()]),
      "rpc/master_segna_incassato": false,
    });
    const p = await monta(<VistaMaster param={TOKEN} />);
    await clicca(p.nodo.querySelector(`[data-incasso="${PENNINO}"]`));
    expect(p.testo()).toContain("Non sono riuscito a segnare l'incasso");
    expect(p.testo()).toContain("Ricarica la pagina");
    // e non mente: la fascia resta da incassare
    expect(p.testo()).toContain("Da incassare");
    await p.smonta();
  });

  it("a zero non si preme, e si legge perche'", async () => {
    const chiamate = [];
    rispondiCon({
      "rpc/master_vista": vista([labanca]),
      "rpc/master_segna_incassato": (corpo) => { chiamate.push(corpo); return true; },
    });
    const p = await monta(<VistaMaster param={TOKEN} />);
    // non "Da incassare 0,00", che si legge come una cosa in sospeso
    expect(p.testo()).toContain("Nulla da saldare");
    expect(p.testo()).not.toContain("Da incassare");
    await clicca(p.nodo.querySelector(`[data-incasso="${LABANCA}"]`));
    expect(chiamate).toEqual([]);
    await p.smonta();
  });
});

describe("la guardia: cosa la funzione manda e cosa no", () => {
  const sql = fs.readFileSync(path.join(process.cwd(),
    "supabase/migrations/20261129120000_la_contabilita_della_master_conta_la_merce.sql"), "utf8");
  // solo il corpo della funzione: i commenti nominano i campi per
  // spiegare, e una guardia che non distingue il codice dalla sua
  // spiegazione non protegge niente (lezione del 24/11)
  const corpo = sql.slice(sql.indexOf("create or replace function"));

  it("manda le dieci chiavi della merce", () => {
    for (const chiave of [
      "dermografo", "dermografo_scelta", "dermografo_pagamento", "dermografo_totale",
      "dermografo_metodo", "dermografo_consegna", "dermografo_pagato",
      "materiale_prenotato", "materiale_metodo", "materiale_pagato",
    ]) {
      expect(corpo).toContain(`'${chiave}', i.${chiave}`);
    }
  });

  it("costi, sconti e imponibili restano all'ufficio", () => {
    for (const fuori of ["dermografo_imponibile", "dermografo_sconto", "dermografo_prezzo_listino"]) {
      expect(corpo).not.toContain(fuori);
    }
  });

  it("e il conto della pagina passa sempre dalla funzione unica", () => {
    const app = fs.readFileSync(path.join(process.cwd(), "src/App.jsx"), "utf8");
    const vistaMaster = app.slice(app.indexOf("export function VistaMaster"));
    const fine = vistaMaster.indexOf("function VistaRicercaModelle");
    const pezzo = vistaMaster.slice(0, fine);
    expect(pezzo).toContain("daIncassareAlCorsoDi(i)");
    // nessun conto scritto a mano: e' la dimenticanza da cui viene
    // tutta questa giornata
    expect(pezzo).not.toMatch(/saldo_totale\s*\)?\s*\+\s*modelleTotaleDi/);
  });
});
