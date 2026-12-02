// TUTTI I CODICI, AL BANCO DI CHI AMMINISTRA (02/12/2026).
//
// Il titolare: «tutti i codici devono essere visibili e applicabili sul
// POS di quelli dell'amministrazione, come adesso succede per need30,
// perché in quel modo se una rivenditrice chiama telefonicamente
// Stefano per fare un ordine telefonico, Stefano, o io, o Raf, possono
// applicare lo sconto al loro carrello per far risultare al rivenditore
// quella serie di prodotti».
//
// Prima la tendina mostrava i soli codici senza padrone — uno. Gli altri
// quarantadue si potevano applicare SOLO sapendone la sigla a memoria e
// battendola nel campo del codice extra.
//
// Si guardano due cose: la regola che decide famiglia e ordine (pura, e
// l'ordine dei controlli è il punto in cui si sbaglia in silenzio), e la
// pagina vera montata e la tendina scelta per davvero.
import { describe, it, expect } from "vitest";
import React from "react";
import {
  PaginaPOS, FAMIGLIE_CODICE_BANCO, famigliaCodiceBanco, codiciDaScegliereAlBanco,
} from "../src/App.jsx";
import { rispondiCon } from "./preparazione.js";
import { monta, scegli } from "./aiuto.js";
import fs from "node:fs";
import path from "node:path";

const OGGI = new Date().toISOString().slice(0, 10);
const fraGiorni = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

const CORSO = { id: "co1", nome: "NEEDLING" };
const SEDE = { id: "lo1", nome: "MILANO" };
const CORSO_DATA = {
  id: "cd1", corso_id: "co1", location_id: "lo1", master_id: "m1",
  data_inizio: OGGI, data_fine: OGGI, citta: "MILANO",
};
const MASTER = [{ id: "m1", nome: "TOMMASO GIUMBINI" }, { id: "m2", nome: "ANGELICA BURELLI" }];

// uno per famiglia, più una bozza e due fuori finestra: sono i casi
// veri dell'archivio del 02/12/2026
const COUPON = [
  { id: "cp1", codice: "need30", valore: "30.00", tipo_sconto: "percent", ambito: "categorie",
    stato: "attivo", master_id: null, corsi_date_id: null, categorie_ids: [64],
    descrizione: "CODICE SCONTO PRODOTTI NEEDLING" },
  { id: "cp2", codice: "tg997u", valore: "4.38", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: "m1", corsi_date_id: null, descrizione: "Referral — TOMMASO GIUMBINI" },
  { id: "cp3", codice: "aby966", valore: "4.38", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: "m2", corsi_date_id: null, descrizione: "Referral — ANGELICA BURELLI" },
  { id: "cp4", codice: "ms468k", valore: "12.30", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: "m2", corsi_date_id: null, serie_regole: "acquisto_master",
    descrizione: "Acquisti master — ANGELICA BURELLI" },
  { id: "cp5", codice: "tg27g9", valore: "4.88", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: "m1", corsi_date_id: "cd1", serie_regole: "needling",
    valido_fino_a: fraGiorni(5), descrizione: "Referral automatico — TOMMASO GIUMBINI" },
  // fuori: una bozza non è nata, uno è scaduto, uno non è ancora partito
  { id: "cp6", codice: "e10", valore: "10.00", tipo_sconto: "percent", ambito: "tutto",
    stato: "bozza", master_id: null, corsi_date_id: null, descrizione: "World Albania" },
  { id: "cp7", codice: "black26", valore: "20.00", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: null, corsi_date_id: null, valido_fino_a: fraGiorni(-1) },
  { id: "cp8", codice: "natale26", valore: "15.00", tipo_sconto: "percent", ambito: "tutto",
    stato: "attivo", master_id: null, corsi_date_id: null, valido_da: fraGiorni(3) },
];

async function apriBanco(ruoloUtente) {
  rispondiCon({});
  return monta(
    <PaginaPOS
      prodottiShop={[]} categorieProdotti={[]} prodottiCategorie={[]} prodottiImmagini={[]}
      venditeShop={[]} corsiDate={[CORSO_DATA]} corsi={[CORSO]} location={[SEDE]}
      iscritti={[]} coupon={COUPON} bundleComponenti={[]} master={MASTER}
      ricarica={() => {}} onBack={() => {}} utenteLoggato={null} venditoreLoggato={null}
      targetVenditeProdotti={[]} ruoloUtente={ruoloUtente}
    />,
  );
}

const tendinaCodici = (p) => p.tendine()
  .find((x) => [...x.options].some((o) => o.value === "need30"));

describe("la famiglia di un codice", () => {
  it("un codice d'aula resta un codice d'aula, anche se porta un master", () => {
    // È IL PUNTO IN CUI SI SBAGLIA IN SILENZIO: il codice di una classe
    // porta ANCHE il master_id di chi la tiene, quindi guardare prima il
    // master farebbe sparire tutta la famiglia dei codici d'aula dentro
    // i referral — lo sconto di una classe offerto come referral.
    expect(famigliaCodiceBanco({ master_id: "m1", corsi_date_id: "cd1" })).toBe("aula");
    expect(famigliaCodiceBanco({ master_id: "m1", corsi_date_id: null })).toBe("referral");
    expect(famigliaCodiceBanco({ master_id: null, corsi_date_id: null })).toBe("tutti");
  });

  it("l'acquisto personale viene prima di tutto", () => {
    // ha master_id e serie propria: se vincesse il master sarebbe un
    // referral, e applicarlo vuol dire un'altra cosa sui suoi punti
    expect(famigliaCodiceBanco({ master_id: "m1", serie_regole: "acquisto_master" })).toBe("acquisto");
  });

  it("senza coupon non inventa niente", () => {
    expect(codiciDaScegliereAlBanco(null, OGGI)).toEqual([]);
    expect(famigliaCodiceBanco(null)).toBe("tutti");
  });
});

describe("quali codici si scelgono", () => {
  const scelti = codiciDaScegliereAlBanco(COUPON, OGGI);
  const sigle = scelti.map((c) => c.codice);

  it("tutti gli attivi dentro la loro finestra, di qualunque famiglia", () => {
    expect(sigle).toContain("need30");
    expect(sigle).toContain("tg997u");   // referral di una master
    expect(sigle).toContain("ms468k");   // acquisto personale
    expect(sigle).toContain("tg27g9");   // codice d'aula
    expect(scelti).toHaveLength(5);
  });

  it("una bozza no: è un codice che non è ancora nato", () => {
    expect(sigle).not.toContain("e10");
  });

  it("e nemmeno uno scaduto o uno che non è ancora partito", () => {
    expect(sigle).not.toContain("black26");
    expect(sigle).not.toContain("natale26");
  });

  it("in fila per famiglia, e dentro la famiglia per chi ce l'ha", () => {
    expect(scelti.map((c) => c.famiglia)).toEqual(["tutti", "aula", "referral", "referral", "acquisto"]);
    // i diciassette referral scontano tutti la stessa percentuale: senza
    // l'ordine per descrizione sarebbero righe indistinguibili
    expect(sigle.slice(2, 4)).toEqual(["aby966", "tg997u"]);
  });
});

describe("la tendina al banco", () => {
  it("chi amministra legge le famiglie, non un rullo di sigle", async () => {
    const p = await apriBanco("amministratore");
    const tendina = tendinaCodici(p);
    expect(tendina).toBeTruthy();
    // i gruppi sono quelli che hanno davvero delle righe, nell'ordine
    // dichiarato: una famiglia vuota non si disegna — qui manca quella
    // dei rivenditori, che in questo archivio non ha codici
    const gruppi = [...tendina.querySelectorAll("optgroup")].map((g) => g.label);
    const presenti = new Set(codiciDaScegliereAlBanco(COUPON, OGGI).map((c) => c.famiglia));
    expect(gruppi).toEqual(FAMIGLIE_CODICE_BANCO.filter((f) => presenti.has(f.chiave)).map((f) => f.titolo));
    const voci = [...tendina.options].map((o) => o.textContent).join(" | ");
    // un referral si riconosce dal nome della master, non dalla sigla
    expect(voci).toContain("TG997U · −4,38% · Referral — TOMMASO GIUMBINI");
    // un codice d'aula si riconosce dalla CLASSE: due edizioni dello
    // stesso corso hanno la stessa descrizione addosso
    expect(voci).toContain("TG27G9 · −4,88% · NEEDLING · Milano");
    // e quanto dura, perché al telefono si promette prima
    expect(voci).toContain("fino al");
    // quello che non vale su tutto continua a dirlo
    expect(voci).toContain("NEED30 · −30%");
    expect(voci).toContain("solo su certi prodotti");
  });

  it("la bozza e lo scaduto non compaiono nemmeno in pagina", async () => {
    const p = await apriBanco("amministratore");
    const voci = [...tendinaCodici(p).options].map((o) => o.textContent).join(" | ");
    expect(voci).not.toContain("E10");
    expect(voci).not.toContain("BLACK26");
    expect(voci).not.toContain("NATALE26");
  });

  it("scelto il codice di una master, dice a chi vanno i punti", async () => {
    // non è un dettaglio tecnico: `v_punti_master_righe`, quando
    // l'operatore non è una master, attribuisce la vendita leggendo il
    // master_id del codice. Applicando TG997U dall'ufficio i punti
    // diventano di Tommaso, e chi scegli deve saperlo.
    const p = await apriBanco("amministratore");
    await scegli(tendinaCodici(p), "tg997u");
    const riga = p.nodo.querySelector("[data-punti-del-codice]");
    expect(riga).toBeTruthy();
    expect(riga.textContent).toContain("Tommaso Giumbini");
  });

  it("e un codice di acquisto personale lo dice per quello che è", async () => {
    const p = await apriBanco("amministratore");
    await scegli(tendinaCodici(p), "ms468k");
    const riga = p.nodo.querySelector("[data-punti-del-codice]");
    expect(riga.textContent).toContain("compra per sé");
    expect(riga.textContent).toContain("Angelica Burelli");
  });

  it("su un codice che non è di nessuno non c'è niente da dire", async () => {
    const p = await apriBanco("amministratore");
    await scegli(tendinaCodici(p), "need30");
    expect(p.nodo.querySelector("[data-punti-del-codice]")).toBeFalsy();
  });

  it("al banco di una master la tendina non c'è: resta la sua strada", async () => {
    // il codice di un'altra master non si scegli da qui. Lei ha le sue
    // voci in «Opzioni di vendita» — referral, acquisto personale, i
    // suoi codici ristretti — e il campo del codice extra.
    const p = await apriBanco("user");
    expect(tendinaCodici(p)).toBeFalsy();
    expect(p.testo()).toContain("Codice sconto extra");
  });
});

describe("la guardia che rilegge il codice", () => {
  it("la tendina non torna ai soli codici senza padrone", () => {
    const sorgente = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");
    // è la condizione di prima: se qualcuno la rimette, i quarantadue
    // codici delle master e delle classi tornano invisibili e nessuno se
    // ne accorge — il componente mostrerebbe fedelmente quello che gli
    // arriva. Una prova che monta la pagina questo non lo vedrebbe.
    expect(sorgente).not.toContain('c.codice && !c.master_id && !c.corsi_date_id && c.stato === "attivo"');
    expect(sorgente).toContain("codiciDaScegliereAlBanco(coupon, dataOggiStr())");
  });
});
