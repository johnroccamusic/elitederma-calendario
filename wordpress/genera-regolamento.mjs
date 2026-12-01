// Compone la pagina «Regolamento di partecipazione» per il sito.
//
// PRENDE I PUNTI DAL FILE DEL CONTRATTO e non li ribatte: sono le
// clausole che le allieve sottoscrivono col modulo, e due versioni che
// si scostano di una parola vogliono dire che sul sito c'e' scritta una
// cosa e nel contratto un'altra. Una prova del foglio confronta i
// capoversi con l'impronta delle righe di modulo_iscrizione_testi.
//
// IL CAPITOLO NUOVO E' IL PUNTO 6, e la sua posizione e' stata decisa
// dal titolare in due passaggi, l'1/12/2026. Prima stava in coda, dopo
// legge applicabile e foro competente: scartato con la ragione giusta
// — «sa proprio di manomissione», perche' le clausole finali stanno in
// fondo a qualunque contratto e cio' che le segue sembra aggiunto dopo.
// Poi: «il punto 11 deve diventare il punto 6».
//
// QUINDI SEI PUNTI SCENDONO DI UN NUMERO, e la parte delicata non sono
// i titoli: SONO I RIMANDI DENTRO IL TESTO. Il regolamento si cita da
// se' — «salvo il servizio previsto al Punto 7», «ai sensi del Punto
// 6», «dai Punti 6 e 7», «il Punto 6, lett. g)» — e un rimando lasciato
// al numero di prima manda chi legge su una clausola che parla d'altro.
// Si rinumerano insieme, con una mappa sola (`spostato`), e il foglio
// stampa prima e dopo ogni rimando per farli ricontrollare a mano.
//
// E IL MODULO CHE SI FIRMA CITA I NUMERI: «Punto 11, lett. c): foro di
// Roma» nelle clausole degli artt. 1341-1342, «Punto 9» per la privacy,
// «Punto 10» per le immagini, «composto da 11 punti» e «(Punti da 1 a
// 11)» nelle spunte. Finche' quelle righe non seguono, il sito e il
// modulo contano i punti in due modi: e' una decisione del titolare,
// perche' cambia cio' che si firma, e chi ha gia' firmato tiene il suo
// testo congelato (contratto_firmato).
import { SEZIONI } from "/Users/johncobra/Documents/elitederma-calendario/src/iscrizione/contenuto.js";
import { writeFileSync } from "node:fs";

const regolamento = SEZIONI.find((s) => s.chiave === "regolamento");

// Il capitolo, parola per parola come l'ha riscritto il titolare
// l'1/12/2026 rimandando indietro il foglio: l'iscrizione «in occasione
// di una fiera o un evento» (prima diceva «a un corso», e sotto un
// titolo che parla di fiere si leggeva come se la regola generale
// valesse solo in fiera), gli sconti «non cedibili», «degli eventi e
// delle fiere», «la chiusura della manifestazione», e il listino «del
// corso o del prodotto».
//
// «§§» in testa a una riga vuol dire che quella riga e' il titolino
// della lettera e va in grassetto, com'e' sul foglio che ha mandato.
const PUNTO_NUOVO = {
  titolo: "– REGOLAMENTO ISCRIZIONE A FIERE ED EVENTI: CONDIZIONI PROMOZIONALI",
  punti: [
    "§§a) Formalizzazione dell’iscrizione.",
    "L’iscrizione a un corso Elitederma Academy in occasione di una fiera o un evento si considera formalizzata solo quando sono soddisfatte entrambe queste condizioni:",
    "• la consegna del modulo di iscrizione compilato e firmato;",
    "• il pagamento dell’anticipo di iscrizione.",
    "Finché non sono soddisfatte entrambe, il posto non è riservato e l’iscrizione non è considerata valida. Vedi anche il Punto 2, lett. a) e b).",
    "§§b) Recesso e rimborsi.",
    "Dopo il pagamento dell’anticipo, l’allievo/a può chiedere il rimborso entro 14 giorni; il termine decorre dalla conclusione del contratto, cioè da quando sono soddisfatte entrambe le condizioni della lett. a). Trascorsi i 14 giorni, l’anticipo non è più rimborsabile.",
    "Restano ferme le modalità, i tempi e le eccezioni del Punto 3, comprese le iscrizioni effettuate nei 15 giorni precedenti l’inizio del corso (Punto 3, lett. d)).",
    "§§c) Promozioni e sconti non cumulabili.",
    "Le promozioni e gli sconti sui corsi non sono cedibili e non sono cumulabili tra loro. Per ogni iscrizione si può applicare una sola agevolazione, anche quando ne esistono più di una nello stesso periodo.",
    "§§d) Sconti legati alle fiere.",
    "Gli sconti offerti in occasione degli eventi e delle fiere valgono al massimo fino a una settimana dopo la chiusura della manifestazione. La partecipazione al corso va confermata entro questo termine, con la consegna del modulo di iscrizione e il pagamento dell’anticipo secondo la lett. a).",
    "Dopo la scadenza lo sconto non si applica più.",
    "§§e) Sconti vinti durante le fiere.",
    "Gli sconti vinti durante la fiera, per esempio con estrazioni, giochi o concorsi, si applicano sul prezzo di listino del corso o del prodotto e non su prezzi già scontati o promozionali. Questo deriva direttamente dalla regola per cui gli sconti non sono cumulabili (lett. c)).",
  ],
};

// DOVE ENTRA: dopo il Punto 5, cioe' al sesto posto. Si conta dal
// titolo e non da un indice inchiodato: se il regolamento cresce, un
// 5 scritto a mano infilerebbe il capitolo in mezzo a un altro punto.
const DOPO = "PARTECIPAZIONE E FREQUENZA";
const dove = regolamento.blocchi.findIndex((b) => b.titolo.includes(DOPO)) + 1;
if (dove === 0) throw new Error(`non trovo il punto «${DOPO}»: il foglio non si compone a meta'`);

const NUOVO = dove + 1; // il numero del capitolo nuovo: 6
const spostato = (n) => (Number(n) >= NUOVO ? Number(n) + 1 : Number(n));

// I rimandi si rinumerano con la stessa mappa dei titoli. «Punti 6 e 7»
// va prima di «Punto 6», o la seconda regola lascerebbe indietro il
// secondo numero della coppia.
const rinumera = (t) =>
  t
    .replace(/Punti\s+(\d+)\s+e\s+(\d+)/g, (_, a, b) => `Punti ${spostato(a)} e ${spostato(b)}`)
    .replace(/Punto\s+(\d+)/g, (_, a) => `Punto ${spostato(a)}`);

const cambiati = [];
const vecchi = regolamento.blocchi;
const blocchi = [
  ...vecchi.slice(0, dove),
  { ...PUNTO_NUOVO, titolo: `PUNTO ${NUOVO} ${PUNTO_NUOVO.titolo}` },
  ...vecchi.slice(dove),
].map((b, i) => {
  const numero = i + 1;
  const titolo = b.titolo.replace(/^PUNTO\s+\d+/, `PUNTO ${numero}`);
  const punti = b.punti.map((p) => {
    const dopo = rinumera(p);
    if (dopo !== p) cambiati.push({ punto: titolo.split(" – ")[0], prima: p, dopo });
    return dopo;
  });
  return { titolo, punti };
});

const eVoce = (t) => /^\s*[•\-]/.test(t);
const eTitolino = (t) => t.startsWith("§§");
const pulisci = (t) => t.replace(/^§§/, "").replace(/^\s*[•\-]\s*/, "");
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
      continue;
    }
    if (inElenco) { html += "  </ul>\n"; inElenco = false; }
    if (eTitolino(p)) {
      html += `  <p class="lettera"><strong>${protetto(pulisci(p))}</strong></p>\n`;
      testo += `${pulisci(p)}\n\n`;
    } else {
      html += `  <p>${protetto(p)}</p>\n`;
      testo += `${p}\n\n`;
    }
  }
  if (inElenco) html += "  </ul>\n";
}

const TITOLO = "Regolamento di partecipazione";
const SOTTO = "Corsi Elitederma Academy — Elitederma S.r.l., Via Terni 90/a, 00182 Roma, P. IVA 16179891003";
const DATA = "Ultimo aggiornamento: 1° dicembre 2026";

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
  h2 { font-size: 18px; margin: 34px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #d9cdbb; }
  p { margin: 0 0 12px; }
  p.lettera { margin: 18px 0 8px; }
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

console.log(`il capitolo nuovo e' il PUNTO ${NUOVO}; punti in tutto: ${blocchi.length}`);
console.log("\n--- RIMANDI RINUMERATI (" + cambiati.length + ") ---");
for (const c of cambiati) {
  const estratto = (t) => (t.match(/.{0,55}Punt[oi] \d+.{0,45}/g) || []).join(" | ");
  console.log(`\n${c.punto}\n  prima: …${estratto(c.prima)}…\n  dopo:  …${estratto(c.dopo)}…`);
}
