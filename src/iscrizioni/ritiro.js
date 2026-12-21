// CHI NON VIENE PIU' AL CORSO, e cosa succede ai suoi soldi (21/12/2026).
//
// Il titolare: «se cancellano la ragazza dal corso, i soldi dell'acconto
// si devono gestire», e «se questa ragazza rimane li' perche' nessuno la
// cancella, c'e' il rischio che Raf prepari pure il pacco per lei».
//
// Fino a oggi c'erano due gesti, e nessuno dei due era giusto:
//   - "Sposta" cambiava classe e basta: l'acconto la seguiva per intero,
//     senza poter dire che una parte restava al corso di prima;
//   - il cestino CANCELLAVA la scheda, acconto compreso. Soldi entrati
//     davvero sparivano dal conto della classe, e non restava traccia.
// E chi restava in elenco perche' nessuno la toglieva veniva contata per
// il pacco.
//
// LE SCELTE SONO SUE, dettate a voce il 21/12/2026:
//
//   spostata a un'altra data
//     - l'acconto passa tutto alla nuova data, oppure
//     - una parte resta al corso di prima (persa) e il resto va al nuovo
//   non verra'
//     - l'acconto e' perso: resta nella cassa di quel corso
//     - lo teniamo per un prossimo corso
//     - si rimborsa
//
// QUESTO FILE NON SCRIVE NIENTE e non disegna niente: decide. Lo leggono
// la scheda (che scrive), la logistica (che non deve preparare il kit) e
// il conto della classe (che deve sapere di chi sono quei soldi). Tre
// copie della stessa regola un giorno direbbero tre cose diverse sulla
// stessa allieva.

import { iscrizioneAttiva } from "./stato.js";

// PERCHE' NON VIENE: la voce della tendina (21/12/2026, dettate dal
// titolare: «l'allieva ha spostato, l'allieva ha annullato», e chi non
// si presenta). "Spostata" non sta qui: ha la sua strada, con la data
// nuova. La nota libera accanto dice il resto.
export const CAUSE_RITIRO = {
  annullato: { chiave: "annullato", etichetta: "Ha annullato prima del corso" },
  // «quando non si presenta, l'acconto e' perso» (21/12/2026): qui non
  // c'e' niente da scegliere, e la scheda non offre la domanda
  non_presentata: { chiave: "non_presentata", etichetta: "Non si è presentata", acconto: "perso" },
};

// che fine fa l'acconto: quello che la causa impone, altrimenti la scelta
export function esitoAccontoPer(causa, scelto) {
  return CAUSE_RITIRO[causa]?.acconto || scelto || null;
}

// L'acconto di chi non verra': tre destini.
export const ESITI_ACCONTO = {
  perso: { chiave: "perso", etichetta: "Perso: resta nella cassa di questo corso" },
  tenuto: { chiave: "tenuto", etichetta: "Lo teniamo per un prossimo corso" },
  rimborsare: { chiave: "rimborsare", etichetta: "Da rimborsare" },
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function eRitirata(i) {
  return i?.stato === "ritirata";
}

// La parte di acconto che resta al corso di prima, quando l'allieva e'
// stata spostata. Mai piu' dell'acconto stesso, mai negativa.
export function accontoTrattenutoDi(i) {
  const t = Number(i?.acconto_trattenuto) || 0;
  if (t <= 0 || !i?.acconto_trattenuto_corso_data_id) return 0;
  return r2(Math.min(t, Number(i?.acconto_totale) || 0));
}

// Quanta parte dell'acconto vale per questo corso.
function quotaAcconto(i, frazione) {
  const tot = Number(i?.acconto_totale) || 0;
  const imp = i?.acconto_imponibile != null ? Number(i.acconto_imponibile) || 0 : null;
  return {
    acconto_totale: r2(tot * frazione),
    acconto_imponibile: imp == null ? null : r2(imp * frazione),
    acconto_interessi: r2((Number(i?.acconto_interessi) || 0) * frazione),
  };
}

// Tutto quello che una scheda chiede ancora al corso, azzerato: chi non
// viene non paga il saldo in aula, non riceve modelle, dermografo o
// materiale. Restano gli anticipi, che sono soldi gia' entrati.
const NIENTE_AL_CORSO = {
  saldo_totale: 0, saldo_imponibile: 0, saldo_metodo: null, incassato: false,
  richiede_modelle: false, numero_modelle: 0, tipi_modelle: [], prezzo_speciale_modelle: null,
  dermografo_pagamento: null, dermografo_totale: 0, dermografo_imponibile: 0,
  materiale_prenotato: [],
  // e la quota del venditore: vedi `quotaVenditoreDovuta` qui sotto
  quota_venditore: 0,
};

// LA QUOTA DEL VENDITORE SEGUE IL CORSO CHE SI FA, ovunque sia la persona.
// Regola fondamentale del titolare (21/12/2026): «la quota del venditore da
// pagare segue l'incasso del corso, ovunque sia la persona. Non c'e' una
// quota di venditore da pagare se non viene fatto un corso. Ad ogni
// annullamento la quota del venditore viene persa. Ad ogni spostamento la
// quota del venditore va sul corso in cui si e' spostata la persona».
//
// Quindi: chi non verra' (anche con l'acconto perso, anche se non si e'
// presentata) e chi ha receduto non portano nessuna quota; chi e' stata
// spostata la porta INTERA sulla classe nuova, che e' gia' il suo
// `corso_data_id` — la parte di acconto rimasta al corso di prima non si
// porta dietro nessuna quota (le righe `_solo_conto` valgono zero).
// Tutti i punti che sommano quote passano da qui: una seconda regola
// scritta altrove farebbe pagare una quota a qualcuno che non ha venduto
// niente.
export function quotaVenditoreDovuta(i) {
  if (!i || i._solo_conto) return 0;
  if (i.stato === "ritirata" || i.stato === "recesso") return 0;
  return Number(i.quota_venditore) || 0;
}

// LE SCHEDE COME LE VEDE IL CONTO DI UNA CLASSE.
//
// Non e' l'elenco delle persone (quello resta `iscritti` filtrati per
// classe, ritirate comprese, perche' sparire da un elenco non e' quello
// che deve fare chi si e' ritirata): e' cosa porta ogni scheda nei soldi
// di QUESTA classe.
//
//   - chi frequenta: tutto, meno la parte di acconto che e' rimasta al
//     corso da cui e' stata spostata;
//   - chi non verra' con l'acconto perso: solo gli anticipi pagati;
//   - chi non verra' con l'acconto tenuto o da rimborsare: niente, quei
//     soldi non sono di questo corso;
//   - chi e' stata spostata altrove lasciando qui una parte: una riga
//     con quella sola parte di acconto.
//
// Le righe che non sono la scheda vera portano `_solo_conto: true`: non
// vanno mai mostrate come persone.
export function iscrittiPerIlConto(iscritti, corsoDataId) {
  const out = [];
  for (const i of iscritti || []) {
    if (!i) continue;
    if (i.corso_data_id === corsoDataId) {
      if (i.stato === "recesso") continue;
      if (eRitirata(i)) {
        if (i.ritiro_acconto !== "perso") continue;
        out.push({ ...i, ...NIENTE_AL_CORSO, _solo_conto: true });
        continue;
      }
      const tratt = accontoTrattenutoDi(i);
      if (tratt > 0 && i.acconto_trattenuto_corso_data_id !== corsoDataId) {
        const tot = Number(i.acconto_totale) || 0;
        out.push({ ...i, ...quotaAcconto(i, tot > 0 ? (tot - tratt) / tot : 0) });
        continue;
      }
      out.push(i);
      continue;
    }
    const tratt = accontoTrattenutoDi(i);
    if (tratt > 0 && i.acconto_trattenuto_corso_data_id === corsoDataId) {
      const tot = Number(i.acconto_totale) || 0;
      out.push({
        ...i, ...NIENTE_AL_CORSO, ...quotaAcconto(i, tot > 0 ? tratt / tot : 0),
        acconto_extra: [], precorso_totale: 0, precorso_imponibile: 0, precorso_pagato: false, precorso_extra: [],
        corso_data_id: corsoDataId, _solo_conto: true,
      });
    }
  }
  return out;
}

// Per la logistica: le schede di questa classe per cui si prepara un kit.
//
// Chi non verra' esce dal conto, TRANNE se il pacco era gia' partito
// quando si e' saputo: allora il suo kit e' nella scatola, e da qui in
// poi e' un kit da far rientrare — sempre, intero: la master non lo
// tiene (deciso dal titolare il 21/12/2026) — non un kit sparito. Toglierlo dal conto direbbe al
// magazzino di riprenderselo mentre e' ancora in aula.
export function iscrittiDaPreparare(iscrittiEdizione) {
  return (iscrittiEdizione || []).filter((i) => iscrizioneAttiva(i) || (eRitirata(i) && i.ritiro_kit_spedito));
}

// Chi in questa classe non verra' piu' ma ha un pacchetto scritto: e'
// l'avviso per chi prepara («c'e' un kit che non va preparato»).
// Due elenchi, perche' a Raf chiedono due gesti diversi:
//   daNonPreparare  il pacco non era partito: quel kit non si prepara
//                   (o, se e' gia' nella scatola, si toglie)
//   daFarRientrare  il pacco era gia' partito: quel kit torna indietro
// Chi e' stata spostata altrove la leggono gli spostamenti, non questa
// classe: per questo arrivano a parte.
export function kitDiChiNonViene(iscrittiEdizione, spostamentiDaQui = []) {
  const nome = (i) => `${i.nome || ""} ${i.cognome || ""}`.trim();
  const daNonPreparare = [];
  const daFarRientrare = [];
  (iscrittiEdizione || []).forEach((i) => {
    if (!eRitirata(i) || !i.pacchetto_kit) return;
    const voce = { id: i.id, nome: nome(i), pacchetto: i.pacchetto_kit, motivo: "non verrà" };
    (i.ritiro_kit_spedito ? daFarRientrare : daNonPreparare).push(voce);
  });
  (spostamentiDaQui || []).forEach((s) => {
    if (!s.kit_spedito || !s.pacchetto_kit) return;
    daFarRientrare.push({ id: s.iscritto_id, nome: s.nome || "", pacchetto: s.pacchetto_kit, motivo: "spostata" });
  });
  return { daNonPreparare, daFarRientrare };
}

// Il pacco di una classe e' gia' partito? La stessa regola con cui la
// logistica chiude la scheda in sola lettura: per i corsi fuori sede e'
// il corriere che porta via il pacco (fase oltre «Pacco da ritirare»),
// in sede centrale e' il materiale consegnato in aula.
const FASI_PARTITO = new Set(["consegna_verificata", "completato"]);
export function paccoGiaPartito(statoLogistica, sedeCentrale = false) {
  if (sedeCentrale) return !!statoLogistica?.allestito_ts;
  return FASI_PARTITO.has(statoLogistica?.fase || null);
}

// Gli spostamenti che hanno portato via qualcuno da questa classe, con
// nome e pacchetto: l'ultimo per persona, e solo se oggi non e' tornata.
export function spostamentiDaClasse(spostamenti, iscritti, corsoDataId) {
  const perId = new Map((iscritti || []).map((i) => [i.id, i]));
  const ultimo = new Map();
  (spostamenti || []).forEach((s) => {
    if (s.da_corso_data_id !== corsoDataId) return;
    const prima = ultimo.get(s.iscritto_id);
    if (!prima || String(s.spostata_il) > String(prima.spostata_il)) ultimo.set(s.iscritto_id, s);
  });
  const out = [];
  ultimo.forEach((s) => {
    const i = perId.get(s.iscritto_id);
    if (!i || i.corso_data_id === corsoDataId) return;
    out.push({ ...s, nome: `${i.nome || ""} ${i.cognome || ""}`.trim(), pacchetto_kit: i.pacchetto_kit || null });
  });
  return out;
}

// La frase della scheda, una sola.
export function fraseRitiro(i) {
  if (!eRitirata(i)) return "";
  const esito = ESITI_ACCONTO[i.ritiro_acconto];
  const causa = CAUSE_RITIRO[i.ritiro_causa];
  return `${causa ? causa.etichetta : "Non verrà al corso"}${esito ? ` · acconto: ${esito.etichetta.toLowerCase()}` : ""}`;
}
