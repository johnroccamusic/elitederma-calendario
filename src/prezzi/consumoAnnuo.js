// LA STIMA DEL CONSUMO PERSONALE ANNUO, prodotto per prodotto.
//
// Il titolare, il 03/12/2026: «sarebbe possibile usare il calcolo
// consumi nell'app, per mettere vicino ad ogni prodotto del listino il
// calcolo dei prezzi stimati annui della nostra accademia? Una colonna
// disattivabile». E poi: «scrivi che sono numeri personali, non la
// previsione delle vendite», e «l'etichetta della colonna deve essere
// "stima consumo personale"».
//
// IL CONTO NON E' NUOVO: e' lo stesso di «Calcolo consumi» (24/11/2026),
// chiamato per tutti i prodotti invece che per uno. Un secondo motore
// direbbe un numero qui e un altro di la' sullo stesso prodotto, ed e' il
// difetto da cui viene meta' di questo progetto.
//
// E COSTA COME CALCOLARNE UNO: `quantitaPerEdizione` restituisce la
// mappa di TUTTI i prodotti di un'edizione, quindi le edizioni si
// percorrono una volta sola e da li' si accumula per prodotto. Le
// vendite arrivano gia' sommate per prodotto (`venditePerProdotto`), che
// in App.jsx e' un giro solo su tutti gli ordini.
import {
  consumoPerAllieva, proiezione, mesiFra, TREND_PIENO,
} from "../magazzino/consumi-previsti.js";

/**
 * Oggi, con le parti LOCALI e non `toISOString()`.
 *
 * E' la lezione del 01/12/2026 pagata da una prova che alle 00:40
 * italiane credeva fosse ieri: `toISOString()` da' il giorno UTC, e la
 * finestra della misura comincerebbe un giorno prima per chi lavora di
 * notte.
 */
export function oggiLocale(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/** «2027-03» da «2027-03-14». */
export function meseDi(iso) {
  return String(iso || "").slice(0, 7);
}

/** Il mese spostato di n: `mesiAvanti("2026-12", 12)` → «2027-12». */
export function mesiAvanti(m, n) {
  if (!/^\d{4}-\d{2}$/.test(m || "")) return m;
  const [y, mm] = m.split("-").map(Number);
  const tot = y * 12 + (mm - 1) + n;
  return `${Math.floor(tot / 12)}-${String((tot % 12) + 1).padStart(2, "0")}`;
}

/** L'ultimo giorno di un mese: «2026-11» → «2026-11-30». */
export function ultimoGiornoDi(m) {
  if (!/^\d{4}-\d{2}$/.test(m || "")) return m;
  const [y, mm] = m.split("-").map(Number);
  const g = new Date(Date.UTC(y, mm, 0)).getUTCDate();
  return `${m}-${String(g).padStart(2, "0")}`;
}

/** La stessa data, un anno indietro. */
export function unAnnoFa(iso) {
  const [y, m, g] = String(iso || "").split("-");
  if (!y || !m || !g) return iso;
  return `${Number(y) - 1}-${m}-${g}`;
}

/**
 * La finestra misurata: gli ultimi dodici mesi INTERI.
 *
 * Sta qui, esportata, perche' la chiede anche chi va a contare le
 * vendite: su un periodo diverso il ritmo delle vendite non si
 * parlerebbe con quello dei corsi, dentro lo stesso numero.
 */
export function finestraMisurata(oggi) {
  const m = meseDi(oggi);
  const dalMese = mesiAvanti(m, -12);
  const alMese = mesiAvanti(m, -1);
  return { dal: `${dalMese}-01`, al: ultimoGiornoDi(alMese), dalMese, alMese };
}

/**
 * La stima, prodotto per prodotto: `Map<id, { pezzi, base }>`.
 *
 * `base` dice da dove viene il numero — `"corsi"`, `"vendite"`,
 * `"corsi+vendite"` — e vale `null` quando quel prodotto non sta in
 * nessun kit e non l'ha comprato nessuno nel periodo misurato.
 *
 * QUEL `null` E' LA PARTE CHE CONTA. Misurato il 03/12/2026: di 299
 * prodotti del listino acquisti, 174 stanno nei kit e 122 sono stati
 * venduti, ma 72 non hanno ne' l'una ne' l'altra cosa — soprattutto
 * cancelleria, imballaggi e dispense. Per quelli la stima verrebbe
 * ZERO, e zero su un listino acquisti si legge come «non lo
 * compriamo», che e' falso: e' li' proprio perche' lo compriamo. Chi
 * disegna scrive un trattino, mai uno zero. E' la stessa lezione di
 * `importo(null)` del 02/12: `Number(null)` fa zero, non «non lo so».
 */
export function stimeAnnue({
  corsiDate = [], corsi = [], iscritti = [],
  quantitaPerEdizione = null,
  venditePerProdotto = null,
  trend = null,
  oggi = null,
  mesiAvanti: quantiMesi = 12,
} = {}) {
  const giorno = oggi || oggiLocale();
  // SI MISURANO GLI ULTIMI DODICI MESI INTERI, non «da un anno fa a
  // oggi»: quella finestra tocca TREDICI mesi di calendario, e il ritmo
  // al mese usciva diviso per tredici — ventiquattro pezzi venduti in un
  // anno diventavano ventidue nella stima. Qui il mese in corso resta
  // fuori apposta: è mezzo mese, e mezzo mese contato per intero
  // abbasserebbe la media.
  const { dal, al, dalMese, alMese } = finestraMisurata(giorno);
  const daMese = meseDi(giorno);
  const aMese = mesiAvanti(daMese, quantiMesi - 1);
  const mesiMisurati = Math.max(1, mesiFra(dalMese, alMese).length);

  const corsoById = Object.fromEntries((corsi || []).map((c) => [c.id, c]));
  const iscrittiPerEdizione = {};
  (iscritti || []).forEach((i) => {
    if (!i?.corso_data_id) return;
    iscrittiPerEdizione[i.corso_data_id] = (iscrittiPerEdizione[i.corso_data_id] || 0) + 1;
  });

  // LE EDIZIONI SI PERCORRONO UNA VOLTA SOLA. Le classi misurate sono
  // quelle gia' COMINCIATE nel periodo: una classe che parte domani ha i
  // pezzi della sua distinta ma non e' un consumo avvenuto, e contarla
  // gonfierebbe la media con una scatola che nessuno ha ancora aperto.
  const misuratePerProdotto = new Map();
  const classiPerMeseMisurato = {};
  mesiFra(meseDi(dal), meseDi(al)).forEach((m) => { classiPerMeseMisurato[m] = 0; });
  let classiMisurate = 0;
  (corsiDate || []).forEach((cd) => {
    const inizio = cd?.data_inizio;
    if (!inizio || inizio < dal || inizio > al || inizio > giorno) return;
    classiMisurate += 1;
    const m = meseDi(inizio);
    classiPerMeseMisurato[m] = (classiPerMeseMisurato[m] || 0) + 1;
    const mappa = quantitaPerEdizione ? (quantitaPerEdizione(cd, corsoById[cd.corso_id]) || {}) : {};
    const allieve = iscrittiPerEdizione[cd.id] || 0;
    Object.entries(mappa).forEach(([pid, q]) => {
      const pezzi = Number(q) || 0;
      if (!pezzi) return;
      if (!misuratePerProdotto.has(pid)) misuratePerProdotto.set(pid, []);
      misuratePerProdotto.get(pid).push({ id: cd.id, corsoId: cd.corso_id, dataInizio: inizio, allieve, pezzi });
    });
  });

  const future = (corsiDate || [])
    .filter((cd) => cd?.data_inizio && cd.data_inizio > giorno)
    .map((cd) => ({
      id: cd.id, corsoId: cd.corso_id, dataInizio: cd.data_inizio,
      iscritteOra: iscrittiPerEdizione[cd.id] || 0,
      postiMax: cd.posti_max ?? corsoById[cd.corso_id]?.posti_max ?? null,
    }));

  const vendite = venditePerProdotto instanceof Map ? venditePerProdotto : new Map();
  const ids = new Set([...misuratePerProdotto.keys(), ...vendite.keys()]);
  const stime = new Map();
  ids.forEach((pid) => {
    const misurate = misuratePerProdotto.get(pid) || [];
    const venduti = Number(vendite.get(pid)) || 0;
    if (!misurate.length && !venduti) return;
    const storico = consumoPerAllieva(misurate);
    const p = proiezione({
      storico,
      classiFuture: future,
      daMese, aMese,
      venditeAlMese: venduti / mesiMisurati,
      giacenza: 0,
      classiAlMeseStoriche: classiMisurate / mesiMisurati,
      trend: trend || null,
      classiPerMeseMisurato,
      oggi: giorno,
    });
    stime.set(pid, {
      pezzi: Math.round(p.totaleAlRitmo),
      base: misurate.length && venduti ? "corsi+vendite" : (misurate.length ? "corsi" : "vendite"),
    });
  });

  return { stime, dal, al, daMese, aMese, mesiMisurati, classiMisurate };
}

/**
 * Quanto costa in un anno: pezzi × costo d'acquisto.
 *
 * Il PREZZO E' QUELLO DEL FOGLIO, cioe' quello che la riga stampa — con
 * la spunta della spedizione tolta, se c'e'. Prendere il costo pieno
 * mentre la riga accanto ne mostra un altro vorrebbe dire due numeri che
 * non si parlano sulla stessa riga.
 */
export function euroAnnui(pezzi, prezzoDelFoglio) {
  if (pezzi == null || prezzoDelFoglio == null) return null;
  const n = Number(pezzi), p = Number(prezzoDelFoglio);
  if (!Number.isFinite(n) || !Number.isFinite(p)) return null;
  return Math.round(n * p * 100) / 100;
}

export { TREND_PIENO };
