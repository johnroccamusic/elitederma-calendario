-- LA FIRMA STAMPATA È DEL MODELLO, NON DELLA MASTER. 04/12/2026.
--
-- Il titolare: «Chiara faceva solo Evolution Strokes e io ho caricato il
-- diploma di Evolution Strokes gia' con la firma sopra, e quindi avevamo
-- disattivato la creazione della firma per Chiara. Invece adesso Chiara
-- si e' trovata a fare colori e correzioni, e siccome c'e' questa
-- disattivazione, anche il diploma di colori e correzioni non viene
-- firmato».
--
-- LA SPUNTA ERA SULLA COSA SBAGLIATA. `master.diploma_gia_firmato` dice
-- «questa PERSONA non si firma», e quindi la segue addosso su ogni corso
-- che tiene: il giorno che Chiara ha preso anche COLORI E CORREZIONI,
-- quel diploma e' uscito senza firma. Il fatto vero e' un'altra cosa, ed
-- e' di un FILE: «questo PDF ha gia' la firma stampata dentro».
--
-- MISURATO, e i file con la firma dentro sono DUE, non uno (letti con
-- pdfjs, uno per uno, tutti e 28 i modelli in archivio):
--
--   template-1786569319889-Evolution.pdf  -> «Chiara Colonnelli»
--   template-1786568789815-Areola.pdf     -> «Chiara Colonnelli»
--
-- E IL SECONDO E' PEGGIO DEL PRIMO: AREOLART lo tiene VALENTINA
-- CALASCIBETTA, che il flag non ce l'ha — quindi su quel diploma l'app
-- scriveva la firma di Valentina SOPRA quella di Chiara gia' stampata.
-- Due firme, una di chi non ha tenuto il corso. Le due edizioni sono del
-- 14/02/2027 e del 07/03/2027: non e' ancora uscito niente.
--
-- PERCHE' LA RIGA E' PER PERCORSO E NON PER PACCHETTO: i file sono
-- CONDIVISI. Il modello del Micro sta addosso a 7 pacchetti, quello del
-- PMU BASE a 11, il Needling a 7, Evolution a 2. Con una colonna sul
-- pacchetto, marcare il PMU base vorrebbe dire spuntare undici caselle —
-- e dimenticarne una vuol dire un pacchetto che stampa due firme mentre
-- gli altri dieci no, cioe' la classe di guasti che questo progetto paga
-- da mesi. Un file, una riga, una verita'.
--
-- E NON E' NEMMENO DEL CORSO: `PMU BASE` ha SETTE modelli diversi fra i
-- suoi pacchetti, e il modello del Micro e' usato da tre corsi. Il
-- diploma lo decide il PACCHETTO dell'allieva (`percorsoDiplomaDi`),
-- quindi due allieve della stessa classe possono avere due modelli
-- diversi: la firma si decide per allieva, non per classe.
create table if not exists public.diplomi_modelli (
  percorso     text primary key,
  firma_inclusa boolean not null default false,
  -- di CHI e' la firma stampata. Non e' una curiosita': e' quello che
  -- permette di dire «attenzione, su questo modello c'e' la firma di
  -- un'altra persona» quando il corso lo tiene qualcun altro — cioe' il
  -- caso di AREOLART, che nessuno aveva visto.
  firma_di     text,
  segnato_il   timestamptz not null default now(),
  segnato_da   text,
  nota         text
);

comment on table public.diplomi_modelli is
  'Cosa sappiamo di un modello di diploma, per FILE. Oggi una cosa sola: se la firma della master e gia stampata dentro il PDF, e di chi e. La chiave e il percorso nel secchio diploma-templates, perche lo stesso file sta addosso a piu pacchetti (il PMU base a 11) e la verita deve essere una. Sostituisce l uso di master.diploma_gia_firmato come scorciatoia per dire che un modello e gia firmato.';
comment on column public.diplomi_modelli.firma_di is
  'Il nome della master la cui firma e gia stampata nel file. Serve a segnalare quando il corso lo tiene un altra persona: senza, l app scrive la seconda firma sopra la prima.';

alter table public.diplomi_modelli enable row level security;
drop policy if exists "diplomi_modelli accesso staff" on public.diplomi_modelli;
create policy "diplomi_modelli accesso staff" on public.diplomi_modelli
  for all to authenticated using (true) with check (true);

-- I DUE FILE MISURATI, col nome di chi c'e' scritto sopra.
insert into public.diplomi_modelli (percorso, firma_inclusa, firma_di, segnato_da, nota)
values
  ('a4cb47a1-a173-4651-8864-c888de4c942a/template-1786569319889-Evolution.pdf',
   true, 'CHIARA COLONNELLI', 'migrazione 04/12/2026',
   'Letto dal PDF con pdfjs: la firma sta a y=81, sopra «LA MASTER». Caricato gia firmato dal titolare quando Evolution Strokes lo teneva solo lei.'),
  ('9df1833f-65f2-46c7-969b-0d36f173bd49/template-1786568789815-Areola.pdf',
   true, 'CHIARA COLONNELLI', 'migrazione 04/12/2026',
   'Letto dal PDF con pdfjs, firma a y=81. AREOLART oggi lo tiene VALENTINA CALASCIBETTA: senza questa riga l app ci scriveva la sua firma SOPRA quella di Chiara.')
on conflict (percorso) do nothing;

-- E LA SPUNTA SULLA PERSONA SI SPEGNE, perche' adesso la verita' sta sul
-- file. Chiara era l'unica delle 19 master ad averla: era una
-- scorciatoia per dire «il modello di Evolution e' gia firmato», e le
-- costava la firma su ogni altro corso che prende.
--
-- La colonna NON si cancella e il suo ramo nel codice resta: «questa
-- master firma a mano su tutto» e' un fatto diverso e legittimo, solo
-- che oggi non riguarda nessuno.
update public.master set diploma_gia_firmato = false
 where diploma_gia_firmato and upper(nome) = 'CHIARA COLONNELLI';

comment on column public.master.diploma_gia_firmato is
  'Questa master firma a mano i diplomi di QUALUNQUE corso tenga: la firma automatica non si applica mai. Dal 04/12/2026 non va piu usata per dire che un MODELLO e gia firmato — quella e diplomi_modelli.firma_inclusa, che segue il file invece della persona. Oggi nessuna master ce l ha accesa.';

-- ROLLBACK
-- drop table if exists public.diplomi_modelli;
-- update public.master set diploma_gia_firmato = true where upper(nome) = 'CHIARA COLONNELLI';
--   ATTENZIONE: tornando indietro i diplomi di COLORI E CORREZIONI
--   tornano senza firma, e quelli di AREOLART tornano a portarne due.
