-- IL TEST DI SISTEMA GUARDA I DUE REPARTI (02/12/2026)
--
-- Seguito di 20261202200000. La corrispondenza fra le categorie del sito
-- e i dodici reparti adesso sta in DUE posti: dentro `v_prezzi_listini`
-- (dov'era) e nella funzione `listino_blocco_ordine` (che usa il listino
-- acquisti). Rifare la prima per spostare un CASE sarebbe un rischio
-- senza guadagno — e' la vista che decide anche i punti delle master e
-- le provvigioni — quindi la copia resta.
--
-- UNA COPIA SI TIENE ONESTA CON UN CONTROLLO, non con la buona volonta':
-- il giorno che qualcuno aggiunge una categoria al sito e la mappa in un
-- posto solo, lo stesso prodotto finisce in due scaffali diversi secondo
-- chi lo guarda — e non se ne accorge nessuno, perche' i due listini si
-- aprono in due momenti diversi. Questo controllo lo dice la notte
-- stessa.
--
-- E' un controllo «rotto» e non «guarda»: non c'e' nessun caso in cui
-- sia normale che due mappe della stessa cosa dicano cose diverse.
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
  if position('26. I DUE REPARTI' in def) > 0 then
    raise notice 'gia innestato, non faccio niente'; return;
  end if;

  quante := (length(def) - length(replace(def, ancora, ''))) / length(ancora);
  if quante <> 1 then
    raise exception 'l''ancora compare % volte: non innesto alla cieca', quante;
  end if;

  blocco := $innesto$
  -- 26. I DUE REPARTI DICONO LA STESSA COSA
  select count(*)::int into n
    from v_prezzi_listini v
    join v_listino_acquisti a on a.id = v.id
   where v.blocco_ordine is distinct from a.blocco_ordine
     and a.blocco_ordine <> 13;
  return query select 'Magazzino', 'Il listino vendita e quello acquisti mettono i prodotti nello stesso reparto',
    case when n = 0 then 'ok' else 'rotto' end, n::text || ' prodotti in due reparti diversi', 'zero',
    '02/12/2026: la corrispondenza fra le categorie del sito e i dodici reparti sta in due posti — dentro v_prezzi_listini e nella funzione listino_blocco_ordine, che usa il listino acquisti. Rifare la prima per spostare un CASE sarebbe un rischio senza guadagno, quindi la copia resta e la tiene onesta questo controllo: se qualcuno aggiunge una categoria al sito e la mappa in un posto solo, lo stesso prodotto finisce in due scaffali diversi secondo chi lo guarda. Il reparto 13 (MATERIALI FUORI CATALOGO) resta fuori dal confronto apposta: esiste solo nel listino acquisti',
    'Allinea la funzione listino_blocco_ordine e il CASE dentro v_prezzi_listini: devono elencare le stesse categorie.';
$innesto$;

  execute replace(def, ancora, blocco || ancora);
  raise notice 'innestato il controllo 26';
end $esterno$;
