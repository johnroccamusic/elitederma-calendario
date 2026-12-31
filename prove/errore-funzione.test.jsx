// IL MOTIVO DI UN ERRORE ARRIVA A CHI GUARDA.
//
// L'8/11/2026 l'assistente ha risposto «Edge Function returned a non-2xx
// status code» a chi aveva scritto il nome di un prodotto. La funzione
// aveva detto perche' — nel corpo della risposta, con `{ ok: false,
// errore }` e stato 502 — ma `supabase.functions.invoke` quel corpo lo
// appende a `error.context` e lascia `data` nullo, quindi il pannello
// mostrava `error.message`, che e' sempre la stessa frase inutile.
//
// Un errore che non dice niente manda a cercare il guasto nel posto
// sbagliato: e' costata una diagnosi.
import { describe, it, expect } from "vitest";
import React from "react";
import AssistenteRegole from "../src/regole/AssistenteRegole.jsx";
import ChiediAiDati from "../src/statistiche/ChiediAiDati.jsx";
import { dettaglioErroreFunzione, forseNonPubblicata, testoErroreFunzione, statoErroreFunzione, testoLeggibile } from "../src/errore-funzione.js";
import { monta, clicca, scrivi, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const rifiuto = (corpo, stato = 502) =>
  new Response(JSON.stringify(corpo), { status: stato, headers: { "Content-Type": "application/json" } });

describe("il motivo di un errore di edge function", () => {
  it("legge il motivo dal corpo della risposta, non da error.message", async () => {
    const error = { message: "Edge Function returned a non-2xx status code", context: rifiuto({ ok: false, errore: "Il modello ha risposto 429: rate limit" }) };
    expect(await testoErroreFunzione(error)).toBe("Il modello ha risposto 429: rate limit");
    expect(statoErroreFunzione(error)).toBe(502);
  });

  it("se il corpo non e' JSON tiene il messaggio che c'e'", async () => {
    const error = { message: "Failed to send a request to the Edge Function", context: new Response("<html>", { status: 504 }) };
    expect(await testoErroreFunzione(error)).toBe("Failed to send a request to the Edge Function");
  });

  // LA RICHIESTA CHE NON PARTE AFFATTO (01/12/2026). Il titolare ha
  // ripremuto «Fai la copia» e ha letto «Failed to send a request to the
  // Edge Function». Misurato lo stesso giorno: il controllo preliminare
  // del browser (preflight) davanti a una funzione NON pubblicata
  // riceve 404 — e un preflight deve rispondere 2xx — quindi la chiamata
  // viene bloccata prima di partire e a JavaScript non arriva nessun
  // corpo. Il riconoscimento del 27/11, che legge `code: NOT_FOUND` dal
  // corpo, dal browser non puo' scattare mai.
  it("quando la richiesta non parte, nomina TUTTE E DUE le cause", async () => {
    class FintoFetchError extends Error {
      constructor() {
        super("Failed to send a request to the Edge Function");
        this.name = "FunctionsFetchError";
        // e `context` C'E': dentro c'e' l'errore del fetch, non una
        // risposta. Guardare se esiste non basterebbe.
        this.context = new TypeError("Load failed");
      }
    }
    const { testo, senzaRisposta, nonPubblicata, stato } = await dettaglioErroreFunzione(new FintoFetchError());
    expect(senzaRisposta).toBe(true);
    expect(stato).toBe(null);
    expect(testo).toContain("non è nemmeno partita");
    expect(testo).toContain("connessione");
    expect(testo).toContain("non è pubblicata sul server");
    // non si spaccia per un fatto quello che sono due ipotesi
    expect(nonPubblicata).toBe(false);
    // e non resta la frase che non dice niente
    expect(testo).not.toContain("Failed to send a request");
  });

  it("il 404 della piattaforma resta un FATTO, non un'ipotesi", async () => {
    const error = { message: "Edge Function returned a non-2xx status code", context: rifiuto({ code: "NOT_FOUND", message: "Requested function was not found" }, 404) };
    const d = await dettaglioErroreFunzione(error);
    expect(d.nonPubblicata).toBe(true);
    expect(d.senzaRisposta).toBe(false);
    expect(await forseNonPubblicata(error)).toBe(true);
  });

  it("una risposta che c'è e non si legge NON è una richiesta che non parte", async () => {
    // 504 con dentro dell'HTML: il server ha risposto, quindi la causa
    // non è il preflight e dirlo manderebbe a cercare la cosa sbagliata
    const error = { message: "Failed to send a request to the Edge Function", context: new Response("<html>", { status: 504 }) };
    const d = await dettaglioErroreFunzione(error);
    expect(d.senzaRisposta).toBe(false);
    expect(await forseNonPubblicata(error)).toBe(false);
  });

  it("senza nemmeno un messaggio non resta muto", async () => {
    expect(await testoErroreFunzione(null)).toBe("Non riuscito.");
    expect(statoErroreFunzione(null)).toBe(null);
  });

  it("l'assistente mostra il motivo vero, e non la frase «non-2xx»", async () => {
    rispondiCon({
      "rest/v1/regolamenti": [],
      "functions/v1/assistente-regole": () => rifiuto({ ok: false, errore: "Il modello ha risposto 429: numero di richieste superato" }),
    });
    const p = await monta(<AssistenteRegole ruolo="programmatore" chi="Admin" />);
    await clicca(p.nodo.querySelector('[data-campo="assistente-regole"]'));
    await scrivi(p.nodo.querySelector('[data-campo="domanda-regole"]'), "pigmento nero");
    await clicca(p.tasto("Chiedi")); await attendi(120);
    const t = p.nodo.querySelector('[data-campo="scambio"]').textContent;
    expect(t).toContain("429");
    expect(t).toContain("numero di richieste superato");
    expect(t).not.toContain("non-2xx");
    await p.smonta();
  });

  it("e lo mostra anche «Chiedi ai dati»", async () => {
    rispondiCon({ "functions/v1/analisi-domanda": () => rifiuto({ ok: false, errore: "La query non e' ammessa su quella vista" }) });
    const p = await monta(<ChiediAiDati chi="Admin" />);
    await scrivi(p.nodo.querySelector('[data-campo="domanda"]'), "quanti pigmenti a ottobre");
    await clicca(p.tasto("Chiedi")); await attendi(120);
    expect(p.testo()).toContain("non e' ammessa su quella vista");
    expect(p.testo()).not.toContain("non-2xx");
    await p.smonta();
  });
});

// UN MOTIVO CHE E' UNA PAGINA HTML (31/12/2026).
//
// Premendo «Vedi documento originale» la sera del 31/12 il titolare ha
// letto un muro di HTML: Fatture in Cloud era sospeso per manutenzione e
// ha risposto 503 con la sua pagina di cortesia, che la nostra funzione
// riporta cosi' com'e' dentro il motivo. L'informazione era giusta e
// importante — il servizio torna alle 13.00 dell'1/1/2027 — e nessuno
// l'avrebbe letta.
const PAGINA_503 = `<!DOCTYPE html>
<html lang="it">
<head><meta charset="utf-8"><title>Servizio temporaneamente non disponibile</title>
<style>body { font-family: sans-serif }</style></head>
<body>
  <h1>Servizio temporaneamente non disponibile</h1>
  <p>Dalle ore 17.00 di questa sera alle ore 13.00 di domani 1/1/2027 il servizio &egrave;
  temporaneamente sospeso per consentire interventi straordinari di verifica e
  rafforzamento delle misure di sicurezza.</p>
  <p>Ci scusiamo per il disagio.</p>
<script>var x = 1 < 2;</script>
</body></html>`;

describe("un messaggio che e' una pagina si legge", () => {
  it("di una pagina HTML tiene il testo e butta i tag", () => {
    const letto = testoLeggibile(`Fatture in Cloud ha risposto 503: ${PAGINA_503}`);
    expect(letto).toContain("Fatture in Cloud ha risposto 503:");
    expect(letto).toContain("alle ore 13.00 di domani 1/1/2027");
    expect(letto).toContain("Ci scusiamo per il disagio");
    expect(letto).not.toContain("<");
    expect(letto).not.toContain("DOCTYPE");
    expect(letto).not.toContain("font-family");
  });

  it("il titolo della pagina non si legge due volte", () => {
    const letto = testoLeggibile(`Fatture in Cloud ha risposto 503: ${PAGINA_503}`);
    const quante = letto.split("Servizio temporaneamente non disponibile").length - 1;
    expect(quante).toBe(1);
  });

  it("un messaggio normale torna identico, anche con un minore dentro", () => {
    expect(testoLeggibile("Il modello ha risposto 429: rate limit")).toBe("Il modello ha risposto 429: rate limit");
    expect(testoLeggibile("la quantita' deve essere < 10")).toBe("la quantita' deve essere < 10");
    expect(testoLeggibile("")).toBe("");
    expect(testoLeggibile(null)).toBe("");
  });

  it("una pagina lunghissima si accorcia invece di riempire il riquadro", () => {
    const lunga = `<html><body><p>${"parola ".repeat(400)}</p></body></html>`;
    const letto = testoLeggibile(lunga);
    expect(letto.length).toBeLessThanOrEqual(400);
    expect(letto.endsWith("\u2026")).toBe(true);
  });

  it("una pagina senza testo non diventa un errore muto", () => {
    const letto = testoLeggibile("<html><body><script>var a = 1;</script></body></html>");
    expect(letto.trim().length).toBeGreaterThan(0);
  });

  it("e il motivo che arriva a chi guarda e' gia' leggibile", async () => {
    const error = {
      message: "Edge Function returned a non-2xx status code",
      context: rifiuto({ errore: `Fatture in Cloud ha risposto 503: ${PAGINA_503}` }),
    };
    const { testo } = await dettaglioErroreFunzione(error);
    expect(testo).toContain("13.00 di domani 1/1/2027");
    expect(testo).not.toContain("<");
  });
});
