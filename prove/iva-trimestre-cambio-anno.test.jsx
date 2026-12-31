// L'ANNO DELL'IVA SI SCEGLIE, E IL TRIMESTRE DA LIQUIDARE A GENNAIO STA
// NELL'ANNO PRIMA.
//
// Trovato il 31/12/2026, guardando cosa sarebbe successo all'app al cambio
// d'anno. `annoIva` era una const presa da oggi — l'unico anno dell'app
// senza il suo selettore, gli altri dodici ce l'hanno — e la pagina si
// apriva sul trimestre IN CORSO. Dal 1 gennaio avrebbe mostrato i quattro
// trimestri vuoti del 2027, e il quarto trimestre 2026 (misurato:
// 26.360,98 a debito, 22.575,78 a credito, 3.785,20 da versare) non si
// sarebbe piu' potuto aprire da nessuna parte, proprio nelle settimane in
// cui lo si va a cercare.
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import "./preparazione.js";
import {
  trimestreDaLiquidare, trimestreNelFuturo, PaginaGestioneIva,
} from "../src/App.jsx";
import { monta, clicca } from "./aiuto.js";
import fs from "node:fs";
import path from "node:path";

// SI FALSIFICA SOLO `Date`, non tutti i timer: con `useFakeTimers()` nudo
// si congela anche `setTimeout`, cioe' proprio quello con cui il banco
// aspetta che React disegni — le prove montate andavano in timeout per un
// motivo che non c'entrava niente con la pagina.
const fingiOggi = (anno, mese, giorno) =>
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(anno, mese, giorno, 10, 0, 0) });

afterEach(() => { vi.useRealTimers(); });

describe("l'ultimo trimestre chiuso", () => {
  it("a gennaio e' il quarto dell'anno PRIMA", () => {
    expect(trimestreDaLiquidare("2027-01-01")).toEqual({ anno: 2026, indice: 3 });
    expect(trimestreDaLiquidare("2027-01-31")).toEqual({ anno: 2026, indice: 3 });
    expect(trimestreDaLiquidare("2027-03-31")).toEqual({ anno: 2026, indice: 3 });
  });
  it("dentro l'anno e' il trimestre prima di quello in corso", () => {
    expect(trimestreDaLiquidare("2027-04-01")).toEqual({ anno: 2027, indice: 0 });
    expect(trimestreDaLiquidare("2026-11-15")).toEqual({ anno: 2026, indice: 2 });
    expect(trimestreDaLiquidare("2026-12-31")).toEqual({ anno: 2026, indice: 2 });
    expect(trimestreDaLiquidare("2026-07-01")).toEqual({ anno: 2026, indice: 1 });
  });
  it("una data che non si capisce non inventa nessun trimestre", () => {
    expect(trimestreDaLiquidare("")).toBeNull();
    expect(trimestreDaLiquidare(null)).toBeNull();
    expect(trimestreDaLiquidare("2026-13-01")).toBeNull();
  });
});

describe("un trimestre non ancora cominciato", () => {
  it("si riconosce, nell'anno in corso e negli anni dopo", () => {
    // 31/12/2026: il quarto e' in corso, non futuro
    expect(trimestreNelFuturo(2026, 3, "2026-12-31")).toBe(false);
    expect(trimestreNelFuturo(2026, 2, "2026-12-31")).toBe(false);
    // 1/1/2027: nel 2027 il primo e' in corso, gli altri tre no
    expect(trimestreNelFuturo(2027, 0, "2027-01-01")).toBe(false);
    expect(trimestreNelFuturo(2027, 1, "2027-01-01")).toBe(true);
    expect(trimestreNelFuturo(2027, 3, "2027-01-01")).toBe(true);
    // un anno passato non ha trimestri futuri
    expect(trimestreNelFuturo(2026, 3, "2027-01-01")).toBe(false);
  });
});

// ---- la pagina, montata e premuta davvero ----

const VENDITE = [
  // una vendita del quarto trimestre 2026: e' l'IVA che da domani non si
  // sarebbe piu' vista
  { id: "v1", data_ordine: "2026-11-20T10:00:00", metodo_pagamento: "pos", totale: 1220, totale_iva: 220 },
];
const apri = () => monta(
  <PaginaGestioneIva venditeShop={VENDITE} prodottiShop={[]} vociShopClassificazione={[]}
    spese={[]} iscritti={[]} corsiDate={[]} onBack={() => {}} />
);

describe("la pagina dell'IVA al cambio d'anno", () => {
  it("il 1 gennaio si apre sul 2027 vuoto, ma dice dov'e' il trimestre da liquidare e ce lo porta", async () => {
    fingiOggi(2027, 0, 1);
    const p = await apri();
    expect(p.nodo.querySelector('[data-campo="anno-iva"]').textContent).toBe("2027");
    const riga = p.nodo.querySelector('[data-campo="porta-al-trimestre-chiuso"]');
    expect(riga, "la riga che porta al trimestre chiuso non c'è").toBeTruthy();
    expect(riga.textContent).toMatch(/quarto trimestre 2026/i);
    await clicca(riga);
    expect(p.nodo.querySelector('[data-campo="anno-iva"]').textContent).toBe("2026");
    // e adesso l'IVA di quella vendita si legge
    expect(p.testo()).toMatch(/Quarto trimestre 2026/);
    expect(p.testo()).toMatch(/220/);
    await p.smonta();
  });

  it("l'anno si muove con le frecce, e non oltre l'anno in corso", async () => {
    fingiOggi(2027, 0, 1);
    const p = await apri();
    const indietro = [...p.nodo.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Anno precedente");
    const avanti = [...p.nodo.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Anno successivo");
    expect(indietro && avanti, "mancano le frecce dell'anno").toBeTruthy();
    expect(avanti.disabled, "si può andare oltre l'anno in corso").toBe(true);
    await clicca(indietro);
    expect(p.nodo.querySelector('[data-campo="anno-iva"]').textContent).toBe("2026");
    await p.smonta();
  });

  it("un trimestre che deve ancora cominciare lo dice, invece di «niente da liquidare»", async () => {
    fingiOggi(2027, 0, 1);
    const p = await apri();
    expect(p.testo()).toMatch(/non è ancora cominciato/);
    await p.smonta();
  });

  it("quando il trimestre da liquidare è già quello aperto, la riga non c'è", async () => {
    // 20 aprile: in corso il secondo, da liquidare il primo. Aprendo il
    // primo la riga deve sparire, o sarebbe una riga che c'è sempre.
    fingiOggi(2027, 3, 20);
    const p = await apri();
    const riga = p.nodo.querySelector('[data-campo="porta-al-trimestre-chiuso"]');
    expect(riga).toBeTruthy();
    await clicca(riga);
    expect(p.nodo.querySelector('[data-campo="porta-al-trimestre-chiuso"]')).toBeNull();
    await p.smonta();
  });
});

// ---- le guardie che rileggono il sorgente ----
//
// Il componente mostrava fedelmente l'anno che gli arrivava: nessuna prova
// che monti una pagina avrebbe visto una const al posto di uno stato. E'
// la famiglia del 19/11, del 28/11 e del 03/12 — il difetto sta nel
// collegamento, e li' arrivano solo le guardie.
const SORGENTE = fs.readFileSync(path.join(process.cwd(), "src/App.jsx"), "utf8");
// senza i commenti: al primo giro una guardia inciampa nella propria
// spiegazione, che cita proprio quello che vieta (pagato il 24/11/2026)
const SENZA_COMMENTI = SORGENTE
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .split("\n").map((r) => r.replace(/\/\/.*$/, "")).join("\n");

describe("le guardie", () => {
  it("l'anno dell'IVA resta uno stato, non torna una const presa da oggi", () => {
    expect(SENZA_COMMENTI).toMatch(/\[annoIva, setAnnoIva\] = useState/);
    expect(SENZA_COMMENTI, "annoIva è tornato una const: l'anno non si può più muovere")
      .not.toMatch(/const annoIva = Number\(/);
  });

  it("la pagina NON scrive nessuna scadenza di versamento", () => {
    // Un trimestre chiuso è un fatto di calendario; quando si versa è
    // diritto tributario, e il quarto trimestre non segue la regola degli
    // altri tre. Una data sbagliata scritta dall'app è una cifra che
    // nessuno mette in dubbio perché l'ha scritta l'app. È esattamente la
    // riga che qualcuno rimette credendo di fare un favore.
    const pagina = SENZA_COMMENTI.slice(
      SENZA_COMMENTI.indexOf("function PaginaGestioneIva"),
      SENZA_COMMENTI.indexOf("function PaginaGestioneIva") + 20000,
    );
    expect(pagina).not.toMatch(/entro il 16/i);
    expect(pagina).not.toMatch(/16 (febbraio|marzo|maggio|agosto|novembre)/i);
    expect(pagina).not.toMatch(/scadenz[ae] (di |del )?versamento/i);
  });
});
