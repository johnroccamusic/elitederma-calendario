// LE IMMAGINI DENTRO IL TESTO DI UNA CAMPAGNA (01/12/2026).
//
// Il titolare: «nell'editor della mailing list che abbiamo costruito puoi
// fare in modo che io possa inserire immagini nel testo?».
//
// Il tasto «Immagine» c'era dal 30/10 e chiedeva un INDIRIZZO: cioe'
// pretendeva che l'immagine fosse gia' online da qualche parte, che e'
// il lavoro che mancava. Qui si sceglie un file e il file diventa un
// indirizzo.
//
// QUATTRO REGOLE, E OGNUNA E' UN MODO IN CUI UNA MAIL ARRIVA ROTTA.
//
// 1. UN'IMMAGINE IN UNA MAIL E' UN LINK, non un allegato. Deve stare su
//    internet, pubblica e per sempre: il programma di posta la scarica
//    quando il messaggio si apre — stasera, o fra sei mesi. Per questo
//    il secchio `campagne-immagini` e' pubblico in lettura (migrazione
//    20261201120000) e le immagini non si cancellano con la campagna.
//
// 2. `data:` E `blob:` NON ARRIVANO. Incollando uno screenshot in un
//    riquadro `contentEditable` il browser mette da se' un `<img>` con
//    dentro l'immagine (`data:`) o un riferimento alla scheda aperta
//    (`blob:`): nell'anteprima si vede benissimo — e' la stessa scheda —
//    e nella casella di ventiquattromila persone non si vede niente.
//    Gmail, Outlook e Mail buttano via le `data:` nelle immagini. E'
//    il guasto peggiore di tutta questa storia, perche' chi scrive non
//    ha modo di accorgersene: per questo incollare e trascinare NON si
//    lasciano fare al browser, si caricano come un file scelto a mano.
//
// 3. SI RIMPICCIOLISCE PRIMA DI CARICARE. Una foto da telefono sono
//    quattro o cinque mega, e la cornice della mail e' larga 560 pixel
//    (`APRE_HTML`): a 1120 — il doppio, per gli schermi fitti — si vede
//    nitida e pesa duecento chili invece di cinquemila. Non e' una
//    pignoleria: quella foto la scaricheranno in ventiquattromila, molti
//    col telefono in giro.
//
// 4. QUELLO CHE NON SI PUO' CONVERTIRE SI RIFIUTA, invece di partire.
//    Una foto HEIC presa da un iPhone e caricata dal Mac: Safari la sa
//    decodificare, Chrome no, e nessun programma di posta la mostra. Se
//    la conversione non riesce e il file non e' un'immagine che il web
//    conosce, il tasto dice di no e dice perche' — meglio un rifiuto
//    letto da una persona che un riquadro vuoto letto da tutti.

/** la cornice della mail: `APRE_HTML` in _shared/email.js dice 560 */
export const LARGHEZZA_MAIL = 560;
/** si carica al doppio della cornice, per gli schermi fitti */
export const LATO_MAX = LARGHEZZA_MAIL * 2;
/** oltre questo peso non si carica: e' una mail, non un archivio */
export const PESO_MAX = 2 * 1024 * 1024;

/** i formati che un programma di posta sa disegnare */
export const TIPI_BUONI = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const ESTENSIONI = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/** quanti chili, detti come li direbbe una persona */
export function peso(byte) {
  const n = Number(byte || 0);
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/**
 * Il nome con cui il file va in archivio: senza accenti, senza spazi,
 * senza la cartella da cui arriva — e con un istante davanti, perche'
 * due locandine chiamate «locandina.jpg» non si devono sovrascrivere a
 * vicenda. L'estensione la decide il tipo VERO del file che parte, non
 * quello che c'era scritto nel nome: un HEIC convertito in JPEG e
 * chiamato `.heic` e' il guasto dei documenti d'identita' del 25/10.
 */
export function nomeArchivio(nomeFile, tipo, adesso = Date.now()) {
  const senzaEstensione = String(nomeFile || "immagine").replace(/\.[^.]+$/, "");
  const pulito = senzaEstensione
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .toLowerCase() || "immagine";
  return `${adesso}-${pulito}.${ESTENSIONI[tipo] || "jpg"}`;
}

/**
 * Il testo alternativo: il nome del file, ripulito. Non e' una
 * descrizione vera — quella la sa solo chi scrive — ma e' quello che
 * legge chi ha le immagini spente, e «image001» dice piu' di niente.
 */
export function altDaNome(nomeFile) {
  const senza = String(nomeFile || "").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  return senza && !/^(image|img|screenshot|schermata|photo|foto)[\s\d]*$/i.test(senza) ? senza : "immagine";
}

/**
 * Il tag che finisce nella mail, e ogni pezzo c'e' per un programma di
 * posta diverso:
 * - `width` come ATTRIBUTO, perche' Outlook sul CSS delle immagini fa
 *   quello che vuole ma l'attributo lo rispetta sempre;
 * - `max-width:100%` perche' su un telefono da 360 punti un'immagine
 *   larga 560 sfonderebbe la colonna e si leggerebbe mezza mail;
 * - `height:auto` o la proporzione si perde appena la larghezza cede;
 * - `display:block` perche' da `inline` i client lasciano sotto una
 *   striscia bianca di tre pixel che sembra un errore di impaginazione;
 * - `border:0` per i client (Outlook) che bordano le immagini dentro un
 *   link.
 */
export function tagImmagine({ url, alt = "immagine", larghezza = LARGHEZZA_MAIL }) {
  const l = Math.max(1, Math.min(LARGHEZZA_MAIL, Math.round(Number(larghezza) || LARGHEZZA_MAIL)));
  const protetto = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<img src="${protetto(url)}" alt="${protetto(alt)}" width="${l}" style="max-width:100%;height:auto;display:block;border:0;margin:12px 0" />`;
}

/** un indirizzo che un programma di posta sa aprire: solo http(s) */
export function indirizzoBuono(url) {
  const t = String(url || "").trim();
  if (/^https?:\/\/[^\s"<>]+$/i.test(t)) return t;
  return "";
}

/**
 * La foto, pronta da caricare.
 *
 * Torna `{ blob, tipo, larghezza, altezza }` oppure `{ errore }` con la
 * frase da leggere. Il PNG resta PNG: convertito in JPEG, un logo con
 * il fondo trasparente si ritrova il fondo NERO dentro la mail — e i
 * loghi sono la cosa che si carichera' piu' spesso. La GIF non si tocca
 * affatto: ridisegnarla su una tela terrebbe il primo fotogramma e
 * butterebbe l'animazione, cioe' il motivo per cui e' una GIF.
 */
export async function preparaImmagine(file, { latoMax = LATO_MAX, pesoMax = PESO_MAX, qualita = 0.82 } = {}) {
  if (!file) return { errore: "Nessun file." };
  const tipoOriginale = String(file.type || "").toLowerCase();

  if (tipoOriginale === "image/gif") {
    if (file.size > pesoMax) return { errore: `Questa GIF pesa ${peso(file.size)}: troppo per una mail. Il tetto è ${peso(pesoMax)}.` };
    return { blob: file, tipo: "image/gif", larghezza: LARGHEZZA_MAIL, altezza: 0, intatta: true };
  }

  const misurata = await ridisegna(file, { latoMax, qualita, tieniPng: tipoOriginale === "image/png" });
  if (misurata) {
    if (misurata.blob.size > pesoMax) return { errore: `Anche rimpicciolita questa immagine pesa ${peso(misurata.blob.size)}: troppo per una mail. Il tetto è ${peso(pesoMax)}.` };
    return misurata;
  }

  // la conversione non e' riuscita: si parte com'e' SOLO se il formato e'
  // uno che i programmi di posta disegnano. Un HEIC che qui non si e'
  // saputo convertire non lo vedrebbe nessuno.
  if (!TIPI_BUONI.includes(tipoOriginale)) {
    return {
      errore: "Questo formato non si vede nelle mail (le foto dell'iPhone in HEIC, per esempio) e da qui non sono riuscito a convertirlo: apri la foto, salvala in JPEG e ricaricala.",
    };
  }
  if (file.size > pesoMax) return { errore: `Questa immagine pesa ${peso(file.size)} e non sono riuscito a rimpicciolirla: salvala più leggera e ricaricala. Il tetto è ${peso(pesoMax)}.` };
  return { blob: file, tipo: tipoOriginale, larghezza: LARGHEZZA_MAIL, altezza: 0, intatta: true };
}

// Il ridisegno vero. Torna `null` appena qualcosa non c'e' o non
// risponde: chi chiama decide cosa farne, e la decisione non e' «parti
// comunque» (vedi sopra). `from-image` applica l'orientamento scritto
// negli EXIF: senza, le foto scattate in verticale arrivano coricate.
async function ridisegna(file, { latoMax, qualita, tieniPng }) {
  try {
    if (typeof document === "undefined" || typeof createImageBitmap !== "function") return null;
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (!bitmap?.width) return null;
    const scala = Math.min(1, latoMax / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scala));
    const h = Math.max(1, Math.round(bitmap.height * scala));
    const tela = document.createElement("canvas");
    tela.width = w; tela.height = h;
    const ctx = tela.getContext?.("2d");
    if (!ctx || typeof tela.toBlob !== "function") return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const tipo = tieniPng ? "image/png" : "image/jpeg";
    const blob = await new Promise((risolvi) => tela.toBlob(risolvi, tipo, qualita));
    if (!blob?.size) return null;
    // un'immagine gia' piccola e gia' compressa puo' uscire piu' pesante
    // di com'era entrata: in quel caso si tiene l'originale
    if (blob.size >= file.size && String(file.type || "").toLowerCase() === tipo) {
      return { blob: file, tipo, larghezza: w, altezza: h };
    }
    return { blob, tipo, larghezza: w, altezza: h };
  } catch {
    return null;
  }
}
