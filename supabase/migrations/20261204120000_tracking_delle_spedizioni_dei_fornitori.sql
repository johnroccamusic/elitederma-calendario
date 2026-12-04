-- IL TRACKING DELLE SPEDIZIONI DEI FORNITORI. 04/12/2026.
--
-- Chiesto dal titolare: «nella sezione riordini aggiungi il tracking
-- delle spedizioni dei fornitori». Finora di un ordine si sapeva solo
-- QUANDO era stato fatto: dodici righe erano ferme su «ordinato», la
-- piu' vecchia dal 9 ottobre, e per sapere dove fosse la merce bisognava
-- chiamare il fornitore.
--
-- TUTTI E QUATTRO I CAMPI SONO FACOLTATIVI, ed e' il patto: i 184
-- riordini gia' in archivio restano validi con le colonne vuote, e un
-- ordine che si fa per telefono senza corriere si segna come prima.
alter table public.riordini_in_corso
  add column if not exists corriere         text,
  add column if not exists tracking_numero  text,
  add column if not exists tracking_url     text,
  add column if not exists arrivo_previsto  date;

comment on column public.riordini_in_corso.corriere is
  'Il corriere della spedizione del fornitore. Facoltativo.';
comment on column public.riordini_in_corso.tracking_numero is
  'Il numero di spedizione. Facoltativo: senza, la riga mostra il solo corriere.';
comment on column public.riordini_in_corso.tracking_url is
  'L''indirizzo dove si segue la spedizione. Se c''e, in elenco il numero diventa un link.';
comment on column public.riordini_in_corso.arrivo_previsto is
  'Quando il fornitore ha detto che arriva. Un ordine ancora «ordinato» con questa data passata e IN RITARDO, e l''elenco lo segna in rosso.';

-- QUELLI IN RITARDO SI CONTANO DAL DATABASE, non riga per riga nel
-- browser: la stessa regola la legge l'elenco e la leggera' chiunque
-- altro, e due idee di «in ritardo» direbbero due numeri sulla stessa
-- merce.
create or replace view public.v_riordini_in_ritardo as
  select r.*,
         (current_date - r.arrivo_previsto) as giorni_di_ritardo
    from public.riordini_in_corso r
   where r.stato = 'ordinato'
     and r.arrivo_previsto is not null
     and r.arrivo_previsto < current_date;

alter view public.v_riordini_in_ritardo set (security_invoker = on);
revoke all on public.v_riordini_in_ritardo from anon;
grant select on public.v_riordini_in_ritardo to authenticated;

-- ROLLBACK
-- drop view if exists public.v_riordini_in_ritardo;
-- alter table public.riordini_in_corso
--   drop column if exists corriere,
--   drop column if exists tracking_numero,
--   drop column if exists tracking_url,
--   drop column if exists arrivo_previsto;
--   ATTENZIONE: tornando indietro si perdono i numeri di spedizione gia
--   scritti, e di quegli ordini resta solo la data in cui sono stati fatti.
