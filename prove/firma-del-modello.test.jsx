// LA FIRMA STAMPATA È DEL MODELLO, NON DELLA MASTER. 04/12/2026.
//
// Il titolare: «Chiara faceva solo Evolution Strokes e io ho caricato il
// diploma di Evolution Strokes già con la firma sopra, e quindi avevamo
// disattivato la creazione della firma per Chiara. Invece adesso Chiara
// si è trovata a fare colori e correzioni, e siccome c'è questa
// disattivazione, anche il diploma di colori e correzioni non viene
// firmato».
import React from "react";
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { firmaDelDiploma, modelloPerPercorso, stessoNome } from "../src/certificati/firma-diploma.js";
import { toTitleCase } from "../src/testo-maiuscole.js";

const APP = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");
const MIGRAZIONE = fs.readFileSync(path.join(process.cwd(), "supabase", "migrations",
  "20261204180000_la_firma_e_del_modello_non_della_master.sql"), "utf8");

const CHIARA = { id: "m1", nome: "CHIARA COLONNELLI", diploma_gia_firmato: false };
const VALENTINA = { id: "m2", nome: "VALENTINA CALASCIBETTA", diploma_gia_firmato: false };
const EVOLUTION = { percorso: "a/evo.pdf", firma_inclusa: true, firma_di: "CHIARA COLONNELLI" };
const COLORI = { percorso: "b/colori.pdf", firma_inclusa: false, firma_di: null };

describe("il caso vero del 04/12/2026", () => {
  it("IL DIPLOMA DI COLORI E CORREZIONI DI CHIARA SI FIRMA", () => {
    // è la segnalazione: la spunta stava sulla persona, quindi la
    // seguiva addosso su ogni corso che prendeva
    const r = firmaDelDiploma({ master: CHIARA, modello: COLORI });
    expect(r.testo).toBe("ChiaraColonnelli");
    expect(r.motivo).toBe("firma automatica");
  });

  it("e quello di Evolution Strokes NON si firma, perché la firma è nel file", () => {
    const r = firmaDelDiploma({ master: CHIARA, modello: EVOLUTION });
    expect(r.testo).toBe("");
    expect(r.motivo).toContain("già la firma stampata");
    expect(r.motivo).toContain("CHIARA COLONNELLI");
    // la sua firma è la sua: niente da segnalare
    expect(r.avviso).toBeUndefined();
  });

  it("IL CASO DI AREOLART: il modello è firmato Chiara e il corso lo tiene Valentina", () => {
    // trovato misurando, non cercandolo: senza la riga sul modello l'app
    // scriveva la firma di Valentina SOPRA quella di Chiara
    const r = firmaDelDiploma({ master: VALENTINA, modello: { ...EVOLUTION, percorso: "c/areola.pdf" } });
    expect(r.testo).toBe("");
    expect(r.avviso).toContain("CHIARA COLONNELLI");
    expect(r.avviso).toContain("VALENTINA CALASCIBETTA");
    expect(r.avviso).toMatch(/nome di un'altra persona/);
  });
});

describe("le due ragioni per non firmare restano due", () => {
  it("il modello già firmato segue il FILE", () => {
    expect(firmaDelDiploma({ master: VALENTINA, modello: EVOLUTION }).testo).toBe("");
    expect(firmaDelDiploma({ master: VALENTINA, modello: COLORI }).testo).not.toBe("");
  });

  it("«firma a mano su tutto» segue la PERSONA, e resta possibile", () => {
    // è un fatto diverso e legittimo, solo che oggi non riguarda nessuna
    const aMano = { ...CHIARA, diploma_gia_firmato: true };
    expect(firmaDelDiploma({ master: aMano, modello: COLORI }).testo).toBe("");
    expect(firmaDelDiploma({ master: aMano, modello: COLORI }).motivo).toContain("firma a mano");
  });

  it("e il modello comanda sulla persona: non si dice due volte la stessa cosa", () => {
    const r = firmaDelDiploma({ master: { ...CHIARA, diploma_gia_firmato: true }, modello: EVOLUTION });
    expect(r.motivo).toContain("già la firma stampata");
  });
});

describe("i bordi", () => {
  it("senza master non si firma, e lo dice", () => {
    expect(firmaDelDiploma({ master: null, modello: COLORI })).toEqual({
      testo: "", motivo: "la classe non ha un master assegnato",
    });
    expect(firmaDelDiploma({}).testo).toBe("");
  });

  it("un modello che non sappiamo si firma come sempre", () => {
    // la tabella nasce quasi vuota: l'assenza di una riga vuol dire «di
    // questo file non sappiamo niente», non «è già firmato»
    expect(firmaDelDiploma({ master: CHIARA, modello: null }).testo).toBe("ChiaraColonnelli");
  });

  it("firma_inclusa senza il nome non segnala niente", () => {
    // non si può dire «è di un'altra persona» se non si sa di chi è
    const r = firmaDelDiploma({ master: VALENTINA, modello: { percorso: "x", firma_inclusa: true, firma_di: null } });
    expect(r.testo).toBe("");
    expect(r.avviso).toBeUndefined();
  });

  it("il modello si cerca per percorso, e un percorso vuoto non trova niente", () => {
    expect(modelloPerPercorso([EVOLUTION, COLORI], "b/colori.pdf")).toBe(COLORI);
    expect(modelloPerPercorso([EVOLUTION], "non/c-e.pdf")).toBe(null);
    expect(modelloPerPercorso([EVOLUTION], null)).toBe(null);
    expect(modelloPerPercorso(null, "a/evo.pdf")).toBe(null);
  });

  it("lo stesso nome scritto in due modi è la stessa persona", () => {
    expect(stessoNome("CHIARA COLONNELLI", "Chiara  Colonnelli")).toBe(true);
    expect(stessoNome("CHIARA COLONNELLI", "VALENTINA CALASCIBETTA")).toBe(false);
    // e il vuoto non è uguale al vuoto: non si confronta chi non si sa
    expect(stessoNome("", "")).toBe(false);
    expect(stessoNome(null, undefined)).toBe(false);
  });
});

describe("le maiuscole stanno in un posto solo", () => {
  it("la firma si scrive con lo stesso toTitleCase di tutta l'app", () => {
    // due copie un giorno si scostano: la mia prima maiuscolava anche
    // dopo l'apostrofo, quindi su «D'ANGELO» una diceva «D'angelo» e
    // l'altra «D'Angelo» — sullo stesso diploma
    expect(firmaDelDiploma({ master: { nome: "MAURE' ACOSTA" }, modello: null }).testo)
      .toBe(toTitleCase("MAURE' ACOSTA").replace(/\s+/g, ""));
    expect(firmaDelDiploma({ master: { nome: "D'ANGELO ROSSI" }, modello: null }).testo)
      .toBe(toTitleCase("D'ANGELO ROSSI").replace(/\s+/g, ""));
  });

  it("e App.jsx non ne tiene più una sua", () => {
    expect(APP).not.toContain("function toTitleCase(");
    expect(APP).toContain('import { toTitleCase } from "./testo-maiuscole.js"');
  });
});

describe("le guardie", () => {
  it("LA FIRMA SI DECIDE PER ALLIEVA, non una volta per classe", () => {
    // il modello lo decide il pacchetto di ciascuna: due allieve della
    // stessa classe possono averne due diversi
    expect(APP).toContain("modello: modelloPerPercorso(diplomiModelli, percorsoDiplomaDi(iscritto, kitDefinizioni))");
    // e la decisione di prima, presa una volta sola sulla master, non
    // deve tornare
    expect(APP).not.toContain("const testoFirma = masterCorso && !masterCorso.diploma_gia_firmato");
  });

  it("il generatore riceve i modelli, e tutti i suoi chiamanti glieli passano", () => {
    expect(APP).toContain("kitDefinizioni, diplomiModelli = [] }) {");
    const chiamate = APP.match(/generaPdfDiplomi\(\{[^}]*\}\)/g) || [];
    expect(chiamate.length).toBeGreaterThanOrEqual(2);
    for (const c of chiamate) expect(c, c).toContain("diplomiModelli");
  });

  it("e la tabella si CARICA nelle viste che stampano", () => {
    // è il guasto del 03/12: dichiarata nella mappa dei permessi invece
    // che in quella che carica, e la colonna non compariva senza errori
    const mappa = APP.slice(APP.indexOf("const TABELLE_PER_VIEW"));
    for (const vista of ["stampe", "scheda", "schedeaffiancate", "contenutokit"]) {
      const riga = mappa.match(new RegExp("\\n    " + vista + ": \\[[^\\]]*\\]"));
      expect(riga, "la vista " + vista + " non c'è").toBeTruthy();
      expect(riga[0], vista + " non chiede diplomi_modelli").toContain('"diplomi_modelli"');
    }
    expect(APP).toContain('diplomi_modelli: async () => setDiplomiModelli');
  });

  it("l'avviso della firma sbagliata si legge PRIMA del foglio, in tutti e due i posti", () => {
    const quanti = (APP.match(/ATTENZIONE, la firma:/g) || []).length;
    expect(quanti).toBe(2);
  });

  it("la scrittura conta le righe cambiate", () => {
    // un upsert che non ha toccato niente dice «va bene» uguale: qui
    // vorrebbe dire una firma che si crede segnata e un diploma che
    // continua a uscire con due nomi sopra
    const blocco = APP.slice(APP.indexOf("async function segnaFirmaInclusa"), APP.indexOf("async function segnaFirmaInclusa") + 1400);
    expect(blocco).toContain('.select("percorso")');
    expect(blocco).toContain("if (!(data || []).length)");
  });

  it("la colonna sulla master non si cancella, e la migrazione dice perché", () => {
    expect(MIGRAZIONE).not.toMatch(/drop column/i);
    expect(MIGRAZIONE).toContain("diplomi_modelli");
    expect(MIGRAZIONE).toContain("firma_di");
    // i due file misurati
    expect(MIGRAZIONE).toContain("template-1786569319889-Evolution.pdf");
    expect(MIGRAZIONE).toContain("template-1786568789815-Areola.pdf");
    // e la spunta sulla persona si spegne
    expect(MIGRAZIONE).toMatch(/update public\.master set diploma_gia_firmato = false/);
  });
});

// ─────────────────────────────────────────────────────────────────────
// LA PAGINA MONTATA E LA SPUNTA PREMUTA PER DAVVERO.
//
// Il componente mostra fedelmente quello che gli arriva, quindi una
// prova montata il guasto di partenza non l'avrebbe visto — ma qui si
// controlla l'altra metà: che la spunta scriva su QUEL file, con dentro
// di chi è la firma, e che dica a quanti pacchetti vale.
import { PaginaContenutoKit } from "../src/App.jsx";
import { monta, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const CORSI_P = [{ id: "c-evo", nome: "EVOLUTION STROKES" }, { id: "c-col", nome: "COLORI E CORREZIONI" }];
const EVO = "a4cb/Evolution.pdf";
const KIT_P = [
  { id: "k1", nome: "Kit Evolution", corso_id: "c-evo", ordine: 1, tipo: "kit", diploma_path: EVO, diploma_nome: "Evolution.pdf" },
  { id: "k2", nome: "Kit Evolution con dermografo", corso_id: "c-evo", ordine: 2, tipo: "kit", diploma_path: EVO, diploma_nome: "Evolution.pdf" },
  { id: "k3", nome: "Kit Colori", corso_id: "c-col", ordine: 1, tipo: "kit", diploma_path: "b/Colori.pdf", diploma_nome: "Colori.pdf" },
];
const MASTER_P = [{ id: "m1", nome: "CHIARA COLONNELLI" }, { id: "m2", nome: "VALENTINA CALASCIBETTA" }];

function pagina(modelli = []) {
  return monta(
    <PaginaContenutoKit
      corsi={CORSI_P} kitDefinizioni={KIT_P} setKitDefinizioni={() => {}}
      corsiKitProdotti={[]} prodottiShop={[]}
      categorieProdotti={[]} prodottiCategorie={[]} prodottiImmagini={[]}
      diplomiModelli={modelli} master={MASTER_P} chiOpera="John"
      onBack={() => {}} ricarica={() => {}}
    />
  );
}

describe("la spunta, in pagina", () => {
  it("c'è su ogni pacchetto che ha un modello, e dice a quanti vale il file", async () => {
    rispondiCon({});
    const p = await pagina([]);
    // il file di Evolution sta addosso a due pacchetti: marcarne uno e
    // non l'altro vorrebbe dire un pacchetto che stampa due firme
    expect(p.testo()).toContain("vale per tutti i 2 pacchetti che usano questo file");
    expect(p.nodo.querySelectorAll("[data-firma-inclusa]").length).toBe(3);
  });

  it("segnata, dice di chi è la firma", async () => {
    rispondiCon({});
    const p = await pagina([{ percorso: EVO, firma_inclusa: true, firma_di: "CHIARA COLONNELLI" }]);
    expect(p.testo()).toContain("è di");
    expect(p.testo()).toContain("CHIARA COLONNELLI");
  });

  it("PREMUTA SCRIVE SU QUEL FILE, col nome, e non tocca i pacchetti", async () => {
    const scritte = [];
    rispondiCon({
      // la finta riceve il CORPO, non la richiesta: un GET arriva con
      // `null`, quindi tutto il resto e' una scrittura
      "diplomi_modelli": (corpo) => {
        if (corpo) scritte.push(corpo);
        return [{ percorso: EVO }];
      },
    });
    const vecchio = window.prompt;
    window.prompt = () => "chiara colonnelli";
    try {
      const p = await pagina([]);
      const casella = p.nodo.querySelector(`[data-firma-modello="${EVO}"] [data-firma-inclusa]`);
      expect(casella).toBeTruthy();
      await clicca(casella);
      expect(scritte.length).toBe(1);
      const riga = Array.isArray(scritte[0]) ? scritte[0][0] : scritte[0];
      expect(riga.percorso).toBe(EVO);
      expect(riga.firma_inclusa).toBe(true);
      // il nome si normalizza in maiuscolo, o «Chiara» e «CHIARA»
      // sarebbero due persone quando si confronta col master della classe
      expect(riga.firma_di).toBe("CHIARA COLONNELLI");
      expect(riga.segnato_da).toBe("John");
    } finally { window.prompt = vecchio; }
  });

  it("e la domanda annullata non scrive niente", async () => {
    const scritte = [];
    rispondiCon({
      "diplomi_modelli": (corpo) => { if (corpo) scritte.push(corpo); return [{ percorso: EVO }]; },
    });
    const vecchio = window.prompt;
    window.prompt = () => null;
    try {
      const p = await pagina([]);
      await clicca(p.nodo.querySelector(`[data-firma-modello="${EVO}"] [data-firma-inclusa]`));
      expect(scritte.length).toBe(0);
    } finally { window.prompt = vecchio; }
  });

  it("togliendola si azzera anche il nome, senza chiedere niente", async () => {
    const scritte = [];
    rispondiCon({
      "diplomi_modelli": (corpo) => { if (corpo) scritte.push(corpo); return [{ percorso: EVO }]; },
    });
    const vecchio = window.prompt;
    window.prompt = () => { throw new Error("non deve chiedere niente"); };
    try {
      const p = await pagina([{ percorso: EVO, firma_inclusa: true, firma_di: "CHIARA COLONNELLI" }]);
      await clicca(p.nodo.querySelector(`[data-firma-modello="${EVO}"] [data-firma-inclusa]`));
      const riga = Array.isArray(scritte[0]) ? scritte[0][0] : scritte[0];
      expect(riga.firma_inclusa).toBe(false);
      expect(riga.firma_di).toBe(null);
    } finally { window.prompt = vecchio; }
  });

  it("e su un pacchetto senza modello la spunta non c'è", async () => {
    rispondiCon({});
    const p = await pagina([]);
    // tre pacchetti, tutti e tre con un modello: ne togliamo uno
    const q = await monta(
      <PaginaContenutoKit
        corsi={CORSI_P} kitDefinizioni={[{ ...KIT_P[2], diploma_path: null, diploma_nome: null }]} setKitDefinizioni={() => {}}
        corsiKitProdotti={[]} prodottiShop={[]} categorieProdotti={[]} prodottiCategorie={[]} prodottiImmagini={[]}
        diplomiModelli={[]} master={MASTER_P} onBack={() => {}} ricarica={() => {}}
      />
    );
    expect(q.nodo.querySelectorAll("[data-firma-inclusa]").length).toBe(0);
    expect(p.nodo.querySelectorAll("[data-firma-inclusa]").length).toBe(3);
  });
});
