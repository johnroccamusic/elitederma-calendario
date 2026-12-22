// QUELLO CHE IL CONTATORE CONTA E LA LISTA NON MOSTRA SI DICE.
//
// Scritta il 22/12/2026. Stefano: «nelle spese da pagare ce ne sono 2
// (andrea e commercialista), ma segna da pagare 4». Tutti e due i numeri
// erano giusti: il segnalatore conta ogni cosa da pagare, la lista mostra
// l'anno scelto, e le due rate di Helen scadono nel 2027. Due numeri che
// si contraddicono sullo schermo, senza una parola accanto, sono un
// difetto — ed è lo stesso di quando le voci senza data venivano contate
// e nascoste: allora si decise di non nasconderle, e qui vale uguale.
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
const ANNO = new Date().getFullYear();
// una che scade quest'anno e una l'anno prossimo: è il caso vero, le due
// rate di Helen a gennaio e febbraio
const SPESE = [
  { id: "a", descrizione: "Parcella del consulente", totale: 114.19, stato: "fatturata",
    data_documento: `${ANNO}-12-03`, scadenza_pagamento: `${ANNO}-12-28` },
  { id: "b", descrizione: "Riassortimento prodotti", totale: 1983, stato: "fatturata",
    data_documento: `${ANNO}-11-18`, scadenza_pagamento: `${ANNO + 1}-01-15` },
];

const apri = () => monta(
  <PaginaAmministrazione {...VUOTI} spese={SPESE} ruoloUtente="amministratore" tabIniziale="passivo"
    ricarica={() => {}} onBack={() => {}} onApriModificaSpesa={() => {}} onApriPrimaNotaCassa={() => {}} />
);

describe("le spese da pagare fuori dal periodo si dicono", () => {
  it("la lista mostra l'anno scelto, e l'altra viene nominata invece che sparire", async () => {
    const p = await apri();
    expect(p.nodo.querySelector('[data-lista-passivo="dapagare"]').textContent).toMatch(/Da pagare \(2\)/);
    expect(p.testo()).toMatch(/Parcella del consulente/);
    const avviso = p.nodo.querySelector("[data-fuori-periodo]");
    expect(avviso, "l'avviso di quello che resta fuori dal periodo non c'è").toBeTruthy();
    expect(avviso.textContent).toMatch(/Un'altra da pagare/);
    // dice quanto vale e quando scade: un «ce n'è un'altra» senza numeri
    // lascia chi guarda a chiedersi se sia tanto o poco
    expect(avviso.textContent).toMatch(/1983,00/);
    expect(avviso.textContent).toMatch(/15\/01/);
  });

  it("e il tasto porta sull'anno in cui sta", async () => {
    const p = await apri();
    await clicca(p.nodo.querySelector("[data-fuori-periodo] button"));
    expect(p.testo()).toMatch(/Riassortimento prodotti/);
    // adesso è l'altra a stare fuori dal periodo
    expect(p.nodo.querySelector("[data-fuori-periodo]").textContent).toMatch(/Un'altra da pagare/);
  });

  it("con tutto dentro il periodo l'avviso non c'è", async () => {
    const p = await monta(
      <PaginaAmministrazione {...VUOTI} spese={[SPESE[0]]} ruoloUtente="amministratore" tabIniziale="passivo"
        ricarica={() => {}} onBack={() => {}} onApriModificaSpesa={() => {}} onApriPrimaNotaCassa={() => {}} />
    );
    expect(p.testo()).toMatch(/Parcella del consulente/);
    expect(p.nodo.querySelector("[data-fuori-periodo]")).toBeNull();
  });

  it("e sulla lista dei già pagati non compare: lì il periodo è una scelta, non un conto", async () => {
    const p = await apri();
    await clicca(p.nodo.querySelector('[data-lista-passivo="evase"]'));
    expect(p.nodo.querySelector("[data-fuori-periodo]")).toBeNull();
  });
});
