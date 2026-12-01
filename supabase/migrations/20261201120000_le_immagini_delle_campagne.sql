-- LE IMMAGINI DELLE MAIL DI CAMPAGNA (01/12/2026).
--
-- Il titolare: «nell'editor della mailing list puoi fare in modo che io
-- possa inserire immagini nel testo?». Il tasto c'era e chiedeva un
-- INDIRIZZO: serviva un'immagine gia' online, cioe' serviva avere un
-- altro posto dove metterla. Da qui si carica il file e basta.
--
-- IL SECCHIO E' PUBBLICO, E NON E' UNA DISTRAZIONE: lo deve essere. Chi
-- apre la mail e' un programma di posta che scarica l'immagine da
-- internet, senza nessuna sessione del gestionale e senza nessun
-- cookie. Un link firmato non servirebbe a niente — scade, e una mail
-- la si riapre dopo sei mesi. Qui dentro ci va solo quello che e' stato
-- scritto per essere spedito a ventiquattromila persone: non e' un
-- posto per documenti.
--
-- CINQUE MEGA E SOLO IMMAGINI, come `consensi-documenti`. Il tetto vero
-- lo mette il browser, che rimpicciolisce la foto prima di caricarla
-- (1120 pixel, la cornice della mail e' 560): questo e' il tetto che
-- resta se un giorno quel pezzo smette di funzionare.
--
-- UNA CARTELLA PER CAMPAGNA. Le immagini di una campagna NON si
-- cancellano quando la campagna si annulla o si riscrive: quella mail
-- e' nelle caselle di chi l'ha ricevuta e si riapre domani. Un'immagine
-- cancellata diventa un riquadro rotto dentro un messaggio spedito.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campagne-immagini', 'campagne-immagini', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- Si scrive solo con una sessione, come gli altri tredici secchi
-- pubblici dal 18/10/2026: «pubblico» qui vuol dire che chi conosce
-- l'indirizzo LEGGE, non che chiunque possa sostituire l'immagine
-- dentro una mail gia' partita.
drop policy if exists "accesso interno campagne-immagini" on storage.objects;
create policy "accesso interno campagne-immagini" on storage.objects
  for all to authenticated
  using (bucket_id = 'campagne-immagini')
  with check (bucket_id = 'campagne-immagini');

-- ROLLBACK (e ATTENZIONE: cancellare il secchio porta via le immagini
-- delle mail gia' spedite, che da quel momento si aprono rotte)
--
-- drop policy if exists "accesso interno campagne-immagini" on storage.objects;
-- delete from storage.buckets where id = 'campagne-immagini';
