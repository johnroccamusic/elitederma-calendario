// IL POS FISICO A UNA MASTER CHE STA IN UNA CLASSE A ROMA.
// 04/12/2026.
//
// Il titolare: «mi devi attivare la modalità di pagamento POS sulle
// master quando stanno in un corso a Roma. Nelle altre località glielo
// lasci disattivato, ma se la master apre il suo POS perché sta in una
// classe a Roma, devi attivare il pagamento anche con il POS fisico».
//
// La scelta fra «POS fisico» e «Stripe» è nata il 7/11/2026 per chi
// amministra — il terminale sta in amministrazione — e si è aperta a chi
// sta al banco di una fiera, perché lì il terminale lo si porta. Roma è
// il terzo caso: la sede è lì, quindi il terminale una master che tiene
// una classe a Roma ce l'ha sottomano.
//
// LE ALTRE CITTÀ RESTANO COM'ERANO, ed è la metà della richiesta: a
// Milano o a Napoli il terminale non c'è, e offrirlo vorrebbe dire una
// vendita dichiarata incassata su una macchina che non è in quella
// stanza.

/**
 * Le città in cui il terminale c'è. Oggi una: Roma, dov'è la sede.
 *
 * VELLETRI NON È ROMA, e in archivio ci sono tre classi: è provincia di
 * Roma, ma il terminale sta in ufficio e a Velletri non ci arriva.
 * Aggiungerne una è una parola qui, ed è una decisione del titolare.
 */
export const CITTA_COL_TERMINALE = ["ROMA"];

/**
 * Il nome di una città come si confronta.
 *
 * In `corsi_date.citta` Roma è sempre «ROMA» (48 classi su 48, misurato
 * il 04/12/2026) ma altre città no — «san severo», «Camaiore (LU)» —
 * quindi il confronto non può fidarsi di come è battuto.
 */
export function cittaNormalizzata(citta) {
  return String(citta || "").trim().toUpperCase().replace(/\s+/g, " ");
}

/** Il terminale c'è in questa città? */
export function cittaHaIlTerminale(citta) {
  const c = cittaNormalizzata(citta);
  return !!c && CITTA_COL_TERMINALE.includes(c);
}

/**
 * Una MASTER che in questo momento sta in una classe in una città col
 * terminale.
 *
 * LE CLASSI SONO QUELLE CHE IL POS GIÀ CONSIDERA SUE
 * (`corsiEleggibiliPos`): i giorni del corso più i cinque dopo, e solo
 * le classi dove è assegnata. È la stessa nozione che riempie la tendina
 * del corso — due idee di «in quale classe sta adesso» un giorno
 * direbbero due cose sullo stesso banco.
 *
 * La coda di cinque giorni è voluta: una vendita incassata col terminale
 * durante il corso si registra anche il giorno dopo, e se la scelta
 * sparisse non si potrebbe più scrivere com'è stata incassata.
 *
 * IL CONTROLLO SUL TIPO DI OPERATORE NON È UN DETTAGLIO, ed è il modo in
 * cui questa regola si aprirebbe a tutti: per chi non è una master
 * `corsiEleggibiliPos` sono TUTTE le classi della finestra, e a Roma ce
 * n'è quasi sempre una — quindi senza questa riga il terminale
 * comparirebbe a qualunque venditore, sempre.
 *
 * UN'ASSISTENTE NON CE L'HA, ed è quello che è stato chiesto: «sulle
 * master». Non costa niente, perché la carta una strada ce l'ha comunque
 * — il QR, che è l'unica che il pagamento lo PROVA. Aprirla anche a lei
 * è una decisione del titolare, non una casella da allargare di
 * nascosto.
 */
export function classeColTerminale(operatore, corsiEleggibili) {
  if (operatore?.tipo !== "master") return null;
  return (corsiEleggibili || []).find((cd) => cittaHaIlTerminale(cd?.citta)) || null;
}
