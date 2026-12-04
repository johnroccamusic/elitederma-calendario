// IL TRACKING DELLE SPEDIZIONI DEI FORNITORI. 04/12/2026.
//
// Chiesto dal titolare: «nella sezione riordini aggiungi il tracking
// delle spedizioni dei fornitori». Quattro campi facoltativi, l'elenco
// che mostra corriere e numero, il rosso su quelli in ritardo e il
// filtro per vederli soli. La ricezione e il carico del magazzino non si
// toccano.
import React from "react";
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { rispondiCon } from "./preparazione.js";
import { monta, attendi, clicca, scrivi } from "./aiuto.js";
import { PaginaAdvisor } from "../src/App.jsx";
import {
  inRitardo, giorniDiRitardo, linkTracking, etichettaSpedizione, campiDaSalvare, haTracking, CAMPI_TRACKING,
} from "../src/magazzino/tracking-riordini.js";

const OGGI = "2026-12-04";

describe("le regole", () => {
  it("in ritardo = ancora ordinato E con l'arrivo previsto passato", () => {
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: "2026-12-01" }, OGGI)).toBe(true);
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: "2026-12-04" }, OGGI)).toBe(false);  // oggi non è tardi
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: "2026-12-20" }, OGGI)).toBe(false);
  });

  it("un ordine GIÀ RICEVUTO non si segna, anche se arrivò tardi", () => {
    // è arrivato: riempire l'elenco di allarmi per cose risolte vuol
    // dire non guardarlo più
    expect(inRitardo({ stato: "ricevuto", arrivo_previsto: "2026-10-01" }, OGGI)).toBe(false);
  });

  it("e senza arrivo previsto non si sa: non è in ritardo e non è in orario", () => {
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: null }, OGGI)).toBe(false);
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: "" }, OGGI)).toBe(false);
    expect(inRitardo({ stato: "ordinato", arrivo_previsto: "domani" }, OGGI)).toBe(false);
    expect(inRitardo(null, OGGI)).toBe(false);
  });

  it("i giorni di ritardo si contano, e senza ritardo non si inventano", () => {
    expect(giorniDiRitardo({ stato: "ordinato", arrivo_previsto: "2026-12-01" }, OGGI)).toBe(3);
    expect(giorniDiRitardo({ stato: "ordinato", arrivo_previsto: "2026-11-04" }, OGGI)).toBe(30);
    expect(giorniDiRitardo({ stato: "ordinato", arrivo_previsto: "2026-12-20" }, OGGI)).toBe(null);
    expect(giorniDiRitardo({ stato: "ricevuto", arrivo_previsto: "2026-01-01" }, OGGI)).toBe(null);
  });

  it("IL LINK SI APRE SOLO SE È UN INDIRIZZO WEB", () => {
    // quel campo lo riempie una persona incollando quello che le ha
    // mandato il fornitore: un `javascript:` finito lì dentro diventerebbe
    // un tasto che esegue del codice dentro il gestionale
    expect(linkTracking({ tracking_url: "https://brt.it/x?id=1" })).toBe("https://brt.it/x?id=1");
    expect(linkTracking({ tracking_url: "http://dhl.com/t" })).toBe("http://dhl.com/t");
    expect(linkTracking({ tracking_url: "javascript:alert(1)" })).toBe(null);
    expect(linkTracking({ tracking_url: "data:text/html,<script>" })).toBe(null);
    expect(linkTracking({ tracking_url: "brt.it/x" })).toBe(null);   // senza schema non si indovina
    expect(linkTracking({ tracking_url: "" })).toBe(null);
    expect(linkTracking({})).toBe(null);
  });

  it("l'etichetta mette insieme quello che c'è, e niente di più", () => {
    expect(etichettaSpedizione({ corriere: "DHL", tracking_numero: "1Z9" })).toBe("DHL · 1Z9");
    expect(etichettaSpedizione({ corriere: "DHL" })).toBe("DHL");
    expect(etichettaSpedizione({ tracking_numero: "1Z9" })).toBe("1Z9");
    expect(etichettaSpedizione({})).toBe("");
    expect(haTracking({})).toBe(false);
    expect(haTracking({ arrivo_previsto: "2026-12-20" })).toBe(true);
  });

  it("IL VUOTO SI SCRIVE COME VUOTO, non come stringa vuota", () => {
    // `tracking_numero = ''` passerebbe ogni controllo di «c'è qualcosa»
    // e mostrerebbe una pastiglia vuota accanto alla riga
    const c = campiDaSalvare({ corriere: "  ", tracking_numero: "", tracking_url: "   ", arrivo_previsto: "" });
    expect(c).toEqual({ corriere: null, tracking_numero: null, tracking_url: null, arrivo_previsto: null });
    expect(Object.keys(c).sort()).toEqual([...CAMPI_TRACKING].sort());
  });

  it("e una data storta non diventa una data", () => {
    expect(campiDaSalvare({ arrivo_previsto: "fra due settimane" }).arrivo_previsto).toBe(null);
    expect(campiDaSalvare({ arrivo_previsto: "2026-12-20" }).arrivo_previsto).toBe("2026-12-20");
    expect(campiDaSalvare({ corriere: " BRT " }).corriere).toBe("BRT");
  });

  it("la migrazione aggiunge quattro colonne FACOLTATIVE", () => {
    // i 184 riordini già in archivio devono restare validi: una colonna
    // obbligatoria li avrebbe rifiutati tutti
    const sql = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations",
      "20261204120000_tracking_delle_spedizioni_dei_fornitori.sql"), "utf8");
    for (const c of CAMPI_TRACKING) expect(sql).toContain(`add column if not exists ${c}`);
    // SOLO il blocco che aggiunge le colonne: il `is not null` della
    // vista è un'altra cosa, e una guardia che non distingue accusa a
    // caso (la lezione del 24/11/2026 sulle prove che inciampano nella
    // loro stessa spiegazione)
    const blocco = sql.slice(sql.indexOf("alter table public.riordini_in_corso"), sql.indexOf("comment on column"));
    expect(blocco).not.toMatch(/not null/i);
    expect(blocco).not.toMatch(/default/i);
    expect(sql).toContain("-- ROLLBACK");
  });
});

describe("l'elenco dei riordini", () => {
  const PROD = [
    { id: "p1", nome: "Colla Ultra Clear 10ml", quantita: 2, soglia_riordino: 10, fornitore_id: "f1" },
    { id: "p2", nome: "Aghi 1RL", quantita: 40, soglia_riordino: 10, fornitore_id: "f1" },
  ];
  const FORN = [{ id: "f1", nome: "PROOMIX", telefono: "0123456" }];
  const RIORDINI = [
    // in ritardo: doveva arrivare tre giorni fa
    { id: "r1", prodotto_id: "p1", fornitore_id: "f1", quantita: 50, data_ordine: "2026-11-10", stato: "ordinato",
      corriere: "BRT", tracking_numero: "1Z999AA", tracking_url: "https://brt.it/t?id=1Z999AA", arrivo_previsto: "2026-12-01" },
    // in orario, e senza tracking: resta solo il tasto per scriverlo
    { id: "r2", prodotto_id: "p2", fornitore_id: "f1", quantita: 100, data_ordine: "2026-11-28", stato: "ordinato" },
  ];
  const props = {
    prodottiShop: PROD, categorieProdotti: [], prodottiCategorie: [], prodottiImmagini: [],
    corsi: [], corsiDate: [], location: [], iscritti: [], kitDefinizioni: [], corsiKitProdotti: [],
    logisticaKitEdizioni: [], fornitori: FORN, eventi: [], eventiMateriali: [],
    riordiniInCorso: RIORDINI, ricarica: async () => {}, onBack: () => {},
  };

  it("mostra corriere e numero, e il numero è un link che si apre fuori", async () => {
    rispondiCon({});
    const p = await monta(<PaginaAdvisor {...props} />);
    await attendi(150);
    const riga = p.nodo.querySelector('[data-spedizione="r1"]');
    expect(riga, "la riga della spedizione non c'è").toBeTruthy();
    expect(riga.textContent).toContain("BRT");
    expect(riga.textContent).toContain("1Z999AA");
    const link = riga.querySelector("[data-tracking-link]");
    expect(link.getAttribute("href")).toBe("https://brt.it/t?id=1Z999AA");
    expect(link.getAttribute("target")).toBe("_blank");
    // senza `noopener` la pagina aperta può toccare quella che l'ha aperta
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("segna in rosso quello in ritardo, e dice da quanto", async () => {
    rispondiCon({});
    const p = await monta(<PaginaAdvisor {...props} />);
    await attendi(150);
    expect(p.nodo.querySelector('[data-riordino="r1"]').getAttribute("data-in-ritardo")).toBe("si");
    expect(p.nodo.querySelector('[data-riordino="r2"]').getAttribute("data-in-ritardo")).toBeNull();
    expect(p.nodo.querySelector('[data-riordino="r1"]').textContent).toContain("di ritardo");
  });

  it("e il filtro «in ritardo» lascia solo quelli", async () => {
    rispondiCon({});
    const p = await monta(<PaginaAdvisor {...props} />);
    await attendi(150);
    const filtro = p.nodo.querySelector("[data-filtro-ritardo]");
    expect(filtro.textContent).toContain("In ritardo (1)");
    expect(p.nodo.querySelector('[data-riordino="r2"]')).toBeTruthy();
    await clicca(filtro);
    expect(p.nodo.querySelector('[data-riordino="r1"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-riordino="r2"]'), "il filtro non ha tolto quello in orario").toBeNull();
    // e si disfa
    await clicca(p.nodo.querySelector("[data-filtro-ritardo]"));
    expect(p.nodo.querySelector('[data-riordino="r2"]')).toBeTruthy();
  });

  it("il pannello scrive i quattro campi, e SOLO quelli, su quel riordino", async () => {
    const scritte = [];
    rispondiCon({
      riordini_in_corso: (corpo, url) => { if (corpo) scritte.push({ corpo, url }); return [{ id: "r2" }]; },
    });
    const p = await monta(<PaginaAdvisor {...props} />);
    await attendi(150);
    await clicca(p.nodo.querySelector('[data-apri-spedizione="r2"]'));
    await scrivi(p.nodo.querySelector("[data-campo-corriere]"), "GLS");
    await scrivi(p.nodo.querySelector("[data-campo-tracking]"), " 42-ABC ");
    await scrivi(p.nodo.querySelector("[data-campo-arrivo]"), "2026-12-20");
    await clicca(p.tasto("Salva spedizione"));
    await attendi(150);
    expect(scritte.length, "non ha scritto niente").toBe(1);
    expect(scritte[0].corpo).toEqual({
      corriere: "GLS", tracking_numero: "42-ABC", tracking_url: null, arrivo_previsto: "2026-12-20",
    });
    expect(scritte[0].url).toContain("id=eq.r2");
  });

  it("e un indirizzo che non è un indirizzo web lo DICE, prima di salvare", async () => {
    rispondiCon({});
    const p = await monta(<PaginaAdvisor {...props} />);
    await attendi(150);
    await clicca(p.nodo.querySelector('[data-apri-spedizione="r2"]'));
    expect(p.nodo.querySelector("[data-url-non-valido]")).toBeNull();
    await scrivi(p.nodo.querySelector("[data-campo-tracking-url]"), "brt.it/t");
    expect(p.nodo.querySelector("[data-url-non-valido]")).toBeTruthy();
  });

  it("LA RICEZIONE NON SI TOCCA: il tasto «Ricevuto» è sempre quello", () => {
    // era la richiesta esplicita: «non toccare la logica di ricezione e
    // carico magazzino». Il carico passa da `muoviStock` con la sua
    // origine, e il tracking non deve averci messo le mani.
    const app = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");
    const i = app.indexOf("async function confermaRicezione()");
    const blocco = app.slice(i, app.indexOf("async function", i + 10));
    expect(blocco).toContain('origine: "ricezione_ordine"');
    expect(blocco).toContain('stato: "ricevuto"');
    for (const c of CAMPI_TRACKING) expect(blocco, `confermaRicezione tocca ${c}`).not.toContain(c);
  });
});
