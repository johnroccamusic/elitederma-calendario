// «GIÀ PAGATE» NON È UN FILTRO DELLO SCADENZIARIO.
//
// Scritta il 21/12/2026. In mattinata sono stati riconciliati 218
// movimenti di banca vecchi, e ognuno è diventato una spesa pagata.
// Nello Scadenzario passivo la lista dei pagati si apriva da «Evase»,
// l'ultima pastiglia della fila accanto a «Scadute» e «Future»: chi
// l'ha toccata ha letto quei pagamenti come debiti nuovi. Adesso le due
// liste sono due tasti sopra i filtri, e quella dei pagati lo dice.
import { describe, it, expect } from "vitest";
import React from "react";
import { PaginaAmministrazione } from "../src/App.jsx";
import { monta, clicca } from "./aiuto.js";

const VUOTI = {
  corsi: [], location: [], corsiDate: [], iscritti: [], master: [], masterCorsi: [],
  corsiDateDocenti: [], quoteVenditoriSplit: [], assistente: [], assistenteCorsi: [],
  leva: [], hotel: [], venditeShop: [], costiCategorie: [], costiSottocategorie: [],
  categorieGruppi: [], fornitori: [], abbonamentiContratti: [], abbonamentiImporti: [],
  fattureRicevuteFic: [], noteCreditoFic: [], documentoFornitoreTabella: [],
  impegnoTabella: [], locationPrezzi: [],
};
const oggi = new Date().toISOString().slice(0, 10);
const SPESE = [
  { id: "p1", descrizione: "Pagamento di banca gia' fatto", totale: 500, stato: "pagata", data_pagamento: oggi },
  { id: "d1", descrizione: "Fattura ancora da pagare", totale: 120, stato: "da_pagare", data_documento: oggi, scadenza_pagamento: oggi },
];

const apri = () => monta(
  <PaginaAmministrazione {...VUOTI} spese={SPESE} ruoloUtente="amministratore" tabIniziale="passivo"
    ricarica={() => {}} onBack={() => {}} onApriModificaSpesa={() => {}} onApriPrimaNotaCassa={() => {}} />
);

describe("Scadenzario passivo: da pagare e già pagate", () => {
  it("parte da «Da pagare», e il pagato non c'è", async () => {
    const p = await apri();
    const da = p.nodo.querySelector('[data-lista-passivo="dapagare"]');
    const gia = p.nodo.querySelector('[data-lista-passivo="evase"]');
    expect(da.textContent).toMatch(/Da pagare \(1\)/);
    expect(gia.textContent).toMatch(/Già pagate \(1\)/);
    expect(p.testo()).toMatch(/Fattura ancora da pagare/);
    expect(p.testo()).not.toMatch(/Pagamento di banca/);
    expect(p.nodo.querySelector("[data-avviso-gia-pagate]")).toBeNull();
  });

  it("«Evase» non sta più fra i filtri", async () => {
    const p = await apri();
    const etichette = [...p.nodo.querySelectorAll("button")].map((b) => b.textContent);
    expect(etichette.some((t) => /^Evase/.test(t))).toBe(false);
  });

  it("«Già pagate» mostra i pagati e lo dice in cima; si torna indietro", async () => {
    const p = await apri();
    await clicca(p.nodo.querySelector('[data-lista-passivo="evase"]'));
    expect(p.nodo.querySelector("[data-avviso-gia-pagate]").textContent).toMatch(/già fatti, non sono da pagare/);
    expect(p.testo()).not.toMatch(/Scadute/);
    await clicca(p.nodo.querySelector('[data-lista-passivo="dapagare"]'));
    expect(p.nodo.querySelector("[data-avviso-gia-pagate]")).toBeNull();
    expect(p.testo()).toMatch(/Fattura ancora da pagare/);
  });
});
