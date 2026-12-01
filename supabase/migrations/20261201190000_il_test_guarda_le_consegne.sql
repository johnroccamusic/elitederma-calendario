-- IL TEST DI SISTEMA GUARDA ANCHE LE CONSEGNE (01/12/2026)
--
-- Seguito di 20261201170000. I due meccanismi che tengono in pari gli
-- esiti delle mail — il trigger che applica gli avvisi messi da parte e
-- il riallineamento orario — possono fermarsi senza dire niente, ed e'
-- esattamente cosi' che sono rimasti fermi: il cassetto degli avvisi si
-- riempiva da giorni e il solo modo di accorgersene era andarlo a
-- guardare. Un sorvegliante che non c'e' e tutto a posto si somigliano
-- troppo.
--
-- Due controlli, con le stesse soglie del referto:
--   24. nessun avviso di Resend resta da applicare        (rotto se > 0)
--   25. di ogni mail spedita si sa com'e' finita          (guarda <= 20)
--
-- SI INNESTA SULLA FUNZIONE VIVA e non la si riscrive: `test_di_sistema`
-- e' 16 KB di controlli scritti nel tempo, e ricopiarli a mano per
-- aggiungerne due vorrebbe dire rischiare un carattere su ventitre'
-- controlli che funzionano. L'ancora e' `return; end;` — struttura, non
-- prosa: il 25/11 il controllo sui commenti della funzione e' scattato
-- proprio perche' i commenti in produzione non coincidevano col file.
-- E se l'ancora comparisse piu' di una volta non si innesta niente.
do $esterno$
declare
  def text;
  ancora text := E'\n  return;\nend;';
  blocco text;
  quante int;
begin
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'test_di_sistema';
  if def is null then raise exception 'test_di_sistema non esiste: non tocco niente'; end if;
  if position('24. GLI AVVISI DI CONSEGNA' in def) > 0 then
    raise notice 'gia innestato, non faccio niente'; return;
  end if;

  quante := (length(def) - length(replace(def, ancora, ''))) / length(ancora);
  if quante <> 1 then
    raise exception 'l''ancora compare % volte: non innesto alla cieca', quante;
  end if;

  blocco := $innesto$
  -- 24. GLI AVVISI DI CONSEGNA NON RESTANO IN UN CASSETTO
  select count(*)::int into n from email_eventi_orfani o
   where o.applicato_il is null
     and exists (select 1 from crm_campagne_destinatari d where d.resend_id = o.resend_id);
  return query select 'Email', 'Nessun avviso di Resend resta da applicare',
    case when n = 0 then 'ok' else 'rotto' end, n::text || ' avvisi', 'zero',
    '01/12/2026: 93 avvisi di consegna e di rimbalzo erano in questo cassetto e non li applicava nessuno. Il webhook li metteva da parte (giusto) e ad applicarli era una funzione che chiama solo crm-campagna-invia, in produzione ferma alla v2 del 31/10. Fra quei 93 c''erano 8 RIMBALZI: otto indirizzi morti che sarebbero rientrati nella campagna dopo. Adesso li applica un trigger, quindi se questo numero torna a salire vuol dire che il trigger non c''e'' piu''',
    'Premi «Rimetti in pari gli stati» nella campagna, oppure esegui select * from email_orfani_applica();';

  -- 25. NESSUNA MAIL RESTA SENZA ESITO
  select count(*)::int into n from crm_campagne_destinatari
   where stato = 'inviata' and ultimo_evento_il <= now() - interval '6 hours';
  return query select 'Email', 'Di ogni mail spedita si sa com''e'' finita',
    case when n = 0 then 'ok' when n <= 20 then 'guarda' else 'rotto' end, n::text || ' senza esito', 'zero',
    '01/12/2026: 150 righe del 24/11 erano ferme su «spedita» da sette giorni, e la prima controllata a mano su Resend risultava CONSEGNATA. Una riga senza esito non dice che la mail non sia arrivata: dice che non lo sappiamo, e va saputo. Il riallineamento orario esiste ma gira a vuoto finche'' manca il secret RESEND_API_KEY_LETTURA (la chiave che spedisce non sa leggere: risponde 401)',
    'Serve una chiave Resend «Full access» nei secret di Supabase come RESEND_API_KEY_LETTURA: da li'' il cron campagne-stati-in-pari rimette in pari da solo, ogni ora.';
$innesto$;

  execute replace(def, ancora, blocco || ancora);
  raise notice 'innestati i due controlli';
end $esterno$;

-- ROLLBACK: si toglie innestando al contrario, cioe' rieseguendo la
-- definizione senza quel blocco. Non tocca nessun dato: il test legge e
-- basta (una prova pretende che nel suo corpo non ci sia nessun update).
