// IL LISTINO ACQUISTI IN TRE LINGUE E TRE MONETE. 02/12/2026.
//
// Il titolare: «fai il listino bilingua italiano e inglese e cinese, e fai
// gli importi in euro, dollari e Huan cinesi».
//
// QUI DENTRO NON C'È NESSUN NOME DI PRODOTTO, ed è il punto: si traduce
// la CORNICE — titoli, intestazioni di colonna, nomi dei reparti, il
// piede — non il catalogo. Il nome di un prodotto è un dato, sta in
// anagrafica, e inventarne la traduzione vorrebbe dire scrivere al posto
// di chi vende (vedi `nome_en` / `nome_zh` in `prodotti_shop`: vuoti
// finché non li riempie una persona).
//
// Le tre lingue si leggono INSIEME, impilate, e non si scegli quale: è un
// listino che va a un fornitore cinese e lo legge anche chi sta di qua,
// quindi deve essere leggibile da tutti e due senza rigenerarlo.

export const LINGUE = ["it", "en", "zh"];

// Le parole del listino. Ogni voce ha le tre lingue, e il cinese è
// semplificato (mandarino continentale), che è quello dei fornitori.
export const PAROLE = {
  titolo:        { it: "Listino acquisti",      en: "Purchase price list", zh: "采购价目表" },
  prodotto:      { it: "Prodotto",              en: "Product",             zh: "产品" },
  // 03/12/2026, parole del titolare: «nel listino in alto sui prezzi c'è
  // scritto prezzo di acquisto, ma deve diventare: prezzo di acquisto
  // attuale da abbassare». Non è una didascalia: questo foglio va al
  // fornitore, e l'intestazione dice a che cosa serve il foglio.
  prezzo:        { it: "Prezzo di acquisto attuale da abbassare",
                   en: "Current purchase price · to be reduced",
                   zh: "当前采购价 · 需下调" },
  // «senza spedizione» NON c'è più: il titolare l'ha fatta togliere dal
  // foglio il 02/12/2026 (quel 30% è un conto nostro, e il fornitore non
  // deve sapere come ci formiamo il prezzo). La voce è tolta invece di
  // restare qui inutilizzata: una parola che sembra viva e non lo è fa
  // credere a chi legge che da qualche parte si stampi.
  prodotti:      { it: "prodotti",              en: "products",            zh: "产品" },
  // il singolare, perché su una banda da un prodotto solo si leggeva
  // «1 products»: su un foglio che va a un fornitore si legge come
  // sciatteria, e il cinese il plurale non lo ha
  unProdotto:    { it: "prodotto",              en: "product",             zh: "产品" },
  // LA COLONNA DELLA STIMA, 03/12/2026. L'etichetta è parola del
  // titolare: «stima consumo personale». E la nota sotto è l'altra sua
  // richiesta — «scrivi che sono numeri personali, non la previsione
  // delle vendite» — perché questo foglio lo legge il fornitore, e una
  // colonna di quantità accanto a dei prezzi, senza una parola, si
  // legge come quanto pensiamo di VENDERGLI, non come quanto
  // consumiamo noi.
  stima:         { it: "Stima consumo personale",
                   en: "Estimated own consumption",
                   zh: "自用预计消耗量" },
  stimaNota:     { it: "quantità e importi della colonna «stima consumo personale» sono il nostro consumo interno, non una previsione di vendita",
                   en: "quantities and amounts in the «estimated own consumption» column are our internal usage, not a sales forecast",
                   zh: "「自用预计消耗量」一栏为我方内部用量，非销售预测" },
  annuo:         { it: "all'anno",              en: "per year",            zh: "每年" },
  kit:           { it: "kit · costo dalla distinta", en: "kit · cost from bill of materials", zh: "套装 · 按清单计价" },
  interno:       { it: "DOCUMENTO INTERNO · prezzi di acquisto",
                   en: "INTERNAL DOCUMENT · purchase prices",
                   zh: "内部文件 · 采购价格" },
  cambio:        { it: "Cambio del",            en: "Exchange rate of",    zh: "汇率日期" },
  del:           { it: "del",                   en: "of",                  zh: "日期" },
};

// I REPARTI, tradotti. Le chiavi sono i nomi italiani che stanno in
// `v_prezzi_listini.blocco`: un reparto che non è in questo elenco resta
// in italiano, che è meglio di un buco — e si vede, quindi si aggiunge.
export const REPARTI = {
  "PIGMENTI":            { en: "PIGMENTS",              zh: "色料" },
  "COLLE DA EXTENSIONS": { en: "LASH EXTENSION GLUES",   zh: "嫁接睫毛胶水" },
  "DERMOGRAFI":          { en: "PMU MACHINES",           zh: "纹绣机" },
  "AGHI":                { en: "NEEDLES",                zh: "针头" },
  "MICROBLADING":        { en: "MICROBLADING",           zh: "半永久飘眉" },
  "LASH EXTENSION":      { en: "LASH EXTENSION",         zh: "嫁接睫毛" },
  "LAMINAZIONE":         { en: "LAMINATION",             zh: "睫毛/眉毛烫" },
  "HENNE":               { en: "HENNA",                  zh: "海娜染膏" },
  "NEEDLING":            { en: "MICRONEEDLING",          zh: "微针" },
  "PROGETTAZIONE":       { en: "DESIGN TOOLS",           zh: "设计工具" },
  "ACCESSORI":           { en: "ACCESSORIES",            zh: "配件" },
  "WEAR & ACC":          { en: "WEAR & ACCESSORIES",     zh: "服饰与配件" },
  // il reparto 13, chiesto dal titolare il 02/12/2026: tutto quello che
  // si compra e che sul sito non ha nessuna categoria
  "MATERIALI FUORI CATALOGO": { en: "OFF-CATALOGUE SUPPLIES", zh: "非目录物料" },
  "ALTRI PRODOTTI":      { en: "OTHER PRODUCTS",         zh: "其他产品" },
};

/**
 * «31 prodotti · products» (· 产品 lo aggiunge il PDF se ha il font).
 * UNA LINGUA SI SCRIVE SOLO SE DICE QUALCOSA DI DIVERSO: con un reparto
 * fuori dizionario il nome italiano si stampava tre volte di fila, che
 * non e' «resta in italiano», e' una riga ripetuta — la stessa regola
 * dei nomi dei prodotti.
 */
export function conteggioReparto(quanti) {
  const v = quanti === 1 ? PAROLE.unProdotto : PAROLE.prodotti;
  return { latino: `${quanti} ${v.it} · ${v.en}`, zh: v.zh };
}

/** Il nome di un reparto nelle tre lingue, italiano compreso. */
export function repartoTradotto(nome) {
  const t = REPARTI[nome] || {};
  return { it: nome, en: t.en || nome, zh: t.zh || nome };
}

// ---------------------------------------------------------------------
// LE TRE MONETE
//
// `EUR` è la moneta in cui i costi sono scritti in anagrafica: le altre
// due si ricavano da lei con un cambio, e il cambio NON si inventa.
export const MONETE = [
  { codice: "EUR", simbolo: "€", nome: { it: "euro", en: "euro", zh: "欧元" } },
  { codice: "USD", simbolo: "$",      nome: { it: "dollari", en: "US dollars", zh: "美元" } },
  { codice: "CNY", simbolo: "¥", nome: { it: "yuan cinesi", en: "Chinese yuan", zh: "人民币" } },
];

export const CHIAVE_CAMBI_ACQUISTI = "listino_acquisti_cambi";

/**
 * I cambi, come li tiene l'impostazione: quanti dollari e quanti yuan fa
 * un euro, e IL GIORNO in cui qualcuno li ha scritti.
 *
 * Nascono VUOTI, e non è una dimenticanza: un cambio inventato da me
 * sarebbe un prezzo falso su un foglio che va a un fornitore, e nessuno
 * lo metterebbe in dubbio perché l'ha scritto l'app. Finché non ci sono,
 * il listino esce in euro e lo dice.
 */
export const CAMBI_VUOTI = { usd: null, cny: null, data: null };

export function cambiValidi(cambi) {
  const c = cambi || {};
  return {
    usd: Number(c.usd) > 0 ? Number(c.usd) : null,
    cny: Number(c.cny) > 0 ? Number(c.cny) : null,
    // la data E' quella del cambio, non quella di oggi: la BCE pubblica
    // nei giorni lavorativi, e di domenica il piu' recente e' di venerdi'
    data: c.data || null,
    // da dove viene: «BCE» o «a mano». Senza, un cambio scritto da una
    // persona e uno preso da solo sarebbero indistinguibili, e
    // l'aggiornamento automatico cancellerebbe una decisione.
    fonte: c.fonte || null,
    letto_il: c.letto_il || null,
  };
}

/** Le monete che si possono davvero stampare, con il loro cambio. */
export function moneteDisponibili(cambi) {
  const c = cambiValidi(cambi);
  return MONETE.filter((m) => m.codice === "EUR"
    || (m.codice === "USD" && c.usd) || (m.codice === "CNY" && c.cny))
    .map((m) => ({ ...m, cambio: m.codice === "EUR" ? 1 : (m.codice === "USD" ? c.usd : c.cny) }));
}

/**
 * Una cifra in euro convertita e scritta come si scrive in quella moneta.
 *
 * Si arrotonda ALLA FINE, sul valore convertito: convertire una cifra già
 * arrotondata di un'altra moneta farebbe scendere l'errore di riga in
 * riga, e su un listino di duecento prodotti si vede nel totale.
 */
export function importo(euro, moneta) {
  // `Number(null)` fa ZERO, non «non lo so»: senza questa riga un
  // prodotto senza prezzo uscirebbe a «$ 0.00» invece che col trattino,
  // e zero su un listino acquisti si legge come «ve lo regaliamo».
  if (euro == null || euro === "") return null;
  const v = Number(euro);
  if (!Number.isFinite(v)) return null;
  const cambio = Number(moneta?.cambio);
  if (!(cambio > 0)) return null;
  return Math.round(v * cambio * 100) / 100;
}

// Il separatore decimale è la virgola per euro e yuan, il punto per il
// dollaro: è come le tre monete si scrivono, e un listino che le scrive
// tutte alla stessa maniera si legge come tradotto male.
export function scriviImporto(valore, codice) {
  if (valore == null) return "-";
  const fisso = Number(valore).toFixed(2);
  return codice === "USD" ? fisso : fisso.replace(".", ",");
}

/**
 * Come `scriviImporto`, ma con le MIGLIAIA separate.
 *
 * Serve alla colonna della stima e solo a lei: un prezzo unitario sta
 * sotto i cento euro e il punto non serve, un consumo annuo no —
 * «2400,00» accanto a «10,00» si legge male, e su un foglio di
 * duecento righe quello che si legge male non si legge.
 */
export function scriviImportoGrande(valore, codice) {
  if (valore == null) return "-";
  const n = Number(valore);
  if (!Number.isFinite(n)) return "-";
  const [intero, dec] = n.toFixed(2).split(".");
  const segno = intero.startsWith("-") ? "-" : "";
  const cifre = segno ? intero.slice(1) : intero;
  const gruppi = cifre.replace(/\B(?=(\d{3})+(?!\d))/g, codice === "USD" ? "," : ".");
  return codice === "USD" ? `${segno}${gruppi}.${dec}` : `${segno}${gruppi},${dec}`;
}

export function conSimbolo(valore, moneta) {
  if (valore == null) return "-";
  return `${moneta.simbolo} ${scriviImporto(valore, moneta.codice)}`;
}
