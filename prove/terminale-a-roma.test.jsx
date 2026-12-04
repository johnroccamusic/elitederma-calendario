// IL POS FISICO A UNA MASTER CHE STA IN UNA CLASSE A ROMA. 04/12/2026.
//
// Il titolare: «mi devi attivare la modalità di pagamento POS sulle
// master quando stanno in un corso a Roma. Nelle altre località glielo
// lasci disattivato, ma se la master apre il suo POS perché sta in una
// classe a Roma, devi attivare il pagamento anche con il POS fisico».
//
// È il terzo caso della stessa regola — chi amministra (7/11), chi sta
// al banco di una fiera (7/11), e adesso Roma — e per lo stesso motivo:
// il terminale è un oggetto, e conta dove si trova.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CITTA_COL_TERMINALE, cittaNormalizzata, cittaHaIlTerminale, classeColTerminale,
} from "../src/pos/terminale.js";

const APP = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");

const MASTER = { tipo: "master", id: "m1", nome: "ELIA CITO" };
const ROMA = { id: "cd1", citta: "ROMA", data_inizio: "2026-12-04", data_fine: "2026-12-06" };
const MILANO = { id: "cd2", citta: "MILANO", data_inizio: "2026-12-04", data_fine: "2026-12-06" };

describe("la città", () => {
  it("si confronta normalizzata, perché in archivio non è scritta tutta uguale", () => {
    // ROMA è sempre «ROMA» (48 su 48), ma altre città no: «san severo»,
    // «Camaiore (LU)». Il confronto non può fidarsi di come è battuto.
    expect(cittaHaIlTerminale("ROMA")).toBe(true);
    expect(cittaHaIlTerminale("roma")).toBe(true);
    expect(cittaHaIlTerminale("  Roma ")).toBe(true);
    expect(cittaNormalizzata("  san   severo ")).toBe("SAN SEVERO");
  });

  it("e VELLETRI NON È ROMA", () => {
    // tre classi in archivio: è provincia di Roma, ma il terminale sta
    // in ufficio e a Velletri non ci arriva
    expect(cittaHaIlTerminale("VELLETRI")).toBe(false);
    expect(CITTA_COL_TERMINALE).toEqual(["ROMA"]);
  });

  it("le altre città non ce l'hanno, ed è metà della richiesta", () => {
    for (const c of ["MILANO", "NAPOLI", "BARI", "BOLOGNA", "CATANIA", "UDINE",
      "VERONA", "PESCARA", "FIRENZE", "CAGLIARI", "REGGIO CALABRIA"]) {
      expect(cittaHaIlTerminale(c), c).toBe(false);
    }
    expect(cittaHaIlTerminale("")).toBe(false);
    expect(cittaHaIlTerminale(null)).toBe(false);
  });
});

describe("chi lo prende", () => {
  it("una master che sta in una classe a Roma", () => {
    expect(classeColTerminale(MASTER, [ROMA])?.id).toBe("cd1");
    // e lo prende anche se fra le sue classi di adesso ce n'è un'altra
    // altrove: basta che una sia a Roma, perché il terminale è lì
    expect(classeColTerminale(MASTER, [MILANO, ROMA])?.id).toBe("cd1");
  });

  it("e NON lo prende la stessa master a Milano", () => {
    expect(classeColTerminale(MASTER, [MILANO])).toBe(null);
    expect(classeColTerminale(MASTER, [])).toBe(null);
    expect(classeColTerminale(MASTER, null)).toBe(null);
  });

  it("IL TRANELLO: per chi NON è una master l'elenco è TUTTO il calendario", () => {
    // `corsiEleggibiliPos` per un venditore sono tutte le classi della
    // finestra, e a Roma ce n'è quasi sempre una: senza il controllo sul
    // tipo, il terminale comparirebbe a qualunque venditore, sempre
    expect(classeColTerminale({ tipo: "venditore", id: "v1" }, [ROMA])).toBe(null);
    expect(classeColTerminale({ tipo: "utente", id: "u1" }, [ROMA])).toBe(null);
    expect(classeColTerminale(null, [ROMA])).toBe(null);
  });

  it("e un'assistente non ce l'ha: è quello che è stato chiesto", () => {
    // non costa niente — la carta una strada ce l'ha comunque, il QR,
    // che è l'unica che il pagamento lo PROVA. Aprirla a lei è una
    // decisione del titolare, non una casella da allargare
    expect(classeColTerminale({ tipo: "assistente", id: "a1" }, [ROMA])).toBe(null);
  });

  it("una classe senza città non apre niente", () => {
    expect(classeColTerminale(MASTER, [{ id: "x", citta: null }])).toBe(null);
    expect(classeColTerminale(MASTER, [null, undefined])).toBe(null);
  });
});

describe("le guardie", () => {
  it("il POS legge la regola, e i due casi di prima restano", () => {
    expect(APP).toContain("const classeARoma = classeColTerminale(operatore, corsiEleggibiliPos);");
    expect(APP).toContain("const terminaleFisicoDisponibile = chiAmministra || !!preselezioneFiera || !!classeARoma;");
  });

  it("«in quale classe sta adesso» è la nozione che il POS ha già", () => {
    // due idee di questa cosa direbbero due cose sullo stesso banco: la
    // tendina del corso una classe, il terminale un'altra
    const riga = APP.match(/const classeARoma = classeColTerminale\(([^)]*)\)/);
    expect(riga[1]).toBe("operatore, corsiEleggibiliPos");
  });

  it("e la lista delle città NON è scritta dentro App.jsx", () => {
    // sta accanto alla regola, in un posto solo: una seconda copia un
    // giorno aprirebbe il terminale in una città e non nell'altra
    const senzaCommenti = APP.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    expect(senzaCommenti).not.toMatch(/CITTA_COL_TERMINALE\s*=/);
    expect(senzaCommenti).not.toMatch(/citta[^\n]*===\s*"ROMA"/);
  });

  it("la riga che spiega si scrive solo alla master, e solo dove serve", () => {
    expect(APP).toContain("{classeARoma && !chiAmministra && !preselezioneFiera && (");
    expect(APP).toContain("data-terminale-perche");
  });
});

// ─────────────────────────────────────────────────────────────────────
// IL BANCO APERTO PER DAVVERO.
//
// La regola può essere giusta e il tasto non comparire per un filo
// staccato in mezzo: il POS ricava le sue classi da `corsiEleggibiliPos`,
// che per una master passa da `edizioniDellaMaster` e dalle righe dei
// docenti chieste con una query sua.
import React from "react";
import { PaginaPOS } from "../src/App.jsx";
import { monta } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const oggi = new Date().toISOString().slice(0, 10);
const PRODOTTO = { id: "p1", nome: "Pigmento", prezzo_vendita: 30, quantita: 10, tipo_prodotto: "semplice", attivo: true, aliquota_iva_vendita: 22 };
const ELIA = { id: "m-elia", nome: "ELIA CITO" };
const classe = (citta) => ({
  id: "cd-" + citta, corso_id: "c1", master_id: ELIA.id, citta,
  data_inizio: oggi, data_fine: oggi,
});

async function banco(citta) {
  rispondiCon({ "/auth/v1/user": { id: "u1", email: "x@y.it" }, "/corsi_date_docenti": [] });
  return monta(
    <PaginaPOS
      prodottiShop={[PRODOTTO]} categorieProdotti={[]} prodottiCategorie={[]} prodottiImmagini={[]}
      venditeShop={[]} corsiDate={[classe(citta)]} corsi={[{ id: "c1", nome: "PMU BASE" }]}
      location={[]} iscritti={[]} coupon={[]} bundleComponenti={[]}
      master={[ELIA]} assistente={[]} ricarica={() => {}} onBack={() => {}}
      utenteLoggato={{ id: "u1", nome: ELIA.nome, masterId: ELIA.id, permessi: ["pos"] }}
      venditoreLoggato={null} targetVenditeProdotti={[]} ruoloUtente="user"
    />
  );
}

describe("il banco di una master", () => {
  it("A ROMA il tasto «POS fisico» c'è, e dice perché", async () => {
    const p = await banco("ROMA");
    expect(p.testo()).toContain("POS fisico");
    expect(p.nodo.querySelector("[data-terminale-perche]")).toBeTruthy();
    expect(p.nodo.querySelector("[data-terminale-perche]").textContent).toContain("ROMA");
  });

  it("A MILANO non c'è, e non c'è nemmeno la riga che lo spiega", async () => {
    const p = await banco("MILANO");
    expect(p.testo()).not.toContain("POS fisico");
    expect(p.nodo.querySelector("[data-terminale-perche]")).toBe(null);
    // e la carta una strada ce l'ha comunque: il QR
    expect(p.testo()).toContain("Stripe");
  });

  it("e a Roma restano tutti e quattro i tasti, non tre", async () => {
    const p = await banco("ROMA");
    for (const t of ["Stripe", "POS fisico", "Contanti", "Buono Amazon"]) {
      expect(p.testo(), t).toContain(t);
    }
  });
});
