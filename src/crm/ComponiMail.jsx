// COMPONI MAIL (Fase 4 del CRM, 30/10/2026): dalla lista contatti
// filtrata nasce una campagna. Si scrive il testo, si guarda come arriva,
// la si manda a se stessi, si congelano i destinatari, si spedisce.
//
// L'EDITOR E' IL BROWSER. Niente librerie: un'area `contentEditable` con
// i comandi che un'email sopporta davvero (grassetto, corsivo, titolo,
// elenco, link, immagine da indirizzo). L'HTML che ne esce e' quello che
// parte, dentro la cornice di tutte le mail dell'app (APRE_HTML) e con il
// piede fisso: chi scrive, da dove, perche' e il link per non ricevere
// piu'. L'anteprima a destra e' la STESSA funzione che usa il server
// (componiCampagna), cosi' quello che si vede e' quello che arriva.
//
// L'INVIO E' A LOTTI. La edge function crm-campagna-invia spedisce cento
// mail per chiamata e dice quanti ne restano; questa pagina la richiama
// finche' la coda e' vuota, con la barra che avanza. Se si chiude a meta',
// la campagna resta «in invio» e da «Campagne» si riprende da dove era:
// quelli gia' spediti non si rispediscono.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase.js";
import { testoErroreFunzione } from "../errore-funzione.js";
import { avvisoEmail, correzioneEmail } from "../iscrizione/email.js";
import { Button } from "../ui/base.jsx";
import { NAVY, MUTED, GOLD, CREAM_BORDER, GRAFITE, BG, fontBody, fontDisplay, inputStyle, stileTitoloPagina } from "../ui/stile.js";
import { componiCampagna, SEGNAPOSTI_CAMPAGNA } from "../../supabase/functions/_shared/email.js";
import { altDaNome, indirizzoBuono, LARGHEZZA_MAIL, nomeArchivio, preparaImmagine, tagImmagine } from "./immagine-mail.js";

// IL SECCHIO DELLE IMMAGINI DI CAMPAGNA (migrazione 20261201120000). E'
// PUBBLICO in lettura, ed e' l'unica forma possibile: chi apre la mail
// e' un programma di posta che scarica l'immagine da internet, senza
// nessuna sessione del gestionale, stasera o fra sei mesi. Si scrive
// solo con una sessione.
export const SECCHIO_IMMAGINI = "campagne-immagini";

export const STATI_CAMPAGNA = {
  bozza: "Bozza", pronta: "Pronta", in_invio: "In invio", inviata: "Inviata", annullata: "Annullata",
};
// lo stato di ogni destinatario: lo scrive la funzione d'invio (in coda,
// spedita, non riuscita) e poi il webhook di Resend (consegnata, aperta,
// rimbalzata, segnalata). «Aperta» arriva solo se su Resend il
// tracciamento delle aperture e' acceso sul dominio: lo e' dal 30/10/2026
// `in_spedizione` e' lo stato che `crm_campagna_prendi_lotto` scrive sulle
// cento righe che sta spedendo: dura dei secondi, ma va nominato comunque —
// una riga senza etichetta mostrerebbe la chiave grezza a chi guarda, e per
// quindici minuti (il tempo dopo cui torna in coda) e' quello che si legge
// se la pagina si chiude a meta' invio
export const STATI_DESTINATARIO = {
  in_coda: "in coda", in_spedizione: "in spedizione", inviata: "spedita",
  consegnata: "consegnata", aperta: "aperta",
  rimbalzata: "rimbalzata", segnalata: "segnalata come spam", fallita: "non riuscita",
};
export const COLORE_STATO_DESTINATARIO = {
  aperta: { colore: "#2E7D32", sfondo: "#EAF5EA", bordo: "#C7E3C7" },
  consegnata: { colore: "#1F4E8C", sfondo: "#EEF3FA", bordo: "#C9D7EC" },
  inviata: { colore: GRAFITE, sfondo: "#F3F0E8", bordo: CREAM_BORDER },
  in_coda: { colore: MUTED, sfondo: "#F7F6F2", bordo: CREAM_BORDER },
  in_spedizione: { colore: GRAFITE, sfondo: "#F7F6F2", bordo: CREAM_BORDER },
  rimbalzata: { colore: "#C0392B", sfondo: "#FBEBE9", bordo: "#F0C8C2" },
  segnalata: { colore: "#C0392B", sfondo: "#FBEBE9", bordo: "#F0C8C2" },
  fallita: { colore: "#C0392B", sfondo: "#FBEBE9", bordo: "#F0C8C2" },
};

const VALORI_ANTEPRIMA = { nome: "Giulia", cognome: "Rossi", comune: "Roma", provincia: "ROMA", regione: "LAZIO", corso: "Microblading" };

export function dataOraIt(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}
const numero = (n) => Number(n || 0).toLocaleString("it-IT");

// il nome che una campagna prende da sola: i filtri, o la data
export function nomeProposto(riassunto) {
  const oggi = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
  return riassunto ? `${riassunto} · ${oggi}` : `Campagna del ${oggi}`;
}

// l'elenco di chi e' rimasto fuori e perche', in una frase
export function fraseEsclusi(e) {
  if (!e) return "";
  const pezzi = [];
  if (e.senza_email) pezzi.push(`${numero(e.senza_email)} senza email`);
  if (e.disiscritti) pezzi.push(`${numero(e.disiscritti)} disiscritt${e.disiscritti === 1 ? "o" : "i"}`);
  if (e.da_verificare) pezzi.push(`${numero(e.da_verificare)} da verificare`);
  if (e.rimbalzate_prima) pezzi.push(`${numero(e.rimbalzate_prima)} con un rimbalzo in passato`);
  if (e.doppioni_email) pezzi.push(`${numero(e.doppioni_email)} con la stessa email di un altro`);
  if (e.gia_ricevute) pezzi.push(`${numero(e.gia_ricevute)} che hanno già ricevuto un'altra campagna`);
  return pezzi.length ? `Fuori: ${pezzi.join(", ")}.` : "Nessuno escluso.";
}

const TASTI_EDITOR = [
  { comando: "bold", testo: "G", titolo: "Grassetto", stile: { fontWeight: 800 } },
  { comando: "italic", testo: "C", titolo: "Corsivo", stile: { fontStyle: "italic" } },
  { comando: "formatBlock", valore: "h2", testo: "Titolo", titolo: "Titolo" },
  { comando: "formatBlock", valore: "p", testo: "Testo", titolo: "Paragrafo normale" },
  { comando: "insertUnorderedList", testo: "• Elenco", titolo: "Elenco puntato" },
];

// L'EDITOR, E IL PEZZO CHE MANCAVA: UN'IMMAGINE SI CARICA.
//
// Fino al 01/12/2026 il tasto «Immagine» chiedeva un INDIRIZZO, cioe'
// pretendeva che l'immagine stesse gia' online da qualche parte — che e'
// esattamente il lavoro che non c'era. Adesso i gesti sono tre e sono
// tutti e tre lo stesso gesto per chi scrive: si scegli un file, si
// incolla uno screenshot, si trascina dentro un'immagine.
//
// INCOLLARE E TRASCINARE NON SI LASCIANO FARE AL BROWSER, ed e' la parte
// che non si vede. Da se' il browser mette un `<img>` con l'immagine
// dentro (`data:`) o un riferimento alla scheda aperta (`blob:`): si
// vede nell'anteprima — e' la stessa scheda — e non si vede in nessuna
// delle caselle di chi la riceve. Quindi si intercetta, si carica il
// file e si mette l'indirizzo vero. Vedi `immagine-mail.js`.
//
// IL TASTO E' IL CAMPO FILE, dentro una `label`, e il tocco arriva
// all'input senza passare da JavaScript: su iPhone un input nascosto
// aperto con `.click()` funziona UNA volta sola, e chi entra in
// fotocamera e torna indietro non riesce piu' ad allegare niente. E'
// la lezione del modulo di iscrizione, 22/10/2026.
//
// E IL PUNTO DOVE INFILARLA SI RICORDA. Scegliere un file porta via il
// fuoco dal riquadro, e in mezzo c'e' un caricamento che dura: senza il
// punto salvato l'immagine finirebbe dove capita. Se il punto non c'e'
// (nessuno ha ancora scritto niente) va in fondo, che e' il posto
// honesto: un'immagine in fondo si sposta, una che non compare sembra
// un tasto rotto.
function Editor({ htmlIniziale, onCambia, disabilitato, cartella = "bozze" }) {
  const area = useRef(null);
  const seminato = useRef(false);
  const punto = useRef(null);
  const [caricando, setCaricando] = useState(false);
  const [erroreImg, setErroreImg] = useState("");
  useEffect(() => {
    if (area.current && !seminato.current) { area.current.innerHTML = htmlIniziale || "<p></p>"; seminato.current = true; }
  }, [htmlIniziale]);
  const ricorda = () => {
    try {
      const sel = window.getSelection?.();
      if (!sel || !sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      if (area.current?.contains(r.commonAncestorContainer)) punto.current = r.cloneRange();
    } catch { /* un browser che non sa dire dov'e' il cursore: si va in fondo */ }
  };
  const esegui = (comando, valore = null) => {
    area.current?.focus();
    try { document.execCommand(comando, false, valore); } catch { /* jsdom non ce l'ha: pazienza */ }
    onCambia(area.current?.innerHTML || "");
  };
  // Mettere dell'HTML dove sta il cursore. `insertHTML` non c'e' in
  // jsdom e in qualche browser e' spento: si guarda se ha scritto
  // davvero, confrontando il prima e il dopo, e altrimenti si accoda.
  const inserisci = (html) => {
    const area0 = area.current;
    if (!area0) return;
    area0.focus();
    try {
      const sel = window.getSelection?.();
      if (sel && punto.current) { sel.removeAllRanges(); sel.addRange(punto.current); }
    } catch { /* niente: si accoda */ }
    const prima = area0.innerHTML;
    let fatto = false;
    try { fatto = document.execCommand("insertHTML", false, html) === true; } catch { fatto = false; }
    if (!fatto || area0.innerHTML === prima) area0.insertAdjacentHTML("beforeend", html);
    punto.current = null;
    onCambia(area0.innerHTML || "");
  };
  const link = () => {
    const url = window.prompt("Indirizzo del link (con https://):");
    if (url) esegui("createLink", url.trim());
  };
  const immagineDaIndirizzo = () => {
    ricorda();
    const scritto = window.prompt("Indirizzo di un'immagine già online (con https://):");
    if (!scritto) return;
    const url = indirizzoBuono(scritto);
    if (!url) { setErroreImg("Quello non è un indirizzo che un programma di posta sa aprire: deve cominciare con http:// o https://."); return; }
    setErroreImg("");
    inserisci(tagImmagine({ url, alt: "immagine" }));
  };
  // Il giro di una foto: si rimpicciolisce qui, va nel secchio, e
  // nell'editor entra il suo indirizzo. Se qualcosa non riesce lo si
  // legge: una mail con un buco al posto dell'immagine la vedrebbero
  // tutti tranne chi l'ha scritta.
  const carica = async (file) => {
    if (!file || disabilitato) return;
    setErroreImg("");
    setCaricando(true);
    try {
      const pronta = await preparaImmagine(file);
      if (pronta.errore) { setErroreImg(pronta.errore); return; }
      const percorso = `${cartella}/${nomeArchivio(file.name, pronta.tipo)}`;
      const { error } = await supabase.storage.from(SECCHIO_IMMAGINI).upload(percorso, pronta.blob, { contentType: pronta.tipo, upsert: false });
      if (error) { setErroreImg(`Non sono riuscito a caricare l'immagine: ${error.message}`); return; }
      const url = supabase.storage.from(SECCHIO_IMMAGINI).getPublicUrl(percorso)?.data?.publicUrl;
      if (!url) { setErroreImg("L'immagine è stata caricata ma non sono riuscito a ricavarne l'indirizzo: riprova."); return; }
      inserisci(tagImmagine({ url, alt: altDaNome(file.name), larghezza: pronta.larghezza }));
    } finally {
      setCaricando(false);
    }
  };
  const segnaposto = (k) => esegui("insertText", `{${k}}`);
  const scelta = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    carica(file);
  };
  const immagineIncollata = (lista) => {
    for (const el of Array.from(lista || [])) {
      const f = typeof el?.getAsFile === "function" ? el.getAsFile() : el;
      if (f && String(f.type || "").startsWith("image/")) return f;
    }
    return null;
  };
  const incolla = (e) => {
    const file = immagineIncollata(e.clipboardData?.items);
    if (!file) return; // testo normale: lo incolla il browser come sempre
    e.preventDefault();
    ricorda();
    carica(file);
  };
  const trascina = (e) => {
    const file = immagineIncollata(e.dataTransfer?.files);
    if (!file) return;
    e.preventDefault();
    ricorda();
    carica(file);
  };
  const stileTasto = { ...fontBody, fontSize: 12, color: NAVY, background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 7, padding: "4px 9px", cursor: "pointer" };
  const tasto = (p, i) => (
    <button key={i} type="button" title={p.titolo} disabled={disabilitato} onMouseDown={(e) => e.preventDefault()} onClick={p.onClick || (() => esegui(p.comando, p.valore ?? null))}
      style={{ ...stileTasto, ...(p.stile || {}) }}>
      {p.testo}
    </button>
  );
  return (
    <div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 6, alignItems: "center" }}>
        {TASTI_EDITOR.map(tasto)}
        {tasto({ testo: "Link", titolo: "Inserisci un link", onClick: link }, "link")}
        {/* il tasto E' il campo file: su iPhone e' l'unica forma che
            funziona sempre (modulo di iscrizione, 22/10/2026) */}
        <label title="Carica un'immagine dal computer o dal telefono" data-carica-immagine
          style={{ ...stileTasto, display: "inline-flex", alignItems: "center", gap: 5, opacity: disabilitato || caricando ? 0.55 : 1, cursor: disabilitato || caricando ? "default" : "pointer", fontWeight: 700 }}>
          {caricando ? "Carico…" : "Immagine"}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={disabilitato || caricando} onChange={scelta} style={{ display: "none" }} />
        </label>
        {tasto({ testo: "da indirizzo", titolo: "Inserisci un'immagine già online, dal suo indirizzo", onClick: immagineDaIndirizzo, stile: { fontSize: 11.5, color: MUTED } }, "img-url")}
        <span style={{ ...fontBody, fontSize: 11, color: MUTED, marginLeft: 6 }}>Segnaposti:</span>
        {SEGNAPOSTI_CAMPAGNA.map((k) => tasto({ testo: `{${k}}`, titolo: `Mette ${k} della persona`, onClick: () => segnaposto(k), stile: { color: GOLD, fontWeight: 700 } }, k))}
      </div>
      <div
        ref={area} contentEditable={!disabilitato} suppressContentEditableWarning data-editor
        onInput={() => { ricorda(); onCambia(area.current?.innerHTML || ""); }}
        onKeyUp={ricorda}
        onMouseUp={ricorda}
        onBlur={() => { ricorda(); onCambia(area.current?.innerHTML || ""); }}
        onPaste={incolla}
        onDrop={trascina}
        style={{ ...fontBody, fontSize: 14.5, lineHeight: 1.55, color: NAVY, minHeight: 260, padding: "12px 14px", background: disabilitato ? "#FAF8F3" : "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 10, outline: "none", overflowWrap: "anywhere" }}
      />
      {erroreImg && (
        <div data-errore-immagine style={{ ...fontBody, fontSize: 12, lineHeight: 1.5, color: "#C0392B", background: "#FBEBE9", border: "1px solid #F0C8C2", borderRadius: 9, padding: "8px 10px", marginTop: 6 }}>
          {erroreImg}
        </div>
      )}
      {!disabilitato && (
        <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginTop: 6, lineHeight: 1.5 }}>
          Le immagini si caricano col tasto, si incollano (⌘V) e si trascinano dentro: vanno online da sole e si
          rimpiccioliscono a {LARGHEZZA_MAIL * 2} pixel, la larghezza della mail è {LARGHEZZA_MAIL}.
          <b> Quello che conta scrivilo anche in parole:</b> molti programmi di posta le immagini non le mostrano
          finché non si preme «mostra immagini», e una mail fatta di sola immagine lì resta vuota.
        </div>
      )}
    </div>
  );
}

export default function ComponiMail({ campagnaIniziale = null, filtri = {}, riassunto = "", totale = 0, utente = "", onChiudi, onSalvata, onSelezionaDestinatari = null, onApriCampagne = null, onUsaTesto = null, messaggioIniziale = null }) {
  const [campagna, setCampagna] = useState(campagnaIniziale);
  const [nome, setNome] = useState(campagnaIniziale?.nome || nomeProposto(riassunto));
  const [oggetto, setOggetto] = useState(campagnaIniziale?.oggetto || "");
  const [corpoHtml, setCorpoHtml] = useState(campagnaIniziale?.corpo_html || "");
  const [societa, setSocieta] = useState(null);
  const [msg, setMsg] = useState(messaggioIniziale);   // { tipo: "ok" | "errore", testo }
  const [salvando, setSalvando] = useState(false);
  const [preparazione, setPreparazione] = useState(null);
  const [invio, setInvio] = useState(null); // { inCorso, inviate, fallite, restanti, totale }
  const [rimbalziAggiornati, setRimbalziAggiornati] = useState(0);
  // «ESCLUDI QUELLE GIA' SPEDITE» (24/11/2026, chiesto dal titolare per
  // dividere il pubblico a gruppi). La regola vive in
  // `crm_campagna_prepara`: qui si accende e si spegne, e si scrive nei
  // filtri della campagna perche' deve restare insieme a lei.
  // NASCE SPENTA: una campagna nuova, con un testo nuovo, deve poter
  // arrivare a tutti — accesa di suo salterebbe in silenzio chiunque
  // abbia ricevuto la mail di prima.
  const [escludiGiaSpedite, setEscludiGiaSpedite] = useState(!!campagnaIniziale?.filtri?.escludi_gia_spedite);
  const [giaServiti, setGiaServiti] = useState(null);   // quante mail risultano spedite in altre campagne
  const fermati = useRef(false);

  useEffect(() => {
    supabase.from("intestazione_societa").select("nome, indirizzo, indirizzo_2").limit(1).maybeSingle().then(({ data }) => setSocieta(data || null));
  }, []);

  // il numero accanto alla spunta: quante mail risultano GIA' SPEDITE in
  // altre campagne. Si chiede il conto al database (`head: true`) e non le
  // righe: sono decine di migliaia, e PostgREST ne servirebbe mille
  useEffect(() => {
    let vivo = true;
    (async () => {
      let q = supabase.from("crm_campagne_destinatari").select("id", { count: "exact", head: true })
        .in("stato", ["inviata", "consegnata", "aperta"]);
      if (campagna?.id) q = q.neq("campagna_id", campagna.id);
      const { count } = await q;
      if (vivo) setGiaServiti(typeof count === "number" ? count : null);
    })();
    return () => { vivo = false; };
  }, [campagna?.id]);
  // una campagna gia' esistente si rilegge dal database: conteggi e stato veri
  useEffect(() => {
    if (!campagnaIniziale?.id) return;
    supabase.from("crm_campagne").select("*").eq("id", campagnaIniziale.id).maybeSingle().then(({ data }) => { if (data) setCampagna(data); });
  }, [campagnaIniziale?.id]);

  const stato = campagna?.stato || "bozza";
  // DUE BLOCCHI, NON UNO. Fino al 03/12/2026 era uno solo e teneva
  // chiusa anche una campagna IN INVIO: il titolare, con 4.508 mail
  // ancora in coda, non poteva correggere una parola prima di
  // riprendere. La ragione del blocco (24/11) resta vera — duecento
  // persone hanno ricevuto QUEL testo — ma il rimedio non e' tenere la
  // porta chiusa, e' ARCHIVIARE il testo di prima: cosi' si sa ancora
  // chi ha ricevuto cosa. Vedi `crm_campagna_cambia_testo`.
  //
  // IL PUBBLICO invece resta chiuso a invio iniziato, e non e' la stessa
  // cosa: cambiare il testo tocca chi deve ancora ricevere, rifare i
  // destinatari tocca chi ha gia' ricevuto.
  const testoBloccato = stato === "inviata" || stato === "annullata";
  const pubblicoBloccato = testoBloccato || stato === "in_invio";
  const inInvio = stato === "in_invio";
  const bloccata = pubblicoBloccato;

  // QUANTE SONO GIA' PARTITE, per poterlo DIRE prima di cambiare il
  // testo. I conti li fa il database (`crm_campagne_riepilogo`, dal
  // 24/11/2026): contarli qui leggendo le righe vorrebbe dire i numeri
  // delle prime mille, che e' il guasto che quella vista ha chiuso.
  const [conti, setConti] = useState(null);
  useEffect(() => {
    if (!inInvio || !campagna?.id) { setConti(null); return undefined; }
    let vivo = true;
    supabase.from("crm_campagne_riepilogo").select("*").eq("campagna_id", campagna.id).maybeSingle()
      .then(({ data }) => { if (vivo) setConti(data || null); });
    return () => { vivo = false; };
  }, [inInvio, campagna?.id]);
  const inCoda = conti?.in_coda || 0;
  const giaPartite = Math.max(0, (conti?.destinatari || 0) - inCoda);
  const testoCambiato = (campagna?.oggetto || "") !== oggetto.trim()
    || (campagna?.corpo_html || "") !== corpoHtml;
  const versioniPrecedenti = Array.isArray(campagna?.testi_precedenti) ? campagna.testi_precedenti.length : 0;
  // i filtri che scelgono il PUBBLICO: `escludi_gia_spedite` non lo e' —
  // dice cosa togliere, non chi prendere
  const filtriPubblico = Object.entries({ ...(campagna?.filtri || filtri || {}) })
    .filter(([k, v]) => k !== "escludi_gia_spedite" && v !== null && v !== "" && v !== false
      && !(Array.isArray(v) && !v.length));
  const senzaPubblico = filtriPubblico.length === 0;
  async function quantiSarebbero() {
    const { data } = await supabase.rpc("crm_cerca_contatti", {
      filtri: { ...(campagna?.filtri || filtri || {}) }, da: 0, quanti: 1, ordina: null, verso: null,
    });
    const riga = Array.isArray(data) ? data[0] : data;
    return Number(riga?.totale) || 0;
  }
  const anteprima = useMemo(() => componiCampagna({
    oggetto, corpoHtml, valori: VALORI_ANTEPRIMA, societa, linkDisiscrizione: "#anteprima",
  }), [oggetto, corpoHtml, societa]);

  // la campagna si scrive al primo gesto che ne ha bisogno, non all'apertura:
  // chi apre e chiude senza scrivere niente non lascia bozze in giro
  async function assicuraCampagna() {
    // i filtri si riscrivono perche' la spunta «escludi quelle gia'
    // spedite» vive la' dentro: la legge `crm_campagna_prepara`, che e'
    // l'unico posto in cui si decide chi entra fra i destinatari
    const filtriVivi = { ...(campagna?.filtri || filtri || {}), escludi_gia_spedite: escludiGiaSpedite };
    const campi = { nome: nome.trim() || nomeProposto(riassunto), oggetto: oggetto.trim(), corpo_html: corpoHtml, filtri: filtriVivi, aggiornata_il: new Date().toISOString() };
    if (campagna?.id) {
      // A INVIO INIZIATO IL TESTO PASSA DALLA FUNZIONE CHE LO ARCHIVIA.
      // Scriverlo con un update normale vorrebbe dire una campagna sola
      // con due contenuti e nessun modo di sapere chi ha ricevuto cosa:
      // e' la ragione per cui fino al 03/12/2026 quei campi erano
      // chiusi. E i FILTRI non si toccano — con l'invio partito il
      // pubblico e' congelato, e riscriverli sarebbe scrivere una
      // regola che non vale piu' per nessuno.
      if (inInvio) {
        const { data: esito, error: e1 } = await supabase.rpc("crm_campagna_cambia_testo", {
          p_campagna: campagna.id, p_oggetto: campi.oggetto, p_corpo: campi.corpo_html, p_chi: utente || null,
        });
        if (e1) throw new Error(e1.message);
        if (!esito?.ok) {
          throw new Error(esito?.motivo === "campagna_chiusa"
            ? "Questa campagna è chiusa: non parte più niente, quindi riscriverne il testo cambierebbe solo la memoria di cosa è stato mandato."
            : "Il testo non si è salvato.");
        }
        const { data, error } = await supabase.from("crm_campagne")
          .update({ nome: campi.nome, aggiornata_il: campi.aggiornata_il }).eq("id", campagna.id).select("*").maybeSingle();
        if (error) throw new Error(error.message);
        setCampagna(data); return data;
      }
      const { data, error } = await supabase.from("crm_campagne").update(campi).eq("id", campagna.id).select("*").maybeSingle();
      if (error) throw new Error(error.message);
      setCampagna(data); return data;
    }
    const { data, error } = await supabase.from("crm_campagne")
      .insert({ ...campi, riassunto_filtri: riassunto || null, creata_da: utente || null })
      .select("*").maybeSingle();
    if (error) throw new Error(error.message);
    setCampagna(data); onSalvata?.(data); return data;
  }

  // SALVARE UNA CAMPAGNA NON E' SALVARE UNA BOZZA (24/11/2026, il
  // titolare: «un tasto salva campagna, che non e' bozza»). Una campagna a
  // meta' invio e' una cosa viva, e il tasto deve dire dove la si ritrova:
  // l'area «Campagne» tiene anche quelle sospese, da cui si rientra e si
  // finisce la spedizione.
  async function salva() {
    // SI DICE PRIMA, COI NUMERI. Cambiare il testo a invio iniziato vuol
    // dire che due gruppi di persone ricevono due mail diverse sotto lo
    // stesso nome: e' una cosa che si puo' volere — ed e' il motivo per
    // cui questa porta e' stata aperta — ma non una cosa che deve
    // succedere senza che chi preme lo sappia.
    if (inInvio && testoCambiato) {
      const ok = window.confirm(
        `${numero(giaPartite)} ${giaPartite === 1 ? "mail è già partita" : "mail sono già partite"} con il testo di prima, e ${numero(inCoda)} ${inCoda === 1 ? "deve" : "devono"} ancora partire.\n\n`
        + "Salvando, chi resta in coda riceve il testo NUOVO: quelle già partite non si possono richiamare.\n\n"
        + "Il testo di prima resta archiviato sulla campagna, così dopo si sa chi ha ricevuto cosa.");
      if (!ok) return;
    }
    setSalvando(true); setMsg(null);
    try {
      const c = await assicuraCampagna();
      setMsg({ tipo: "ok", testo: `Campagna salvata${c?.nome ? `: «${c.nome}»` : ""}. La ritrovi in «Campagne», anche a invio sospeso.` });
    } catch (e) { setMsg({ tipo: "errore", testo: e.message }); }
    setSalvando(false);
  }

  async function prova() {
    if (!oggetto.trim() || !corpoHtml.replace(/<[^>]+>/g, "").trim()) { setMsg({ tipo: "errore", testo: "Scrivi oggetto e testo prima della prova." }); return; }
    const a = window.prompt("A quale indirizzo mando la prova?", campagna?.prova_inviata_a || "");
    if (!a) return;
    setSalvando(true); setMsg(null);
    try {
      const c = await assicuraCampagna();
      const { data, error } = await supabase.functions.invoke("crm-campagna-invia", { body: { campagna_id: c.id, prova: { a: a.trim() } } });
      if (error || !data?.ok) throw new Error(data?.errore || (error ? await testoErroreFunzione(error) : "Invio di prova non riuscito."));
      setMsg({ tipo: "ok", testo: `Prova mandata a ${data.prova}. Guarda com'è arrivata prima di spedire.` });
      setCampagna((x) => ({ ...(x || c), prova_inviata_a: data.prova, prova_inviata_il: new Date().toISOString() }));
    } catch (e) { setMsg({ tipo: "errore", testo: e.message }); }
    setSalvando(false);
  }

  // «Prepara i destinatari» congela chi i FILTRI della campagna dicono.
  // Se di filtri non ce n'e' nessuno — ed e' il caso di una campagna nata
  // da «Usa questo testo», che il pubblico non se lo porta dietro — quel
  // tasto vuol dire TUTTO L'ARCHIVIO: 23.213 persone il 24/11/2026.
  // Succedeva senza dire niente, e chi lo premeva credeva di andare a
  // scegliere i filtri (quello e' «Scegli i destinatari», qui accanto).
  async function prepara() {
    if (senzaPubblico) {
      const quanti = await quantiSarebbero();
      const frase = quanti
        ? `Stai per congelare TUTTI i ${numero(quanti)} contatti dell'archivio, non un gruppo.`
        : "Stai per congelare TUTTI i contatti dell'archivio, non un gruppo.";
      if (!window.confirm(`${frase}\n\nPer mandarla a un gruppo, annulla e premi «Scegli i destinatari».\n\nVuoi continuare con tutti?`)) return;
    }
    setSalvando(true); setMsg(null);
    try {
      const c = await assicuraCampagna();
      const { data, error } = await supabase.rpc("crm_campagna_prepara", { p_campagna: c.id });
      // un elenco troppo grande puo' far scadere il tempo della richiesta:
      // il messaggio di PostgREST non lo capisce nessuno, e chi guarda
      // resta sulla pagina senza sapere perche'
      if (error && /timeout|57014/i.test(error.message || "")) {
        throw new Error("Sono troppi contatti per una volta sola: restringi con «Scegli i destinatari» e riprova.");
      }
      if (error) throw new Error(error.message);
      setPreparazione(data);
      const { data: agg } = await supabase.from("crm_campagne").select("*").eq("id", c.id).maybeSingle();
      if (agg) setCampagna(agg);
      setMsg({ tipo: "ok", testo: `Destinatari pronti: ${numero((agg || c).totale_destinatari)}. ${fraseEsclusi(data)}` });
    } catch (e) { setMsg({ tipo: "errore", testo: e.message }); }
    setSalvando(false);
  }

  // I DESTINATARI SI SCELGONO ANCHE DOPO. Si puo' scrivere prima e decidere
  // poi a chi mandare: il tasto porta alla lista contatti con i filtri
  // della campagna gia' accesi, e «Usa questi N contatti» li congela. La
  // campagna si salva prima di uscire, cosi' il testo non si perde.
  async function scegliDestinatari() {
    setSalvando(true); setMsg(null);
    try { const c = await assicuraCampagna(); onSelezionaDestinatari?.(c); }
    catch (e) { setMsg({ tipo: "errore", testo: e.message }); }
    setSalvando(false);
  }

  // «Cancella destinatari»: si svuota la coda e la campagna torna bozza.
  // Quelli gia' spediti non si toccano: una mail partita e' partita.
  async function cancellaDestinatari() {
    if (!campagna?.id) return;
    if (!window.confirm(`Togliere i ${numero(campagna.totale_destinatari)} destinatari in coda? Il testo resta, la campagna torna in bozza e i destinatari si scelgono di nuovo.`)) return;
    setSalvando(true); setMsg(null);
    try {
      const { error } = await supabase.from("crm_campagne_destinatari").delete().eq("campagna_id", campagna.id).eq("stato", "in_coda");
      if (error) throw new Error(error.message);
      const { count } = await supabase.from("crm_campagne_destinatari").select("id", { count: "exact", head: true }).eq("campagna_id", campagna.id);
      const campi = { totale_destinatari: count || 0, esclusi: {}, aggiornata_il: new Date().toISOString(), ...(count ? {} : { stato: "bozza" }) };
      const { data, error: e2 } = await supabase.from("crm_campagne").update(campi).eq("id", campagna.id).select("*").maybeSingle();
      if (e2) throw new Error(e2.message);
      setCampagna(data); setPreparazione(null);
      setMsg({ tipo: "ok", testo: "Destinatari tolti. Il testo è salvato: scegli a chi mandarla quando vuoi." });
    } catch (e) { setMsg({ tipo: "errore", testo: e.message }); }
    setSalvando(false);
  }

  // IL CICLO DEI LOTTI STA IN UN POSTO SOLO. Lo chiamano «Invia» e il
  // rinvio agli indirizzi corretti: due copie vorrebbero dire due idee di
  // cosa fare quando Resend rifiuta un lotto, e quella sbagliata si
  // scoprirebbe con delle mail a meta' strada. Torna quante ne ha spedite
  // e quante no; chi chiama scrive la frase, perche' «spedite 20» e
  // «rinviate 2 corrette» non sono la stessa notizia.
  async function spedisciLotti(idCampagna, quanti) {
    let inviate = 0, fallite = 0, restanti = quanti;
    let rifiutiDiFila = 0;
    setInvio({ inCorso: true, inviate, fallite, restanti, totale: quanti });
    for (let giro = 0; giro < 10000 && !fermati.current; giro++) {
      const { data, error } = await supabase.functions.invoke("crm-campagna-invia", { body: { campagna_id: idCampagna, lotto: 100 } });
      // rifiuto TEMPORANEO di Resend (limite di velocita', servizio giu'): le
      // righe sono tornate in coda, si aspetta e si riprova; dopo cinque
      // volte di fila ci si ferma e la campagna si riprende da Campagne
      if (data?.temporaneo) {
        if (++rifiutiDiFila >= 5) throw new Error(data.errore || "Resend non risponde.");
        setInvio((x) => x ? { ...x, restanti: data.restanti ?? x.restanti, attendo: true } : x);
        await new Promise((ok) => setTimeout(ok, (data.riprova_tra || 20) * 1000));
        continue;
      }
      rifiutiDiFila = 0;
      // un'altra chiamata sta spedendo le righe rimaste: si aspetta
      if (data?.attesa) { await new Promise((ok) => setTimeout(ok, 3000)); continue; }
      // il motivo vero sta nel CORPO della risposta, non in error.message:
      // «Edge Function returned a non-2xx status code» ha mandato a cercare
      // un guasto nella funzione quando era il database a rifiutare (24/11)
      if (error || (!data?.ok && !data?.stato)) throw new Error(data?.errore || (error ? await testoErroreFunzione(error) : "Invio interrotto."));
      inviate += data.inviate || 0; fallite += data.fallite || 0; restanti = data.restanti || 0;
      setInvio({ inCorso: restanti > 0, inviate, fallite, restanti, totale: quanti });
      if (!data.ok) throw new Error(data.errore || "Resend ha rifiutato un lotto.");
      if (!restanti) break;
    }
    const { data: agg } = await supabase.from("crm_campagne").select("*").eq("id", idCampagna).maybeSingle();
    if (agg) setCampagna(agg);
    return { inviate, fallite };
  }

  async function invia() {
    const c = campagna;
    if (!c?.id || !c.totale_destinatari) { setMsg({ tipo: "errore", testo: "Prima prepara i destinatari." }); return; }
    if (!oggetto.trim()) { setMsg({ tipo: "errore", testo: "Manca l'oggetto." }); return; }
    if (!window.confirm(`Spedire «${oggetto.trim()}» a ${numero(c.totale_destinatari)} destinatari?\n\nOgni mail porta il link per disiscriversi. Una volta partita non si ferma quella già consegnata.`)) return;
    setSalvando(true); setMsg(null); fermati.current = false;
    try {
      const salvata = await assicuraCampagna();
      const { inviate, fallite } = await spedisciLotti(salvata.id, salvata.totale_destinatari);
      setMsg(fallite
        ? { tipo: "errore", testo: `Spedite ${numero(inviate)}, non riuscite ${numero(fallite)}. Le non riuscite restano segnate nei destinatari.` }
        : { tipo: "ok", testo: `Spedite ${numero(inviate)} mail. Consegne, aperture e rimbalzi arrivano da soli nelle prossime ore.` });
    } catch (e) {
      setMsg({ tipo: "errore", testo: `${e.message} La campagna resta «in invio»: da Campagne si riprende da dove era.` });
      setInvio((x) => x ? { ...x, inCorso: false } : x);
    }
    setSalvando(false);
  }

  // IL RINVIO AGLI INDIRIZZI CORRETTI. Il pannello dei rimbalzi raccoglie
  // le correzioni, il database decide quali valgono (vedi
  // `crm_campagna_correggi_rimbalzi`: l'indirizzo che ha gia' rimbalzato,
  // un disiscritto e un doppione restano fuori col loro perche'), e da li'
  // parte lo stesso invio di sempre — stessa campagna, stesso testo, e le
  // 437 mail gia' spedite non si rispediscono perche' sono fuori dalla coda.
  async function rinviaCorretti(correzioni) {
    if (!campagna?.id || !correzioni.length) return;
    if (!window.confirm(`Rinviare «${oggetto.trim()}» a ${numero(correzioni.length)} ${correzioni.length === 1 ? "indirizzo corretto" : "indirizzi corretti"}?\n\nChi aveva già ricevuto questa campagna non la riceve una seconda volta.`)) return;
    setSalvando(true); setMsg(null); fermati.current = false;
    try {
      const { data, error } = await supabase.rpc("crm_campagna_correggi_rimbalzi", {
        p_campagna: campagna.id, p_correzioni: correzioni,
      });
      if (error) throw new Error(error.message);
      const corrette = data?.corrette || 0;
      const rifiutate = Array.isArray(data?.rifiutate) ? data.rifiutate : [];
      if (!corrette) {
        setMsg({ tipo: "errore", testo: `Nessun indirizzo è stato corretto. ${rifiutate.map((x) => `${x.vecchia || x.email}: ${x.motivo}`).join(" · ")}` });
        setSalvando(false);
        return setRimbalziAggiornati((n) => n + 1);
      }
      const { inviate, fallite } = await spedisciLotti(campagna.id, data.in_coda || corrette);
      const coda = rifiutate.length ? ` ${numero(rifiutate.length)} non sono state corrette: ${rifiutate.map((x) => `${x.vecchia || x.email} (${x.motivo})`).join(" · ")}.` : "";
      setMsg(fallite
        ? { tipo: "errore", testo: `Corretti ${numero(corrette)}, spedite ${numero(inviate)}, non riuscite ${numero(fallite)}.${coda}` }
        : { tipo: "ok", testo: `Corretti ${numero(corrette)} indirizzi e rispedita la mail. L'indirizzo di prima resta segnato come rimbalzato, e la correzione è scritta anche sulla scheda del contatto: le prossime campagne useranno quello giusto.${coda}` });
      setRimbalziAggiornati((n) => n + 1);
    } catch (e) {
      setMsg({ tipo: "errore", testo: e.message });
      setInvio((x) => x ? { ...x, inCorso: false } : x);
    }
    setSalvando(false);
  }

  const etichetta = { ...fontBody, fontSize: 10.5, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.5, display: "block", marginBottom: 3 };

  return (
    <div style={{ background: "transparent", minHeight: "100vh" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "24px 16px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
          <button type="button" onClick={onChiudi} style={{ ...fontBody, fontSize: 13, color: NAVY, background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 999, padding: "6px 12px", cursor: "pointer" }}>← Contatti</button>
          <div style={{ ...stileTitoloPagina, color: NAVY }}>{campagna?.id ? "Campagna" : "Componi mail"}</div>
          <span style={{ ...fontBody, fontSize: 12, fontWeight: 700, color: stato === "inviata" ? "#2E7D32" : stato === "in_invio" ? "#8A6D1D" : GRAFITE, background: "#F3F0E8", border: `1px solid ${CREAM_BORDER}`, borderRadius: 999, padding: "3px 10px" }}>
            {STATI_CAMPAGNA[stato] || stato}
          </span>
        </div>
        <div style={{ ...fontBody, fontSize: 13, color: MUTED, marginBottom: 14, lineHeight: 1.5 }}>
          {campagna?.riassunto_filtri || riassunto
            ? <>Destinatari dai filtri: <b style={{ color: NAVY }}>{campagna?.riassunto_filtri || riassunto}</b>{!campagna?.totale_destinatari && totale ? ` · ${numero(totale)} contatti in lista` : ""}</>
            : "Destinatari: tutti i contatti in archivio con un'email."}
          {campagna?.totale_destinatari ? ` · ${numero(campagna.totale_destinatari)} destinatari pronti` : ""}
          {campagna?.creata_da ? ` · scritta da ${campagna.creata_da}` : ""}
        </div>

        {/* IL TESTO SI PUO' CAMBIARE, E SI DICE COSA VUOL DIRE.
            03/12/2026, il titolare con 4.508 mail ancora in coda: «mi
            attivi la possibilità di scrivere nel messaggio, perché non
            me lo fa fare». Non glielo faceva fare il blocco del
            24/11, messo perché cambiare il testo a metà vuol dire due
            mail diverse sotto lo stesso nome. Adesso si può, e la
            riga qui sotto dice esattamente quello che succede. */}
        {inInvio && (
          <div data-testo-in-invio style={{ ...fontBody, fontSize: 12.5, color: "#8A6D1D", background: "#FFF8E6", border: "1px solid #E8DCBA", borderRadius: 12, padding: "10px 12px", marginBottom: 14, lineHeight: 1.55 }}>
            <b>Invio iniziato: il testo si può ancora correggere.</b>{" "}
            {conti
              ? <>{numero(giaPartite)} {giaPartite === 1 ? "mail è già partita" : "mail sono già partite"}, {numero(inCoda)} {inCoda === 1 ? "è" : "sono"} ancora in coda — e chi resta in coda riceverà il testo che salvi adesso.</>
              : <>Chi è ancora in coda riceverà il testo che salvi adesso.</>}
            {" "}Quelle già partite non si possono richiamare, e il testo di prima resta <b>archiviato sulla campagna</b>: così dopo si sa chi ha ricevuto cosa.
            {versioniPrecedenti > 0 && (
              <div data-versioni-testo={versioniPrecedenti} style={{ marginTop: 4 }}>
                Il testo è già stato cambiato <b>{versioniPrecedenti === 1 ? "una volta" : `${versioniPrecedenti} volte`}</b> a invio iniziato.
              </div>
            )}
            {" "}I <b>destinatari</b> invece restano come sono: a invio partito il pubblico è congelato.
          </div>
        )}

        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", alignItems: "start" }}>
          {/* a sinistra si scrive */}
          <div style={{ background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, padding: 16, display: "grid", gap: 12 }}>
            <label>
              <span style={etichetta}>Nome della campagna (solo per voi)</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)} disabled={testoBloccato} style={{ ...inputStyle, width: "100%", minWidth: 0 }} />
            </label>
            <label>
              <span style={etichetta}>Oggetto</span>
              <input value={oggetto} onChange={(e) => setOggetto(e.target.value)} disabled={testoBloccato} placeholder="Es. {nome}, a novembre il corso Microblading arriva a {comune}" style={{ ...inputStyle, width: "100%", minWidth: 0 }} data-oggetto />
            </label>
            <div>
              <span style={etichetta}>Testo</span>
              <Editor htmlIniziale={campagnaIniziale?.corpo_html || ""} onCambia={setCorpoHtml} disabilitato={testoBloccato} cartella={campagna?.id || "bozze"} />
              <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginTop: 6, lineHeight: 1.5 }}>
                In fondo a ogni mail vanno da soli chi siamo, perché la persona la riceve e il link per non riceverne più: non si tolgono.
              </div>
            </div>
            {msg && (
              <div style={{ ...fontBody, fontSize: 12.5, lineHeight: 1.55, borderRadius: 10, padding: "9px 11px", color: msg.tipo === "errore" ? "#C0392B" : "#2E7D32", background: msg.tipo === "errore" ? "#FBEBE9" : "#EAF5EA", border: `1px solid ${msg.tipo === "errore" ? "#F0C8C2" : "#C7E3C7"}` }} data-messaggio>
                {msg.testo}
              </div>
            )}
            {invio && (
              <div style={{ ...fontBody, fontSize: 12.5, color: NAVY }}>
                <div style={{ height: 10, background: BG, borderRadius: 999, overflow: "hidden", marginBottom: 5 }}>
                  <div style={{ width: `${invio.totale ? Math.round(((invio.inviate + invio.fallite) / invio.totale) * 100) : 0}%`, height: "100%", background: invio.fallite ? "#C0392B" : "#2E7D32", transition: "width .3s" }} />
                </div>
                {invio.inCorso ? "Spedisco… " : ""}{numero(invio.inviate)} spedite{invio.fallite ? `, ${numero(invio.fallite)} non riuscite` : ""}, {numero(invio.restanti)} in coda su {numero(invio.totale)}
                {invio.inCorso && <button type="button" onClick={() => { fermati.current = true; }} style={{ ...fontBody, fontSize: 12, color: "#C0392B", background: "none", border: "none", cursor: "pointer", marginLeft: 8 }}>Ferma dopo questo lotto</button>}
              </div>
            )}
            {/* IL FILTRO IN PIU', chiesto il 24/11/2026: dividere il pubblico a
                gruppi senza riscrivere a chi e' gia' stato servito. Dentro la
                STESSA campagna il doppione era gia' impossibile, e la riga
                sotto lo dice: la paura era quella, e una spunta non la toglie
                se nessuno spiega come funziona. */}
            {!bloccata && (
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", background: "#FCFBF8", border: `1px solid ${CREAM_BORDER}`, borderRadius: 10, padding: "9px 11px" }} data-escludi-gia-spedite>
                <input type="checkbox" checked={escludiGiaSpedite} onChange={(e) => setEscludiGiaSpedite(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, flex: "0 0 auto" }} />
                <span style={{ ...fontBody, fontSize: 12.5, color: NAVY, lineHeight: 1.5 }}>
                  <b>Escludi quelle già spedite</b>
                  {giaServiti ? <span style={{ color: MUTED }}> — {numero(giaServiti)} mail già spedite in altre campagne</span> : null}
                  <span style={{ display: "block", color: MUTED, fontSize: 11.5 }}>
                    Chi ha già ricevuto un’altra campagna resta fuori quando prepari i destinatari. Serve a mandarla a gruppi.
                    Dentro <i>questa</i> campagna non serve: chi ha già ricevuto è segnato uno per uno, e riprendendo l’invio non riceve due volte.
                  </span>
                </span>
              </label>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {!testoBloccato && <Button variant="ghost" onClick={salva} disabled={salvando}>Salva campagna</Button>}
              {onApriCampagne && <Button variant="ghost" onClick={onApriCampagne} disabled={invio?.inCorso} title="Le campagne in corso, anche sospese: da lì si rientra e si finisce">Campagne</Button>}
              {/* su una campagna CHIUSA in scrittura (in invio, spedita,
                  annullata) il testo si legge e non si tocca: l'unico modo
                  di riusarlo e' portarselo in una campagna nuova, e il
                  tasto sta qui perche' qui il testo si ha davanti */}
              {bloccata && onUsaTesto && campagna?.id && (
                <Button variant="ghost" onClick={() => onUsaTesto(campagna)} disabled={invio?.inCorso} title="Scrive una campagna nuova con questo oggetto e questo testo, da mandare a un altro gruppo" data-usa-testo-qui>
                  Usa questo testo
                </Button>
              )}
              {!testoBloccato && <Button variant="ghost" onClick={prova} disabled={salvando}>Mandami una prova</Button>}
              {!bloccata && onSelezionaDestinatari && (
                <Button variant={senzaPubblico && !campagna?.totale_destinatari ? undefined : "ghost"} onClick={scegliDestinatari} disabled={salvando} title="Porta alla lista contatti, con i filtri: regione, corso, operatore, esito…">
                  Scegli i destinatari
                </Button>
              )}
              {!bloccata && <Button variant="ghost" onClick={prepara} disabled={salvando} title={campagna?.riassunto_filtri || riassunto ? `Con i filtri: ${campagna?.riassunto_filtri || riassunto}` : "Nessun filtro scelto: sarebbero tutti i contatti dell'archivio"}>{campagna?.totale_destinatari ? "Rifai i destinatari" : senzaPubblico ? "Prepara: TUTTI i contatti" : "Prepara i destinatari"}</Button>}
              {!bloccata && campagna?.totale_destinatari > 0 && <Button variant="danger" onClick={cancellaDestinatari} disabled={salvando}>Cancella destinatari</Button>}
              {stato !== "inviata" && stato !== "annullata" && (
                <Button onClick={invia} disabled={salvando || !campagna?.totale_destinatari || invio?.inCorso}>
                  {stato === "in_invio" ? "Riprendi l'invio" : `Invia${campagna?.totale_destinatari ? ` a ${numero(campagna.totale_destinatari)}` : ""}`}
                </Button>
              )}
            </div>
            {preparazione && !msg && <div style={{ ...fontBody, fontSize: 12, color: MUTED }}>{fraseEsclusi(preparazione)}</div>}
            {campagna?.prova_inviata_a && <div style={{ ...fontBody, fontSize: 11.5, color: MUTED }}>Ultima prova a {campagna.prova_inviata_a}{campagna.prova_inviata_il ? ` il ${dataOraIt(campagna.prova_inviata_il)}` : ""}.</div>}
          </div>

          {/* a destra si vede com'e' */}
          <div style={{ background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, padding: 16 }}>
            <span style={etichetta}>Come arriva (con un nome di prova)</span>
            <div style={{ ...fontBody, fontSize: 13.5, fontWeight: 700, color: NAVY, marginBottom: 10, overflowWrap: "anywhere" }} data-anteprima-oggetto>{anteprima.oggetto || "(senza oggetto)"}</div>
            <div style={{ border: `1px solid ${CREAM_BORDER}`, borderRadius: 10, padding: 14, background: "#FCFBF8", overflowX: "auto" }} data-anteprima
              dangerouslySetInnerHTML={{ __html: anteprima.html }} />
            {campagna?.id && (campagna.inviate > 0 || campagna.fallite > 0) && (
              <EsitiCampagna campagnaId={campagna.id} inviataIl={campagna.inviata_il}
                aggiornamento={(campagna.inviate || 0) + (invio?.inviate || 0) + rimbalziAggiornati} />
            )}
          </div>
        </div>
        {campagna?.id && <IndirizziRimbalzati campagnaId={campagna.id} aggiornamento={(campagna.inviate || 0) + (invio?.inviate || 0) + rimbalziAggiornati} occupato={salvando} onRinvia={rinviaCorretti} />}
        {campagna?.id && campagna.totale_destinatari > 0 && <DestinatariCampagna campagnaId={campagna.id} aggiornamento={(campagna.inviate || 0) + (invio?.inviate || 0)} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------- chi ha ricevuto cosa

// I DESTINATARI DI UNA CAMPAGNA, uno per uno, con il loro stato. E' qui
// che si risponde a «chi ha aperto?»: si sceglie lo stato in alto (le
// aperte, le rimbalzate, quelle ancora in coda) e si cerca per nome o
// email. Cinquanta alla volta, dal database, come la lista contatti.
const PER_PAGINA_DESTINATARI = 50;
export function DestinatariCampagna({ campagnaId, aggiornamento = 0 }) {
  const [statoScelto, setStatoScelto] = useState("tutti");
  // RIMETTERE IN PARI GLI STATI (25/11/2026). Fino a oggi un avviso di
  // Resend che arrivava prima che la riga avesse il suo id veniva
  // buttato, e quella riga restava «inviata» per sempre anche se la
  // mail era stata consegnata o era rimbalzata: sulla prima campagna
  // vera erano 301 righe su 437. Il buco e' chiuso, ma le righe gia'
  // cieche si rimettono in pari solo chiedendo a Resend com'e' finita,
  // una per una — ed e' quello che fa questo tasto.
  const [inPari, setInPari] = useState(null);
  const [ricontato, setRicontato] = useState(0);
  async function rimettiInPari() {
    setInPari({ guardate: 0, aggiornate: 0, finito: false });
    let guardate = 0, aggiornate = 0;
    // a lotti, come l'invio: la funzione guarda cento righe per volta e
    // dice quante ne restano
    for (let giro = 0; giro < 60; giro++) {
      const { data, error } = await supabase.functions.invoke("crm-campagna-riallinea", {
        body: { campagnaId, quante: 100, minutiFermi: 0 },
      });
      // due modi di non riuscire: la funzione non risponde (error), o
      // risponde dicendo perche' non puo' — per esempio la chiave di
      // Resend che non ha i permessi di lettura. Si mostrano tutti e due
      if (error || data?.errore) {
        setInPari({ guardate, aggiornate, finito: true, errore: data?.errore || await testoErroreFunzione(error) });
        return;
      }
      guardate += data?.guardate || 0;
      aggiornate += data?.aggiornate || 0;
      setInPari({ guardate, aggiornate, finito: false, restanti: data?.restanti || 0 });
      if (!data?.guardate || !data?.restanti) break;
    }
    setInPari({ guardate, aggiornate, finito: true });
    setRicontato((n) => n + 1);
  }
  const [cerca, setCerca] = useState("");
  const [cercaScritto, setCercaScritto] = useState("");
  const [da, setDa] = useState(0);
  const [conteggi, setConteggi] = useState(null);
  const [righe, setRighe] = useState([]);
  const [totale, setTotale] = useState(0);
  const [aperto, setAperto] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { setCerca(cercaScritto.trim()); setDa(0); }, 300);
    return () => clearTimeout(t);
  }, [cercaScritto]);
  useEffect(() => {
    if (!campagnaId || !aperto) return;
    let vivo = true;
    Promise.all(Object.keys(STATI_DESTINATARIO).map((st) =>
      supabase.from("crm_campagne_destinatari").select("id", { count: "exact", head: true }).eq("campagna_id", campagnaId).eq("stato", st)
        .then(({ count }) => [st, count || 0]),
    )).then((coppie) => { if (vivo) setConteggi(Object.fromEntries(coppie)); });
    return () => { vivo = false; };
  }, [campagnaId, aperto, aggiornamento, ricontato]);
  useEffect(() => {
    if (!campagnaId || !aperto) return;
    let vivo = true;
    let q = supabase.from("crm_campagne_destinatari")
      .select("id, nome, email, stato, inviata_il, ultimo_evento, ultimo_evento_il, errore", { count: "exact" })
      .eq("campagna_id", campagnaId);
    if (statoScelto !== "tutti") q = q.eq("stato", statoScelto);
    if (cerca) q = q.or(`nome.ilike.%${cerca.replace(/[%,()]/g, "")}%,email.ilike.%${cerca.replace(/[%,()]/g, "")}%`);
    q.order("ultimo_evento_il", { ascending: false, nullsFirst: false }).order("nome").range(da, da + PER_PAGINA_DESTINATARI - 1)
      .then(({ data, count }) => { if (vivo) { setRighe(Array.isArray(data) ? data : []); setTotale(count || 0); } });
    return () => { vivo = false; };
  }, [campagnaId, aperto, statoScelto, cerca, da, aggiornamento, ricontato]);

  if (!campagnaId) return null;
  const totaleTutti = conteggi ? Object.values(conteggi).reduce((s, n) => s + n, 0) : null;
  const linguetta = (chiave, testo, n) => (
    <button key={chiave} type="button" onClick={() => { setStatoScelto(chiave); setDa(0); }}
      style={{ ...fontBody, fontSize: 12, fontWeight: statoScelto === chiave ? 700 : 500, color: statoScelto === chiave ? "#fff" : NAVY, background: statoScelto === chiave ? NAVY : "#fff", border: `1px solid ${statoScelto === chiave ? NAVY : CREAM_BORDER}`, borderRadius: 999, padding: "4px 10px", cursor: "pointer" }}>
      {testo}{n != null ? ` ${numero(n)}` : ""}
    </button>
  );
  return (
    <div style={{ background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, padding: 16, marginTop: 16 }} data-destinatari>
      <button type="button" onClick={() => setAperto((a) => !a)} style={{ ...fontDisplay, fontSize: 15, fontWeight: 700, color: NAVY, background: "none", border: "none", padding: 0, cursor: "pointer" }}>
        {aperto ? "▾" : "▸"} Destinatari, uno per uno {totaleTutti != null ? `(${numero(totaleTutti)})` : ""}
      </button>
      {!aperto && <div style={{ ...fontBody, fontSize: 12, color: MUTED, marginTop: 4 }}>Chi ha ricevuto, chi ha aperto, chi è rimbalzato: premi per vedere i nomi.</div>}
      {aperto && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
            {linguetta("tutti", "Tutti", totaleTutti)}
            {Object.entries(STATI_DESTINATARIO).map(([k, v]) => linguetta(k, v.charAt(0).toUpperCase() + v.slice(1), conteggi?.[k] || 0))}
          </div>
          <input value={cercaScritto} onChange={(e) => setCercaScritto(e.target.value)} placeholder="cerca per nome o email" style={{ ...inputStyle, width: "100%", minWidth: 0, marginBottom: 8 }} />
          {/* UNA RIGA FERMA SU «INVIATA» NON VUOL DIRE CHE NON E'
              ARRIVATA: vuol dire che non lo sappiamo. Si chiede a
              Resend, che la verita' ce l'ha. Non spedisce niente. */}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <button type="button" data-campo="rimetti-in-pari" onClick={rimettiInPari}
              disabled={!!inPari && !inPari.finito}
              style={{ ...fontBody, fontSize: 12, fontWeight: 600, color: NAVY, background: "transparent",
                       border: `1px solid ${NAVY}`, borderRadius: 10, padding: "6px 12px",
                       cursor: inPari && !inPari.finito ? "default" : "pointer", opacity: inPari && !inPari.finito ? 0.5 : 1 }}>
              {inPari && !inPari.finito ? "Sto chiedendo a Resend…" : "Rimetti in pari gli stati"}
            </button>
            <span style={{ ...fontBody, fontSize: 11.5, color: inPari?.errore ? "#B3261E" : MUTED }}>
              {inPari?.errore ? inPari.errore
                : inPari ? `${numero(inPari.guardate)} chieste a Resend, ${numero(inPari.aggiornate)} rimesse in pari${inPari.finito ? "." : "…"}`
                : "Chiede a Resend com'è finita ogni mail ancora ferma su «inviata». Non spedisce niente."}
            </span>
          </div>
          <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginBottom: 6 }}>
            «Aperta» la segna il programma di posta quando scarica le immagini: Mail di iPhone lo fa da solo per tutti, Gmail solo se le mostra. È una tendenza, non una prova di lettura.
          </div>
          {righe.length === 0 && <div style={{ ...fontBody, fontSize: 12.5, color: MUTED, padding: "8px 0" }}>Nessun destinatario con questo stato.</div>}
          {righe.map((r) => {
            const c = COLORE_STATO_DESTINATARIO[r.stato] || COLORE_STATO_DESTINATARIO.inviata;
            return (
              <div key={r.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: `1px solid ${CREAM_BORDER}` }} data-destinatario={r.stato}>
                <span style={{ flex: "1 1 220px", minWidth: 0, ...fontBody, fontSize: 13, color: NAVY, overflowWrap: "anywhere" }}>
                  <b>{r.nome || "(senza nome)"}</b> <span style={{ color: MUTED }}>{r.email}</span>
                </span>
                <span style={{ ...fontBody, fontSize: 10.5, fontWeight: 700, color: c.colore, background: c.sfondo, border: `1px solid ${c.bordo}`, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}>{STATI_DESTINATARIO[r.stato] || r.stato}</span>
                <span style={{ ...fontBody, fontSize: 11.5, color: MUTED, whiteSpace: "nowrap" }} title={r.errore || ""}>
                  {r.ultimo_evento_il ? dataOraIt(r.ultimo_evento_il) : r.inviata_il ? dataOraIt(r.inviata_il) : ""}
                </span>
              </div>
            );
          })}
          {totale > PER_PAGINA_DESTINATARI && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "center", marginTop: 10 }}>
              <Button variant="ghost" onClick={() => setDa(Math.max(0, da - PER_PAGINA_DESTINATARI))} disabled={da === 0} style={{ padding: "6px 12px", fontSize: 12 }}>← Precedenti</Button>
              <span style={{ ...fontBody, fontSize: 12, color: GRAFITE }}>{numero(da + 1)}–{numero(Math.min(da + PER_PAGINA_DESTINATARI, totale))} di {numero(totale)}</span>
              <Button variant="ghost" onClick={() => setDa(da + PER_PAGINA_DESTINATARI)} disabled={da + PER_PAGINA_DESTINATARI >= totale} style={{ padding: "6px 12px", fontSize: 12 }}>Successivi →</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ----------------------------------------------- gli indirizzi rimbalzati
//
// «I 20 INDIRIZZI RIMBALZATI LI VOGLIO VEDERE DA QUALCHE PARTE PER
// VALUTARLI» (24/11/2026, il titolare dopo la prima campagna vera, con la
// forma dettata da lui: «a sinistra l'indirizzo rimbalzato, a destra un
// campo pulito dove posso mettere la correzione, e alla fine un tasto
// rinvia la mail agli indirizzi corretti»).
//
// Un rimbalzo contato non serve a niente, un rimbalzo LETTO sì: dei venti
// di oggi, tre erano un tasto sbagliato — «libero.ti», «gmail.con» — e
// quelle tre persone non hanno ricevuto niente per una lettera.
//
// IL SUGGERIMENTO SI OFFRE, NON SI SCRIVE. La casella nasce vuota come
// l'ha chiesta, e la correzione evidente compare accanto come pastiglia da
// premere: così nessuna mail parte verso un indirizzo che l'app ha
// indovinato e nessuno ha guardato. Chi propone è `correzioneEmail`, la
// stessa tabella di errori che avvisa chi scrive un'email nel modulo di
// iscrizione — un secondo elenco vorrebbe dire una casella che segnala
// «.ti» e una proposta che non lo sa correggere.
//
// E DOVE NON C'È NIENTE DA PROPORRE LO DICE, invece di tacere: su
// «no@claa.com» o su un nome di battesimo appoggiato a gmail la
// correzione non esiste — quella persona si chiama al telefono.
function IndirizziRimbalzati({ campagnaId, aggiornamento = 0, occupato = false, onRinvia }) {
  const [righe, setRighe] = useState([]);
  const [scritte, setScritte] = useState({});
  const [aperto, setAperto] = useState(true);

  useEffect(() => {
    if (!campagnaId) return;
    let vivo = true;
    supabase.from("crm_campagne_destinatari")
      .select("id, nome, email, stato, ultimo_evento, ultimo_evento_il")
      .eq("campagna_id", campagnaId).in("stato", ["rimbalzata", "segnalata"])
      .order("ultimo_evento_il", { ascending: true }).limit(500)
      .then(({ data }) => { if (vivo) { setRighe(Array.isArray(data) ? data : []); setScritte({}); } });
    return () => { vivo = false; };
  }, [campagnaId, aggiornamento]);

  if (!campagnaId || righe.length === 0) return null;

  // una correzione conta solo se è scritta E diversa da quella che ha
  // rimbalzato: il database la rifiuterebbe comunque, ma un tasto che
  // promette di rinviare due mail e ne manda una è un tasto che mente
  const pronte = righe
    .map((r) => ({ id: r.id, email: String(scritte[r.id] || "").trim().toLowerCase(), vecchia: String(r.email || "").toLowerCase() }))
    .filter((x) => x.email && x.email !== x.vecchia)
    .map(({ id, email }) => ({ id, email }));

  return (
    <div style={{ background: "#fff", border: "1px solid #F0C8C2", borderRadius: 14, padding: 16, marginTop: 16 }} data-rimbalzati>
      <button type="button" onClick={() => setAperto((a) => !a)}
        style={{ ...fontDisplay, fontSize: 15, fontWeight: 700, color: "#C0392B", background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
        {aperto ? "▾" : "▸"} Indirizzi rimbalzati ({numero(righe.length)})
      </button>
      {!aperto && <div style={{ ...fontBody, fontSize: 12, color: MUTED, marginTop: 4 }}>Premi per guardarli uno per uno e correggere quelli recuperabili.</div>}
      {aperto && (
        <>
          <div style={{ ...fontBody, fontSize: 12, color: GRAFITE, margin: "8px 0 12px", lineHeight: 1.5 }}>
            Questi non sono arrivati. Dove l’indirizzo è scritto storto — una coda «.ti» per «.it», «gmail.con» per
            «gmail.com» — la correzione si scrive a destra e la mail riparte. Dove invece l’indirizzo è messo per
            riempire un campo, o la casella è chiusa, non c’è niente da correggere: quella persona si chiama.
            <br />
            <b style={{ color: NAVY }}>L’indirizzo di prima resta segnato come rimbalzato</b>, quindi non lo userà più
            nessuna campagna; la correzione finisce anche sulla scheda del contatto.
          </div>
          {righe.map((r) => {
            const proposta = correzioneEmail(r.email);
            const avviso = avvisoEmail(r.email);
            const scritto = scritte[r.id] || "";
            const corretto = scritto.trim() && scritto.trim().toLowerCase() !== String(r.email || "").toLowerCase();
            return (
              <div key={r.id} data-rimbalzato={r.email}
                style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", padding: "10px 0", borderTop: `1px solid ${CREAM_BORDER}` }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ ...fontBody, fontSize: 13, color: NAVY, overflowWrap: "anywhere" }}>
                    <b>{r.nome || "(senza nome)"}</b>
                  </div>
                  <div style={{ ...fontBody, fontSize: 13, color: "#C0392B", overflowWrap: "anywhere" }}>{r.email}</div>
                  <div style={{ ...fontBody, fontSize: 11.5, color: avviso ? GOLD : MUTED, marginTop: 2 }}>
                    {avviso || "Indirizzo di forma giusta: forse la casella è piena o chiusa, oppure non è mai esistita."}
                  </div>
                  {String(r.ultimo_evento || "").startsWith("corretto in ") && (
                    <div style={{ ...fontBody, fontSize: 11.5, color: "#2E7D32", marginTop: 2 }}>Già {r.ultimo_evento}</div>
                  )}
                </div>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <input value={scritto} onChange={(e) => setScritte((x) => ({ ...x, [r.id]: e.target.value }))}
                    placeholder="indirizzo corretto" inputMode="email" data-correzione={r.email}
                    style={{ ...inputStyle, width: "100%", minWidth: 0, borderColor: corretto ? "#2E7D32" : CREAM_BORDER }} />
                  {proposta && !scritto && (
                    <button type="button" onClick={() => setScritte((x) => ({ ...x, [r.id]: proposta }))} data-proposta={proposta}
                      style={{ ...fontBody, fontSize: 11.5, color: NAVY, background: "#FBF3E4", border: `1px solid ${GOLD}`, borderRadius: 999, padding: "3px 10px", marginTop: 5, cursor: "pointer", overflowWrap: "anywhere", textAlign: "left" }}>
                      usa «{proposta}»
                    </button>
                  )}
                  {!proposta && !scritto && (
                    <div style={{ ...fontBody, fontSize: 11, color: MUTED, marginTop: 5 }}>Nessuna correzione evidente da proporre.</div>
                  )}
                </div>
              </div>
            );
          })}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${CREAM_BORDER}` }}>
            <Button onClick={() => onRinvia?.(pronte)} disabled={occupato || pronte.length === 0}>
              {pronte.length
                ? `Rinvia la mail a ${numero(pronte.length)} ${pronte.length === 1 ? "indirizzo corretto" : "indirizzi corretti"}`
                : "Rinvia la mail agli indirizzi corretti"}
            </Button>
            <span style={{ ...fontBody, fontSize: 12, color: MUTED }}>
              {pronte.length
                ? "Parte lo stesso testo di questa campagna, solo a chi hai corretto."
                : "Scrivi almeno una correzione: il tasto si accende da sé."}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------- le campagne fatte

// «USA QUESTO TESTO PER UNA CAMPAGNA NUOVA» (24/11/2026, chiesto dal
// titolare: «nelle campagne già usate… nello storico delle campagne»).
// Serve a mandare la STESSA mail a un altro gruppo: si scrive una volta e
// si spedisce a scaglioni — i clienti, poi chi è da richiamare, poi gli
// altri — invece di riscrivere il testo ogni volta o di rimetterlo in
// mezzo a una campagna già partita, che è chiusa in scrittura apposta.
//
// Tre decisioni:
//   * si copiano SOLO oggetto e testo. Il pubblico no: il senso del gesto
//     è cambiare gruppo, e portarsi dietro i filtri di prima vorrebbe
//     dire ritrovarsi davanti le stesse persone;
//   * nasce con «escludi quelle già spedite» ACCESA. È l'unico caso in
//     cui accenderla da sé è giusto: il testo è lo stesso di una mail già
//     partita, e riceverla due volte non è mai quello che si vuole. Si
//     spegne con un tocco;
//   * nasce BOZZA e senza destinatari, quindi non può partire niente per
//     sbaglio: prima si scelgono le persone, poi si prepara, poi si manda.
export async function creaCampagnaDaTesto(c, utente = "") {
  const campi = {
    nome: `Copia di ${c?.nome || "campagna"}`.slice(0, 200),
    oggetto: c?.oggetto || "",
    corpo_html: c?.corpo_html || "",
    filtri: { escludi_gia_spedite: true },
    creata_da: utente || null,
    aggiornata_il: new Date().toISOString(),
  };
  const { data, error } = await supabase.from("crm_campagne").insert(campi).select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("La campagna non è stata scritta: ricarica la pagina e riprova.");
  return data;
}

// La riga di una campagna, scritta una volta sola: la usano l'elenco «da
// finire» e quello delle altre. Due copie si scosterebbero al primo
// ritocco, e stanno una sotto l'altra nella stessa schermata.
// COM'E' ANDATA DAVVERO (01/12/2026).
//
// I numeri li fa il database (`v_email_consegne`), non la pagina, e sono
// cinque perche' cinque sono le cose che possono essere successe a una
// mail. Il quinto — «non lo sappiamo» — e' quello che mancava: prima
// stava dentro «spedite» insieme alle mail partite un minuto fa, e una
// campagna di sette giorni prima si leggeva meglio di com'era andata.
//
// I cinque numeri SOMMANO i destinatari, e se non tornassero vorrebbe
// dire che da qualche parte una riga e' in uno stato che nessuno nomina.
function EsitiCampagna({ campagnaId, inviataIl = null, aggiornamento = 0 }) {
  const [e, setE] = useState(null);
  useEffect(() => {
    let vivo = true;
    if (!campagnaId) return undefined;
    supabase.from("v_email_consegne").select("*").eq("campagna_id", campagnaId).maybeSingle()
      .then(({ data }) => { if (vivo) setE(data || null); });
    return () => { vivo = false; };
  }, [campagnaId, aggiornamento]);
  if (!e) return null;
  const voci = [
    ["consegnate", e.consegnate, "#2E7D32"],
    ["non arrivate", e.non_arrivate, "#C0392B"],
    ["mai partite", e.mai_partite, "#C0392B"],
    ["in viaggio", e.in_viaggio, GRAFITE],
    ["ancora in coda", e.in_coda, MUTED],
  ].filter(([, n]) => (n || 0) > 0);
  return (
    <div style={{ ...fontBody, fontSize: 12.5, color: GRAFITE, marginTop: 12, lineHeight: 1.7 }} data-com-e-andata>
      <b style={{ color: NAVY }}>Com'è andata:</b>{" "}
      {voci.map(([nome, n, colore], i) => (
        <span key={nome}>
          {i > 0 ? " · " : ""}<b style={{ color: colore }}>{numero(n)}</b> {nome}
        </span>
      ))}
      {voci.length === 0 ? "ancora niente" : ""} su {numero(e.destinatari)}.
      {inviataIl ? ` Finita il ${dataOraIt(inviataIl)}.` : ""}
      {(e.non_lo_sappiamo || 0) > 0 && (
        <div style={{ marginTop: 8, color: "#8A6D1D", background: "#FBF0DC", border: "1px solid #E7D3A8", borderRadius: 10, padding: "8px 10px" }} data-senza-esito>
          <b>{numero(e.non_lo_sappiamo)} senza esito.</b> Sono partite da più di un&apos;ora e Resend non
          ci ha ancora detto com&apos;è finita. Non vuol dire che non siano arrivate: vuol dire che non
          lo sappiamo. Si rimettono in pari da «Destinatari, uno per uno».
        </div>
      )}
    </div>
  );
}

// I NUMERI SONO QUELLI DI `v_email_consegne` (01/12/2026), e il quarto e'
// quello che mancava.
//
// Il titolare: «costruisci un sistema infallibile che dice sempre il vero
// su mail consegnate e non». Qui si leggeva «N spedite», e dentro quel
// numero stavano insieme due cose diverse: le mail partite da un minuto
// e quelle partite una settimana fa di cui non si e' mai saputo niente.
// Misurato quel giorno: 150 righe ferme su «spedita» dal 24/11, e la
// prima controllata a mano su Resend risultava CONSEGNATA.
//
// «Non lo sappiamo» non e' un guasto e non e' un no: e' una mail partita
// di cui l'esito non ci e' tornato. Si dice cosi', separata dalle altre.
function RigaCampagna({ c, e, onApri, onUsaTesto = null, daFinire = false }) {
  const consegnate = e.consegnate || 0;        // consegnate + aperte, dalla vista
  const nonArrivate = e.non_arrivate || 0;     // rimbalzate + segnalate
  const maiPartite = e.mai_partite || 0;
  const inViaggio = e.in_viaggio || 0;
  const boh = e.non_lo_sappiamo || 0;
  return (
    <div onClick={() => onApri(c)} role="button" style={{ padding: "10px 0", borderTop: `1px solid ${CREAM_BORDER}`, cursor: "pointer", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }} data-campagna={c.id}>
      <span style={{ flex: "1 1 240px", minWidth: 0 }}>
        <span style={{ ...fontBody, fontSize: 14, fontWeight: 700, color: NAVY }}>{c.nome}</span>
        <span style={{ display: "block", ...fontBody, fontSize: 11.5, color: MUTED }}>{c.oggetto || "(senza oggetto)"} · {dataOraIt(c.creata_il)}{c.creata_da ? ` · ${c.creata_da}` : ""}</span>
      </span>
      <span style={{ ...fontBody, fontSize: 12, fontWeight: 700, color: c.stato === "inviata" ? "#2E7D32" : c.stato === "in_invio" ? "#8A6D1D" : GRAFITE, background: "#F3F0E8", border: `1px solid ${CREAM_BORDER}`, borderRadius: 999, padding: "3px 10px" }}>{STATI_CAMPAGNA[c.stato] || c.stato}</span>
      <span style={{ ...fontBody, fontSize: 12, color: GRAFITE, whiteSpace: "nowrap" }} data-esiti={c.id}>
        {numero(e.destinatari ?? c.totale_destinatari)} destinatari
        {consegnate ? ` · ${numero(consegnate)} consegnate` : ""}{e.aperte ? ` · ${numero(e.aperte)} aperte` : ""}
        {nonArrivate ? ` · ${numero(nonArrivate)} non arrivate` : ""}
        {maiPartite ? ` · ${numero(maiPartite)} mai partite` : ""}
        {inViaggio ? ` · ${numero(inViaggio)} in viaggio` : ""}
        {e.in_coda ? ` · ${numero(e.in_coda)} ancora in coda` : ""}
      </span>
      {/* IL NUMERO CHE NON SI DEVE POTER CONFONDERE con le consegnate:
          sta in una pastiglia sua, e dice da sé cosa vuol dire. */}
      {boh > 0 && (
        <span
          title="Partite da più di un'ora e nessun esito tornato da Resend: non vuol dire che non siano arrivate, vuol dire che non lo sappiamo."
          style={{ ...fontBody, fontSize: 12, fontWeight: 700, color: "#8A6D1D", background: "#FBF0DC", border: "1px solid #E7D3A8", borderRadius: 999, padding: "3px 10px", whiteSpace: "nowrap" }}
          data-non-lo-sappiamo={c.id}
        >
          {numero(boh)} senza esito
        </span>
      )}
      {/* il tasto NON spedisce: apre. Spedire da un elenco con un tocco
          vorrebbe dire far partire mail vere senza vedere il testo */}
      {daFinire && <span style={{ ...fontBody, fontSize: 12, fontWeight: 700, color: "#fff", background: NAVY, borderRadius: 999, padding: "5px 12px", whiteSpace: "nowrap" }}>Riprendi →</span>}
      {/* il tasto sta DENTRO una riga che si preme: senza fermare il
          tocco, premerlo aprirebbe anche la campagna di prima */}
      {onUsaTesto && !!String(c.corpo_html || c.oggetto || "").trim() && (
        <button
          type="button"
          onClick={(ev) => { ev.stopPropagation(); onUsaTesto(c); }}
          title="Scrive una campagna nuova con questo oggetto e questo testo, da mandare a un altro gruppo"
          style={{ ...fontBody, fontSize: 12, fontWeight: 700, color: NAVY, background: "#fff", border: `1px solid ${GOLD}`, borderRadius: 999, padding: "5px 12px", whiteSpace: "nowrap", cursor: "pointer" }}
          data-usa-testo={c.id}
        >
          Usa questo testo
        </button>
      )}
    </div>
  );
}

export function ElencoCampagne({ onApri, onChiudi, onUsaTesto = null }) {
  const [campagne, setCampagne] = useState(null);
  const [esiti, setEsiti] = useState({});
  useEffect(() => {
    supabase.from("crm_campagne").select("*").order("creata_il", { ascending: false }).limit(200)
      .then(({ data }) => setCampagne(Array.isArray(data) ? data : []));
  }, []);
  // IL CONTO LO FA IL DATABASE (24/11/2026). Prima si leggevano le righe
  // dei destinatari con `.limit(100000)` e si contavano qui: ma PostgREST
  // ne serve MILLE, e su 58.000 righe consegnate, aperte, rimbalzate e
  // «quante restano in coda» erano i numeri delle prime mille — falsi
  // senza dirlo, proprio nella pagina da cui si riprende una spedizione.
  useEffect(() => {
    if (!campagne?.length) return;
    supabase.from("v_email_consegne").select("*").in("campagna_id", campagne.map((c) => c.id))
      .then(({ data }) => {
        const per = {};
        (data || []).forEach((r) => { per[r.campagna_id] = r; });
        setEsiti(per);
      });
  }, [campagne]);

  // UNA CAMPAGNA «DA FINIRE» ha ancora gente in coda e non e' chiusa.
  // `annullata` e `inviata` restano fuori per definizione; una bozza senza
  // destinatari non e' «da finire», e' da scrivere.
  const daFinire = (campagne || []).filter((c) => ["pronta", "in_invio"].includes(c.stato) && (esiti[c.id]?.in_coda || 0) > 0);
  const finite = (campagne || []).filter((c) => !daFinire.includes(c));

  return (
    <div style={{ background: "transparent", minHeight: "100vh" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "24px 16px 80px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <button type="button" onClick={onChiudi} style={{ ...fontBody, fontSize: 13, color: NAVY, background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 999, padding: "6px 12px", cursor: "pointer" }}>← Contatti</button>
          <div style={{ ...stileTitoloPagina, color: NAVY }}>Campagne</div>
        </div>
        {campagne === null && <div style={{ ...fontBody, fontSize: 13, color: MUTED, padding: "14px 2px" }}>Carico…</div>}
        {campagne?.length === 0 && <div style={{ ...fontBody, fontSize: 13, color: MUTED, padding: "14px 2px" }}>Nessuna campagna ancora. Si parte da «Componi mail» nella lista contatti.</div>}

        {/* DA FINIRE IN CIMA (24/11/2026, il titolare: «un'area in cui ci
            sono le campagne in corso, anche se stoppate, dove posso
            rientrare e terminare la spedizione»). L'area c'era: quello che
            mancava era che una campagna a meta' si riconoscesse a colpo
            d'occhio, invece di stare in mezzo alle altre con la sola
            pastiglia dello stato. */}
        {!!daFinire.length && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ ...fontBody, fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }} data-da-finire>
              Da finire — {daFinire.length === 1 ? "una campagna" : `${daFinire.length} campagne`}, {numero(daFinire.reduce((t, c) => t + (esiti[c.id]?.in_coda || 0), 0))} mail ancora in coda
            </div>
            <div style={{ background: "#fff", border: `1px solid ${GOLD}`, borderRadius: 14, padding: "4px 16px" }}>
              {daFinire.map((c) => <RigaCampagna key={c.id} c={c} e={esiti[c.id] || {}} onApri={onApri} onUsaTesto={onUsaTesto} daFinire />)}
            </div>
          </div>
        )}

        {!!finite.length && (
          <>
            {!!daFinire.length && <div style={{ ...fontBody, fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>Le altre</div>}
            <div style={{ background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, padding: "4px 16px" }}>
              {finite.map((c) => <RigaCampagna key={c.id} c={c} e={esiti[c.id] || {}} onApri={onApri} onUsaTesto={onUsaTesto} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
