// Edge Function "woo-aggiorna-coupon"
// Cambia la SCADENZA di un coupon già esistente su WooCommerce
// (PUT /wc/v3/coupons/{id}) e, solo se quella chiamata riesce, riscrive
// `valido_fino_a` nella nostra tabella.
//
// Perché esiste. Fino a ieri i coupon si potevano creare (woo-crea-coupon)
// e cancellare (woo-elimina-coupon), ma non correggere: cambiare la
// scadenza voleva dire cambiarla da noi e lasciarla vecchia sul sito, con
// il risultato peggiore possibile — un codice che nell'app risulta scaduto
// e sullo shop continua a scontare. Chi vende non se ne accorge finché
// non arriva l'ordine.
//
// L'ordine delle due scritture non è casuale: prima il sito, poi noi. Il
// sito è quello che sconta davvero; se restasse indietro lui, il danno
// sarebbe reale. Restare indietro noi è solo un dato da risistemare.
//
// Variabili d'ambiente richieste (Supabase → Edge Functions → Secrets):
//   WC_SITE_URL / WC_CONSUMER_KEY_WRITE / WC_CONSUMER_SECRET_WRITE
//
// Chiamata:
//   supabase.functions.invoke('woo-aggiorna-coupon', { body: { couponId, validoFinoA } })
// `validoFinoA` è "aaaa-mm-gg", oppure null per togliere la scadenza.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { passaDalListino, frazioneDelTetto } from "../_shared/sconto-listino.js";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ errore: "Metodo non consentito" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  let corpo: any;
  try {
    corpo = await req.json();
  } catch {
    return new Response(JSON.stringify({ errore: "JSON non valido" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const { couponId } = corpo || {};
  // Due usi: la scadenza (validoFinoA, anche null per toglierla) e, con
  // aggiornaRegola, la regola di sconto — percentuale e fasce — riletta
  // dalla riga del coupon e riscritta sul sito. Serve quando le fasce
  // cambiano dopo che il coupon e' gia' stato creato su WooCommerce: i
  // 17 codici personali delle master erano rimasti al 15% fisso
  const aggiornaRegola = !!corpo?.aggiornaRegola;
  const haValidoFinoA = corpo && Object.prototype.hasOwnProperty.call(corpo, "validoFinoA");
  const validoFinoA = corpo?.validoFinoA ?? null;
  if (!couponId) {
    return new Response(JSON.stringify({ errore: "Parametro mancante: couponId" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (!aggiornaRegola && !haValidoFinoA) {
    return new Response(JSON.stringify({ errore: "Niente da aggiornare: passa validoFinoA oppure aggiornaRegola" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (haValidoFinoA && validoFinoA !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(validoFinoA))) {
    return new Response(JSON.stringify({ errore: "validoFinoA dev'essere una data aaaa-mm-gg, oppure null" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const { data: riga, error: erroreLettura } = await supabase.from("coupon").select("*").eq("id", couponId).single();
  if (erroreLettura || !riga) {
    return new Response(JSON.stringify({ errore: "Coupon non trovato" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (!riga.woo_coupon_id) {
    return new Response(JSON.stringify({ errore: "Questo coupon non è ancora su WooCommerce: non c'è niente da aggiornare" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const siteUrl = Deno.env.get("WC_SITE_URL");
  const consumerKeyWrite = Deno.env.get("WC_CONSUMER_KEY_WRITE");
  const consumerSecretWrite = Deno.env.get("WC_CONSUMER_SECRET_WRITE");
  if (!siteUrl || !consumerKeyWrite || !consumerSecretWrite) {
    return new Response(JSON.stringify({ errore: "Configurazione WooCommerce (scrittura) mancante" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const auth = "Basic " + btoa(`${consumerKeyWrite}:${consumerSecretWrite}`);

  // il carico da mandare al sito: la scadenza (stringa vuota, non null:
  // e' cosi' che WooCommerce toglie una scadenza) e/o la regola di sconto,
  // costruita come in woo-crea-coupon
  // La tabella degli sconti needling viaggia col coupon: lo snippet sul
  // sito la legge da li'. Sta su un coupon e non in un'opzione di
  // WordPress perche' cosi' nessuno deve ricordarsi di aggiornare due
  // posti: si riscrive insieme alla regola, con lo stesso tasto.
  //
  // Dall'08/10/2026 solo sui codici dei corsi di needling. Sugli altri il
  // valore vuoto e' importante quanto quello pieno: cancella la tabella
  // dai coupon che se la portavano dietro da prima.
  const diSerieNeedling = riga.serie_regole === "needling";
  let needling: any = null;
  if (diSerieNeedling) {
    const { data: rigaNeedling } = await supabase
      .from("impostazioni_layout_tabelle").select("valore").eq("chiave", "scontoNeedling_scaglioni").maybeSingle();
    needling = rigaNeedling?.valore ?? null;
  }
  const needlingAttivo = needling && Array.isArray(needling.sconti) && needling.sconti.some((x: unknown) => Number(x) > 0);
  const metaNeedling = { key: "_ed_needling", value: needlingAttivo ? JSON.stringify(needling) : "" };
  // la quota del listino master, con la stessa regola: vuota sui coupon
  // che non sono di acquisto, cosi' si cancella da quelli che l'avevano
  const diAcquistoMaster = riga.serie_regole === "acquisto_master";
  let quotaMaster: any = null;
  if (diAcquistoMaster) {
    const { data: rigaQuota } = await supabase
      .from("impostazioni_layout_tabelle").select("valore").eq("chiave", "listino_master_quota").maybeSingle();
    quotaMaster = rigaQuota?.valore ?? null;
  }
  const metaMaster = { key: "_ed_quota_master", value: quotaMaster ? JSON.stringify(quotaMaster) : "" };

  // LA FRAZIONE DEL TETTO: sopra la soglia comanda il listino
  // rivenditori (19/11/2026). Sul coupon viaggia solo la frazione — 30
  // su un tetto di 50 = 0,6 — e quanto ogni pezzo puo' cedere sta sul
  // prodotto (`_ed_cedibile_riv_pct`).
  //
  // Vuota quando non si applica, con la stessa regola delle altre qui
  // sopra: il valore vuoto conta quanto quello pieno, perche' cancella
  // il contrassegno dai coupon che se lo portavano dietro — un coupon
  // forzato dopo essere stato normale, per esempio.
  const { data: parametri } = await supabase
    .from("rivenditori_parametri").select("chiave, numero")
    .in("chiave", ["tetto_sconto_pct", "soglia_sconto_libero_pct"]);
  const perChiave: Record<string, number> = {};
  (parametri || []).forEach((r: any) => { perChiave[r.chiave] = Number(r.numero); });
  // IL CODICE DI UN RIVENDITORE PASSA SEMPRE DAL LISTINO (02/12/2026):
  // vedi il commento gemello in `woo-crea-coupon`. Partner fa il 10% e
  // la soglia e' 10, quindi senza questa riga «Riscrivi sul sito»
  // toglierebbe la frazione a un codice che la deve avere.
  const seguiIlListino = riga.tipo_sconto === "percent"
    && (!!riga.rivenditore_livello
      || passaDalListino({ valore: riga.valore, soglia: perChiave.soglia_sconto_libero_pct, forzato: riga.forzato }));
  const frazione = seguiIlListino ? frazioneDelTetto(riga.valore, perChiave.tetto_sconto_pct ?? 50) : 0;
  const metaListino = { key: "_ed_frazione_cedibile", value: frazione > 0 ? String(frazione) : "" };

  const payloadWoo: Record<string, unknown> = {};
  if (haValidoFinoA) payloadWoo.date_expires = validoFinoA === null ? "" : validoFinoA;
  if (aggiornaRegola) {
    payloadWoo.discount_type = "percent";
    // LA STESSA PERCENTUALE CHE SCRIVE LA CREAZIONE, e prima non lo era:
    // `woo-crea-coupon` manda `valore_woo` (la conversione sul lordo, o
    // la media effettiva quando comanda il listino) e qui si mandava
    // `valore`. Su `need30` voleva dire 30 al posto di 24,59 — cioe'
    // premere «Riscrivi sul sito» cambiava la percentuale di ripiego di
    // un coupon che nessuno aveva toccato.
    payloadWoo.amount = String(riga.valore_woo ?? riga.valore ?? 0);
    if (riga.tipo_regola_sconto === "fasce" && Array.isArray(riga.fasce_sconto) && riga.fasce_sconto.length) {
      payloadWoo.meta_data = [{ key: "_ed_fasce_sconto", value: JSON.stringify(riga.fasce_sconto) }, { key: "_ed_sconto_margine_pct", value: "" }, metaNeedling, metaMaster, metaListino];
    } else if (riga.base_sconto === "margine") {
      payloadWoo.meta_data = [{ key: "_ed_sconto_margine_pct", value: String(riga.valore) }, { key: "_ed_fasce_sconto", value: "" }, metaNeedling, metaMaster, metaListino];
    } else {
      payloadWoo.meta_data = [{ key: "_ed_fasce_sconto", value: "" }, { key: "_ed_sconto_margine_pct", value: "" }, metaNeedling, metaMaster, metaListino];
    }
  }

  try {
    const rispostaWoo = await fetch(`${siteUrl}/wp-json/wc/v3/coupons/${riga.woo_coupon_id}`, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify(payloadWoo),
    });
    if (!rispostaWoo.ok) {
      const testo = await rispostaWoo.text();
      // il dato locale NON si tocca: meglio restare allineati sul vecchio
      // che raccontare una scadenza che sul sito non esiste
      return new Response(JSON.stringify({ errore: `WooCommerce ha rifiutato l'aggiornamento (${rispostaWoo.status})`, dettaglio: testo }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (haValidoFinoA) {
      const { error: erroreUpdate } = await supabase.from("coupon").update({ valido_fino_a: validoFinoA }).eq("id", couponId);
      if (erroreUpdate) {
        return new Response(JSON.stringify({ errore: "Aggiornato su WooCommerce ma non nel database locale: " + erroreUpdate.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    return new Response(JSON.stringify({ ok: true, codice: riga.codice, regola: aggiornaRegola ? (riga.tipo_regola_sconto || "semplice") : undefined, prima: riga.valido_fino_a, adesso: haValidoFinoA ? validoFinoA : riga.valido_fino_a }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ errore: "Errore di rete verso WooCommerce: " + String(e) }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
