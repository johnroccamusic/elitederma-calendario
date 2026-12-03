// LE IMMAGINI DENTRO IL TESTO DI UNA CAMPAGNA. 01/12/2026.
//
// Il titolare: «nell'editor della mailing list che abbiamo costruito puoi
// fare in modo che io possa inserire immagini nel testo?».
//
// Il tasto c'era e chiedeva un INDIRIZZO: l'immagine doveva essere gia'
// online da qualche parte. Queste prove guardano le tre cose che fanno
// la differenza fra un'immagine che arriva e una che si vede solo a chi
// l'ha scritta:
//
//   * `data:` e `blob:` non devono poter entrare nel testo. Incollando
//     uno screenshot il browser li mette da se', l'anteprima li mostra
//     benissimo (e' la stessa scheda) e nelle caselle di ventiquattromila
//     persone non arriva niente;
//   * quello che non si sa convertire si RIFIUTA (una foto HEIC dal Mac
//     non la disegna nessun programma di posta);
//   * l'immagine non sparisce dalla parte in testo della mail.
import { describe, it, expect } from "vitest";
import React from "react";
import ComponiMail from "../src/crm/ComponiMail.jsx";
import {
  altDaNome, indirizzoBuono, LARGHEZZA_MAIL, nomeArchivio, peso, preparaImmagine, tagImmagine,
} from "../src/crm/immagine-mail.js";
import { htmlInTesto } from "../supabase/functions/_shared/email.js";
import { monta, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const CAMPAGNA = {
  id: "c9", nome: "Campagna di prova", oggetto: "{nome}, novità",
  corpo_html: "<p>Ciao {nome}</p>", stato: "bozza", inviate: 0, fallite: 0, filtri: {},
};

// scegliere un file: in jsdom `files` non si scrive, si appoggia
const scegliFile = async (input, file) => {
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  const { act } = await import("react");
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await attendi();
};

// incollare: React ascolta alla radice, quindi basta un evento che bolle
// con il suo `clipboardData` appoggiato sopra
const incolla = async (nodo, items) => {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", { value: { items }, configurable: true });
  const { act } = await import("react");
  await act(async () => { nodo.dispatchEvent(ev); });
  await attendi();
  return ev;
};

// Il secchio non passa da `rispondiCon`, e il motivo vale per chiunque
// provi un caricamento: quel banco fa `JSON.parse` del corpo della
// richiesta, e il corpo di un upload e' un file. Qui si intercetta solo
// l'indirizzo dello storage e il resto si lascia al banco di sempre.
const fintoStorage = (registro) => {
  rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
  const prima = globalThis.fetch;
  const mio = async (url, opz = {}) => {
    const u = String(url);
    if (u.includes("/storage/v1/object")) {
      registro.push(u);
      return new Response(JSON.stringify({ Key: "campagne-immagini/x" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return prima(url, opz);
  };
  globalThis.fetch = mio;
  globalThis.window.fetch = mio;
};

describe("il tag che finisce nella mail", () => {
  it("porta la larghezza come ATTRIBUTO e non sfonda la colonna su un telefono", () => {
    const t = tagImmagine({ url: "https://x.it/a.jpg", alt: "Locandina", larghezza: 1120 });
    // Outlook sul CSS delle immagini fa quello che vuole, l'attributo lo rispetta
    expect(t).toContain(`width="${LARGHEZZA_MAIL}"`);
    expect(t).toContain("max-width:100%");
    expect(t).toContain("height:auto");
    expect(t).toContain("display:block");
  });

  it("un'immagine piccola non si gonfia", () => {
    expect(tagImmagine({ url: "https://x.it/logo.png", larghezza: 240 })).toContain('width="240"');
  });

  it("l'alt si protegge: un apice nel nome del file romperebbe il tag", () => {
    const t = tagImmagine({ url: "https://x.it/a.jpg", alt: 'il "grande" sconto' });
    expect(t).toContain("&quot;grande&quot;");
    expect(t.match(/alt="/g)).toHaveLength(1);
  });
});

describe("solo indirizzi che un programma di posta sa aprire", () => {
  it("accetta http e https", () => {
    expect(indirizzoBuono(" https://x.it/a.jpg ")).toBe("https://x.it/a.jpg");
    expect(indirizzoBuono("http://x.it/a.jpg")).toBe("http://x.it/a.jpg");
  });

  it("rifiuta data:, blob: e javascript:, che sono i tre modi di non arrivare", () => {
    expect(indirizzoBuono("data:image/png;base64,iVBORw0KGgo=")).toBe("");
    expect(indirizzoBuono("blob:https://app.it/9a7f")).toBe("");
    expect(indirizzoBuono("javascript:alert(1)")).toBe("");
    expect(indirizzoBuono("x.it/a.jpg")).toBe("");
  });
});

describe("il nome in archivio", () => {
  it("l'estensione la decide il tipo VERO, non quello scritto nel nome", () => {
    // una foto HEIC convertita in JPEG e chiamata .heic e' il guasto dei
    // documenti d'identita' del 25/10/2026
    expect(nomeArchivio("IMG_0042.HEIC", "image/jpeg", 1000)).toBe("1000-img-0042.jpg");
    expect(nomeArchivio("logo.jpg", "image/png", 1000)).toBe("1000-logo.png");
  });

  it("accenti e spazi non diventano un indirizzo storto", () => {
    expect(nomeArchivio("Locandina Però 2026.png", "image/png", 7)).toBe("7-locandina-pero-2026.png");
  });

  it("due file con lo stesso nome non si sovrascrivono", () => {
    expect(nomeArchivio("locandina.jpg", "image/jpeg", 1)).not.toBe(nomeArchivio("locandina.jpg", "image/jpeg", 2));
  });
});

describe("il testo alternativo", () => {
  it("è il nome del file, leggibile", () => {
    expect(altDaNome("Locandina-PMU-Roma.jpg")).toBe("Locandina PMU Roma");
  });

  it("ma «IMG_1234» non dice niente e non si spaccia per una descrizione", () => {
    expect(altDaNome("IMG_1234.jpg")).toBe("immagine");
    expect(altDaNome("Schermata 2026-12-01.png")).toBe("immagine");
  });
});

describe("la foto, prima di partire", () => {
  // in jsdom non ci sono ne' createImageBitmap ne' una tela che disegna:
  // e' esattamente il caso «non sono riuscito a convertirla»
  it("quello che i programmi di posta non disegnano si RIFIUTA, invece di partire", async () => {
    const heic = new File(["x".repeat(200)], "IMG_1.HEIC", { type: "image/heic" });
    const esito = await preparaImmagine(heic);
    expect(esito.errore).toBeTruthy();
    expect(esito.errore).toMatch(/JPEG/);
    expect(esito.blob).toBeUndefined();
  });

  it("un JPEG leggero passa com'è", async () => {
    const jpg = new File(["x".repeat(5000)], "locandina.jpg", { type: "image/jpeg" });
    const esito = await preparaImmagine(jpg);
    expect(esito.errore).toBeUndefined();
    expect(esito.tipo).toBe("image/jpeg");
  });

  it("una GIF non si tocca: ridisegnarla butterebbe l'animazione", async () => {
    const gif = new File(["x".repeat(900)], "ciao.gif", { type: "image/gif" });
    const esito = await preparaImmagine(gif);
    expect(esito.intatta).toBe(true);
    expect(esito.tipo).toBe("image/gif");
  });

  it("troppo pesante si dice, coi chili scritti", async () => {
    const grosso = new File(["x".repeat(2 * 1024 * 1024 + 10)], "foto.jpg", { type: "image/jpeg" });
    const esito = await preparaImmagine(grosso);
    expect(esito.errore).toMatch(/2,0 MB|pesa/);
    expect(esito.blob).toBeUndefined();
  });

  it("i chili si leggono come li direbbe una persona", () => {
    expect(peso(2048)).toBe("2 KB");
    expect(peso(1572864)).toBe("1,5 MB");
  });
});

describe("l'immagine non sparisce dalla parte in TESTO della mail", () => {
  it("una mail di sola locandina non resta vuota", () => {
    expect(htmlInTesto('<p>Ciao</p><img src="https://x.it/a.jpg" alt="Locandina PMU" width="560" />'))
      .toBe("Ciao\n\n[immagine: Locandina PMU]");
    expect(htmlInTesto('<img src="https://x.it/a.jpg">')).toBe("[immagine]");
  });

  it("una locandina che si preme porta con sé il suo indirizzo", () => {
    expect(htmlInTesto('<a href="https://elitederma.shop"><img src="https://x.it/a.jpg" alt="Locandina"></a>'))
      .toBe("[immagine: Locandina] (https://elitederma.shop)");
  });

  it("il resto del testo non è cambiato", () => {
    expect(htmlInTesto('<h2>Titolo</h2><ul><li>uno</li><li>due</li></ul><p>vai <a href="https://x.it">qui</a></p>'))
      .toBe("Titolo\n• uno\n• due\nvai qui (https://x.it)");
  });
});

describe("il gesto, nell'editor vero", () => {
  it("il tasto È il campo file: su iPhone è l'unica forma che funziona sempre", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const label = nodo.querySelector("[data-carica-immagine]");
    expect(label).toBeTruthy();
    expect(label.tagName.toLowerCase()).toBe("label");
    expect(label.querySelector('input[type="file"]')).toBeTruthy();
    // e resta la strada per un'immagine che è già online
    expect([...nodo.querySelectorAll("button")].some((b) => /da indirizzo/i.test(b.textContent))).toBe(true);
  });

  it("scelto un file, l'immagine va nel secchio della campagna e nel testo entra il suo INDIRIZZO", async () => {
    const chiamate = [];
    fintoStorage(chiamate);
    const { nodo } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    await scegliFile(
      nodo.querySelector('[data-carica-immagine] input[type="file"]'),
      new File(["x".repeat(3000)], "Locandina PMU.jpg", { type: "image/jpeg" }),
    );
    const caricata = chiamate.find((u) => u.includes("campagne-immagini"));
    expect(caricata).toBeTruthy();
    expect(caricata).toContain("/c9/"); // una cartella per campagna
    expect(caricata).toMatch(/-locandina-pmu\.jpg/);
    const html = nodo.querySelector("[data-editor]").innerHTML;
    expect(html).toContain("<img");
    expect(html).toContain("/storage/v1/object/public/campagne-immagini/");
    expect(html).toContain('alt="Locandina PMU"');
    expect(nodo.querySelector("[data-errore-immagine]")).toBeFalsy();
  });

  it("INCOLLANDO uno screenshot non resta un data: — si carica, come un file scelto a mano", async () => {
    const chiamate = [];
    fintoStorage(chiamate);
    const { nodo } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const editor = nodo.querySelector("[data-editor]");
    const file = new File(["x".repeat(2000)], "Schermata.png", { type: "image/png" });
    const ev = await incolla(editor, [{ kind: "file", type: "image/png", getAsFile: () => file }]);
    // il browser NON deve fare da sé: da sé mette un data: o un blob:
    expect(ev.defaultPrevented).toBe(true);
    expect(chiamate.some((u) => u.includes("campagne-immagini"))).toBe(true);
    const html = editor.innerHTML;
    expect(html).toContain("/storage/v1/object/public/campagne-immagini/");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("blob:");
  });

  it("incollare del TESTO resta quello che è sempre stato: lo fa il browser", async () => {
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    const ev = await incolla(nodo.querySelector("[data-editor]"), [{ kind: "string", type: "text/plain" }]);
    expect(ev.defaultPrevented).toBe(false);
  });

  it("una foto che non si sa convertire si legge, e non carica NIENTE", async () => {
    const chiamate = [];
    fintoStorage(chiamate);
    const { nodo } = await monta(<ComponiMail campagnaIniziale={CAMPAGNA} />);
    await scegliFile(
      nodo.querySelector('[data-carica-immagine] input[type="file"]'),
      new File(["x".repeat(400)], "IMG_9.HEIC", { type: "image/heic" }),
    );
    expect(nodo.querySelector("[data-errore-immagine]").textContent).toMatch(/JPEG/);
    expect(chiamate.some((u) => u.includes("campagne-immagini"))).toBe(false);
    expect(nodo.querySelector("[data-editor]").innerHTML).not.toContain("<img");
  });

  it("su una campagna in invio si carica, perché il testo si corregge", async () => {
    // IL 01/12/2026 QUESTA PROVA DICEVA IL CONTRARIO, insieme al blocco
    // del 24/11 su tutta la scrittura. Il 03/12 il titolare, con 4.508
    // mail ancora in coda: «mi attivi la possibilità di scrivere nel
    // messaggio». Aperto il testo, le immagini sono parte del testo —
    // tenerle chiuse vorrebbe dire poter correggere una parola e non
    // poter sostituire la locandina sbagliata che le sta accanto.
    // Quello che protegge chi ha già ricevuto non è il lucchetto: è
    // l'archivio del testo di prima (`crm_campagna_cambia_testo`).
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [], crm_campagne_riepilogo: [] });
    const { nodo } = await monta(<ComponiMail campagnaIniziale={{ ...CAMPAGNA, stato: "in_invio", inviate: 200 }} />);
    expect(nodo.querySelector('[data-carica-immagine] input[type="file"]').disabled).toBe(false);
  });

  it("ma su una campagna SPEDITA no: lì non parte più niente", async () => {
    // riscrivere il testo di una campagna chiusa non cambierebbe nessuna
    // mail: cambierebbe solo la memoria di che cosa è stato mandato
    rispondiCon({ intestazione_societa: {}, crm_campagne_destinatari: [] });
    const { nodo } = await monta(<ComponiMail campagnaIniziale={{ ...CAMPAGNA, stato: "inviata", inviate: 200 }} />);
    expect(nodo.querySelector('[data-carica-immagine] input[type="file"]').disabled).toBe(true);
  });
});
