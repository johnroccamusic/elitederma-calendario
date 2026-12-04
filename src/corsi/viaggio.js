// IL VIAGGIO È DI UNA PERSONA, E LO STATO DEL CORSO SI CALCOLA.
// 04/12/2026.
//
// Il titolare: «lo stato del viaggio di un corso è salvato in più punti
// che non coincidono, e chi legge i dati dal database vede informazioni
// sbagliate».
//
// MISURATO PRIMA DI TOCCARE NIENTE, e la misura ribalta il sospetto: su
// 140 classi `viaggio_stato` è valorizzato su TUTTE e 140 — è la
// colonna che la schermata scrive — mentre `viaggio_prenotato` dice
// «true» su SETTE, e sei di quei sette hanno `viaggio_stato =
// 'non_occorre'`: si contraddicono da soli. Le colonne
// `viaggio_assistente_*` sono vuote da sempre (zero righe). In tutto il
// codice non c'è un punto che scriva `viaggio_prenotato`: è il resto di
// un'interfaccia che non esiste più.
//
// QUINDI LA FONTE È `viaggio_stato`, A LIVELLO DI PARTECIPANTE: sulla
// riga di `corsi_date` per il master (è la riga che la schermata
// disegna per lui) e su quella di `corsi_date_docenti` per tutti gli
// altri. Lo stato del corso non si salva più da nessuna parte: si
// calcola di qui, e nel database dalla vista `v_viaggio_corsi` — le due
// regole devono dire la stessa cosa, e una prova le confronta riga per
// riga sul sorgente.

/** I tre stati del pallino, come li scrive la schermata. */
export const STATI_VIAGGIO = ["no", "si", "non_occorre"];

/**
 * Lo stato di un partecipante, col ripiego della schermata.
 *
 * Davanti a un valore mancante l'interfaccia mostra «da prenotare»
 * (`VIAGGIO_STATI[stato || "no"]`): qui vale la stessa cosa, o il
 * calcolo direbbe una cosa e il pallino un'altra.
 */
export function statoDiRiga(riga) {
  const s = String(riga?.viaggio_stato || "").trim();
  return STATI_VIAGGIO.includes(s) ? s : "no";
}

/**
 * I partecipanti di una classe, master compreso.
 *
 * Il master NON ha una riga in `corsi_date_docenti`: la sua riga è la
 * classe stessa. È il motivo per cui lo stato del corso non poteva che
 * divergere — mettendoli in fila, il viaggio torna a essere di una
 * persona.
 */
export function partecipantiViaggio(corsoData, corsiDateDocenti) {
  if (!corsoData) return [];
  const suoi = (corsiDateDocenti || []).filter((d) => String(d.corso_data_id) === String(corsoData.id));
  return [
    {
      origine: "corsi_date",
      rigaId: corsoData.id,
      ruolo: "master",
      personaId: corsoData.master_id || null,
      stato: statoDiRiga(corsoData),
      file: Array.isArray(corsoData.viaggio_file) ? corsoData.viaggio_file : [],
      note: corsoData.note_viaggio || "",
    },
    ...suoi.map((d) => ({
      origine: "corsi_date_docenti",
      rigaId: d.id,
      ruolo: d.tipo,
      personaId: d.persona_id || null,
      stato: statoDiRiga(d),
      file: Array.isArray(d.viaggio_file) ? d.viaggio_file : [],
      note: d.note_viaggio || "",
    })),
  ];
}

/**
 * Lo stato del viaggio DEL CORSO, calcolato dai suoi partecipanti.
 *
 *   non_occorre  = a nessuno serve il viaggio (tutti «in sede»)
 *   completo     = a qualcuno serve, e tutti quelli a cui serve l'hanno
 *                  prenotato
 *   da_prenotare = ne manca almeno uno
 *
 * «Non occorre» e «completo» NON si fondono in un verde solo: un corso
 * dove nessuno viaggia e un corso dove i biglietti sono stati comprati
 * sono due fatti diversi, e chi compra i biglietti deve distinguerli.
 *
 * La stessa regola sta in `v_viaggio_corsi`: è una copia, e a tenerla
 * onesta c'è una prova che rilegge tutte e due e pretende le stesse tre
 * condizioni.
 */
export function statoViaggioCorso(corsoData, corsiDateDocenti) {
  const p = partecipantiViaggio(corsoData, corsiDateDocenti);
  const inViaggio = p.filter((x) => x.stato !== "non_occorre");
  const daPrenotare = p.filter((x) => x.stato === "no");
  return {
    stato: inViaggio.length === 0 ? "non_occorre" : (daPrenotare.length === 0 ? "completo" : "da_prenotare"),
    partecipanti: p.length,
    inViaggio: inViaggio.length,
    prenotati: p.filter((x) => x.stato === "si").length,
    daPrenotare: daPrenotare.length,
    fileCaricati: p.reduce((s, x) => s + x.file.length, 0),
  };
}

/**
 * IL VIAGGIO DI CHI STA GUARDANDO, non quello del master principale.
 *
 * La scheda della dashboard leggeva `corsoData.viaggio_file` e
 * `corsoData.viaggio_stato` — cioè sempre il viaggio del master
 * titolare. Quindi un'ASSISTENTE vedeva i biglietti della master, e una
 * SECONDA MASTER (dal 24/11/2026 la sua classe le compare) pure: due
 * persone a cui l'app mostrava con sicurezza i documenti di qualcun
 * altro, e nessuna delle due poteva accorgersene.
 *
 * Chi non ha una riga sua — il master titolare — resta sulla riga della
 * classe, che è la sua.
 */
export function viaggioDiChiGuarda(corsoData, corsiDateDocenti, { masterId = null, assistenteId = null } = {}) {
  const p = partecipantiViaggio(corsoData, corsiDateDocenti);
  const mio = assistenteId
    ? p.find((x) => x.origine === "corsi_date_docenti" && x.ruolo === "assistente" && String(x.personaId) === String(assistenteId))
    : null;
  const suo = !mio && masterId
    ? p.find((x) => x.origine === "corsi_date_docenti" && x.ruolo === "master" && String(x.personaId) === String(masterId))
    : null;
  return mio || suo || p[0] || null;
}
