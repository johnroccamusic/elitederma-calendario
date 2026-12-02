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
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, haCosto, repartoDi, prezzoDaStampare,
  CHIAVE_REPARTI_ESCLUSI_ACQUISTI, CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI,
  CHIAVE_SENZA_SPEDIZIONE_ACQUISTI, SPEDIZIONE_PCT_DEFAULT,
} from "../src/prezzi/listinoAcquisti.js";
import {
  PAROLE, REPARTI, LINGUE, repartoTradotto, moneteDisponibili, importo, conSimbolo, cambiValidi,
} from "../src/prezzi/listinoAcquistiLingue.js";
import { creaListinoAcquistiPdf, LATO_FOTO, sembraUnFont } from "../src/prezzi/listinoAcquistiPdf.js";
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

  it("e scende quando la spedizione è tolta: è la somma del FOGLIO, non del costo pieno", () => {
    // due numeri diversi — uno in pagina, uno nel PDF — sarebbero il
    // difetto da cui viene tutta questa pagina
    const opzioni = { senzaSpedizione: ["p1"], spedizionePct: 30 };
    expect(totaleACosto(righeDelPdfAcquisti(LISTINO), opzioni)).toBe(117.84);  // 7,00 + 12,50 + 98,34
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


describe("la spunta che toglie la spedizione", () => {
  // «un altro flag vicino a ciascun prodotto che cliccato decurta dal
  // prezzo di acquisto il 30% che è il prezzo della spedizione»
  it("senza spunta il prezzo è quello pieno", () => {
    expect(prezzoDaStampare(LISTINO[0])).toBe(10);
    expect(prezzoDaStampare(LISTINO[0], { senzaSpedizione: ["p2"], spedizionePct: 30 })).toBe(10);
  });

  it("con la spunta toglie il 30% DEL prezzo: 10,00 diventa 7,00", () => {
    // è la lettura letterale della frase. L'altra possibile — il 30%
    // come ricarico già dentro, cioè 10 / 1,30 = 7,69 — darebbe
    // settantanove centesimi in più per pezzo, e sta scritta accanto
    // alla funzione perché il giorno che fosse quella si cambia lì.
    expect(prezzoDaStampare(LISTINO[0], { senzaSpedizione: ["p1"], spedizionePct: 30 })).toBe(7);
    expect(prezzoDaStampare(LISTINO[3], { senzaSpedizione: ["p4"], spedizionePct: 30 })).toBe(68.84);
  });

  it("la percentuale si cambia, e non è scritta nel codice", () => {
    expect(SPEDIZIONE_PCT_DEFAULT).toBe(30);
    expect(prezzoDaStampare(LISTINO[0], { senzaSpedizione: ["p1"], spedizionePct: 50 })).toBe(5);
  });

  it("una percentuale storta non fa un prezzo storto: vale il pieno", () => {
    // meglio il prezzo pieno che uno negativo o inventato
    [0, -10, 100, 150, NaN, null].forEach((pct) => {
      expect(prezzoDaStampare(LISTINO[0], { senzaSpedizione: ["p1"], spedizionePct: pct })).toBe(10);
    });
  });

  it("e su un prodotto senza costo non c'è niente da togliere", () => {
    expect(prezzoDaStampare(LISTINO[2], { senzaSpedizione: ["p3"], spedizionePct: 30 })).toBe(null);
  });
});

describe("le tre lingue", () => {
  it("ogni parola del listino ha tutte e tre", () => {
    // una parola che manca in una lingua è una colonna muta su un foglio
    // che promette tre lingue
    Object.entries(PAROLE).forEach(([chiave, v]) => {
      LINGUE.forEach((l) => {
        expect(String(v[l] || "").trim(), `${chiave}.${l}`).not.toBe("");
      });
    });
  });

  it("e ogni reparto del catalogo è tradotto", () => {
    ["PIGMENTI", "AGHI", "LAMINAZIONE", "LASH EXTENSION", "ALTRI PRODOTTI"].forEach((n) => {
      expect(REPARTI[n], n).toBeTruthy();
      expect(REPARTI[n].en).toBeTruthy();
      expect(REPARTI[n].zh).toBeTruthy();
    });
  });

  it("un reparto che non conosco resta in italiano, non diventa un buco", () => {
    expect(repartoTradotto("REPARTO NUOVO")).toEqual({ it: "REPARTO NUOVO", en: "REPARTO NUOVO", zh: "REPARTO NUOVO" });
  });
});

describe("le tre monete", () => {
  it("senza cambi il foglio esce solo in euro", () => {
    // un cambio inventato sarebbe un prezzo falso su un foglio che va a
    // un fornitore, e nessuno lo metterebbe in dubbio
    expect(moneteDisponibili(null).map((m) => m.codice)).toEqual(["EUR"]);
    expect(moneteDisponibili({ usd: 0, cny: null }).map((m) => m.codice)).toEqual(["EUR"]);
  });

  it("con un cambio solo esce quella moneta e basta", () => {
    expect(moneteDisponibili({ usd: 1.08 }).map((m) => m.codice)).toEqual(["EUR", "USD"]);
  });

  it("con tutti e due, tre colonne", () => {
    const m = moneteDisponibili({ usd: 1.08, cny: 7.85 });
    expect(m.map((x) => x.codice)).toEqual(["EUR", "USD", "CNY"]);
    expect(m[2].simbolo).toBe("\u00A5");
  });

  it("converte dall'euro e arrotonda alla fine", () => {
    const [, usd, cny] = moneteDisponibili({ usd: 1.08, cny: 7.85 });
    expect(importo(10, usd)).toBe(10.8);
    expect(importo(98.34, cny)).toBe(771.97);
    expect(importo(null, usd)).toBe(null);
  });

  it("e scrive ogni moneta come si scrive", () => {
    const [eur, usd, cny] = moneteDisponibili({ usd: 1.08, cny: 7.85 });
    // virgola per euro e yuan, punto per il dollaro: un listino che le
    // scrive tutte uguali si legge come tradotto male
    expect(conSimbolo(10, eur)).toBe("\u20AC 10,00");
    expect(conSimbolo(10.8, usd)).toBe("$ 10.80");
    expect(conSimbolo(78.5, cny)).toBe("\u00A5 78,50");
    expect(conSimbolo(null, eur)).toBe("-");
  });

  it("un cambio negativo o non numerico vale come assente", () => {
    expect(cambiValidi({ usd: -1, cny: "x" })).toEqual({ usd: null, cny: null, data: null });
  });
});

describe("il font cinese", () => {
  it("si riconosce dalla firma del file, non dal nome", () => {
    // una pagina HTML scambiata per font fa esplodere `embedFont` a metà
    // documento, e il listino non esce affatto
    expect(sembraUnFont(new Uint8Array([0x00, 0x01, 0x00, 0x00]))).toBe(true);   // TrueType
    expect(sembraUnFont(new Uint8Array([0x4f, 0x54, 0x54, 0x4f]))).toBe(true);   // OTTO
    expect(sembraUnFont(new TextEncoder().encode("<!doctype html>"))).toBe(false);
    expect(sembraUnFont(new Uint8Array([1, 2]))).toBe(false);
    expect(sembraUnFont(null)).toBe(false);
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

  it("la spunta della spedizione sta su ogni riga e scrive nella sua chiave", async () => {
    const p = await pagina();
    await clicca(p.nodo.querySelector('[data-spedizione-spunta="Arizona"]'));
    await attendi(120);
    expect(valoreScritto(CHIAVE_SENZA_SPEDIZIONE_ACQUISTI)).toEqual(["p1"]);
    // e il prezzo scende subito, col pieno barrato accanto: un prezzo
    // più basso degli altri senza niente accanto si legge come un altro
    // prezzo, non come lo stesso senza trasporto
    const cella = p.nodo.querySelector('[data-costo="Arizona"]');
    expect(cella.textContent).toContain("7,00");
    expect(cella.textContent).toContain("10,00");
  });

  it("e il totale del foglio scende con lei", async () => {
    const p = await pagina();
    expect(p.nodo.querySelector("[data-nel-pdf]").textContent).toContain("120,84");
    await clicca(p.nodo.querySelector('[data-spedizione-spunta="Arizona"]'));
    await attendi(120);
    expect(p.nodo.querySelector("[data-nel-pdf]").textContent).toContain("117,84");
  });

  it("su un prodotto senza costo la spunta della spedizione è spenta", async () => {
    const p = await pagina();
    expect(p.nodo.querySelector('[data-spedizione-spunta="Ago 5 Magnum"]').disabled).toBe(true);
  });

  it("senza cambi scritti dice che il foglio esce solo in euro", async () => {
    const p = await pagina();
    expect(p.testo()).toContain("solo in euro");
    expect(p.nodo.querySelector('[data-altre-monete="Arizona"]')).toBeFalsy();
  });

  it("scritti i cambi, ogni riga mostra anche dollari e yuan", async () => {
    const p = await pagina();
    await scrivi(p.nodo.querySelector("[data-cambio-usd]"), "1,08");
    await scrivi(p.nodo.querySelector("[data-cambio-cny]"), "7,85");
    await clicca(p.tasto("Salva i cambi"));
    await attendi(150);
    const salvati = valoreScritto("listino_acquisti_cambi");
    expect(salvati.usd).toBe(1.08);
    expect(salvati.cny).toBe(7.85);
    // LA DATA LA SCRIVE IL SALVATAGGIO, non chi batte: un cambio con una
    // data messa a mano può dire «oggi» su un numero di tre mesi fa
    expect(salvati.data).toBeTruthy();
    const altre = p.nodo.querySelector('[data-altre-monete="Arizona"]');
    expect(altre.textContent).toContain("10.80");
    expect(altre.textContent).toContain("78,50");
  });

  it("i reparti si leggono nelle tre lingue", async () => {
    const p = await pagina();
    const banda = p.nodo.querySelector('[data-reparto-tradotto="PIGMENTI"]');
    expect(banda.textContent).toContain("PIGMENTS");
    expect(banda.textContent).toContain("色料");
  });

  it("e dice che il cinese nel PDF ha bisogno di un font", async () => {
    // un foglio che promette tre lingue e ne stampa due è peggio di un
    // foglio in due lingue: si dice PRIMA di generare
    const p = await pagina();
    expect(p.nodo.querySelector("[data-font-cinese]").getAttribute("data-font-cinese")).toBe("no");
    expect(p.testo()).toContain("Il cinese nel PDF ha bisogno di un font");
    expect(p.nodo.querySelector("[data-carica-font]")).toBeTruthy();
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

  it("con i cambi esce in tre monete, senza esce in euro", async () => {
    database();
    const solo = await creaListinoAcquistiPdf(LISTINO, opzioni);
    expect(solo.monete).toEqual(["EUR"]);
    const tre = await creaListinoAcquistiPdf(LISTINO, { ...opzioni, cambi: { usd: 1.08, cny: 7.85, data: "02/12/2026" } });
    expect(tre.monete).toEqual(["EUR", "USD", "CNY"]);
    expect(String.fromCharCode(...tre.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("la spedizione tolta abbassa il totale del foglio", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { ...opzioni, senzaSpedizione: ["p1"], spedizionePct: 30 });
    expect(r.totale).toBe(117.84);
  });

  it("senza font il cinese non esce, e il PDF lo DICE", async () => {
    // è l'unica difesa contro un foglio che promette tre lingue e ne
    // stampa due: `soloWinAnsi` butta via i caratteri cinesi in silenzio
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, opzioni);
    expect(r.cinese).toBe(false);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("e un file che non è un font non lo fa nemmeno provare", async () => {
    // `embedFont` su una pagina HTML esplode a metà documento, e il
    // listino non uscirebbe affatto
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { ...opzioni, fontCinese: new TextEncoder().encode("<!doctype html>") });
    expect(r.cinese).toBe(false);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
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
