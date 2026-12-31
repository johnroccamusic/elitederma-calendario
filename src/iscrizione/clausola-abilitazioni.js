// LA DICHIARAZIONE SULLE ABILITAZIONI PROFESSIONALI (31/12/2026).
//
// Testo dettato dal titolare e usato ALLA LETTERA: e' una clausola che
// l'allieva sottoscrive, e un "quasi uguale" vorrebbe dire farle firmare
// una cosa diversa da quella che le e' stata data da leggere.
//
// Sta accanto, e non al posto, delle due frasi che c'erano gia' — il
// Punto 5 lett. a) del regolamento («l'attestato ... non costituisce
// abilitazione professionale») e la prima casella («Prendo atto che
// l'attestato ... non costituisce abilitazione professionale»). Quelle
// restano dove sono; questa va piu' in la': senza abilitazione non si
// tratta nessuno, e chi lo fa se ne assume la responsabilita'.
//
// UNA COPIA SOLA DEL TESTO? No, due, e lo si controlla. Il testo che si
// SALVA lo scrive il server (`modulo_clausola_abilitazioni()`, migrazione
// 20261231100000): dal browser non si accetta il testo di una clausola
// contrattuale. Questo file serve a mostrarlo. Una prova del banco
// confronta le due copie parola per parola: se un giorno si cambia il
// testo, si cambiano tutte e due e si alza la VERSIONE — chi ha firmato
// prima tiene quello che ha firmato, con la sua versione accanto.

export const ABILITAZIONI = {
  versione: "abilitazioni-v1",
  titolo: "Dichiarazione sulle abilitazioni professionali",
  paragrafi: [
    "Il/La sottoscritto/a dichiara di essere consapevole che i corsi di Elitederma Srl hanno esclusivamente finalità formativa e di perfezionamento, non sono abilitanti e non rilasciano alcuna qualifica o abilitazione professionale prevista dalla legge.",
    "Dichiara di sapere che, per eseguire su terzi i trattamenti oggetto del corso, è necessario possedere le abilitazioni e i requisiti richiesti dalla normativa vigente, e che per ottenerli o verificarli deve rivolgersi agli organi competenti.",
    "Si impegna a non esercitare l'attività in mancanza di tali requisiti, assumendosi ogni responsabilità in caso di violazione.",
  ],
  etichetta: "Ho letto e accetto la dichiarazione sulle abilitazioni professionali",
  errore: "Per iscriverti devi accettare la dichiarazione sulle abilitazioni professionali.",
};

// il testo esatto che si accetta, come lo salva il server: i paragrafi
// separati da una riga vuota
export const testoAbilitazioni = (c = ABILITAZIONI) => (c.paragrafi || []).join("\n\n");

// chiave della spunta, la stessa che legge `modulo_salva` in p_consensi
export const CHIAVE_ABILITAZIONI = "abilitazioni";

// COME SI LEGGE SU UN'ISCRIZIONE. Tre casi, e il terzo e' quello da non
// sbagliare: un'iscrizione arrivata prima che la clausola esistesse non
// l'ha "rifiutata" e non l'ha "accettata" — non c'era. Dirlo con le
// parole giuste e' la differenza fra un archivio che si difende e uno
// che si contraddice.
export function statoAbilitazioni(iscritto) {
  if (iscritto?.abilitazioni_accettata_il) {
    return {
      stato: "accettata",
      il: iscritto.abilitazioni_accettata_il,
      versione: iscritto.abilitazioni_versione || "",
      testo: iscritto.abilitazioni_testo || "",
    };
  }
  const arrivato = !!(iscritto?.modulo_ricevuto_il || iscritto?.modulo_prima_ricezione_il || iscritto?.stato === "confermato");
  if (arrivato) return { stato: "non_presente" };
  return { stato: "in_attesa" };
}

export const FRASE_NON_PRESENTE = "Clausola non presente al momento dell'iscrizione";
