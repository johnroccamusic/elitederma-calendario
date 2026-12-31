-- LA DICHIARAZIONE SULLE ABILITAZIONI PROFESSIONALI (31/12/2026).
--
-- Chiesta dal titolare: una clausola che l'allieva deve accettare e
-- sottoscrivere obbligatoriamente, con una casella sua. Il testo e'
-- quello dettato, alla lettera (stesso testo in
-- src/iscrizione/clausola-abilitazioni.js: una prova le confronta).
--
-- COSA FA:
--   1. quattro colonne su `iscritti`: se l'ha accettata, quando (ora del
--      SERVER, non del telefono), quale versione e il testo esatto;
--   2. `modulo_clausola_abilitazioni()`: la versione e il testo correnti,
--      un posto solo da cui il server li prende;
--   3. `modulo_salva` RIFIUTA il modulo senza la spunta
--      (motivo `senza_abilitazioni`) e, con la spunta, scrive le quattro
--      colonne e mette la clausola dentro `contratto_firmato`, cosi' la
--      copia firmata in PDF la riporta.
--
-- LE ISCRIZIONI GIA' ESISTENTI NON SI TOCCANO: le colonne nascono vuote, e
-- vuoto vuol dire «clausola non presente al momento dell'iscrizione» —
-- mai «accettata». Nessun dato riscritto.
--
-- `modulo_salva` qui sotto e' la funzione viva del 31/12/2026 (letta con
-- pg_get_functiondef), identica riga per riga, con le sole aggiunte
-- segnate «ABILITAZIONI».
--
-- ORDINE DI PUBBLICAZIONE: prima questa migrazione, poi la pagina. Al
-- contrario, per qualche minuto la pagina nuova manderebbe la spunta a un
-- server che non la registra.

alter table public.iscritti
  add column if not exists abilitazioni_accettata    boolean,
  add column if not exists abilitazioni_accettata_il timestamptz,
  add column if not exists abilitazioni_versione     text,
  add column if not exists abilitazioni_testo        text;

comment on column public.iscritti.abilitazioni_accettata_il is
  'Quando l''allieva ha accettato la dichiarazione sulle abilitazioni professionali (ora del server). Vuoto = clausola non presente al momento dell''iscrizione.';
comment on column public.iscritti.abilitazioni_testo is
  'Il testo esatto della dichiarazione accettata, come era quel giorno.';

create or replace function public.modulo_clausola_abilitazioni()
returns jsonb
language sql
immutable
set search_path to 'public'
as $$
  select jsonb_build_object(
    'versione', 'abilitazioni-v1',
    'titolo', 'Dichiarazione sulle abilitazioni professionali',
    'etichetta', 'Ho letto e accetto la dichiarazione sulle abilitazioni professionali',
    'testo',
      'Il/La sottoscritto/a dichiara di essere consapevole che i corsi di Elitederma Srl hanno esclusivamente finalità formativa e di perfezionamento, non sono abilitanti e non rilasciano alcuna qualifica o abilitazione professionale prevista dalla legge.'
      || E'\n\n' ||
      'Dichiara di sapere che, per eseguire su terzi i trattamenti oggetto del corso, è necessario possedere le abilitazioni e i requisiti richiesti dalla normativa vigente, e che per ottenerli o verificarli deve rivolgersi agli organi competenti.'
      || E'\n\n' ||
      'Si impegna a non esercitare l''attività in mancanza di tali requisiti, assumendosi ogni responsabilità in caso di violazione.'
  );
$$;

revoke all on function public.modulo_clausola_abilitazioni() from public;
grant execute on function public.modulo_clausola_abilitazioni() to anon, authenticated;

CREATE OR REPLACE FUNCTION public.modulo_salva(p_token text, p_risposte jsonb, p_firma text DEFAULT NULL::text, p_doc_fronte text DEFAULT NULL::text, p_doc_retro text DEFAULT NULL::text, p_consensi jsonb DEFAULT '{}'::jsonb, p_contratto jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  i public.iscritti%rowtype;
  consentite text[] := array['nome','cognome','codice_fiscale','indirizzo_residenza','civico_residenza',
    'interno_residenza','cap_residenza','citta_residenza','prov_residenza','stato_residenza','email',
    'telefono','tipo_cliente','fattura_ditta','fattura_indirizzo','fattura_civico','fattura_citta',
    'fattura_prov','fattura_cap','fattura_piva','fattura_cod_dest','fattura_pec','doc_tipo','doc_numero',
    'sesso','data_nascita','comune_nascita','stato_nascita','taglia_divisa'];
  sue text[] := array['tipo_cliente','taglia_divisa'];
  taglie text[] := array['NO DIVISA','XS','S','M','L','XL','XXL','XXXL'];
  accese text[]; k text; nuovo text; attuale text; scritte int := 0; stato_dopo text;
  tipo_colonna text;
  spunta boolean;
  riaperto boolean := false;
  prefisso text;
  percorso text;
  t_reg jsonb;
  t_con jsonb;
  mostrate text[];
  contratto_srv jsonb;
  avvio boolean := coalesce((p_consensi->>'avvio_immediato')::boolean, false);
  promo boolean := coalesce((p_consensi->>'promozionali')::boolean, false);
  immag boolean := coalesce((p_consensi->>'immagini')::boolean, false);
  -- ABILITAZIONI
  abil jsonb := public.modulo_clausola_abilitazioni();
  abil_il timestamptz := now();
begin
  if p_token is null or length(p_token) < 12 then
    return jsonb_build_object('ok', false, 'errore', 'Link non valido.');
  end if;
  select * into i from public.iscritti where token_modulo = p_token;
  if not found then return jsonb_build_object('ok', false, 'errore', 'Link non valido.'); end if;
  if i.stato = 'confermato' then
    return jsonb_build_object('ok', false, 'errore', 'Questa iscrizione è già confermata.', 'motivo', 'confermato');
  end if;
  if i.modulo_ricevuto_il is not null then
    return jsonb_build_object('ok', false,
      'errore', 'Questo modulo è già stato inviato e non si può rimandare.',
      'motivo', 'gia_inviato');
  end if;
  if p_firma is null or btrim(p_firma) = '' then
    return jsonb_build_object('ok', false,
      'errore', 'Senza firma il modulo non si può inviare.',
      'motivo', 'senza_firma');
  end if;

  prefisso := left(p_token, 16) || '/';
  foreach percorso in array array[p_firma, p_doc_fronte, p_doc_retro] loop
    if percorso is not null and btrim(percorso) <> ''
       and (left(percorso, length(prefisso)) <> prefisso or position('..' in percorso) > 0) then
      return jsonb_build_object('ok', false,
        'errore', 'Uno dei file non è stato caricato correttamente: riprova ad allegarlo.',
        'motivo', 'percorso_non_valido');
    end if;
  end loop;

  foreach k in array array['regolamento','clausole','privacy'] loop
    spunta := coalesce((p_consensi->>k)::boolean, false);
    if not spunta then
      return jsonb_build_object('ok', false, 'errore', 'Mancano le dichiarazioni obbligatorie.');
    end if;
  end loop;

  -- ABILITAZIONI: obbligatoria, e lo dice con la frase del titolare.
  -- Un controllo che vive solo nel browser non e' un controllo.
  if not coalesce((p_consensi->>'abilitazioni')::boolean, false) then
    return jsonb_build_object('ok', false,
      'errore', 'Per iscriverti devi accettare la dichiarazione sulle abilitazioni professionali.',
      'motivo', 'senza_abilitazioni');
  end if;

  if p_contratto is null or jsonb_typeof(p_contratto) <> 'object'
     or coalesce(length(p_contratto ->> 'regolamento'), 0) < 200
     or not (p_contratto ? 'consensi') or not (p_contratto ? 'informativa') then
    return jsonb_build_object('ok', false,
      'errore', 'Il testo del contratto non è arrivato: ricarica la pagina e riprova.',
      'motivo', 'senza_contratto');
  end if;

  mostrate := array(select c ->> 'chiave' from jsonb_array_elements(coalesce(p_contratto -> 'consensi', '[]'::jsonb)) c);
  if not (mostrate @> array['regolamento','clausole','privacy']) then
    return jsonb_build_object('ok', false,
      'errore', 'Il testo del contratto non è arrivato: ricarica la pagina e riprova.',
      'motivo', 'senza_contratto');
  end if;
  select corpo into t_reg from public.modulo_iscrizione_testi where chiave = 'regolamento';
  select corpo into t_con from public.modulo_iscrizione_testi where chiave = 'consensi';
  if t_reg is not null and t_con is not null and jsonb_typeof(t_con -> 'caselle') = 'array' then
    contratto_srv := jsonb_build_object(
      'regolamento', t_reg,
      'consensi', coalesce((select jsonb_agg(x.c order by x.ord)
                              from jsonb_array_elements(t_con -> 'caselle') with ordinality as x(c, ord)
                             where x.c ->> 'chiave' = any (mostrate)), '[]'::jsonb),
      'informativa', jsonb_build_object('etichetta', t_con -> 'informativaEtichetta', 'rimando', t_con -> 'informativaRimando'),
      'firmato_il', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'origine', 'server',
      'uguale_a_quello_mostrato', (p_contratto -> 'regolamento') = t_reg);
  else
    contratto_srv := p_contratto || jsonb_build_object('origine', 'client');
  end if;
  -- ABILITAZIONI: dentro il contratto congelato c'e' la clausola del
  -- SERVER, con la sua ora: e' da li' che la copia firmata la stampa.
  contratto_srv := contratto_srv || jsonb_build_object('abilitazioni',
    abil || jsonb_build_object('accettata_il', to_char(abil_il at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));

  riaperto := public.modulo_riaperto(i.id);

  select coalesce(array_agg(c.chiave), '{}') into accese
    from public.modulo_iscrizione_campi c where coalesce(c.incluso, true);

  if exists (select 1 from public.modulo_iscrizione_campi c
              where c.chiave = 'taglia_divisa' and coalesce(c.incluso, true) and coalesce(c.obbligatorio, true))
     and not (upper(btrim(coalesce(p_risposte ->> 'taglia_divisa', ''))) = any (taglie))
     and not (upper(btrim(coalesce(i.taglia_divisa, ''))) = any (taglie)) then
    return jsonb_build_object('ok', false,
      'errore', 'Scegli la taglia della divisa prima di inviare il modulo.',
      'motivo', 'senza_taglia');
  end if;

  if exists (select 1 from public.modulo_iscrizione_campi c
              where c.chiave = 'doc_fronte' and coalesce(c.incluso, true) and coalesce(c.obbligatorio, true))
     and coalesce(nullif(btrim(p_doc_fronte), ''), nullif(btrim(i.doc_fronte), '')) is null then
    return jsonb_build_object('ok', false,
      'errore', 'Manca la foto del documento (fronte).', 'motivo', 'senza_documento');
  end if;
  if exists (select 1 from public.modulo_iscrizione_campi c
              where c.chiave = 'doc_retro' and coalesce(c.incluso, true) and coalesce(c.obbligatorio, true))
     and coalesce(nullif(btrim(p_doc_retro), ''), nullif(btrim(i.doc_retro), '')) is null then
    return jsonb_build_object('ok', false,
      'errore', 'Manca la foto del documento (retro).', 'motivo', 'senza_documento');
  end if;

  foreach k in array consentite loop
    if not (k = any (accese)) then continue; end if;
    if p_risposte is null or not (p_risposte ? k) then continue; end if;
    nuovo := btrim(coalesce(p_risposte ->> k, ''));
    if nuovo = '' then continue; end if;
    execute format('select ($1).%I::text', k) into attuale using i;
    if not riaperto and not (k = any (sue)) and attuale is not null and btrim(attuale) <> '' then continue; end if;
    if k = 'tipo_cliente' and nuovo not in ('privato','azienda') then continue; end if;
    if k = 'taglia_divisa' then
      nuovo := upper(nuovo);
      if not (nuovo = any (taglie)) then continue; end if;
    end if;
    if attuale is not null and btrim(attuale) = nuovo then continue; end if;
    select a.atttypid::regtype::text into tipo_colonna
      from pg_attribute a where a.attrelid = 'public.iscritti'::regclass and a.attname = k;
    execute format('update public.iscritti set %I = cast($1 as %s) where id = $2', k, tipo_colonna)
      using nuovo, i.id;
    scritte := scritte + 1;
  end loop;

  stato_dopo := case when i.acconto_pagato then 'confermato' else 'modulo_ricevuto' end;
  update public.iscritti set
    firma_path = p_firma,
    doc_fronte = coalesce(p_doc_fronte, doc_fronte),
    doc_retro = coalesce(p_doc_retro, doc_retro),
    contratto_firmato = coalesce(contratto_firmato, contratto_srv),
    modulo_ricevuto_il = coalesce(modulo_ricevuto_il, now()),
    modulo_ricevuto_da = 'online',
    stato = stato_dopo,
    consenso_regolamento_il = coalesce(consenso_regolamento_il, now()),
    consenso_clausole_il    = coalesce(consenso_clausole_il, now()),
    consenso_privacy_il     = coalesce(consenso_privacy_il, now()),
    rinuncia_recesso        = avvio,
    rinuncia_recesso_il     = case when avvio then coalesce(rinuncia_recesso_il, now()) else null end,
    consenso_promozionali   = promo,
    consenso_promozionali_il = case when promo then coalesce(consenso_promozionali_il, now()) else null end,
    consenso_immagini       = immag,
    consenso_immagini_il    = case when immag then coalesce(consenso_immagini_il, now()) else null end,
    -- ABILITAZIONI: chi rifirma un modulo riaperto riaccetta adesso, col
    -- testo di adesso
    abilitazioni_accettata    = true,
    abilitazioni_accettata_il = abil_il,
    abilitazioni_versione     = abil ->> 'versione',
    abilitazioni_testo        = abil ->> 'testo'
  where id = i.id;
  return jsonb_build_object('ok', true, 'scritte', scritte, 'stato', stato_dopo, 'riaperto', riaperto);
end;
$function$;

-- ROLLBACK (a mano, se servisse):
--   rieseguire la definizione di modulo_salva qui sopra TOGLIENDO i soli
--   blocchi segnati «ABILITAZIONI» (e' la funzione viva di prima, copiata
--   riga per riga), poi:
--   drop function if exists public.modulo_clausola_abilitazioni();
--   alter table public.iscritti drop column if exists abilitazioni_accettata,
--     drop column if exists abilitazioni_accettata_il,
--     drop column if exists abilitazioni_versione,
--     drop column if exists abilitazioni_testo;
--   ATTENZIONE: togliere le colonne porta via le accettazioni gia' raccolte.
