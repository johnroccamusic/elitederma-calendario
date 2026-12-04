-- LO STATO DEL VIAGGIO DI UN CORSO SI CALCOLA, NON SI SALVA. 04/12/2026.
--
-- Il titolare: «lo stato del viaggio di un corso e' salvato in piu' punti
-- che non coincidono, e chi legge i dati dal database vede informazioni
-- sbagliate».
--
-- MISURATO PRIMA DI TOCCARE NIENTE, e la misura ribalta il sospetto:
--
--   corsi_date .................. 140 righe
--     viaggio_stato valorizzato ....... 140   <-- la colonna VIVA
--     viaggio_prenotato = true ........   7
--     viaggio_file con dentro qualcosa   30
--     viaggio_assistente_prenotato ....   0
--     viaggio_assistente_file .........   0
--   corsi_date_docenti ........... 26 righe
--     viaggio_stato valorizzato .......  26
--     viaggio_prenotato = true ........   0
--     viaggio_file con dentro qualcosa    2
--
-- La schermata del corso scrive `viaggio_stato` e `viaggio_file` — sulla
-- riga del master in `corsi_date`, su quella degli altri in
-- `corsi_date_docenti` — e NON scrive `viaggio_prenotato`: in tutto il
-- codice non c'e' un punto che lo tocchi. Quindi quel booleano e'
-- congelato a un'interfaccia che non esiste piu', e dei sette che
-- dicono «true» SEI hanno `viaggio_stato = 'non_occorre'`: si
-- contraddicono da soli. Le colonne dell'assistente sono vuote da
-- sempre.
--
-- NON C'E' NIENTE DA SPOSTARE, ed e' il risultato di una misura e non
-- una comodita': nelle colonne deprecate non ci sono file (zero), non
-- ci sono note (zero) e l'hotel non le ha mai usate (sta in
-- `alloggio_id` e `costo_hotel`, che non si toccano). L'unica cosa che
-- contengono sono sette booleani smentiti dalla colonna che lo staff
-- aggiorna ogni giorno.

-- 1. I PARTECIPANTI, in un elenco solo.
--
-- Il master e' il corso stesso — la schermata disegna la sua riga dalla
-- riga di `corsi_date` — e gli altri sono le righe di
-- `corsi_date_docenti`. Da qui in poi «partecipante» vuol dire una riga
-- di questa vista, e il viaggio e' sempre di UNA PERSONA: era questo che
-- mancava, e per questo lo stato del corso non poteva che divergere.
create or replace view public.v_viaggio_partecipanti as
  select cd.id                                            as corso_data_id,
         'corsi_date'::text                               as origine,
         cd.id                                            as riga_id,
         'master'::text                                   as ruolo,
         cd.master_id                                     as persona_id,
         -- la schermata, davanti a un valore mancante, mostra «da
         -- prenotare» (`VIAGGIO_STATI[stato || "no"]`): qui vale la
         -- stessa cosa, o il calcolo direbbe una cosa e il pallino
         -- un'altra
         coalesce(nullif(cd.viaggio_stato, ''), 'no')     as viaggio_stato,
         coalesce(array_length(cd.viaggio_file, 1), 0)    as quanti_file,
         cd.note_viaggio                                  as note_viaggio
    from public.corsi_date cd
  union all
  select d.corso_data_id,
         'corsi_date_docenti'::text,
         d.id,
         d.tipo,
         d.persona_id,
         coalesce(nullif(d.viaggio_stato, ''), 'no'),
         coalesce(array_length(d.viaggio_file, 1), 0),
         d.note_viaggio
    from public.corsi_date_docenti d;

-- 2. LO STATO DEL CORSO, calcolato.
--
--   non_occorre  = a nessuno serve il viaggio (tutti «in sede»)
--   completo     = a qualcuno serve, e tutti quelli a cui serve l'hanno
--                  prenotato
--   da_prenotare = ne manca almeno uno
--
-- «Non occorre» e «completo» NON si fondono in un verde solo: un corso
-- dove nessuno viaggia e un corso dove tutti i biglietti sono stati
-- comprati sono due fatti diversi, e chi deve comprare i biglietti deve
-- poterli distinguere.
create or replace view public.v_viaggio_corsi as
  select p.corso_data_id,
         count(*)                                                 as partecipanti,
         count(*) filter (where p.viaggio_stato <> 'non_occorre')  as in_viaggio,
         count(*) filter (where p.viaggio_stato = 'si')            as prenotati,
         count(*) filter (where p.viaggio_stato = 'no')            as da_prenotare,
         coalesce(sum(p.quanti_file), 0)                           as file_caricati,
         case
           when count(*) filter (where p.viaggio_stato <> 'non_occorre') = 0 then 'non_occorre'
           when count(*) filter (where p.viaggio_stato = 'no') = 0 then 'completo'
           else 'da_prenotare'
         end                                                       as stato_viaggio
    from public.v_viaggio_partecipanti p
   group by p.corso_data_id;

alter view public.v_viaggio_partecipanti set (security_invoker = on);
alter view public.v_viaggio_corsi set (security_invoker = on);
revoke all on public.v_viaggio_partecipanti from anon;
revoke all on public.v_viaggio_corsi from anon;
grant select on public.v_viaggio_partecipanti to authenticated;
grant select on public.v_viaggio_corsi to authenticated;

-- 3. LE COLONNE DOPPIE RESTANO, DEPRECATE E NON PIU' SCRITTE.
--
-- Non si cancellano: sette righe di `viaggio_prenotato` sono la traccia
-- di com'era prima, e una colonna tolta non si rilegge piu'. Ma un
-- commento che dice «non guardarmi» e' l'unica difesa contro chi,
-- aprendo la tabella fra sei mesi, ci ragiona sopra — e in questo
-- progetto una colonna che sembra viva e non lo e' ha gia' fatto danni.
comment on column public.corsi_date.viaggio_prenotato is
  'DEPRECATA dal 04/12/2026 e non piu scritta da nessuno. Lo stato del viaggio del MASTER e corsi_date.viaggio_stato; quello del CORSO si legge da v_viaggio_corsi.stato_viaggio. I 7 true rimasti sono di una interfaccia che non esiste piu e sei di loro contraddicono viaggio_stato.';
comment on column public.corsi_date.viaggio_assistente_prenotato is
  'DEPRECATA dal 04/12/2026, mai scritta: 0 righe valorizzate. Il viaggio di un assistente sta sulla SUA riga in corsi_date_docenti.';
comment on column public.corsi_date.viaggio_assistente_file is
  'DEPRECATA dal 04/12/2026, mai scritta: 0 righe valorizzate. I biglietti di un assistente stanno sulla SUA riga in corsi_date_docenti.viaggio_file.';
comment on column public.corsi_date_docenti.viaggio_prenotato is
  'DEPRECATA dal 04/12/2026 e non piu scritta: 0 righe valorizzate. Vale viaggio_stato sulla stessa riga.';
comment on column public.corsi_date.viaggio_stato is
  'Il viaggio DEL MASTER: si | no | non_occorre. La scrive la schermata del corso. Lo stato del corso intero NON sta qui: si calcola da v_viaggio_corsi.';
comment on column public.corsi_date_docenti.viaggio_stato is
  'Il viaggio di QUESTO partecipante: si | no | non_occorre. La scrive la schermata del corso.';

-- 4. `biglietti_vista` non legge piu' le colonne deprecate.
--
-- E' la funzione della rotta pubblica `?biglietti=`, TOLTA il
-- 31/10/2026 e revocata a tutti: non la chiama nessuno. Si aggiorna
-- lo stesso, perche' era l'ultimo punto del database che nominava
-- `viaggio_assistente_file` — e un lettore dimenticato di una colonna
-- deprecata e' il modo in cui quella colonna torna viva.
drop function if exists public.biglietti_vista(text);

-- ROLLBACK
-- drop view if exists public.v_viaggio_corsi;
-- drop view if exists public.v_viaggio_partecipanti;
--   e i commenti tornano a dire quello che dicevano (niente).
--   e `biglietti_vista` si ricrea identica dalla migrazione
--   20260917010000, dove sta per intero.
--   ATTENZIONE: tornando indietro lo stato del viaggio del corso non ha
--   piu' nessuna fonte, perche' le colonne deprecate restano quello che
--   sono — ferme a prima e in contraddizione con la schermata.
