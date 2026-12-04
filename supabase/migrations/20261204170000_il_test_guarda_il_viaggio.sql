-- IL TEST DI SISTEMA GUARDA IL VIAGGIO (04/12/2026)
--
-- Seguito di 20261204160000. Lo stato del viaggio di un corso adesso si
-- CALCOLA dai partecipanti (`v_viaggio_corsi`), e le colonne che lo
-- salvavano — `corsi_date.viaggio_prenotato`, le due
-- `viaggio_assistente_*`, `corsi_date_docenti.viaggio_prenotato` —
-- restano deprecate e non si scrivono piu'.
--
-- QUESTO CONTROLLO ESISTE PERCHE' «NON SI SCRIVONO PIU'» E' UNA
-- PROMESSA, non un fatto che il database faccia rispettare. Nel repo
-- c'e' una prova che rilegge src/App.jsx, ma un domani a scrivere quelle
-- colonne potrebbe essere una edge function, uno script, una query a
-- mano — e nessuna prova del banco lo vedrebbe. Il numero lo vede.
--
-- Due misure, e due esiti diversi:
--
--   le colonne dell'ASSISTENTE sono vuote da sempre (zero righe), e
--   nessuno deve scriverle mai: una riga li' dentro e' ROTTO;
--
--   `viaggio_prenotato` ha SETTE true congelati a prima del 04/12/2026,
--   sei dei quali contraddicono `viaggio_stato`. Non si cancellano —
--   sono la traccia di com'era — quindi il controllo guarda che non
--   CRESCANO: oltre sette vuol dire che qualcuno ha ricominciato a
--   scriverle, ed e' da guardare.
--
-- ROLLBACK: si toglie innestando al contrario, cioe' rieseguendo la
-- definizione senza questo blocco. Non tocca nessun dato.
do $esterno$
declare
  def text;
  ancora text := E'\n  return;\nend;';
  quante int;
  blocco text;
begin
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'test_di_sistema';
  if def is null then raise exception 'test_di_sistema non esiste: non tocco niente'; end if;
  if position('27. IL VIAGGIO' in def) > 0 then
    raise notice 'gia innestato, non faccio niente'; return;
  end if;

  quante := (length(def) - length(replace(def, ancora, ''))) / length(ancora);
  if quante <> 1 then
    raise exception 'l''ancora compare % volte: non innesto alla cieca', quante;
  end if;

  blocco := $innesto$
  -- 27. IL VIAGGIO NON SI SALVA PIU' IN DUE POSTI
  select (
    (select count(*) from corsi_date where viaggio_assistente_prenotato)
    + (select count(*) from corsi_date where coalesce(array_length(viaggio_assistente_file, 1), 0) > 0)
    + (select count(*) from corsi_date_docenti where viaggio_prenotato)
  )::int into n;
  return query select 'Corsi', 'Le colonne del viaggio deprecate restano vuote',
    case when n = 0 then 'ok' else 'rotto' end, n::text || ' righe scritte dove non si deve', 'zero',
    '04/12/2026: lo stato del viaggio si calcola dai partecipanti (v_viaggio_corsi) e la fonte e viaggio_stato, sulla riga del master in corsi_date e su quella degli altri in corsi_date_docenti. Le colonne viaggio_assistente_prenotato, viaggio_assistente_file e corsi_date_docenti.viaggio_prenotato non sono mai state scritte da nessuno: una riga li dentro vuol dire che qualcosa ha ricominciato a salvare lo stato in un secondo posto, ed e da li che le due verita ricominciano a divergere',
    'Trova chi scrive quelle colonne e fallo smettere: la fonte e viaggio_stato, per partecipante.';

  select count(*)::int into n from corsi_date where viaggio_prenotato;
  return query select 'Corsi', 'viaggio_prenotato non cresce piu',
    case when n <= 7 then 'ok' else 'guarda' end, n::text || ' righe con viaggio_prenotato = true', 'al massimo 7',
    '04/12/2026: sette righe erano gia true prima del cambio, e sei di loro contraddicono viaggio_stato (dicono true su un corso segnato «non occorre»). Non si cancellano perche sono la traccia di com era prima, ma non devono crescere: se crescono, qualcuno ha ricominciato a scrivere la colonna deprecata',
    'Guarda chi ha scritto quelle righe nuove: lo stato del viaggio va scritto solo in viaggio_stato, sulla riga del partecipante.';
$innesto$;

  execute replace(def, ancora, blocco || ancora);
  raise notice 'innestato il controllo 27';
end $esterno$;
