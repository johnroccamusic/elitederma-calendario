// IL LISTINO ACQUISTI in PDF, formato A4, in TRE LINGUE e TRE MONETE.
//
// Il titolare, il 02/12/2026: «un listino con immagini nome del prodotto
// e prezzo di acquisto di ogni prodotto, divisi per categorie»; poi «fai
// il listino bilingua italiano e inglese e cinese, e fai gli importi in
// euro, dollari e yuan cinesi»; poi «un altro flag vicino a ciascun
// prodotto che cliccato decurta dal prezzo di acquisto il 30% che è il
// prezzo della spedizione».
//
// LE FOTO SONO GRANDI IL DOPPIO: il listino rivenditore le ha in un
// quadrato da 30 punti, qui da 60. E non basta ingrandire il quadrato —
// le foto vanno anche SCARICATE più grandi (240 px invece di 120), o
// dentro il doppio dello spazio si vedono sgranate.
//
// IL CINESE HA BISOGNO DI UN FONT, e questa è la cosa da sapere prima di
// tutte: le Helvetica di pdf-lib sono WinAnsi, e un carattere cinese
// disegnato con loro non esce — `soloWinAnsi` lo butta via in silenzio,
// che è il peggio possibile su un foglio «trilingue». Quindi il cinese si
// disegna SOLO con un font vero innestato, e senza quel font il listino
// esce in italiano e inglese DICENDOLO (`cinese: false` nel risultato, e
// la pagina lo scrive). Mai un foglio che promette tre lingue e ne
// stampa due.
import { soloWinAnsi } from "./winansi.js";
import { caricaLogoTestata, innestaLogo, disegnaTestata, disegnaTestatina } from "./intestazione.js";
import {
  accorcia, fotoPerPdf, inParallelo, INSIEME, caricaPdfLibLocale, datiSocieta,
} from "./listinoPdf.js";
import {
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, repartoDi,
  prezzoDaStampare, SPEDIZIONE_PCT_DEFAULT, testoCineseDelFoglio,
} from "./listinoAcquisti.js";
import { PAROLE, repartoTradotto, conteggioReparto, moneteDisponibili, importo, scriviImporto, cambiValidi } from "./listinoAcquistiLingue.js";
import { scriviCambio, FONTE_BCE } from "./cambi.js";

const A4 = { larghezza: 595.28, altezza: 841.89 };
const MARGINE = 34;
// IL DOPPIO DEL SOLITO: il listino rivenditore ha LATO_FOTO = 30.
export const LATO_FOTO = 60;
const LATO_FOTO_SCARICATA = 240;   // il doppio anche in pixel, o si sgrana
const ALTEZZA_RIGA = 72;           // deve contenere la foto e tre righe di nome

const NAVY = [0.055, 0.106, 0.200];
const GRIGIO = [0.42, 0.45, 0.52];
const RIGA_CHIARA = [0.976, 0.969, 0.953];
const BORDO = [0.886, 0.867, 0.835];
const ROSSO = [0.753, 0.224, 0.169];

// DOVE STA IL FONT CINESE. Due strade, provate in quest'ordine, così va
// bene sia tenerlo nel repo sia caricarlo una volta da Setting senza
// gonfiare il repository: chi lo mette in `public/` non deve fare altro.
export const FONT_CINESE_PUBBLICO = "/font-cinese.ttf";
export const FONT_CINESE_SECCHIO = "font-pdf";
export const FONT_CINESE_FILE = "font-cinese.ttf";

/**
 * Il font cinese: `{ bytes, origine }`, o `null` se non c'è.
 *
 * DAL 02/12/2026 IL FONT STA NELL'APP (`public/font-cinese.ttf`, Noto
 * Sans SC Regular, SIL OFL): così non c'è niente da caricare, per
 * nessuno, e non si può più caricare quello sbagliato — che è già
 * successo una volta, con un Noto Sans TC che stampava settanta buchi
 * dentro le parole. Il secchio resta come **ripiego**, per il giorno in
 * cui servisse un font che l'app non ha; quello che sta lì dentro oggi
 * non viene più letto, e la pagina lo dice invece di lasciar credere che
 * caricarne un altro cambi qualcosa.
 *
 * Non lancia mai: un font che non arriva non deve fermare il listino,
 * deve togliergli una lingua e farlo dire.
 */
export async function caricaFontCinese(supabase) {
  try {
    const r = await fetch(FONT_CINESE_PUBBLICO);
    // un 404 su Vercel torna la pagina index.html, non un errore: si
    // guarda che siano davvero byte di font e non dell'HTML
    if (r.ok) {
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (sembraUnFont(bytes)) return { bytes, origine: "app" };
    }
  } catch { /* si prova il secchio */ }
  if (!supabase) return null;
  try {
    const { data } = await supabase.storage.from(FONT_CINESE_SECCHIO).download(FONT_CINESE_FILE);
    if (!data) return null;
    const bytes = new Uint8Array(await data.arrayBuffer());
    return sembraUnFont(bytes) ? { bytes, origine: "secchio" } : null;
  } catch { return null; }
}

// La firma dei formati che fontkit sa leggere: TrueType (0x00010000),
// 'true', 'ttcf' e OpenType/CFF ('OTTO'). Senza questo controllo una
// pagina HTML scambiata per font fa esplodere `embedFont` a metà
// documento, e il listino non esce affatto.
/**
 * I CARATTERI CINESI CHE QUEL FONT NON SA DISEGNARE.
 *
 * Trovato il 02/12/2026 leggendo il foglio vero: caricato per sbaglio un
 * **Noto Sans TC** (cinese TRADIZIONALE, e di peso Thin) al posto di un
 * **SC** (semplificato), `embedFont` riusciva, il risultato diceva
 * `cinese: true`, e il PDF usciva con dei BUCHI dentro le parole —
 * «非目录物料» stampato «非目 物料», «产品» stampato « 品». Misurato sul
 * testo vero del listino: **70 caratteri su 325 senza glifo**, cioè più
 * di uno su cinque, e nessuno lo diceva.
 *
 * Un carattere mancante non alza nessun errore: pdf-lib disegna il
 * glifo .notdef, che è vuoto. Quindi la copertura si CHIEDE a fontkit
 * prima, carattere per carattere — è l'unico modo di sapere se un foglio
 * «trilingue» lo è davvero.
 */
export function cineseSenzaGlifo(fontkit, bytes, testo) {
  if (!fontkit || !bytes || !testo) return [];
  let f;
  try { f = fontkit.create(bytes); } catch { return []; }
  if (typeof f?.hasGlyphForCodePoint !== "function") return [];
  const fuori = [];
  // sopra U+2E7F comincia il CJK: sotto ci sono le lettere e la
  // punteggiatura, che le Helvetica disegnano già
  for (const ch of new Set(String(testo))) {
    const cp = ch.codePointAt(0);
    if (cp > 0x2e7f && !f.hasGlyphForCodePoint(cp)) fuori.push(ch);
  }
  return fuori;
}

export function sembraUnFont(bytes) {
  if (!bytes || bytes.length < 4) return false;
  const q = [bytes[0], bytes[1], bytes[2], bytes[3]];
  const tag = String.fromCharCode(...q);
  if (tag === "OTTO" || tag === "true" || tag === "ttcf") return true;
  return q[0] === 0x00 && q[1] === 0x01 && q[2] === 0x00 && q[3] === 0x00;
}

/**
 * Il listino acquisti in PDF.
 *
 * Il filtro delle esclusioni NON si rifà qui: passa da
 * `righeDelPdfAcquisti`, la stessa funzione che conta le righe scritte in
 * pagina e che accende il tasto. Lo stesso per il prezzo, che passa da
 * `prezzoDaStampare`: due conti vorrebbero dire un numero promesso e un
 * foglio diverso.
 */
export async function creaListinoAcquistiPdf(righe, {
  getPdfLib, onAvanzamento, escluse,
  senzaSpedizione = [], spedizionePct = SPEDIZIONE_PCT_DEFAULT,
  cambi = null,
  // `righeSocieta`, `logo` e `fontCinese` si possono passare già pronti:
  // chi li ha già letti non li rilegge, e il banco di prova può fare un
  // PDF vero senza rete.
  righeSocieta: righeSocietaDate, logo: logoDato, fontCinese: fontCineseDato,
  // LA STIMA DEL CONSUMO PERSONALE: `Map<id, { pezzi }>`, o niente.
  // Quando c'è, il foglio prende una colonna in più — ed è una
  // decisione del titolare del 03/12/2026 («si, voglio dargli
  // l'informazione»): quei numeri li legge il fornitore.
  stime = null,
} = {}) {
  const pdfLib = await (getPdfLib || caricaPdfLibLocale)();
  const { PDFDocument, StandardFonts, rgb } = pdfLib;
  // FONTKIT SI PRENDE DA SE' SE CHI CHIAMA NON L'HA PORTATO, ed e' la
  // difesa contro il modo in cui questo foglio torna bilingue in
  // silenzio: `caricaPdfLibLocale` — il ripiego di chi non passa
  // `getPdfLib` — non lo contiene, e senza fontkit `embedFont` non si
  // puo' nemmeno chiamare. Prima bastava che la pagina si dimenticasse
  // una prop e il cinese spariva senza un errore. Si carica solo
  // quando un font c'e' davvero: a chi stampa in due lingue non costa
  // niente.
  let fontkit = pdfLib.fontkit;
  if (fontCineseDato && !fontkit) {
    try { fontkit = (await import("@pdf-lib/fontkit")).default; } catch { fontkit = null; }
  }
  const dentro = righeDelPdfAcquisti(righe, escluse);
  const opzioniPrezzo = { senzaSpedizione: new Set(senzaSpedizione), spedizionePct };
  const reparti = repartiDelListinoAcquisti(dentro);
  const quanti = dentro.length;
  const monete = moneteDisponibili(cambi);
  const c = cambiValidi(cambi);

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
  pdf.setTitle("Listino acquisti Elitederma - Purchase price list");
  const normale = await pdf.embedFont(StandardFonts.Helvetica);
  const grassetto = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifGrassetto = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const colore = (c2) => rgb(c2[0], c2[1], c2[2]);
  const logo = await innestaLogo(pdf, bytesLogo);
  const caratteri = { normale, grassetto, serif, serifGrassetto };

  // IL FONT CINESE, innestato in SOTTOINSIEME: un font CJK intero pesa
  // dieci megabyte e un listino non si manda per email. Con `subset`
  // dentro il PDF finiscono solo i caratteri usati davvero.
  let cinese = null;
  // LA CORNICE È NOSTRA, I NOMI SONO DATI, e per questo si guardano
  // separati. La cornice — intestazioni, reparti, piede — è un elenco
  // piccolo e fisso: un buco lì vuol dire che il font è della LINGUA
  // SBAGLIATA (un tradizionale al posto di un semplificato), e allora il
  // cinese non si disegna affatto, perché mezzo foglio di parole bucate
  // è peggio di un foglio in due lingue dichiarato. Un buco in UN nome
  // di prodotto no: è un carattere raro in una riga, e non deve portarsi
  // via il cinese delle altre centonovantacinque.
  let mancanti = [];
  let fontDellaLinguaSbagliata = false;
  if (fontCineseDato && sembraUnFont(fontCineseDato) && fontkit) {
    const { cornice, nomi } = testoCineseDelFoglio(dentro);
    const mancaCornice = cineseSenzaGlifo(fontkit, fontCineseDato, cornice);
    mancanti = [...new Set([...mancaCornice, ...cineseSenzaGlifo(fontkit, fontCineseDato, nomi)])];
    fontDellaLinguaSbagliata = mancaCornice.length > 0;
    if (!fontDellaLinguaSbagliata) {
      try {
        pdf.registerFontkit(fontkit);
        cinese = await pdf.embedFont(fontCineseDato, { subset: true });
      } catch { cinese = null; }
    }
  }

  const xFoto = MARGINE;
  const xNome = MARGINE + LATO_FOTO + 12;
  const destraPagina = A4.larghezza - MARGINE;
  // una colonna per moneta, larghe uguali e allineate a destra: due
  // prezzi incolonnati si confrontano con l'occhio
  const LARGA = 78;
  const colonne = monete.map((m, i) => ({
    ...m, destra: destraPagina - (monete.length - 1 - i) * LARGA,
  }));
  // LA COLONNA DELLA STIMA sta a sinistra dei prezzi e si prende la sua
  // larghezza dal nome: il nome può andare a capo, un numero no.
  const LARGA_STIMA = 92;
  const conStima = stime instanceof Map && stime.size > 0;
  const destraStima = conStima ? colonne[0].destra - LARGA : null;
  const larghezzaNome = (conStima ? destraStima - LARGA_STIMA : colonne[0].destra - LARGA) - xNome;

  let pagina = null;
  let y = 0;
  let numeroPagina = 0;

  const scriviDestra = (testo, destra, yRiga, font, dimensione, col) => {
    const t = soloWinAnsi(testo);
    pagina.drawText(t, { x: destra - font.widthOfTextAtSize(t, dimensione), y: yRiga, size: dimensione, font, color: colore(col) });
  };
  // IL CINESE NON PASSA DA `soloWinAnsi`, o sparirebbe: si disegna col
  // font innestato, e se il font non c'è non si disegna affatto.
  const scriviCinese = (testo, x, yRiga, dimensione, col) => {
    if (!cinese || !testo) return false;
    try {
      pagina.drawText(String(testo), { x, y: yRiga, size: dimensione, font: cinese, color: colore(col) });
      return true;
    } catch { return false; }
  };
  const scriviCineseDestra = (testo, destra, yRiga, dimensione, col) => {
    if (!cinese || !testo) return false;
    try {
      const t = String(testo);
      pagina.drawText(t, { x: destra - cinese.widthOfTextAtSize(t, dimensione), y: yRiga, size: dimensione, font: cinese, color: colore(col) });
      return true;
    } catch { return false; }
  };

  function nuovaPagina() {
    pagina = pdf.addPage([A4.larghezza, A4.altezza]);
    numeroPagina += 1;
    y = A4.altezza - MARGINE;
    const data = new Date().toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });
    const comune = {
      logo, titolo: `${PAROLE.titolo.it} / ${PAROLE.titolo.en}`, data, margine: MARGINE,
      destra: destraPagina, font: caratteri, colore, y,
    };
    y = numeroPagina === 1 ? disegnaTestata(pagina, comune) : disegnaTestatina(pagina, comune);
    intestazioneColonne();
  }

  // LE INTESTAZIONI IMPILATE, una lingua per riga: italiano, inglese e —
  // se il font c'è — cinese. Non si scegli la lingua: questo foglio lo
  // legge il fornitore e lo legge chi sta di qua, e rigenerarlo per ogni
  // lettore vorrebbe dire due fogli che un giorno non coincidono.
  function intestazioneColonne() {
    pagina.drawText(PAROLE.prodotto.it.toUpperCase(), { x: xNome, y: y - 6, size: 7.5, font: grassetto, color: colore(GRIGIO) });
    pagina.drawText(soloWinAnsi(PAROLE.prodotto.en), { x: xNome, y: y - 15, size: 7, font: normale, color: colore(GRIGIO) });
    scriviCinese(PAROLE.prodotto.zh, xNome, y - 25, 7.5, GRIGIO);
    // L'INTESTAZIONE DEI PREZZI SI RESTRINGE SE NON CI STA. Dal
    // 03/12/2026 non dice piu' «Prezzo di acquisto» ma «Prezzo di
    // acquisto attuale da abbassare» — tre volte piu' lunga — e un
    // titolo che sborda finisce stampato SOPRA quello della colonna
    // accanto: e' il guasto del 18/11/2026 sul listino rivenditori, dove
    // non si capiva piu' quale numero stesse sotto quale colonna. Lo
    // spazio e' quello che resta a destra delle tre righe «PRODOTTO».
    const largoProdotto = Math.max(
      grassetto.widthOfTextAtSize(PAROLE.prodotto.it.toUpperCase(), 7.5),
      normale.widthOfTextAtSize(soloWinAnsi(PAROLE.prodotto.en), 7),
    );
    const spazioTitolo = colonne[colonne.length - 1].destra - (xNome + largoProdotto + 12);
    const staDentro = (testo, font, dim) => {
      let d = dim;
      while (d > 5 && font.widthOfTextAtSize(soloWinAnsi(testo), d) > spazioTitolo) d -= 0.25;
      return d;
    };
    const titoloIt = PAROLE.prezzo.it.toUpperCase();
    scriviDestra(titoloIt, colonne[colonne.length - 1].destra, y - 6, grassetto, staDentro(titoloIt, grassetto, 7.5), GRIGIO);
    scriviDestra(PAROLE.prezzo.en, colonne[colonne.length - 1].destra, y - 15, normale, staDentro(PAROLE.prezzo.en, normale, 7), GRIGIO);
    if (cinese) {
      let dz = 7.5;
      while (dz > 5 && cinese.widthOfTextAtSize(PAROLE.prezzo.zh, dz) > spazioTitolo) dz -= 0.25;
      scriviCineseDestra(PAROLE.prezzo.zh, colonne[colonne.length - 1].destra, y - 25, dz, GRIGIO);
    }
    // L'INTESTAZIONE DELLA STIMA, nelle tre lingue come tutto il resto.
    if (conStima) {
      const t1 = PAROLE.stima.it.toUpperCase();
      let d1 = 7.5;
      while (d1 > 5 && grassetto.widthOfTextAtSize(soloWinAnsi(t1), d1) > LARGA_STIMA - 4) d1 -= 0.25;
      scriviDestra(t1, destraStima, y - 6, grassetto, d1, GRIGIO);
      let d2 = 7;
      while (d2 > 4.5 && normale.widthOfTextAtSize(soloWinAnsi(PAROLE.stima.en), d2) > LARGA_STIMA - 4) d2 -= 0.25;
      scriviDestra(PAROLE.stima.en, destraStima, y - 15, normale, d2, GRIGIO);
      if (cinese) {
        let d3 = 7.5;
        while (d3 > 4.5 && cinese.widthOfTextAtSize(PAROLE.stima.zh, d3) > LARGA_STIMA - 4) d3 -= 0.25;
        scriviCineseDestra(PAROLE.stima.zh, destraStima, y - 25, d3, GRIGIO);
      }
      scriviDestra(PAROLE.annuo.it, destraStima, y - 35, grassetto, 7.5, NAVY);
    }
    // il codice della moneta sopra la sua colonna: è quello che si cerca
    colonne.forEach((col) => scriviDestra(col.codice, col.destra, y - 35, grassetto, 7.5, NAVY));
    pagina.drawLine({ start: { x: MARGINE, y: y - 42 }, end: { x: destraPagina, y: y - 42 }, thickness: 0.8, color: colore(BORDO) });
    y -= 50;
  }

  // il piede cresce di una riga quando c'è la colonna della stima: il
  // contenuto deve fermarsi più in alto, o l'ultima riga ci finisce sopra
  const altoPiede = conStima ? 42 : 30;
  function spazio(quanto) {
    if (y - quanto < MARGINE + altoPiede) nuovaPagina();
  }

  nuovaPagina();

  for (const reparto of reparti) {
    spazio(30 + ALTEZZA_RIGA);
    const t = repartoTradotto(reparto.nome);
    pagina.drawRectangle({ x: MARGINE, y: y - 20, width: destraPagina - MARGINE, height: 22, color: colore(NAVY) });
    // UNA LINGUA SI SCRIVE SOLO SE DICE QUALCOSA DI DIVERSO, come per i
    // nomi dei prodotti: un reparto che non è nel dizionario resta in
    // italiano (meglio di un buco), ma scritto TRE VOLTE DI FILA non è
    // «resta in italiano», è una riga ripetuta.
    const latino = t.en && t.en !== t.it ? `${t.it}  ·  ${t.en}` : t.it;
    pagina.drawText(soloWinAnsi(latino), { x: MARGINE + 8, y: y - 13, size: 9.5, font: grassetto, color: rgb(1, 1, 1) });
    // il nome cinese del reparto dopo quelli latini, sulla stessa banda
    if (cinese && t.zh && t.zh !== t.it) {
      const largo = grassetto.widthOfTextAtSize(soloWinAnsi(latino), 9.5);
      scriviCinese(`  ·  ${t.zh}`, MARGINE + 8 + largo, y - 13, 9.5, [1, 1, 1]);
    }
    // il conteggio nelle tre lingue e col singolare giusto: era
    // `${n} products`, cioè l'unica etichetta inglese di un foglio
    // trilingue, e su una banda da un prodotto solo diceva «1 products»
    const conta = conteggioReparto(reparto.righe.length);
    const largoConta = cinese ? cinese.widthOfTextAtSize(`  ·  ${conta.zh}`, 8) : 0;
    scriviDestra(conta.latino, destraPagina - 8 - largoConta, y - 13, normale, 8, [1, 1, 1]);
    if (cinese) scriviCinese(`  ·  ${conta.zh}`, destraPagina - 8 - largoConta, y - 13, 8, [1, 1, 1]);
    y -= 30;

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
            y: y - ALTEZZA_RIGA + 14 + (LATO_FOTO - h) / 2,
            width: w, height: h,
          });
        } catch { /* una foto che pdf-lib rifiuta lascia il posto vuoto */ }
      }

      // IL NOME DEL PRODOTTO NON SI TRADUCE DA SOLO, e oggi non lo
      // traduce nessuno: in anagrafica c'è un nome solo. Tradurne
      // centonovantasei su un foglio che va a un fornitore vorrebbe dire
      // scrivere al posto di chi vende — e metà di quei nomi sono marchi
      // («Arizona», «Gold Master 1RL») che non si traducono affatto.
      //
      // `nome_en` e `nome_zh` sono il POSTO in cui quelle traduzioni
      // compariranno il giorno che esisteranno: oggi non arrivano, e
      // allora si stampa il nome italiano, che è il nome del prodotto.
      // È voluto che siano queste quattro righe e non una colonna vuota
      // in `prodotti_shop`: una colonna che sembra viva e non lo è è
      // peggio di una che manca.
      let yTesto = y - 22;
      pagina.drawText(accorcia(p.nome, normale, 10, larghezzaNome), { x: xNome, y: yTesto, size: 10, font: normale, color: colore(NAVY) });
      // SOLO SE E' DIVERSO. Ventinove prodotti su centonovantasei si
      // chiamano uguale in tutte e tre le lingue — i nomi dei colori
      // («Arizona», «Nairobi»), che un fornitore cerca esattamente
      // cosi' — e stamparli tre volte di fila non e' un listino
      // trilingue, e' una riga ripetuta.
      if (p.nome_en && p.nome_en !== p.nome) {
        yTesto -= 11;
        pagina.drawText(accorcia(p.nome_en, normale, 8.5, larghezzaNome), { x: xNome, y: yTesto, size: 8.5, font: normale, color: colore(GRIGIO) });
      }
      if (p.nome_zh && p.nome_zh !== p.nome && cinese) {
        yTesto -= 11;
        scriviCinese(p.nome_zh, xNome, yTesto, 9, GRIGIO);
      }
      if (p.tipo === "bundle") {
        yTesto -= 10;
        pagina.drawText(soloWinAnsi(PAROLE.kit.en), { x: xNome, y: yTesto, size: 7.5, font: normale, color: colore(GRIGIO) });
      }
      // LA SPEDIZIONE TOLTA NON SI SCRIVE SUL FOGLIO. 02/12/2026, il
      // titolare guardando il listino generato: «questa frase non ci
      // deve essere». C'era — «senza spedizione / shipping excluded
      // (-30%)» in rosso sotto il nome — con la ragione che un prezzo
      // più basso degli altri senza una parola accanto si legge come un
      // prezzo diverso. Vale il contrario, ed è una decisione sua: quel
      // 30% è un conto NOSTRO, e scriverlo su un foglio che va al
      // fornitore gli racconta come ci formiamo il prezzo. La spunta
      // resta, il prezzo scende, e la riga non lo annuncia più. In
      // pagina il prezzo pieno barrato accanto a quello nuovo resta:
      // lì serve a chi preme la spunta, e non lo legge nessun altro.

      const inEuro = prezzoDaStampare(p, opzioniPrezzo);
      const yPrezzo = y - 22;
      // LA STIMA DELLA RIGA: pezzi all'anno e quanto costano ai prezzi
      // DI QUESTO FOGLIO (con la spedizione tolta, dove c'è). Un
      // trattino e mai uno zero dove non c'è da cosa stimare.
      if (conStima) {
        const v = stime.get(p.id);
        if (v) {
          // SOLO I PEZZI. Sotto il numero ci avevo messo anche quanto
          // costano in un anno: non era stato chiesto, e il titolare
          // l'ha fatto togliere il 03/12/2026. Questa colonna dice
          // quanto se ne consuma, e basta — il prezzo sta nelle colonne
          // accanto, e moltiplicare per conto nostro è un numero in più
          // che nessuno ha chiesto di leggere.
          scriviDestra(`${v.pezzi}`, destraStima, yPrezzo, grassetto, 10, NAVY);
        } else {
          scriviDestra("—", destraStima, yPrezzo, normale, 10, GRIGIO);
        }
      }
      colonne.forEach((col, i) => {
        const v = col.codice === "EUR" ? inEuro : importo(inEuro, col);
        scriviDestra(scriviImporto(v, col.codice), col.destra, yPrezzo, i === 0 ? grassetto : normale, i === 0 ? 11 : 9.5, i === 0 ? NAVY : GRIGIO);
      });

      y -= ALTEZZA_RIGA;
    }
    y -= 6;
  }

  // IL PIEDE, su ogni pagina: chi siamo, che è un documento interno (in
  // tre lingue, perché il foglio va a un fornitore che l'italiano non lo
  // legge) e il cambio con la SUA DATA — un prezzo convertito con un
  // cambio di tre mesi fa è un prezzo sbagliato, e l'unica difesa è
  // scrivere di quando è.
  const data = new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
  const rigaSocieta = righeSocieta.length ? righeSocieta.join("  ·  ") : "Elitederma";
  // IL CAMBIO SI SCRIVE CON QUATTRO DECIMALI, come lo pubblica la BCE:
  // 7,23 al posto di 7,2306 su duecento prodotti si vede nel totale. E
  // porta sempre LA SUA DATA e da dove viene — un prezzo convertito con
  // un cambio di tre mesi fa e' un prezzo sbagliato, e l'unica difesa e'
  // dire di quando e'.
  const rigaCambio = colonne.length > 1
    ? `1 EUR = ${colonne.filter((col) => col.codice !== "EUR").map((col) => `${scriviCambio(col.cambio)} ${col.codice}`).join("  ·  ")}`
      + (c.data
        ? `  — ${c.fonte === FONTE_BCE ? "BCE / ECB" : `${PAROLE.cambio.it} / ${PAROLE.cambio.en}`} ${c.data}`
        : "")
    : "";
  pdf.getPages().forEach((pg, i) => {
    const su = conStima ? 12 : 0;
    pg.drawLine({ start: { x: MARGINE, y: 42 + su }, end: { x: destraPagina, y: 42 + su }, thickness: 0.6, color: colore(BORDO) });
    pg.drawText(soloWinAnsi(rigaSocieta), { x: MARGINE, y: 32 + su, size: 7, font: normale, color: colore(GRIGIO) });
    pg.drawText(soloWinAnsi(`${PAROLE.interno.it} / ${PAROLE.interno.en} · ${data}`), {
      x: MARGINE, y: 23 + su, size: 7, font: grassetto, color: colore(ROSSO),
    });
    if (cinese) {
      try {
        pg.drawText(PAROLE.interno.zh, { x: MARGINE, y: 13 + su, size: 7.5, font: cinese, color: colore(ROSSO) });
      } catch { /* niente: il resto del piede c'è */ }
    }
    // DI CHI SONO QUEI NUMERI, su ogni pagina. 03/12/2026, parole del
    // titolare: «scrivi che sono numeri personali, non la previsione
    // delle vendite». Senza, una colonna di quantità accanto a dei
    // prezzi, su un foglio che legge il fornitore, si capisce come
    // quanto pensiamo di VENDERGLI — che è un'altra cosa, e lo
    // impegnerebbe a tenere della merce per noi.
    if (conStima) {
      const nota = soloWinAnsi(`${PAROLE.stimaNota.it} / ${PAROLE.stimaNota.en}`);
      let dn = 6;
      while (dn > 4 && normale.widthOfTextAtSize(nota, dn) > destraPagina - MARGINE) dn -= 0.1;
      pg.drawText(nota, { x: MARGINE, y: 5, size: dn, font: normale, color: colore(GRIGIO) });
      if (cinese) {
        try {
          const zh = PAROLE.stimaNota.zh;
          let dz = 6;
          while (dz > 4 && cinese.widthOfTextAtSize(zh, dz) > destraPagina - MARGINE) dz -= 0.1;
          pg.drawText(zh, { x: destraPagina - cinese.widthOfTextAtSize(zh, dz), y: 13, size: dz, font: cinese, color: colore(GRIGIO) });
        } catch { /* la nota latina c'è */ }
      }
    }
    if (rigaCambio) {
      pg.drawText(soloWinAnsi(rigaCambio), {
        x: destraPagina - normale.widthOfTextAtSize(soloWinAnsi(rigaCambio), 7) , y: 32 + su, size: 7, font: normale, color: colore(GRIGIO),
      });
    }
    const n = `${i + 1} / ${pdf.getPageCount()}`;
    pg.drawText(n, { x: destraPagina - grassetto.widthOfTextAtSize(n, 8), y: 23 + su, size: 8, font: grassetto, color: colore(NAVY) });
  });

  return {
    bytes: await pdf.save(),
    prodotti: quanti,
    pagine: pdf.getPageCount(),
    reparti: reparti.length,
    totale: totaleACosto(dentro, opzioniPrezzo),
    monete: colonne.map((col) => col.codice),
    // se il cinese è uscito davvero: la pagina lo dice invece di far
    // credere che il foglio sia in tre lingue
    cinese: !!cinese,
    // e QUALI caratteri quel font non sa disegnare: `cinese: true` con
    // dei buchi dentro le parole è il modo in cui questo foglio mente
    // con sicurezza. `fontDellaLinguaSbagliata` vuol dire che il buco è
    // nella cornice, cioè che il font è di un'altra lingua.
    conStima,
    cineseMancanti: mancanti,
    fontDellaLinguaSbagliata,
    fuori: (righe || []).length - quanti,
  };
}

export { repartoDi };
export { scaricaPdf } from "../file/pdf.js";
