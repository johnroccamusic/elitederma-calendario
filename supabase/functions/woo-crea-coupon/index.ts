// Edge Function "woo-crea-coupon"
// Legge una riga "coupon" (bozza o programmato), la crea su WooCommerce
// (/wc/v3/coupons) e SOLO se la chiamata riesce salva woo_coupon_id e
// porta stato ad "attivo". Se WooCommerce rifiuta, la riga locale resta
// com'era (bozza/programmato) e l'errore torna al client — nessuna
// modifica deve mai risultare "salvata" solo in locale.
//
// "valido_da" non esiste in WooCommerce (che ha solo la scadenza): un
// coupon con valido_da futura resta "programmato" finché qualcuno non
// preme "Attiva ora", che richiama semplicemente questa stessa funzione.
// Nessuna azione "modifica": per cambiare un coupon già creato si passa
// da WooCommerce, questa è la prima versione (base anche per la futura
// generazione automatica dei premi alle master).
//
// categorie_ids/prodotti_ids/escludi_*_ids sono già woo_category_id /
// woo_product_id (non uuid locali): la conversione dagli id locali
// scelti nel form avviene lato client al salvataggio del coupon, non qui.
//
// Usa la coppia di chiavi API di WooCommerce con permessi di SCRITTURA,
// le stesse già usate da woo-gestisci-prodotto/woo-gestisci-categoria.
//
// Variabili d'ambiente richieste (Supabase → Edge Functions → Secrets):
//   WC_SITE_URL / WC_CONSUMER_KEY_WRITE / WC_CONSUMER_SECRET_WRITE
//
// Chiamata dall'app (già autenticata con l'anon key):
//   supabase.functions.invoke('woo-crea-coupon', { body: { couponId } })

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { passaDalListino, frazioneDelTetto } from "../_shared/sconto-listino.js";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

// senza queste intestazioni il browser blocca la risposta (CORS) e il
// client Supabase fallisce con "Failed to send a request to the Edge
// Function" ancora prima che la funzione faccia qualunque cosa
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
  if (!couponId) {
    return new Response(JSON.stringify({ errore: "Parametro mancante: couponId" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const { data: riga, error: erroreLettura } = await supabase.from("coupon").select("*").eq("id", couponId).single();
  if (erroreLettura || !riga) {
    return new Response(JSON.stringify({ errore: "Coupon non trovato" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (riga.woo_coupon_id) {
    return new Response(JSON.stringify({ errore: "Questo coupon è già stato creato su WooCommerce" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const siteUrl = Deno.env.get("WC_SITE_URL");
  const consumerKeyWrite = Deno.env.get("WC_CONSUMER_KEY_WRITE");
  const consumerSecretWrite = Deno.env.get("WC_CONSUMER_SECRET_WRITE");
  if (!siteUrl || !consumerKeyWrite || !consumerSecretWrite) {
    return new Response(JSON.stringify({ errore: "Configurazione WooCommerce (scrittura) mancante" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const auth = "Basic " + btoa(`${consumerKeyWrite}:${consumerSecretWrite}`);

  const payloadWoo: Record<string, unknown> = {
    code: riga.codice,
    discount_type: riga.tipo_sconto,
    // Quello che va sul sito e' "valore_woo": la percentuale sul prezzo
    // al pubblico che toglie gli stessi euro della base scelta (netto o
    // margine). Dove la base e' gia' il lordo i due numeri coincidono, e
    // sui coupon creati prima che questa colonna esistesse e' vuota:
    // allora vale "valore", cioe' esattamente com'era.
    amount: String(riga.valore_woo ?? riga.valore),
  };
  if (riga.descrizione) payloadWoo.description = riga.descrizione;
  if (riga.valido_fino_a) payloadWoo.date_expires = riga.valido_fino_a;
  if (riga.ambito === "categorie" && riga.categorie_ids?.length) payloadWoo.product_categories = riga.categorie_ids;
  if (riga.ambito === "prodotti" && riga.prodotti_ids?.length) payloadWoo.product_ids = riga.prodotti_ids;
  if (riga.escludi_categorie_ids?.length) payloadWoo.excluded_product_categories = riga.escludi_categorie_ids;
  if (riga.escludi_prodotti_ids?.length) payloadWoo.excluded_product_ids = riga.escludi_prodotti_ids;
  if (riga.utilizzi_max != null) payloadWoo.usage_limit = riga.utilizzi_max;
  if (riga.utilizzi_max_per_utente != null) payloadWoo.usage_limit_per_user = riga.utilizzi_max_per_utente;
  if (riga.spesa_minima != null) payloadWoo.minimum_amount = String(riga.spesa_minima);
  if (riga.non_cumulabile) payloadWoo.individual_use = true;
  if (riga.limita_a_email?.length) payloadWoo.email_restrictions = riga.limita_a_email;
  // Sconto a fasce: le fasce viaggiano SUL COUPON, in un campo nascosto.
  // Il frammento installato sul sito (elitederma-sconto-fasce.php) le
  // legge, guarda quanto rende il prodotto nel carrello (campo
  // `_ed_margine_pct`, scritto da woo-allinea-margini) e applica la
  // percentuale della sua fascia, riga per riga — esattamente come il
  // POS. Il campo "amount" resta la media: se il frammento non c'e' o
  // viene disattivato il coupon continua a funzionare, semplicemente
  // torna a essere una percentuale sola. Meglio uno sconto approssimato
  // che un carrello rotto.
  // La tabella degli sconti needling viaggia con il coupon come le fasce:
  // il frammento la legge da li' e, sui prodotti di quel reparto, usa
  // quella invece delle fasce. Le due non si sommano mai.
  //
  // Dall'08/10/2026 parte SOLO con i codici dei corsi di needling. Prima
  // partiva con tutti, e il risultato era che un codice d'aula di un
  // corso di extension faceva il 30% sui needling sullo shop mentre al
  // banco non lo faceva: la stessa riga, due prezzi diversi.
  const diSerieNeedling = riga.serie_regole === "needling";
  let needling: any = null;
  if (diSerieNeedling) {
    const { data: rigaNeedling } = await supabase
      .from("impostazioni_layout_tabelle").select("valore").eq("chiave", "scontoNeedling_scaglioni").maybeSingle();
    needling = rigaNeedling?.valore ?? null;
  }
  const needlingAttivo = needling && Array.isArray(needling.sconti) && needling.sconti.some((x: unknown) => Number(x) > 0);
  const metaNeedling = needlingAttivo ? [{ key: "_ed_needling", value: JSON.stringify(needling) }] : [];

  // Il listino delle master: sul coupon viaggia solo la QUOTA, una
  // generale e se c'e' una per reparto. Gli euro cedibili di ogni pezzo
  // stanno gia' sul prodotto (_ed_cedibile_eur, scritti dall'allineamento
  // dei margini), quindi cambiare la quota non obbliga a riscrivere
  // trecento prodotti.
  const diAcquistoMaster = riga.serie_regole === "acquisto_master";
  let quotaMaster: any = null;
  if (diAcquistoMaster) {
    const { data: rigaQuota } = await supabase
      .from("impostazioni_layout_tabelle").select("valore").eq("chiave", "listino_master_quota").maybeSingle();
    quotaMaster = rigaQuota?.valore ?? null;
  }
  const metaMaster = quotaMaster ? [{ key: "_ed_quota_master", value: JSON.stringify(quotaMaster) }] : [];

  // LA FRAZIONE DEL TETTO: sopra la soglia comanda il listino
  // rivenditori (19/11/2026, deciso dal titolare: «la legge deve essere
  // il listino rivenditori»).
  //
  // Sul coupon viaggia SOLO la frazione — 30 su un tetto di 50 = 0,6 —
  // e quanto ogni pezzo puo' cedere sta sul prodotto
  // (`_ed_cedibile_riv_pct`, scritto dall'allineamento dei margini).
  // Stessa ragione della quota master: cambiare la percentuale del
  // coupon non deve obbligare a riscrivere duecento prodotti.
  //
  // UN COUPON FORZATO NON LA RICEVE, e non e' una dimenticanza: forzare
  // vuol dire scontare piatto, e senza questo contrassegno il sito fa
  // esattamente quello da se'.
  const { data: parametri } = await supabase
    .from("rivenditori_parametri").select("chiave, numero")
    .in("chiave", ["tetto_sconto_pct", "soglia_sconto_libero_pct"]);
  const perChiave: Record<string, number> = {};
  (parametri || []).forEach((r: any) => { perChiave[r.chiave] = Number(r.numero); });
  // IL CODICE DI UN RIVENDITORE PASSA SEMPRE DAL LISTINO (02/12/2026),
  // anche quando il massimo del suo livello sta sotto la soglia dello
  // sconto libero: Partner fa il 10% e la soglia e' 10. Senza questa
  // riga quel codice arriverebbe al sito senza la frazione, e lo
  // sconterebbe PIATTO su tutto — N2 Fixa compreso, che di margine non
  // ne ha. La soglia esiste per le promozioni, non per un listino.
  const seguiIlListino = riga.tipo_sconto === "percent"
    && (!!riga.rivenditore_livello
      || passaDalListino({ valore: riga.valore, soglia: perChiave.soglia_sconto_libero_pct, forzato: riga.forzato }));
  const frazione = seguiIlListino ? frazioneDelTetto(riga.valore, perChiave.tetto_sconto_pct ?? 50) : 0;
  const metaListino = frazione > 0 ? [{ key: "_ed_frazione_cedibile", value: String(frazione) }] : [];

  if (riga.tipo_regola_sconto === "fasce" && Array.isArray(riga.fasce_sconto) && riga.fasce_sconto.length) {
    payloadWoo.meta_data = [{ key: "_ed_fasce_sconto", value: JSON.stringify(riga.fasce_sconto) }, ...metaNeedling, ...metaMaster, ...metaListino];
  } else if (riga.base_sconto === "margine") {
    // Anche la percentuale unica "sul margine" va detta al sito per
    // quello che e': il 15% di quei dieci euro di guadagno, non il 15%
    // del prezzo. Senza, resterebbe la conversione sulla media — che e'
    // giusta sul totale degli ordini e sbagliata su ogni singolo
    // carrello. Il frammento legge questo e il margine in euro scritto
    // sul prodotto, e fa il conto esatto riga per riga.
    payloadWoo.meta_data = [{ key: "_ed_sconto_margine_pct", value: String(riga.valore) }, ...metaNeedling, ...metaMaster, ...metaListino];
  } else if (metaNeedling.length || metaMaster.length || metaListino.length) {
    // Un coupon a percentuale secca non entra in nessuno dei due rami
    // qui sopra, e i suoi contrassegni non partivano: il codice di
    // acquisto di una master e' esattamente cosi'. Senza questa riga il
    // sito gli avrebbe applicato la percentuale media e basta.
    payloadWoo.meta_data = [...metaNeedling, ...metaMaster, ...metaListino];
  }

  try {
    const rispostaWoo = await fetch(`${siteUrl}/wp-json/wc/v3/coupons`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify(payloadWoo),
    });
    if (!rispostaWoo.ok) {
      const testo = await rispostaWoo.text();
      return new Response(JSON.stringify({ errore: `WooCommerce ha rifiutato la creazione del coupon (${rispostaWoo.status})`, dettaglio: testo }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const creato = await rispostaWoo.json();

    const { error: erroreUpdate } = await supabase.from("coupon").update({ woo_coupon_id: creato.id, stato: "attivo" }).eq("id", couponId);
    if (erroreUpdate) {
      // creato su WooCommerce ma non aggiornato in locale: il coupon esiste
      // ed è già utilizzabile, ma la riga qui resta "bozza"/"programmato" —
      // da correggere a mano confrontando con wp-admin
      return new Response(JSON.stringify({ errore: "Creato su WooCommerce ma non aggiornato nel database locale: " + erroreUpdate.message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ ok: true, wooCouponId: creato.id }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ errore: e instanceof Error ? e.message : String(e) }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
