// LE INIZIALI MAIUSCOLE, IN UN POSTO SOLO.
//
// Era una funzione dentro App.jsx, usata in 220 punti — e il 04/12/2026
// la regola della firma del diploma (`src/certificati/firma-diploma.js`)
// ha avuto bisogno della STESSA: ricopiarla vuol dire che un giorno le
// due si scostano e il nome stampato su un diploma non è quello che
// l'app scrive altrove. Preso un caso vero: la mia prima copia
// maiuscolava anche dopo l'apostrofo, quindi su «D'ANGELO» una diceva
// «D'angelo» e l'altra «D'Angelo».
//
// Si maiuscola solo dopo uno spazio, ed è il comportamento che l'app ha
// sempre avuto: cambiarlo adesso toccherebbe duecentoventi punti, e
// quelli nessuno li ha chiesti.
export function toTitleCase(testo) {
  return (testo || "")
    .toLowerCase()
    .split(/(\s+)/)
    .map((parola) => (parola ? parola.charAt(0).toUpperCase() + parola.slice(1) : parola))
    .join("");
}
