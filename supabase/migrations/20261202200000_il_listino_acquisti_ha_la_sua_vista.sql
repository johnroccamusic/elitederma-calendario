-- IL LISTINO ACQUISTI HA LA SUA VISTA. 02/12/2026.
--
-- Il titolare: «nel listino che stiamo lavorando non vedo i rotoloni,
-- l'olio johnson, cotton fioc. Come mai».
--
-- PERCHE' LEGGEVA IL LISTINO SBAGLIATO. Il listino acquisti nasceva da
-- `v_prezzi_listini`, che e' il listino di VENDITA: la sua regola
-- d'ingresso e' `prezzo_vendita > 0`. Un rotolo lettino, l'olio
-- Johnson's e i cotton fioc si COMPRANO e non si vendono — prezzo di
-- vendita nullo — quindi restavano fuori.
--
-- Misurato prima di toccare niente: i prodotti attivi sono **301**, nel
-- listino di vendita ne entrano **196**, e dei 105 che restano fuori
-- **96 HANNO UN COSTO D'ACQUISTO**. Cioe' mancava quasi un terzo di
-- quello che si compra, ed e' proprio la roba di consumo: quella che si
-- riordina piu' spesso.
--
-- LA REGOLA DI QUESTA VISTA E' UN'ALTRA, ed e' quella giusta per un
-- listino acquisti: **ci sta dentro quello che ha un costo d'acquisto**,
-- venduto o no. Restano fuori solo le vetrine (che sono un
-- raggruppamento, non un prodotto) e la riga delle spese di spedizione.
--
-- IL REPARTO SI DECIDE IN UN POSTO SOLO. La corrispondenza fra le
-- categorie del sito e i dodici reparti stava scritta dentro
-- `v_prezzi_listini`: ricopiarla qui vorrebbe dire due tabelle che un
-- giorno si contraddicono e un prodotto che finisce in due scaffali
-- diversi secondo chi lo guarda. Adesso e' la funzione
-- `listino_blocco_ordine`. `v_prezzi_listini` NON viene toccata — e'
-- la vista che decide anche i punti delle master e le provvigioni, e
-- rifarla per spostare un CASE sarebbe un rischio senza guadagno —
-- quindi per ora la copia resta, e a tenerla onesta c'e' il controllo
-- nel test di sistema (migrazione gemella): se i due reparti smettono
-- di coincidere, il referto lo dice la notte stessa.
--
-- MATERIALI FUORI CATALOGO, il reparto 13 (chiesto dal titolare mentre
-- questa vista si scriveva: «dobbiamo costruire una categoria specifica
-- che si chiama... dove inserire tutti i prodotti che non hanno una
-- categoria», e poi «meglio materiali fuori catalogo»).
--
-- La regola e' esattamente quella detta: NESSUNA CATEGORIA SUL SITO. Ci
-- finiscono 47 prodotti — cotton fioc, olio Johnson's, rotolo lettino,
-- cancelleria, imballaggi, dispense dei corsi — cioe' la roba che si
-- compra e che il catalogo non ha mai nominato. Un pezzo sfuso di un
-- prodotto a catalogo (l'ago singolo, la lama singola) una categoria ce
-- l'ha, e resta nel suo reparto: li' lo cerca chi riordina.
--
-- RESTANO 23 PRODOTTI IN «ALTRI PRODOTTI», e non e' un residuo: sono
-- tutti di «Gemme Dentali», una categoria vera del sito che fra i dodici
-- reparti non ha un posto. Darglielo e' una decisione del titolare, non
-- una riga da scrivere di nascosto.
--
-- ROLLBACK:
--   drop view if exists public.v_listino_acquisti;
--   drop function if exists public.listino_blocco_ordine(integer[]);

create or replace function public.listino_blocco_ordine(woo_cats integer[])
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when 99 = any (woo_cats) then 2                                   -- COLLE DA EXTENSIONS
    when woo_cats && array[31, 32, 33, 34, 35, 87, 88] then 1         -- PIGMENTI
    when 39 = any (woo_cats) then 3                                   -- DERMOGRAFI
    when woo_cats && array[41, 79] then 4                             -- AGHI
    when woo_cats && array[36, 37, 38] then 5                         -- MICROBLADING
    when 89 = any (woo_cats) then 6                                   -- LASH EXTENSION
    when 63 = any (woo_cats) then 7                                   -- LAMINAZIONE
    when 90 = any (woo_cats) then 8                                   -- HENNE
    when 64 = any (woo_cats) then 9                                   -- NEEDLING
    when 57 = any (woo_cats) then 10                                  -- PROGETTAZIONE
    when 55 = any (woo_cats) then 11                                  -- ACCESSORI
    when 97 = any (woo_cats) then 12                                  -- WEAR & ACC
    else 99                                                           -- ALTRI PRODOTTI
  end;
$$;

comment on function public.listino_blocco_ordine(integer[]) is
  'Da quali categorie del sito dipende il reparto di un prodotto. Copia autorevole della corrispondenza che sta anche dentro v_prezzi_listini: il controllo 26 del test di sistema verifica ogni notte che le due dicano la stessa cosa.';

create or replace view public.v_listino_acquisti
with (security_invoker = true)
as
with foto as (
  select distinct on (prodotto_id) prodotto_id, url
  from prodotti_immagini order by prodotto_id, ordine
), distinta as (
  select bc.bundle_id,
         sum(c.costo_acquisto * bc.quantita_per_bundle) as costo,
         count(*) as componenti,
         count(*) filter (where c.costo_acquisto is null or c.costo_acquisto = 0) as componenti_senza_costo
  from bundle_componenti bc
    join prodotti_shop c on c.id = bc.componente_id
  group by bc.bundle_id
), cat as (
  select pc.prodotto_id,
         array_agg(c.woo_category_id) filter (where c.woo_category_id is not null) as woo_ids
  from prodotti_categorie pc
    join categorie_prodotti c on c.id = pc.categoria_id
  group by pc.prodotto_id
), base as (
  select p.id, p.nome, p.nome_en, p.nome_zh, p.nome_tradotto_il,
         coalesce(p.tipo_prodotto, 'semplice') as tipo,
         p.prezzo_vendita > 0 as in_vendita,
         foto.url as foto_url,
         coalesce(cat.woo_ids, '{}'::integer[]) as woo_cats,
         -- IL COSTO DI UN KIT E' LA SOMMA DELLA SUA DISTINTA, come nel
         -- listino di vendita: un kit non si compra, si compone. E se un
         -- suo pezzo non ha costo il kit non ha costo — meglio fuori dal
         -- listino che dentro con una cifra piu' bassa del vero.
         case
           when coalesce(p.tipo_prodotto, 'semplice') = 'bundle' then
             case when d.componenti is null or d.componenti_senza_costo > 0
                    or d.costo is null or d.costo = 0 then null
                  else d.costo end
           else nullif(p.costo_acquisto, 0)
         end as costo_acquisto,
         d.componenti_senza_costo
  from prodotti_shop p
    left join distinta d on d.bundle_id = p.id
    left join cat on cat.prodotto_id = p.id
    left join foto on foto.prodotto_id = p.id
  where p.attivo is not false
    and coalesce(p.tipo_prodotto, 'semplice') <> 'vetrina'
    and p.nome <> 'Spese di spedizione'
), reparto as (
  select b.*,
    case
      when coalesce(array_length(b.woo_cats, 1), 0) = 0 then 13
      else public.listino_blocco_ordine(b.woo_cats)
    end as blocco_ordine
  from base b
)
select r.id, r.nome, r.nome_en, r.nome_zh, r.nome_tradotto_il,
       r.tipo, r.in_vendita, r.foto_url, r.costo_acquisto, r.componenti_senza_costo,
       r.blocco_ordine,
       case r.blocco_ordine
         when 1 then 'PIGMENTI' when 2 then 'COLLE DA EXTENSIONS' when 3 then 'DERMOGRAFI'
         when 4 then 'AGHI' when 5 then 'MICROBLADING' when 6 then 'LASH EXTENSION'
         when 7 then 'LAMINAZIONE' when 8 then 'HENNE' when 9 then 'NEEDLING'
         when 10 then 'PROGETTAZIONE' when 11 then 'ACCESSORI' when 12 then 'WEAR & ACC'
         when 13 then 'MATERIALI FUORI CATALOGO'
         else 'ALTRI PRODOTTI'
       end as blocco
from reparto r;

comment on view public.v_listino_acquisti is
  'Il listino ACQUISTI: tutto quello che ha un costo d''acquisto, venduto o no. Regola diversa da v_prezzi_listini, che e'' il listino di vendita e vuole un prezzo di vendita.';

-- NIENTE AD ANON. Qui dentro ci sono i costi d'acquisto di tutto il
-- catalogo: la chiave pubblicabile sta nel bundle.
revoke all on public.v_listino_acquisti from anon;
grant select on public.v_listino_acquisti to authenticated;
