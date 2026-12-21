-- CHI NON VIENE PIU' AL CORSO, O VIENE SPOSTATA (21/12/2026)
--
-- Il titolare: «se cancellano la ragazza dal corso, i soldi dell'acconto
-- si devono gestire», «se rimane li' perche' nessuno la cancella Raf le
-- prepara il pacco», e «le master devono vedere nella lista che quella
-- tizia e' stata spostata, non calcolarla negli incassi, e deve esserci
-- gia' segnato che quello e' un kit da riconsegnare».
--
-- Fino a oggi c'erano solo "Sposta" (cambiava classe e basta) e il
-- cestino, che CANCELLAVA la scheda con dentro un acconto incassato.
--
-- Cosa aggiunge:
--   1. lo stato 'ritirata' (l'allieva non verra'), e insieme 'recesso',
--      che il vincolo non ammetteva: `recesso_registra` scrive
--      stato = 'recesso' e sarebbe fallito al primo recesso vero;
--   2. le colonne del ritiro sulla scheda: quando, chi, perche', che
--      fine fa l'acconto, e se il pacco era gia' partito;
--   3. la parte di acconto che resta al corso di prima quando l'allieva
--      viene spostata (`acconto_trattenuto` + la classe a cui resta);
--   4. `iscritti_spostamenti`, lo storico degli spostamenti: la master
--      del corso di prima deve poter leggere «spostata al corso del …»;
--   5. `master_vista` che porta anche chi non verra' e chi e' stata
--      spostata, e `master_segna_incassato` / `modelle_vista` che non le
--      contano piu'.
--
-- Nessun dato esistente viene toccato: oggi nessuna scheda e' ritirata.
--
-- ROLLBACK (in fondo al file, commentato).

-- 1. gli stati ammessi
alter table public.iscritti drop constraint if exists iscritti_stato_check;
alter table public.iscritti add constraint iscritti_stato_check
  check (stato = any (array['dati_inseriti','modulo_inviato','modulo_ricevuto','confermato','recesso','ritirata']));

-- 2. il ritiro
alter table public.iscritti
  add column if not exists ritirata_il timestamptz,
  add column if not exists ritirata_da text,
  -- la voce della tendina (non presentata, ha disdetto...) e la nota libera
  add column if not exists ritiro_causa text,
  add column if not exists ritiro_motivo text,
  add column if not exists ritiro_acconto text,
  add column if not exists ritiro_kit_spedito boolean not null default false,
  -- lo stato che aveva prima: annullando il ritiro torna quello, invece di
  -- ricalcolarlo (le 254 iscrizioni vecchie sono 'confermato' senza modulo
  -- online, e un ricalcolo le declasserebbe)
  add column if not exists stato_prima_ritiro text,
  add column if not exists acconto_rimborsato_il date,
  -- 3. la parte di acconto che resta al corso di prima
  add column if not exists acconto_trattenuto numeric,
  add column if not exists acconto_trattenuto_corso_data_id uuid references public.corsi_date(id) on delete set null;

alter table public.iscritti drop constraint if exists iscritti_ritiro_acconto_check;
alter table public.iscritti add constraint iscritti_ritiro_acconto_check
  check (ritiro_acconto is null or ritiro_acconto = any (array['perso','tenuto','rimborsare']));

-- una ritirata deve dire quando e cosa succede all'acconto: una scheda
-- «non verra'» senza la decisione sui soldi e' esattamente il buco da
-- cui nasce questo lavoro
alter table public.iscritti drop constraint if exists iscritti_ritirata_completa;
alter table public.iscritti add constraint iscritti_ritirata_completa
  check (stato <> 'ritirata' or (ritirata_il is not null and ritiro_acconto is not null));

alter table public.iscritti drop constraint if exists iscritti_acconto_trattenuto_check;
alter table public.iscritti add constraint iscritti_acconto_trattenuto_check
  check (acconto_trattenuto is null or acconto_trattenuto >= 0);

-- 4. lo storico degli spostamenti
create table if not exists public.iscritti_spostamenti (
  id uuid primary key default gen_random_uuid(),
  iscritto_id uuid not null references public.iscritti(id) on delete cascade,
  da_corso_data_id uuid references public.corsi_date(id) on delete set null,
  a_corso_data_id uuid references public.corsi_date(id) on delete set null,
  motivo text,
  acconto_trattenuto numeric,
  -- il pacco del corso di prima era gia' partito: il kit va fatto rientrare
  kit_spedito boolean not null default false,
  spostata_il timestamptz not null default now(),
  spostata_da text
);
create index if not exists iscritti_spostamenti_da_idx on public.iscritti_spostamenti (da_corso_data_id);
create index if not exists iscritti_spostamenti_iscritto_idx on public.iscritti_spostamenti (iscritto_id);
alter table public.iscritti_spostamenti enable row level security;
drop policy if exists "staff" on public.iscritti_spostamenti;
create policy "staff" on public.iscritti_spostamenti for all to authenticated using (true) with check (true);
revoke all on public.iscritti_spostamenti from anon;

-- 5a. la contabilita' della master: chi non verra' non si incassa
create or replace function public.master_segna_incassato(p_token text, p_iscritto uuid, p_valore boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_cd_id uuid;
begin
  if p_token is null or length(p_token) < 32 or p_iscritto is null then
    return false;
  end if;

  select id into v_cd_id from public.corsi_date where token_master = p_token;
  if v_cd_id is null then
    return false;
  end if;

  update public.iscritti
     set incassato = coalesce(p_valore, false)
   where id = p_iscritto
     and corso_data_id = v_cd_id
     -- chi non verra' (o ha receduto) non ha niente da saldare in aula
     and coalesce(stato, '') not in ('ritirata', 'recesso');

  return found;
end;
$$;

-- 5b. la pagina della master: anche chi non verra' e chi e' stata spostata
create or replace function public.master_vista(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cd public.corsi_date%rowtype;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into v_cd from public.corsi_date where token_master = p_token;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'corso_data', jsonb_build_object(
      'id', v_cd.id,
      'data_inizio', v_cd.data_inizio,
      'data_fine', v_cd.data_fine
    ),
    'corso', (select jsonb_build_object('nome', c.nome)
                from public.corsi c where c.id = v_cd.corso_id),
    'location', (select jsonb_build_object('nome', l.nome)
                   from public.location l where l.id = v_cd.location_id),
    'iscritti', coalesce((
      select jsonb_agg(riga order by riga->>'ts')
        from (
          select jsonb_build_object(
            'id', i.id,
            'ts', i.ts,
            'nome', i.nome,
            'cognome', i.cognome,
            'tutor', i.tutor,
            'telefono', i.telefono,
            'ricontattato', i.ricontattato,
            'note_ricontatto', i.note_ricontatto,
            'note', i.note,
            'incassato', i.incassato,
            'saldo_totale', i.saldo_totale,
            'saldo_metodo', i.saldo_metodo,
            'acconto_totale', i.acconto_totale,
            'acconto_pagato', i.acconto_pagato,
            'acconto_metodo', i.acconto_metodo,
            'acconto_interessi', i.acconto_interessi,
            'precorso_totale', i.precorso_totale,
            'precorso_pagato', i.precorso_pagato,
            'precorso_metodo', i.precorso_metodo,
            'precorso_interessi', i.precorso_interessi,
            'totale_pattuito', i.totale_pattuito,
            'quota_venditore', i.quota_venditore,
            'accordi_commerciali', i.accordi_commerciali,
            'pacchetto_kit', i.pacchetto_kit,
            'taglia_divisa', i.taglia_divisa,
            'richiede_modelle', i.richiede_modelle,
            'numero_modelle', i.numero_modelle,
            'prezzo_speciale_modelle', i.prezzo_speciale_modelle,
            'dermografo', i.dermografo,
            'dermografo_scelta', i.dermografo_scelta,
            'dermografo_pagamento', i.dermografo_pagamento,
            'dermografo_totale', i.dermografo_totale,
            'dermografo_metodo', i.dermografo_metodo,
            'dermografo_consegna', i.dermografo_consegna,
            'dermografo_pagato', i.dermografo_pagato,
            'materiale_prenotato', i.materiale_prenotato,
            'materiale_metodo', i.materiale_metodo,
            'materiale_pagato', i.materiale_pagato,
            'file_iscrizione', i.file_iscrizione,
            'file_screen_acconto', i.file_screen_acconto,
            'file_screen_recap', i.file_screen_recap,
            -- chi non verra': lo stato e il kit, mai i soldi del ritiro
            'stato', i.stato,
            'ritirata_il', i.ritirata_il,
            'ritiro_kit_spedito', i.ritiro_kit_spedito
          ) as riga
            from public.iscritti i
           where i.corso_data_id = v_cd.id
          union all
          -- chi era in questa classe ed e' stata spostata: solo il nome,
          -- dove e' andata, e se il suo kit era gia' nel pacco
          select jsonb_build_object(
            'id', i.id,
            'ts', i.ts,
            'nome', i.nome,
            'cognome', i.cognome,
            'pacchetto_kit', i.pacchetto_kit,
            'stato', 'spostata',
            'spostata_il', s.spostata_il,
            'spostata_a_inizio', cd2.data_inizio,
            'spostata_a_fine', cd2.data_fine,
            'spostata_a_citta', coalesce(cd2.citta, l2.citta),
            'ritiro_kit_spedito', s.kit_spedito
          ) as riga
            from public.iscritti_spostamenti s
            join public.iscritti i on i.id = s.iscritto_id
            left join public.corsi_date cd2 on cd2.id = s.a_corso_data_id
            left join public.location l2 on l2.id = cd2.location_id
           where s.da_corso_data_id = v_cd.id
             and i.corso_data_id is distinct from v_cd.id
             -- l'ultimo spostamento da qui, se ce ne fosse piu' d'uno
             and s.spostata_il = (select max(s2.spostata_il) from public.iscritti_spostamenti s2
                                   where s2.iscritto_id = s.iscritto_id and s2.da_corso_data_id = v_cd.id)
        ) righe
    ), '[]'::jsonb)
  );
end;
$$;

-- 5c. le modelle: per chi non verra' non si cerca nessuna modella
do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'modelle_vista';
  if def is null then raise exception 'modelle_vista non esiste'; end if;
  if position('ritirata' in def) > 0 then raise notice 'modelle_vista gia a posto'; return; end if;
  if position('from public.iscritti i where i.corso_data_id = v_cd.id)' in def) = 0 then
    raise exception 'il corpo di modelle_vista non e'' quello atteso: non tocco niente';
  end if;
  def := replace(def,
    'from public.iscritti i where i.corso_data_id = v_cd.id)',
    'from public.iscritti i where i.corso_data_id = v_cd.id and coalesce(i.stato, '''') not in (''ritirata'', ''recesso''))');
  execute def;
end $$;

revoke all on function public.master_vista(text) from public;
revoke all on function public.master_segna_incassato(text, uuid, boolean) from public;
grant execute on function public.master_vista(text) to anon, authenticated, service_role;
grant execute on function public.master_segna_incassato(text, uuid, boolean) to anon, authenticated, service_role;

-- ROLLBACK
--   drop table public.iscritti_spostamenti;
--   alter table public.iscritti drop constraint iscritti_ritirata_completa,
--     drop constraint iscritti_ritiro_acconto_check, drop constraint iscritti_acconto_trattenuto_check,
--     drop column ritirata_il, drop column ritirata_da, drop column ritiro_causa, drop column ritiro_motivo, drop column ritiro_acconto,
--     drop column ritiro_kit_spedito, drop column stato_prima_ritiro, drop column acconto_rimborsato_il,
--     drop column acconto_trattenuto, drop column acconto_trattenuto_corso_data_id;
--   (prima riportare a 'confermato' le eventuali schede 'ritirata', o il vincolo sotto fallisce)
--   alter table public.iscritti drop constraint iscritti_stato_check;
--   alter table public.iscritti add constraint iscritti_stato_check
--     check (stato = any (array['dati_inseriti','modulo_inviato','modulo_ricevuto','confermato']));
--   e ripubblicare master_vista / master_segna_incassato / modelle_vista dalla versione precedente.
