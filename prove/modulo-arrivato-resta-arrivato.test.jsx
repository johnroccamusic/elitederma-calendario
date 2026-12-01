// UN MODULO ARRIVATO RESTA ARRIVATO (01/12/2026)
//
// Il titolare, davanti alla scheda di un'allieva che giurava di aver
// spedito: «se l'allieva lo spedisce, pure se Olga lo riapre, nel
// frattempo deve darmi sempre come modulo ricevuto e magari scrive sotto
// in attesa di ricezione della seconda copia, perché così è un disastro.
// Io vado a leggere e risulta non ricevuto. Chiamo la ragazza e dice che
// l'ha spedito. Olga non mi dice niente ed è una follia.»
//
// IL CASO VERO, al minuto: FABRINA FORNACIARI, PMU BASE ROMA del 30/11.
// Il 23/10 alle 13:24 le parte il link, alle 13:33 firma e spedisce (e
// riceve la conferma con la copia allegata), alle 13:36 il modulo viene
// riaperto. Da lì la scheda diceva «non ricevuto» e l'iscrizione, che
// era CONFERMATA, risultava tornata a «modulo inviato».
//
// I numeri delle prove sono i suoi.
import { describe, it, expect } from "vitest";
import React from "react";
import FasciaStato from "../src/iscrizioni/FasciaStato.jsx";
import Fascicolo from "../src/iscrizioni/Fascicolo.jsx";
import { copiaInAttesa, moduloArrivatoAlmenoUnaVolta, quandoEArrivatoIlModulo, statoDi } from "../src/iscrizioni/stato.js";
import { monta, attendi, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";
import fs from "node:fs";
import path from "node:path";

const MAI_ARRIVATO = { id: "i0", stato: "modulo_inviato", modulo_ricevuto_il: null, modulo_ricevuto_volte: 0, modulo_riaperto_volte: 0 };
// com'è la sua riga adesso: la copia è arrivata, poi è stata riaperta
const FABRINA = {
  id: "i1", nome: "FABRINA", cognome: "FORNACIARI", token_modulo: "tok-1", email: "x@y.it",
  stato: "confermato",
  modulo_ricevuto_il: null,
  modulo_prima_ricezione_il: "2026-10-23T11:33:32Z",
  modulo_ricevuto_volte: 1, modulo_riaperto_volte: 1,
  modulo_riaperto_il: "2026-10-23T11:36:36Z", modulo_riaperto_da: "OLGA",
};

describe("quale copia si sta aspettando", () => {
  it("chi non è mai stato riaperto non aspetta niente", () => {
    expect(copiaInAttesa(MAI_ARRIVATO)).toBe(0);
    expect(copiaInAttesa({ ...MAI_ARRIVATO, modulo_ricevuto_il: "2026-10-23T11:33:32Z", modulo_ricevuto_volte: 1 })).toBe(0);
  });

  it("dopo la prima riapertura si aspetta la copia n. 1 — il caso di Fabrina", () => {
    expect(copiaInAttesa(FABRINA)).toBe(1);
  });

  it("tornata la copia, non si aspetta più niente", () => {
    const tornata = { ...FABRINA, modulo_ricevuto_il: "2026-10-24T09:00:00Z", modulo_ricevuto_volte: 2 };
    expect(copiaInAttesa(tornata)).toBe(0);
  });

  it("alla seconda riapertura si aspetta la n. 2, alla terza la n. 3", () => {
    // il numero è quante volte è stato riaperto, non quante copie
    // mancano: è la scala che il titolare ha dettato
    expect(copiaInAttesa({ ...FABRINA, modulo_ricevuto_volte: 2, modulo_riaperto_volte: 2 })).toBe(2);
    expect(copiaInAttesa({ ...FABRINA, modulo_ricevuto_volte: 3, modulo_riaperto_volte: 3 })).toBe(3);
  });

  it("un modulo arrivato resta arrivato anche con la serratura riaperta", () => {
    expect(moduloArrivatoAlmenoUnaVolta(FABRINA)).toBe(true);
    expect(moduloArrivatoAlmenoUnaVolta(MAI_ARRIVATO)).toBe(false);
  });

  it("la data della prima copia non si perde con la riapertura", () => {
    expect(quandoEArrivatoIlModulo(FABRINA)).toBe("2026-10-23T11:33:32Z");
    expect(quandoEArrivatoIlModulo(MAI_ARRIVATO)).toBe(null);
  });

  it("e lo stato non è tornato indietro", () => {
    expect(statoDi(FABRINA)).toBe("confermato");
  });
});

describe("la fascia, montata per davvero", () => {
  it("dice che il modulo è arrivato e quale copia si aspetta", async () => {
    const p = await monta(<FasciaStato stato="confermato" attesaCopia={1} />);
    expect(p.testo()).toContain("in attesa di ricezione del modulo modificato n. 1");
    expect(p.testo()).toContain("Il modulo è arrivato");
    await p.smonta();
  });

  it("alla seconda riapertura il numero cambia", async () => {
    const p = await monta(<FasciaStato stato="confermato" attesaCopia={2} />);
    expect(p.testo()).toContain("modulo modificato n. 2");
    await p.smonta();
  });

  it("senza attesa non scrive niente in più: una riga che c'è sempre si impara a saltare", async () => {
    const p = await monta(<FasciaStato stato="confermato" />);
    expect(p.testo()).not.toContain("in attesa di ricezione");
    await p.smonta();
  });

  it("in attesa il link si può rimandare: la serratura è aperta davvero", async () => {
    let premuto = 0;
    const p = await monta(<FasciaStato stato="confermato" attesaCopia={1} onInvia={() => { premuto += 1; }} />);
    // il pallino dell'invio torna un tasto: senza, si sa che il modulo
    // va rifatto e non c'è modo di rimandare il link
    const invio = [...p.nodo.querySelectorAll("button")]
      .find((t) => (t.getAttribute("title") || "").includes("rimandarlo"));
    expect(invio).toBeTruthy();
    await clicca(invio);
    expect(premuto).toBe(1);
    await p.smonta();
  });

  it("a modulo arrivato e NON riaperto il link non si rimanda: vale una volta sola", async () => {
    const p = await monta(<FasciaStato stato="confermato" onInvia={() => {}} />);
    const tasti = [...p.nodo.querySelectorAll("button")];
    expect(tasti.some((t) => (t.getAttribute("title") || "").includes("rimandarlo"))).toBe(false);
    await p.smonta();
  });
});

describe("il fascicolo non dice più che il modulo non c'è", () => {
  function finta() {
    rispondiCon({
      "rest/v1/email_inviate": () => [],
      "rest/v1/moduli_riaperture": () => [{
        id: "r1", iscritto_id: "i1", riaperto_il: "2026-10-23T11:36:36Z", riaperto_da: "OLGA",
        motivo: null, modulo_ricevuto_il: "2026-10-23T11:33:32Z",
      }],
      "rest/v1/moduli_link_copiati": () => [],
    });
  }

  it("su una scheda riaperta dice che è arrivato e quale copia aspetta", async () => {
    finta();
    const p = await monta(<Fascicolo iscritto={FABRINA} />);
    await attendi();
    expect(p.testo()).toContain("Il modulo è arrivato");
    expect(p.testo()).toContain("In attesa di ricezione del modulo modificato n. 1");
    // la frase delle iscrizioni vecchie qui sarebbe falsa
    expect(p.testo()).not.toContain("Modulo non presente: inviato con il vecchio sistema");
    await p.smonta();
  });
});

// LA GUARDIA CHE DURA. Il guasto non stava in un componente: stava in
// `modulo_riapri`, che riportava lo stato a 'modulo_inviato'. Nessuna
// prova che monti una pagina lo vedrebbe — il componente mostrava
// fedelmente lo stato che gli arrivava.
describe("la riapertura non fa tornare indietro l'iscrizione", () => {
  const sql = fs.readFileSync(path.join(process.cwd(),
    "supabase/migrations/20261201180000_un_modulo_arrivato_resta_arrivato.sql"), "utf8");

  it("`modulo_riapri` non scrive più lo stato", () => {
    // solo il corpo della funzione: dopo il `$$;` c'è il rollback, che
    // quella riga la cita apposta per dire com'era prima
    const dopo = sql.slice(sql.indexOf("create or replace function public.modulo_riapri"));
    const corpo = dopo.slice(0, dopo.indexOf("$$;") + 3);
    expect(corpo).not.toMatch(/stato\s*=\s*'modulo_inviato'/);
    expect(corpo).toContain("modulo_ricevuto_il = null");
  });

  it("e incrementa il contatore delle riaperture", () => {
    expect(sql).toContain("modulo_riaperto_volte = coalesce(i.modulo_riaperto_volte, 0) + 1");
  });

  it("il contatore delle copie arrivate lo scrive un trigger, non chi salva", () => {
    expect(sql).toContain("create trigger trg_iscritti_conta_moduli");
    expect(sql).toContain("new.modulo_ricevuto_volte := coalesce(old.modulo_ricevuto_volte, 0) + 1");
  });
});
