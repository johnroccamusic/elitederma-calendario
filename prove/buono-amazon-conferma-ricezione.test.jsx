// IL BUONO AMAZON SI CONFERMA DALL'ELENCO DELLE VENDITE AL BANCO (21/12/2026).
// Al banco il buono si dichiara e basta: i soldi restano su Amazon. Finche'
// nessuno conferma di averlo ricevuto, la vendita non e' un incasso; da
// quel giorno entra in prima nota, e nel cassetto dei contanti mai.
import { describe, it, expect } from "vitest";
import React from "react";
import { PaginaVenditeShop, dataIncassoInPrimaNota, buonoAmazonDaConfermare, incassaContanti, incassoContantiDi } from "../src/App.jsx";
import { monta, attendi, clicca, scrivi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const base = { stato: "completed", origine: "pos", tipo_movimento: "vendita", data_ordine: "2026-09-17T10:00:00Z", prodotti: [] };

describe("quando un buono Amazon entra in prima nota", () => {
  it("non confermato: non entra", () => {
    const v = { ...base, metodo_pagamento: "buono_amazon", totale: 150 };
    expect(buonoAmazonDaConfermare(v)).toBe(true);
    expect(dataIncassoInPrimaNota(v)).toBe(null);
  });
  it("confermato: entra il giorno della conferma, non quello della vendita", () => {
    const v = { ...base, metodo_pagamento: "buono_amazon", totale: 150, pagamento_verificato_il: "2026-12-21T12:00:00.000Z" };
    expect(buonoAmazonDaConfermare(v)).toBe(false);
    expect(dataIncassoInPrimaNota(v)).toBe("2026-12-21");
  });
  it("il giorno e' quello di Roma: una conferma di notte non scivola al giorno prima", () => {
    const v = { ...base, metodo_pagamento: "buono_amazon", totale: 150, pagamento_verificato_il: "2026-12-20T23:30:00.000Z" };
    expect(dataIncassoInPrimaNota(v)).toBe("2026-12-21");
  });
  it("le altre vendite e i resi restano il giorno della vendita", () => {
    expect(dataIncassoInPrimaNota({ ...base, metodo_pagamento: "contanti", totale: 20 })).toBe("2026-09-17");
    expect(dataIncassoInPrimaNota({ ...base, metodo_pagamento: "buono_amazon", totale: -20, tipo_movimento: "reso" })).toBe("2026-09-17");
  });
  it("nel cassetto dei contanti il buono non entra, confermato o no", () => {
    const v = { ...base, metodo_pagamento: "buono_amazon", totale: 150, pagamento_verificato_il: "2026-12-21T12:00:00.000Z" };
    expect(incassaContanti(v.metodo_pagamento)).toBe(false);
    expect(incassoContantiDi(v)).toBe(0);
  });
});

describe("il tasto sulla riga della vendita", () => {
  const VENDITE = [
    { ...base, id: "v-buono", numero_ordine: "POS-1", totale: 150, metodo_pagamento: "buono_amazon" },
    { ...base, id: "v-ok", numero_ordine: "POS-2", totale: 80, metodo_pagamento: "buono_amazon", pagamento_verificato_il: "2026-11-12T12:00:00Z", pagamento_verificato_da: "Raf" },
    { ...base, id: "v-cash", numero_ordine: "POS-3", totale: 20, metodo_pagamento: "contanti" },
  ];
  const riga = (p, n) => [...p.nodo.querySelectorAll("tbody tr")].find((r) => r.textContent.includes(n));

  it("c'e' solo sul buono non confermato; quello confermato dice quando", async () => {
    rispondiCon({ "pagamenti_pos": [] });
    const p = await monta(<PaginaVenditeShop venditeShop={VENDITE} origine="pos" ricarica={async () => {}} onBack={() => {}} ruoloUtente="amministratore" />);
    await attendi(150);
    expect(riga(p, "POS-1").querySelector('[data-campo="buono-conferma-ricezione"]')).toBeTruthy();
    expect(riga(p, "POS-2").querySelector('[data-campo="buono-conferma-ricezione"]')).toBeFalsy();
    expect(riga(p, "POS-2").querySelector('[data-campo="buono-ricevuto"]').textContent).toContain("12/11/2026");
    expect(riga(p, "POS-3").querySelector('[data-campo="buono-conferma-ricezione"]')).toBeFalsy();
    await p.smonta();
  });

  it("una master legge «Da confermare» e non ha il tasto", async () => {
    rispondiCon({ "pagamenti_pos": [] });
    const p = await monta(<PaginaVenditeShop venditeShop={VENDITE} origine="pos" ricarica={async () => {}} onBack={() => {}} ruoloUtente="master" />);
    await attendi(150);
    expect(riga(p, "POS-1").querySelector('[data-campo="buono-conferma-ricezione"]')).toBeFalsy();
    expect(riga(p, "POS-1").textContent).toContain("Da confermare");
    await p.smonta();
  });

  it("premuto, chiede il giorno e scrive solo la conferma, su quella vendita", async () => {
    const scritture = [];
    rispondiCon({
      "pagamenti_pos": [],
      "rest/v1/vendite_shop": (corpo, url) => { if (corpo) { scritture.push([corpo, url]); return [{ id: "v-buono" }]; } return []; },
    });
    const p = await monta(<PaginaVenditeShop venditeShop={VENDITE} origine="pos" ricarica={async () => {}} onBack={() => {}} ruoloUtente="amministratore" chi="Stefano" />);
    await attendi(150);
    await clicca(riga(p, "POS-1").querySelector('[data-campo="buono-conferma-ricezione"]'));
    const data = riga(p, "POS-1").querySelector('input[type="date"]');
    expect(data).toBeTruthy();
    expect(p.testo()).toContain("Non vanno nella cassa contanti");
    await scrivi(data, "2026-12-15");
    await clicca(p.tasto("Conferma")); await attendi(150);
    expect(scritture.length).toBe(1);
    const [corpo, url] = scritture[0];
    expect(Object.keys(corpo).sort()).toEqual(["pagamento_verificato_da", "pagamento_verificato_il"]);
    expect(corpo.pagamento_verificato_il).toBe("2026-12-15T12:00:00.000Z");
    expect(corpo.pagamento_verificato_da).toBe("Stefano");
    expect(url).toContain("id=eq.v-buono");
    expect(url).toContain("pagamento_verificato_il=is.null");
    expect(riga(p, "POS-1").querySelector('[data-campo="buono-ricevuto"]').textContent).toContain("15/12/2026");
    await p.smonta();
  });

  it("a zero righe cambiate lo dice, invece di far finta", async () => {
    rispondiCon({
      "pagamenti_pos": [],
      "rest/v1/vendite_shop": (corpo) => (corpo ? [] : []),
    });
    const p = await monta(<PaginaVenditeShop venditeShop={VENDITE} origine="pos" ricarica={async () => {}} onBack={() => {}} ruoloUtente="amministratore" />);
    await attendi(150);
    await clicca(riga(p, "POS-1").querySelector('[data-campo="buono-conferma-ricezione"]'));
    await clicca(p.tasto("Conferma")); await attendi(150);
    expect(p.testo()).toContain("risulta già confermata");
    await p.smonta();
  });
});
