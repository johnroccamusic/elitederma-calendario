-- LE CONSEGNE DICONO SEMPRE IL VERO (01/12/2026)
--
-- Il titolare: «vedi se i dati di consegna delle email sono aggiornati e
-- costruisci un sistema infallibile che dice sempre il vero su mail
-- consegnate e non».
--
-- MISURATO PRIMA DI TOCCARE NIENTE, e no: non erano aggiornati.
--
--   * 93 avvisi di Resend di OGGI erano in un cassetto
--     (`email_eventi_orfani`) e NESSUNO li aveva applicati. Di quei 93,
--     79 avevano gia' la loro riga: 71 consegne e **8 rimbalzi** che la
--     campagna non sapeva. Otto indirizzi morti che sarebbero rientrati
--     nella lista della prossima campagna.
--   * 150 righe del 24/11 sono ferme su «spedita» da sette giorni. Di
--     quelle, la prima controllata a mano su Resend risulta
--     **consegnata**: la riga diceva «non lo so» su una mail arrivata.
--
-- PERCHE' IL CASSETTO NON SI SVUOTAVA. Dal 25/11 `email-eventi` mette da
-- parte l'avviso che arriva prima della sua riga (giusto), e ad
-- applicarlo e' `crm_campagna_segna_inviate` — che pero' la chiama solo
-- `crm-campagna-invia`, **che in produzione e' ancora la v2 del 31/10**.
-- Quindi meta' del rimedio era pubblicata e meta' no, e il risultato era
-- peggio di prima: gli avvisi non si perdevano piu' e non li applicava
-- nessuno.
--
-- LA REGOLA CHE NE ESCE, ed e' il motivo per cui questa volta la difesa
-- sta nel DATABASE e non in una funzione da pubblicare: **un meccanismo
-- che dice il vero non puo' dipendere da quale versione di una edge
-- function e' di la'.** Il trigger qui sotto applica gli avvisi messi da
-- parte qualunque cosa faccia chi scrive gli id, una per una o cento in
-- un colpo.
--
-- E «NON LO SAPPIAMO» E' UN ESITO, non un «no». Una riga ferma su
-- «spedita» da un'ora non vuol dire che la mail non sia arrivata: vuol
-- dire che l'esito non ci e' tornato. Contarla fra le spedite e basta fa
-- credere il falso in tutte e due le direzioni, e questa e' la cosa che
-- il titolare ha chiesto di non vedere piu'.

-- 1. UN INDIRIZZO CHE RESEND NON PUO' SPEDIRE ------------------------
--
-- Oggi alle 16:08 un lotto di cento mail e' stato rifiutato in blocco con
-- «Resend 422: Invalid `to` field. The email address contains non-ASCII
-- characters», e tutte e cento sono state segnate «non riuscita». Il
-- colpevole era UNO: un indirizzo con una «e» accentata prima della
-- chiocciola. Novantanove persone
-- raggiungibili dichiarate irraggiungibili, e fuori da quella campagna
-- per sempre, perche' «fallita» non torna in coda.
--
-- Quindi un indirizzo che non si puo' spedire non deve nemmeno entrare
-- in un lotto. `immutable` perche' la risposta dipende solo dal testo.
create or replace function public.email_spedibile(p_email text)
returns boolean
language sql
immutable
as $$
  select p_email is not null
     and p_email ~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$'
     and p_email !~ '[^\x20-\x7E]';
$$;

comment on function public.email_spedibile(text) is
  'Falso per un indirizzo che Resend rifiuta a prescindere: forma sbagliata, caratteri fuori ASCII (la è di un indirizzo con una «è» accentata prima della chiocciola), virgole o punti e virgola che spezzerebbero il campo "to". Non dice che la casella esiste: dice che la richiesta non e'' nemmeno spedibile.';

-- 2. IL LOTTO NON SI PORTA DIETRO UN INDIRIZZO IMPOSSIBILE -----------
--
-- E' l'ultimo cancello prima di Resend, quindi e' il posto giusto: lo
-- attraversano tutte le campagne, anche le sei gia' preparate che hanno
-- in coda i due indirizzi guasti. La riga esce dalla coda segnata
-- «fallita» CON IL SUO MOTIVO — non sparisce, e chi legge capisce che
-- non e' un rifiuto della casella ma un indirizzo da correggere a mano
-- (dal pannello dei rimbalzi non si correggono: quelli non hanno mai
-- rimbalzato, perche' non sono mai partiti).
create or replace function public.crm_campagna_prendi_lotto(p_campagna uuid, p_n integer)
returns setof crm_campagne_destinatari
language plpgsql
security definer
set search_path = public
as $$
begin
  update crm_campagne_destinatari
     set stato = 'in_coda'
   where campagna_id = p_campagna and stato = 'in_spedizione'
     and ultimo_evento_il < now() - interval '15 minutes';

  -- PRIMA di scegliere, non dopo: scelto e poi scartato vorrebbe dire un
  -- lotto da novantanove e la riga guasta che torna al giro successivo.
  update crm_campagne_destinatari
     set stato = 'fallita',
         errore = 'indirizzo non spedibile: Resend lo rifiuta così com''è scritto (caratteri non ammessi o forma sbagliata). Va corretto sulla scheda del contatto.',
         ultimo_evento = 'scartato prima di partire', ultimo_evento_il = now()
   where campagna_id = p_campagna and stato = 'in_coda'
     and not public.email_spedibile(email);

  return query
  with scelti as (
    select id from crm_campagne_destinatari
     where campagna_id = p_campagna and stato = 'in_coda'
     order by id limit greatest(1, least(coalesce(p_n, 100), 100))
     for update skip locked
  )
  update crm_campagne_destinatari d
     set stato = 'in_spedizione', ultimo_evento = 'preso in carico', ultimo_evento_il = now()
    from scelti where d.id = scelti.id
  returning d.*;
end
$$;

revoke all on function public.crm_campagna_prendi_lotto(uuid, integer) from public, anon, authenticated;
grant execute on function public.crm_campagna_prendi_lotto(uuid, integer) to service_role;

-- 3. GLI AVVISI MESSI DA PARTE SI APPLICANO DA SOLI ------------------
--
-- Appena una riga riceve il suo id di Resend, gli avvisi arrivati prima
-- di lei vengono applicati. Non serve che chi ha scritto l'id si ricordi
-- di farlo: e' il database ad accorgersene.
--
-- E' un trigger DI ISTRUZIONE con la tabella di transizione, non di
-- riga: `crm_campagna_segna_inviate` scrive cento id con un comando solo,
-- e un trigger di riga che aggiorna una riga gia' toccata da quel
-- comando si fa rifiutare da Postgres («tuple to be updated was already
-- modified»). Di istruzione gira a comando finito, e vale uguale per i
-- cento id in blocco e per l'uno-per-uno della versione vecchia.
--
-- E NON PUO' AVERE L'ELENCO DELLE COLONNE: Postgres rifiuta
-- `update of resend_id` insieme a una tabella di transizione («transition
-- tables cannot be specified for triggers with column lists»). Quindi
-- guarda ogni scrittura sulla tabella, e la prima riga della funzione e'
-- l'uscita immediata quando il cassetto e' vuoto — un `exists` su un
-- indice parziale, cioe' niente. Senza quella, ogni avanzamento di stato
-- pagherebbe una scansione per nulla.
--
-- LA RICORSIONE MI HA PRESO AL PRIMO GIRO, e vale la pena scriverlo:
-- `crm_campagna_applica_evento` scrive `ultimo_evento` sulla stessa
-- tabella, quindi riscatta questo trigger; e siccome marcavo l'avviso
-- come applicato DOPO averlo applicato, al rientro era ancora da fare e
-- si rientrava all'infinito — «stack depth limit exceeded». Due
-- accortezze, e la prima da sola basterebbe: **l'avviso si marca prima
-- di applicarlo** (al rientro il filtro `applicato_il is null` non lo
-- vede piu') e una guardia di rientranza chiude la porta a qualunque
-- altro giro che un domani passasse di qui.
create or replace function public.email_orfani_dopo_gli_id()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v record;
begin
  if coalesce(current_setting('app.orfani_in_corso', true), '') = '1' then
    return null;
  end if;
  if not exists (select 1 from email_eventi_orfani where applicato_il is null) then
    return null;
  end if;

  perform set_config('app.orfani_in_corso', '1', true);
  for v in
    select o.id, o.resend_id, o.tipo, o.quando
      from email_eventi_orfani o
     where o.applicato_il is null
       and exists (select 1 from nuove n where n.resend_id = o.resend_id)
     order by o.quando
  loop
    update email_eventi_orfani set applicato_il = now() where id = v.id;
    perform public.crm_campagna_applica_evento(v.resend_id, v.tipo, v.quando, false);
  end loop;
  perform set_config('app.orfani_in_corso', '0', true);
  return null;
end;
$$;

drop trigger if exists email_orfani_al_resend_id on public.crm_campagne_destinatari;
create trigger email_orfani_al_resend_id
  after update on public.crm_campagne_destinatari
  referencing new table as nuove
  for each statement execute function public.email_orfani_dopo_gli_id();

-- LA RETE SOTTO IL TRIGGER. Il trigger prende tutto quello che arriva da
-- adesso; questa funzione prende quello che era gia' nel cassetto, e
-- qualunque avviso la cui riga sia comparsa per un'altra strada. Gira
-- nel lavoro notturno e si puo' premere a mano dalla pagina.
create or replace function public.email_orfani_applica()
returns table (applicati integer, restano integer)
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v record;
  n integer := 0;
begin
  for v in
    select o.id, o.resend_id, o.tipo, o.quando
      from email_eventi_orfani o
     where o.applicato_il is null
       and exists (select 1 from crm_campagne_destinatari d where d.resend_id = o.resend_id)
     order by o.quando
  loop
    -- prima si marca, poi si applica: vedi la trappola scritta sopra
    update email_eventi_orfani set applicato_il = now() where id = v.id;
    perform public.crm_campagna_applica_evento(v.resend_id, v.tipo, v.quando, false);
    n := n + 1;
  end loop;
  return query select n, (select count(*)::int from email_eventi_orfani where applicato_il is null);
end;
$$;

revoke all on function public.email_orfani_applica() from public, anon;
grant execute on function public.email_orfani_applica() to authenticated, service_role;

comment on function public.email_orfani_applica() is
  'Applica gli avvisi di Resend messi da parte la cui riga adesso esiste. Torna quanti ne ha applicati e quanti restano: quelli che restano sono avvisi di mail che non appartengono a nessuna campagna.';

-- 4. LA VERITA' IN UN POSTO SOLO -------------------------------------
--
-- Quattro esiti, e il quarto e' quello che mancava. «Non lo sappiamo»
-- non e' un guasto e non e' un no: e' una mail partita di cui l'esito
-- non ci e' tornato. Tenerla fra le «spedite» fa leggere una campagna
-- meglio di com'e' andata; chiamarla «non arrivata» la fa leggere
-- peggio. Si dice com'e'.
--
-- L'ora di attesa non e' prudenza: Resend consegna e incassa i rimbalzi
-- in meno di un secondo, e il riallineamento gira ogni ora. Sotto
-- quella soglia una mail senza esito e' semplicemente in viaggio.
create or replace view public.v_email_consegne
with (security_invoker = true) as
select
  c.id                                                                   as campagna_id,
  count(d.id)                                                            as destinatari,
  count(d.id) filter (where d.stato in ('consegnata','aperta'))           as consegnate,
  count(d.id) filter (where d.stato = 'aperta')                          as aperte,
  count(d.id) filter (where d.stato in ('rimbalzata','segnalata'))        as non_arrivate,
  count(d.id) filter (where d.stato = 'fallita')                         as mai_partite,
  count(d.id) filter (where d.stato in ('in_coda','in_spedizione'))       as in_coda,
  count(d.id) filter (where d.stato = 'inviata'
                        and d.ultimo_evento_il > now() - interval '1 hour') as in_viaggio,
  count(d.id) filter (where d.stato = 'inviata'
                        and d.ultimo_evento_il <= now() - interval '1 hour') as non_lo_sappiamo,
  max(d.ultimo_evento_il) filter (where d.stato in
      ('consegnata','aperta','rimbalzata','segnalata'))                   as ultimo_esito_il
from crm_campagne c
left join crm_campagne_destinatari d on d.campagna_id = c.id
group by c.id;

comment on view public.v_email_consegne is
  'Per ogni campagna: consegnate, non arrivate, mai partite, in coda, in viaggio (partite da meno di un''ora) e NON LO SAPPIAMO (partite da piu'' di un''ora senza esito). I sei numeri sommano i destinatari: una campagna che non torna con i suoi pezzi non si sa piu'' leggere.';

revoke all on public.v_email_consegne from anon;
grant select on public.v_email_consegne to authenticated;

-- E LA SALUTE DEL MECCANISMO, che e' l'altra meta' del «dire il vero»:
-- un numero giusto scritto da un meccanismo fermo e' un numero vecchio.
create or replace view public.v_email_consegne_salute
with (security_invoker = true) as
select
  (select count(*) from email_eventi_orfani o
    where o.applicato_il is null
      and exists (select 1 from crm_campagne_destinatari d where d.resend_id = o.resend_id))
                                                                as avvisi_da_applicare,
  (select count(*) from email_eventi_orfani where applicato_il is null)
                                                                as avvisi_in_cassetto,
  (select count(*) from crm_campagne_destinatari
     where stato = 'inviata' and ultimo_evento_il <= now() - interval '1 hour')
                                                                as senza_esito_da_oltre_un_ora,
  (select max(ultimo_evento_il) from crm_campagne_destinatari
     where stato in ('consegnata','aperta','rimbalzata','segnalata'))
                                                                as ultimo_esito_ricevuto_il,
  (select count(*) from crm_campagne_destinatari
     where stato = 'in_coda' and not public.email_spedibile(email))
                                                                as in_coda_non_spedibili;

revoke all on public.v_email_consegne_salute from anon;
grant select on public.v_email_consegne_salute to authenticated;

-- 5. LA RIPARAZIONE DI OGGI ------------------------------------------
--
-- a) le novantanove innocenti del lotto rifiutato tornano in coda. Non
--    e' un ripensamento: il 422 parlava di UN indirizzo, e tenerle
--    «fallite» vorrebbe dire dichiarare irraggiungibili novantanove
--    persone per colpa di una centesima.
update crm_campagne_destinatari
   set stato = 'in_coda', errore = null,
       ultimo_evento = 'rimessa in coda: il lotto era caduto per un altro indirizzo',
       ultimo_evento_il = now()
 where stato = 'fallita'
   and ultimo_evento = 'rifiuto lotto'
   and errore like '%non-ASCII%'
   and public.email_spedibile(email);

-- b) e quello che ha fatto cadere il lotto resta fuori, col suo perche'
update crm_campagne_destinatari
   set errore = 'indirizzo non spedibile: Resend lo rifiuta così com''è scritto (caratteri non ammessi). È questo che ha fatto rifiutare il lotto.',
       ultimo_evento = 'scartato prima di partire', ultimo_evento_il = now()
 where stato = 'fallita' and not public.email_spedibile(email);

-- c) gli avvisi che erano nel cassetto
do $$
declare r record;
begin
  select * into r from public.email_orfani_applica();
  raise notice 'avvisi applicati: %, restano: %', r.applicati, r.restano;
end $$;

-- ROLLBACK
--   drop trigger if exists email_orfani_al_resend_id on public.crm_campagne_destinatari;
--   drop function if exists public.email_orfani_dopo_gli_id();
--   drop function if exists public.email_orfani_applica();
--   drop view if exists public.v_email_consegne_salute;
--   drop view if exists public.v_email_consegne;
--   -- `crm_campagna_prendi_lotto` torna alla versione del 31/10 (senza lo
--   -- scarto degli indirizzi non spedibili): da quel momento un solo
--   -- indirizzo con un accento torna a far cadere cento mail per volta.
--   drop function if exists public.email_spedibile(text);
-- Tornare indietro NON disfa la riparazione: le novantanove rimesse in
-- coda restano in coda (e vanno spedite), e gli avvisi applicati restano
-- applicati. Si perde il meccanismo, non i dati.
