-- LA COMMISSIONE DI UN BONIFICO NON E' UNA SPESA DEL BENEFICIARIO
-- (22/12/2026)
--
-- La banca addebita la commissione con una riga separata che porta la
-- STESSA descrizione del bonifico, beneficiario compreso. L'app cataloga
-- una spesa nuova ereditando dall'ultima dello stesso fornitore, quindi
-- leggeva «BONIFICO A FAVORE DI MT.DERM · 0,77 €» e le dava la categoria
-- dei dermografi.
--
-- Misurato: 77 commissioni, 74,47 €, 75 collegate a una spesa. Di quelle,
-- 39 catalogate altrove — 9 fra i compensi master (dove entrano nel costo
-- di una classe), 8 nel costo del venduto (dove toccano i margini), e il
-- resto sparso in nove categorie.
--
-- COME SI RICONOSCONO: stesso NUMERO DI OPERAZIONE (NOP) del bonifico che
-- accompagnano, importo piu' piccolo. Non l'importo: fino al 16/11 erano
-- 1,00 €, dal 18/11 sono 0,77 €. Verificato su tutto l'archivio: nessuna
-- coppia con lo stesso NOP e' qualcosa di diverso da bonifico+commissione.
--
-- IL FORNITORE SI STACCA, e non e' un di piu': se la commissione restasse
-- del beneficiario sarebbe lei «l'ultima spesa di MT.DERM», e la prossima
-- fattura vera di MT.DERM erediterebbe «Servizi bancari» da lei — lo
-- stesso guasto all'incontrario. Il nome resta nella descrizione.
--
-- L'IVA NON SI TOCCA. Tredici di queste righe portano un'aliquota diversa
-- da zero, ereditata dal beneficiario; una commissione bancaria e' esente.
-- Ma in questo progetto una cifra registrata resta intatta: si segnala e
-- la corregge una persona, voce per voce.
--
-- La regola nell'app sta in src/spese/commissione-bonifico.js: da oggi una
-- commissione nasce gia' catalogata e senza fornitore.

-- la fotografia di prima, perche' il rollback legga da lei e non a memoria
create table if not exists public._backup_commissioni_bonifico_20261222 (
  spesa_id uuid primary key,
  categoria_id text,
  sottocategoria_id text,
  fornitore_id uuid
);
alter table public._backup_commissioni_bonifico_20261222 enable row level security;
drop policy if exists "staff" on public._backup_commissioni_bonifico_20261222;
create policy "staff" on public._backup_commissioni_bonifico_20261222 for all to authenticated using (true) with check (true);
revoke all on public._backup_commissioni_bonifico_20261222 from anon;

do $$
declare v_cat text; v_sot text; v_quante int;
begin
  select id into v_cat from costi_categorie where nome = 'Servizi bancari e finanziari';
  select sc.id into v_sot from costi_sottocategorie sc
    join costi_categorie c on c.id = sc.categoria_id
   where c.nome = 'Servizi bancari e finanziari' and sc.nome = 'Canoni servizi Bancari';
  if v_cat is null or v_sot is null then
    raise exception 'la categoria «Servizi bancari e finanziari» o la sua sottocategoria non ci sono: non tocco niente';
  end if;

  create temp table commissioni on commit drop as
  with nop as (
    select id, importo, collegato_id,
           substring(coalesce(descrizione, causale, '') from 'NOP ([0-9]+)') as n
      from public.movimenti_banca
     where coalesce(descrizione, causale, '') ilike 'BONIFICO DA VOI DISPOSTO%'
  )
  select distinct a.collegato_id as spesa_id
    from nop a
   where a.collegato_id is not null
     and exists (select 1 from nop b
                  where b.n = a.n and b.id <> a.id
                    and abs(b.importo) > abs(a.importo));

  insert into public._backup_commissioni_bonifico_20261222 (spesa_id, categoria_id, sottocategoria_id, fornitore_id)
  select s.id, s.categoria_id, s.sottocategoria_id, s.fornitore_id
    from public.spese s where s.id in (select spesa_id from commissioni)
  on conflict (spesa_id) do nothing;

  update public.spese
     set categoria_id = v_cat, sottocategoria_id = v_sot, fornitore_id = null
   where id in (select spesa_id from commissioni);
  get diagnostics v_quante = row_count;
  raise notice 'commissioni di bonifico ricatalogate: %', v_quante;
end $$;

-- ROLLBACK
--   update public.spese s
--      set categoria_id = b.categoria_id, sottocategoria_id = b.sottocategoria_id, fornitore_id = b.fornitore_id
--     from public._backup_commissioni_bonifico_20261222 b
--    where b.spesa_id = s.id;
--   drop table public._backup_commissioni_bonifico_20261222;
--   (e tornando indietro 39 commissioni tornano nei compensi master, nel
--    costo del venduto e in altre nove categorie che non sono loro)
