-- IL NOME DI UN PRODOTTO IN TRE LINGUE. 02/12/2026.
--
-- Il titolare, guardando il listino acquisti appena fatto trilingue:
-- «vedo i titoli multi lingua ma non ogni singolo prodotto».
--
-- Vero: la cornice era tradotta — titoli, intestazioni, reparti, piede —
-- e i nomi dei prodotti no, perche' in anagrafica ce n'era uno solo.
--
-- DUE COLONNE, E NON UNA TABELLA A PARTE: il nome tradotto e' un
-- attributo del prodotto come il nome, non una cosa sua. Nascono VUOTE e
-- si riempiono subito dopo (vedi la migrazione gemella con le
-- traduzioni), perche' una colonna che sembra viva e non lo e' e' peggio
-- di una che manca.
--
-- `nome_tradotto_il` E' LA COSA CHE CONTA DI PIU', e non e' una data per
-- curiosita': dice che quel nome l'ha scritto una TRADUZIONE AUTOMATICA e
-- non una persona. Il listino acquisti va a un fornitore: una riga
-- tradotta male che nessuno ha riletto e' un ordine sbagliato, e l'unica
-- difesa e' che la pagina possa dire «questi N nomi non li ha ancora
-- riletti nessuno». Correggendo un nome a mano la data si azzera, e
-- quella riga esce dal conto di quelle da rileggere.
--
-- ROLLBACK (il listino torna a stampare il solo nome italiano, che e'
-- quello che faceva stamattina):
--   alter table public.prodotti_shop
--     drop column if exists nome_en,
--     drop column if exists nome_zh,
--     drop column if exists nome_tradotto_il;

alter table public.prodotti_shop
  add column if not exists nome_en           text,
  add column if not exists nome_zh           text,
  add column if not exists nome_tradotto_il  timestamptz;

comment on column public.prodotti_shop.nome_en is
  'Nome del prodotto in inglese, per il listino acquisti trilingue. Vuoto = si stampa il nome italiano.';
comment on column public.prodotti_shop.nome_zh is
  'Nome del prodotto in cinese semplificato, per il listino acquisti trilingue. Vuoto = si stampa il nome italiano.';
comment on column public.prodotti_shop.nome_tradotto_il is
  'Quando le due traduzioni sono state scritte da una traduzione automatica. NULL = le ha scritte (o rilette) una persona. Serve alla pagina per dire quante righe non ha ancora riletto nessuno.';
