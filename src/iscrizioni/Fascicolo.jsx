// IL FASCICOLO DI UN'ISCRIZIONE: cosa ha firmato, e cosa le e' arrivato.
//
// Si apre dalla tessera "Modulo ricevuto" della fascia di stato. Finche'
// non c'era, di un modulo arrivato si vedeva solo che era arrivato: il
// documento che l'allieva aveva sottoscritto stava sparso fra tre file
// in un secchio privato, e della mail di conferma non restava niente
// sotto gli occhi di nessuno.
//
// Qui dentro:
//
//   LA COPIA FIRMATA   il PDF con dati, regolamento di quel giorno,
//                      dichiarazioni con la loro ora, firma e documento
//   L'INVIO            che la mail e' partita, a chi, quando, e se il
//                      server di posta di lei l'ha accettata
//
// "Consegnata" e "letta" non sono la stessa cosa, e dal 19/10/2026 la
// seconda non passa piu' di qui: c'era un tasto dentro la mail che
// l'allieva premeva, ed e' stato tolto su richiesta in favore della
// conferma di lettura chiesta al programma di posta. Quella torna come
// una mail a notifiche@elitederma.it, non nel registro — e Mail di
// iPhone non la chiede affatto. Il riquadro lo dice, invece di restare
// in attesa di qualcosa che non arrivera'.
import React, { useEffect, useState } from "react";
import { supabase } from "../supabase.js";
import { copiaInAttesa } from "./stato.js";
import { statoAbilitazioni, FRASE_NON_PRESENTE } from "../iscrizione/clausola-abilitazioni.js";
import { testoErroreFunzione } from "../errore-funzione.js";
import { Button } from "../ui/base.jsx";
import { NAVY, MUTED, CREAM_BORDER, GRAFITE, fontBody } from "../ui/stile.js";

const VERDE = "#2E7D32";
const ROSSO = "#B3261E";
const AMBRA = "#8A6A1B";

const quando = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium", timeStyle: "short" });
};

function Riquadro({ titolo, children, nota = null }) {
  return (
    <div style={{ border: `1px solid ${CREAM_BORDER}`, borderRadius: 12, padding: 16, marginBottom: 14, background: "#fff" }}>
      <div style={{ ...fontBody, fontSize: 11.5, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 10 }}>
        {titolo}
      </div>
      {children}
      {nota && <div style={{ ...fontBody, fontSize: 11.5, color: MUTED, lineHeight: 1.5, marginTop: 10 }}>{nota}</div>}
    </div>
  );
}

function Riga({ etichetta, children, colore = NAVY }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "baseline", marginBottom: 6, flexWrap: "wrap" }}>
      <div style={{ ...fontBody, fontSize: 12, color: MUTED, flex: "0 0 120px" }}>{etichetta}</div>
      <div style={{ ...fontBody, fontSize: 13, color: colore, fontWeight: 600, flex: "1 1 160px", minWidth: 0, wordBreak: "break-word" }}>
        {children}
      </div>
    </div>
  );
}

export default function Fascicolo({ iscritto, chi = "", onAggiornato = () => {} }) {
  const [linkPdf, setLinkPdf] = useState("");
  const [invii, setInvii] = useState(null);
  const [riaperture, setRiaperture] = useState(null);
  const [copie, setCopie] = useState(null);
  const [motivoRiapertura, setMotivoRiapertura] = useState("");
  const [riaprendo, setRiaprendo] = useState(false);
  const [esitoRiapertura, setEsitoRiapertura] = useState("");
  const [rigenerando, setRigenerando] = useState(false);
  const [esito, setEsito] = useState("");
  // il percorso del PDF si tiene nello stato: dopo "Rigenera" la riga
  // dell'iscritto in memoria e' ancora quella di prima, e senza questo il
  // pannello continuerebbe a dire che il documento non c'e'
  const [percorso, setPercorso] = useState(iscritto?.modulo_pdf_path || "");
  const [generatoIl, setGeneratoIl] = useState(iscritto?.modulo_pdf_generato_il || "");

  // IL SECCHIO E' PRIVATO, quindi niente `getPublicUrl`: si chiede un
  // link a scadenza, che vale un'ora e solo per chi ha una sessione.
  useEffect(() => {
    let vivo = true;
    if (!percorso) { setLinkPdf(""); return; }
    supabase.storage.from("moduli-iscrizione").createSignedUrl(percorso, 3600)
      .then(({ data }) => { if (vivo) setLinkPdf(data?.signedUrl || ""); });
    return () => { vivo = false; };
  }, [percorso]);

  useEffect(() => {
    let vivo = true;
    if (!iscritto?.id) return;
    supabase.from("email_inviate")
      .select("*").eq("iscritto_id", iscritto.id)
      .order("inviata_il", { ascending: false })
      .then(({ data }) => { if (vivo) setInvii(data || []); });
    return () => { vivo = false; };
  }, [iscritto?.id]);

  useEffect(() => {
    let vivo = true;
    if (!iscritto?.id) return;
    supabase.from("moduli_riaperture")
      .select("*").eq("iscritto_id", iscritto.id)
      .order("riaperto_il", { ascending: false })
      .then(({ data }) => { if (vivo) setRiaperture(data || []); });
    return () => { vivo = false; };
  }, [iscritto?.id]);

  useEffect(() => {
    let vivo = true;
    if (!iscritto?.id) return;
    supabase.from("moduli_link_copiati")
      .select("*").eq("iscritto_id", iscritto.id)
      .order("copiato_il", { ascending: false })
      .then(({ data }) => { if (vivo) setCopie(data || []); });
    return () => { vivo = false; };
  }, [iscritto?.id]);

  // RIAPRIRE IL MODULO.
  //
  // Il link vale una volta sola: appena il modulo torna, non si apre
  // piu'. E' nata per un motivo vero — una seconda spedizione
  // sovrascriveva firma e documenti lasciando il contratto della prima —
  // ma capita che manchi qualcosa e il modulo vada rifatto.
  //
  // Non si "sblocca" e basta: `modulo_riapri` mette prima da parte tutto
  // quello che c'era, e solo dopo toglie la serratura. La prima consegna
  // non si perde, si archivia.
  async function riapri() {
    const nome = [iscritto?.nome, iscritto?.cognome].filter(Boolean).join(" ");
    if (!window.confirm(
      `Riaprire il modulo di ${nome}?\n\n`
      + "Il link che le è già arrivato tornerà a funzionare, e dovrà rifirmare: "
      + "quello che ha mandato la prima volta resta archiviato qui dentro, non si cancella.\n\n"
      + "Avvisala, perché la mail non riparte da sola."
    )) return;
    setRiaprendo(true); setEsitoRiapertura("");
    const { data, error } = await supabase.rpc("modulo_riapri", {
      p_iscritto_id: iscritto.id,
      p_motivo: motivoRiapertura.trim() || null,
      p_chi: chi || null,
    });
    setRiaprendo(false);
    if (error || !data?.ok) {
      setEsitoRiapertura(data?.errore || error?.message || "Non sono riuscito a riaprirlo.");
      return;
    }
    setEsitoRiapertura("Fatto: il link si riapre. Avvisala che deve ricompilarlo e rifirmare.");
    setMotivoRiapertura("");
    onAggiornato();
  }

  // la copia si puo' fare solo di un modulo tornato firmato
  const moduloTornato = !!iscritto?.modulo_ricevuto_il;
  // quale copia si sta aspettando dopo una riapertura: 0 se nessuna
  const attesa = copiaInAttesa(iscritto);

  async function rigenera() {
    setRigenerando(true); setEsito("");
    try {
      const { data, error } = await supabase.functions.invoke("modulo-ricevuto", {
        body: { token: iscritto.token_modulo, soloPdf: true },
      });
      // L'ERRORE DEVE DIRE IL PERCHE' (25/11/2026). Premendo «Genera la
      // copia firmata» su un'iscrizione il cui modulo non e' mai tornato
      // si leggeva «Edge Function returned a non-2xx status code»: la
      // funzione il motivo lo diceva — 409, «Il modulo non risulta
      // ancora ricevuto» — ma `invoke`, davanti a una risposta non-2xx,
      // lascia `data` nullo e appende il corpo a `error.context`, quindi
      // `error.message` e' sempre quella frase inutile. E' la lezione
      // dell'8/11/2026, e `testoErroreFunzione` esiste apposta.
      if (error) throw new Error(await testoErroreFunzione(error));
      if (!data?.ok) throw new Error(data?.guastoPdf || "Non è stato possibile generare il documento.");
      setPercorso(data.percorso);
      setGeneratoIl(new Date().toISOString());
      setEsito(`Fatto: ${data.pagine} pagine.` + (data.scartate?.length ? ` Non sono entrate: ${data.scartate.join("; ")}` : ""));
      onAggiornato();
    } catch (e) {
      setEsito(e.message || String(e));
    } finally {
      setRigenerando(false);
    }
  }

  // la conferma di ricezione del modulo e' quella che conta: si cerca
  // fra gli invii la riga di quella mail
  const conferma = (invii || []).find((x) => x.chiave_modello === "ricezione_modulo");

  return (
    <div>
      {/* IL TASTO PER COPIARE IL LINK NON STA QUI. 22/10/2026.
          C'e' stato per mezz'ora, e nel posto sbagliato: il fascicolo e'
          due schermate piu' in la' di dove nasce il bisogno. Si cerca il
          link mentre si sta rimandando il modulo, cioe' dentro la
          finestra "Inviare di nuovo il modulo?" — ed e' li' che adesso
          c'e'. Qui resta solo la traccia: chi l'ha preso e quando, che
          e' un fatto da ritrovare, non un gesto da fare. */}
      {(copie || []).length > 0 && (
        <Riquadro
          titolo="Il link passato a mano"
          nota="Copiare il link non segna il modulo come inviato: dice solo che è uscito da qui. Si copia dalla finestra del rinvio."
        >
          {(copie || []).map((c) => (
            <Riga key={c.id} etichetta={quando(c.copiato_il) || "—"}>{c.copiato_da || "— non registrato —"}</Riga>
          ))}
        </Riquadro>
      )}

      <Riquadro
        titolo="La copia firmata"
        nota={!percorso
          ? (moduloTornato
            ? "Le iscrizioni arrivate prima che questa copia esistesse non ce l'hanno: si genera adesso, e non fa ripartire nessuna mail."
            : "La copia è la fotografia di quello che l'allieva ha sottoscritto: finché il modulo non torna firmato non c'è niente da fotografare.")
          : "È il documento allegato alla mail di conferma: dati, regolamento com'era il giorno della firma, dichiarazioni con la loro ora, firma e documento d'identità."}
      >
        {percorso ? (
          <>
            <Riga etichetta="Generata il">{quando(generatoIl) || "—"}</Riga>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
              <Button onClick={() => linkPdf && window.open(linkPdf, "_blank", "noopener")} disabled={!linkPdf}>
                {linkPdf ? "Apri il modulo firmato" : "Preparo il link…"}
              </Button>
              <Button variant="ghost" onClick={rigenera} disabled={rigenerando || !iscritto?.token_modulo}>
                {rigenerando ? "Genero…" : "Rigenera"}
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* IL TASTO SOLO DOVE PUO' RIUSCIRE (25/11/2026). Compariva su
                OGNI scheda da «Modulo inviato» in poi, cioe' anche sulle
                265 iscrizioni su 313 il cui modulo non e' mai tornato —
                254 delle quali confermate lo stesso, perche' iscritte
                prima o su carta. Li' non c'e' nessuna firma da
                fotografare, e premerlo rispondeva sempre 409. Un tasto
                che non puo' riuscire e' peggio di un tasto che manca:
                chi lo preme crede di aver sbagliato lui.
                E dei 48 moduli davvero tornati, OGGI CE L'HANNO TUTTI
                (misurato: zero senza copia), quindi questo ramo e' un
                recupero gia' finito — resta per i moduli che torneranno. */}
            {moduloTornato ? (
              <>
                <div style={{ ...fontBody, fontSize: 13, color: AMBRA, marginBottom: 10 }}>
                  Per questa iscrizione il documento non è ancora stato generato.
                </div>
                <Button onClick={rigenera} disabled={rigenerando || !iscritto?.token_modulo}>
                  {rigenerando ? "Genero…" : "Genera la copia firmata"}
                </Button>
              </>
            ) : (
              <div style={{ ...fontBody, fontSize: 13, color: MUTED, lineHeight: 1.55 }}>
                {/* LA FRASE E' SUA, parola per parola (25/11/2026): «scrivi
                    almeno: modulo non presente, inviato con vecchio
                    sistema». Dice quello che e' successo — 254 iscrizioni
                    su 313 sono confermate senza essere mai passate dal
                    modulo online — invece di lasciare un riquadro che
                    sembra un pezzo mancante. */}
                {/* IL TERZO CASO, e senza di lui questa pagina dice una
                    cosa falsa (01/12/2026): un modulo ARRIVATO e poi
                    RIAPERTO. La copia di allora esiste — sta qui sotto,
                    in «Già riaperto» — e dire «modulo non presente» o
                    «non è ancora tornato» manda a chiamare l'allieva per
                    chiederle una cosa che ha già fatto. */}
                {attesa > 0 ? (
                  <>
                    <b style={{ color: NAVY }}>Il modulo è arrivato{quando(iscritto?.modulo_prima_ricezione_il) ? ` il ${quando(iscritto.modulo_prima_ricezione_il)}` : ""}, poi è stato riaperto.</b>{" "}
                    La copia di quella consegna è qui sotto, in «Già riaperto». Si aspetta
                    la copia n. {attesa}: comparirà qui appena l'allieva rispedisce il modulo.
                  </>
                ) : iscritto?.stato === "confermato" ? (
                  <>
                    <b style={{ color: NAVY }}>Modulo non presente: inviato con il vecchio sistema.</b>{" "}
                    Non c'è una copia firmata da generare.
                  </>
                ) : (
                  <>Il modulo non è ancora tornato firmato, quindi non c'è una copia da generare. Comparirà qui appena lei lo invia.</>
                )}
              </div>
            )}
          </>
        )}
        {esito && (
          <div style={{ ...fontBody, fontSize: 12.5, marginTop: 10, lineHeight: 1.5, color: esito.startsWith("Fatto") ? VERDE : ROSSO }}>
            {esito}
          </div>
        )}
      </Riquadro>

      {/* LA DICHIARAZIONE SULLE ABILITAZIONI (31/12/2026): accettata,
          quando e quale versione. Un'iscrizione arrivata prima non l'ha
          mai vista, e si dice cosi' — mai «accettata». */}
      {(() => {
        const ab = statoAbilitazioni(iscritto);
        return (
          <Riquadro titolo="Dichiarazione sulle abilitazioni professionali"
            nota={ab.stato === "accettata" ? "Il testo qui sotto è quello che l'allieva aveva davanti quando ha firmato." : null}>
            <div data-abilitazioni={ab.stato}>
              {ab.stato === "accettata" ? (
                <>
                  <Riga etichetta="Accettata" colore={VERDE}>Sì, il {quando(ab.il)}</Riga>
                  <Riga etichetta="Versione">{ab.versione || "—"}</Riga>
                  {ab.testo && (
                    <div style={{ ...fontBody, fontSize: 12.5, color: GRAFITE, lineHeight: 1.6, whiteSpace: "pre-line", marginTop: 6 }}>
                      {ab.testo}
                    </div>
                  )}
                </>
              ) : ab.stato === "non_presente" ? (
                <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>{FRASE_NON_PRESENTE}.</div>
              ) : (
                <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>Non ancora accettata: l'allieva la trova nel modulo, prima della firma.</div>
              )}
            </div>
          </Riquadro>
        );
      })()}

      <Riquadro
        titolo="Riaprire il modulo"
        nota="Il link che le è arrivato torna a funzionare, e lei deve ricompilarlo e rifirmare. La mail non riparte da sola: avvisala tu. Quello che ha mandato la prima volta non si cancella — resta qui sotto, con la sua data."
      >
        <div style={{ ...fontBody, fontSize: 13, color: GRAFITE, lineHeight: 1.55, marginBottom: 10 }}>
          Serve quando manca qualcosa e il modulo va rifatto. Di suo il link vale una volta sola:
          senza questo tasto, chi lo riapre legge «già inviato».
        </div>
        <input
          value={motivoRiapertura}
          onChange={(e) => setMotivoRiapertura(e.target.value)}
          placeholder="Perché lo riapri (resta scritto)"
          style={{
            ...fontBody, fontSize: 13, width: "100%", boxSizing: "border-box", minWidth: 0,
            border: `1px solid ${CREAM_BORDER}`, borderRadius: 10, padding: "9px 11px", marginBottom: 10,
          }}
        />
        <Button variant="ghost" onClick={riapri} disabled={riaprendo || !percorso}>
          {riaprendo ? "Riapro…" : "Riapri il modulo"}
        </Button>
        {!percorso && (
          <div style={{ ...fontBody, fontSize: 12, color: MUTED, marginTop: 8, lineHeight: 1.5 }}>
            Prima genera la copia firmata qui sopra: riaprire senza averla messa al sicuro
            vorrebbe dire restare senza nessuna delle due.
          </div>
        )}
        {esitoRiapertura && (
          <div style={{ ...fontBody, fontSize: 12.5, marginTop: 10, lineHeight: 1.5, color: esitoRiapertura.startsWith("Fatto") ? VERDE : ROSSO }}>
            {esitoRiapertura}
          </div>
        )}
        {(riaperture || []).length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ ...fontBody, fontSize: 11.5, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
              Già riaperto
            </div>
            {attesa > 0 && (
              <div style={{ ...fontBody, fontSize: 12.5, color: AMBRA, fontWeight: 700, marginBottom: 8, lineHeight: 1.45 }}>
                In attesa di ricezione del modulo modificato n. {attesa}. La consegna di prima
                resta qui: non si è persa niente, e l'iscrizione non è tornata indietro.
              </div>
            )}
            {(riaperture || []).map((r) => (
              <div key={r.id} style={{ borderTop: `1px solid ${CREAM_BORDER}`, paddingTop: 8, marginTop: 8 }}>
                <Riga etichetta="Riaperto il">{quando(r.riaperto_il) || "—"}</Riga>
                <Riga etichetta="Da">{r.riaperto_da || "— non registrato —"}</Riga>
                <Riga etichetta="Perché">{r.motivo || "— nessun motivo scritto —"}</Riga>
                <Riga etichetta="Era arrivato il">{quando(r.modulo_ricevuto_il) || "—"}</Riga>
              </div>
            ))}
          </div>
        )}
      </Riquadro>

      <Riquadro
        titolo="La conferma di lettura"
        nota={"Dal 19/10/2026 la conferma si chiede al programma di posta dell'allieva. Se il suo la manda, arriva come email a notifiche@elitederma.it: non passa da qui e non compare in questa pagina. Mail di iPhone non la chiede mai, Gmail la ignora sugli account normali, e dove compare si può rifiutare."}
      >
        {/* QUESTO RIQUADRO NON PUO' PIU' DIRE DI SI'.
            Finche' c'era il tasto nella mail, la presa visione finiva
            scritta qui ed era la cosa che reggeva in una discussione. Il
            tasto e' stato tolto su richiesta, e le intestazioni standard
            non tornano nel registro: lo dice, invece di lasciare un
            "non ancora confermata" che aspetterebbe per sempre. */}
        {conferma?.confermata_il ? (
          <div style={{ ...fontBody, fontSize: 15, fontWeight: 700, color: VERDE, lineHeight: 1.45 }}>
            Confermata dall&apos;allieva il {quando(conferma.confermata_il)}
          </div>
        ) : conferma ? (
          <div style={{ ...fontBody, fontSize: 13.5, color: GRAFITE, lineHeight: 1.55 }}>
            Chiesta insieme alla mail. Se è arrivata, è in casella a notifiche@elitederma.it.
            <div style={{ color: AMBRA, marginTop: 6 }}>
              Qui resta registrata solo la consegna, che è un&apos;altra cosa: dice che la casella l&apos;ha accettata, non che qualcuno l&apos;abbia letta.
            </div>
          </div>
        ) : (
          <div style={{ ...fontBody, fontSize: 13.5, color: MUTED, lineHeight: 1.5 }}>
            Per questa iscrizione non risulta nessuna mail di conferma.
          </div>
        )}
      </Riquadro>

      <Riquadro
        titolo="Le mail mandate a questa allieva"
        nota={'"Aperta" si misura con un\'immagine invisibile che molti programmi di posta bloccano: se manca non vuol dire che non l\'abbia letta. Un rimbalzo invece è un guasto vero — vuol dire indirizzo sbagliato, e nessuna copia arrivata.'}
      >
        {invii === null && <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>Leggo il registro…</div>}
        {invii?.length === 0 && <div style={{ ...fontBody, fontSize: 13, color: MUTED }}>Nessuna mail registrata.</div>}
        {(invii || []).map((e) => (
          <div key={e.id} style={{ borderTop: `1px solid ${CREAM_BORDER}`, paddingTop: 10, marginTop: 10 }}>
            <div style={{ ...fontBody, fontSize: 13.5, fontWeight: 700, color: NAVY, marginBottom: 6 }}>{e.oggetto}</div>
            <Riga etichetta="Partita">{quando(e.inviata_il) || "—"}</Riga>
            <Riga etichetta="A">{e.destinatario || "— nessun indirizzo —"}</Riga>
            <Riga etichetta="Esito" colore={e.esito === "ok" ? VERDE : ROSSO}>
              {e.esito === "ok" ? "Partita senza errori" : `Non partita: ${e.errore || "motivo non registrato"}`}
            </Riga>
            {e.rimbalzata_il
              ? <Riga etichetta="Consegna" colore={ROSSO}>Rimbalzata il {quando(e.rimbalzata_il)}</Riga>
              : e.consegnata_il
                ? <Riga etichetta="Consegna" colore={VERDE}>Consegnata il {quando(e.consegnata_il)}</Riga>
                : <Riga etichetta="Consegna" colore={GRAFITE}>Nessuna conferma di consegna</Riga>}
            {e.aperta_il && <Riga etichetta="Aperta">{quando(e.aperta_il)}</Riga>}
            {e.confermata_il && <Riga etichetta="Presa visione" colore={VERDE}>{quando(e.confermata_il)}</Riga>}
          </div>
        ))}
      </Riquadro>
    </div>
  );
}
