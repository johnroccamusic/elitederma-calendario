// IL TRACKING DELLE SPEDIZIONI DEI FORNITORI. 04/12/2026.
//
// Chiesto dal titolare: «nella sezione riordini aggiungi il tracking
// delle spedizioni dei fornitori». Di un ordine si sapeva solo QUANDO
// era stato fatto: dodici righe erano ferme su «ordinato», la piu'
// vecchia dal 9 ottobre, e per sapere dove fosse la merce bisognava
// chiamare il fornitore.
//
// Qui dentro non si disegna niente e non si scrive niente: ci stanno le
// regole, perche' le leggono l'elenco (per segnare in rosso e per
// filtrare) e il pannello che le salva, e due idee di «in ritardo»
// direbbero due numeri sulla stessa merce.

/** I quattro campi, come si chiamano nel database. */
export const CAMPI_TRACKING = ["corriere", "tracking_numero", "tracking_url", "arrivo_previsto"];

/**
 * In ritardo: ancora ORDINATO e con l'arrivo previsto gia' passato.
 *
 * Tutte e due le condizioni, e la prima non e' pleonastica: un ordine
 * ricevuto il 20 che era atteso il 15 e' arrivato tardi, ma non e' piu'
 * un problema — segnarlo in rosso vorrebbe dire un elenco che si riempie
 * di allarmi per cose gia' risolte, e allora non si guarda piu'.
 *
 * Senza `arrivo_previsto` non si sa: non e' in ritardo, e nemmeno in
 * orario. `null` e `false` qui vogliono dire la stessa cosa per chi
 * disegna — niente rosso — ma il conto dei ritardi non deve contarlo.
 */
export function inRitardo(riordino, oggi) {
  if (!riordino || riordino.stato !== "ordinato") return false;
  const atteso = String(riordino.arrivo_previsto || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(atteso)) return false;
  return atteso < String(oggi || "").slice(0, 10);
}

/** Da quanti giorni si aspetta oltre la data promessa. `null` se non si sa. */
export function giorniDiRitardo(riordino, oggi) {
  if (!inRitardo(riordino, oggi)) return null;
  const a = new Date(`${String(riordino.arrivo_previsto).slice(0, 10)}T00:00:00Z`);
  const b = new Date(`${String(oggi).slice(0, 10)}T00:00:00Z`);
  return Math.max(1, Math.round((b - a) / 86400000));
}

/**
 * L'indirizzo da aprire, o `null`.
 *
 * SI GUARDA CHE SIA UN INDIRIZZO WEB, e non e' pignoleria: quel campo lo
 * riempie una persona incollando quello che le ha mandato il fornitore,
 * e un `javascript:` finito li' dentro diventerebbe un tasto che esegue
 * del codice dentro il gestionale. Passano solo http e https; quello che
 * non si riconosce si mostra come testo, senza link.
 */
export function linkTracking(riordino) {
  const grezzo = String(riordino?.tracking_url || "").trim();
  if (!grezzo) return null;
  try {
    const u = new URL(grezzo);
    return (u.protocol === "http:" || u.protocol === "https:") ? u.href : null;
  } catch { return null; }
}

/** Che cosa scrivere in elenco accanto alla riga: «DHL · 1Z999…». */
export function etichettaSpedizione(riordino) {
  const pezzi = [String(riordino?.corriere || "").trim(), String(riordino?.tracking_numero || "").trim()];
  return pezzi.filter(Boolean).join(" · ");
}

/**
 * I quattro campi pronti da scrivere, con il vuoto che torna `null`.
 *
 * Una stringa vuota e `null` in archivio NON sono la stessa cosa:
 * `tracking_numero = ''` passerebbe ogni controllo di «c'e' qualcosa» e
 * mostrerebbe una pastiglia vuota accanto alla riga. E' la stessa
 * famiglia di `Number(null)` che fa zero (02/12/2026): il vuoto va
 * scritto come vuoto.
 */
export function campiDaSalvare(form) {
  const testo = (v) => {
    const t = String(v ?? "").trim();
    return t === "" ? null : t;
  };
  const data = String(form?.arrivo_previsto || "").slice(0, 10);
  return {
    corriere: testo(form?.corriere),
    tracking_numero: testo(form?.tracking_numero),
    tracking_url: testo(form?.tracking_url),
    arrivo_previsto: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null,
  };
}

/** Se quel riordino ha qualcosa da mostrare sulla spedizione. */
export function haTracking(riordino) {
  return !!(etichettaSpedizione(riordino) || riordino?.arrivo_previsto);
}
