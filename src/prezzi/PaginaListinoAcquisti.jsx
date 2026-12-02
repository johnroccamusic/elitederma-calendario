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
  leggiListino, leggiEscluseAcquisti, salvaEscluseAcquisti,
} from "./dati.js";
import {
  CHIAVE_REPARTI_ESCLUSI_ACQUISTI, CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI,
  repartiDelListinoAcquisti, righeDelPdfAcquisti, totaleACosto, haCosto, repartoDi,
} from "./listinoAcquisti.js";
import { creaListinoAcquistiPdf } from "./listinoAcquistiPdf.js";
import { scaricaPdf } from "../file/pdf.js";

// LA FOTO È GRANDE IL DOPPIO ANCHE QUI, non solo nel PDF: le altre liste
// di prodotti dell'app la tengono in un quadrato da 34 (kit, logistica,
// raccolta materiale). Questo listino si guarda per riconoscere un
// prodotto, non per leggere una riga.
const LATO_FOTO = 68;
const ROSSO = "#C0392B";
const euroIt = (n) => Number(n || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PaginaListinoAcquisti({ getPdfLib, onBack, titolo = "Listino acquisti" }) {
  const [righe, setRighe] = useState(null);
  const [errore, setErrore] = useState("");
  const [repartiEsclusi, setRepartiEsclusi] = useState([]);
  const [prodottiEsclusi, setProdottiEsclusi] = useState([]);
  const [cerca, setCerca] = useState("");
  const [generando, setGenerando] = useState(false);
  const [avanzamento, setAvanzamento] = useState(null);
  const [esito, setEsito] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await leggiListino();
        if (vivo) setRighe(r || []);
      } catch (e) {
        if (vivo) { setRighe([]); setErrore(`Non sono riuscito a leggere il listino: ${e?.message || e}`); }
      }
    })();
    leggiEscluseAcquisti(CHIAVE_REPARTI_ESCLUSI_ACQUISTI).then((v) => { if (vivo) setRepartiEsclusi(v.map(String)); });
    leggiEscluseAcquisti(CHIAVE_PRODOTTI_ESCLUSI_ACQUISTI).then((v) => { if (vivo) setProdottiEsclusi(v.map(String)); });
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
  const senzaCosto = useMemo(() => tutte.filter((r) => !haCosto(r)), [tutte]);
  const filtro = cerca.trim().toLowerCase();

  async function generaPdf() {
    setGenerando(true); setEsito(""); setErrore(""); setAvanzamento({ fatte: 0, tutte: nelPdf.length });
    try {
      const r = await creaListinoAcquistiPdf(tutte, {
        getPdfLib,
        escluse: { reparti: repartiEsclusi, prodotti: prodottiEsclusi },
        onAvanzamento: (fatte, quante) => setAvanzamento({ fatte, tutte: quante }),
      });
      const oggi = new Date().toISOString().slice(0, 10);
      scaricaPdf(r.bytes, `listino-acquisti-${oggi}.pdf`);
      setEsito(`Fatto: ${r.prodotti} prodotti su ${r.pagine} pagine, ${r.reparti} reparti. Valore a costo € ${euroIt(r.totale)}.`);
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
            Il PDF conterrà <b>{nelPdf.length}</b> prodotti su {tutte.length}, per un valore a costo di <b>€ {euroIt(totaleACosto(nelPdf))}</b>.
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
                      {r.tipo === "bundle" && (
                        <div style={{ ...fontBody, fontSize: 11, color: MUTED }}>kit · costo dalla distinta</div>
                      )}
                      {!haCosto(r) && (
                        <div style={{ ...fontBody, fontSize: 11, fontWeight: 700, color: ROSSO }}>senza costo d’acquisto: fuori dal listino</div>
                      )}
                    </div>
                    <div data-costo={r.nome} style={{ ...fontBody, fontSize: 15, fontWeight: 700, color: NAVY, whiteSpace: "nowrap" }}>
                      {haCosto(r) ? `€ ${euroIt(r.costo_acquisto)}` : "—"}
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
