// L'ALLEGATO DI UNA FATTURA RICEVUTA SI CHIEDE FRESCO, SEMPRE (31/12/2026).
//
// Il titolare, dalla scheda di una fattura ricevuta: «quando qui apro
// l'allegato di Fatture in Cloud mi da' errore». Quello che si apriva:
//
//   <Error><Code>ExpiredToken</Code>
//   <Message>The provided token has expired.</Message></Error>
//
// NON ERA UN CASO, E NON POTEVA RIUSCIRE. La scheda apriva
// `payload_raw.attachment_url`, cioe' l'indirizzo com'era il giorno del
// sync — e quegli indirizzi sono link FIRMATI di Amazon che scadono.
// Misurato sull'archivio il 31/12/2026, prima di toccare niente:
//
//   | fatture ricevute in archivio          | 856          |
//   | con un `attachment_url` nel payload   | 856          |
//   | firmati Amazon con `X-Amz-Expires`    | 856          |
//   | e quel valore e' sempre               | 86400 (24 h) |
//
// Ventiquattro ore dal sync: su una fattura sincronizzata ieri il tasto
// era gia' morto, e il sync piu' recente era del 29/12. Quindi quel tasto
// **non poteva riuscire su nessuna delle 856**, se non nel giorno stesso
// in cui quella fattura era arrivata.
//
// E ANCHE FRESCO, QUELL'INDIRIZZO NON E' LA FATTURA. Sempre misurato:
// tutti e 856 gli allegati sono **XML** (la FatturaPA dello SdI) e
// **nessuno** ha un'anteprima (`attachment_preview_url`: 0 su 856). Un XML
// aperto nel browser e' l'albero grezzo — «Sembra che il file XML
// specificato non abbia un foglio di stile associato», che e' la seconda
// cosa che si leggeva in quella scheda. Quindi la correzione non era
// «prendi l'indirizzo fresco»: era mostrare la fattura, resa leggibile.
//
// ED ERA LA STESSA COSA SCRITTA TRE VOLTE. «Vedi documento originale»
// esisteva gia' in due punti (la finestra che associa un documento a una
// spesa, e «Nuova spesa» quando si importa da Fatture in Cloud) e tutti e
// due facevano la cosa giusta: chiedere l'allegato fresco alla edge
// function e, se e' XML, renderlo leggibile. La terza copia — la scheda
// della fattura — faceva un'altra cosa, ed e' quella che si e' rotta.
// Adesso il gesto e' uno solo e sta qui: e' la famiglia di difetti che
// questo progetto paga da mesi, «il difetto sta nel collegamento».
import { supabase } from "../supabase.js";
import { dettaglioErroreFunzione, testoLeggibile } from "../errore-funzione.js";

/**
 * LA FINESTRA SI APRE DENTRO IL GESTO, VUOTA, e si riempie dopo.
 *
 * Aperta al ritorno dell'attesa, su iPhone la mangia il blocco dei popup:
 * e' la lezione dei documenti evento del 22/10/2026, ripagata l'1/12 su
 * «Apri copia firmata». Qui l'attesa c'e' per forza — si chiede l'allegato
 * a Fatture in Cloud — quindi la finestra va aperta prima, e non dopo.
 *
 * Senza `noopener`, apposta: serve il riferimento per scriverci dentro. La
 * pagina che ci finisce e' la nostra (HTML costruito qui, con l'escaping
 * fatto da `renderaFatturaElettronicaHtml`); per un allegato che invece
 * sta su Fatture in Cloud il legame si taglia prima di navigare.
 */
export function apriFinestraDocumento(win = typeof window === "undefined" ? null : window) {
  if (!win?.open) return null;
  const finestra = win.open("", "_blank");
  if (!finestra) return null;
  // Una scheda bianca per qualche secondo si legge come un guasto: si
  // scrive cosa sta succedendo mentre l'allegato arriva.
  try {
    finestra.document.write(
      '<!doctype html><meta charset="utf-8"><title>Apro la fattura…</title>'
      + '<body style="font-family:Arial,sans-serif;background:#F7F5EF;color:#8B8FA3;'
      + 'display:flex;align-items:center;justify-content:center;height:90vh;margin:0">'
      + "<div>Chiedo la fattura a Fatture in Cloud…</div></body>"
    );
  } catch { /* una finestra che non si lascia scrivere si riempie comunque dopo */ }
  return finestra;
}

/** Il documento, dentro la finestra gia' aperta. */
export function mostraDocumentoNellaFinestra(finestra, { tipo, html, url }) {
  if (!finestra) return false;
  if (tipo === "xml" && html) {
    finestra.document.open();
    finestra.document.write(html);
    finestra.document.close();
    return true;
  }
  if (tipo === "url" && url) {
    // Qui si va su Fatture in Cloud: il legame con la pagina che ha
    // aperto la finestra si taglia, o quella pagina potrebbe toccare il
    // gestionale (lo stesso motivo per cui altrove si scrive `noopener`).
    try { finestra.opener = null; } catch { /* alcuni browser non lo lasciano fare */ }
    finestra.location.replace(url);
    return true;
  }
  return false;
}

/** Quello che si legge in una finestra che non ha potuto mostrare niente. */
export function scriviErroreNellaFinestra(finestra, messaggio) {
  if (!finestra) return;
  try {
    const esc = String(messaggio || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    finestra.document.open();
    finestra.document.write(
      '<!doctype html><meta charset="utf-8"><title>Non sono riuscito ad aprire la fattura</title>'
      + '<body style="font-family:Arial,sans-serif;background:#F7F5EF;color:#0E1B33;padding:40px 24px;margin:0">'
      + '<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E8E3D6;'
      + 'border-radius:14px;padding:26px 28px;line-height:1.5">'
      + "<h1 style=\"font-size:18px;margin:0 0 10px\">Non sono riuscito ad aprire la fattura</h1>"
      + `<div style="font-size:14px;color:#8B8FA3">${esc}</div></div></body>`
    );
    finestra.document.close();
  } catch { /* se non si lascia scrivere, il messaggio lo dice la pagina che l'ha aperta */ }
}

/**
 * IL GESTO INTERO, IN UN POSTO SOLO: apre la finestra, chiede l'allegato
 * fresco a `fic-documento-allegato`, e mostra la fattura.
 *
 * `xmlGiaLetto` e' per la scheda della fattura ricevuta, che l'XML lo ha
 * gia' in mano: lo scarica all'apertura per leggerne l'IBAN (vedi
 * `iban-fattura.js`). Riusarlo vuol dire che il tasto apre **subito**,
 * senza un secondo giro a Fatture in Cloud per lo stesso file.
 *
 * Torna `{ ok, errore }`: chi chiama decide se dirlo anche nella sua
 * pagina. Non lancia mai — un tasto che esplode non dice niente a nessuno.
 */
export async function apriDocumentoOriginaleFic(ficId, opzioni = {}) {
  const {
    xmlGiaLetto = null,
    renderHtml,
    invoke = (nome, corpo) => supabase.functions.invoke(nome, corpo),
    finestra = apriFinestraDocumento(),
  } = opzioni;

  if (!ficId) {
    const errore = "questo documento non ha un collegamento a Fatture in Cloud";
    scriviErroreNellaFinestra(finestra, errore);
    return { ok: false, errore };
  }

  // L'XML gia' in mano si mostra senza chiedere niente a nessuno.
  if (xmlGiaLetto && renderHtml) {
    const mostrato = mostraDocumentoNellaFinestra(finestra, { tipo: "xml", html: renderHtml(xmlGiaLetto) });
    if (mostrato) return { ok: true, errore: "" };
  }

  let data = null;
  let error = null;
  try {
    ({ data, error } = await invoke("fic-documento-allegato", { body: { ficId } }));
  } catch (e) {
    error = e;
  }

  if (error || data?.errore) {
    // Il motivo vero sta nel corpo della risposta, non in `error.message`
    // (la lezione dell'8/11/2026): senza questo si legge sempre «Edge
    // Function returned a non-2xx status code», che non dice niente.
    // `testoLeggibile`: quando il servizio esterno e' giu' risponde con la
    // sua pagina di cortesia, e quel corpo arriva fin qui dentro il motivo
    // (31/12/2026, Fatture in Cloud sospeso fino alle 13.00 dell'1/1).
    const errore = testoLeggibile(data?.errore) || (await dettaglioErroreFunzione(error)).testo;
    scriviErroreNellaFinestra(finestra, errore);
    return { ok: false, errore };
  }

  const html = data?.tipo === "xml" && renderHtml ? renderHtml(data.xml) : null;
  if (mostraDocumentoNellaFinestra(finestra, { tipo: data?.tipo, html, url: data?.url })) {
    return { ok: true, errore: "" };
  }

  const errore = finestra
    ? "Fatture in Cloud non ha mandato nessun allegato per questo documento"
    : "il browser ha bloccato la finestra: permetti le finestre di questo sito e riprova";
  scriviErroreNellaFinestra(finestra, errore);
  return { ok: false, errore };
}
