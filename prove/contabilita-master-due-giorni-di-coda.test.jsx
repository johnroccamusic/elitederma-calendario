// I DUE GIORNI DI CODA SUL TASTO DELLA MASTER (30/11/2026).
//
// Il titolare, con 395 euro in contanti incassati il giorno del corso e
// il giorno dopo nessun posto dove segnarli: «mi devi sbloccare quella
// classe per far registrare ad Andrea Paura i soldi del corso anche se
// la classe e' finita. Che ne so, spostati 2 giorni la possibilita' di
// inserire i soldi sulle classi».
//
// I numeri delle prove sono quelli del caso vero: LAMIN IND SOPRA+IKE a
// Napoli del 28/11/2026, una sola iscritta, saldo 395 in contanti.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "fs";
import { rispondiCon } from "./preparazione.js";
import { monta } from "./aiuto.js";
import {
  GIORNI_ANTICIPO_ACM, GIORNI_CODA_ACM, ultimoGiornoAcm, acmNellaFinestra, CardDataMaster,
} from "../src/App.jsx";

const CLASSE = {
  id: "cd-28-11",
  corso_id: "corso-lamin",
  data_inizio: "2026-11-28",
  data_fine: "2026-11-28",
  citta: "NAPOLI",
  token_master: "t".repeat(64),
  acm_attivo: true,
};
const CORSO = { id: "corso-lamin", nome: "LAMIN IND SOPRA+IKE", colore: "#0B1A33" };
const ISCRITTA = { id: "isc-1", corso_data_id: "cd-28-11", nome: "MARIAROSARIA", cognome: "VITALE", saldo_totale: 395 };

describe("la finestra di A.C.M. e la sua coda", () => {
  it("la coda e' di due giorni, e l'anticipo resta di tre", () => {
    expect(GIORNI_CODA_ACM).toBe(2);
    expect(GIORNI_ANTICIPO_ACM).toBe(3);
  });

  it("l'ultimo giorno utile e' la fine del corso piu' due", () => {
    expect(ultimoGiornoAcm("2026-11-28")).toBe("2026-11-30");
    // la somma non deve inciampare sul cambio di mese ne' di anno
    expect(ultimoGiornoAcm("2026-11-30")).toBe("2026-12-02");
    expect(ultimoGiornoAcm("2026-12-31")).toBe("2027-01-02");
    expect(ultimoGiornoAcm("2027-02-27")).toBe("2027-03-01");
  });

  it("senza data di fine non inventa nessun giorno", () => {
    expect(ultimoGiornoAcm(null)).toBe(null);
    expect(acmNellaFinestra({ data_inizio: "2026-11-28" }, "2026-11-28")).toBe(false);
    expect(acmNellaFinestra(null, "2026-11-28")).toBe(false);
  });

  // IL CASO VERO, che e' il motivo per cui questa coda esiste.
  it("il 30 novembre la classe del 28 e' ancora dentro la finestra", () => {
    expect(acmNellaFinestra(CLASSE, "2026-11-30")).toBe(true);
  });

  it("e il primo dicembre si chiude da sola, senza che nessuno la stacchi", () => {
    expect(acmNellaFinestra(CLASSE, "2026-12-01")).toBe(false);
  });

  it("i bordi, uno per uno", () => {
    const cd = { data_inizio: "2026-11-10", data_fine: "2026-11-15" };
    expect(acmNellaFinestra(cd, "2026-11-06")).toBe(false); // quattro giorni prima
    expect(acmNellaFinestra(cd, "2026-11-07")).toBe(true);  // tre giorni prima
    expect(acmNellaFinestra(cd, "2026-11-15")).toBe(true);  // ultimo giorno di lezione
    expect(acmNellaFinestra(cd, "2026-11-16")).toBe(true);  // primo di coda
    expect(acmNellaFinestra(cd, "2026-11-17")).toBe(true);  // secondo di coda
    expect(acmNellaFinestra(cd, "2026-11-18")).toBe(false); // terzo: chiusa
  });

  it("la finestra non e' il permesso: dice solo se siamo nel tempo", () => {
    // acm_attivo spento e finestra aperta sono due cose diverse, e chi
    // chiama deve metterle insieme. Una funzione che guardasse anche
    // l'interruttore farebbe credere che il permesso sia una data.
    expect(acmNellaFinestra({ ...CLASSE, acm_attivo: false }, "2026-11-30")).toBe(true);
  });
});

describe("la scheda della master, montata e guardata", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    rispondiCon({});
  });
  afterEach(() => { vi.useRealTimers(); });

  async function schedaIl(giorno, cd = CLASSE) {
    vi.setSystemTime(new Date(`${giorno}T10:00:00`));
    return monta(
      <CardDataMaster
        corsoData={cd}
        corso={CORSO}
        iscrittiEdizione={[ISCRITTA]}
        onApriContabilita={() => {}}
      />,
    );
  }

  it("due giorni dopo il corso il tasto c'e' ancora", async () => {
    const p = await schedaIl("2026-11-30");
    expect(p.tasto("Contabilità")).toBeTruthy();
    await p.smonta();
  });

  it("il terzo giorno non c'e' piu'", async () => {
    const p = await schedaIl("2026-12-01");
    expect(p.tasto("Contabilità")).toBeFalsy();
    await p.smonta();
  });

  it("dentro la finestra ma con A.C.M. spento non si vede niente", async () => {
    const p = await schedaIl("2026-11-30", { ...CLASSE, acm_attivo: false });
    expect(p.tasto("Contabilità")).toBeFalsy();
    await p.smonta();
  });

  it("senza il link della classe il tasto non si mostra", async () => {
    // aprirebbe una pagina che non ha un indirizzo: un tasto che non
    // puo' riuscire e' peggio di un tasto che manca
    const p = await schedaIl("2026-11-30", { ...CLASSE, token_master: null });
    expect(p.tasto("Contabilità")).toBeFalsy();
    await p.smonta();
  });

  it("e premuto porta alla contabilita' di QUELLA classe", async () => {
    const aperte = [];
    vi.setSystemTime(new Date("2026-11-30T10:00:00"));
    const p = await monta(
      <CardDataMaster
        corsoData={CLASSE}
        corso={CORSO}
        iscrittiEdizione={[ISCRITTA]}
        onApriContabilita={(riga) => aperte.push(riga.id)}
      />,
    );
    p.tasto("Contabilità").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(aperte).toEqual(["cd-28-11"]);
    await p.smonta();
  });
});

// LE GUARDIE, che sono la parte che dura. Il difetto che questa coda
// corregge stava in un confronto di date scritto DUE VOLTE — nella
// scheda della master e nell'interruttore dell'ufficio — e una prova che
// monta un componente non vede il secondo.
describe("la finestra e' scritta in un posto solo", () => {
  const sorgente = fs.readFileSync("src/App.jsx", "utf8");

  it("la scheda della master passa dalla funzione", () => {
    const blocco = sorgente.slice(
      sorgente.indexOf("const contabilitaVisibile"),
      sorgente.indexOf("const contabilitaVisibile") + 400,
    );
    expect(blocco).toContain("acmNellaFinestra(corsoData, oggiStr)");
    expect(blocco).toContain("corsoData.acm_attivo");
    expect(blocco).toContain("corsoData.token_master");
    // il confronto di prima non deve tornare: si fermava all'ultimo
    // giorno di lezione, ed e' esattamente il guasto
    expect(blocco).not.toContain("oggiStr <= corsoData.data_fine");
  });

  it("l'interruttore dell'ufficio chiude lo stesso giorno", () => {
    expect(sorgente).toContain("const acmScaduto = dataOggiStr() > ultimoGiornoAcm(corsoData.data_fine)");
    expect(sorgente).not.toContain("const acmScaduto = dataOggiStr() > corsoData.data_fine");
  });

  it("nessuno dei due lati somma i giorni per conto proprio", () => {
    // addGiorni(..., GIORNI_CODA_ACM) deve comparire una volta sola, in
    // ultimoGiornoAcm: ogni altra copia e' un secondo conto che un
    // giorno si scosta
    const quante = sorgente.split("GIORNI_CODA_ACM").length - 1;
    const dentroLaFunzione = sorgente.includes("addGiorni(dataFine, GIORNI_CODA_ACM)");
    expect(dentroLaFunzione).toBe(true);
    // la costante si nomina: dichiarazione, uso nella funzione, e il
    // messaggio che la dice a chi legge. Mai dentro un confronto.
    expect(quante).toBeLessThanOrEqual(4);
    expect(sorgente).not.toContain("data_fine, 2)");
  });
});
