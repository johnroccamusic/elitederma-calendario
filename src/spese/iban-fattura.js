// L'IBAN di una fattura ricevuta (31/12/2026).
//
// Il titolare apriva una fattura di Fatture in Cloud «per vedere l'IBAN»:
// nel documento che FIC ci manda col sync (`payload_raw`) l'IBAN del
// fornitore NON c'e'. L'unico conto che compare li' dentro e'
// `payments_list[].payment_account`, che e' il NOSTRO conto (quello da cui
// e' stata segnata pagata), e mostrarlo come «IBAN della fattura» vorrebbe
// dire far fare un bonifico a noi stessi.
//
// L'IBAN vero sta nella fattura elettronica, nel blocco DatiPagamento
// (DettaglioPagamento/IBAN), cioe' nell'XML che `fic-documento-allegato`
// restituisce. Qui si legge quello, e nient'altro.

function testoDi(nodo, tag) {
  return nodo?.getElementsByTagName(tag)[0]?.textContent?.trim() || "";
}

// Tutti gli IBAN diversi scritti nei DettaglioPagamento, nell'ordine in
// cui compaiono, con la banca accanto se c'e'. Un XML illeggibile o senza
// IBAN torna un elenco vuoto: non si indovina.
export function ibanDaFatturaElettronica(xmlTesto) {
  if (!xmlTesto || typeof xmlTesto !== "string") return [];
  let doc;
  try { doc = new DOMParser().parseFromString(xmlTesto, "text/xml"); } catch { return []; }
  if (!doc || doc.getElementsByTagName("parsererror").length) return [];
  const visti = new Set();
  const esito = [];
  for (const d of Array.from(doc.getElementsByTagName("DettaglioPagamento"))) {
    const iban = testoDi(d, "IBAN").replace(/\s+/g, "").toUpperCase();
    if (!iban || visti.has(iban)) continue;
    visti.add(iban);
    esito.push({ iban, banca: testoDi(d, "IstitutoFinanziario") || null });
  }
  return esito;
}

// L'IBAN che abbiamo scritto noi sull'anagrafica del fornitore: si
// riconosce dalla partita IVA, e solo se manca dal nome scritto uguale.
export function ibanInAnagrafica(fornitori, { partitaIva, nome }) {
  const piva = String(partitaIva || "").replace(/\s+/g, "").replace(/^IT/i, "");
  const conIban = (fornitori || []).filter((f) => f?.iban && String(f.iban).trim());
  if (piva) {
    const f = conIban.find((x) => String(x.partita_iva || "").replace(/\s+/g, "").replace(/^IT/i, "") === piva);
    if (f) return { iban: String(f.iban).replace(/\s+/g, "").toUpperCase(), fornitore: f.nome || null };
  }
  const n = String(nome || "").trim().toLowerCase();
  if (n) {
    const f = conIban.find((x) => String(x.nome || "").trim().toLowerCase() === n);
    if (f) return { iban: String(f.iban).replace(/\s+/g, "").toUpperCase(), fornitore: f.nome || null };
  }
  return null;
}

// Un valore di FIC puo' arrivare come oggetto (la valuta e' {id, name,
// symbol}): disegnato com'e' dentro la pagina React si ferma con
// «Objects are not valid as a React child», ed e' esattamente il crash
// del 31/12/2026. Qui diventa testo, o niente.
export function testoVoceFic(valore) {
  if (valore == null || valore === "") return null;
  if (typeof valore === "string" || typeof valore === "number") return valore;
  if (typeof valore === "boolean") return valore ? "sì" : "no";
  if (typeof valore === "object") {
    const t = valore.name || valore.id || valore.value || valore.label || null;
    return t == null || typeof t === "object" ? null : String(t);
  }
  return null;
}
