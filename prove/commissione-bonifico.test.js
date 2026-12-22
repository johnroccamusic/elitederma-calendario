import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  numeroOperazioneBonifico, eCommissioneDiBonifico, catalogazioneCommissione,
  CATEGORIA_COMMISSIONE, SOTTOCATEGORIA_COMMISSIONE,
} from "../src/spese/commissione-bonifico.js";

// La forma e' quella vera delle righe di banca (stesso NOP, stessa
// descrizione, importo diverso); i valori sono inventati — numero di
// operazione, beneficiario e coordinate non vanno in un repo pubblico.
const BONIFICO = {
  id: "a", importo: -650,
  descrizione: "BONIFICO DA VOI DISPOSTO NOP 10000000001 A FAVORE DI FORNITORE DI PROVA SRL NOTE: saldo fattura",
};
const COMMISSIONE = { ...BONIFICO, id: "b", importo: -0.77 };

describe("si riconosce la commissione di un bonifico", () => {
  it("il numero di operazione si legge dalla causale", () => {
    expect(numeroOperazioneBonifico(BONIFICO)).toBe("10000000001");
    expect(numeroOperazioneBonifico({ descrizione: "Addebito SDD CORE Scad.18/12/2026" })).toBe(null);
    expect(numeroOperazioneBonifico(null)).toBe(null);
  });

  it("la riga più piccola con lo stesso NOP è la commissione, l'altra no", () => {
    const tutti = [BONIFICO, COMMISSIONE];
    expect(eCommissioneDiBonifico(COMMISSIONE, tutti)).toBe(true);
    expect(eCommissioneDiBonifico(BONIFICO, tutti)).toBe(false);
  });

  it("NON è l'importo a dirlo: valeva 1,00 € fino al 16/11 e 0,77 € dal 18/11", () => {
    const vecchia = { ...BONIFICO, id: "c", importo: -1 };
    expect(eCommissioneDiBonifico(vecchia, [BONIFICO, vecchia])).toBe(true);
    // e un bonifico piccolo che sta da solo non è una commissione, per
    // quanto piccolo sia: senza la sorella non c'è niente che lo dica
    const solo = { id: "d", importo: -0.77, descrizione: "BONIFICO DA VOI DISPOSTO NOP 20000000002 A FAVORE DI TIZIO" };
    expect(eCommissioneDiBonifico(solo, [solo])).toBe(false);
  });

  it("un NOP diverso non fa coppia, e due importi uguali non si indovinano", () => {
    const altroNop = { ...BONIFICO, id: "e", descrizione: BONIFICO.descrizione.replace("10000000001", "30000000003") };
    expect(eCommissioneDiBonifico(COMMISSIONE, [COMMISSIONE, altroNop])).toBe(false);
    // due righe pari: quale sarebbe la commissione? Nessuna delle due, o
    // si catalogherebbe un bonifico vero come spesa di banca
    const pari = { ...BONIFICO, id: "f" };
    expect(eCommissioneDiBonifico(BONIFICO, [BONIFICO, pari])).toBe(false);
  });

  it("un addebito che non è un bonifico resta fuori", () => {
    const sdd = { id: "g", importo: -4.86, descrizione: "Addebito SDD CORE Scad.18/12/2026 Imp. 4,86" };
    expect(eCommissioneDiBonifico(sdd, [sdd, BONIFICO])).toBe(false);
  });

  it("la catalogazione è quella bancaria, e senza quelle voci torna null", () => {
    const categorie = [{ id: "k1", nome: "Prodotti" }, { id: "k2", nome: CATEGORIA_COMMISSIONE }];
    const sotto = [{ id: "s1", categoria_id: "k2", nome: SOTTOCATEGORIA_COMMISSIONE }];
    expect(catalogazioneCommissione(categorie, sotto)).toEqual({ categoriaId: "k2", sottocategoriaId: "s1" });
    // senza la categoria non si inventa niente: chi chiama lascia la
    // spesa senza, invece di ereditare quella del beneficiario
    expect(catalogazioneCommissione([{ id: "k1", nome: "Prodotti" }], sotto)).toBe(null);
  });
});

// LA GUARDIA. Il difetto non stava in un componente — la pagina mostrava
// fedelmente il prefill che le arrivava — ma nel punto che quel prefill
// lo compone. Lì arrivano solo le prove che rileggono il codice.
describe("l'app usa la regola dove nasce la spesa da un movimento", () => {
  const sorgente = fs.readFileSync(path.join(process.cwd(), "src/App.jsx"), "utf8");
  const inizio = sorgente.indexOf("async function apriNuovaSpesaDaMovimentoBanca");
  // fino alla funzione dopo, non a un numero di caratteri: con una fetta
  // fissa basta aggiungere un commento perche' la guardia smetta di
  // guardare proprio la riga che deve proteggere, e passi per sbaglio
  const fine = sorgente.indexOf("\n  function ", inizio);
  const corpo = sorgente.slice(inizio, fine > inizio ? fine : inizio + 6000);

  it("la funzione esiste e chiede se è una commissione", () => {
    expect(inizio, "apriNuovaSpesaDaMovimentoBanca non c'è più").toBeGreaterThan(0);
    expect(corpo).toContain("eCommissioneDiBonifico");
  });

  it("una commissione NON eredita la catalogazione del beneficiario", () => {
    expect(corpo).toMatch(/commissione\s*\n?\s*\?\s*\{\s*categoriaId/);
    expect(corpo).toContain("catalogazioneEreditata(ultima, spese, fornitore?.id)");
  });

  it("e non resta attaccata al fornitore beneficiario", () => {
    // o sarebbe lei «l'ultima spesa di quel fornitore», e la prossima
    // fattura vera erediterebbe «Servizi bancari» da lei
    expect(corpo).toContain("fornitoreId: commissione ? null :");
  });
});
