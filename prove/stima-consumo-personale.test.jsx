// LA STIMA DEL CONSUMO PERSONALE nel listino acquisti. 03/12/2026.
//
// Il titolare: «sarebbe possibile usare il calcolo consumi nell'app, per
// mettere vicino ad ogni prodotto del listino il calcolo dei prezzi
// stimati annui della nostra accademia? Una colonna disattivabile». Poi,
// alle due domande: il numero senza etichette di misura, e «si voglio
// dargli l'informazione» — cioè la colonna va anche nel PDF che legge il
// fornitore. Infine: «scrivi che sono numeri personali non la previsione
// delle vendite», e «l'etichetta della colonna deve essere "stima
// consumo personale"».
import React from "react";
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { rispondiCon } from "./preparazione.js";
import { monta, attendi, clicca } from "./aiuto.js";
import PaginaListinoAcquisti from "../src/prezzi/PaginaListinoAcquisti.jsx";
import { stimeAnnue, oggiLocale, unAnnoFa, mesiAvanti, meseDi, finestraMisurata, ultimoGiornoDi } from "../src/prezzi/consumoAnnuo.js";
import { PAROLE } from "../src/prezzi/listinoAcquistiLingue.js";
import { creaListinoAcquistiPdf } from "../src/prezzi/listinoAcquistiPdf.js";

const OGGI = "2026-12-03";
const LISTINO = [
  { id: "p1", nome: "Colla Ultra Clear 10ml", nome_en: "Ultra Clear Glue", nome_zh: "睫毛胶", costo_acquisto: 10, blocco: "COLLE DA EXTENSIONS", blocco_ordine: 2, foto_url: null, in_vendita: true },
  { id: "p2", nome: "Rotolo lettino", nome_en: "Bed roll", nome_zh: "床单卷", costo_acquisto: 4.5, blocco: "MATERIALI FUORI CATALOGO", blocco_ordine: 13, foto_url: null, in_vendita: false },
];

// due classi già fatte nell'anno misurato, due in arrivo
const CORSI = [{ id: "c1", nome: "PMU BASE", posti_max: 6 }];
const CORSI_DATE = [
  { id: "e1", corso_id: "c1", data_inizio: "2026-03-10", posti_max: 6 },
  { id: "e2", corso_id: "c1", data_inizio: "2026-09-10", posti_max: 6 },
  { id: "e3", corso_id: "c1", data_inizio: "2027-03-10", posti_max: 6 },
  { id: "e4", corso_id: "c1", data_inizio: "2027-09-10", posti_max: 6 },
];
const ISCRITTI = [
  { id: "i1", corso_data_id: "e1" }, { id: "i2", corso_data_id: "e1" },
  { id: "i3", corso_data_id: "e2" }, { id: "i4", corso_data_id: "e2" },
  { id: "i5", corso_data_id: "e3" },
];
// ogni edizione consuma 10 pezzi di p1 e niente di p2
const quantitaPerEdizione = () => ({ p1: 10 });

const scritte = [];
function database(extra = {}) {
  scritte.length = 0;
  return rispondiCon({
    "/auth/v1/user": { id: "u1" },
    "v_listino_acquisti": LISTINO,
    "prodotti_shop": (corpo) => { if (corpo) scritte.push(corpo); return corpo ? [{ id: "p1" }] : LISTINO.map((r) => ({ id: r.id, nome_en: r.nome_en, nome_zh: r.nome_zh })); },
    "impostazioni_layout_tabelle": (corpo) => { if (corpo) scritte.push(corpo); return corpo ? [{ chiave: "x" }] : []; },
    "intestazione_societa": { nome: "Elitederma" },
    ...extra,
  });
}
const conStimaProps = {
  corsi: CORSI, corsiDate: CORSI_DATE, iscritti: ISCRITTI,
  quantitaPerEdizione,
  venditePerProdotto: () => new Map([["p2", 24]]),
};

describe("il conto", () => {
  it("non è un conto nuovo: viene dal motore di «Calcolo consumi»", () => {
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "consumoAnnuo.js"), "utf8");
    expect(sorgente).toContain('from "../magazzino/consumi-previsti.js"');
    expect(sorgente).toContain("proiezione(");
    expect(sorgente).toContain("consumoPerAllieva(");
  });

  it("la finestra è un anno indietro e un anno avanti", () => {
    const r = stimeAnnue({ corsiDate: CORSI_DATE, corsi: CORSI, iscritti: ISCRITTI, quantitaPerEdizione, oggi: OGGI });
    // GLI ULTIMI DODICI MESI INTERI, non «da un anno fa a oggi»: quella
    // finestra tocca TREDICI mesi di calendario, e ventiquattro pezzi
    // venduti in un anno diventavano ventidue nella stima
    expect(r.dal).toBe("2025-12-01");
    expect(r.al).toBe("2026-11-30");
    expect(r.mesiMisurati).toBe(12);
    expect(finestraMisurata(OGGI)).toMatchObject({ dal: "2025-12-01", al: "2026-11-30" });
    expect(ultimoGiornoDi("2027-02")).toBe("2027-02-28");  // e gli anni bisestili li sa il calendario
    expect(ultimoGiornoDi("2028-02")).toBe("2028-02-29");
    expect(r.daMese).toBe("2026-12");
    expect(r.aMese).toBe("2027-11");
    expect(mesiAvanti(meseDi(OGGI), 11)).toBe("2027-11");
  });

  it("oggi si prende LOCALE e non in UTC", () => {
    // la lezione del 01/12/2026: `toISOString()` dà il giorno UTC, e
    // alle 00:40 italiane la finestra comincerebbe un giorno prima
    const mezzanotteEMezza = new Date(2026, 11, 3, 0, 30);
    expect(oggiLocale(mezzanotteEMezza)).toBe("2026-12-03");
    expect(unAnnoFa("2026-12-03")).toBe("2025-12-03");
  });

  it("un prodotto che sta nei kit ha una stima, e dice da dove viene", () => {
    const { stime } = stimeAnnue({ corsiDate: CORSI_DATE, corsi: CORSI, iscritti: ISCRITTI, quantitaPerEdizione, oggi: OGGI });
    const v = stime.get("p1");
    expect(v).toBeTruthy();
    expect(v.pezzi).toBeGreaterThan(0);
    expect(v.base).toBe("corsi");
  });

  it("un prodotto solo venduto ha una stima SUA, dalle vendite", () => {
    const { stime } = stimeAnnue({
      corsiDate: CORSI_DATE, corsi: CORSI, iscritti: ISCRITTI, quantitaPerEdizione,
      venditePerProdotto: new Map([["p2", 24]]), oggi: OGGI,
    });
    expect(stime.get("p2").base).toBe("vendite");
    // 24 pezzi in dodici mesi misurati = 2 al mese = 24 nell'anno avanti
    expect(stime.get("p2").pezzi).toBe(24);
  });

  it("UN PRODOTTO SENZA NIENTE NON STA NELLA MAPPA", () => {
    // `stimeAnnue` l'elenco dei prodotti non lo riceve nemmeno: puo'
    // rispondere solo su chi ha un consumo o una vendita, quindi uno
    // zero non lo PUO' inventare. Chi scrive un trattino al posto dello
    // zero e' la pagina, ed e' li' che quella regola si prova rossa.
    // Misurato il 03/12/2026: 72 prodotti su 299 sono in questo caso.
    const { stime } = stimeAnnue({ corsiDate: CORSI_DATE, corsi: CORSI, iscritti: ISCRITTI, quantitaPerEdizione, oggi: OGGI });
    expect(stime.has("p2")).toBe(false);
    expect(stime.get("p2")).toBeUndefined();
  });

  it("senza niente da cui stimare la mappa è vuota, non piena di zeri", () => {
    const { stime } = stimeAnnue({ corsiDate: [], corsi: [], iscritti: [], quantitaPerEdizione: () => ({}), oggi: OGGI });
    expect(stime.size).toBe(0);
  });

});

describe("le parole", () => {
  it("l'etichetta è quella dettata dal titolare", () => {
    expect(PAROLE.stima.it).toBe("Stima consumo personale");
    expect(PAROLE.stima.en).toBe("Estimated own consumption");
    expect(PAROLE.stima.zh).toBe("自用预计消耗量");
  });

  it("e il foglio scrive che NON è una previsione di vendita", () => {
    // «scrivi che sono numeri personali non la previsione delle
    // vendite»: una colonna di quantità accanto a dei prezzi, su un
    // foglio che legge il fornitore, si capisce come quanto pensiamo di
    // vendergli — che è un'altra cosa, e lo impegnerebbe a tenere della
    // merce per noi
    expect(PAROLE.stimaNota.it).toContain("non una previsione di vendita");
    // e NON parla di importi: sotto il numero non c'è nessun costo --
    // era una mia iniziativa, tolta il 03/12/2026 su richiesta
    expect(PAROLE.stimaNota.it).not.toContain("importi");
    expect(PAROLE.stimaNota.en).toContain("not a sales forecast");
    expect(PAROLE.stimaNota.zh).toContain("非销售预测");
  });
});

describe("sotto il numero NON c'è un costo", () => {
  // 03/12/2026: «non ti ho chiesto di avere sotto al numero del consumo
  // annuo un costo. È una tua iniziativa che ti prego di eliminare».
  // Tolto dalla riga, dal totale e dal foglio: lasciarlo in uno solo dei
  // tre sarebbe la stessa iniziativa spostata altrove.
  it("né in pagina, né nel totale, né nel PDF", async () => {
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps} />);
    await attendi(200);
    const celle = [...p.nodo.querySelectorAll("[data-stima]")].map((n) => n.textContent.trim());
    expect(celle.every((t) => !t.includes("€"))).toBe(true);
    expect(p.nodo.querySelector("[data-totale-stima]").textContent).not.toContain("€");

    const pdf = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    const i = pdf.indexOf("const v = stime.get(p.id);");
    expect(pdf.slice(i, i + 700)).not.toContain("€");
  });

  it("e le due funzioni del costo non sono rimaste lì a far finta", () => {
    // una cosa che sembra viva e non lo è è peggio di una che manca
    const motore = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "consumoAnnuo.js"), "utf8");
    const lingue = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiLingue.js"), "utf8");
    expect(motore).not.toContain("euroAnnui");
    expect(lingue).not.toContain("scriviImportoGrande");
  });
});

describe("il foglio", () => {
  it("con la stima prende una colonna in più, e la nota nel piede", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, {
      righeSocieta: ["ELITEDERMA Srl"], logo: null,
      stime: new Map([["p1", { pezzi: 240 }]]),
    });
    expect(r.conStima).toBe(true);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "prezzi", "listinoAcquistiPdf.js"), "utf8");
    expect(sorgente).toContain("PAROLE.stimaNota.it");
  });

  it("e senza stima il foglio è quello di prima", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { righeSocieta: ["ELITEDERMA Srl"], logo: null });
    expect(r.conStima).toBe(false);
    expect(String.fromCharCode(...r.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("una mappa vuota non accende la colonna", async () => {
    database();
    const r = await creaListinoAcquistiPdf(LISTINO, { righeSocieta: ["ELITEDERMA Srl"], logo: null, stime: new Map() });
    expect(r.conStima).toBe(false);
  });
});

describe("il collegamento in App.jsx", () => {
  // IL GUASTO DEL 03/12/2026, e nessuna prova che monti una pagina
  // l'avrebbe visto: il componente mostrava fedelmente quello che gli
  // arrivava, e non gli arrivava niente. Le tabelle della stima le
  // avevo dichiarate in AREA_MADRE_VISTA — la mappa che dice a quale
  // area della Home appartiene una vista, cioe' un PERMESSO — invece
  // che in TABELLE_PER_VIEW. Risultato: nessuna tabella caricata, la
  // colonna assente in pagina e nel foglio, e niente che lo dicesse.
  const app = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");

  it("le tabelle della stima sono dichiarate dove si caricano", () => {
    const riga = app.split("\n").find((r) => /^\s{4}listinoacquisti: \[/.test(r));
    expect(riga, "listinoacquisti deve stare in TABELLE_PER_VIEW").toBeTruthy();
    for (const t of ["corsi", "corsi_date", "iscritti", "kit_definizioni", "corsi_kit_prodotti", "logistica_kit_edizioni", "prodotti_shop", "vendite_shop"]) {
      expect(riga, `manca ${t}`).toContain(`"${t}"`);
    }
  });

  it("e NON nella mappa dei permessi, che e' un'altra cosa", () => {
    const riga = app.split("\n").find((r) => /^\s{2}listinoacquisti: \[/.test(r));
    expect(riga).toBe('  listinoacquisti: ["magazzinoshop"],');
  });

  it("e la pagina riceve davvero le funzioni del conto", () => {
    const i = app.indexOf("<PaginaListinoAcquisti");
    const blocco = app.slice(i, app.indexOf("/>", i));
    for (const prop of ["corsi=", "corsiDate=", "iscritti=", "quantitaPerEdizione=", "venditePerProdotto="]) {
      expect(blocco, `manca la prop ${prop}`).toContain(prop);
    }
  });

  it("e la regola di cosa conta come venduto sta in UN posto", () => {
    // `pezziVendutiNelPeriodo` di «Calcolo consumi» somma dalla stessa
    // mappa: due copie direbbero due numeri sullo stesso prodotto
    expect(app).toContain("function pezziVendutiPerProdotto(");
    const i = app.indexOf("pezziVendutiNelPeriodo={");
    const blocco = app.slice(i, i + 420);
    expect(blocco).toContain("pezziVendutiPerProdotto(");
    expect(blocco).not.toContain("venditaIncassata(v)");
  });
});

describe("la pagina", () => {
  it("senza i dati per calcolarla, l'interruttore non c'è", async () => {
    // un interruttore che accende una colonna di trattini è peggio di
    // un interruttore che manca
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} />);
    await attendi(150);
    expect(p.nodo.querySelector("[data-con-stima]")).toBeFalsy();
    expect(p.nodo.querySelector("[data-stima]")).toBeFalsy();
  });

  it("coi dati c'è l'interruttore, la colonna e il totale", async () => {
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps} />);
    await attendi(200);
    expect(p.nodo.querySelector("[data-con-stima]")).toBeTruthy();
    expect(p.nodo.querySelectorAll("[data-stima]").length).toBeGreaterThan(0);
    expect(p.nodo.querySelector("[data-totale-stima]")).toBeTruthy();
    expect(p.testo()).toContain("Stima consumo personale");
  });

  it("L'INTERRUTTORE STA IN CIMA, dove si decide cosa esce", async () => {
    // al primo giro l'avevo messo in fondo alle impostazioni, sotto i
    // cambi e sotto il blocco del font, e il titolare non l'ha trovato:
    // «avevo chiesto che il consumo fosse deflaggabile se non lo
    // voglio». C'era — e un interruttore che non si trova è un
    // interruttore che non c'è.
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps} />);
    await attendi(200);
    const spunta = p.nodo.querySelector("[data-con-stima]");
    const riquadro = p.nodo.querySelector("[data-nel-pdf]");
    expect(spunta).toBeTruthy();
    // dentro il riquadro che dice cosa uscirà nel foglio
    expect(riquadro.parentElement.contains(spunta) || riquadro.contains(spunta)).toBe(true);
    // e PRIMA delle impostazioni dei cambi e del font, non dopo
    const html = p.nodo.innerHTML;
    expect(html.indexOf("data-con-stima")).toBeLessThan(html.indexOf("data-cambio-usd"));
    expect(html.indexOf("data-con-stima")).toBeLessThan(html.indexOf("data-font-cinese"));
    expect(html.indexOf("data-con-stima")).toBeLessThan(html.indexOf("data-spedizione-pct"));
  });

  it("e dove non c'è da cosa stimare scrive un trattino, non uno zero", async () => {
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps}
      venditePerProdotto={() => new Map()} />);
    await attendi(200);
    const celle = [...p.nodo.querySelectorAll("[data-stima]")].map((n) => n.textContent.trim());
    expect(celle).toContain("—");
    expect(celle.some((t) => t === "0 pz")).toBe(false);
  });

  it("e se la stima non esce la pagina LO DICE, invece di tacere", async () => {
    // la `catch` muta ha nascosto il guasto del 03/12 per una
    // pubblicazione intera: la colonna semplicemente non compariva
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps}
      corsiDate={[]} venditePerProdotto={() => new Map()} />);
    await attendi(200);
    expect(p.nodo.querySelector("[data-stima-vuota]")).toBeTruthy();
    expect(p.testo()).toContain("non è uscita");
  });

  it("e PREMENDO «Genera il PDF» con la stima accesa non si rompe niente", async () => {
    // le prove di questo banco il foglio lo facevano CHIAMANDO la
    // funzione: il gesto vero — montare la pagina e premere il tasto —
    // non lo faceva nessuna, e quello e' il solo che fa chi usa l'app.
    // Trovato il 03/12/2026 andando a cercare un guasto che si e'
    // rivelato essere la connessione: il buco nelle prove invece c'era.
    database();
    const errori = [];
    const orig = console.error;
    console.error = (...a) => { errori.push(String(a[0])); };
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps} />);
    await attendi(220);
    const tasto = p.tasto("Genera il PDF");
    expect(tasto).toBeTruthy();
    await clicca(tasto);
    await attendi(600);
    console.error = orig;
    // la pagina e' ancora in piedi, e la colonna pure
    expect(p.nodo.querySelector("[data-nel-pdf]")).toBeTruthy();
    expect(p.nodo.querySelectorAll("[data-stima]").length).toBeGreaterThan(0);
    expect(errori.filter((e) => /not a function|undefined|Cannot/i.test(e))).toEqual([]);
  });

  it("spegnendola si salva la scelta, e la colonna sparisce", async () => {
    database();
    const p = await monta(<PaginaListinoAcquisti onBack={() => {}} {...conStimaProps} />);
    await attendi(200);
    await clicca(p.nodo.querySelector("[data-con-stima]"));
    await attendi(100);
    expect(p.nodo.querySelectorAll("[data-stima]").length).toBe(0);
    const salvata = [...scritte].reverse().find((x) => (Array.isArray(x) ? x[0]?.chiave : x?.chiave) === "listino_acquisti_stima_annua");
    expect(salvata).toBeTruthy();
  });
});
