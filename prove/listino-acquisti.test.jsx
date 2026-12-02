// LISTINO ACQUISTI. 02/12/2026.
//
// Il titolare: «mi devi fare una nuova area in magazzino/shop che si
// chiama listino acquisti, che è un listino con immagini nome del
// prodotto e prezzo di acquisto di ogni prodotto, divisi per categorie
// come tutti gli altri listini, con un flag che se attivato esclude o la
// categoria o il prodotto e un tasto per generare un pdf. In questo
// listino le immagini sono grandi il doppio del solito.»
//
// Tre cose si guardano qui: la regola che decide cosa entra nel foglio
// (pura, e la usano sia la pagina sia il PDF — un secondo filtro
// direbbe un numero promesso e un foglio diverso), la pagina montata con
// le due spunte premute davvero, e il PDF generato per davvero: un
// carattere fuori WinAnsi o un font non innestato lo fanno fallire a
// metà strada, e nessuna prova sulla struttura lo vedrebbe.
import { describe, it, expect } from "vitest";
import React from "react";
import PaginaListinoAcquisti from "../src/prezzi/PaginaListinoAcquisti.jsx";
import {
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, haCosto, repartoDi,
  CHIAVE_REPARTI_ESCLUSI_ACQUISTI, CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI,
} from "../src/prezzi/listinoAcquisti.js";
import { creaListinoAcquistiPdf, LATO_FOTO } from "../src/prezzi/listinoAcquistiPdf.js";
import { monta, attendi, clicca, scrivi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

// quattro prodotti su tre reparti, con i numeri veri del catalogo: uno
// senza costo (il caso che non deve finire nel foglio) e un kit, il cui
// costo viene dalla distinta e lo fa il database
const LISTINO = [
  { id: "p1", nome: "Arizona", tipo: "semplice", blocco: "PIGMENTI", blocco_ordine: 1, costo_acquisto: 10, foto_url: "https://x/a.jpg" },
  { id: "p2", nome: "Alaska", tipo: "semplice", blocco: "PIGMENTI", blocco_ordine: 1, costo_acquisto: 12.5, foto_url: null },
  { id: "p3", nome: "Ago 5 Magnum", tipo: "semplice", blocco: "AGHI", blocco_ordine: 4, costo_acquisto: null, foto_url: "https://x/b.jpg" },
  { id: "p4", nome: "Kit laminazione", tipo: "bundle", blocco: "LAMINAZIONE", blocco_ordine: 7, costo_acquisto: 98.34, foto_url: "https://x/c.jpg" },
];

describe("le regole del listino acquisti", () => {
  it("divide per reparto, nell'ordine del menu del sito", () => {
    const reparti = repartiDelListinoAcquisti(LISTINO);
    expect(reparti.map((r) => r.nome)).toEqual(["PIGMENTI", "AGHI", "LAMINAZIONE"]);
    // e dentro un reparto in ordine alfabetico, come ogni altra lista di
    // prodotti dell'app: con trenta pigmenti che si somigliano, trovare
    // quello che si ha in mano vuol dire leggerli tutti
    expect(reparti[0].righe.map((r) => r.nome)).toEqual(["Alaska", "Arizona"]);
  });

  it("la banda dice quanti di quel reparto hanno davvero un costo", () => {
    const reparti = repartiDelListinoAcquisti(LISTINO);
    expect(reparti[0].conCosto).toBe(2);
    expect(reparti[1].conCosto).toBe(0);   // l'ago non ha costo
  });

  it("senza costo d'acquisto un prodotto resta fuori", () => {
    // su un listino acquisti una riga col trattino al posto del prezzo
    // non è un prodotto da ordinare, è un buco
    expect(haCosto(LISTINO[2])).toBe(false);
    expect(righeDelPdfAcquisti(LISTINO).map((r) => r.id)).toEqual(["p1", "p2", "p4"]);
  });

  it("la spunta del reparto toglie tutto il reparto", () => {
    const dentro = righeDelPdfAcquisti(LISTINO, { reparti: ["PIGMENTI"] });
    expect(dentro.map((r) => r.id)).toEqual(["p4"]);
  });

  it("e la spunta di un prodotto toglie solo quello", () => {
    const dentro = righeDelPdfAcquisti(LISTINO, { prodotti: ["p1"] });
    expect(dentro.map((r) => r.id)).toEqual(["p2", "p4"]);
  });

  it("le due esclusioni si sommano, e a zero non resta niente", () => {
    expect(righeDelPdfAcquisti(LISTINO, { reparti: ["PIGMENTI"], prodotti: ["p4"] })).toEqual([]);
  });

  it("il valore a costo è la somma di quello che si stampa", () => {
    expect(totaleACosto(righeDelPdfAcquisti(LISTINO))).toBe(120.84);
    expect(totaleACosto([])).toBe(0);
  });

  it("il reparto si legge per NOME, non per numero", () => {
    // il numero cambierebbe significato il giorno che qualcuno riordina
    // il menu del sito, e l'esclusione salvata punterebbe altrove
    expect(repartoDi({ blocco: "PIGMENTI", blocco_ordine: 1 })).toBe("PIGMENTI");
    expect(repartoDi({ blocco: null, blocco_ordine: 99 })).toBe("ALTRI PRODOTTI");
    expect(repartoDi(null)).toBe("ALTRI PRODOTTI");
  });

  it("senza righe non inventa niente", () => {
    expect(repartiDelListinoAcquisti(null)).toEqual([]);
    expect(righeDelPdfAcquisti(null)).toEqual([]);
  });
});

describe("le immagini sono grandi il doppio del solito", () => {
  it("nel PDF il quadrato è 60, il doppio dei 30 del listino rivenditore", () => {
    expect(LATO_FOTO).toBe(60);
  });

  it("e in pagina 68, il doppio dei 34 delle altre liste di prodotti", async () => {
    const p = await pagina();
    const foto = p.nodo.querySelector('[data-foto="Arizona"]');
    expect(foto).toBeTruthy();
    expect(Number(foto.getAttribute("width"))).toBe(68);
  });
});

// ---------------------------------------------------------------------
const scritte = [];
function database(extra = {}) {
  scritte.length = 0;
  return rispondiCon({
    "/auth/v1/user": { id: "u1" },
    "v_prezzi_listini": LISTINO,
    "impostazioni_layout_tabelle": (corpo) => { if (corpo) scritte.push(corpo); return corpo ? [{ chiave: "x" }] : []; },
    "intestazione_societa": { nome: "Elitederma" },
    ...extra,
  });
}
async function pagina() {
  database();
  const p = await monta(<PaginaListinoAcquisti onBack={() => {}} />);
  await attendi(150);
  return p;
}
const ultimaScritta = (chiave) => [...scritte].reverse().find((x) => (Array.isArray(x) ? x[0]?.chiave : x?.chiave) === chiave);
const valoreScritto = (chiave) => {
  const r = ultimaScritta(chiave);
  return Array.isArray(r) ? r[0]?.valore : r?.valore;
};

describe("la pagina", () => {
  it("elenca i reparti con la loro banda e il prezzo di acquisto", async () => {
    const p = await pagina();
    expect(p.nodo.querySelector('[data-reparto="PIGMENTI"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-reparto="AGHI"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-costo="Arizona"]').textContent).toContain("10,00");
    expect(p.nodo.querySelector('[data-costo="Kit laminazione"]').textContent).toContain("98,34");
  });

  it("dice quanti prodotti finiranno nel PDF, e quanto valgono a costo", async () => {
    const p = await pagina();
    const riquadro = p.nodo.querySelector("[data-nel-pdf]");
    expect(riquadro.getAttribute("data-nel-pdf")).toBe("3");
    expect(riquadro.textContent).toContain("120,84");
  });

  it("nomina i prodotti senza costo invece di farli sparire", async () => {
    const p = await pagina();
    const avviso = p.nodo.querySelector("[data-senza-costo]");
    expect(avviso.getAttribute("data-senza-costo")).toBe("1");
    expect(avviso.textContent).toContain("Ago 5 Magnum");
    // e la sua riga lo dice, con la spunta spenta: non c'è niente da
    // escludere, è già fuori
    expect(p.nodo.querySelector('[data-prodotto-spunta="Ago 5 Magnum"]').disabled).toBe(true);
  });

  it("togliendo la spunta a un reparto lo scrive nella SUA chiave", async () => {
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-reparto-spunta="PIGMENTI"]'));
    await attendi(120);
    expect(valoreScritto(CHIAVE_REPARTI_ESCLUSI_ACQUISTI)).toEqual(["PIGMENTI"]);
    // e NON nella chiave del listino rivenditori: sono due decisioni
    // diverse, e una chiave sola vorrebbe dire che una spunta di là
    // cambia il foglio di qua
    expect(ultimaScritta("listino_reparti_esclusi")).toBeFalsy();
    expect(p.nodo.querySelector("[data-nel-pdf]").getAttribute("data-nel-pdf")).toBe("1");
    expect(p.nodo.querySelector('[data-fuori="PIGMENTI"]')).toBeTruthy();
  });

  it("e a un prodotto solo lo scrive per id, nell'altra chiave", async () => {
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-prodotto-spunta="Arizona"]'));
    await attendi(120);
    expect(valoreScritto(CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI)).toEqual(["p1"]);
    expect(p.nodo.querySelector("[data-nel-pdf]").getAttribute("data-nel-pdf")).toBe("2");
  });

  it("col reparto escluso le sue spunte di prodotto non si toccano", async () => {
    // due spunte che dicono cose diverse sulla stessa riga non si
    // leggono: quella del prodotto si spegne
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-reparto-spunta="PIGMENTI"]'));
    await attendi(120);
    expect(p.nodo.querySelector('[data-prodotto-spunta="Arizona"]').disabled).toBe(true);
  });

  it("le righe escluse restano in elenco, smorzate", async () => {
    // nasconderle vorrebbe dire non poter più togliere la spunta: è la
    // regola del listino rivenditori del 18/11
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-reparto-spunta="PIGMENTI"]'));
    await attendi(120);
    expect(p.nodo.querySelector('[data-riga="Arizona"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-riga="Arizona"]').style.opacity).toBe("0.5");
  });

  it("la ricerca filtra quello che si vede, non quello che entra nel PDF", async () => {
    const p = await pagina();
    await scrivi(p.nodo.querySelector("[data-cerca]"), "arizona");
    await attendi(120);
    expect(p.nodo.querySelector('[data-riga="Arizona"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-riga="Alaska"]')).toBeFalsy();
    expect(p.nodo.querySelector("[data-nel-pdf]").getAttribute("data-nel-pdf")).toBe("3");
  });

  it("senza niente da stampare il tasto è spento e lo dice", async () => {
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-reparto-spunta="PIGMENTI"]'));
    await clicca(p.nodo.querySelector('[data-reparto-spunta="LAMINAZIONE"]'));
    await attendi(150);
    expect(p.tasto("Genera il PDF").disabled).toBe(true);
    expect(p.testo()).toContain("Non resta nessun prodotto");
  });

  it("e dice che non è un listino da consegnare", async () => {
    const p = await pagina();
    expect(p.testo()).toContain("Non è un listino da consegnare");
  });
});

describe("il PDF esce davvero", () => {
  // jsdom non impagina: qui si guarda che pdf-lib arrivi in fondo e che
  // stampi esattamente quello che il filtro gli ha dato — il conto che
  // torna è quello delle righe disegnate, non un secondo conto.
  const opzioni = { righeSocieta: ["ELITEDERMA Srl"], logo: null };

  it("con tutti i prodotti che hanno un costo", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, opzioni);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
    expect(r.prodotti).toBe(3);
    expect(r.reparti).toBe(2);        // AGHI non ha niente da stampare
    expect(r.totale).toBe(120.84);
    expect(r.pagine).toBeGreaterThan(0);
  });

  it("e con le esclusioni, che tolgono davvero le righe", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { ...opzioni, escluse: { reparti: ["PIGMENTI"], prodotti: [] } });
    expect(r.prodotti).toBe(1);
    expect(r.reparti).toBe(1);
    expect(r.totale).toBe(98.34);
  });

  it("un logo illeggibile non ferma il foglio", async () => {
    // un listino senza marchio è meno grave di un listino che non esce
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { ...opzioni, logo: new Uint8Array([1, 2, 3, 4]) });
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("e un nome con caratteri strani nemmeno", async () => {
    // un carattere fuori WinAnsi fa fallire pdf-lib a metà strada, e il
    // filtro `soloWinAnsi` è l'unica cosa che lo impedisce
    database();
    const strani = [{ ...LISTINO[0], nome: "Pigmento «Nerissimo» — 100% — ⚡ speciale", costo_acquisto: 9.9 }];
    const r = await creaListinoAcquistiPdf(strani, opzioni);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
    expect(r.prodotti).toBe(1);
  });
});
