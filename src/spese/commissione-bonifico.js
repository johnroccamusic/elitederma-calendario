// LA COMMISSIONE DI UN BONIFICO NON E' UNA SPESA DEL BENEFICIARIO
// (22/12/2026).
//
// La banca addebita la commissione del bonifico con una riga SEPARATA che
// porta la STESSA descrizione del bonifico — beneficiario compreso. Quindi
// «BONIFICO A FAVORE DI MT.DERM … 0,77 €» non sono 77 centesimi di
// dermografi: sono la commissione, e vanno alla banca.
//
// L'app non lo sapeva, e una spesa nuova eredita la catalogazione
// dall'ultima dello stesso fornitore: riconosceva MT.DERM e le dava la
// categoria dei prodotti da rivendere. Misurato il 22/12/2026: 77
// commissioni, 74,47 €, di cui 39 catalogate altrove — 9 fra i compensi
// master (dove entrano nel costo di una classe), 8 nel costo del venduto
// (dove toccano i margini), e le altre sparse in nove categorie.
//
// E' la stessa famiglia gia' scritta per Meta e Google: LA RIGA DI BANCA
// MENTE, e il fornitore che ci si legge non e' chi incassa.
//
// COME SI RICONOSCE, e non e' l'importo. La banca dà alla commissione lo
// STESSO NUMERO DI OPERAZIONE (NOP) del bonifico che accompagna: due righe
// con lo stesso NOP sono lo stesso bonifico, e quella più piccola è la
// commissione. Sull'importo non ci si poteva appoggiare — fino al 16/11
// erano 1,00 €, dal 18/11 sono 0,77 € — e una soglia scritta nel codice
// sarebbe una cifra da ripubblicare ogni volta che la banca la cambia.
// Verificato su tutto l'archivio: 77 coppie, e nessuna coppia con lo
// stesso NOP è qualcosa di diverso da bonifico + commissione.

export const CATEGORIA_COMMISSIONE = "Servizi bancari e finanziari";
export const SOTTOCATEGORIA_COMMISSIONE = "Canoni servizi Bancari";

const INIZIO_BONIFICO = "bonifico da voi disposto";

function testoDi(m) {
  return `${m?.descrizione || ""} ${m?.causale || ""}`.trim();
}

// il numero di operazione che la banca scrive nella causale: e' lui a
// legare la commissione al suo bonifico
export function numeroOperazioneBonifico(m) {
  const testo = testoDi(m);
  if (!testo.toLowerCase().includes(INIZIO_BONIFICO)) return null;
  const trovato = testo.match(/NOP\s+(\d+)/i);
  return trovato ? trovato[1] : null;
}

// Vero se questo movimento e' la commissione di un bonifico: c'e' un altro
// movimento con lo stesso numero di operazione e un importo piu' grande.
//
// Si guarda il valore ASSOLUTO perche' sono tutte e due uscite, e si
// pretende che l'altra sia STRETTAMENTE maggiore: due righe dello stesso
// importo non direbbero quale delle due e' la commissione, e indovinare
// vorrebbe dire catalogare un bonifico vero come una spesa di banca.
export function eCommissioneDiBonifico(m, movimenti) {
  const nop = numeroOperazioneBonifico(m);
  if (!nop) return false;
  const importo = Math.abs(Number(m?.importo) || 0);
  if (!importo) return false;
  return (movimenti || []).some((altro) => altro
    && altro.id !== m.id
    && numeroOperazioneBonifico(altro) === nop
    && Math.abs(Number(altro.importo) || 0) > importo);
}

// Come si cataloga, dato l'elenco delle categorie di spesa. Torna null se
// in archivio quelle due voci non ci sono: in quel caso chi chiama NON
// deve ereditare la categoria del beneficiario — meglio una spesa senza
// categoria, che una persona vede e sistema, di una messa nel posto
// sbagliato con sicurezza.
export function catalogazioneCommissione(categorie, sottocategorie) {
  const uguale = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
  const categoria = (categorie || []).find((c) => uguale(c.nome, CATEGORIA_COMMISSIONE));
  if (!categoria) return null;
  const sotto = (sottocategorie || []).find((s) => s.categoria_id === categoria.id
    && uguale(s.nome, SOTTOCATEGORIA_COMMISSIONE));
  return { categoriaId: categoria.id, sottocategoriaId: sotto?.id || "" };
}
