// LISTINO ACQUISTI. 02/12/2026.
//
// Il titolare: «mi devi fare una nuova area in magazzino/shop che si
// chiama listino acquisti, che è un listino con immagini nome del
// prodotto e prezzo di acquisto di ogni prodotto, divisi per categorie
// come tutti gli altri listini, con un flag che se attivato esclude o la
// categoria o il prodotto e un tasto per generare un pdf. In questo
// listino le immagini sono grandi il doppio del solito.»
//
// QUESTO FOGLIO PORTA I COSTI D'ACQUISTO, e non è un listino da
// consegnare: il listino rivenditori esiste apposta per non farli uscire
// mai. Per questo il PDF scrive «DOCUMENTO INTERNO» su ogni pagina e la
// pagina lo dice prima di generarlo.
//
// Il conto non sta qui: `v_prezzi_listini` dà il costo di ogni prodotto,
// e per un kit la somma della sua distinta. Un secondo conto in pagina
// direbbe un costo diverso da quello su cui il listino rivenditori
// calcola i prezzi.
import React, { useEffect, useMemo, useState } from "react";
import { NAVY, CREAM_BORDER, BG, MUTED, GOLD, fontBody, stileTitoloPagina, inputStyle } from "../ui/stile.js";
import { Button, TastoLivelloPrecedente } from "../ui/base.jsx";
import {
  leggiListinoAcquisti, leggiEscluseAcquisti, salvaEscluseAcquisti, leggiImpostazione, salvaImpostazione,
  salvaNomeTradotto,
} from "./dati.js";
import {
  CHIAVE_REPARTI_ESCLUSI_ACQUISTI, CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI,
  CHIAVE_SENZA_SPEDIZIONE_ACQUISTI, CHIAVE_SPEDIZIONE_PCT_ACQUISTI, SPEDIZIONE_PCT_DEFAULT,
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, haCosto, repartoDi, prezzoDaStampare,
  testoCineseDelFoglio, CHIAVE_STIMA_ACQUISTI,
} from "./listinoAcquisti.js";
import {
  PAROLE, repartoTradotto, moneteDisponibili, importo, conSimbolo,
  CHIAVE_CAMBI_ACQUISTI, CAMBI_VUOTI, cambiValidi,
} from "./listinoAcquistiLingue.js";
import { creaListinoAcquistiPdf, caricaFontCinese, cineseSenzaGlifo, FONT_CINESE_SECCHIO, FONT_CINESE_FILE, sembraUnFont } from "./listinoAcquistiPdf.js";
import { leggiCambiDelGiorno, cambiDiversi, frasesuiCambi, scriviCambio, FONTE_MANO } from "./cambi.js";
import { stimeAnnue, euroAnnui, oggiLocale, finestraMisurata } from "./consumoAnnuo.js";
import { scaricaPdf } from "../file/pdf.js";
import { supabase } from "../supabase.js";

// LA FOTO È GRANDE IL DOPPIO ANCHE QUI, non solo nel PDF: le altre liste
// di prodotti dell'app la tengono in un quadrato da 34 (kit, logistica,
// raccolta materiale). Questo listino si guarda per riconoscere un
// prodotto, non per leggere una riga.
const LATO_FOTO = 68;
const ROSSO = "#C0392B";
const euroIt = (n) => Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PaginaListinoAcquisti({
  getPdfLib, onBack, titolo = "Listino acquisti",
  // per la STIMA DEL CONSUMO PERSONALE: le stesse cose che riceve
  // «Calcolo consumi». Senza, la colonna non si offre nemmeno — una
  // stima che non si puo' calcolare non deve avere un interruttore.
  corsi = null, corsiDate = null, iscritti = null,
  quantitaPerEdizione = null, venditePerProdotto = null,
}) {
  const [righe, setRighe] = useState(null);
  const [errore, setErrore] = useState("");
  const [repartiEsclusi, setRepartiEsclusi] = useState([]);
  const [prodottiEsclusi, setProdottiEsclusi] = useState([]);
  // LA TERZA SPUNTA: i prodotti a cui si toglie la spedizione.
  const [senzaSpedizione, setSenzaSpedizione] = useState([]);
  const [spedizionePct, setSpedizionePct] = useState(SPEDIZIONE_PCT_DEFAULT);
  const [cambi, setCambi] = useState(CAMBI_VUOTI);
  const [bozzaCambi, setBozzaCambi] = useState(null);
  const [cambiInCorso, setCambiInCorso] = useState(false);
  const [cambiNonLetti, setCambiNonLetti] = useState(false);
  // il font cinese: `null` = non ancora cercato, `false` = non c'e'
  const [fontCinese, setFontCinese] = useState(null);
  // QUELLO CHE QUEL FONT NON SA DISEGNARE. Caricato per sbaglio un
  // Noto Sans TC (tradizionale) al posto di un SC (semplificato),
  // `embedFont` riesce e il PDF esce con dei BUCHI dentro le parole —
  // «产品» stampato « 品» — e il pannello diceva «esce anche in cinese».
  // Si guarda PRIMA di generare: scoprirlo aprendo il foglio vuol dire
  // scoprirlo dopo averlo mandato a un fornitore.
  const [copertura, setCopertura] = useState(null);
  // «app» = il font che l'app si porta dietro, «secchio» = uno caricato
  // a mano. Serve a non offrire una sostituzione che non cambierebbe
  // niente: il file dell'app viene letto per primo.
  const [fontDa, setFontDa] = useState(null);
  const [caricandoFont, setCaricandoFont] = useState(false);
  // la colonna «stima consumo personale»: si spegne, e la scelta si
  // ricorda (03/12/2026, «una colonna disattivabile»)
  const [conStima, setConStima] = useState(true);
  const [cerca, setCerca] = useState("");
  const [generando, setGenerando] = useState(false);
  const [avanzamento, setAvanzamento] = useState(null);
  const [esito, setEsito] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        // una lettura sola: `v_listino_acquisti` porta gia' i nomi
        // tradotti e il reparto, e la sua regola d'ingresso e' il COSTO
        // d'acquisto e non il prezzo di vendita
        const r = await leggiListinoAcquisti();
        if (vivo) setRighe(r || []);
      } catch (e) {
        if (vivo) { setRighe([]); setErrore(`Non sono riuscito a leggere il listino: ${e?.message || e}`); }
      }
    })();
    leggiEscluseAcquisti(CHIAVE_REPARTI_ESCLUSI_ACQUISTI).then((v) => { if (vivo) setRepartiEsclusi(v.map(String)); });
    leggiEscluseAcquisti(CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI).then((v) => { if (vivo) setProdottiEsclusi(v.map(String)); });
    leggiEscluseAcquisti(CHIAVE_SENZA_SPEDIZIONE_ACQUISTI).then((v) => { if (vivo) setSenzaSpedizione(v.map(String)); });
    leggiImpostazione(CHIAVE_SPEDIZIONE_PCT_ACQUISTI, SPEDIZIONE_PCT_DEFAULT)
      .then((v) => { if (vivo && Number(v) > 0) setSpedizionePct(Number(v)); });
    // PRIMA quelli salvati, perche' la pagina deve mostrare subito
    // qualcosa; POI quelli di oggi, che arrivano un attimo dopo e li
    // sostituiscono se sono cambiati davvero.
    leggiImpostazione(CHIAVE_CAMBI_ACQUISTI, CAMBI_VUOTI).then((v) => {
      if (!vivo) return;
      const salvati = cambiValidi(v);
      setCambi(salvati);
      aggiornaCambi(salvati, { silenzioso: true });
    });
    // IL FONT SI CERCA SUBITO, perche' la pagina deve poter dire PRIMA di
    // generare se il cinese uscira' o no: scoprirlo aprendo il PDF
    // vorrebbe dire mandarlo a un fornitore e accorgersene dopo.
    leggiImpostazione(CHIAVE_STIMA_ACQUISTI, true).then((v) => { if (vivo) setConStima(v !== false); });
    caricaFontCinese(supabase).then((f) => {
      if (!vivo) return;
      setFontCinese(f?.bytes || false);
      setFontDa(f?.origine || null);
    });
    return () => { vivo = false; };
  }, []);

  // LE SPUNTE SI SALVANO SUBITO, e si dice se non ci riescono: una
  // esclusione che si crede salvata e torna alla prossima apertura
  // rimette nel foglio un prodotto che qualcuno aveva tolto.
  async function cambiaReparti(nuovi) {
    setRepartiEsclusi(nuovi); setEsito("");
    try { await salvaEscluseAcquisti(CHIAVE_REPARTI_ESCLUSI_ACQUISTI, nuovi); }
    catch (e) { setErrore(`Non sono riuscito a salvare l'esclusione: ${e?.message || e}`); }
  }
  async function cambiaProdotti(nuovi) {
    setProdottiEsclusi(nuovi); setEsito("");
    try { await salvaEscluseAcquisti(CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI, nuovi); }
    catch (e) { setErrore(`Non sono riuscito a salvare l'esclusione: ${e?.message || e}`); }
  }
  // UNA TRADUZIONE SI CORREGGE DOVE SI LEGGE. La scrittura aggiorna
  // anche la riga in pagina: senza, la casella tornerebbe al valore di
  // prima appena perde il fuoco, e sembrerebbe che il salvataggio non
  // abbia funzionato.
  async function correggiNome(riga, campo, valore) {
    const testo = String(valore || "").trim();
    if (testo === String(riga[campo] || "")) return;
    try {
      await salvaNomeTradotto(riga.id, campo, testo);
      setRighe((tutte2) => (tutte2 || []).map((x) => (x.id === riga.id
        ? { ...x, [campo]: testo || null, nome_tradotto_il: null } : x)));
      setErrore("");
    } catch (e) {
      setErrore(`Non sono riuscito a salvare la traduzione: ${e?.message || e}`);
    }
  }

  async function cambiaSpedizione(nuovi) {
    setSenzaSpedizione(nuovi); setEsito("");
    try { await salvaEscluseAcquisti(CHIAVE_SENZA_SPEDIZIONE_ACQUISTI, nuovi); }
    catch (e) { setErrore(`Non sono riuscito a salvare la spedizione: ${e?.message || e}`); }
  }
  async function salvaPercentuale(valore) {
    const n = Number(String(valore).replace(",", "."));
    if (!Number.isFinite(n) || n <= 0 || n >= 100) {
      setErrore("La percentuale della spedizione dev'essere fra 0 e 100.");
      return;
    }
    setSpedizionePct(n); setErrore(""); setEsito("");
    try { await salvaImpostazione(CHIAVE_SPEDIZIONE_PCT_ACQUISTI, n); }
    catch (e) { setErrore(`Non sono riuscito a salvare la percentuale: ${e?.message || e}`); }
  }
  // I CAMBI SI PRENDONO DA SOLI, OGNI GIORNO (02/12/2026, chiesto dal
  // titolare: «i cambi rilevi ogni giorno quelli aggiornati»).
  //
  // Dalla BCE, via `api.frankfurter.dev`: la chiede il browser, quindi
  // non serve nessuna edge function da pubblicare. Si legge all'apertura
  // della pagina e col tasto; si SCRIVE solo se e' cambiato qualcosa,
  // perche' salvare lo stesso numero a ogni apertura farebbe sembrare
  // «aggiornato oggi» un cambio fermo da venerdi'.
  //
  // UN CAMBIO SCRITTO A MANO NON SI SOVRASCRIVE DA SOLO: e' una
  // decisione (un cambio contrattuale, per dire), e una decisione non si
  // disfa in silenzio. Il tasto, che e' un gesto esplicito, la disfa.
  async function aggiornaCambi(partenza, { silenzioso = false, forzando = false } = {}) {
    const base = partenza || cambi;
    if (silenzioso && base?.fonte === FONTE_MANO) return;
    setCambiInCorso(true);
    const nuovi = await leggiCambiDelGiorno();
    setCambiInCorso(false);
    if (!nuovi) {
      setCambiNonLetti(true);
      if (!silenzioso) setErrore("Non sono riuscito a leggere i cambi di oggi: restano quelli di prima.");
      return;
    }
    setCambiNonLetti(false);
    if (!forzando && !cambiDiversi(base, nuovi) && base?.fonte) { setCambi(cambiValidi(base)); return; }
    setCambi(cambiValidi(nuovi)); setBozzaCambi(null);
    try { await salvaImpostazione(CHIAVE_CAMBI_ACQUISTI, nuovi); }
    catch (e) { setErrore(`Cambi letti ma non salvati: ${e?.message || e}`); }
  }

  // IL CAMBIO SCRITTO A MANO resta per chi ha un cambio suo — un accordo
  // col fornitore, non il mercato. Si marca `a mano` apposta, cosi'
  // l'aggiornamento automatico lo lascia stare e la pagina puo' dire che
  // non e' quello della BCE.
  async function salvaCambi(usd, cny) {
    const n = (x) => {
      const v = Number(String(x ?? "").replace(",", "."));
      return Number.isFinite(v) && v > 0 ? v : null;
    };
    const nuovo = {
      usd: n(usd), cny: n(cny), fonte: FONTE_MANO,
      data: new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome" }),
      letto_il: new Date().toISOString(),
    };
    if (!nuovo.usd && !nuovo.cny) { nuovo.data = null; nuovo.fonte = null; }
    setCambi(cambiValidi(nuovo)); setBozzaCambi(null); setErrore(""); setEsito("");
    try { await salvaImpostazione(CHIAVE_CAMBI_ACQUISTI, nuovo); }
    catch (e) { setErrore(`Non sono riuscito a salvare i cambi: ${e?.message || e}`); }
  }
  // IL FONT SI CARICA UNA VOLTA SOLA. Si controlla che sia davvero un
  // font prima di mandarlo su: un file sbagliato farebbe fallire
  // `embedFont` a meta' documento, e il listino non uscirebbe affatto.
  async function caricaIlFont(file) {
    if (!file) return;
    setCaricandoFont(true); setErrore(""); setEsito("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!sembraUnFont(bytes)) {
        setErrore("Questo file non è un font TrueType o OpenType: serve un .ttf o un .otf (per esempio Noto Sans SC).");
        setCaricandoFont(false);
        return;
      }
      const { error: e1 } = await supabase.storage.from(FONT_CINESE_SECCHIO)
        .upload(FONT_CINESE_FILE, file, { upsert: true });
      if (e1) throw e1;
      setFontCinese(bytes);
      setEsito("Font caricato. Qui sopra c'è scritto se sa disegnare tutto il cinese del foglio.");
    } catch (e) {
      setErrore(`Non sono riuscito a caricare il font: ${e?.message || e}`);
    }
    setCaricandoFont(false);
  }

  const tutte = righe || [];
  const reparti = useMemo(() => repartiDelListinoAcquisti(tutte), [tutte]);
  const fuoriReparto = useMemo(() => new Set(repartiEsclusi), [repartiEsclusi]);
  const fuoriProdotto = useMemo(() => new Set(prodottiEsclusi), [prodottiEsclusi]);
  // Il conto passa dalla STESSA funzione che filtra il PDF: due filtri
  // direbbero un numero promesso e un foglio diverso.
  const nelPdf = useMemo(
    () => righeDelPdfAcquisti(tutte, { reparti: repartiEsclusi, prodotti: prodottiEsclusi }),
    [tutte, repartiEsclusi, prodottiEsclusi],
  );
  // SI PUÒ STIMARE? Solo con tutto quello che serve: senza, la colonna
  // non si offre nemmeno. Un interruttore che accende una colonna di
  // trattini è peggio di un interruttore che manca.
  const sipuoStimare = !!(quantitaPerEdizione && corsiDate && iscritti);

  // LA STIMA, calcolata UNA VOLTA per tutti i prodotti. Costa come
  // calcolarne uno: `quantitaPerEdizione` dà la mappa di tutti i
  // prodotti di un'edizione, quindi le edizioni si percorrono una volta
  // sola. Il motore è quello di «Calcolo consumi», non una copia.
  const stima = useMemo(() => {
    if (!sipuoStimare || !conStima) return null;
    try {
      const f = finestraMisurata(oggiLocale());
      return stimeAnnue({
        corsiDate, corsi: corsi || [], iscritti,
        quantitaPerEdizione,
        // LA STESSA FINESTRA che misura i corsi: le vendite chieste su
        // un altro periodo darebbero un ritmo che non si parla con
        // l'altro, dentro lo stesso numero
        venditePerProdotto: venditePerProdotto ? venditePerProdotto(f.dal, f.al) : null,
      });
    } catch (e) {
      // NON SI TACE. Il 03/12/2026 questa `catch` muta ha nascosto un
      // guasto per una pubblicazione intera: le tabelle della stima
      // erano state dichiarate nella mappa sbagliata, il conto esplodeva
      // e la colonna semplicemente non compariva — né in pagina né nel
      // foglio — senza che niente lo dicesse.
      return { stime: new Map(), errore: e?.message || String(e) };
    }
  }, [sipuoStimare, conStima, corsiDate, corsi, iscritti, quantitaPerEdizione, venditePerProdotto]);

  async function cambiaStima(acceso) {
    setConStima(acceso);
    try { await salvaImpostazione(CHIAVE_STIMA_ACQUISTI, acceso); }
    catch { setErrore("La scelta non si è salvata: alla prossima apertura la colonna torna com’era."); }
  }

  // LA COPERTURA DEL FONT, misurata sul testo che QUEL foglio disegnerà
  // (`testoCineseDelFoglio`, la stessa funzione che usa il PDF: due idee
  // di «cosa ci sarà scritto» vorrebbero dire un pannello che dice «a
  // posto» e un foglio con i buchi). Si rifà quando cambiano le
  // esclusioni, perché togliere un reparto toglie anche il suo nome.
  useEffect(() => {
    let vivo = true;
    if (!fontCinese || !nelPdf.length) { setCopertura(null); return () => { vivo = false; }; }
    (async () => {
      let fontkit = null;
      try { fontkit = (await import("@pdf-lib/fontkit")).default; } catch { fontkit = null; }
      if (!vivo || !fontkit) return;
      const { cornice, nomi } = testoCineseDelFoglio(nelPdf);
      const mancaCornice = cineseSenzaGlifo(fontkit, fontCinese, cornice);
      const mancaNomi = cineseSenzaGlifo(fontkit, fontCinese, nomi);
      if (!vivo) return;
      // quanti NOMI hanno un buco si conta dai caratteri già trovati, con
      // del lavoro su stringhe: chiamare `cineseSenzaGlifo` riga per riga
      // vorrebbe dire rileggere un font da undici megabyte trecento volte
      const buchi = new Set(mancaNomi);
      setCopertura({
        linguaSbagliata: mancaCornice.length > 0,
        mancanti: [...new Set([...mancaCornice, ...mancaNomi])],
        quantiNomi: buchi.size === 0 ? 0 : nelPdf.filter((p) => p.nome_zh && p.nome_zh !== p.nome
          && [...p.nome_zh].some((ch) => buchi.has(ch))).length,
      });
    })();
    return () => { vivo = false; };
  }, [fontCinese, nelPdf]);

  // le stesse opzioni che andranno al PDF: il prezzo lo decide
  // `prezzoDaStampare` in un posto solo, qui e di là
  const opzioniPrezzo = useMemo(
    () => ({ senzaSpedizione: new Set(senzaSpedizione), spedizionePct }),
    [senzaSpedizione, spedizionePct],
  );
  const monete = useMemo(() => moneteDisponibili(cambi), [cambi]);
  const fuoriSpedizione = useMemo(() => new Set(senzaSpedizione), [senzaSpedizione]);
  const senzaCosto = useMemo(() => tutte.filter((r) => !haCosto(r)), [tutte]);
  // QUANTI NOMI NON LI HA ANCORA RILETTI NESSUNO. Non e' una curiosita':
  // questo foglio va a un fornitore, e una riga tradotta male che nessuno
  // ha guardato e' un ordine sbagliato.
  const daRileggere = useMemo(() => tutte.filter((r) => r.nome_tradotto_il), [tutte]);
  // I PRODOTTI SENZA FOTO si contano e si dicono: nel foglio la loro
  // riga ha un quadrato vuoto, e il titolare l'ha letta come un guasto
  // («perché qui manca l'immagine?»). Quella volta il guasto c'era
  // davvero — le foto nostre non passavano dal ponte — ma per questi la
  // foto non esiste in anagrafica, e dirlo è l'unico modo di non far
  // cercare un difetto che non c'è.
  const senzaFoto = useMemo(() => nelPdf.filter((r) => !r.foto_url), [nelPdf]);

  // il totale della stima si fa SULLE RIGHE CHE ESCONO, non su tutte:
  // deve dire quello che il foglio dirà
  const totaleStima = useMemo(() => {
    if (!stima) return { pezzi: 0, euro: 0, senza: 0 };
    let pezzi = 0, euro = 0, senza = 0;
    nelPdf.forEach((r) => {
      const v = stima.stime.get(r.id);
      if (!v) { senza += 1; return; }
      pezzi += v.pezzi;
      euro += euroAnnui(v.pezzi, prezzoDaStampare(r, opzioniPrezzo)) || 0;
    });
    return { pezzi, euro: Math.round(euro * 100) / 100, senza };
  }, [stima, nelPdf, opzioniPrezzo]);

  const filtro = cerca.trim().toLowerCase();

  async function generaPdf() {
    setGenerando(true); setEsito(""); setErrore(""); setAvanzamento({ fatte: 0, tutte: nelPdf.length });
    try {
      const r = await creaListinoAcquistiPdf(tutte, {
        getPdfLib,
        escluse: { reparti: repartiEsclusi, prodotti: prodottiEsclusi },
        senzaSpedizione, spedizionePct, cambi,
        fontCinese: fontCinese || null,
        // la colonna della stima va nel foglio quando è accesa: è la
        // decisione del 03/12/2026, «si voglio dargli l'informazione»
        stime: stima ? stima.stime : null,
        onAvanzamento: (fatte, quante) => setAvanzamento({ fatte, tutte: quante }),
      });
      const oggi = new Date().toISOString().slice(0, 10);
      scaricaPdf(r.bytes, `listino-acquisti-${oggi}.pdf`);
      setEsito(`Fatto: ${r.prodotti} prodotti su ${r.pagine} pagine, ${r.reparti} reparti,`
        + ` ${r.monete.join(" · ")}${r.cinese ? " · italiano, inglese e cinese" : " · italiano e inglese"}`
        + (r.fontDellaLinguaSbagliata
          ? " (il cinese no: il font caricato è di un'altra lingua e non sa disegnare"
            + ` ${r.cineseMancanti.length} caratteri della cornice — sostituiscilo con un Noto Sans SC)`
          : (!r.cinese && fontCinese ? " (il font non si è potuto innestare)" : ""))
        + (r.cinese && r.cineseMancanti?.length
          ? ` — attenzione: ${r.cineseMancanti.length} caratteri cinesi non sono nel font e sono usciti come un buco.`
          : ".")
        + ` Totale ai prezzi del foglio € ${euroIt(r.totale)}.`);
    } catch (e) {
      setErrore(`Non sono riuscito a generare il PDF: ${e?.message || e}`);
    }
    setGenerando(false); setAvanzamento(null);
  }

  return (
    <div style={{ background: "transparent", minHeight: "100vh", padding: "24px 16px 60px" }}>
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6, flexWrap: "wrap" }}>
          <TastoLivelloPrecedente titolo="Gestione magazzino e shop" onClick={onBack} />
          <div style={{ ...stileTitoloPagina, color: NAVY }}>{titolo}</div>
          <span data-titolo-tradotto style={{ ...fontBody, fontSize: 12.5, color: MUTED }}>
            {PAROLE.titolo.en} · {PAROLE.titolo.zh}
          </span>
        </div>
        <div style={{ ...fontBody, fontSize: 14, color: MUTED, marginBottom: 18, lineHeight: 1.6 }}>
          Foto, nome e <b>prezzo di acquisto</b> di ogni prodotto, divisi per reparto.
          {" "}
          <b style={{ color: ROSSO }}>Non è un listino da consegnare:</b> porta i costi, e il PDF lo scrive su ogni pagina.
        </div>

        {errore && (
          <div style={{ ...fontBody, fontSize: 13, color: ROSSO, background: "#FBEAEA", borderRadius: 10, padding: "9px 12px", marginBottom: 14 }}>{errore}</div>
        )}

        {/* COSA FINIRÀ NEL FOGLIO, prima di premere. «Genera PDF» senza
            dire quanti prodotti escono è un tasto che si preme a occhi
            chiusi, e le esclusioni restano da una volta all'altra: chi
            riapre questa pagina fra un mese deve leggere cosa aveva
            tolto, non ricordarselo. */}
        <div style={{ background: BG, border: `1px solid ${GOLD}`, borderRadius: 14, padding: "14px 16px", marginBottom: 18 }}>
          <div data-nel-pdf={nelPdf.length} style={{ ...fontBody, fontSize: 13.5, color: NAVY, lineHeight: 1.6 }}>
            Il PDF conterrà <b>{nelPdf.length}</b> prodotti su {tutte.length}, per un totale, ai prezzi di questo foglio, di <b>€ {euroIt(totaleACosto(nelPdf, opzioniPrezzo))}</b>.
            {stima && (stima.errore || !stima.stime.size) && (
              <div data-stima-vuota style={{ color: ROSSO, marginTop: 4 }}>
                <b>La stima del consumo personale non è uscita</b>
                {stima.errore
                  ? <>: {stima.errore}.</>
                  : <>: dei corsi e delle vendite non è arrivato niente, quindi non c’è da cosa stimare.</>}
                {" "}La colonna resta vuota, e nel PDF non compare.
              </div>
            )}
            {stima && stima.stime.size > 0 && (
              <div data-totale-stima style={{ color: NAVY, marginTop: 4 }}>
                <b>Stima consumo personale</b> di quello che esce nel foglio: <b>{totaleStima.pezzi}</b> pezzi all’anno, <b>€ {euroIt(totaleStima.euro)}</b> ai prezzi di questo foglio.
                {totaleStima.senza > 0 && (
                  <> Per <b>{totaleStima.senza}</b> {totaleStima.senza === 1 ? "prodotto" : "prodotti"} non c’è da cosa stimare — non {totaleStima.senza === 1 ? "sta" : "stanno"} in nessun kit e non {totaleStima.senza === 1 ? "è stato comprato" : "sono stati comprati"} nell’ultimo anno — e la colonna scrive un trattino, non uno zero.</>
                )}
              </div>
            )}
            {repartiEsclusi.length > 0 && (
              <div data-reparti-esclusi={repartiEsclusi.length} style={{ color: "#8A6D1D", marginTop: 4 }}>
                Fuori {repartiEsclusi.length === 1 ? "un reparto" : `${repartiEsclusi.length} reparti`}: {repartiEsclusi.join(" · ")}.
              </div>
            )}
            {prodottiEsclusi.length > 0 && (
              <div data-prodotti-esclusi={prodottiEsclusi.length} style={{ color: "#8A6D1D", marginTop: 2 }}>
                E {prodottiEsclusi.length === 1 ? "un prodotto escluso" : `${prodottiEsclusi.length} prodotti esclusi`} uno per uno.
              </div>
            )}
            {/* UN PRODOTTO SENZA COSTO NON SI STAMPA, e si dice quale:
                su un listino acquisti una riga con un trattino al posto
                del prezzo non è un prodotto da ordinare, è un buco. */}
            {daRileggere.length > 0 && (
              <div data-da-rileggere={daRileggere.length} style={{ color: "#8A6D1D", marginTop: 4 }}>
                <b>{daRileggere.length}</b> {daRileggere.length === 1 ? "nome è stato tradotto" : "nomi sono stati tradotti"} in automatico e non {daRileggere.length === 1 ? "l’ha" : "li ha"} ancora riletti nessuno.
                Correggili qui sotto: basta scriverci sopra, e quella riga esce da questo conto.
              </div>
            )}
            {senzaFoto.length > 0 && (
              <div data-senza-foto={senzaFoto.length} style={{ color: "#8A6D1D", marginTop: 4 }}>
                {senzaFoto.length === 1 ? "Un prodotto non ha" : `${senzaFoto.length} prodotti non hanno`} una foto in anagrafica: sul foglio {senzaFoto.length === 1 ? "la sua riga esce" : "le loro righe escono"} senza immagine.{" "}
                {senzaFoto.slice(0, 5).map((r) => r.nome).join(" · ")}
                {senzaFoto.length > 5 ? ` e altri ${senzaFoto.length - 5}` : ""}.
              </div>
            )}

            {senzaCosto.length > 0 && (
              <div data-senza-costo={senzaCosto.length} style={{ color: ROSSO, marginTop: 4 }}>
                {senzaCosto.length === 1 ? "Un prodotto non ha" : `${senzaCosto.length} prodotti non hanno`} il costo d’acquisto in anagrafica, quindi {senzaCosto.length === 1 ? "resta" : "restano"} fuori:{" "}
                {senzaCosto.slice(0, 5).map((r) => r.nome).join(" · ")}
                {senzaCosto.length > 5 ? ` e altri ${senzaCosto.length - 5}` : ""}.
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
            <Button onClick={generaPdf} disabled={generando || nelPdf.length === 0}>
              {generando ? "Preparo il PDF…" : "Genera il PDF"}
            </Button>
            {nelPdf.length === 0 && !generando && (
              <span style={{ ...fontBody, fontSize: 12, color: ROSSO }}>Non resta nessun prodotto: togli qualche esclusione.</span>
            )}
            {avanzamento && (
              <span data-avanzamento style={{ ...fontBody, fontSize: 12, color: MUTED }}>
                Foto {avanzamento.fatte} di {avanzamento.tutte}…
              </span>
            )}
            {esito && <span data-esito style={{ ...fontBody, fontSize: 12.5, fontWeight: 700, color: "#2E7D32" }}>{esito}</span>}
          </div>
        </div>

        {/* LE TRE MONETE E IL CINESE, le due cose che un listino
            trilingue non puo' indovinare da solo. */}
        <div style={{ background: "#fff", border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, padding: "14px 16px", marginBottom: 18 }}>
          <div style={{ ...fontBody, fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 8 }}>
            Le tre monete e le tre lingue
          </div>
          {/* IL CAMBIO NON SI INVENTA. Un cambio scritto da me sarebbe un
              prezzo falso su un foglio che va a un fornitore, e nessuno
              lo metterebbe in dubbio perche' l'ha scritto l'app. Finche'
              non c'e', il listino esce in euro e lo dice. */}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div style={{ flex: "1 1 150px" }}>
              <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginBottom: 3 }}>1 euro quanti dollari (USD)</div>
              <input data-cambio-usd style={inputStyle} inputMode="decimal"
                value={bozzaCambi ? bozzaCambi.usd : (cambi.usd ? scriviCambio(cambi.usd) : "")}
                onChange={(e) => setBozzaCambi({ usd: e.target.value, cny: bozzaCambi ? bozzaCambi.cny : (cambi.cny ? scriviCambio(cambi.cny) : "") })}
                placeholder="es. 1,08" />
            </div>
            <div style={{ flex: "1 1 150px" }}>
              <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginBottom: 3 }}>1 euro quanti yuan (CNY)</div>
              <input data-cambio-cny style={inputStyle} inputMode="decimal"
                value={bozzaCambi ? bozzaCambi.cny : (cambi.cny ? scriviCambio(cambi.cny) : "")}
                onChange={(e) => setBozzaCambi({ cny: e.target.value, usd: bozzaCambi ? bozzaCambi.usd : (cambi.usd ? scriviCambio(cambi.usd) : "") })}
                placeholder="es. 7,85" />
            </div>
            <Button variant="ghost" disabled={!bozzaCambi}
              onClick={() => salvaCambi(bozzaCambi.usd, bozzaCambi.cny)}>Usa questi cambi</Button>
            <Button variant="ghost" disabled={cambiInCorso}
              onClick={() => aggiornaCambi(cambi, { forzando: true })}>
              {cambiInCorso ? "Leggo…" : "Aggiorna dalla BCE"}
            </Button>
            <div data-stato-cambi style={{ flex: "1 1 240px", ...fontBody, fontSize: 11.5, color: monete.length > 1 ? MUTED : ROSSO, lineHeight: 1.5 }}>
              {monete.length > 1
                ? <>
                    Il foglio esce in {monete.map((m) => m.codice).join(", ")} · <b>{frasesuiCambi(cambi)}</b>, e la data finisce sul PDF.
                    {cambi.fonte === FONTE_MANO && (
                      <div style={{ color: "#8A6D1D", marginTop: 2 }}>
                        Stai usando un cambio tuo: l’aggiornamento automatico non te lo tocca. Premi «Aggiorna dalla BCE» per tornare a quello di mercato.
                      </div>
                    )}
                    {cambiNonLetti && (
                      <div data-cambi-non-letti style={{ color: ROSSO, marginTop: 2 }}>
                        Oggi non sono riuscito a leggere i cambi: valgono questi, e la loro data è scritta sul PDF.
                      </div>
                    )}
                  </>
                : <>Il foglio esce <b>solo in euro</b>: i cambi si leggono da soli dalla BCE a ogni apertura, e adesso non ci sono {cambiInCorso ? "ancora" : "arrivati"}. Puoi anche scriverli qui.</>}
            </div>
          </div>

          {/* IL FONT CINESE. Le Helvetica di pdf-lib sono WinAnsi: senza
              un font vero il cinese nel PDF non esce, e un foglio che
              promette tre lingue e ne stampa due e' peggio di un foglio
              in due lingue. Si dice PRIMA di generare. */}
          <div data-font-cinese={fontCinese ? "si" : "no"}
            style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${CREAM_BORDER}`,
              display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            {fontCinese ? (
              <>
                {/* UN FONT CARICATO NON VUOL DIRE UN FOGLIO TRILINGUE.
                    02/12/2026: caricato un Noto Sans TC (tradizionale) al
                    posto di un SC (semplificato), `embedFont` riusciva e
                    qui si leggeva «esce anche in cinese» mentre nel PDF
                    settanta caratteri su trecentoventicinque uscivano
                    come buchi dentro le parole. */}
                <span data-copertura={copertura ? (copertura.linguaSbagliata ? "lingua-sbagliata" : (copertura.mancanti.length ? "parziale" : "piena")) : "ancora"}
                  style={{ flex: "1 1 320px", ...fontBody, fontSize: 12.5, lineHeight: 1.5,
                    color: !copertura || !copertura.mancanti.length ? "#2E7D32" : (copertura.linguaSbagliata ? "#B3261E" : "#8A6D1D"),
                    fontWeight: 700 }}>
                  {!copertura ? (fontDa === "app" ? "Font cinese: è dentro l’app." : "Font cinese caricato.") : copertura.linguaSbagliata ? (
                    <>
                      <b>Questo font è della lingua sbagliata.</b> Non sa disegnare {copertura.mancanti.length} caratteri
                      che su questo foglio ci sono per forza — {copertura.mancanti.slice(0, 10).join(" ")} — e sono nelle
                      intestazioni, nei nomi dei reparti e nel piede. Succede caricando un <b>Noto Sans TC</b> (cinese
                      <b> tradizionale</b>) al posto di un <b>SC</b> (<b>semplificato</b>), che è quello dei fornitori
                      della Cina continentale. Il PDF quindi esce <b>in italiano e inglese</b>: meglio di un foglio con i
                      buchi dentro le parole. Sostituisci il font qui accanto.
                    </>
                  ) : copertura.mancanti.length ? (
                    <>
                      Font cinese caricato, ma non sa disegnare {copertura.mancanti.length} caratteri
                      ({copertura.mancanti.slice(0, 10).join(" ")}) che stanno in {copertura.quantiNomi} nomi
                      di prodotto: lì il cinese esce con un buco. La cornice del foglio è a posto.
                    </>
                  ) : fontDa === "app" ? (
                    <>Il cinese esce: il font (<b>Noto Sans SC</b>) è dentro l’app e copre tutti i caratteri di questo foglio. Non c’è niente da caricare.</>
                  ) : (
                    <>Font cinese caricato: il PDF esce in italiano, inglese e cinese.</>
                  )}
                </span>
                {/* SI PUO' SOSTITUIRE, e prima no: il tasto compariva solo
                    quando il font mancava, quindi con un font sbagliato
                    caricato non c'era modo di cambiarlo da qui.
                    MA NON QUANDO IL FONT E' QUELLO DELL'APP: il
                    caricamento scrive nel secchio, che il file dell'app
                    copre perche' viene letto per primo — quindi sarebbe
                    un tasto che non puo' riuscire, cioe' peggio di un
                    tasto che manca (la regola del 25/11/2026). */}
                {fontDa !== "app" && <label style={{ display: "inline-block", background: copertura?.linguaSbagliata ? "#B3261E" : "#fff",
                  color: copertura?.linguaSbagliata ? "#fff" : NAVY, border: `1px solid ${copertura?.linguaSbagliata ? "#B3261E" : NAVY}`,
                  borderRadius: 10, padding: "8px 13px", cursor: caricandoFont ? "default" : "pointer",
                  ...fontBody, fontWeight: 700, fontSize: 12.5, opacity: caricandoFont ? 0.6 : 1 }}>
                  {caricandoFont ? "Carico…" : "Sostituisci il font"}
                  <input type="file" accept=".ttf,.otf,font/ttf,font/otf" data-sostituisci-font disabled={caricandoFont}
                    style={{ display: "none" }}
                    onChange={(e) => { caricaIlFont(e.target.files?.[0]); e.target.value = ""; }} />
                </label>}
              </>
            ) : (
              <>
                <span style={{ flex: "1 1 320px", ...fontBody, fontSize: 12, color: "#8A6D1D", lineHeight: 1.5 }}>
                  <b>Il cinese nel PDF ha bisogno di un font.</b> I caratteri di serie di pdf-lib sono solo latini:
                  finché il font non c’è, il PDF esce in italiano e inglese (in pagina il cinese si vede lo stesso).
                  Serve un <b>.ttf</b> o <b>.otf</b> — va bene <b>Noto Sans SC</b> di Google, libero: si carica una volta sola.
                </span>
                <label style={{ display: "inline-block", background: NAVY, color: "#fff", borderRadius: 10, padding: "9px 14px",
                  cursor: caricandoFont ? "default" : "pointer", ...fontBody, fontWeight: 700, fontSize: 13, opacity: caricandoFont ? 0.6 : 1 }}>
                  {caricandoFont ? "Carico…" : "Carica il font cinese"}
                  <input type="file" accept=".ttf,.otf,font/ttf,font/otf" data-carica-font disabled={caricandoFont}
                    style={{ display: "none" }}
                    onChange={(e) => { caricaIlFont(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </>
            )}
          </div>

          {/* LA COLONNA «STIMA CONSUMO PERSONALE», che si spegne.
              03/12/2026: «una colonna disattivabile», e «si voglio
              dargli l'informazione» — quindi quando è accesa la colonna
              va anche nel PDF, cioè nel foglio che legge il fornitore.
              Se i dati per calcolarla non ci sono, l'interruttore non
              compare: accendere una colonna di trattini è peggio. */}
          {sipuoStimare && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${CREAM_BORDER}` }}>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                <input type="checkbox" data-con-stima checked={conStima}
                  onChange={(e) => cambiaStima(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 2, accentColor: NAVY, flex: "0 0 auto" }} />
                <span style={{ ...fontBody, fontSize: 12.5, color: NAVY, lineHeight: 1.5 }}>
                  <b>Stima consumo personale</b> — quanti pezzi di ogni prodotto consumiamo in un anno, e quanto costano ai prezzi di questo foglio.
                  {" "}
                  <span style={{ color: MUTED }}>
                    Il conto è quello di «Calcolo consumi»: corsi a calendario più il ritmo dell’ultimo anno, più le vendite.
                    Accesa, <b>la colonna va anche nel PDF</b> — quindi la legge il fornitore, e il foglio scrive che sono i nostri consumi e non una previsione di vendita.
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* LA PERCENTUALE DELLA SPEDIZIONE, che e' quella che la
              spunta su ogni riga toglie dal prezzo. Sta qui e non
              scritta nel codice: una soglia battuta in un file non si
              puo' cambiare senza pubblicare. */}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${CREAM_BORDER}`, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "0 0 150px" }}>
              <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, marginBottom: 3 }}>Spedizione (%)</div>
              <input data-spedizione-pct style={inputStyle} inputMode="decimal"
                defaultValue={String(spedizionePct).replace(".", ",")}
                onBlur={(e) => salvaPercentuale(e.target.value)} />
            </div>
            <div style={{ flex: "1 1 300px", ...fontBody, fontSize: 11.5, color: MUTED, lineHeight: 1.5 }}>
              La spunta <b>«senza spedizione»</b> accanto a un prodotto gli toglie questa percentuale dal prezzo di acquisto.
              {senzaSpedizione.length > 0 && (
                <> Adesso vale su <b data-senza-spedizione={senzaSpedizione.length}>{senzaSpedizione.length}</b> {senzaSpedizione.length === 1 ? "prodotto" : "prodotti"}.</>
              )}
            </div>
          </div>
        </div>

        <input
          data-cerca style={{ ...inputStyle, marginBottom: 14 }} value={cerca}
          onChange={(e) => setCerca(e.target.value)}
          placeholder="Cerca un prodotto: la ricerca filtra quello che si vede, non quello che entra nel PDF"
        />

        {righe === null && <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>Leggo il listino…</div>}

        {reparti.map((rep) => {
          const esclusoReparto = fuoriReparto.has(rep.nome);
          const mostrate = filtro ? rep.righe.filter((r) => String(r.nome).toLowerCase().includes(filtro)) : rep.righe;
          if (filtro && mostrate.length === 0) return null;
          return (
            <div key={rep.nome} data-reparto={rep.nome} style={{ marginBottom: 16, border: `1px solid ${CREAM_BORDER}`, borderRadius: 14, overflow: "hidden" }}>
              {/* LA SPUNTA DEL REPARTO STA SULLA SUA BANDA, dove la si
                  guarda — la stessa forma del listino rivenditori del
                  18/11. Spunta messa = il reparto entra nel foglio. */}
              <label data-banda={rep.nome}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", cursor: "pointer",
                  background: esclusoReparto ? "#EFEEEC" : NAVY, color: esclusoReparto ? MUTED : "#fff" }}
                title={esclusoReparto
                  ? `«${rep.nome}» non entra nel PDF: i suoi prodotti restano qui.`
                  : `«${rep.nome}» entra nel PDF. Togli la spunta per lasciarlo fuori.`}>
                <input type="checkbox" data-reparto-spunta={rep.nome} checked={!esclusoReparto}
                  onChange={(e) => cambiaReparti(e.target.checked
                    ? repartiEsclusi.filter((n) => n !== rep.nome)
                    : [...repartiEsclusi, rep.nome])} />
                <b style={{ ...fontBody, fontSize: 13, letterSpacing: 0.3, textTransform: "uppercase" }}>{rep.nome}</b>
                {/* le altre due lingue sulla stessa banda: il foglio lo
                    legge il fornitore e lo legge chi sta di qua */}
                <span data-reparto-tradotto={rep.nome} style={{ ...fontBody, fontSize: 11.5, opacity: 0.85 }}>
                  {repartoTradotto(rep.nome).en} · {repartoTradotto(rep.nome).zh}
                </span>
                <span style={{ ...fontBody, fontSize: 11.5, opacity: 0.85 }}>
                  {rep.conCosto} nel listino{rep.conCosto !== rep.righe.length ? ` · ${rep.righe.length - rep.conCosto} senza costo` : ""}
                </span>
                <div style={{ flex: 1 }} />
                {esclusoReparto && (
                  <span data-fuori={rep.nome} style={{ ...fontBody, fontSize: 11, fontWeight: 700, color: ROSSO, background: "#FDECEC", borderRadius: 9, padding: "2px 8px", whiteSpace: "nowrap" }}>
                    fuori dal listino
                  </span>
                )}
              </label>

              {mostrate.map((r) => {
                const esclusoProdotto = fuoriProdotto.has(r.id);
                const fuori = esclusoReparto || esclusoProdotto || !haCosto(r);
                return (
                  <div key={r.id} data-riga={r.nome}
                    style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px",
                      borderTop: `1px solid ${CREAM_BORDER}`, opacity: fuori ? 0.5 : 1 }}>
                    {/* la spunta del singolo prodotto: non si tocca se
                        tutto il reparto è già fuori, o si vedrebbero due
                        spunte che dicono cose diverse sulla stessa riga */}
                    <input type="checkbox" data-prodotto-spunta={r.nome}
                      checked={!esclusoProdotto} disabled={esclusoReparto || !haCosto(r)}
                      title={!haCosto(r) ? "Senza costo d'acquisto non entra nel listino" : undefined}
                      onChange={(e) => cambiaProdotti(e.target.checked
                        ? prodottiEsclusi.filter((id) => id !== r.id)
                        : [...prodottiEsclusi, r.id])}
                      style={{ flexShrink: 0 }} />
                    <div style={{
                      width: LATO_FOTO, height: LATO_FOTO, flexShrink: 0, borderRadius: 10,
                      border: `1px solid ${CREAM_BORDER}`, background: "#fff",
                      display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                    }}>
                      {r.foto_url
                        ? <img src={r.foto_url} alt="" data-foto={r.nome} width={LATO_FOTO} height={LATO_FOTO} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                        : <span style={{ ...fontBody, fontSize: 9, color: MUTED }}>senza foto</span>}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ ...fontBody, fontSize: 14, color: NAVY, fontWeight: 600, overflowWrap: "anywhere" }}>{r.nome}</div>
                      {/* LE DUE TRADUZIONI, DOVE SI LEGGONO. Si correggono
                          scrivendoci sopra: una casella che si salva
                          uscendo, come il nome di un pacchetto — non c’è
                          niente da confermare, ed è una parola. */}
                      <input data-nome-en={r.nome} defaultValue={r.nome_en || ""} key={`en-${r.id}-${r.nome_en || ""}`}
                        onBlur={(e) => correggiNome(r, "nome_en", e.target.value)}
                        placeholder="nome in inglese"
                        style={{ ...fontBody, fontSize: 11.5, color: MUTED, border: "none", borderBottom: `1px dashed ${CREAM_BORDER}`,
                          background: "transparent", padding: "1px 0", width: "100%", outline: "none" }} />
                      <input data-nome-zh={r.nome} defaultValue={r.nome_zh || ""} key={`zh-${r.id}-${r.nome_zh || ""}`}
                        onBlur={(e) => correggiNome(r, "nome_zh", e.target.value)}
                        placeholder="nome in cinese"
                        style={{ ...fontBody, fontSize: 12, color: MUTED, border: "none", borderBottom: `1px dashed ${CREAM_BORDER}`,
                          background: "transparent", padding: "1px 0", width: "100%", outline: "none" }} />
                      {r.nome_tradotto_il && (
                        <div data-tradotto-auto={r.nome} style={{ ...fontBody, fontSize: 10, color: "#8A6D1D" }}>
                          tradotto in automatico · da rileggere
                        </div>
                      )}
                      {r.tipo === "bundle" && (
                        <div style={{ ...fontBody, fontSize: 11, color: MUTED }}>kit · costo dalla distinta</div>
                      )}
                      {/* SI COMPRA E NON SI VENDE: è il motivo per cui
                          questo prodotto sta qui e non nel listino
                          rivenditori, e senza quella riga sembra una
                          dimenticanza di quell'altro. */}
                      {r.in_vendita === false && (
                        <div data-non-in-vendita={r.nome} style={{ ...fontBody, fontSize: 10.5, color: MUTED }}>
                          si compra, non si vende
                        </div>
                      )}
                      {!haCosto(r) && (
                        <div style={{ ...fontBody, fontSize: 11, fontWeight: 700, color: ROSSO }}>senza costo d’acquisto: fuori dal listino</div>
                      )}
                    </div>
                    {/* LA SECONDA SPUNTA: «decurta dal prezzo di
                        acquisto il 30% che è il prezzo della
                        spedizione». Sta accanto al prezzo, dove si vede
                        l'effetto, e non accanto alla prima: due spunte
                        vicine che fanno cose opposte — una toglie il
                        prodotto, l'altra gli cambia il prezzo — si
                        premono per sbaglio una per l'altra. */}
                    <label data-spedizione-riga={r.nome}
                      style={{ display: "flex", alignItems: "center", gap: 5, cursor: haCosto(r) ? "pointer" : "default",
                        ...fontBody, fontSize: 10.5, color: fuoriSpedizione.has(r.id) ? ROSSO : MUTED,
                        fontWeight: fuoriSpedizione.has(r.id) ? 700 : 400, whiteSpace: "nowrap", flexShrink: 0 }}
                      title={`Toglie il ${String(spedizionePct).replace(".", ",")}% dal prezzo di acquisto: è la spedizione`}>
                      <input type="checkbox" data-spedizione-spunta={r.nome}
                        checked={fuoriSpedizione.has(r.id)} disabled={!haCosto(r)}
                        onChange={(e) => cambiaSpedizione(e.target.checked
                          ? [...senzaSpedizione, r.id]
                          : senzaSpedizione.filter((id) => id !== r.id))} />
                      senza sped.
                    </label>
                    <div data-costo={r.nome} style={{ textAlign: "right", whiteSpace: "nowrap", flexShrink: 0 }}>
                      {haCosto(r) ? (
                        <>
                          <div style={{ ...fontBody, fontSize: 15, fontWeight: 700, color: NAVY }}>
                            € {euroIt(prezzoDaStampare(r, opzioniPrezzo))}
                            {fuoriSpedizione.has(r.id) && (
                              <span style={{ ...fontBody, fontSize: 11, fontWeight: 400, color: MUTED, marginLeft: 6, textDecoration: "line-through" }}>
                                € {euroIt(r.costo_acquisto)}
                              </span>
                            )}
                          </div>
                          {/* le altre due monete sotto, piccole: la
                              cifra che si confronta è l'euro, le altre
                              servono a chi legge dall'altra parte */}
                          {monete.length > 1 && (
                            <div data-altre-monete={r.nome} style={{ ...fontBody, fontSize: 11, color: MUTED }}>
                              {monete.filter((m) => m.codice !== "EUR")
                                .map((m) => conSimbolo(importo(prezzoDaStampare(r, opzioniPrezzo), m), m))
                                .join("  ·  ")}
                            </div>
                          )}
                          {/* LA STIMA DEL CONSUMO PERSONALE. Un trattino
                              e mai uno zero dove non c'è da cosa
                              stimare: zero su un listino acquisti si
                              legge come «non lo compriamo», e invece è
                              lì proprio perché lo compriamo. */}
                          {stima && (
                            <div data-stima={r.nome} style={{ ...fontBody, fontSize: 11, color: stima.stime.get(r.id) ? NAVY : MUTED, marginTop: 3 }}>
                              {stima.stime.get(r.id)
                                ? `${stima.stime.get(r.id).pezzi} pz · € ${euroIt(euroAnnui(stima.stime.get(r.id).pezzi, prezzoDaStampare(r, opzioniPrezzo)) || 0)}`
                                : "—"}
                            </div>
                          )}
                        </>
                      ) : <span style={{ ...fontBody, fontSize: 15, fontWeight: 700, color: NAVY }}>—</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}

        {righe !== null && reparti.length === 0 && (
          <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>Nessun prodotto in listino.</div>
        )}
      </div>
    </div>
  );
}

export { repartoDi };
