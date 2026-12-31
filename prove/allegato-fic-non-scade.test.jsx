// «QUANDO QUI APRO L'ALLEGATO DI FATTURE IN CLOUD MI DA' ERRORE»
// (31/12/2026).
//
// Il titolare, dalla scheda di una fattura ricevuta. Quello che si apriva
// in una scheda nuova:
//
//   <Error><Code>ExpiredToken</Code>
//   <Message>The provided token has expired.</Message></Error>
//
// Il tasto apriva `payload_raw.attachment_url`, cioe' l'indirizzo com'era
// il giorno del sync. Misurato sull'archivio prima di toccare niente:
// 856 fatture, 856 con quell'indirizzo, 856 firmati Amazon con
// `X-Amz-Expires=86400` — ventiquattro ore. **Non poteva riuscire su
// nessuna**, fuori dal giorno in cui quella fattura era stata
// sincronizzata.
//
// E tutti e 856 gli allegati sono XML (la FatturaPA dello SdI), zero con
// un'anteprima: anche fresco, quell'indirizzo apre l'albero XML grezzo —
// «Sembra che il file XML specificato non abbia un foglio di stile
// associato», la seconda cosa che si leggeva.
//
// La correzione: il gesto sta in un posto solo (src/spese/documento-fic.js)
// e lo usano tutti e tre i punti che lo offrono. Gli altri due lo facevano
// gia' giusto: il difetto stava nella terza copia.
import { describe, it, expect, vi } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ModaleOriginaleFic } from "../src/App.jsx";
import {
  apriDocumentoOriginaleFic,
  apriFinestraDocumento,
  mostraDocumentoNellaFinestra,
} from "../src/spese/documento-fic.js";
import { monta, attendi, clicca } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const RADICE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sorgente = (f) => fs.readFileSync(path.join(RADICE, f), "utf8");

// L'indirizzo vero di un allegato come Fatture in Cloud lo manda: un link
// firmato che scade dopo 24 ore. Quello che c'era dentro `payload_raw`.
const URL_SCADUTO = "https://fic-attachments.s3.eu-west-1.amazonaws.com/x/fattura.xml"
  + "?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=86400&X-Amz-Signature=deadbeef";

const XML = `<?xml version="1.0"?><p:FatturaElettronica xmlns:p="x">
<FatturaElettronicaHeader><CedentePrestatore><DatiAnagrafici>
<IdFiscaleIVA><IdCodice>05348130658</IdCodice></IdFiscaleIVA>
<Anagrafica><Denominazione>ARANEA SRL</Denominazione></Anagrafica>
</DatiAnagrafici><Sede><Indirizzo>Via Prova</Indirizzo><NumeroCivico>1</NumeroCivico>
<CAP>00100</CAP><Comune>Roma</Comune><Provincia>RM</Provincia></Sede>
</CedentePrestatore></FatturaElettronicaHeader><FatturaElettronicaBody>
<DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Numero>12</Numero>
<Data>2026-12-18</Data><ImportoTotaleDocumento>2294.21</ImportoTotaleDocumento></DatiGeneraliDocumento>
<DatiPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento>
<IBAN>IT60X0542811101000000123456</IBAN></DettaglioPagamento></DatiPagamento>
</FatturaElettronicaBody></p:FatturaElettronica>`;

const FATTURA = {
  id: "f1", fic_id: 501877000, fornitore_nome: "ARANEA SRL", numero_documento: "12",
  data_documento: "2026-12-18", totale: 2294.21, fattura_elettronica: true,
  payload_raw: {
    type: "expense", date: "2026-12-18", invoice_number: "12",
    currency: { id: "EUR", name: "Euro", symbol: "€" },
    entity: { name: "ARANEA SRL", vat_number: "05348130658" },
    amount_net: 1880.5, amount_vat: 413.71, amount_gross: 2294.21,
    items_list: [{ name: "Busta in carta", qty: 1000, amount_net: 1880.5 }],
    payments_list: [{ amount: 2294.21, status: "not_paid", due_date: "2026-12-18" }],
    // l'indirizzo scaduto che il tasto apriva
    attachment_url: URL_SCADUTO,
  },
};

// Una finestra finta che si lascia scrivere, come quella vera.
function finestraFinta() {
  const scritto = [];
  return {
    scritto,
    opener: {},
    location: { href: "", replace(u) { this.href = u; } },
    document: { open() {}, close() {}, write(t) { scritto.push(t); } },
    get contenuto() { return scritto.join(""); },
  };
}

describe("il gesto: l'allegato si chiede fresco", () => {
  it("non apre MAI l'indirizzo salvato nel payload", async () => {
    const finestra = finestraFinta();
    const invoke = vi.fn(async () => ({ data: { tipo: "xml", xml: XML }, error: null }));
    await apriDocumentoOriginaleFic(501877000, { finestra, invoke, renderHtml: () => "<html>fattura</html>" });
    // quello che e' finito nella finestra non e' l'indirizzo scaduto
    expect(finestra.contenuto).not.toContain("X-Amz-Expires");
    expect(finestra.location.href).toBe("");
    expect(invoke).toHaveBeenCalledWith("fic-documento-allegato", { body: { ficId: 501877000 } });
  });

  it("una fattura elettronica si apre LEGGIBILE, non come albero XML", async () => {
    const finestra = finestraFinta();
    const invoke = async () => ({ data: { tipo: "xml", xml: XML }, error: null });
    const esito = await apriDocumentoOriginaleFic(1, {
      finestra, invoke, renderHtml: (x) => `<html><body>reso: ${x.includes("TD01")}</body></html>`,
    });
    expect(esito.ok).toBe(true);
    expect(finestra.contenuto).toContain("reso: true");
    expect(finestra.contenuto).not.toContain("<p:FatturaElettronica");
  });

  it("l'XML gia' letto si riusa: nessun secondo giro a Fatture in Cloud", async () => {
    const finestra = finestraFinta();
    const invoke = vi.fn();
    const esito = await apriDocumentoOriginaleFic(1, {
      finestra, invoke, xmlGiaLetto: XML, renderHtml: () => "<html>dalla copia</html>",
    });
    expect(esito.ok).toBe(true);
    expect(invoke).not.toHaveBeenCalled();
    expect(finestra.contenuto).toContain("dalla copia");
  });

  it("un allegato che non e' XML (un PDF) si apre al suo indirizzo, senza opener", async () => {
    const finestra = finestraFinta();
    const invoke = async () => ({ data: { tipo: "url", url: "https://esempio/x.pdf" }, error: null });
    const esito = await apriDocumentoOriginaleFic(1, { finestra, invoke, renderHtml: () => "" });
    expect(esito.ok).toBe(true);
    expect(finestra.location.href).toBe("https://esempio/x.pdf");
    expect(finestra.opener).toBe(null);
  });

  it("il motivo di un rifiuto si legge, invece di «non-2xx»", async () => {
    const finestra = finestraFinta();
    const invoke = async () => ({ data: { errore: "Fatture in Cloud ha risposto 404" }, error: null });
    const esito = await apriDocumentoOriginaleFic(1, { finestra, invoke, renderHtml: () => "" });
    expect(esito.ok).toBe(false);
    expect(esito.errore).toContain("404");
    expect(finestra.contenuto).toContain("404");
  });

  it("un errore senza corpo non lascia la finestra bianca", async () => {
    const finestra = finestraFinta();
    const invoke = async () => { throw new Error("rete caduta"); };
    const esito = await apriDocumentoOriginaleFic(1, { finestra, invoke, renderHtml: () => "" });
    expect(esito.ok).toBe(false);
    expect(finestra.contenuto).toContain("Non sono riuscito ad aprire la fattura");
  });

  it("senza fic_id non si chiede niente e lo si dice", async () => {
    const finestra = finestraFinta();
    const invoke = vi.fn();
    const esito = await apriDocumentoOriginaleFic(null, { finestra, invoke, renderHtml: () => "" });
    expect(esito.ok).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("col popup bloccato (nessuna finestra) non esplode e dice perche'", async () => {
    const invoke = async () => ({ data: { tipo: "xml", xml: XML }, error: null });
    const esito = await apriDocumentoOriginaleFic(1, { finestra: null, invoke, renderHtml: () => "<html>x</html>" });
    expect(esito.ok).toBe(false);
    expect(esito.errore).toContain("bloccato la finestra");
  });

  it("la finestra si apre VUOTA e subito: dentro il gesto, non dopo l'attesa", () => {
    // e' la lezione del 22/10 e dell'1/12: aperta dopo l'await, su iPhone
    // la mangia il blocco dei popup.
    const aperture = [];
    const win = { open: (url, target) => { aperture.push([url, target]); return finestraFinta(); } };
    const f = apriFinestraDocumento(win);
    expect(aperture).toEqual([["", "_blank"]]);
    expect(f.contenuto).toContain("Fatture in Cloud");
  });

  it("una finestra che non si lascia scrivere non fa fallire il gesto", () => {
    const rotta = { document: { open() {}, close() {}, write() { throw new Error("no"); } } };
    expect(() => mostraDocumentoNellaFinestra(rotta, { tipo: "xml", html: "<p>x</p>" })).toThrow();
    // ma l'apertura sì: una finestra che rifiuta il messaggio di attesa
    // resta comunque buona per il documento
    const win = { open: () => ({ document: { write() { throw new Error("no"); } } }) };
    expect(() => apriFinestraDocumento(win)).not.toThrow();
  });
});

describe("la scheda della fattura, montata e premuta", () => {
  it("il tasto apre la fattura resa leggibile, e non l'indirizzo scaduto", async () => {
    rispondiCon({ "fic-documento-allegato": { tipo: "xml", xml: XML } });
    const aperte = [];
    const finestra = finestraFinta();
    window.open = (url, target) => { aperte.push([url, target]); return finestra; };

    const v = await monta(<ModaleOriginaleFic fattura={FATTURA} fornitori={[]} onChiudi={() => {}} />);
    await attendi(80);
    const tasto = v.tasto("Vedi documento originale");
    expect(tasto).toBeTruthy();
    await clicca(tasto);
    await attendi(80);

    // una finestra sola, aperta vuota, e dentro la fattura — non l'URL S3
    expect(aperte).toEqual([["", "_blank"]]);
    expect(finestra.contenuto).toContain("ARANEA SRL");
    expect(finestra.contenuto).not.toContain("X-Amz-Expires");
    await v.smonta();
  });

  it("il tasto non si chiama piu' «su Fatture in Cloud»: non ci porta", async () => {
    rispondiCon({ "fic-documento-allegato": { tipo: "xml", xml: XML } });
    const v = await monta(<ModaleOriginaleFic fattura={FATTURA} fornitori={[]} onChiudi={() => {}} />);
    await attendi(80);
    expect(v.testo()).toContain("Vedi documento originale");
    expect(v.testo()).not.toContain("Apri l’allegato su Fatture in Cloud");
    await v.smonta();
  });

  it("il tasto c'e' anche se nel payload l'indirizzo non c'era", async () => {
    rispondiCon({ "fic-documento-allegato": { tipo: "xml", xml: XML } });
    const senzaUrl = { ...FATTURA, payload_raw: { ...FATTURA.payload_raw, attachment_url: null } };
    const v = await monta(<ModaleOriginaleFic fattura={senzaUrl} fornitori={[]} onChiudi={() => {}} />);
    await attendi(80);
    // l'allegato si chiede a Fatture in Cloud col fic_id, non al payload
    expect(v.tasto("Vedi documento originale")).toBeTruthy();
    await v.smonta();
  });

  it("se non riesce, lo dice nella scheda invece di tacere", async () => {
    rispondiCon({
      "fic-documento-allegato": (corpo) => (corpo?.ficId
        ? new Response(JSON.stringify({ errore: "Nessun allegato disponibile per questo documento." }), { status: 404 })
        : {}),
    });
    window.open = () => finestraFinta();
    const v = await monta(<ModaleOriginaleFic fattura={FATTURA} fornitori={[]} onChiudi={() => {}} />);
    await attendi(80);
    await clicca(v.tasto("Vedi documento originale"));
    await attendi(80);
    expect(v.testo()).toContain("Nessun allegato disponibile");
    await v.smonta();
  });
});

// LE GUARDIE. Nessuna prova che monti una pagina avrebbe visto questo
// guasto da sola: il componente mostrava fedelmente l'indirizzo che gli
// arrivava, ed era scaduto. Il difetto stava nel collegamento — e li'
// arrivano solo le prove che rileggono il codice.
describe("le guardie", () => {
  const app = sorgente("src/App.jsx");

  it("nessuno apre in una finestra un indirizzo preso dal payload", () => {
    // le uniche righe che nominano quell'indirizzo devono essere commenti
    const colpevoli = app.split("\n").filter((r) => {
      const codice = r.replace(/\/\/.*$/, "").trim();
      return /attachment_url|attachment_preview_url/.test(codice);
    });
    expect(colpevoli).toEqual([]);
  });

  it("tutti e tre i punti passano dal gesto scritto una volta sola", () => {
    const usi = (app.match(/apriDocumentoOriginaleFic\(/g) || []).length;
    // l'import piu' i tre punti che lo chiamano
    expect(usi).toBeGreaterThanOrEqual(3);
    // e nessuno rifa' il giro per conto suo: l'unica `invoke` diretta che
    // resta e' quella che legge l'IBAN all'apertura della scheda, che non
    // apre niente
    const dirette = (app.match(/invoke\("fic-documento-allegato"/g) || []).length;
    expect(dirette).toBe(1);
  });

  it("l'XML dello SdI non finisce mai nell'HTML senza escaping", () => {
    // `euro()` ha un ripiego per i valori che non sono numeri: quelli
    // arrivano dall'XML, cioe' da fuori.
    const riga = app.split("\n").find((r) => r.includes("const euro = (v) =>") && r.includes("toLocaleString"));
    expect(riga).toBeTruthy();
    expect(riga).toContain("esc(v)");
  });
});
