// LA CASSA CONTANTI SI LEGGE UN MESE ALLA VOLTA (28/10/2026): riporto dal
// mese prima, parziali del mese, saldo a fine mese. Niente totali di
// entrate e uscite dall'apertura in poi. Il saldo in cassa resta.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { PannelloCassaContanti } from "../src/App.jsx";
import { monta, clicca, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const vuoti = { corsiDate: [], iscritti: [], corsiDateDocenti: [], master: [], masterCorsi: [], assistente: [], assistenteCorsi: [], leva: [], location: [], hotel: [], quoteVenditoriSplit: [], spese: [], venditeShop: [], corsi: [] };

describe("Cassa contanti per mese", () => {
  // i dati sono di ottobre 2026: la prova non puo' dipendere dal mese in cui gira
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-10-31T12:00:00")); });
  afterEach(() => { vi.useRealTimers(); });

  it("mostra riporto, parziali e saldo del mese, e scorrendo indietro il mese prima", async () => {
    rispondiCon({
      "cassa_contanti_impostazioni": { aperta_il: "2026-09-01", saldo_iniziale: 1000 },
      "cassa_contanti_movimenti": [
        { id: "m1", data: "2026-10-05", tipo: "versamento", motivo: "Restituzione", importo: 100 },
        { id: "m2", data: "2026-09-15", tipo: "prelievo", motivo: "Prelevati", importo: 200 },
      ],
      "corsi_date_buste": [],
      // in cassa ci entra con la data del DEPOSITO, non con quella in cui
      // la busta e' arrivata in amministrazione
      "corsi_date": [{ id: "cd1", busta_rientrata_il: "2026-09-20", busta_depositata_il: "2026-09-20", busta_importo: 500 }],
      "vendite_shop": [{ totale: 50, evento_id: null, data_ordine: "2026-10-10T10:00:00" }],
      "spese": [{ id: "s1", descrizione: "Cancelleria", totale: 30, metodo_pagamento: "Cassa contanti", stato: "pagata", data_pagamento: "2026-10-12", classe_id: null, evento_id: null, origine: "manuale", origine_scadenziario_chiave: null }],
      "cassa_spese_ricorrenti": [],
      "eventi": [],
    });
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    const mese = p.nodo.querySelector('[data-campo="cassa-mese"]');
    expect(p.nodo.querySelector('[data-campo="mese-vista"]').textContent).toMatch(/ottobre 2026/i);
    expect(mese.textContent).toContain("Riporto dal mese precedente");
    expect(mese.textContent).toContain("1300,00");         // 1000 − 200 + 500
    expect(p.nodo.querySelector('[data-campo="saldo-fine-mese"]').textContent).toContain("1420,00"); // + 50 + 100 − 30
    // il totale dall'apertura non compare piu' da nessuna parte
    expect(p.testo()).not.toContain("Come si compone");
    // lo storico ha solo ottobre
    expect(p.testo()).toContain("Restituzione");
    expect(p.testo()).not.toContain("Prelevati");
    // indietro a settembre: saldo all'apertura, la busta, il prelievo
    await clicca(p.nodo.querySelector('button[aria-label="Mese precedente"]')); await attendi(60);
    expect(p.nodo.querySelector('[data-campo="mese-vista"]').textContent).toMatch(/settembre 2026/i);
    expect(mese.textContent).toContain("Saldo all'apertura");
    expect(p.nodo.querySelector('[data-campo="saldo-fine-mese"]').textContent).toContain("1300,00");
    expect(p.testo()).toContain("Prelevati");
    expect(p.testo()).not.toContain("Restituzione");
    await p.smonta();
  });

  it("un rimborso in contanti (reso/annullo di una busta chiusa) esce dalla cassa nel giorno in cui si fa", async () => {
    rispondiCon({
      "cassa_contanti_impostazioni": { aperta_il: "2026-09-01", saldo_iniziale: 1000 },
      "cassa_contanti_movimenti": [],
      "corsi_date_buste": [],
      "corsi_date": [],
      "vendite_shop": [
        { totale: 50, evento_id: null, data_ordine: "2026-10-10T10:00:00" },
        { totale: -40, evento_id: null, data_ordine: "2026-10-12T09:00:00" },
      ],
      "spese": [],
      "cassa_spese_ricorrenti": [],
      "eventi": [],
    });
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    const mese = p.nodo.querySelector('[data-campo="cassa-mese"]');
    expect(mese.textContent).toContain("Resi e annullamenti rimborsati in contanti");
    // 1000 + 50 − 40: il rimborso toglie, non si somma in valore assoluto
    expect(p.nodo.querySelector('[data-campo="saldo-fine-mese"]').textContent).toContain("1010,00");
    await p.smonta();
  });
});

// IL DETTAGLIO DI UNA VOCE, 04/12/2026.
//
// Il titolare, dal telefono: «sulla riga dei movimenti c'è scritto
// prelievi 8. Io col dito vorrei cliccare su prelievi 8 e vedere il
// dettaglio». Un numero senza le righe che lo compongono si può solo
// credere: per sapere PERCHÉ sono usciti dei soldi bisognava andarli a
// cercare da un'altra parte.
describe("una voce del mese si apre sulle sue righe", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-10-31T12:00:00")); });
  afterEach(() => { vi.useRealTimers(); });

  const dati = {
    "cassa_contanti_impostazioni": { aperta_il: "2026-09-01", saldo_iniziale: 1000 },
    "cassa_contanti_movimenti": [
      { id: "m1", data: "2026-10-05", tipo: "prelievo", motivo: "Anticipo a Raffaele", importo: 200 },
      { id: "m2", data: "2026-10-20", tipo: "prelievo", motivo: "Spesa corriere", importo: 50 },
      { id: "m3", data: "2026-10-07", tipo: "versamento", motivo: "Restituzione anticipo", importo: 80 },
    ],
    "corsi_date_buste": [],
    "corsi_date": [{ id: "cd1", busta_depositata_il: "2026-10-18", busta_importo: 500 }],
    "vendite_shop": [],
    "spese": [{ id: "s1", descrizione: "Cancelleria", totale: 30, metodo_pagamento: "Cassa contanti", stato: "pagata", data_pagamento: "2026-10-12", classe_id: null, evento_id: null, origine: "manuale", origine_scadenziario_chiave: null }],
    "cassa_spese_ricorrenti": [],
    "eventi": [],
  };

  it("premendo «Prelievi» escono le righe, con data e motivo", async () => {
    rispondiCon(dati);
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    // chiusa, il dettaglio non c'è
    expect(p.nodo.querySelector('[data-dettaglio-voce="prelievi"]')).toBeNull();
    const riga = p.nodo.querySelector('[data-voce-mese="prelievi"]');
    expect(riga, "la riga dei prelievi non si preme").toBeTruthy();
    expect(riga.textContent).toContain("(2)");
    await clicca(riga);
    const dettaglio = p.nodo.querySelector('[data-dettaglio-voce="prelievi"]');
    expect(dettaglio).toBeTruthy();
    expect(dettaglio.textContent).toContain("Anticipo a Raffaele");
    expect(dettaglio.textContent).toContain("Spesa corriere");
    expect(dettaglio.textContent).toContain("200,00");
    expect(dettaglio.textContent).toContain("50,00");
    // e NON le righe delle altre voci
    expect(dettaglio.textContent).not.toContain("Restituzione anticipo");
    expect(dettaglio.textContent).not.toContain("Cancelleria");
    // ripremendo si richiude
    await clicca(riga);
    expect(p.nodo.querySelector('[data-dettaglio-voce="prelievi"]')).toBeNull();
  });

  it("le righe stanno in ordine di data", async () => {
    rispondiCon(dati);
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    await clicca(p.nodo.querySelector('[data-voce-mese="prelievi"]'));
    const t = p.nodo.querySelector('[data-dettaglio-voce="prelievi"]').textContent;
    expect(t.indexOf("Anticipo a Raffaele")).toBeLessThan(t.indexOf("Spesa corriere"));
  });

  it("anche le spese e i versamenti si aprono, e dicono cos'erano", async () => {
    rispondiCon(dati);
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    await clicca(p.nodo.querySelector('[data-voce-mese="spese"]'));
    expect(p.nodo.querySelector('[data-dettaglio-voce="spese"]').textContent).toContain("Cancelleria");
    await clicca(p.nodo.querySelector('[data-voce-mese="versamenti"]'));
    expect(p.nodo.querySelector('[data-dettaglio-voce="versamenti"]').textContent).toContain("Restituzione anticipo");
  });

  it("il riporto e il saldo NON si premono: non sono una lista", async () => {
    // una riga che si preme e non fa niente è peggio di una che non si
    // preme: fa credere che manchi qualcosa
    rispondiCon(dati);
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    const mese = p.nodo.querySelector('[data-campo="cassa-mese"]');
    const premibili = [...mese.querySelectorAll("[data-voce-mese]")].map((n) => n.getAttribute("data-voce-mese"));
    expect(premibili).not.toContain("riporto");
    expect(p.nodo.querySelector('[data-campo="saldo-fine-mese"]').getAttribute("data-voce-mese")).toBeNull();
  });

  it("e una voce senza movimenti nel mese non si preme", async () => {
    rispondiCon(dati);
    const p = await monta(<PannelloCassaContanti {...vuoti} ricarica={() => {}} />);
    await attendi(200);
    // a ottobre non ci sono vendite in contanti fuori dai corsi
    expect(p.nodo.querySelector('[data-voce-mese="vendite"]')).toBeNull();
  });
});
