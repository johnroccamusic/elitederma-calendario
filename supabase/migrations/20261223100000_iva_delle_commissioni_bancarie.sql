-- UNA COMMISSIONE BANCARIA E' ESENTE: NIENTE IVA A CREDITO (23/12/2026)
--
-- Seguito del 22/12. Le commissioni dei bonifici erano state ricatalogate in
-- «Servizi bancari e finanziari», ma l'IVA era stata lasciata com'era —
-- ereditata dal beneficiario insieme al resto — e segnalata al titolare, che
-- il 23/12 ha chiesto di correggerla.
--
-- Tredici righe su settantacinque portavano un'aliquota: undici con
-- imponibile 0,82 + 22% = 1,00 e due con 0,63 + 22% = 0,77. In tutto
-- 2,26 € di IVA a credito che non esiste: una commissione bancaria e'
-- esente (art. 10 DPR 633/72).
--
-- IL TOTALE NON SI TOCCA, ed e' la regola di questo progetto: quello e' il
-- denaro uscito dal conto, e l'estratto conto non si riscrive. Si toglie
-- l'aliquota e l'imponibile sale al totale, che e' la forma di
-- un'operazione esente. Conseguenza voluta: il costo netto di quelle righe
-- cresce di 2,26 € in tutto, perche' quell'IVA non si recupera.
--
-- La fotografia di prima sta in _backup_iva_commissioni_20261223, e il
-- rollback legge da lei.

create table if not exists public._backup_iva_commissioni_20261223 (
  spesa_id uuid primary key,
  imponibile numeric,
  iva_percentuale numeric
);
alter table public._backup_iva_commissioni_20261223 enable row level security;
drop policy if exists "staff" on public._backup_iva_commissioni_20261223;
create policy "staff" on public._backup_iva_commissioni_20261223 for all to authenticated using (true) with check (true);
revoke all on public._backup_iva_commissioni_20261223 from anon;

do $$
declare v_quante int;
begin
  create temp table comm on commit drop as
  select s.id
    from public.spese s
    join public._backup_commissioni_bonifico_20261222 b on b.spesa_id = s.id
   where coalesce(s.iva_percentuale, 0) <> 0;

  insert into public._backup_iva_commissioni_20261223 (spesa_id, imponibile, iva_percentuale)
  select s.id, s.imponibile, s.iva_percentuale
    from public.spese s where s.id in (select id from comm)
  on conflict (spesa_id) do nothing;

  update public.spese set imponibile = totale, iva_percentuale = 0
   where id in (select id from comm);
  get diagnostics v_quante = row_count;
  raise notice 'commissioni senza IVA: %', v_quante;
end $$;

-- ROLLBACK
--   update public.spese s
--      set imponibile = b.imponibile, iva_percentuale = b.iva_percentuale
--     from public._backup_iva_commissioni_20261223 b
--    where b.spesa_id = s.id;
--   drop table public._backup_iva_commissioni_20261223;
--   (e tornando indietro si rimettono 2,26 € di IVA a credito che non esiste)
