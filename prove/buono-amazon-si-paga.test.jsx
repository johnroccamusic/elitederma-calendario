// UN BUONO AMAZON NON VERIFICATO NON E' UN INCASSO (23/12/2026).
//
// Il titolare: «avevo chiesto un posto dove si premeva pagato sugli ordini
// al banco che riguardano Amazon. Un tasto che da "in attesa di verifica"
// si trasformasse in pagato e facesse risultare in cassa i soldi da quel
// momento».
//
// Due cose erano rotte insieme. Il tasto esisteva dal 23/10 ma viveva
// DENTRO la scheda di spedizione in Logistica: per un ordine gia' spedito,
// o che una spedizione non l'ha mai avuta, quella scheda non c'e'. E quei
// soldi contavano comunque nei conti dalla data dell'ordine — misurato,
// sette vendite per 1.289,30 € risultavano incassate senza che nessuno
// avesse guardato un buono.
import { describe, it, expect, vi } from "vitest";
import React from "react";
import { venditaIncassata, PaginaVenditeShop } from "../src/App.jsx";
import {
  buonoDaVerificare, buonoVerificato, dataIncassoVendita, buoniDaVerificare,
} from "../src/pos/buono-amazon.js";
import { monta, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";
import fs from "node:fs";
import path from "node:path";

const APPESO = { id: "a", numero_ordine: "POS-1", origine: "pos", totale: 140,
  metodo_pagamento: "buono_amazon", pagamento_verificato_il: null, data_ordine: "2026-09-17T10:00:00Z" };
const PAGATO = { ...APPESO, id: "b", numero_ordine: "POS-2", totale: 186.9,
  pagamento_verificato_il: "2026-12-23T09:00:00Z", pagamento_verificato_da: "RAFFAELE" };
const CONTANTI = { id: "c", numero_ordine: "POS-3", origine: "pos", totale: 50,
  metodo_pagamento: "contanti", data_ordine: "2026-09-18T10:00:00Z" };

describe("la regola del buono", () => {
  it("riconosce chi aspetta e chi no", () => {
    expect(buonoDaVerificare(APPESO)).toBe(true);
    expect(buonoVerificato(APPESO)).toBe(false);
    expect(buonoDaVerificare(PAGATO)).toBe(false);
    expect(buonoVerificato(PAGATO)).toBe(true);
    // contanti e carta non si toccano: li' l'incasso lo constata chi sta
    // al banco, o lo prova il pagamento
    expect(buonoDaVerificare(CONTANTI)).toBe(false);
    expect(buonoDaVerificare(null)).toBe(false);
  });

  it("un buono non verificato NON e' un incasso, verificato si'", () => {
    expect(venditaIncassata(APPESO)).toBe(false);
    expect(venditaIncassata(PAGATO)).toBe(true);
    expect(venditaIncassata(CONTANTI)).toBe(true);
  });

  it("i soldi entrano con la data della VERIFICA, non con quella dell'ordine", () => {
    // e' la differenza fra «risultano incassati da settembre» e «sono
    // comparsi oggi»: premendo oggi, i ricavi di settembre non si muovono
    expect(dataIncassoVendita(PAGATO)).toBe("2026-12-23");
    expect(dataIncassoVendita(CONTANTI)).toBe("2026-09-18");
  });

  it("il giorno si chiede a Roma, non si taglia la stringa", () => {
    // verificato alle 00:30 del 24 a Roma: in UTC e' ancora il 23, e
    // tagliando la stringa cadrebbe nel giorno prima
    const notte = { ...PAGATO, pagamento_verificato_il: "2026-12-23T23:30:00Z" };
    expect(dataIncassoVendita(notte)).toBe("2026-12-24");
  });

  it("conta quanti aspettano e quanto valgono", () => {
    const r = buoniDaVerificare([APPESO, PAGATO, CONTANTI, { ...APPESO, id: "d", totale: 171 }]);
    expect(r.quante).toBe(2);
    expect(r.totale).toBe(311);
    expect(buoniDaVerificare([]).quante).toBe(0);
  });
});

const apri = (vendite, ricarica = () => {}) => monta(
  <PaginaVenditeShop venditeShop={vendite} origine="pos" chi="RAFFAELE"
    ricarica={ricarica} onBack={() => {}} ruoloUtente="amministratore" />
);

describe("il tasto sta dove si raggiunge", () => {
  it("il segnalatore dice quanti e quanto, fuori dai conti", async () => {
    const p = await apri([APPESO, { ...APPESO, id: "d", numero_ordine: "POS-4", totale: 171 }]);
    const avviso = p.nodo.querySelector("[data-buoni-appesi]");
    expect(avviso, "il segnalatore dei buoni appesi non c'è").toBeTruthy();
    expect(avviso.textContent).toMatch(/2 buoni Amazon/);
    expect(avviso.textContent).toMatch(/311,00/);
    expect(avviso.textContent).toMatch(/fuori dai conti/);
  });

  it("senza buoni appesi il segnalatore non c'è", async () => {
    const p = await apri([PAGATO, CONTANTI]);
    expect(p.nodo.querySelector("[data-buoni-appesi]")).toBeNull();
  });

  it("sulla riga c'è il tasto, e su una vendita già pagata la data", async () => {
    const p = await apri([APPESO, PAGATO]);
    expect(p.nodo.querySelector("[data-campo='verifica-buono']").textContent).toMatch(/In attesa di verifica/);
    expect(p.nodo.querySelector("[data-campo='buono-pagato']").textContent).toMatch(/Pagato il 23\/12\/2026/);
  });

  it("premerlo scrive SOLO la verifica, su quella vendita, e conta le righe", async () => {
    const scritture = [];
    rispondiCon({
      vendite_shop: (corpo, url) => {
        if (corpo) { scritture.push({ corpo, url }); return [{ id: "a" }]; }
        return [];
      },
    });
    const ricaricate = [];
    const p = await apri([APPESO], (t) => ricaricate.push(t));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await clicca(p.nodo.querySelector("[data-campo='verifica-buono']"));
    expect(scritture.length, "non ha scritto niente").toBe(1);
    // SOLO le due chiavi della verifica: niente totale, niente metodo,
    // niente stato. Una scrittura che si porta dietro altri campi li
    // riscrive con quello che aveva in memoria la pagina.
    expect(Object.keys(scritture[0].corpo).sort())
      .toEqual(["pagamento_verificato_da", "pagamento_verificato_il"]);
    expect(scritture[0].corpo.pagamento_verificato_da).toBe("RAFFAELE");
    // su QUELLA vendita, e solo se non e' gia' verificata
    expect(scritture[0].url).toContain("id=eq.a");
    expect(scritture[0].url).toContain("pagamento_verificato_il=is.null");
    expect(ricaricate.flat()).toContain("vendite_shop");
    window.confirm.mockRestore();
  });

  it("col «no» non scrive niente", async () => {
    const scritture = [];
    rispondiCon({
      vendite_shop: (corpo) => { if (corpo) scritture.push(corpo); return []; },
    });
    const p = await apri([APPESO]);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await clicca(p.nodo.querySelector("[data-campo='verifica-buono']"));
    expect(scritture.length).toBe(0);
    window.confirm.mockRestore();
  });
});

// LA GUARDIA. Il difetto non stava in un componente: i conti mostravano
// fedelmente le vendite che gli arrivavano. Stava nella regola e nella
// data, e li' arrivano solo le prove che rileggono il codice.
describe("i conti per periodo passano dalla data di incasso", () => {
  const sorgente = fs.readFileSync(path.join(process.cwd(), "src/App.jsx"), "utf8");

  it("venditaIncassata esclude il buono non verificato", () => {
    const i = sorgente.indexOf("export function venditaIncassata");
    const corpo = sorgente.slice(i, sorgente.indexOf("\n}", i));
    expect(corpo, "venditaIncassata non guarda più il buono").toContain("buonoDaVerificare(v)");
  });

  it("chi filtra con venditaIncassata non taglia più data_ordine", () => {
    // era `v.data_ordine.slice(0, 10)` confrontato col range: due idee di
    // «quando sono entrati questi soldi» direbbero due numeri sullo stesso
    // mese, e quello sbagliato sarebbe sempre quello che si guarda.
    //
    // La guardia vale SOLO per i conti che passano da `venditaIncassata`,
    // cioè i ricavi. Gli altri otto punti che tagliano `data_ordine`
    // rispondono a un'altra domanda — l'IVA per competenza, i punti e le
    // provvigioni di una master, i pezzi usciti dal magazzino — e lì il
    // giorno giusto resta quello dell'ordine: la merce è uscita allora.
    const righe = sorgente.split("\n");
    const guasti = [];
    righe.forEach((r, i) => {
      if (!r.includes("venditaIncassata(v)")) return;
      // `pezziVendutiPerProdotto` conta PEZZI e non soldi: li' il giorno
      // resta quello dell'ordine, perche' e' allora che la merce e'
      // uscita dallo scaffale, e un buono non verificato ci rientra
      if (r.includes("!venditaIncassata(v) && !buonoDaVerificare(v)")) return;
      const dopo = righe.slice(i, i + 4).join(" ");
      if (dopo.includes("v.data_ordine") && dopo.includes("slice(0, 10)")) guasti.push(i + 1);
    });
    expect(guasti, `tornato il taglio della data alle righe ${guasti.join(", ")}`).toHaveLength(0);
    expect((sorgente.match(/const d = dataIncassoVendita\(v\)/g) || []).length).toBe(2);
  });
});
