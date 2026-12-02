-- IL FONT CINESE DEL LISTINO ACQUISTI. 02/12/2026.
--
-- Il titolare: «fai il listino bilingua italiano e inglese e cinese».
--
-- PERCHE' SERVE UN FONT, e perche' questa e' l'unica cosa che il
-- database c'entra: i font di serie di pdf-lib (Helvetica, Times) sono
-- WinAnsi, cioe' l'alfabeto latino e basta. Un carattere cinese
-- disegnato con loro NON esce — `soloWinAnsi` lo butta via in silenzio —
-- e un foglio che promette tre lingue e ne stampa due e' peggio di un
-- foglio in due lingue.
--
-- Quindi il cinese si disegna solo con un font vero innestato nel PDF, e
-- il font e' un file da qualche parte. Due strade, e il codice le prova
-- tutte e due in quest'ordine:
--
--   1. `public/font-cinese.ttf` nel repo. Semplice, ma sono una decina
--      di megabyte dentro un repository pubblico, che ogni clone si
--      porta dietro per sempre.
--   2. QUESTO SECCHIO, dove il file si carica una volta sola dalla
--      pagina del listino. Il repo resta pulito.
--
-- PUBBLICO IN LETTURA, e non e' una distrazione: il PDF lo compone il
-- BROWSER (e' la regola di questo progetto, i PDF si fanno lato client),
-- quindi il font deve poterlo scaricare la pagina. Dentro non ci sono
-- dati di nessuno: e' un font. Si scrive solo con una sessione, come gli
-- altri secchi pubblici dal 18/10.
--
-- IL FONT DA METTERCI: Noto Sans SC (Google, licenza SIL OFL 1.1, si
-- redistribuisce liberamente), formato .ttf o .otf. Nel PDF ci finisce
-- SOTTOINSIEME — solo i caratteri usati davvero — quindi il listino
-- resta leggero anche con un font da dieci megabyte.
--
-- ROLLBACK (il listino torna a uscire in italiano e inglese, dicendolo):
--   delete from storage.objects where bucket_id = 'font-pdf';
--   delete from storage.buckets where id = 'font-pdf';
--   drop policy if exists "font pdf: legge chiunque" on storage.objects;
--   drop policy if exists "font pdf: scrive chi ha la sessione" on storage.objects;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'font-pdf', 'font-pdf', true, 20971520,
  array['font/ttf','font/otf','application/x-font-ttf','application/x-font-opentype',
        'application/vnd.ms-opentype','application/font-sfnt','application/octet-stream']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'font pdf: legge chiunque'
  ) then
    create policy "font pdf: legge chiunque" on storage.objects
      for select using (bucket_id = 'font-pdf');
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'font pdf: scrive chi ha la sessione'
  ) then
    create policy "font pdf: scrive chi ha la sessione" on storage.objects
      for all to authenticated
      using (bucket_id = 'font-pdf') with check (bucket_id = 'font-pdf');
  end if;
end $$;
