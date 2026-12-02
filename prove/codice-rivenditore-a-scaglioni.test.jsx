// IL CODICE DI UN RIVENDITORE SEGUE I SUOI SCAGLIONI (02/12/2026).
//
// Il titolare, mandando la tabella «5. I riassortimenti» del regolamento:
// «sugli sconti dobbiamo far capire al sistema che si tratta di un
// rivenditore che a differenza degli altri non ha sconto fisso ma se fa
// dei minimi d'ordine più bassi l'app deve seguire la tabella dei
// riassortimenti». E: «quindi quando vado a creare un codice devo dire se
// è di un rivenditore che segue i suoi scaglioni».
//
// La prova che conta più di tutte è la prima: la tabella del regolamento,
// riga per riga e colonna per colonna, ricavata dai cinque minimi dei
// livelli. Se un giorno quei numeri non tornano, il foglio che il
// rivenditore ha firmato e quello che l'app gli sconta dicono due cose
// diverse.
import { describe, it, expect } from "vitest";
import React from "react";
import { PaginaPOS, PaginaGeneraCoupon, famigliaCodiceBanco, codiciDaScegliereAlBanco } from "../src/App.jsx";
import { fasciaDelCarrello, fasciaRiassortimento, nominalePct } from "../src/rivenditori/regole.js";
import { monta, attendi, clicca, scegli, scrivi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";
import fs from "node:fs";
import path from "node:path";

// i cinque livelli veri, come stanno in `rivenditori_livelli` il
// 02/12/2026: frazione del tetto e minimo d'ordine per il riassortimento
const LIVELLI = [
  { id: 1, codice: "partner", nome: "Partner", ordine: 1, frazione: 0.2, riassortimento_minimo_eur: 100, attivo: true },
  { id: 2, codice: "standard", nome: "Standard", ordine: 2, frazione: 0.4, riassortimento_minimo_eur: 150, attivo: true },
  { id: 3, codice: "professional", nome: "Professional", ordine: 3, frazione: 0.6, riassortimento_minimo_eur: 250, attivo: true },
  { id: 4, codice: "premium", nome: "Premium", ordine: 4, frazione: 0.8, riassortimento_minimo_eur: 400, attivo: true },
  { id: 5, codice: "distributor", nome: "Distributor", ordine: 5, frazione: 1.0, riassortimento_minimo_eur: 500, attivo: true },
];
const TETTO = 50;
const diCodice = (c) => LIVELLI.find((l) => l.codice === c);

describe("la tabella dei riassortimenti del regolamento", () => {
  // Le sei righe del foglio che il titolare ha mandato. Non sono scritte
  // da nessuna parte come tabella: escono dai cinque
  // `riassortimento_minimo_eur`, e questa prova è il confronto fra le due
  // cose.
  const ATTESE = [
    { importo: 500, riga: "da € 500", pct: [10, 20, 30, 40, 50] },
    { importo: 450, riga: "€ 400 - 499,99", pct: [10, 20, 30, 40, 40] },
    { importo: 300, riga: "€ 250 - 399,99", pct: [10, 20, 30, 30, 30] },
    { importo: 200, riga: "€ 150 - 249,99", pct: [10, 20, 20, 20, 20] },
    { importo: 120, riga: "€ 100 - 149,99", pct: [10, 10, 10, 10, 10] },
    { importo: 80, riga: "sotto € 100", pct: [0, 0, 0, 0, 0] },
  ];

  ATTESE.forEach(({ importo, riga, pct }) => {
    it(`${riga} → ${pct.join(" / ")}`, () => {
      LIVELLI.forEach((livello, i) => {
        const esito = fasciaRiassortimento(importo, livello, LIVELLI, TETTO);
        expect(esito.scontoPct, `${riga} · ${livello.nome}`).toBe(pct[i]);
      });
    });
  });

  it("e `fasciaDelCarrello` dice gli stessi numeri", () => {
    // è la stessa domanda posta in due modi — da un importo noto, e da un
    // carrello di cui l'importo dipende dallo sconto. Su un totale che
    // non cambia col livello devono coincidere, o una delle due mente.
    ATTESE.forEach(({ importo, riga, pct }) => {
      LIVELLI.forEach((livello, i) => {
        const esito = fasciaDelCarrello(livello, LIVELLI, () => importo, TETTO);
        expect(esito.scontoPct, `${riga} · ${livello.nome}`).toBe(pct[i]);
      });
    });
  });
});

describe("la fascia di un carrello, quando il prezzo dipende dal livello", () => {
  it("si prova dal livello più alto in giù, ai prezzi di quel livello", () => {
    // Il regolamento: «il controllo si fa sul totale dell'ordine ai
    // prezzi del livello candidato». Un carrello che a prezzi
    // Distributor fa 480 € e a prezzi Premium 520: Distributor non ci
    // arriva (minimo 500), Premium sì.
    const netto = (liv) => (liv.codice === "distributor" ? 480 : 520);
    const esito = fasciaDelCarrello(diCodice("distributor"), LIVELLI, netto, TETTO);
    expect(esito.livello.codice).toBe("premium");
    expect(esito.scontoPct).toBe(40);
    expect(esito.totale).toBe(520);
    expect(esito.motivo).toBe("ordine_piccolo");
  });

  it("mai sopra il livello posseduto, per quanto grosso sia l'ordine", () => {
    const esito = fasciaDelCarrello(diCodice("partner"), LIVELLI, () => 3000, TETTO);
    expect(esito.livello.codice).toBe("partner");
    expect(esito.scontoPct).toBe(10);
    expect(esito.motivo).toBe("pieno");
  });

  it("sotto il minimo più basso non sconta, e dice quanto manca", () => {
    const esito = fasciaDelCarrello(diCodice("professional"), LIVELLI, () => 72.5, TETTO);
    expect(esito.livello).toBe(null);
    expect(esito.scontoPct).toBe(0);
    expect(esito.minimo).toBe(100);
    expect(esito.mancano).toBe(27.5);
    expect(esito.motivo).toBe("sotto_il_minimo");
  });

  it("un prezzo che non si sa fa saltare quel candidato, non lo conta zero", () => {
    // `null` vuol dire «non lo so»: contato come zero abbasserebbe la
    // fascia, cioè sconterebbe meno del dovuto per un dato mancante
    const netto = (liv) => (liv.codice === "distributor" ? null : 600);
    const esito = fasciaDelCarrello(diCodice("distributor"), LIVELLI, netto, TETTO);
    expect(esito.livello.codice).toBe("premium");
  });

  it("senza livello e senza livelli non inventa niente", () => {
    expect(fasciaDelCarrello(null, LIVELLI, () => 1000, TETTO).motivo).toBe("senza_qualifica");
    expect(fasciaDelCarrello(diCodice("partner"), [], () => 1000, TETTO).motivo).toBe("senza_qualifica");
  });
});

describe("un codice di rivenditore è una famiglia a sé", () => {
  const CLAUDIA = {
    id: "cpR", codice: "claudia30", valore: "30.00", tipo_sconto: "percent", ambito: "tutto",
    base_sconto: "netto", stato: "attivo", master_id: null, corsi_date_id: null,
    rivenditore_livello: "professional", descrizione: "Claudia — rivenditrice",
  };

  it("non finisce fra i codici per tutti", () => {
    // il suo «30%» è il tetto del livello, non lo sconto: mescolarlo ai
    // codici promozionali vorrebbe dire leggerlo come se valesse sempre
    expect(famigliaCodiceBanco(CLAUDIA)).toBe("rivenditore");
  });

  it("e in tendina si legge che va a scaglioni", async () => {
    const scelti = codiciDaScegliereAlBanco([CLAUDIA], new Date().toISOString().slice(0, 10));
    expect(scelti).toHaveLength(1);
    expect(scelti[0].famiglia).toBe("rivenditore");
  });
});

// ---------------------------------------------------------------------
// IL BANCO VERO. La regola può essere giusta e la riga restare muta: qui
// si monta il POS, si batte un prodotto, si scegli il codice e si legge
// cosa c'è scritto.
const OGGI = new Date().toISOString().slice(0, 10);
// un prodotto che cede il 50% (il tetto): su un codice Professional
// (frazione 0,6) sconta il 30%
const ARIZONA = {
  id: "p1", nome: "Arizona pigmento sopracciglia", prezzo_vendita: 36.8, costo_acquisto: 10,
  quantita: 99, tipo_prodotto: "semplice", attivo: true, aliquota_iva_vendita: 22, aliquota_iva: 22,
};
const CODICE = {
  id: "cpR", codice: "claudia30", valore: "30.00", tipo_sconto: "percent", ambito: "tutto",
  base_sconto: "netto", stato: "attivo", master_id: null, corsi_date_id: null,
  rivenditore_livello: "professional", descrizione: "Claudia — rivenditrice",
};
const RISPOSTE = {
  "/auth/v1/user": { id: "u1", email: "x@y.it" },
  "/rivenditori_parametri": [
    { chiave: "tetto_sconto_pct", numero: 50 },
    { chiave: "soglia_sconto_libero_pct", numero: 10 },
  ],
  "/rivenditori_livelli": LIVELLI,
  "rpc/coupon_cedibili": [{ prodotto_id: "p1", cedibile_pct: 50 }],
};

async function banco() {
  rispondiCon(RISPOSTE);
  return monta(
    <PaginaPOS
      prodottiShop={[ARIZONA]} categorieProdotti={[]} prodottiCategorie={[]} prodottiImmagini={[]}
      venditeShop={[]} corsiDate={[]} corsi={[]} location={[]} iscritti={[]} coupon={[CODICE]}
      bundleComponenti={[]} master={[]} assistente={[]} ricarica={() => {}} onBack={() => {}}
      utenteLoggato={{ id: "u1", nome: "Stefano", permessi: ["pos"] }}
      venditoreLoggato={null} targetVenditeProdotti={[]} ruoloUtente="amministratore"
    />,
  );
}
const tessera = (p) => [...p.nodo.querySelectorAll("div")]
  .find((d) => d.style.cursor === "pointer"
    && (d.textContent || "").includes(ARIZONA.nome)
    && /IVA incl\./.test(d.textContent || ""));
const tendinaCodici = (p) => p.tendine()
  .find((x) => [...x.options].some((o) => o.value === "claudia30"));

describe("al banco, con il codice di una rivenditrice", () => {
  it("la tendina lo mette nella sua famiglia e dice che va a scaglioni", async () => {
    const p = await banco();
    await attendi(120);
    const voci = [...tendinaCodici(p).options].map((o) => o.textContent).join(" | ");
    expect(voci).toContain("rivenditore Professional: a scaglioni");
    const gruppi = [...tendinaCodici(p).querySelectorAll("optgroup")].map((g) => g.label);
    expect(gruppi[0]).toContain("rivenditori");
  });

  it("su un ordine piccolo non sconta, e dice quanto manca", async () => {
    // un pezzo solo: 36,80 lordi, 30,16 netti — sotto i 100 € del
    // minimo più basso. Il codice è buono e lo sconto è zero, e questo
    // va detto in giallo e non in verde: verde e zero è la peggiore
    // delle risposte, chi batte crede di aver scontato.
    const p = await banco();
    await attendi(120);
    await clicca(tessera(p));
    await scegli(tendinaCodici(p), "claudia30");
    await attendi(120);
    const riga = p.nodo.querySelector("[data-fascia-rivenditore]");
    expect(riga).toBeTruthy();
    expect(riga.textContent).toContain("sotto il minimo d'ordine");
    expect(p.testo()).toContain("su questo carrello non sconta niente");
    expect(p.testo()).not.toContain("Codice valido: −30");
    // E I SOLDI. La frase e' la spiegazione, questo e' il fatto: su
    // 36,80 non si toglie niente. Senza questa riga la prova passerebbe
    // anche con il codice che sconta il suo 30% nominale, cioe' col
    // guasto rimesso — provato.
    // 36,80 netti fanno 44,90 al pubblico: si incassano interi
    expect(p.testo(), "non si sconta niente").toContain("44,90");
    expect(p.testo(), "e men che meno il 30%").not.toContain("13,47");
    expect(p.nodo.textContent).not.toContain("Sconto applicato");
  });

  it("su un ordine che arriva alla sua fascia sconta il 30%", async () => {
    // dodici pezzi: 441,60 lordi, 361,97 netti pieni. Ai prezzi
    // Professional (30% su un prodotto che cede il 50% × 0,6) fanno
    // 253,38 netti, sopra i 250 del suo minimo.
    const p = await banco();
    await attendi(120);
    const t = tessera(p);
    for (let i = 0; i < 12; i += 1) await clicca(t);
    await scegli(tendinaCodici(p), "claudia30");
    await attendi(150);
    const riga = p.nodo.querySelector("[data-fascia-rivenditore]");
    expect(riga.textContent).toContain("fascia");
    expect(riga.textContent).toContain("Professional");
    expect(p.testo()).toContain("Codice valido: −30");
    // dodici pezzi da 44,90 fanno 538,80 lordi; Arizona cede il 50% (il
    // tetto) e il livello ne prende i tre quinti, quindi 30% esatto:
    // 161,64 di sconto
    expect(p.testo(), "lo sconto in euro").toContain("161,64");
  });

  it("e fra i due casi cambiano i SOLDI, non solo la frase", async () => {
    // E' la prova che inchioda il meccanismo: lo stesso codice, due
    // carrelli, due sconti diversi. Con la percentuale fissa — il
    // guasto — il primo carrello si sconterebbe del 30% come il
    // secondo, e tutte le altre prove resterebbero verdi.
    const p = await banco();
    await attendi(120);
    const t = tessera(p);
    await clicca(t);
    await scegli(tendinaCodici(p), "claudia30");
    await attendi(120);
    const piccolo = p.testo();
    for (let i = 0; i < 11; i += 1) await clicca(t);
    await attendi(150);
    const grande = p.testo();
    expect(piccolo, "un pezzo: nessuno sconto").not.toContain("Sconto applicato");
    expect(grande, "dodici pezzi: lo sconto c'è").toContain("Sconto applicato");
    expect(grande).toContain("161,64");
  });
});

// ---------------------------------------------------------------------
// E IL MODULO DOVE SI CREA. «Quando vado a creare un codice devo dire se
// è di un rivenditore che segue i suoi scaglioni».
async function moduloCoupon() {
  rispondiCon({
    ...RISPOSTE,
    "/coupon": [],
    "/codici_emessi": [],
    "v_listino_rivenditori": [{ id: "p1", nome: "Arizona", blocco: "PIGMENTI", sconto_max_pct: 50, pubblico_netto: 30.16, pubblico_lordo: 36.8, costo: 10 }],
  });
  return monta(
    <PaginaGeneraCoupon
      prodottiShop={[ARIZONA]} categorieProdotti={[]} prodottiCategorie={[]} coupon={[]}
      master={[]} corsiDate={[]} corsi={[]} location={[]} venditori={[]}
      ricarica={() => {}} onBack={() => {}} ruoloUtente="programmatore" operatore="Stefano"
    />,
  );
}

describe("il modulo del coupon", () => {
  it("chiede se è di un rivenditore, e con quale livello", async () => {
    const p = await moduloCoupon();
    await attendi(150);
    expect(p.testo()).toContain("È il codice di un rivenditore: segue i suoi scaglioni");
    const spunta = p.nodo.querySelector("[data-e-rivenditore]");
    expect(spunta).toBeTruthy();
    expect(p.nodo.querySelector("[data-livello-rivenditore]"), "il livello si scegli solo dopo").toBeFalsy();
    await clicca(spunta);
    await attendi(120);
    const livello = p.nodo.querySelector("[data-livello-rivenditore]");
    expect(livello).toBeTruthy();
    expect([...livello.options].map((o) => o.value)).toEqual(LIVELLI.map((l) => l.codice));
  });

  it("scelto il livello, il valore lo scrive lui e non si batte a mano", async () => {
    const p = await moduloCoupon();
    await attendi(150);
    await clicca(p.nodo.querySelector("[data-e-rivenditore]"));
    await attendi(120);
    await scegli(p.nodo.querySelector("[data-livello-rivenditore]"), "professional");
    await attendi(120);
    const campo = p.nodo.querySelector("[data-valore-coupon]");
    expect(campo.value).toBe(String(nominalePct(diCodice("professional"), TETTO)));
    expect(campo.readOnly, "lo scrive il livello").toBe(true);
  });

  it("e scrive gli scaglioni che quel codice farà, prima di salvare", async () => {
    const p = await moduloCoupon();
    await attendi(150);
    await clicca(p.nodo.querySelector("[data-e-rivenditore]"));
    await attendi(120);
    await scegli(p.nodo.querySelector("[data-livello-rivenditore]"), "professional");
    await attendi(120);
    const testo = p.testo();
    expect(testo).toContain("da € 250 in su");
    expect(testo).toContain("da € 150 a € 249,99");
    expect(testo).toContain("da € 100 a € 149,99");
    expect(testo).toContain("nessuno sconto");
    // mai gli scaglioni sopra il suo livello: una Professional non
    // prende il 40% nemmeno con un ordine da duemila euro
    expect(p.nodo.querySelector('[data-scaglione="premium"]')).toBeFalsy();
    expect(p.nodo.querySelector('[data-scaglione="distributor"]')).toBeFalsy();
  });

  it("e il tipo di sconto non si tocca: un livello è per forza una percentuale", async () => {
    // Nata da una domanda del titolare: «alla riga successiva, tipo di
    // sconto, non devo mettere niente giusto?». No — ma la tendina era
    // rimasta premibile, e scegliere «Importo fisso sul carrello» dopo
    // il livello avrebbe salvato un coupon da 30 EURO al posto del 30%:
    // l'effetto che rimette «percent» guarda il livello, e il livello
    // non era cambiato.
    const p = await moduloCoupon();
    await attendi(150);
    await clicca(p.nodo.querySelector("[data-e-rivenditore]"));
    await attendi(120);
    await scegli(p.nodo.querySelector("[data-livello-rivenditore]"), "professional");
    await attendi(150);
    const tipo = p.nodo.querySelector("[data-tipo-sconto]");
    expect(tipo.value).toBe("percent");
    expect(tipo.disabled, "spenta: non c'è niente da scegliere").toBe(true);
    // e la base nemmeno si offre: la lingua del listino è il netto
    expect(p.testo()).not.toContain("La percentuale si legge");
  });

  it("non si può forzare: la sua legge sono gli scaglioni", async () => {
    const p = await moduloCoupon();
    await attendi(150);
    await clicca(p.nodo.querySelector("[data-e-rivenditore]"));
    await attendi(120);
    await scegli(p.nodo.querySelector("[data-livello-rivenditore]"), "professional");
    await attendi(150);
    expect(p.nodo.querySelector("[data-forza-sconto]")).toBeFalsy();
    expect(p.testo()).toContain("non si può forzare");
  });

  it("salvando scrive il livello e la spesa minima del livello", async () => {
    const scritte = [];
    rispondiCon({
      ...RISPOSTE,
      "/coupon": (corpo) => { if (corpo) scritte.push(corpo); return corpo ? [{ id: "nuovo" }] : []; },
      "/codici_emessi": () => [],
      "v_listino_rivenditori": [{ id: "p1", nome: "Arizona", blocco: "PIGMENTI", sconto_max_pct: 50, pubblico_netto: 30.16, pubblico_lordo: 36.8, costo: 10 }],
    });
    const p = await monta(
      <PaginaGeneraCoupon
        prodottiShop={[ARIZONA]} categorieProdotti={[]} prodottiCategorie={[]} coupon={[]}
        master={[]} corsiDate={[]} corsi={[]} location={[]} venditori={[]}
        ricarica={() => {}} onBack={() => {}} ruoloUtente="programmatore" operatore="Stefano"
      />,
    );
    await attendi(150);
    await scrivi(p.nodo.querySelector('input[placeholder="ES. BENVENUTO10"]'), "CLAUDIA30");
    await clicca(p.nodo.querySelector("[data-e-rivenditore]"));
    await attendi(120);
    await scegli(p.nodo.querySelector("[data-livello-rivenditore]"), "professional");
    await attendi(120);
    await clicca(p.tasto("Salva coupon"));
    await attendi(200);
    const payload = scritte.find((x) => x && x.codice === "claudia30");
    expect(payload, "il coupon è stato scritto").toBeTruthy();
    expect(payload.rivenditore_livello).toBe("professional");
    expect(Number(payload.valore)).toBe(30);
    // la spesa minima è per il SITO: WooCommerce porta una percentuale
    // sola e non sa fare le fasce, quindi sotto il minimo del livello
    // rifiuta il codice invece di scontare più del dovuto
    expect(Number(payload.spesa_minima)).toBe(250);
    expect(payload.forzato).toBe(false);
    // la tendina spenta è comodità; questa è la serratura, e vale anche
    // per una scheda aperta prima della pubblicazione
    expect(payload.tipo_sconto).toBe("percent");
  });
});

describe("le guardie che rileggono il codice", () => {
  const leggi = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

  it("la migrazione pretende un livello che esiste e vieta la forzatura", () => {
    const sql = leggi("supabase/migrations/20261202150000_il_codice_di_un_rivenditore_segue_i_suoi_scaglioni.sql");
    // senza la chiave esterna un livello scritto storto sconterebbe ZERO
    // in silenzio, dicendo «codice valido»
    expect(sql).toContain("references public.rivenditori_livelli (codice)");
    expect(sql).toContain("coupon_rivenditore_non_si_forza");
    expect(sql).toMatch(/rollback/i);
  });

  it("il codice di un rivenditore passa sempre dal listino, in tutti e tre i posti", () => {
    // Partner fa il 10% e la soglia dello sconto libero è 10: senza
    // questa eccezione quel codice sconterebbe PIATTO sul carrello e sul
    // sito, N2 Fixa compreso, che di margine non ne ha.
    expect(leggi("src/App.jsx")).toContain("const couponDiRivenditore = !!couponAttivo?.rivenditore_livello;");
    expect(leggi("supabase/functions/woo-crea-coupon/index.ts")).toContain("!!riga.rivenditore_livello");
    expect(leggi("supabase/functions/woo-aggiorna-coupon/index.ts")).toContain("!!riga.rivenditore_livello");
  });

  it("la fascia la calcola regole.js, non il banco per conto suo", () => {
    const app = leggi("src/App.jsx");
    expect(app).toContain('from "./rivenditori/regole.js"');
    expect(app).toContain("fasciaDelCarrello(suo, livelliRivenditori, nettoCarrelloAlLivello");
    // nessun minimo d'ordine scritto a mano in App.jsx: le soglie si
    // cambiano dalla pagina dei listini
    expect(app).not.toContain("riassortimento_minimo_eur: ");
  });
});
