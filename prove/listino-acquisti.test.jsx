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
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, haCosto, repartoDi, prezzoDaStampare, testoCineseDelFoglio,
  CHIAVE_REPARTI_ESCLUSI_ACQUISTI, CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI,
  CHIAVE_SENZA_SPEDIZIONE_ACQUISTI, SPEDIZIONE_PCT_DEFAULT,
} from "../src/prezzi/listinoAcquisti.js";
import {
  PAROLE, REPARTI, LINGUE, repartoTradotto, conteggioReparto, moneteDisponibili, importo, conSimbolo, cambiValidi,
} from "../src/prezzi/listinoAcquistiLingue.js";
import { creaListinoAcquistiPdf, LATO_FOTO, sembraUnFont, cineseSenzaGlifo } from "../src/prezzi/listinoAcquistiPdf.js";
import { fotoPerPdf } from "../src/prezzi/listinoPdf.js";
import {
  leggiCambiDelGiorno, cambiDiversi, dataItaliana, scriviCambio, frasesuiCambi,
  INDIRIZZO_CAMBI, FONTE_BCE, FONTE_MANO,
} from "../src/prezzi/cambi.js";
import { monta, attendi, clicca, scrivi } from "./aiuto.js";
import { act } from "react";
// «focusout» e non «blur»: React ascolta alla radice e blur non bolle,
// quindi il salvataggio non partirebbe mai e la prova sembrerebbe
// accusare il codice (lezione del 14/11/2026).
const act2 = (f) => act(async () => { f(); });
import { rispondiCon } from "./preparazione.js";
import fs from "node:fs";
import path from "node:path";

// quattro prodotti su tre reparti, con i numeri veri del catalogo: uno
// senza costo (il caso che non deve finire nel foglio) e un kit, il cui
// costo viene dalla distinta e lo fa il database
const LISTINO = [
  // «Arizona» è un nome di colore: si chiama uguale in tutte e tre le
  // lingue, ed è la traduzione giusta — un fornitore lo cerca così
  { id: "p1", nome: "Arizona", tipo: "semplice", blocco: "PIGMENTI", blocco_ordine: 1, costo_acquisto: 10, foto_url: "https://x/a.jpg",
    nome_en: "Arizona", nome_zh: "Arizona", nome_tradotto_il: "2026-12-02T10:00:00Z" },
  { id: "p2", nome: "Alaska", tipo: "semplice", blocco: "PIGMENTI", blocco_ordine: 1, costo_acquisto: 12.5, foto_url: null,
    nome_en: "Alaska", nome_zh: "Alaska", nome_tradotto_il: null },
  { id: "p3", nome: "Ago 5 Magnum", tipo: "semplice", blocco: "AGHI", blocco_ordine: 4, costo_acquisto: null, foto_url: "https://x/b.jpg",
    nome_en: "5 Magnum Needle", nome_zh: "5 排针", nome_tradotto_il: null },
  { id: "p4", nome: "Kit laminazione", tipo: "bundle", blocco: "LAMINAZIONE", blocco_ordine: 7, costo_acquisto: 98.34, foto_url: "https://x/c.jpg",
    nome_en: "Lash Lift Kit", nome_zh: "睫毛烫套装", nome_tradotto_il: "2026-12-02T10:00:00Z" },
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
    expect(cambiValidi({ usd: -1, cny: "x" })).toMatchObject({ usd: null, cny: null, data: null });
  });
});


describe("i cambi si prendono da soli, ogni giorno", () => {
  // «i cambi rilevi ogni giorno quelli aggiornati». La fonte è la BCE
  // via api.frankfurter.dev: la chiede il browser, quindi non serve
  // nessuna edge function da pubblicare.
  const risposta = (corpo, ok = true) => async () => ({ ok, json: async () => corpo });

  it("legge i cambi e LA LORO DATA, che non è «oggi»", async () => {
    // la BCE pubblica nei giorni lavorativi: di domenica il più recente
    // è quello di venerdì, e scrivere «oggi» su quel numero sarebbe una
    // data falsa su un foglio che va a un fornitore
    const c = await leggiCambiDelGiorno(risposta({ date: "2026-11-28", rates: { USD: 1.0856, CNY: 7.2306 } }));
    expect(c.usd).toBe(1.0856);
    expect(c.cny).toBe(7.2306);
    expect(c.data).toBe("28/11/2026");
    expect(c.fonte).toBe(FONTE_BCE);
  });

  it("chiede alla BCE, in euro, dollari e yuan", () => {
    expect(INDIRIZZO_CAMBI).toContain("base=EUR");
    expect(INDIRIZZO_CAMBI).toContain("USD");
    expect(INDIRIZZO_CAMBI).toContain("CNY");
  });

  it("una risposta storta non diventa un cambio: torna niente", async () => {
    // un cambio a zero vorrebbe dire un prezzo di zero dollari, cioè
    // «ve lo regaliamo»
    expect(await leggiCambiDelGiorno(risposta({ rates: { USD: 0, CNY: 7.2 } }))).toBe(null);
    expect(await leggiCambiDelGiorno(risposta({ rates: {} }))).toBe(null);
    expect(await leggiCambiDelGiorno(risposta({}, false))).toBe(null);
  });

  it("e se il sito è giù non lancia: il listino non si ferma per un cambio", async () => {
    expect(await leggiCambiDelGiorno(async () => { throw new Error("rete"); })).toBe(null);
  });

  it("una data che non si capisce si lascia vuota invece di inventarla", () => {
    expect(dataItaliana("2026-12-02")).toBe("02/12/2026");
    expect(dataItaliana("domani")).toBe(null);
    expect(dataItaliana(null)).toBe(null);
  });

  it("si riscrive solo se è cambiato qualcosa", () => {
    // salvare lo stesso numero a ogni apertura farebbe sembrare
    // «aggiornato oggi» un cambio fermo da venerdì
    const vecchi = { usd: 1.0856, cny: 7.2306, data: "02/12/2026" };
    expect(cambiDiversi(vecchi, { ...vecchi })).toBe(false);
    expect(cambiDiversi(vecchi, { ...vecchi, usd: 1.09 })).toBe(true);
    expect(cambiDiversi(vecchi, { ...vecchi, data: "03/12/2026" })).toBe(true);
    expect(cambiDiversi(vecchi, null)).toBe(false);
  });

  it("un cambio si scrive con quattro decimali, come lo pubblica la BCE", () => {
    // 7,23 al posto di 7,2306 su duecento prodotti si vede nel totale
    expect(scriviCambio(7.2306)).toBe("7,2306");
    expect(scriviCambio(1.0856)).toBe("1,0856");
    expect(scriviCambio(0)).toBe("-");
  });

  it("e si dice sempre da dove viene e di quando è", () => {
    expect(frasesuiCambi({ usd: 1.08, data: "02/12/2026", fonte: FONTE_BCE }))
      .toBe("cambio di riferimento BCE del 02/12/2026");
    expect(frasesuiCambi({ usd: 1.08, data: "02/12/2026", fonte: FONTE_MANO }))
      .toBe("cambio scritto a mano del 02/12/2026");
    expect(frasesuiCambi(null)).toBe(null);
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


describe("ogni singolo prodotto nelle tre lingue", () => {
  // Il titolare, guardando il listino appena fatto trilingue: «vedo i
  // titoli multi lingua ma non ogni singolo prodotto».
  it("il nome tradotto si legge sotto quello italiano, e si corregge lì", async () => {
    const p = await pagina();
    const en = p.nodo.querySelector('[data-nome-en="Kit laminazione"]');
    const zh = p.nodo.querySelector('[data-nome-zh="Kit laminazione"]');
    expect(en.value).toBe("Lash Lift Kit");
    expect(zh.value).toBe("睫毛烫套装");
  });

  it("correggendone uno, si salva e esce dal conto di quelli da rileggere", async () => {
    const p = await pagina();
    const en = p.nodo.querySelector('[data-nome-en="Kit laminazione"]');
    await scrivi(en, "Eyelash Lamination Kit");
    await act2(() => en.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true })));
    await attendi(150);
    const scritta = [...scritte].reverse().find((x) => x && x.nome_en === "Eyelash Lamination Kit");
    expect(scritta, "la correzione è stata scritta").toBeTruthy();
    // `nome_tradotto_il` si azzera: è esattamente ciò che quella data
    // serve a dire — «questo nome non l'ha ancora riletto nessuno»
    expect(scritta.nome_tradotto_il).toBe(null);
  });

  it("e la pagina dice quanti nomi non ha ancora riletto nessuno", async () => {
    const p = await pagina();
    const avviso = p.nodo.querySelector("[data-da-rileggere]");
    expect(avviso.getAttribute("data-da-rileggere")).toBe("2");
    expect(p.nodo.querySelector('[data-tradotto-auto="Arizona"]')).toBeTruthy();
    expect(p.nodo.querySelector('[data-tradotto-auto="Alaska"]'), "già riletto").toBeFalsy();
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
// Il codice senza le sue spiegazioni: i blocchi /* */ e le righe //,
// lasciando stare i «//» che stanno dentro un indirizzo (https://).
function senzaCommenti(testo) {
  return testo
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((r) => r.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

function database(extra = {}) {
  scritte.length = 0;
  return rispondiCon({
    "/auth/v1/user": { id: "u1" },
    "v_listino_acquisti": LISTINO,
    "prodotti_shop": (corpo) => { if (corpo) scritte.push(corpo); return corpo ? [{ id: "p1" }] : LISTINO.map((r) => ({ id: r.id, nome_en: r.nome_en, nome_zh: r.nome_zh, nome_tradotto_il: r.nome_tradotto_il })); },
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
    await clicca(p.tasto("Usa questi cambi"));
    await attendi(150);
    const salvati = valoreScritto("listino_acquisti_cambi");
    expect(salvati.usd).toBe(1.08);
    expect(salvati.cny).toBe(7.85);
    expect(salvati.data).toBeTruthy();
    // marcato «a mano»: così l'aggiornamento automatico non disfa una
    // decisione in silenzio
    expect(salvati.fonte).toBe(FONTE_MANO);
    const altre = p.nodo.querySelector('[data-altre-monete="Arizona"]');
    expect(altre.textContent).toContain("10.80");
    expect(altre.textContent).toContain("78,50");
  });

  it("all'apertura prova a leggere i cambi da sola", async () => {
    // «i cambi rilevi ogni giorno quelli aggiornati»: la pagina li
    // chiede appena si apre, e se non arrivano lo dice invece di
    // lasciare credere che il foglio sia in tre monete
    const chiamate = [];
    rispondiCon({
      "/auth/v1/user": { id: "u1" },
      "v_listino_acquisti": LISTINO,
      "impostazioni_layout_tabelle": [],
      "intestazione_societa": { nome: "Elitederma" },
      "frankfurter": (corpo, indirizzo) => { chiamate.push(indirizzo); return { date: "2026-12-02", rates: { USD: 1.0856, CNY: 7.2306 } }; },
    });
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} />);
    await attendi(250);
    expect(chiamate.length, "ha chiesto i cambi").toBeGreaterThan(0);
    expect(chiamate[0]).toContain("base=EUR");
    // e da lì in poi il foglio è in tre monete, con la data della BCE
    expect(p.nodo.querySelector("[data-stato-cambi]").textContent).toContain("BCE");
    expect(p.nodo.querySelector("[data-stato-cambi]").textContent).toContain("02/12/2026");
    expect(p.nodo.querySelector('[data-altre-monete="Arizona"]')).toBeTruthy();
  });

  it("se i cambi non arrivano non si ferma, e lo dice", async () => {
    // un cambio vecchio dichiarato è molto meglio di un cambio nuovo
    // inventato — e di un listino che non esce
    const p = await pagina();
    await attendi(150);
    expect(p.testo()).toContain("solo in euro");
    expect(p.tasto("Genera il PDF").disabled).toBe(false);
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

  it("IL FONT STA NELL'APP, ed è un font per davvero", () => {
    // 02/12/2026: il font e' stato messo in public/ perche' caricarlo a
    // mano era un passaggio che poteva andare storto, ed era andato
    // storto -- un Noto Sans TC (tradizionale) al posto di un SC. Questa
    // prova e' l'unica cosa che impedisce che quel file si perda, o che
    // al suo posto finisca una pagina HTML: senza, il cinese si
    // spegnerebbe in silenzio e lo scoprirebbe un fornitore.
    const f = fs.readFileSync(path.join(process.cwd(), "public", "font-cinese.ttf"));
    expect(sembraUnFont(new Uint8Array(f))).toBe(true);
    expect(f.length).toBeGreaterThan(1000000);  // un CJK pesa megabyte: un file piccolo non e' un font cinese
  });

  it("e col font dell'app non offre una sostituzione che non cambierebbe niente", async () => {
    // il caricamento scrive nel SECCHIO, che il file dell'app copre
    // perche' viene letto per primo: un tasto «Sostituisci» li' sarebbe
    // un tasto che non puo' riuscire
    // una `Response` vera: il font arriva come BYTE, non come JSON
    database({ "/font-cinese.ttf": new Response(new Uint8Array([0x00, 0x01, 0x00, 0x00, 9, 9, 9, 9]), { status: 200 }) });
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} />);
    await attendi(200);
    expect(p.nodo.querySelector("[data-font-cinese]").getAttribute("data-font-cinese")).toBe("si");
    expect(p.testo()).toContain("è dentro l’app");
    expect(p.nodo.querySelector("[data-sostituisci-font]")).toBeFalsy();
    expect(p.nodo.querySelector("[data-carica-font]")).toBeFalsy();
  });

  it("e dice quanti prodotti non hanno una foto", async () => {
    // la riga senza immagine si legge come un guasto: quella volta il
    // guasto c'era (le foto nostre non passavano dal ponte), ma per
    // questi la foto non esiste in anagrafica, e dirlo è l'unico modo
    // di non far cercare un difetto che non c'è
    const p = await pagina();
    const avviso = p.nodo.querySelector("[data-senza-foto]");
    expect(avviso).toBeTruthy();
    expect(avviso.textContent).toContain("senza immagine");
  });

  it("e dice che non è un listino da consegnare", async () => {
    const p = await pagina();
    expect(p.testo()).toContain("Non è un listino da consegnare");
  });
});

describe("il listino ACQUISTI non e\u0300 il listino di vendita", () => {
  // Il titolare: «nel listino che stiamo lavorando non vedo i rotoloni,
  // l'olio johnson, cotton fioc. Come mai». Perché leggeva
  // `v_prezzi_listini`, che è il listino di VENDITA e vuole un prezzo di
  // vendita: quella roba si compra e non si vende. Erano 196 prodotti,
  // sono 294.
  const FUORI = [
    { id: "f1", nome: "Olio Johnson", tipo: "semplice", blocco: "MATERIALI FUORI CATALOGO",
      blocco_ordine: 13, costo_acquisto: 2.05, foto_url: null, in_vendita: false,
      nome_en: "Johnson Oil / Mineral Oil", nome_zh: "强生油 / 矿物油", nome_tradotto_il: null },
    { id: "f2", nome: "Arizona", tipo: "semplice", blocco: "PIGMENTI", blocco_ordine: 1,
      costo_acquisto: 10, foto_url: null, in_vendita: true,
      nome_en: "Arizona", nome_zh: "Arizona", nome_tradotto_il: null },
  ];
  async function conFuoriCatalogo() {
    rispondiCon({
      "/auth/v1/user": { id: "u1" },
      "v_listino_acquisti": FUORI,
      "prodotti_shop": [],
      "impostazioni_layout_tabelle": [],
      "intestazione_societa": { nome: "Elitederma" },
    });
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} />);
    await attendi(200);
    return p;
  }

  it("ci sta dentro anche quello che si compra e non si vende", async () => {
    const p = await conFuoriCatalogo();
    expect(p.nodo.querySelector('[data-riga="Olio Johnson"]')).toBeTruthy();
    expect(p.nodo.querySelector("[data-nel-pdf]").getAttribute("data-nel-pdf")).toBe("2");
  });

  it("e lo dice sulla riga: e\u0300 il motivo per cui sta qui e non negli altri listini", async () => {
    const p = await conFuoriCatalogo();
    const riga = p.nodo.querySelector('[data-non-in-vendita="Olio Johnson"]');
    expect(riga).toBeTruthy();
    expect(riga.textContent).toContain("si compra, non si vende");
    // e un prodotto che si vende non porta nessuna riga in più
    expect(p.nodo.querySelector('[data-non-in-vendita="Arizona"]')).toBeFalsy();
  });

  it("«MATERIALI FUORI CATALOGO» è un reparto come gli altri, tradotto", async () => {
    const p = await conFuoriCatalogo();
    expect(p.nodo.querySelector('[data-reparto="MATERIALI FUORI CATALOGO"]')).toBeTruthy();
    const banda = p.nodo.querySelector('[data-reparto-tradotto="MATERIALI FUORI CATALOGO"]');
    expect(banda.textContent).toContain("OFF-CATALOGUE SUPPLIES");
    expect(banda.textContent).toContain("非目录物料");
  });

  it("e lo conosce anche il dizionario, come tutti gli altri", () => {
    expect(repartoTradotto("MATERIALI FUORI CATALOGO").en).toBe("OFF-CATALOGUE SUPPLIES");
    expect(repartoTradotto("MATERIALI FUORI CATALOGO").zh).toBe("非目录物料");
  });
});

describe("le guardie che rileggono il codice", () => {
  const leggi = (...parti) => fs.readFileSync(path.join(process.cwd(), ...parti), "utf8");

  it("la pagina legge il listino ACQUISTI e non quello di vendita", () => {
    // è il guasto che il titolare ha visto, e nessuna prova che monti la
    // pagina lo vedrebbe: il componente mostra fedelmente le righe che
    // gli arrivano, e con la vista sbagliata ne arrivano 196 invece di 294
    const sorgente = leggi("src", "prezzi", "PaginaListinoAcquisti.jsx");
    expect(sorgente).toContain("leggiListinoAcquisti()");
    expect(sorgente).not.toContain("leggiListino()");
    expect(leggi("src", "prezzi", "dati.js")).toContain('from("v_listino_acquisti")');
  });

  it("la vista degli acquisti chiede il COSTO, non il prezzo di vendita", () => {
    const sql = leggi("supabase", "migrations", "20261202200000_il_listino_acquisti_ha_la_sua_vista.sql");
    expect(sql).toContain("p.attivo is not false");
    // MAI la regola dell'altro listino
    expect(sql).not.toContain("prezzo_vendita > 0::numeric");
    expect(sql).toContain("MATERIALI FUORI CATALOGO");
    expect(sql).toContain("array_length(b.woo_cats, 1), 0) = 0 then 13");
    expect(sql).toMatch(/rollback/i);
  });

  it("e il reparto si decide in un posto solo, col controllo che lo tiene onesto", () => {
    expect(leggi("supabase", "migrations", "20261202200000_il_listino_acquisti_ha_la_sua_vista.sql"))
      .toContain("listino_blocco_ordine");
    const controllo = leggi("supabase", "migrations", "20261202210000_il_test_guarda_i_due_reparti.sql");
    expect(controllo).toContain("26. I DUE REPARTI");
    expect(controllo).toContain("v.blocco_ordine is distinct from a.blocco_ordine");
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

  it("un nome uguale in tutte le lingue non si stampa tre volte", () => {
    // pdf-lib comprime i flussi di testo, quindi quello che ha disegnato
    // non si rilegge dai byte: questa regola la tiene una GUARDIA sul
    // sorgente. Ventinove prodotti su centonovantasei si chiamano uguale
    // in tutte e tre le lingue — i nomi dei colori — e stamparli tre
    // volte di fila non è un listino trilingue, è una riga ripetuta.
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    expect(sorgente).toContain("p.nome_en && p.nome_en !== p.nome");
    expect(sorgente).toContain("p.nome_zh && p.nome_zh !== p.nome");
  });

  it("il font non dipende da chi chiama: fontkit se lo prende da se'", () => {
    // LA TRAPPOLA, e non si vede da nessuna prova che faccia un PDF:
    // `creaListinoAcquistiPdf` leggeva `fontkit` da quello che gli
    // passava chi lo chiama, e il RIPIEGO — `caricaPdfLibLocale`, cioè
    // quello che vale per chi non passa `getPdfLib` — fontkit non lo
    // contiene. Quindi bastava che la pagina si dimenticasse una prop e
    // il foglio «trilingue» usciva in DUE lingue, senza un errore e con
    // `cinese: false` che nessuno guarda. Ora se manca lo importa da sé.
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    expect(sorgente).toContain('import("@pdf-lib/fontkit")');
    // e lo fa SOLO quando un font c'è davvero: a chi stampa in due
    // lingue quel pacchetto non si deve scaricare
    expect(sorgente).toMatch(/if \(fontCineseDato && !fontkit\)/);
    // la destrutturazione di prima non deve tornare: è lei che legava
    // il cinese alla prop
    expect(sorgente).not.toMatch(/const \{[^}]*fontkit[^}]*\} = pdfLib/);
  });

  it("il conteggio della banda e' nelle tre lingue, e al singolare", () => {
    // TROVATO LEGGENDO IL FOGLIO VERO, non da una prova: la banda
    // scriveva `${n} products` — l'unica etichetta di sola lingua
    // inglese di un listino trilingue — e su un reparto da un prodotto
    // solo diceva «1 products». Su un foglio che va a un fornitore si
    // legge come sciatteria, ed e' la stessa famiglia dell'«EUR» al
    // posto di «€» del 18/11: jsdom non impagina, il documento si apre.
    expect(conteggioReparto(1).latino).toBe("1 prodotto · product");
    expect(conteggioReparto(2).latino).toBe("2 prodotti · products");
    expect(conteggioReparto(31).latino).toBe("31 prodotti · products");
    // il cinese il plurale non lo ha
    expect(conteggioReparto(1).zh).toBe(conteggioReparto(31).zh);
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    expect(sorgente).not.toContain("PAROLE.prodotti.en");
  });

  it("un reparto fuori dizionario non si stampa TRE VOLTE", () => {
    // `repartoTradotto` fa da ripiego sull'italiano, ed e' giusto — meglio
    // di un buco. Ma scritto tre volte di fila non e' «resta in
    // italiano», e' una riga ripetuta: la stessa regola dei nomi dei
    // prodotti, che la banda non aveva. Oggi tutti e quattordici i
    // reparti veri sono nel dizionario, quindi questa regola vale per il
    // giorno che qualcuno aggiunge una categoria al sito.
    const t = repartoTradotto("REPARTO NUOVO DEL SITO");
    expect(t.en).toBe("REPARTO NUOVO DEL SITO");
    expect(t.zh).toBe("REPARTO NUOVO DEL SITO");
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    expect(sorgente).toContain("t.en && t.en !== t.it");
    expect(sorgente).toMatch(/cinese && t\.zh && t\.zh !== t\.it/);
  });

  // UN FONTKIT FINTO che sa disegnare solo i caratteri che gli si dice.
  // Serve perché un CJK vero pesa dodici megabyte e nel banco non ci può
  // stare: la verifica col font vero è a mano (vedi CLAUDE.md), qui si
  // prova la DECISIONE, che è la parte che può tornare sbagliata.
  const fontkitChesa = (sa) => ({
    create: () => ({ hasGlyphForCodePoint: (cp) => sa.includes(String.fromCodePoint(cp)) }),
  });
  const FINTO = new Uint8Array([0x00, 0x01, 0x00, 0x00, 1, 2, 3, 4]);  // firma TrueType

  it("i caratteri che il font non sa disegnare si CONTANO", () => {
    const fk = fontkitChesa("产品");
    // le lettere latine non si guardano: le disegnano le Helvetica
    expect(cineseSenzaGlifo(fk, FINTO, "Ultra Clear 产品")).toEqual([]);
    expect(cineseSenzaGlifo(fk, FINTO, "产品 · 采购价")).toEqual(["采", "购", "价"]);
    // senza fontkit, senza byte o senza testo non si inventa niente
    expect(cineseSenzaGlifo(null, FINTO, "产品")).toEqual([]);
    expect(cineseSenzaGlifo(fk, null, "产品")).toEqual([]);
    expect(cineseSenzaGlifo({ create: () => { throw new Error("rotto"); } }, FINTO, "产品")).toEqual([]);
  });

  it("un font della lingua sbagliata NON disegna il cinese, e lo dice", async () => {
    // IL CASO VERO del 02/12/2026: caricato un Noto Sans TC (cinese
    // tradizionale) al posto di un SC, `embedFont` riusciva e il foglio
    // usciva con settanta buchi dentro le parole dicendo `cinese: true`.
    // Un buco nella CORNICE — intestazioni, reparti, piede — vuol dire
    // font di un'altra lingua: lì il cinese non si disegna affatto,
    // perché mezzo foglio di parole bucate è peggio di un foglio in due
    // lingue dichiarato.
    database();
    const pdfLib = await import("pdf-lib");
    const r = await creaListinoAcquistiPdf(LISTINO, {
      ...opzioni, fontCinese: FINTO,
      getPdfLib: async () => ({ ...pdfLib, fontkit: fontkitChesa("品") }),
    });
    expect(r.fontDellaLinguaSbagliata).toBe(true);
    expect(r.cinese).toBe(false);
    expect(r.cineseMancanti.length).toBeGreaterThan(0);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("e un font che copre la cornice non si butta per un nome", async () => {
    // un carattere raro in UN nome di prodotto non deve portarsi via il
    // cinese delle altre centonovantacinque righe: si disegna e si dice
    database();
    const righe = [...LISTINO, { id: "zz", nome: "Raro", nome_zh: "稀有字", costo_acquisto: 1, blocco: "AGHI", blocco_ordine: 4 }];
    // la cornice si ricava da QUELLE righe: aggiungere un reparto
    // aggiunge il suo nome, e un font che copre la cornice di prima non
    // copre per forza quella di adesso
    const { cornice } = testoCineseDelFoglio(righeDelPdfAcquisti(righe));
    const pdfLib = await import("pdf-lib");
    const r = await creaListinoAcquistiPdf(righe, {
      ...opzioni, fontCinese: FINTO, getPdfLib: async () => ({ ...pdfLib, fontkit: fontkitChesa(cornice) }),
    });
    expect(r.fontDellaLinguaSbagliata).toBe(false);
    expect(r.cineseMancanti).toContain("稀");
  });

  it("sul foglio la spedizione tolta NON si annuncia", () => {
    // 02/12/2026, il titolare guardando il listino generato: «questa
    // frase non ci deve essere». Quel 30% è un conto nostro, e il foglio
    // va al fornitore. La guardia sta qui perché il commento che
    // c'era argomentava il contrario — «un prezzo più basso senza una
    // parola accanto si legge come un prezzo diverso» — quindi è
    // esattamente il genere di riga che qualcuno rimette credendo di
    // correggere una dimenticanza.
    // SENZA I COMMENTI: al primo giro questa prova è inciampata nella
    // PROPRIA spiegazione, che cita la frase tolta — una prova che non
    // distingue il codice dalla sua spiegazione protegge niente e accusa
    // a caso (già pagato il 24/11/2026).
    const sorgente = senzaCommenti(fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8"));
    expect(sorgente).not.toContain("shipping excluded");
    expect(sorgente).not.toContain("PAROLE.senzaSpedizione");
    // e il prezzo scende lo stesso: la spunta fa quello che ha sempre fatto
    expect(prezzoDaStampare({ id: "p1", costo_acquisto: 10 }, { senzaSpedizione: new Set(["p1"]), spedizionePct: 30 })).toBe(7);
  });

  it("una foto NOSTRA non passa dal ponte, e cosi' si vede", async () => {
    // 02/12/2026, il titolare su una riga senza immagine: «perche' qui
    // manca l'immagine? sul listino c'e'». `immagine-prodotto` esiste
    // perche' il sito non manda il permesso di leggere i suoi byte da
    // un'altra origine, e ammette SOLO gli indirizzi del sito: una foto
    // caricata dall'app, che sta nel nostro secchio, veniva rifiutata
    // con un 400 e il PDF la saltava in silenzio. Misurato: 78 prodotti
    // su 299 nel listino acquisti e 6 su 196 in quello di vendita --
    // cioe' il difetto c'era da sempre, anche sul listino rivenditori.
    const base = import.meta.env.VITE_SUPABASE_URL;
    const chieste = [];
    globalThis.fetch = async (u) => {
      chieste.push(String(u));
      return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { status: 200, headers: { "Content-Type": "image/png" } });
    };
    await fotoPerPdf(`${base}/storage/v1/object/public/shop-immagini/x.png`);
    expect(chieste[0]).toBe(`${base}/storage/v1/object/public/shop-immagini/x.png`);
    expect(chieste[0]).not.toContain("immagine-prodotto");
    // e quella del SITO continua a passare dal ponte: senza, il browser
    // non puo' leggerne i byte
    chieste.length = 0;
    await fotoPerPdf("https://elitederma.shop/wp-content/uploads/2025/04/foto.jpg");
    expect(chieste[0]).toContain("/functions/v1/immagine-prodotto?url=");
  });

  it("l'intestazione dei prezzi dice a cosa serve il foglio", () => {
    // 03/12/2026, parole del titolare: «nel listino in alto sui prezzi
    // c'è scritto prezzo di acquisto, ma deve diventare: prezzo di
    // acquisto attuale da abbassare». Questo foglio va al fornitore, e
    // l'intestazione dice perché glielo si manda.
    expect(PAROLE.prezzo.it).toBe("Prezzo di acquisto attuale da abbassare");
    expect(PAROLE.prezzo.en).toContain("to be reduced");
    expect(PAROLE.prezzo.zh).toContain("需下调");
    // ED È TRE VOLTE PIÙ LUNGA DI PRIMA: un titolo che sborda finisce
    // stampato sopra quello della colonna accanto — il guasto del
    // 18/11/2026 sul listino rivenditori — quindi si restringe invece
    // di accavallarsi.
    const sorgente = senzaCommenti(fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8"));
    expect(sorgente).toContain("staDentro");
    expect(sorgente).toContain("spazioTitolo");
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
