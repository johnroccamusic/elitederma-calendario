// IL MOTIVO DI UN ERRORE DI EDGE FUNCTION, DETTO PER DAVVERO.
//
// `supabase.functions.invoke`, davanti a una risposta che non e' 2xx,
// torna `{ data: null, error }` con `error.message` = «Edge Function
// returned a non-2xx status code». Il motivo vero — quello che la
// funzione ha scritto in `{ ok: false, errore: "..." }` — sta nel corpo
// della risposta, che e' appeso a `error.context`, e `data` e' nullo:
// quindi un `data?.errore || error?.message` mostra sempre la frase
// inutile e non dice niente a chi sta davanti.
//
// E' costato una diagnosi l'8/11/2026: l'assistente rispondeva «non-2xx»
// e il motivo (il modello che aveva rifiutato, col suo codice) era
// scritto nel corpo e buttato via dal pannello. Un errore che non dice
// perche' manda a cercare il guasto nel posto sbagliato.
//
// Sta qui, fuori da App.jsx, perche' la usano sia il monolite sia i
// moduli (l'assistente, Chiedi ai dati, Regolamenti): due copie
// vorrebbero dire due messaggi diversi per la stessa risposta.
const NON_PUBBLICATA = "NOT_FOUND";

// LA RICHIESTA CHE NON PARTE AFFATTO, e perche' va detta a parte
// (01/12/2026). `invoke`, quando il `fetch` non riceve NESSUNA risposta,
// torna un errore senza `context`: niente stato, niente corpo, e
// `error.message` dice «Failed to send a request to the Edge Function».
//
// E UNA FUNZIONE NON PUBBLICATA, DAL BROWSER, FINISCE PROPRIO QUI —
// misurato sul progetto vero l'1/12/2026, ed e' il difetto del rimedio
// scritto il 27/11:
//
//   OPTIONS /functions/v1/contratto-master-firmato  ->  404
//   OPTIONS /functions/v1/cerca-indirizzo           ->  204
//
// Il controllo preliminare del browser (il «preflight» CORS) davanti a
// una funzione che non c'e' riceve un 404 — e un preflight deve
// rispondere 2xx — quindi il browser BLOCCA la chiamata prima di
// spedirla. Il 404 con `{"code":"NOT_FOUND"}` c'e', ma lo vede solo una
// `curl`: a JavaScript non arriva nessuna risposta, e il
// riconoscimento scritto il 27/11 (che legge quel corpo) dal browser
// non puo' scattare mai. Si vedeva solo premendo il tasto per davvero,
// ed e' quello che e' successo.
//
// Quindi questo caso nomina TUTTE E DUE le cose che possono averlo
// prodotto, senza spacciarne una per certa: la connessione caduta e la
// funzione che non c'e'. Dire solo «controlla la rete» manderebbe a
// cercare un guasto che non esiste.
const SENZA_RISPOSTA = "la richiesta non è nemmeno partita: o la connessione è caduta, "
  + "oppure questa funzione non è pubblicata sul server — davanti a una funzione che non c'è "
  + "il controllo preliminare del browser risponde 404 e blocca la chiamata. "
  + "Ricarica la pagina e riprova: se succede ancora, la funzione va pubblicata";

/**
 * IL CORPO SI LEGGE UNA VOLTA SOLA, e questo e' il punto da non
 * sbagliare: `Response.json()` consuma il flusso, quindi una seconda
 * lettura dello stesso errore torna vuota. Si legge sempre da una COPIA
 * (`clone()`), cosi' chiamare due volte queste funzioni sullo stesso
 * errore non fa sparire il motivo. Dove `clone` non c'e' (le finte del
 * banco di prova, e i vecchi ambienti) si legge l'originale.
 */
async function corpoDi(error) {
  const ctx = error?.context;
  if (!ctx) return null;
  try {
    const fonte = typeof ctx.clone === "function" ? ctx.clone() : ctx;
    return await fonte.json?.();
  } catch { return null; }
}

/**
 * TUTTO QUELLO CHE SI SA DI UN ERRORE, letto in un colpo: il motivo da
 * mostrare, se la funzione non esiste sul server, e il codice di stato.
 *
 * Una funzione sola perche' il corpo si legge una volta: due funzioni
 * che lo leggono a turno funzionano o no secondo l'ordine in cui le si
 * chiama, e un errore che dipende dall'ordine e' un errore che un giorno
 * tace.
 */
export async function dettaglioErroreFunzione(error) {
  const stato = statoErroreFunzione(error);
  const corpo = await corpoDi(error);
  // NESSUNA RISPOSTA DA LEGGERE. `context` c'e' anche qui, e non e' una
  // risposta: `FunctionsFetchError` ci mette dentro l'errore che il
  // `fetch` ha lanciato (letto in @supabase/functions-js: `.catch(
  // (fetchError) => { throw new FunctionsFetchError(fetchError) })`).
  // Quindi non si guarda se `context` esiste — si guarda se da quel
  // `context` si puo' leggere un corpo. Senza questa accortezza il
  // riconoscimento non sarebbe scattato mai, cioe' avrei rifatto lo
  // stesso difetto del 27/11 un'altra volta.
  const senzaRisposta = error?.name === "FunctionsFetchError"
    || (stato === null && typeof error?.context?.json !== "function"
        && /failed to send a request/i.test(String(error?.message || "")));
  // UNA FUNZIONE NON PUBBLICATA RISPONDE 404 CON `message`, NON CON
  // `errore` (27/11/2026). Provato sul progetto vero:
  // `{"code":"NOT_FOUND","message":"Requested function was not found"}`.
  // Senza questo si tornava alla frase inutile proprio nel caso in cui
  // il tasto non poteva riuscire per niente — ed e' quello che il
  // titolare ha letto premendo «Fai la copia» su un contratto firmato.
  const nonPubblicata = stato === 404 && corpo?.code === NON_PUBBLICATA;
  let testo;
  if (corpo?.errore) testo = String(corpo.errore);
  else if (nonPubblicata) testo = "questa funzione non è pubblicata sul server, quindi il tasto non può riuscire: non dipende da chi lo preme";
  else if (senzaRisposta) testo = SENZA_RISPOSTA;
  else if (corpo?.message) testo = String(corpo.message);
  else testo = error?.message || "Non riuscito.";
  // Un motivo che riporta la risposta di un servizio esterno puo' essere
  // una pagina HTML intera: si legge il testo, non i tag (vedi
  // `testoLeggibile`). Un messaggio normale non cambia di una virgola.
  return { testo: testoLeggibile(testo), nonPubblicata, senzaRisposta, stato };
}

/** Il solo motivo, per i punti che non hanno bisogno del resto. */
export async function testoErroreFunzione(error) {
  const { testo } = await dettaglioErroreFunzione(error);
  return testo;
}

/**
 * SE LA FUNZIONE NON ESISTE SUL SERVER, e non e' un dettaglio tecnico:
 * vuol dire che quel tasto non puo' riuscire, e chi lo preme crede di
 * aver sbagliato lui (la lezione del 25/11/2026, «un tasto che non puo'
 * riuscire e' peggio di un tasto che manca»).
 */
export async function funzioneNonPubblicata(error) {
  const { nonPubblicata } = await dettaglioErroreFunzione(error);
  return nonPubblicata;
}

/**
 * IL TASTO POTREBBE NON POTER RIUSCIRE, e chi lo preme deve saperlo:
 * vale sia quando il server ha detto che la funzione non c'e' (404
 * `NOT_FOUND`, che si legge da una `curl`) sia quando la richiesta non
 * e' partita affatto — che dal browser e' la forma in cui lo stesso
 * guasto si presenta. Le due restano distinte nel dettaglio, perche'
 * una e' un fatto e l'altra sono due ipotesi.
 */
export async function forseNonPubblicata(error) {
  const { nonPubblicata, senzaRisposta } = await dettaglioErroreFunzione(error);
  return nonPubblicata || senzaRisposta;
}

// Il codice di stato della risposta, quando c'e'. Serve a distinguere
// «non ha risposto nessuno» da «ha risposto di no».
export function statoErroreFunzione(error) {
  const s = error?.context?.status;
  return typeof s === "number" ? s : null;
}

// UN MESSAGGIO CHE E' UNA PAGINA HTML NON SI LEGGE (31/12/2026).
//
// Il titolare, premendo «Vedi documento originale» la sera del 31/12:
// nel riquadro dell'errore gli e' comparso un muro di HTML grezzo —
// `<!DOCTYPE html>…<title>Servizio temporaneamente non disponibile</title>…`.
// Il motivo era vero e importante (Fatture in Cloud sospeso fino alle
// 13.00 dell'1/1/2027 per interventi di sicurezza) ed era illeggibile.
//
// Succede perche' una edge function che parla con un servizio esterno
// riporta il corpo della risposta cosi' com'e' — «Fatture in Cloud ha
// risposto 503: <corpo>» — e quel corpo, quando il servizio e' giu', e'
// la sua pagina di cortesia. Vale per qualunque fornitore (Woo, Stripe,
// Resend): per questo la pulizia sta qui e non in un punto solo.
//
// Si toglie il contorno e si tiene quello che una persona leggerebbe:
// il testo del `<body>` se c'e' (cosi' il titolo non si ripete due
// volte), altrimenti tutto il resto senza tag. Quello che viene PRIMA
// dell'HTML — la frase della nostra funzione, che dice chi ha risposto
// e con quale codice — resta intatta: e' la parte che dice dove
// guardare.
const LIMITE_TESTO = 400;
const ENTITA = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'" };

/**
 * Il testo leggibile di un messaggio che potrebbe essere una pagina.
 * Un messaggio normale torna identico: la pulizia scatta solo davanti a
 * qualcosa che ha la forma di HTML, o un errore che nomina un `<` lo
 * perderebbe.
 */
export function testoLeggibile(grezzo) {
  const s = String(grezzo ?? "");
  const taglio = s.search(/<\s*(?:!doctype|html|head|body|title|div|p|br|span|h[1-6]|script|style)\b/i);
  if (taglio < 0) return s;
  const prefisso = s.slice(0, taglio).trim();
  const resto = s.slice(taglio);
  // Il `<body>` se c'e': il titolo della pagina ripete quasi sempre la
  // prima riga, e letta due volte sembra un difetto.
  const corpo = resto.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? resto;
  const senzaTag = corpo
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  const testo = senzaTag
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tutto, nome) => {
      const k = String(nome).toLowerCase();
      if (ENTITA[k] !== undefined) return ENTITA[k];
      const num = /^#x/.test(k) ? parseInt(k.slice(2), 16) : /^#/.test(k) ? parseInt(k.slice(1), 10) : NaN;
      return Number.isFinite(num) ? String.fromCodePoint(num) : tutto;
    })
    .replace(/\s+/g, " ")
    .trim();
  // Una pagina senza nessun testo (solo script, o una grafica) non si
  // riduce al nulla: meglio il grezzo accorciato che un errore muto.
  const utile = testo || resto.replace(/\s+/g, " ").trim();
  const corto = utile.length > LIMITE_TESTO ? utile.slice(0, LIMITE_TESTO - 1).trimEnd() + "…" : utile;
  return prefisso ? `${prefisso} ${corto}`.trim() : corto;
}
