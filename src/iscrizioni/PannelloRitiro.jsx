// «L'ALLIEVA NON VERRA' O VA SPOSTATA»: il tasto nella scheda
// dell'iscrizione (21/12/2026, chiesto dal titolare: «un tasto nella
// scheda dell'iscrizione, in cui entri in una parte secondaria e spieghi
// che cos'e' successo»).
//
// Prima c'erano solo due gesti, e nessuno dei due era giusto: "Sposta"
// cambiava classe senza poter dire che una parte dell'acconto restava al
// corso di prima, e il cestino CANCELLAVA la scheda con dentro un acconto
// gia' incassato.
//
// Le regole stanno in ritiro.js. Qui si scrive, e si scrive una volta
// sola: ogni scrittura conta le righe cambiate, perche' un update senza
// select dice «va bene» anche quando non ha toccato niente — e qui
// vorrebbe dire un kit che continua a partire per chi non c'e'.
import React, { useState } from "react";
import { supabase } from "../supabase.js";
import { Button, Field } from "../ui/base.jsx";
import { NAVY, MUTED, CREAM_BORDER, BG_CHIARO, fontBody, inputStyle } from "../ui/stile.js";
import { CAUSE_RITIRO, ESITI_ACCONTO, esitoAccontoPer, eRitirata, fraseRitiro, paccoGiaPartito } from "./ritiro.js";

const ROSSO = "#B3261E";
const euro = (n) => `€ ${Number(n || 0).toFixed(2).replace(".", ",")}`;
const dataLunga = (iso) => (iso ? new Date(iso).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long", year: "numeric" }) : "");

const SPOSTATA = "spostata";

export default function PannelloRitiro({
  iscritto, corsoData, statoLogistica = null, sedeCentrale = false, chiOpera = "",
  // il selettore delle date vive in App.jsx: si passa come funzione
  renderSelettore, etichettaClasse = (cd) => cd?.data_inizio || "",
  onFatto,
}) {
  const [aperto, setAperto] = useState(false);
  const [causa, setCausa] = useState("");
  const [esito, setEsito] = useState("");
  const [nota, setNota] = useState("");
  const [destinazione, setDestinazione] = useState(null);
  const [parteResta, setParteResta] = useState(false);
  const [trattenuto, setTrattenuto] = useState("");
  const [lavoro, setLavoro] = useState(false);
  const [errore, setErrore] = useState("");
  if (!iscritto?.id) return null;

  const acconto = Number(iscritto.acconto_totale) || 0;
  const accontoPagato = !!iscritto.acconto_pagato;
  const partito = paccoGiaPartito(statoLogistica, sedeCentrale);
  const nome = `${iscritto.nome || ""} ${iscritto.cognome || ""}`.trim().toUpperCase();

  function chiudi() {
    setAperto(false); setCausa(""); setEsito(""); setNota(""); setDestinazione(null);
    setParteResta(false); setTrattenuto(""); setErrore("");
  }

  // GIA' RITIRATA: si legge cosa e' successo, e si puo' tornare indietro
  if (eRitirata(iscritto)) {
    async function segnaRimborsato() {
      setLavoro(true);
      const oggi = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase.from("iscritti").update({ acconto_rimborsato_il: oggi }).eq("id", iscritto.id).select("id");
      setLavoro(false);
      if (error || !data?.length) { setErrore(error ? error.message : "Il database non ha cambiato nessuna riga: ricarica la pagina e riprova."); return; }
      onFatto?.();
    }
    async function annulla() {
      if (!window.confirm(`Annullare il ritiro di ${nome}?\n\nL'allieva torna fra chi frequenta questo corso, con il suo kit e il saldo da pagare in aula.`)) return;
      setLavoro(true);
      const { data, error } = await supabase.from("iscritti").update({
        stato: iscritto.stato_prima_ritiro || "confermato",
        stato_prima_ritiro: null, ritirata_il: null, ritirata_da: null, ritiro_causa: null,
        ritiro_motivo: null, ritiro_acconto: null, ritiro_kit_spedito: false, acconto_rimborsato_il: null,
      }).eq("id", iscritto.id).select("id");
      setLavoro(false);
      if (error || !data?.length) { setErrore(error ? error.message : "Il database non ha cambiato nessuna riga: ricarica la pagina e riprova."); return; }
      onFatto?.();
    }
    return (
      <div data-ritiro-fatto style={{ border: `1px solid ${ROSSO}55`, background: "#FBE9E7", borderRadius: 14, padding: "12px 14px", marginBottom: 14, ...fontBody, color: NAVY }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: ROSSO }}>{fraseRitiro(iscritto)}</div>
        <div style={{ fontSize: 12.5, color: MUTED, marginTop: 4 }}>
          Segnato il {dataLunga(iscritto.ritirata_il)}{iscritto.ritirata_da ? ` da ${iscritto.ritirata_da}` : ""}.
          {iscritto.ritiro_kit_spedito ? " Il pacco era già partito: il suo kit deve rientrare intero." : " Il suo kit non parte."}
        </div>
        {iscritto.ritiro_motivo && <div style={{ fontSize: 13, marginTop: 6 }}>{iscritto.ritiro_motivo}</div>}
        {iscritto.ritiro_acconto === "rimborsare" && (
          <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700 }}>
            {iscritto.acconto_rimborsato_il
              ? `Acconto rimborsato il ${dataLunga(iscritto.acconto_rimborsato_il)}.`
              : <>Acconto da rimborsare: {euro(acconto)}. <Button variant="ghost" onClick={segnaRimborsato} disabled={lavoro} style={{ padding: "4px 10px", fontSize: 12, marginLeft: 6 }}>Segna rimborsato oggi</Button></>}
          </div>
        )}
        {iscritto.ritiro_acconto === "tenuto" && (
          <div style={{ marginTop: 8, fontSize: 13 }}>
            L'acconto ({euro(acconto)}) resta suo per un prossimo corso: quando si sa la data, annulla il ritiro e spostala.
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <Button variant="ghost" onClick={annulla} disabled={lavoro} style={{ padding: "5px 12px", fontSize: 12.5 }}>Annulla il ritiro</Button>
        </div>
        {errore && <div style={{ color: ROSSO, fontSize: 12.5, marginTop: 6 }}>{errore}</div>}
      </div>
    );
  }

  if (!aperto) {
    return (
      <button
        type="button"
        data-apri-ritiro
        onClick={() => setAperto(true)}
        style={{
          width: "100%", ...fontBody, fontSize: 13, fontWeight: 700, color: ROSSO, background: "#fff",
          border: `1px solid ${ROSSO}66`, borderRadius: 14, padding: "10px 14px", cursor: "pointer", marginBottom: 14,
        }}
      >
        L'allieva non verrà o va spostata
      </button>
    );
  }

  const esitoFinale = causa === SPOSTATA ? null : esitoAccontoPer(causa, esito);
  const trattNum = Math.round((Number(String(trattenuto).replace(",", ".")) || 0) * 100) / 100;
  const pronto = causa === SPOSTATA
    ? !!destinazione && (!parteResta || (trattNum > 0 && trattNum <= acconto))
    : !!causa && !!esitoFinale;

  async function conferma() {
    setErrore("");
    if (causa === SPOSTATA) {
      const cd = destinazione;
      const frase = parteResta
        ? `Restano a questo corso ${euro(trattNum)} di acconto, il resto passa alla nuova data.`
        : "L'acconto passa tutto alla nuova data.";
      if (!window.confirm(`Spostare ${nome} al corso ${etichettaClasse(cd)}?\n\n${frase}${partito ? "\n\nIl pacco di questo corso è già partito: il suo kit dovrà rientrare." : ""}`)) return;
      setLavoro(true);
      const { data, error } = await supabase.from("iscritti").update({
        corso_data_id: cd.id,
        acconto_trattenuto: parteResta ? trattNum : null,
        acconto_trattenuto_corso_data_id: parteResta ? corsoData.id : null,
      }).eq("id", iscritto.id).select("id");
      if (error || !data?.length) { setLavoro(false); setErrore(error ? error.message : "Il database non ha cambiato nessuna riga: ricarica la pagina e riprova."); return; }
      const { error: e2 } = await supabase.from("iscritti_spostamenti").insert({
        iscritto_id: iscritto.id, da_corso_data_id: corsoData.id, a_corso_data_id: cd.id,
        motivo: nota.trim() || null, acconto_trattenuto: parteResta ? trattNum : null,
        kit_spedito: partito, spostata_da: chiOpera || null,
      });
      setLavoro(false);
      // lo spostamento e' fatto: se lo storico non si scrive lo si dice,
      // perche' la master del corso di prima non lo vedrebbe
      if (e2) { window.alert(`L'allieva è stata spostata, ma non sono riuscito a scriverlo nello storico (${e2.message}): la master del corso di prima non la vedrà come spostata.`); }
      chiudi();
      onFatto?.();
      return;
    }
    const etAcconto = ESITI_ACCONTO[esitoFinale]?.etichetta || "";
    if (!window.confirm(`${nome}: ${CAUSE_RITIRO[causa].etichetta.toLowerCase()}.\n\nAcconto: ${etAcconto.toLowerCase()}.\n${partito ? "Il pacco è già partito: il suo kit deve rientrare intero." : "Il suo kit non verrà preparato."}\n\nConfermi?`)) return;
    setLavoro(true);
    const { data, error } = await supabase.from("iscritti").update({
      stato: "ritirata", stato_prima_ritiro: iscritto.stato || null,
      ritirata_il: new Date().toISOString(), ritirata_da: chiOpera || null,
      ritiro_causa: causa, ritiro_motivo: nota.trim() || null, ritiro_acconto: esitoFinale,
      ritiro_kit_spedito: partito, incassato: false,
    }).eq("id", iscritto.id).select("id");
    setLavoro(false);
    if (error || !data?.length) { setErrore(error ? error.message : "Il database non ha cambiato nessuna riga: ricarica la pagina e riprova."); return; }
    chiudi();
    onFatto?.();
  }

  const voce = (valore, testo, attivo, onClick, extra = {}) => (
    <label key={valore} style={{ display: "flex", alignItems: "flex-start", gap: 8, ...fontBody, fontSize: 13.5, color: NAVY, cursor: "pointer", padding: "5px 0", ...extra }}>
      <input type="radio" checked={attivo} onChange={onClick} style={{ marginTop: 3 }} />
      <span>{testo}</span>
    </label>
  );

  return (
    <div data-pannello-ritiro style={{ border: `1px solid ${ROSSO}55`, background: "#fff", borderRadius: 14, padding: 14, marginBottom: 14 }}>
      <div style={{ ...fontBody, fontSize: 15, fontWeight: 800, color: ROSSO, marginBottom: 10 }}>L'allieva non verrà o va spostata</div>

      <Field label="Cosa è successo?">
        <select data-causa value={causa} onChange={(e) => { setCausa(e.target.value); setEsito(""); setErrore(""); }} style={inputStyle}>
          <option value="">— scegli —</option>
          <option value={SPOSTATA}>È stata spostata a un'altra data</option>
          {Object.values(CAUSE_RITIRO).map((c) => <option key={c.chiave} value={c.chiave}>{c.etichetta}</option>)}
        </select>
      </Field>

      {causa === SPOSTATA && (
        <div style={{ marginTop: 10 }}>
          <div style={{ ...fontBody, fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 6 }}>
            Nuova data: {destinazione ? <span data-destinazione>{etichettaClasse(destinazione)}</span> : <span style={{ color: MUTED, fontWeight: 400 }}>scegline una qui sotto</span>}
          </div>
          {!destinazione && (
            <div style={{ maxHeight: 320, overflowY: "auto", border: `1px solid ${CREAM_BORDER}`, borderRadius: 10, padding: 10, background: BG_CHIARO }}>
              {renderSelettore?.((cd) => setDestinazione(cd))}
            </div>
          )}
          {destinazione && <Button variant="ghost" onClick={() => setDestinazione(null)} style={{ padding: "4px 10px", fontSize: 12 }}>Cambia data</Button>}
          <div style={{ ...fontBody, fontSize: 13, fontWeight: 700, color: NAVY, marginTop: 12 }}>L'acconto{acconto ? ` (${euro(acconto)}${accontoPagato ? "" : ", non ancora pagato"})` : ""}</div>
          {voce("tutto", "Passa tutto alla nuova data", !parteResta, () => setParteResta(false))}
          {voce("parte", "Una parte resta a questo corso, il resto va alla nuova data", parteResta, () => setParteResta(true))}
          {parteResta && (
            <div style={{ paddingLeft: 24, marginTop: 4 }}>
              <Field label="Quanto resta a questo corso (€)">
                <input data-trattenuto inputMode="decimal" value={trattenuto} onChange={(e) => setTrattenuto(e.target.value)} style={{ ...inputStyle, maxWidth: 160 }} />
              </Field>
              {trattNum > acconto && <div style={{ ...fontBody, fontSize: 12, color: ROSSO }}>Non può essere più dell'acconto ({euro(acconto)}).</div>}
            </div>
          )}
        </div>
      )}

      {causa && causa !== SPOSTATA && (
        <div style={{ marginTop: 10 }}>
          <div style={{ ...fontBody, fontSize: 13, fontWeight: 700, color: NAVY }}>L'acconto{acconto ? ` (${euro(acconto)})` : ""}</div>
          {CAUSE_RITIRO[causa]?.acconto ? (
            <div data-acconto-imposto style={{ ...fontBody, fontSize: 13.5, color: NAVY, padding: "5px 0" }}>
              {ESITI_ACCONTO[CAUSE_RITIRO[causa].acconto].etichetta}: chi non si presenta perde l'acconto.
            </div>
          ) : (
            Object.values(ESITI_ACCONTO).map((e) => voce(e.chiave, e.etichetta, esito === e.chiave, () => setEsito(e.chiave)))
          )}
        </div>
      )}

      {causa && (
        <>
          <Field label="Nota (facoltativa)">
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
          </Field>
          <div style={{ ...fontBody, fontSize: 12.5, color: partito ? "#B45309" : MUTED, marginTop: 6, lineHeight: 1.4 }}>
            {partito
              ? "Il pacco di questo corso è già partito: il suo kit verrà segnalato in logistica e alla master come kit da far rientrare intero."
              : "Il suo kit esce dal conto dei pacchi di questo corso, e in logistica si legge che non va preparato."}
          </div>
        </>
      )}

      {errore && <div style={{ ...fontBody, color: ROSSO, fontSize: 12.5, marginTop: 8 }}>{errore}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <Button onClick={conferma} disabled={!pronto || lavoro}>{lavoro ? "Salvo…" : "Conferma"}</Button>
        <Button variant="ghost" onClick={chiudi} disabled={lavoro}>Annulla</Button>
      </div>
    </div>
  );
}
