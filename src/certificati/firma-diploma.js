// LA FIRMA STAMPATA È DEL MODELLO, NON DELLA MASTER. 04/12/2026.
//
// Il titolare: «Chiara faceva solo Evolution Strokes e io ho caricato il
// diploma di Evolution Strokes già con la firma sopra, e quindi avevamo
// disattivato la creazione della firma per Chiara. Invece adesso Chiara
// si è trovata a fare colori e correzioni, e siccome c'è questa
// disattivazione, anche il diploma di colori e correzioni non viene
// firmato».
//
// `master.diploma_gia_firmato` dice «questa PERSONA non si firma», e la
// segue addosso su ogni corso che prende: era una scorciatoia per dire
// «quel modello è già firmato», e il giorno che Chiara ha preso anche
// COLORI E CORREZIONI quel diploma è uscito senza firma. Il fatto vero è
// di un FILE, e sta in `diplomi_modelli`.
//
// E IL MODELLO LO DECIDE IL PACCHETTO DELL'ALLIEVA
// (`percorsoDiplomaDi`): due allieve della stessa classe possono avere
// due modelli diversi, quindi la firma si decide PER ALLIEVA. Prima si
// decideva una volta per tutta la classe.

import { toTitleCase } from "../testo-maiuscole.js";

/** Quello che il database sa di un modello, per percorso. */
export function modelloPerPercorso(diplomiModelli, percorso) {
  if (!percorso) return null;
  return (diplomiModelli || []).find((m) => m.percorso === percorso) || null;
}

/**
 * Cosa scrivere nel campo firma di QUESTO diploma.
 *
 * Torna `{ testo, motivo, avviso }`:
 *   testo  — il nome da disegnare nel font corsivo, o "" per lasciare
 *            il campo vuoto;
 *   motivo — perché, in una frase che si può mostrare;
 *   avviso — presente solo quando c'è qualcosa che una persona deve
 *            sapere: il modello porta la firma di un'ALTRA master.
 *
 * Le due ragioni per non firmare restano entrambe, e sono due fatti
 * diversi: il modello è già firmato (segue il file) oppure la master
 * firma a mano su tutto (segue la persona).
 */
export function firmaDelDiploma({ master = null, modello = null } = {}) {
  if (!master) return { testo: "", motivo: "la classe non ha un master assegnato" };

  if (modello?.firma_inclusa) {
    // IL CASO DI AREOLART: il modello porta la firma di Chiara e il
    // corso lo tiene Valentina. Non si scrive la seconda firma sopra la
    // prima — sarebbero due firme, una di chi non ha tenuto il corso —
    // ma qualcuno deve saperlo, perché il foglio esce col nome
    // sbagliato stampato.
    const altra = modello.firma_di && !stessoNome(modello.firma_di, master.nome);
    return {
      testo: "",
      motivo: `il modello ha già la firma stampata dentro${modello.firma_di ? ` (${modello.firma_di})` : ""}`,
      ...(altra ? {
        avviso: `Il modello porta la firma di ${modello.firma_di}, ma questa classe la tiene ${master.nome}: `
          + "il diploma esce col nome di un'altra persona. Va caricato un modello senza firma, o uno firmato da chi tiene il corso.",
      } : {}),
    };
  }

  if (master.diploma_gia_firmato) {
    return { testo: "", motivo: `${master.nome} firma a mano i diplomi di ogni corso` };
  }

  // tolto lo spazio tra nome e cognome: con un font firma corsivo il
  // testo deve scorrere come una firma vera, non con un vuoto in mezzo
  return { testo: toTitleCase(master.nome).replace(/\s+/g, ""), motivo: "firma automatica" };
}

/** Due nomi della stessa persona scritti in due modi. */
export function stessoNome(a, b) {
  const piatto = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, " ");
  return !!piatto(a) && piatto(a) === piatto(b);
}

