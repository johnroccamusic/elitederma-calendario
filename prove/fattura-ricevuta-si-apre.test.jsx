// «L'APPLICAZIONE HA GENERATO UN ERRORE» CLICCANDO UNA FATTURA RICEVUTA
// (31/12/2026).
//
// Il titolare: «sono entrato dentro le fatture ricevute, quelle che
// arrivano da Fatture in Cloud, perché volevo vedere l'IBAN di una
// fattura, ho cliccato sulla linea della fattura e mi ha dato questo
// errore». Con tutte e due quelle che ha provato.
//
// La causa: la finestra «documento originale» scriveva la VALUTA cosi'
// com'era, e Fatture in Cloud la manda come oggetto ({id, name, symbol}).
// React si ferma con «Objects are not valid as a React child», e su
// tutte le 856 fatture il campo e' un oggetto: si rompeva sempre.
//
// E l'IBAN non c'era: nel documento del sync non sta. Sta nella fattura
// elettronica (DatiPagamento), che si chiede a fic-documento-allegato.
import { describe, it, expect } from "vitest";
import React from "react";
import { ModaleOriginaleFic } from "../src/App.jsx";
import { ibanDaFatturaElettronica, ibanInAnagrafica, testoVoceFic } from "../src/spese/iban-fattura.js";
import { monta, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

// la forma vera di una riga di fatture_ricevute_fic (misurata il 31/12)
const FATTURA = {
  id: "f1", fic_id: 501877000, fornitore_nome: "ARANEA SRL", numero_documento: "12",
  data_documento: "2026-12-18", totale: 2294.21, fattura_elettronica: true,
  payload_raw: {
    type: "expense", date: "2026-12-18", invoice_number: "12", category: "Servizi",
    currency: { id: "EUR", name: "Euro", symbol: "€", html_symbol: "&euro;", exchange_rate: "1.00000" },
    entity: { name: "ARANEA SRL", vat_number: "05348130658", tax_code: "05348130658", country: "Italia" },
    amount_net: 1880.5, amount_vat: 413.71, amount_gross: 2294.21,
    items_list: [{ name: "Servizio", qty: 1, amount_net: 1880.5, vat: { value: 22 } }],
    // il conto qui dentro e' il NOSTRO, non quello del fornitore
    payments_list: [{ amount: 2294.21, status: "not_paid", due_date: "2026-12-18",
      payment_account: { id: 1, iban: "IT00X0000000000000000000001", name: "Conto nostro" } }],
  },
};

const XML = `<?xml version="1.0"?><p:FatturaElettronica xmlns:p="x"><FatturaElettronicaBody>
<DatiPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento>
<IstitutoFinanziario>Banca di Prova</IstitutoFinanziario><IBAN>IT60 X054 2811 1010 0000 0123 456</IBAN>
</DettaglioPagamento><DettaglioPagamento><IBAN>IT60X0542811101000000123456</IBAN></DettaglioPagamento></DatiPagamento>
</FatturaElettronicaBody></p:FatturaElettronica>`;

describe("le regole", () => {
  it("un valore oggetto di FIC diventa testo, non rompe la pagina", () => {
    expect(testoVoceFic(FATTURA.payload_raw.currency)).toBe("Euro");
    expect(testoVoceFic("EUR")).toBe("EUR");
    expect(testoVoceFic(null)).toBe(null);
    expect(testoVoceFic({})).toBe(null);
  });

  it("l'IBAN si legge dalla fattura elettronica, senza doppioni e senza spazi", () => {
    expect(ibanDaFatturaElettronica(XML)).toEqual([{ iban: "IT60X0542811101000000123456", banca: "Banca di Prova" }]);
    expect(ibanDaFatturaElettronica("non e' xml <")).toEqual([]);
    expect(ibanDaFatturaElettronica(null)).toEqual([]);
  });

  it("in anagrafica si riconosce dalla partita IVA, poi dal nome", () => {
    const fornitori = [{ nome: "Altro", partita_iva: "05348130658", iban: "IT11 A" }, { nome: "ARANEA SRL", iban: "" }];
    expect(ibanInAnagrafica(fornitori, { partitaIva: "IT05348130658", nome: "ARANEA SRL" }).iban).toBe("IT11A");
    expect(ibanInAnagrafica([], { partitaIva: "1", nome: "x" })).toBe(null);
  });
});

describe("la finestra della fattura", () => {
  it("si apre con la valuta-oggetto e mostra l'IBAN della fattura elettronica", async () => {
    rispondiCon({ "fic-documento-allegato": { tipo: "xml", xml: XML } });
    const p = await monta(<ModaleOriginaleFic fattura={FATTURA} onChiudi={() => {}} />);
    await attendi(120);
    const testo = p.testo();
    expect(testo).toContain("ARANEA SRL");
    expect(testo).toContain("EUR");
    const riquadro = p.nodo.querySelector("[data-iban-fattura]");
    expect(riquadro.textContent).toContain("IT60X0542811101000000123456");
    // il conto da cui paghiamo NOI non si spaccia per l'IBAN del fornitore
    expect(riquadro.textContent).not.toContain("IT00X0000000000000000000001");
  });

  it("senza IBAN nella fattura ripiega sull'anagrafica, e lo dice", async () => {
    rispondiCon({ "fic-documento-allegato": { tipo: "xml", xml: "<a></a>" } });
    const p = await monta(<ModaleOriginaleFic fattura={FATTURA} fornitori={[{ nome: "ARANEA SRL", partita_iva: "05348130658", iban: "IT22B" }]} onChiudi={() => {}} />);
    await attendi(120);
    const riquadro = p.nodo.querySelector("[data-iban-fattura]");
    expect(riquadro.textContent).toContain("IT22B");
    expect(riquadro.textContent).toContain("anagrafica");
  });
});
