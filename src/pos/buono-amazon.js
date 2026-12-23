// UN BUONO AMAZON NON VERIFICATO NON E' UN INCASSO (23/12/2026).
//
// Il titolare: «avevo chiesto un posto dove si premeva pagato sugli ordini
// al banco che riguardano Amazon. Un tasto che da "in attesa di verifica"
// si trasformasse in pagato e facesse risultare in cassa i soldi da quel
// momento».
//
// Al banco il buono nessuno lo controlla: si batte la vendita e il pacco
// parte. La verifica — qualcuno che apre il conto Amazon e guarda se quel
// buono e' stato riscattato e copre l'ordine — avviene dopo, e fino a
// quel momento quei soldi NON SONO NOSTRI. L'app pero' li contava dalla
// data dell'ordine, verificati o no: misurato il 23/12/2026, sette
// vendite per 1.289,30 € risultavano incassate senza che nessuno avesse
// guardato un buono. E' il contrario di quello che serve.
//
// Da oggi una vendita col buono non verificata sta FUORI dai conti, e ci
// entra premendo «Pagato», CON LA DATA DI QUEL MOMENTO: i ricavi di
// settembre non crescono all'improvviso tre mesi dopo per una verifica
// fatta oggi — i soldi compaiono il giorno in cui si sa che ci sono.
//
// Non tocca contanti e carta: li' l'incasso lo constata chi sta al banco
// (contanti) o lo prova il pagamento (carta, dal 23/10/2026). Il buono e'
// l'unico metodo che si dichiara al banco e si verifica altrove.
import { giornoRoma } from "../eventi/fiera-iscrizioni.js";

export const METODO_BUONO = "buono_amazon";

/** Vero se questa vendita e' pagata con un buono che nessuno ha ancora verificato. */
export function buonoDaVerificare(v) {
  return !!v && v.metodo_pagamento === METODO_BUONO && !v.pagamento_verificato_il;
}

/** Vero se e' un buono, ed e' stato verificato. */
export function buonoVerificato(v) {
  return !!v && v.metodo_pagamento === METODO_BUONO && !!v.pagamento_verificato_il;
}

// IL GIORNO IN CUI QUESTA VENDITA ENTRA NEI CONTI.
//
// Per tutti i metodi e' il giorno dell'ordine, e non cambia niente. Per un
// buono e' il giorno in cui qualcuno ha verificato: e' quello il momento
// in cui si e' saputo che i soldi c'erano, ed e' la differenza fra
// «risultano incassati da settembre» e «sono comparsi oggi».
//
// Si chiede il giorno a ROMA e non si taglia la stringa: la verifica e' un
// istante in UTC, e una premuta alle 00:30 cadrebbe nel giorno prima.
export function dataIncassoVendita(v) {
  if (!v) return "";
  if (buonoVerificato(v)) return giornoRoma(v.pagamento_verificato_il);
  return v.data_ordine ? String(v.data_ordine).slice(0, 10) : "";
}

// Quanto resta appeso: quante vendite col buono aspettano una verifica e
// quanto valgono. Serve al segnalatore, che e' l'unico modo di sapere che
// ci sono — una vendita fuori dai conti e' invisibile per definizione.
export function buoniDaVerificare(vendite) {
  const righe = (vendite || []).filter(buonoDaVerificare);
  return {
    righe,
    quante: righe.length,
    totale: Math.round(righe.reduce((s, v) => s + (Number(v.totale) || 0), 0) * 100) / 100,
  };
}
