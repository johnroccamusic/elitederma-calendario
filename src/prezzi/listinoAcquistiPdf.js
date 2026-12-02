// IL LISTINO ACQUISTI in PDF, formato A4.
//
// Un foglio per ordinare e per confrontare i fornitori: foto, nome del
// prodotto e prezzo di acquisto, divisi per reparto nell'ordine del menu
// del sito.
//
// LE FOTO SONO GRANDI IL DOPPIO, chiesto dal titolare il 02/12/2026: il
// listino rivenditore le ha in un quadrato da 30 punti, qui da 60. Non è
// un vezzo — questo foglio si guarda per riconoscere un prodotto che si
// ha in mano o in uno scatolone, mentre l'altro si legge per il prezzo.
// E non basta ingrandire il quadrato: le foto vanno anche SCARICATE più
// grandi (240 px invece di 120), o dentro il doppio dello spazio si
// vedono sgranate.
//
// Quello che NON va in questo file è il conto: il costo di un kit è la
// somma della sua distinta e lo fa il database (`v_prezzi_listini`). Qui
// si legge e si impagina.
import { soloWinAnsi } from "./winansi.js";
import { caricaLogoTestata, innestaLogo, disegnaTestata, disegnaTestatina } from "./intestazione.js";
import {
  accorcia, fotoPerPdf, inParallelo, INSIEME, caricaPdfLibLocale, datiSocieta,
} from "./listinoPdf.js";
import { repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, repartoDi } from "./listinoAcquisti.js";

const A4 = { larghezza: 595.28, altezza: 841.89 };
const MARGINE = 34;
// IL DOPPIO DEL SOLITO: il listino rivenditore ha LATO_FOTO = 30.
export const LATO_FOTO = 60;
const LATO_FOTO_SCARICATA = 240;   // il doppio anche in pixel, o si sgrana
const ALTEZZA_RIGA = 70;           // deve contenere la foto e respirare

const NAVY = [0.055, 0.106, 0.200];
const GRIGIO = [0.42, 0.45, 0.52];
const RIGA_CHIARA = [0.976, 0.969, 0.953];
const BORDO = [0.886, 0.867, 0.835];
const ROSSO = [0.753, 0.224, 0.169];

const euro = (n) => (n == null ? "-" : `${Number(n).toFixed(2).replace(".", ",")}`);

/**
 * Il listino acquisti in PDF.
 *
 * `escluse` sono le due liste delle spunte: i reparti e i prodotti che
 * restano fuori. Il filtro NON si rifà qui — passa da
 * `righeDelPdfAcquisti`, la stessa funzione che conta le righe scritte in
 * pagina e che accende il tasto: due filtri vorrebbero dire un numero
 * promesso e un foglio diverso.
 */
export async function creaListinoAcquistiPdf(righe, {
  getPdfLib, onAvanzamento, escluse,
  // `righeSocieta` e `logo` si possono passare gia' pronti, come nel
  // listino rivenditori: chi ha gia' letto quei due non li rilegge, e il
  // banco di prova puo' fare un PDF vero senza rete.
  righeSocieta: righeSocietaDate, logo: logoDato,
} = {}) {
  const { PDFDocument, StandardFonts, rgb } = await (getPdfLib || caricaPdfLibLocale)();
  const dentro = righeDelPdfAcquisti(righe, escluse);
  const reparti = repartiDelListinoAcquisti(dentro);
  const quanti = dentro.length;

  const righeSocieta = righeSocietaDate ?? await datiSocieta();
  const bytesLogo = logoDato !== undefined ? logoDato : await caricaLogoTestata();
  const fotoPerProdotto = new Map();
  let scaricate = 0;
  await inParallelo(dentro, INSIEME, async (p) => {
    fotoPerProdotto.set(p.id, await fotoPerPdf(p.foto_url, LATO_FOTO_SCARICATA));
    scaricate += 1;
    onAvanzamento?.(scaricate, quanti);
  });

  const pdf = await PDFDocument.create();
  pdf.setTitle("Listino acquisti Elitederma");
  const normale = await pdf.embedFont(StandardFonts.Helvetica);
  const grassetto = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifGrassetto = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const colore = (c) => rgb(c[0], c[1], c[2]);
  const logo = await innestaLogo(pdf, bytesLogo);
  const caratteri = { normale, grassetto, serif, serifGrassetto };

  const xFoto = MARGINE;
  const xNome = MARGINE + LATO_FOTO + 12;
  const destraPagina = A4.larghezza - MARGINE;
  const destraPrezzo = destraPagina;
  const larghezzaNome = destraPrezzo - 90 - xNome;

  let pagina = null;
  let y = 0;
  let numeroPagina = 0;

  const scriviDestra = (testo, destra, yRiga, font, dimensione, c) => {
    const t = soloWinAnsi(testo);
    pagina.drawText(t, { x: destra - font.widthOfTextAtSize(t, dimensione), y: yRiga, size: dimensione, font, color: colore(c) });
  };

  // LA TESTATA È QUELLA DI SEMPRE (`intestazione.js`): è la carta
  // intestata della società, e un secondo disegno dello stesso marchio si
  // scosterebbe al primo ritocco.
  function nuovaPagina() {
    pagina = pdf.addPage([A4.larghezza, A4.altezza]);
    numeroPagina += 1;
    y = A4.altezza - MARGINE;
    const data = new Date().toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });
    const comune = {
      logo, titolo: "Listino acquisti", data, margine: MARGINE,
      destra: destraPagina, font: caratteri, colore, y,
    };
    y = numeroPagina === 1 ? disegnaTestata(pagina, comune) : disegnaTestatina(pagina, comune);
    intestazioneColonne();
  }

  function intestazioneColonne() {
    pagina.drawText("PRODOTTO", { x: xNome, y: y - 16, size: 7.5, font: grassetto, color: colore(GRIGIO) });
    scriviDestra("PREZZO DI ACQUISTO", destraPrezzo, y - 16, grassetto, 7.5, GRIGIO);
    pagina.drawLine({ start: { x: MARGINE, y: y - 23 }, end: { x: destraPagina, y: y - 23 }, thickness: 0.8, color: colore(BORDO) });
    y -= 31;
  }

  function spazio(quanto) {
    if (y - quanto < MARGINE + 24) nuovaPagina();
  }

  nuovaPagina();

  for (const reparto of reparti) {
    // il titolo di un reparto non resta mai solo in fondo alla pagina
    spazio(28 + ALTEZZA_RIGA);
    pagina.drawRectangle({ x: MARGINE, y: y - 18, width: destraPagina - MARGINE, height: 20, color: colore(NAVY) });
    pagina.drawText(soloWinAnsi(reparto.nome), { x: MARGINE + 8, y: y - 12, size: 9.5, font: grassetto, color: rgb(1, 1, 1) });
    scriviDestra(`${reparto.righe.length} prodotti`, destraPagina - 8, y - 12, normale, 8, [1, 1, 1]);
    y -= 28;

    let dispari = false;
    for (const p of reparto.righe) {
      spazio(ALTEZZA_RIGA);
      dispari = !dispari;
      if (dispari) {
        pagina.drawRectangle({ x: MARGINE, y: y - ALTEZZA_RIGA + 8, width: destraPagina - MARGINE, height: ALTEZZA_RIGA, color: colore(RIGA_CHIARA) });
      }

      const foto = fotoPerProdotto.get(p.id);
      if (foto) {
        try {
          const immagine = foto.tipo === "png" ? await pdf.embedPng(foto.bytes) : await pdf.embedJpg(foto.bytes);
          const scala = Math.min(LATO_FOTO / immagine.width, LATO_FOTO / immagine.height);
          const w = immagine.width * scala, h = immagine.height * scala;
          pagina.drawImage(immagine, {
            x: xFoto + (LATO_FOTO - w) / 2,
            y: y - ALTEZZA_RIGA + 12 + (LATO_FOTO - h) / 2,
            width: w, height: h,
          });
        } catch { /* una foto che pdf-lib rifiuta lascia il posto vuoto */ }
      }

      // il nome a metà dell'altezza della foto, non in cima: con un
      // quadrato da 60 punti un nome appoggiato al bordo alto si legge
      // come l'etichetta della riga di sopra
      const yTesto = y - ALTEZZA_RIGA / 2 - 2;
      pagina.drawText(accorcia(p.nome, normale, 10, larghezzaNome), { x: xNome, y: yTesto, size: 10, font: normale, color: colore(NAVY) });
      if (p.tipo === "bundle") {
        pagina.drawText(soloWinAnsi("kit · costo dalla distinta"), { x: xNome, y: yTesto - 11, size: 7.5, font: normale, color: colore(GRIGIO) });
      }
      scriviDestra(euro(p.costo_acquisto), destraPrezzo, yTesto, grassetto, 11, NAVY);

      y -= ALTEZZA_RIGA;
    }
    y -= 6;
  }

  // QUESTO FOGLIO PORTA I COSTI D'ACQUISTO, e va scritto su ogni pagina.
  // Il listino rivenditore esiste apposta per non farli uscire mai — una
  // pagina staccata da questa pila, senza una riga che dica cos'è, è
  // indistinguibile da un listino da consegnare.
  const data = new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
  const rigaSocieta = righeSocieta.length ? righeSocieta.join("  ·  ") : "Elitederma";
  pdf.getPages().forEach((pg, i) => {
    pg.drawLine({ start: { x: MARGINE, y: 34 }, end: { x: destraPagina, y: 34 }, thickness: 0.6, color: colore(BORDO) });
    pg.drawText(soloWinAnsi(rigaSocieta), { x: MARGINE, y: 24, size: 7, font: normale, color: colore(GRIGIO) });
    pg.drawText(soloWinAnsi(`DOCUMENTO INTERNO · prezzi di acquisto · Listino acquisti del ${data}`), {
      x: MARGINE, y: 15, size: 7, font: grassetto, color: colore(ROSSO),
    });
    const n = `${i + 1} / ${pdf.getPageCount()}`;
    pg.drawText(n, { x: destraPrezzo - grassetto.widthOfTextAtSize(n, 8), y: 15, size: 8, font: grassetto, color: colore(NAVY) });
  });

  return {
    bytes: await pdf.save(),
    prodotti: quanti,
    pagine: pdf.getPageCount(),
    reparti: reparti.length,
    totale: totaleACosto(dentro),
    // a chi chiama serve sapere cosa è rimasto fuori, per dirlo
    fuori: (righe || []).length - quanti,
  };
}

export { repartoDi };
export { scaricaPdf } from "../file/pdf.js";
