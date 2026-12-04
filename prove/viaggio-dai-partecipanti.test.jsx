// IL VIAGGIO È DI UNA PERSONA, E LO STATO DEL CORSO SI CALCOLA.
// 04/12/2026.
//
// Il titolare: «lo stato del viaggio di un corso è salvato in più punti
// che non coincidono, e chi legge i dati dal database vede informazioni
// sbagliate».
//
// Misurato: su 140 classi `viaggio_stato` è valorizzato su tutte e 140
// — è la colonna che la schermata scrive — mentre `viaggio_prenotato`
// dice «true» su SETTE, e sei di quei sette hanno `viaggio_stato =
// 'non_occorre'`: si contraddicono da soli.
import React from "react";
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  statoDiRiga, partecipantiViaggio, statoViaggioCorso, viaggioDiChiGuarda, STATI_VIAGGIO,
} from "../src/corsi/viaggio.js";

const MIGRAZIONE = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations",
  "20261204160000_il_viaggio_si_calcola_dai_partecipanti.sql"), "utf8");
const APP = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");
const REGOLE = fs.readFileSync(path.join(process.cwd(), "src", "corsi", "viaggio.js"), "utf8");

const CORSO = { id: "cd1", master_id: "m1", viaggio_stato: "si", viaggio_file: ["b.pdf"], note_viaggio: "volo 7:40" };

describe("lo stato di un partecipante", () => {
  it("è quello scritto, e il vuoto vale «da prenotare» come a schermo", () => {
    // `VIAGGIO_STATI[stato || "no"]`: se qui valesse altro, il calcolo
    // direbbe una cosa e il pallino un'altra
    expect(statoDiRiga({ viaggio_stato: "si" })).toBe("si");
    expect(statoDiRiga({ viaggio_stato: "non_occorre" })).toBe("non_occorre");
    expect(statoDiRiga({ viaggio_stato: null })).toBe("no");
    expect(statoDiRiga({ viaggio_stato: "" })).toBe("no");
    expect(statoDiRiga({})).toBe("no");
    expect(statoDiRiga({ viaggio_stato: "chissà" })).toBe("no");
    expect(STATI_VIAGGIO).toEqual(["no", "si", "non_occorre"]);
  });
});

describe("i partecipanti", () => {
  it("IL MASTER È LA RIGA DELLA CLASSE: non ha una riga sua", () => {
    // è il motivo per cui lo stato del corso non poteva che divergere
    const p = partecipantiViaggio(CORSO, []);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ origine: "corsi_date", ruolo: "master", personaId: "m1", stato: "si" });
    expect(p[0].file).toEqual(["b.pdf"]);
  });

  it("e gli altri sono le righe di corsi_date_docenti di QUELLA classe", () => {
    const docenti = [
      { id: "d1", corso_data_id: "cd1", tipo: "assistente", persona_id: "a1", viaggio_stato: "no" },
      { id: "d2", corso_data_id: "ALTRA", tipo: "leva", persona_id: "l9", viaggio_stato: "si" },
    ];
    const p = partecipantiViaggio(CORSO, docenti);
    expect(p.map((x) => x.rigaId)).toEqual(["cd1", "d1"]);
  });
});

describe("lo stato del corso si CALCOLA", () => {
  const con = (statoMaster, statiDocenti) => statoViaggioCorso(
    { ...CORSO, viaggio_stato: statoMaster, viaggio_file: [] },
    statiDocenti.map((s, i) => ({ id: `d${i}`, corso_data_id: "cd1", tipo: "assistente", persona_id: `a${i}`, viaggio_stato: s })),
  );

  it("non occorre: a nessuno serve il viaggio", () => {
    expect(con("non_occorre", []).stato).toBe("non_occorre");
    expect(con("non_occorre", ["non_occorre", "non_occorre"]).stato).toBe("non_occorre");
  });

  it("completo: a qualcuno serve, e tutti quelli a cui serve l'hanno prenotato", () => {
    expect(con("si", []).stato).toBe("completo");
    expect(con("si", ["si"]).stato).toBe("completo");
    // chi è in sede non impedisce il completo: non gli serve
    expect(con("si", ["non_occorre"]).stato).toBe("completo");
    expect(con("non_occorre", ["si"]).stato).toBe("completo");
  });

  it("da prenotare: ne manca almeno uno, e basta uno", () => {
    expect(con("no", []).stato).toBe("da_prenotare");
    expect(con("si", ["no"]).stato).toBe("da_prenotare");
    expect(con("non_occorre", ["si", "no"]).stato).toBe("da_prenotare");
    // il caso che il vecchio salvataggio sbagliava: il master è a posto,
    // l'assistente no, e il corso NON è completo
    expect(con("si", ["si", "no", "non_occorre"]).stato).toBe("da_prenotare");
  });

  it("e «non occorre» non si confonde con «completo»", () => {
    // un corso dove nessuno viaggia e uno dove i biglietti sono stati
    // comprati sono due fatti diversi, e chi compra i biglietti deve
    // distinguerli
    expect(con("non_occorre", []).stato).not.toBe(con("si", []).stato);
  });

  it("e i conti tornano con i partecipanti", () => {
    const r = con("si", ["no", "non_occorre"]);
    expect(r).toMatchObject({ partecipanti: 3, inViaggio: 2, prenotati: 1, daPrenotare: 1 });
  });
});

describe("il viaggio di chi guarda", () => {
  const DOCENTI = [
    { id: "d1", corso_data_id: "cd1", tipo: "assistente", persona_id: "a1", viaggio_stato: "no", viaggio_file: [] },
    { id: "d2", corso_data_id: "cd1", tipo: "master", persona_id: "m2", viaggio_stato: "si", viaggio_file: ["suo.pdf"] },
  ];

  it("UN'ASSISTENTE VEDE I SUOI, non i biglietti della master", () => {
    // leggendo `corsoData.viaggio_file` vedeva quelli della master:
    // documenti di qualcun altro, mostrati con sicurezza
    const v = viaggioDiChiGuarda(CORSO, DOCENTI, { assistenteId: "a1" });
    expect(v.rigaId).toBe("d1");
    expect(v.stato).toBe("no");
    expect(v.file).toEqual([]);
  });

  it("UNA SECONDA MASTER vede i suoi, non quelli della titolare", () => {
    const v = viaggioDiChiGuarda(CORSO, DOCENTI, { masterId: "m2" });
    expect(v.rigaId).toBe("d2");
    expect(v.file).toEqual(["suo.pdf"]);
  });

  it("e il master TITOLARE resta sulla riga della classe, che è la sua", () => {
    const v = viaggioDiChiGuarda(CORSO, DOCENTI, { masterId: "m1" });
    expect(v.origine).toBe("corsi_date");
    expect(v.file).toEqual(["b.pdf"]);
  });

  it("chi non è di quella classe ricade sulla riga della classe", () => {
    expect(viaggioDiChiGuarda(CORSO, DOCENTI, { masterId: "sconosciuta" }).origine).toBe("corsi_date");
    expect(viaggioDiChiGuarda(CORSO, [], {}).origine).toBe("corsi_date");
  });
});

describe("le guardie", () => {
  it("NESSUNO SCRIVE PIÙ LE COLONNE DEPRECATE", () => {
    // sono il duplicato che ha fatto divergere tutto: il giorno che
    // qualcuno le riscrive, lo stato torna a essere salvato in due posti
    for (const c of ["viaggio_prenotato", "viaggio_assistente_prenotato", "viaggio_assistente_file"]) {
      expect(APP, `src/App.jsx nomina ${c}`).not.toContain(c);
    }
  });

  it("la schermata del corso scrive ancora viaggio_stato, dove la scriveva", () => {
    // «non cambiare l'aspetto della schermata»: le due celle restano
    // quelle, una sulla riga del master e una su quella dei docenti
    expect(APP).toContain('cellaViaggio("corsi_date", cd, "viaggio_stato", "viaggio_file")');
    expect(APP).toContain('cellaViaggio("corsi_date_docenti", riga, "viaggio_stato", "viaggio_file")');
  });

  it("la scheda della dashboard legge il viaggio di CHI GUARDA", () => {
    expect(APP).toContain("viaggioDiChiGuarda(cd, corsiDateDocenti, { assistenteId })");
    expect(APP).toContain("viaggioDiChiGuarda(cd, corsiDateDocenti, { masterId: masterSelId })");
    // e non più la riga della classe
    expect(APP).not.toContain("const biglietti = corsoData.viaggio_file || [];");
  });

  it("LA REGOLA DEL DATABASE E QUELLA DELL'APP DICONO LA STESSA COSA", () => {
    // sono due copie — una in SQL per chi legge il database, una in JS
    // per la schermata — e a tenerle oneste c'è solo questa prova
    expect(MIGRAZIONE).toContain("v_viaggio_corsi");
    expect(MIGRAZIONE).toContain("'non_occorre'");
    expect(MIGRAZIONE).toContain("'completo'");
    expect(MIGRAZIONE).toContain("'da_prenotare'");
    // nessuno in viaggio -> non occorre
    expect(MIGRAZIONE).toMatch(/filter \(where p\.viaggio_stato <> 'non_occorre'\) = 0 then 'non_occorre'/);
    // nessuno da prenotare -> completo
    expect(MIGRAZIONE).toMatch(/filter \(where p\.viaggio_stato = 'no'\) = 0 then 'completo'/);
    // le stesse tre condizioni, nello stesso ordine, di qua
    expect(REGOLE).toContain('inViaggio.length === 0 ? "non_occorre"');
    expect(REGOLE).toContain('daPrenotare.length === 0 ? "completo" : "da_prenotare"');
  });

  it("e il ripiego sul valore mancante è lo stesso nei due posti", () => {
    expect(MIGRAZIONE).toContain("coalesce(nullif(cd.viaggio_stato, ''), 'no')");
    expect(REGOLE).toContain('return STATI_VIAGGIO.includes(s) ? s : "no";');
  });

  it("le colonne deprecate restano, con scritto che sono deprecate", () => {
    // non si cancellano: sette righe sono la traccia di com'era prima.
    // Ma una colonna che sembra viva e non lo è ha già fatto danni qui.
    expect(MIGRAZIONE).not.toMatch(/drop column/i);
    for (const c of ["corsi_date.viaggio_prenotato", "corsi_date.viaggio_assistente_prenotato",
      "corsi_date.viaggio_assistente_file", "corsi_date_docenti.viaggio_prenotato"]) {
      expect(MIGRAZIONE).toContain(`comment on column public.${c} is`);
    }
    expect(MIGRAZIONE).toContain("DEPRECATA dal 04/12/2026");
  });
});
