// Il LISTINO RIVENDITORE in PDF, formato A4.
//
// Una pagina per leggere, non per consultare: i prodotti divisi per
// reparto, nello stesso ordine del menu del sito, ognuno con la sua foto,
// il prezzo al pubblico e quello che paga il rivenditore.
//
// Si costruisce nel browser come tutti gli altri PDF dell'app. L'unica
// cosa che passa dal server sono le foto: stanno sul sito, e il sito non
// manda l'intestazione che permette al browser di leggerne i byte (vedi
// l'edge function "immagine-prodotto", che fa da ponte e basta).
import { supabase } from "../supabase.js";
import { BLOCCHI } from "./dati.js";
import { soloWinAnsi } from "./winansi.js";
import { caricaLogoTestata, innestaLogo, disegnaTestata, disegnaTestatina } from "./intestazione.js";

const A4 = { larghezza: 595.28, altezza: 841.89 };
const MARGINE = 34;
const LATO_FOTO = 30;          // il quadrato della foto nella riga
const ALTEZZA_RIGA = 38;
const LATO_FOTO_SCARICATA = 120; // pixel: oltre, il PDF diventa pesante e nessuno se ne accorge

// I colori del gestionale, in forma 0-1 come li vuole pdf-lib
const NAVY = [0.055, 0.106, 0.200];
// l'oro del filo sotto il marchio sta in `intestazione.js`, con la testata
const GRIGIO = [0.42, 0.45, 0.52];
const RIGA_CHIARA = [0.976, 0.969, 0.953];
const BORDO = [0.886, 0.867, 0.835];

// Il filtro WinAnsi sta in `winansi.js` (18/11/2026, per non far
// importare a vicenda questo file e la testata condivisa). Chi lo
// importava da qui continua a trovarlo.
export { soloWinAnsi } from "./winansi.js";

const euro = (n) => (n == null ? "-" : `${Number(n).toFixed(2).replace(".", ",")}`);

// Il testo che non ci sta si taglia con i puntini, misurando davvero la
// larghezza con il font che lo disegnera': tagliare a numero di caratteri
// sbaglia di parecchio fra "IIII" e "MMMM".
export function accorcia(testo, font, dimensione, larghezza) {
  const t = soloWinAnsi(testo);
  if (font.widthOfTextAtSize(t, dimensione) <= larghezza) return t;
  let taglio = t;
  while (taglio.length > 1 && font.widthOfTextAtSize(`${taglio}...`, dimensione) > larghezza) {
    taglio = taglio.slice(0, -1);
  }
  return `${taglio}...`;
}

// La foto, pronta da mettere nel PDF. Torna { bytes, tipo } oppure null:
// una foto che non arriva non ferma il listino, lascia il suo quadrato
// vuoto e basta.
export async function fotoPerPdf(url, latoPx = LATO_FOTO_SCARICATA) {
  if (!url) return null;
  try {
    // LE NOSTRE FOTO NON PASSANO DAL PONTE. `immagine-prodotto` esiste
    // perche' il sito non manda il permesso di leggere i suoi byte da
    // un'altra origine, e ammette SOLO gli indirizzi del sito: una foto
    // caricata dall'app, che sta nel nostro secchio, veniva rifiutata
    // con un 400 e il PDF la saltava in silenzio. Misurato il
    // 02/12/2026: 78 prodotti su 299 nel listino acquisti e 6 su 196 in
    // quello di vendita — cioe' il difetto c'era da sempre e nessuno lo
    // sapeva. Il nostro secchio manda `access-control-allow-origin: *`
    // (provato), quindi i byte si leggono dritti: niente ponte, niente
    // funzione da pubblicare.
    const nostra = url.startsWith(`${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/`);
    const indirizzo = nostra
      ? url
      : `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/immagine-prodotto?url=${encodeURIComponent(url)}`;
    const risposta = await fetch(indirizzo, nostra ? {} : { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } });
    if (!risposta.ok) return null;
    const blob = await risposta.blob();

    // Il passaggio dal canvas serve a due cose: rimpicciolire (duecento
    // foto a piena risoluzione fanno un PDF che non si manda per email) e
    // uniformare il formato, perche' meta' catalogo e' in webp e pdf-lib
    // sa mettere dentro solo jpeg e png.
    const ridotta = await aJpegRidotto(blob, latoPx);
    if (ridotta) return { bytes: ridotta, tipo: "jpg" };

    // Senza canvas (succede nei banchi di prova) si usa il file com'e',
    // ma solo se e' un formato che pdf-lib accetta e solo se e' piccolo.
    // Senza questo tetto una prova ha prodotto un PDF da 182 MB: duecento
    // foto a piena risoluzione dentro duecento quadrati da mezzo
    // centimetro.
    const tipo = blob.type.includes("png") ? "png" : blob.type.includes("jpeg") ? "jpg" : null;
    if (!tipo || blob.size > 200 * 1024) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), tipo };
  } catch {
    return null;
  }
}

async function aJpegRidotto(blob, latoPx = LATO_FOTO_SCARICATA) {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const tela = document.createElement("canvas");
    if (typeof tela.toBlob !== "function" || typeof tela.getContext !== "function") return null;
    const bitmap = await createImageBitmap(blob);
    // IL LATO SI CHIEDE, e non e' pignoleria: il listino acquisti ha le
    // foto grandi il doppio, e scaricate a 120 px dentro un quadrato da
    // 60 punti si vedono sgranate. Chi non lo passa resta a 120 com'era.
    const scala = Math.min(1, latoPx / Math.max(bitmap.width, bitmap.height));
    tela.width = Math.max(1, Math.round(bitmap.width * scala));
    tela.height = Math.max(1, Math.round(bitmap.height * scala));
    const ctx = tela.getContext("2d");
    if (!ctx) return null;
    // il fondo bianco: un png trasparente, sopra il bianco della pagina,
    // altrimenti diventa nero quando si appiattisce in jpeg
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(bitmap, 0, 0, tela.width, tela.height);
    const jpeg = await new Promise((r) => tela.toBlob(r, "image/jpeg", 0.78));
    if (!jpeg) return null;
    return new Uint8Array(await jpeg.arrayBuffer());
  } catch {
    return null;
  }
}

// Le righe del listino, raggruppate per reparto nell'ordine del menu del
// sito.
//
// Fuori restano due cose. I prodotti senza prezzo rivenditore: su un
// listino una riga con un trattino al posto del prezzo non serve a
// nessuno. E quelli che si vendono SOLO AL BANCO — i "solo POS" — che
// sullo shop non ci sono: offrirli a un rivenditore vorrebbe dire
// promettere una merce che poi non si sa come fargli avere.
// il lordo di una cifra netta. Scritto qui e non dentro la riga perche'
// lo usano la colonna e la nota in fondo, e due conti diversi sullo
// stesso prezzo sono il difetto da cui viene tutta questa correzione.
export function conIva(netto, aliquota) {
  if (netto == null) return null;
  // Number(null) e Number("") fanno zero, non «non lo so»: un'aliquota
  // che manca diventerebbe «IVA non dovuta», e la colonna del lordo
  // ripeterebbe il netto dicendo una cosa falsa. Senza aliquota vale il
  // 22%, che e' quella di tutti e 187 i prodotti del listino.
  const scritta = aliquota === null || aliquota === undefined || aliquota === "" ? null : Number(aliquota);
  const iva = Number.isFinite(scritta) ? scritta : 22;
  return Math.round(Number(netto) * (1 + iva / 100) * 100) / 100;
}

// che cosa scrivere in fondo alla pagina. Oggi i 187 prodotti del
// listino sono tutti al 22%, e dirlo in cifra tonda vale piu' di una
// formula; ma se un domani ce ne fosse uno a un'aliquota diversa, una
// riga che dice «22%» mentirebbe su quello. Quindi il piede si guarda i
// prodotti che sta stampando.
export function notaIvaListino(righe) {
  const aliquote = [...new Set((righe || []).map((r) => Number(r.aliquota_iva)).filter((n) => Number.isFinite(n)))];
  const quale = aliquote.length === 1 ? `IVA ${String(aliquote[0]).replace(".", ",")}%` : "IVA secondo l'aliquota di ciascun prodotto";
  return `prezzi in euro, ${quale}`;
}

export function raggruppaPerReparto(righe) {
  const dentro = (righe || []).filter((r) =>
    r.prezzo_rivenditore != null && r.pubblico_lordo != null && r.sullo_shop !== false);
  const perBlocco = new Map();
  dentro.forEach((r) => {
    const n = r.blocco_ordine ?? 99;
    if (!perBlocco.has(n)) perBlocco.set(n, []);
    perBlocco.get(n).push(r);
  });
  return [...perBlocco.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, prodotti]) => ({
      numero: n,
      nome: (BLOCCHI.find((b) => b.n === n) || {}).nome || "ALTRI PRODOTTI",
      prodotti: [...prodotti].sort((a, b) => String(a.nome).localeCompare(String(b.nome), "it")),
    }));
}

// pdf-lib pesa, quindi arriva solo quando serve davvero. App.jsx ha gia'
// il suo caricatore con la cache: se lo passa si usa quello, altrimenti
// ci si arrangia qui.
let _pdfLibLocale = null;
export async function caricaPdfLibLocale() {
  if (!_pdfLibLocale) {
    const pdfLib = await import("pdf-lib");
    _pdfLibLocale = { PDFDocument: pdfLib.PDFDocument, StandardFonts: pdfLib.StandardFonts, rgb: pdfLib.rgb };
  }
  return _pdfLibLocale;
}

// Le foto si scaricano a gruppi. Una per volta, duecento prodotti sono
// minuti di attesa: ogni foto e' un viaggio fino al sito e ritorno, e
// stare in fila non serve a niente. Otto insieme tengono occupata la rete
// senza sommergere il ponte.
export const INSIEME = 8;
export async function inParallelo(elementi, quanti, lavoro) {
  let prossimo = 0;
  async function operaio() {
    while (prossimo < elementi.length) {
      const mio = prossimo;
      prossimo += 1;
      await lavoro(elementi[mio], mio);
    }
  }
  await Promise.all(Array.from({ length: Math.min(quanti, elementi.length) }, operaio));
}

// I dati della societa' stanno in Setting, una riga sola
// (`intestazione_societa`). Si leggono qui: se non arrivano, il listino si
// fa lo stesso — un piede senza partita IVA e' meno grave di un listino
// che non esce.
export async function datiSocieta() {
  try {
    const { data } = await supabase.from("intestazione_societa").select("*").maybeSingle();
    if (!data) return [];
    return ["nome", "indirizzo", "indirizzo_2", "riga_4", "riga_5"]
      .map((c) => String(data[c] || "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
  } catch { return []; }
}

export async function creaListinoPdf(righe, { getPdfLib, onAvanzamento } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await (getPdfLib || caricaPdfLibLocale)();
  const reparti = raggruppaPerReparto(righe);
  const quanti = reparti.reduce((s, r) => s + r.prodotti.length, 0);

  // Tutte le foto prima, poi si disegna: cosi' l'attesa e' una sola e la
  // barra di avanzamento dice una cosa vera.
  const righeSocieta = await datiSocieta();
  const bytesLogo = await caricaLogoTestata();
  const fotoPerProdotto = new Map();
  const tutti = reparti.flatMap((r) => r.prodotti);
  let scaricate = 0;
  await inParallelo(tutti, INSIEME, async (p) => {
    fotoPerProdotto.set(p.id, await fotoPerPdf(p.foto_url));
    scaricate += 1;
    onAvanzamento?.(scaricate, quanti);
  });

  const pdf = await PDFDocument.create();
  pdf.setTitle("Listino rivenditore Elitederma");
  const normale = await pdf.embedFont(StandardFonts.Helvetica);
  const grassetto = await pdf.embedFont(StandardFonts.HelveticaBold);
  // il nome della ditta vuole le grazie, come sulla carta intestata
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifGrassetto = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const colore = (c) => rgb(c[0], c[1], c[2]);
  const logo = await innestaLogo(pdf, bytesLogo);
  const caratteri = { normale, grassetto, serif, serifGrassetto };

  // le colonne: x di partenza e larghezza utile. I prezzi si scrivono
  // allineati a destra, perche' incolonnati si confrontano con l'occhio
  const xFoto = MARGINE;
  const xNome = MARGINE + LATO_FOTO + 10;
  const destraPagina = A4.larghezza - MARGINE;
  // QUATTRO NUMERI, NETTO E LORDO PER TUTTI E DUE I PREZZI (15/11/2026,
  // scelto dal titolare: «quel listino genera una lista che e'
  // contraddittoria… dovremmo elencare i prezzi per entrambe le colonne
  // IVA esclusa e IVA inclusa»).
  //
  // Prima erano due, e stavano su DUE BASI DIVERSE senza dirlo: al
  // pubblico il lordo (600,00), al rivenditore il netto (290,16). Chi
  // leggeva calcolava uno sconto del 51,6% che non esiste — quello vero
  // e' il 41% — e il piede della pagina dichiarava «prezzi IVA inclusa»,
  // che era falso proprio sulla colonna che il rivenditore guarda. Su un
  // foglio che gira e viene stampato, sono ventidue punti di
  // malinteso su una fattura.
  //
  // Lo sconto in percentuale resta fuori: c'era e se n'e' andato
  // l'08/10/2026, perche' a chi compra interessa quanto paga e una
  // percentuale accanto al prezzo e' un invito a contrattare su quella
  // invece che sul prezzo. Nel listino dentro l'app c'e', dove serve a
  // decidere.
  const colonne = [
    { chiave: "pubblico_netto", gruppo: "Prezzo al pubblico", sotto: "netto", destra: destraPagina - 220 },
    { chiave: "pubblico_lordo", gruppo: "Prezzo al pubblico", sotto: "lordo", destra: destraPagina - 150 },
    { chiave: "prezzo_rivenditore", gruppo: "Prezzo rivenditore", sotto: "netto", destra: destraPagina - 70 },
    { chiave: "rivenditore_lordo", gruppo: "Prezzo rivenditore", sotto: "lordo", destra: destraPagina },
  ];
  const larghezzaNome = colonne[0].destra - 56 - xNome;

  let pagina = null;
  let y = 0;
  let numeroPagina = 0;

  const scriviDestra = (testo, destra, yRiga, font, dimensione, c) => {
    const t = soloWinAnsi(testo);
    pagina.drawText(t, { x: destra - font.widthOfTextAtSize(t, dimensione), y: yRiga, size: dimensione, font, color: colore(c) });
  };

  // LA TESTATA sta in `intestazione.js`, insieme a quella del listino
  // rivenditori: sono due fogli che finiscono nelle mani della stessa
  // persona, e due disegni dello stesso marchio si scostano al primo
  // ritocco. Dal 18/11/2026 il marchio e' il file vero e non piu'
  // "ELITEDERMA" scritto in Times.
  function nuovaPagina() {
    pagina = pdf.addPage([A4.larghezza, A4.altezza]);
    numeroPagina += 1;
    y = A4.altezza - MARGINE;
    const data = new Date().toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });
    const comune = {
      logo, titolo: "Listino rivenditore", data, margine: MARGINE,
      destra: destraPagina, font: caratteri, colore, y,
    };
    y = numeroPagina === 1 ? disegnaTestata(pagina, comune) : disegnaTestatina(pagina, comune);
    intestazioneColonne();
  }

  function intestazioneColonne() {
    pagina.drawText("PRODOTTO", { x: xNome, y: y - 16, size: 7.5, font: grassetto, color: colore(GRIGIO) });
    // il nome del gruppo sopra le sue due colonne, allineato a destra
    // sull'ultima: scritto su ognuna sarebbe lo stesso titolo due volte
    [1, 3].forEach((i) => scriviDestra(colonne[i].gruppo.toUpperCase(), colonne[i].destra, y - 6, grassetto, 7.5, GRIGIO));
    colonne.forEach((c) => scriviDestra(c.sotto, c.destra, y - 16, normale, 7, GRIGIO));
    pagina.drawLine({ start: { x: MARGINE, y: y - 23 }, end: { x: destraPagina, y: y - 23 }, thickness: 0.8, color: colore(BORDO) });
    y -= 31;
  }

  function spazio(quanto) {
    if (y - quanto < MARGINE + 16) nuovaPagina();
  }

  nuovaPagina();

  for (const reparto of reparti) {
    // il titolo del reparto non resta mai solo in fondo alla pagina: con
    // meno di due righe sotto si passa alla successiva
    spazio(28 + ALTEZZA_RIGA * 2);
    pagina.drawRectangle({ x: MARGINE, y: y - 18, width: destraPagina - MARGINE, height: 20, color: colore(NAVY) });
    pagina.drawText(soloWinAnsi(reparto.nome), { x: MARGINE + 8, y: y - 12, size: 9.5, font: grassetto, color: rgb(1, 1, 1) });
    scriviDestra(`${reparto.prodotti.length} prodotti`, destraPagina - 8, y - 12, normale, 8, [1, 1, 1]);
    y -= 28;

    let dispari = false;
    for (const p of reparto.prodotti) {
      spazio(ALTEZZA_RIGA);
      dispari = !dispari;
      if (dispari) {
        pagina.drawRectangle({ x: MARGINE, y: y - ALTEZZA_RIGA + 6, width: destraPagina - MARGINE, height: ALTEZZA_RIGA, color: colore(RIGA_CHIARA) });
      }

      const foto = fotoPerProdotto.get(p.id);
      if (foto) {
        try {
          const immagine = foto.tipo === "png" ? await pdf.embedPng(foto.bytes) : await pdf.embedJpg(foto.bytes);
          const scala = Math.min(LATO_FOTO / immagine.width, LATO_FOTO / immagine.height);
          const w = immagine.width * scala, h = immagine.height * scala;
          pagina.drawImage(immagine, {
            x: xFoto + (LATO_FOTO - w) / 2,
            y: y - ALTEZZA_RIGA + 10 + (LATO_FOTO - h) / 2,
            width: w, height: h,
          });
        } catch { /* una foto che pdf-lib rifiuta lascia il posto vuoto */ }
      }

      const yTesto = y - 14;
      pagina.drawText(accorcia(p.nome, normale, 9, larghezzaNome), { x: xNome, y: yTesto, size: 9, font: normale, color: colore(NAVY) });
      // il prezzo al pubblico in grigio, quello del rivenditore in navy:
      // e' il suo, ed e' quello che cerca per primo. Il netto in
      // grassetto perche' e' la cifra che gli verra' fatturata
      scriviDestra(euro(p.pubblico_netto), colonne[0].destra, yTesto, normale, 9, GRIGIO);
      scriviDestra(euro(p.pubblico_lordo), colonne[1].destra, yTesto, normale, 9, GRIGIO);
      scriviDestra(euro(p.prezzo_rivenditore), colonne[2].destra, yTesto, grassetto, 10, NAVY);
      scriviDestra(euro(conIva(p.prezzo_rivenditore, p.aliquota_iva)), colonne[3].destra, yTesto, normale, 9, NAVY);

      y -= ALTEZZA_RIGA;
    }
    y -= 6;
  }

  // IL PIEDE, su tutte le pagine. Qui stanno i dati della societa': un
  // listino gira, viene stampato, finisce in mano a qualcuno che magari
  // vuole ordinare — e deve poter leggere chi siamo e dove scrivere senza
  // tornare a cercare la mail con cui gliel'abbiamo mandato.
  const data = new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
  // la nota sull'IVA si legge dai prodotti stampati, non da una
  // costante: vedi notaIvaListino
  const notaIva = notaIvaListino(tutti);
  const rigaSocieta = righeSocieta.length
    ? righeSocieta.join("  \u00B7  ")
    : "Elitederma";
  pdf.getPages().forEach((pg, i) => {
    pg.drawLine({ start: { x: MARGINE, y: 34 }, end: { x: destraPagina, y: 34 }, thickness: 0.6, color: colore(BORDO) });
    pg.drawText(soloWinAnsi(rigaSocieta), { x: MARGINE, y: 24, size: 7, font: normale, color: colore(GRIGIO) });
    pg.drawText(soloWinAnsi(`Listino rivenditore del ${data} - ${notaIva}`), {
      x: MARGINE, y: 15, size: 7, font: normale, color: colore(GRIGIO),
    });
    const n = `${i + 1} / ${pdf.getPageCount()}`;
    pg.drawText(n, { x: destraPagina - grassetto.widthOfTextAtSize(n, 8), y: 15, size: 8, font: grassetto, color: colore(NAVY) });
  });

  return { bytes: await pdf.save(), prodotti: quanti, pagine: pdf.getPageCount() };
}

// LO SCARICO STA IN UN POSTO SOLO (27/11/2026): era scritto identico
// qui, in `eventi/bolla.js` e in App.jsx. Si ri-esporta perche' i cinque
// punti che lo importano da questo file continuino a trovarlo.
export { scaricaPdf } from "../file/pdf.js";

// usato solo dal banco di prova: tiene fuori supabase da chi vuole
// provare l'impaginazione senza rete
export const _soloPerProve = { fotoPerPdf, supabase };
