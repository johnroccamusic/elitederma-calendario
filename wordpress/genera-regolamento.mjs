// Compone la pagina «Regolamento di partecipazione» per il sito.
//
// PRENDE I PUNTI DAL FILE DEL CONTRATTO e non li riscrive: sono le
// clausole che le allieve sottoscrivono col modulo, e due versioni che
// si scostano di una parola vogliono dire che sul sito c'e' scritta una
// cosa e nel contratto un'altra.
//
// IL CAPITOLO NUOVO E' IL PUNTO 11, dettato dal titolare l'1/12/2026, e
// IL FORO SCENDE AL 12. Il primo giro l'aveva messo in coda, dopo legge
// applicabile e foro competente: il titolare l'ha scartato con la
// ragione giusta — «sa proprio di manomissione». Le clausole finali
// stanno in fondo in qualunque contratto, e qualcosa aggiunto DOPO di
// loro si legge come un'aggiunta fatta a posteriori.
//
// RINUMERARE COSTA UNA COSA, E VA SAPUTA: il modulo che si firma cita i
// numeri — «Punto 11, lett. c): foro di Roma» nelle clausole degli
// artt. 1341-1342, «composto da 11 punti» e «(Punti da 1 a 11)» nelle
// spunte. Finche' quelle tre righe non seguono, il sito dice 12 punti e
// il modulo 11: e' una decisione del titolare, perche' cambia cio' che
// si firma. Nessun capoverso del testo rimanda al Punto 11 (verificato:
// i rimandi interni sono ai Punti 1-9), quindi dentro il regolamento
// non si rompe nessun riferimento.
import { SEZIONI } from "/Users/johncobra/Documents/elitederma-calendario/src/iscrizione/contenuto.js";
import { writeFileSync } from "node:fs";

const regolamento = SEZIONI.find((s) => s.chiave === "regolamento");

const PUNTO_11 = {
  titolo: "PUNTO 11 – REGOLAMENTO ISCRIZIONE A FIERE ED EVENTI: CONDIZIONI PROMOZIONALI",
  punti: [
    "a) Formalizzazione dell’iscrizione. L’iscrizione a un corso Elitederma Academy si considera formalizzata solo quando sono soddisfatte entrambe queste condizioni:",
    "• la consegna del modulo di iscrizione compilato e firmato;",
    "• il pagamento dell’anticipo di iscrizione.",
    "Finché non sono soddisfatte entrambe, il posto non è riservato e l’iscrizione non è considerata valida. Vedi anche il Punto 2, lett. a) e b).",
    "b) Recesso e rimborsi. Dopo il pagamento dell’anticipo, l’allievo/a può chiedere il rimborso entro 14 giorni; il termine decorre dalla conclusione del contratto, cioè da quando sono soddisfatte entrambe le condizioni della lett. a). Trascorsi i 14 giorni, l’anticipo non è più rimborsabile. Restano ferme le modalità, i tempi e le eccezioni del Punto 3, comprese le iscrizioni effettuate nei 15 giorni precedenti l’inizio del corso (Punto 3, lett. d)).",
    "c) Promozioni e sconti non cumulabili. Le promozioni e gli sconti sui corsi non sono cumulabili tra loro. Per ogni iscrizione si può applicare una sola agevolazione, anche quando ne esistono più di una nello stesso periodo.",
    "d) Sconti legati alle fiere. Gli sconti offerti in occasione delle fiere valgono al massimo fino a una settimana dopo la chiusura della fiera. La partecipazione al corso va confermata entro questo termine, con la consegna del modulo di iscrizione e il pagamento dell’anticipo secondo la lett. a). Dopo la scadenza lo sconto non si applica più.",
    "e) Sconti vinti durante le fiere. Gli sconti vinti durante la fiera, per esempio con estrazioni, giochi o concorsi, si applicano sul prezzo di listino del corso e non su prezzi già scontati o promozionali. Questo deriva direttamente dalla regola per cui gli sconti non sono cumulabili (lett. c)).",
  ],
};

// Il capitolo nuovo entra PRIMA delle clausole finali, e il titolo di
// quelle finali si riscrive con il numero dopo. Si riconoscono dal
// titolo e non dalla posizione: se un giorno il regolamento cresce, un
// indice inchiodato infilerebbe le promozioni in mezzo a un altro punto.
const iForo = regolamento.blocchi.findIndex((b) => /FORO COMPETENTE/.test(b.titolo));
if (iForo === -1) throw new Error("non trovo il punto della legge applicabile: il foglio non si compone a meta'");
const foro = { ...regolamento.blocchi[iForo], titolo: regolamento.blocchi[iForo].titolo.replace(/^PUNTO 11/, "PUNTO 12") };
const blocchi = [...regolamento.blocchi.slice(0, iForo), PUNTO_11, foro];

// Una riga che comincia con un trattino o un pallino e' una voce di
// elenco dentro la lettera che la precede, non un capoverso suo: sul
// foglio sta rientrata, e appiattirla fa perdere di vista a cosa
// appartiene.
const eVoce = (t) => /^\s*[•\-]/.test(t);
const pulisci = (t) => t.replace(/^\s*[•\-]\s*/, "");
const protetto = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let html = "";
let testo = "";
for (const b of blocchi) {
  html += `  <h2>${protetto(b.titolo)}</h2>\n`;
  testo += `\n${b.titolo}\n\n`;
  let inElenco = false;
  for (const p of b.punti) {
    if (eVoce(p)) {
      if (!inElenco) { html += "  <ul>\n"; inElenco = true; }
      html += `    <li>${protetto(pulisci(p))}</li>\n`;
      testo += `  • ${pulisci(p)}\n`;
    } else {
      if (inElenco) { html += "  </ul>\n"; inElenco = false; }
      html += `  <p>${protetto(p)}</p>\n`;
      testo += `${p}\n\n`;
    }
  }
  if (inElenco) html += "  </ul>\n";
}

const TITOLO = "Regolamento di partecipazione";
const SOTTO = "Corsi Elitederma Academy — Elitederma S.r.l., Via Terni 90/a, 00182 Roma, P. IVA 16179891003";
const DATA = "Ultimo aggiornamento: 1° dicembre 2026";

// Il foglio da aprire e copiare: stili inline, nessun file accanto, e i
// caratteri dichiarati — senza charset gli accenti arrivano storti
// nell'editor di WordPress.
const pagina = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${TITOLO} — Elitederma</title>
<style>
  body { max-width: 820px; margin: 0 auto; padding: 32px 20px 80px; font-family: Georgia, "Times New Roman", serif; font-size: 17px; line-height: 1.6; color: #1b1b1b; }
  h1 { font-size: 30px; margin: 0 0 6px; }
  .sotto, .data { font-size: 14px; color: #5a5a5a; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 34px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #d9cdbb; text-transform: none; }
  p { margin: 0 0 12px; }
  ul { margin: 0 0 12px; padding-left: 26px; }
  li { margin: 0 0 6px; }
  hr { border: 0; border-top: 2px solid #d1a570; margin: 18px 0 10px; }
</style>
</head>
<body>
  <h1>${TITOLO}</h1>
  <p class="sotto">${SOTTO}</p>
  <p class="data">${DATA}</p>
  <hr />
${html}</body>
</html>
`;

const base = "/Users/johncobra/Documents/elitederma-calendario/wordpress/";
writeFileSync(`${base}regolamento-di-partecipazione.html`, pagina);
writeFileSync(`${base}regolamento-di-partecipazione.txt`, `${TITOLO}\n${SOTTO}\n${DATA}\n${testo}`);

console.log("punti:", blocchi.length);
console.log("capoversi:", blocchi.reduce((n, b) => n + b.punti.length, 0));
console.log("peso html:", pagina.length, "peso testo:", testo.length);
