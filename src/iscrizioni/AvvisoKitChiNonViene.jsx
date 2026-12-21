// L'avviso per chi prepara i pacchi (21/12/2026, chiesto dal titolare:
// «bisogna segnalare a Raf in logistica che c'e' un kit che non va
// preparato», e «se il pacco e' stato spedito, quel kit deve rientrare a
// prescindere»).
//
// Sta sulla riga del corso in Spedizioni corsi e dentro il pannello della
// preparazione: e' li' che Raf guarda, e un avviso che vive in un'altra
// pagina e' un avviso che non si legge.
//
// Tre frasi, perche' sono tre gesti diversi:
//   pacco non ancora preparato  quel kit non si prepara (e' gia' fuori dal conto)
//   pacco preparato, non partito quel kit si toglie dalla scatola
//   pacco partito                quel kit deve rientrare, intero
import React from "react";
import { fontBody } from "../ui/stile.js";

const ROSSO = "#B3261E";
const ARANCIO = "#B45309";

function elenco(voci) {
  return voci.map((v) => `${v.nome || "?"} (${v.pacchetto}${v.motivo === "spostata" ? ", spostata a un'altra data" : ", non verrà"})`).join(" · ");
}

export default function AvvisoKitChiNonViene({ avviso, preparato = false, partito = false, rientroChiuso = false, compatto = false }) {
  const nonPreparare = partito ? [] : (avviso?.daNonPreparare || []);
  const rientrare = rientroChiuso ? [] : (avviso?.daFarRientrare || []);
  if (nonPreparare.length === 0 && rientrare.length === 0) return null;
  const riga = (colore, sfondo, testo, chiave) => (
    <div key={chiave} data-avviso-kit={chiave} style={{
      ...fontBody, fontSize: compatto ? 12 : 13, fontWeight: 700, color: colore, background: sfondo,
      border: `1px solid ${colore}44`, borderRadius: 12, padding: compatto ? "6px 10px" : "9px 12px",
      lineHeight: 1.4, marginTop: 8,
    }}>{testo}</div>
  );
  return (
    <div>
      {nonPreparare.length > 0 && riga(ROSSO, "#FBE9E7",
        preparato
          ? `${nonPreparare.length === 1 ? "Un kit è" : `${nonPreparare.length} kit sono`} già nella scatola ma non deve partire: toglilo e rimettilo a scaffale — ${elenco(nonPreparare)}`
          : `${nonPreparare.length === 1 ? "Un kit non va preparato" : `${nonPreparare.length} kit non vanno preparati`}: ${elenco(nonPreparare)}`,
        "non-preparare")}
      {rientrare.length > 0 && riga(ARANCIO, "#FEF3E2",
        `${rientrare.length === 1 ? "Un kit deve rientrare" : `${rientrare.length} kit devono rientrare`} intero, il pacco era già partito: ${elenco(rientrare)}`,
        "rientrare")}
    </div>
  );
}
