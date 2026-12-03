// IL LISTINO ACQUISTI: le regole, senza niente che si disegni.
//
// Il titolare: «mi devi fare una nuova area in magazzino/shop che si
// chiama listino acquisti, che è un listino con immagini nome del
// prodotto e prezzo di acquisto di ogni prodotto, divisi per categorie
// come tutti gli altri listini, con un flag che se attivato esclude o la
// categoria o il prodotto e un tasto per generare un pdf. In questo
// listino le immagini sono grandi il doppio del solito.»
//
// Le righe arrivano da `v_prezzi_listini`, la stessa vista di tutti gli
// altri listini: il costo di un kit è la somma della sua distinta e lo fa
// il database, non il browser. Un secondo conto qui direbbe un costo
// diverso da quello che il listino rivenditori usa per i prezzi.
import { BLOCCHI } from "./dati.js";
import { PAROLE, repartoTradotto, conteggioReparto } from "./listinoAcquistiLingue.js";

// DUE ESCLUSIONI, DUE CHIAVI, e sono separate dalle esclusioni dell'altro
// listino: «fuori dal listino rivenditori» e «fuori dal listino acquisti»
// sono due decisioni diverse, e una chiave sola vorrebbe dire che
// escludere un reparto di là lo toglie anche di qua.
export const CHIAVE_REPARTI_ESCLUSI_ACQUISTI = "listino_acquisti_reparti_esclusi";
export const CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI = "listino_acquisti_prodotti_esclusi";
// LA TERZA SPUNTA: «decurta dal prezzo di acquisto il 30% che e' il
// prezzo della spedizione» (02/12/2026). Vale per prodotto, come l'ha
// chiesta lui, e l'elenco tiene gli id.
export const CHIAVE_SENZA_SPEDIZIONE_ACQUISTI = "listino_acquisti_senza_spedizione";
// La percentuale sta in un'impostazione e NON scritta qui: un 30 battuto
// in questo file sarebbe una soglia che non si puo' cambiare senza
// pubblicare, ed e' la regola di tutte le soglie di questo progetto.
export const CHIAVE_SPEDIZIONE_PCT_ACQUISTI = "listino_acquisti_spedizione_pct";
// la colonna «stima consumo personale» si spegne, e la scelta si
// ricorda: 03/12/2026, «una colonna disattivabile»
export const CHIAVE_STIMA_ACQUISTI = "listino_acquisti_stima_annua";
export const SPEDIZIONE_PCT_DEFAULT = 30;

// IL NOME DI UN REPARTO, non il suo numero: è quello che si legge sulla
// banda, ed è quello che resta leggibile in archivio fra sei mesi. Il
// numero cambierebbe significato il giorno che qualcuno riordina il menu
// del sito.
export function repartoDi(riga) {
  const n = riga?.blocco_ordine ?? 99;
  return riga?.blocco || (BLOCCHI.find((b) => b.n === n) || {}).nome || "ALTRI PRODOTTI";
}

/**
 * Le righe divise per reparto, nell'ordine del menu del sito.
 *
 * Fuori resta UNA cosa sola: il prodotto senza costo d'acquisto. Su un
 * listino acquisti una riga con un trattino al posto del prezzo non è un
 * prodotto da ordinare, è un buco — e chi lo legge per confrontare i
 * fornitori non ha niente da confrontare. Si contano a parte e la pagina
 * li nomina, invece di farli sparire in silenzio.
 *
 * Qui NON si filtra niente di quello che le spunte escludono: le righe
 * escluse restano in elenco, smorzate, perché da questa pagina si guarda
 * il catalogo intero e nasconderle vorrebbe dire non poter più togliere
 * la spunta. È la stessa regola del listino rivenditori del 18/11.
 */
export function repartiDelListinoAcquisti(righe) {
  const perReparto = new Map();
  (righe || []).forEach((r) => {
    const nome = repartoDi(r);
    const ordine = r?.blocco_ordine ?? 99;
    if (!perReparto.has(nome)) perReparto.set(nome, { nome, ordine, righe: [] });
    perReparto.get(nome).righe.push(r);
  });
  return [...perReparto.values()]
    .sort((a, b) => a.ordine - b.ordine || String(a.nome).localeCompare(String(b.nome), "it"))
    .map((rep) => ({
      ...rep,
      righe: [...rep.righe].sort((a, b) => String(a.nome).localeCompare(String(b.nome), "it")),
      // quanti di questo reparto hanno davvero un costo: è il numero che
      // finirebbe nel PDF, e la banda lo dice
      conCosto: rep.righe.filter((r) => haCosto(r)).length,
    }));
}

/**
 * IL PREZZO DI UN PRODOTTO, TOLTA LA SPEDIZIONE SE LA SPUNTA E' MESSA.
 *
 * Il titolare: «un altro flag vicino a ciascun prodotto che cliccato
 * decurta dal prezzo di acquisto il 30% che e' il prezzo della
 * spedizione».
 *
 * LETTO ALLA LETTERA: si toglie il 30% DEL prezzo di acquisto, cioe'
 * `costo x 0,70`. Su un costo di 10,00 fa 7,00.
 *
 * C'E' UN'ALTRA LETTURA POSSIBILE e va saputa, perche' sono soldi: se il
 * 30% fosse un ricarico GIA' DENTRO il prezzo, toglierlo vorrebbe dire
 * `costo / 1,30`, cioe' 7,69 sugli stessi 10,00 — settantanove centesimi
 * di differenza per pezzo. Vale la prima perche' e' quello che dice la
 * frase; il giorno che si scopre che era l'altra, si cambia qui, in un
 * punto solo.
 */
export function prezzoDaStampare(riga, { senzaSpedizione = [], spedizionePct = SPEDIZIONE_PCT_DEFAULT } = {}) {
  const costo = Number(riga?.costo_acquisto);
  if (!Number.isFinite(costo) || !(costo > 0)) return null;
  const fuori = senzaSpedizione instanceof Set ? senzaSpedizione : new Set(senzaSpedizione);
  if (!fuori.has(riga.id)) return Math.round(costo * 100) / 100;
  const pct = Number(spedizionePct);
  // una percentuale non leggibile, o oltre il 100, non si applica: meglio
  // il prezzo pieno che un prezzo negativo o inventato
  if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return Math.round(costo * 100) / 100;
  return Math.round(costo * (1 - pct / 100) * 100) / 100;
}

export function haCosto(riga) {
  const c = Number(riga?.costo_acquisto);
  return Number.isFinite(c) && c > 0;
}

/**
 * Che cosa finisce nel PDF: tutto quello che ha un costo, tranne i
 * reparti esclusi e i prodotti esclusi.
 *
 * È UNA FUNZIONE SOLA perché da lei passano il PDF, il conteggio scritto
 * in pagina e il tasto che si accende: tre filtri scritti a parte
 * direbbero tre numeri diversi sullo stesso listino, e quello sbagliato
 * sarebbe sempre quello che si guarda.
 */
export function righeDelPdfAcquisti(righe, { reparti = [], prodotti = [] } = {}) {
  const fuoriReparto = new Set(reparti);
  const fuoriProdotto = new Set(prodotti);
  return (righe || []).filter((r) =>
    haCosto(r) && !fuoriReparto.has(repartoDi(r)) && !fuoriProdotto.has(r.id));
}

/**
 * Quanto vale quello che sta per essere stampato, AI PREZZI DEL FOGLIO.
 *
 * Con le spunte della spedizione messe questo numero scende: e' giusto
 * cosi' — e' la somma di quello che il foglio dice, non del costo pieno.
 * Due numeri diversi (uno in pagina, uno nel PDF) sarebbero il difetto
 * da cui viene tutta questa pagina.
 */
export function totaleACosto(righe, opzioni) {
  const somma = (righe || []).reduce((s, r) => s + (prezzoDaStampare(r, opzioni) || 0), 0);
  return Math.round(somma * 100) / 100;
}

/**
 * IL TESTO CINESE CHE QUEL FOGLIO DISEGNERA', in due pezzi.
 *
 * Serve a chiedere a fontkit se il font sa disegnarlo (vedi
 * `cineseSenzaGlifo`), e sta qui — in un posto solo — perche' lo
 * chiedono il PDF e la pagina: due idee di «cosa ci sara' scritto»
 * vorrebbero dire un pannello che dice «tutto a posto» e un foglio con i
 * buchi dentro le parole.
 *
 * I due pezzi si guardano separati perche' valgono in modo diverso: la
 * CORNICE (intestazioni, nomi dei reparti, piede) e' nostra, fissa e
 * piccola, e un buco li' vuol dire che il font e' della lingua
 * sbagliata; i NOMI sono dati, e un carattere raro in una riga non deve
 * portarsi via il cinese delle altre.
 */
export function testoCineseDelFoglio(righe) {
  const dentro = righe || [];
  const cornice = [
    ...Object.values(PAROLE).map((v) => v.zh || ""),
    ...repartiDelListinoAcquisti(dentro).map((r) => repartoTradotto(r.nome).zh || ""),
    conteggioReparto(1).zh,
  ].join("");
  const nomi = dentro.map((p) => (p.nome_zh && p.nome_zh !== p.nome ? p.nome_zh : "")).join("");
  return { cornice, nomi };
}
