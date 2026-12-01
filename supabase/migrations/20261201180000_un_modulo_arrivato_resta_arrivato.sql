-- UN MODULO ARRIVATO RESTA ARRIVATO (01/12/2026)
--
-- Il titolare, davanti alla scheda di un'allieva che giurava di aver
-- spedito: «se l'allieva lo spedisce, pure se Olga lo riapre, nel
-- frattempo deve darmi sempre come modulo ricevuto e magari scrive sotto
-- in attesa di ricezione della seconda copia, perché così è un disastro.
-- Io vado a leggere e risulta non ricevuto. Chiamo la ragazza e dice che
-- l'ha spedito. Olga non mi dice niente ed è una follia.»
--
-- IL CASO VERO, al minuto, ed e' da li' che nasce questa migrazione.
-- FABRINA FORNACIARI, PMU BASE ROMA del 30/11. Il 23/10: alle 13:24 le
-- parte il link, alle 13:33 firma e spedisce — firma, documento, copia
-- archiviata, e le arriva pure la mail di conferma con il PDF allegato.
-- Alle 13:36, tre minuti dopo, il modulo viene riaperto. Da quel momento
-- la scheda dice «modulo non ricevuto» e **l'iscrizione, che era
-- CONFERMATA, torna a «modulo inviato»**: `stato_prima` nell'archivio
-- dice `confermato`. Trentotto giorni dopo nessuno sapeva piu' niente.
--
-- DUE BUGIE IN UNA. La riapertura dice due cose diverse e ne scriveva
-- una sola: «il link torna valido» (vero, ed e' il suo mestiere) e «il
-- modulo non e' mai arrivato» (falso: e' arrivato, l'abbiamo letto,
-- archiviato e confermato). La seconda cancellava anche l'acconto gia'
-- incassato dallo stato dell'iscrizione.
--
-- LA REGOLA, adesso: **quello che e' successo non si disfa.** Si riapre
-- la serratura, non la storia. Lo stato resta dov'era, la fascia resta
-- verde, e accanto si legge di quale copia si e' in attesa — la n. 1, la
-- n. 2, la n. 3 — con chi l'ha riaperta e quando. Cosi' chi guarda
-- l'elenco non chiama piu' l'allieva per chiederle una cosa che lei ha
-- gia' fatto.

-- 1. QUELLO CHE LA RIGA DEVE RICORDARSI ------------------------------
--
-- Stanno su `iscritti` e non in una query su `moduli_riaperture` perche'
-- la fascia si legge SCORRENDO L'ELENCO: deve dirlo li', senza aprire
-- niente e senza una seconda lettura per ogni riga.
alter table public.iscritti
  add column if not exists modulo_ricevuto_volte     integer not null default 0,
  add column if not exists modulo_riaperto_volte     integer not null default 0,
  add column if not exists modulo_prima_ricezione_il timestamptz,
  add column if not exists modulo_riaperto_il        timestamptz,
  add column if not exists modulo_riaperto_da        text;

comment on column public.iscritti.modulo_ricevuto_volte is
  'Quante copie firmate sono arrivate, da sempre. Diverso da `modulo_ricevuto_il`, che la riapertura azzera: questo non torna mai indietro.';
comment on column public.iscritti.modulo_prima_ricezione_il is
  'Quando e'' arrivata la PRIMA copia firmata. Non si riscrive e non si azzera: e'' la data da mostrare quando il modulo e'' stato riaperto.';
comment on column public.iscritti.modulo_riaperto_volte is
  'Quante volte il modulo e'' stato riaperto. Se e'' maggiore delle copie arrivate, si sta aspettando la copia n. modulo_riaperto_volte.';

-- IL CONTATORE LO SCRIVE UN TRIGGER, non chi salva.
--
-- Le strade per cui un modulo «arriva» sono due — `modulo_salva` dalla
-- pagina pubblica e `segnaModuloRicevuto` dal gestionale quando il
-- foglio si carica a mano — e un domani saranno tre. Un contatore
-- scritto da chi salva e' un contatore che la terza strada dimentichera'
-- di toccare, e nessuno se ne accorgerebbe: si vedrebbe solo una fascia
-- che torna a mentire.
create or replace function public.iscritti_conta_moduli_ricevuti()
returns trigger
language plpgsql
as $$
begin
  if new.modulo_ricevuto_il is not null and old.modulo_ricevuto_il is null then
    new.modulo_ricevuto_volte := coalesce(old.modulo_ricevuto_volte, 0) + 1;
    new.modulo_prima_ricezione_il := coalesce(old.modulo_prima_ricezione_il, new.modulo_ricevuto_il);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_iscritti_conta_moduli on public.iscritti;
create trigger trg_iscritti_conta_moduli
  before update on public.iscritti
  for each row execute function public.iscritti_conta_moduli_ricevuti();

-- 2. QUELLO CHE C'E' GIA' IN ARCHIVIO --------------------------------
--
-- Si ricostruisce dalle riaperture, che dal 22/10/2026 archiviano ogni
-- consegna prima di toglierla: una riga con `modulo_ricevuto_il` scritto
-- e' una copia che e' arrivata davvero.
update public.iscritti i set
  modulo_ricevuto_volte = (
    select count(*) from moduli_riaperture r
     where r.iscritto_id = i.id and r.modulo_ricevuto_il is not null)
    + (case when i.modulo_ricevuto_il is not null then 1 else 0 end),
  modulo_riaperto_volte = (
    select count(*) from moduli_riaperture r where r.iscritto_id = i.id),
  modulo_prima_ricezione_il = coalesce(
    (select min(r.modulo_ricevuto_il) from moduli_riaperture r
      where r.iscritto_id = i.id and r.modulo_ricevuto_il is not null),
    i.modulo_ricevuto_il),
  modulo_riaperto_il = (
    select max(r.riaperto_il) from moduli_riaperture r where r.iscritto_id = i.id),
  modulo_riaperto_da = (
    select r.riaperto_da from moduli_riaperture r
     where r.iscritto_id = i.id order by r.riaperto_il desc limit 1)
where exists (select 1 from moduli_riaperture r where r.iscritto_id = i.id)
   or i.modulo_ricevuto_il is not null;

-- 3. E LO STATO NON TORNA PIU' INDIETRO ------------------------------
--
-- `modulo_riapri` scriveva `stato = 'modulo_inviato'`. Adesso lo stato
-- resta quello che era: una conferma non si disfa riaprendo un modulo,
-- e un modulo arrivato resta arrivato.
--
-- La serratura del link NON cambia: continua a essere
-- `modulo_ricevuto_il`, che viene azzerato come prima. Stato e serratura
-- sono due cose diverse, ed e' averle confuse che ha prodotto il guasto.
create or replace function public.modulo_riapri(
  p_iscritto_id uuid, p_motivo text default null, p_chi text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  i public.iscritti%rowtype;
begin
  select * into i from public.iscritti where id = p_iscritto_id;
  if not found then
    return jsonb_build_object('ok', false, 'errore', 'Iscrizione non trovata.');
  end if;
  if i.modulo_ricevuto_il is null then
    return jsonb_build_object('ok', false,
      'errore', 'Questo modulo non è ancora arrivato: il link è già aperto.');
  end if;

  insert into moduli_riaperture (
    iscritto_id, riaperto_da, motivo,
    firma_path, doc_fronte, doc_retro, contratto_firmato,
    modulo_pdf_path, modulo_ricevuto_il, stato_prima
  ) values (
    i.id, nullif(btrim(coalesce(p_chi, '')), ''), nullif(btrim(coalesce(p_motivo, '')), ''),
    i.firma_path, i.doc_fronte, i.doc_retro, i.contratto_firmato,
    i.modulo_pdf_path, i.modulo_ricevuto_il, i.stato
  );

  update public.iscritti set
    modulo_ricevuto_il = null,
    modulo_ricevuto_da = null,
    contratto_firmato = null,
    modulo_pdf_path = null,
    modulo_pdf_generato_il = null,
    -- lo stato NON si tocca: vedi sopra
    modulo_prima_ricezione_il = coalesce(i.modulo_prima_ricezione_il, i.modulo_ricevuto_il),
    modulo_riaperto_volte = coalesce(i.modulo_riaperto_volte, 0) + 1,
    modulo_riaperto_il = now(),
    modulo_riaperto_da = nullif(btrim(coalesce(p_chi, '')), '')
  where id = i.id;

  return jsonb_build_object('ok', true, 'riaperto_il', now(),
    'copia_attesa', coalesce(i.modulo_riaperto_volte, 0) + 1);
end;
$$;

revoke all on function public.modulo_riapri(uuid, text, text) from public, anon;
grant execute on function public.modulo_riapri(uuid, text, text) to authenticated, service_role;

-- 4. LA RIPARAZIONE DI FABRINA ---------------------------------------
--
-- La sua iscrizione era `confermato` prima della riapertura del 23/10 e
-- la riapertura l'ha riportata a `modulo_inviato`. Lo stato torna quello
-- che l'archivio dice che era: non si sta decidendo niente di nuovo, si
-- rimette quello che quel gesto aveva portato via. Vale per chiunque sia
-- nella stessa condizione — oggi e' lei sola.
update public.iscritti i set stato = r.stato_prima
  from (
    select distinct on (iscritto_id) iscritto_id, stato_prima, riaperto_il
      from moduli_riaperture
     where stato_prima is not null
     order by iscritto_id, riaperto_il asc
  ) r
 where r.iscritto_id = i.id
   and i.stato = 'modulo_inviato'
   and r.stato_prima in ('modulo_ricevuto', 'confermato')
   and i.modulo_ricevuto_volte > 0;

-- ROLLBACK
--   create or replace function public.modulo_riapri(...)  -- con stato = 'modulo_inviato'
--   drop trigger if exists trg_iscritti_conta_moduli on public.iscritti;
--   drop function if exists public.iscritti_conta_moduli_ricevuti();
--   alter table public.iscritti
--     drop column if exists modulo_ricevuto_volte,
--     drop column if exists modulo_riaperto_volte,
--     drop column if exists modulo_prima_ricezione_il,
--     drop column if exists modulo_riaperto_il,
--     drop column if exists modulo_riaperto_da;
-- ATTENZIONE: tornando indietro le schede riaperte tornano a dire «modulo
-- non ricevuto» su moduli che sono arrivati, ed e' il guasto da cui
-- questa migrazione nasce. Lo stato rimesso a posto resta.
