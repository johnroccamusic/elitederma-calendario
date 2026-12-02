-- IL CODICE DI UN RIVENDITORE NON HA UNO SCONTO FISSO: SEGUE I SUOI
-- SCAGLIONI. 02/12/2026.
--
-- Il titolare, mandando la tabella dei riassortimenti del regolamento:
-- «sugli sconti dobbiamo far capire al sistema che si tratta di un
-- rivenditore che a differenza degli altri non ha sconto fisso ma se fa
-- dei minimi d'ordine piu' bassi l'app deve seguire la tabella dei
-- riassortimenti». E: «quindi quando vado a creare un codice devo dire
-- se e' di un rivenditore che segue i suoi scaglioni».
--
-- COSA CAMBIA, in una riga: un coupon normale porta UNA percentuale e
-- quella vale sempre; il codice di un rivenditore porta UN LIVELLO, e la
-- percentuale la decide il valore dell'ordine secondo la tabella dei
-- riassortimenti — che non e' una tabella ma i cinque
-- `riassortimento_minimo_eur` dei livelli (vedi `livelloPerImporto` in
-- src/rivenditori/regole.js). Una Professional che ordina 300 € prende
-- il 30%; la stessa che ne ordina 180 prende il 20%; sotto 100 € niente.
--
-- UNA COLONNA SOLA, E PORTA IL LIVELLO E NON LA PERCENTUALE. La
-- percentuale di un livello e' `frazione x tetto_sconto_pct`, e tutte e
-- due si cambiano dalla pagina dei listini: scriverla qui vorrebbe dire
-- una seconda dichiarazione della stessa cosa, che il giorno in cui
-- qualcuno muove il tetto si contraddice con la prima.
--
-- `valore` resta scritto e resta vero: e' la percentuale NOMINALE del
-- livello, cioe' il tetto di quel codice — quello che la tabella del
-- regolamento chiama «massima». Lo leggono la pastiglia del banco, il
-- controllo del tetto e il coupon di WooCommerce, e lasciarlo vuoto
-- vorrebbe dire romperli tutti e tre.
--
-- ROLLBACK (toglie la colonna; i codici tornano a scontare la loro
-- percentuale fissa, cioe' il massimo del livello su qualunque importo —
-- quindi prima di tornare indietro vanno guardati i codici che la
-- portano):
--   alter table public.coupon drop constraint if exists coupon_rivenditore_non_si_forza;
--   alter table public.coupon drop constraint if exists coupon_rivenditore_livello_fkey;
--   alter table public.coupon drop column if exists rivenditore_livello;

alter table public.coupon
  add column if not exists rivenditore_livello text;

comment on column public.coupon.rivenditore_livello is
  'Codice del livello rivenditori (rivenditori_livelli.codice) quando questo e'' il codice di un rivenditore: la percentuale non e'' fissa, la decide la fascia di riassortimento del valore dell''ordine. NULL su ogni altro codice.';

-- IL LIVELLO DEVE ESISTERE DAVVERO. Scritto a mano «profesional», il
-- codice non troverebbe nessuna fascia e sconterebbe ZERO in silenzio:
-- al banco si legge «codice valido» e il cliente paga pieno.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.coupon'::regclass and conname = 'coupon_rivenditore_livello_fkey'
  ) then
    alter table public.coupon
      add constraint coupon_rivenditore_livello_fkey
      foreign key (rivenditore_livello) references public.rivenditori_livelli (codice)
      on update cascade on delete restrict;
  end if;
end $$;

-- E NON SI FORZA. Forzare vuol dire scontare piatto contro il listino;
-- un codice di rivenditore esiste proprio per seguirlo scaglione per
-- scaglione. Le due cose insieme non vogliono dire niente, e messe sulla
-- stessa riga vincerebbe a caso quella che un ramo del codice guarda per
-- prima.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.coupon'::regclass and conname = 'coupon_rivenditore_non_si_forza'
  ) then
    alter table public.coupon
      add constraint coupon_rivenditore_non_si_forza
      check (rivenditore_livello is null or coalesce(forzato, false) = false);
  end if;
end $$;
