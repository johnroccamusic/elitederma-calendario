# CLAUDE.md — Gestionale Accademia Elitederma

> Verificato sul codice il 15 agosto 2026 (561 commit, clone completo).
> Tenere aggiornato questo file fa parte del lavoro.

## 1. Che cos'è

App web gestionale **a uso interno** dello staff di un'accademia di formazione
estetica: corsi a calendario → iscrizioni → pagamenti → magazzino e vendite →
contabilità. Nessun utente finale anonimo.

## 2. Stack (verificato)

| Livello | Tecnologia |
|---|---|
| UI | React 18.3, nessun router, nessuna libreria di stato |
| Build | Vite 5.4 |
| Database | Supabase — progetto `Elitederma-Calendario` (`snhvvipszhfllrgemsdu`), eu-west-1, Postgres 17 |
| Storage | 22 bucket Supabase, dieci privati (`moduli-iscrizione`, `consensi-documenti`, `slide-corsi`, `eventi-documenti`, `progetti-allegati`, `allegati-iscritti`, `master-documenti`, `venditori-documenti`, `leve-assistenti-documenti`, `spese-allegati`) |
| Backend | 56 edge function Deno in `supabase/functions/` (WooCommerce, Stripe, Fatture in Cloud, email, modulo di iscrizione, WordPress) |
| PDF | pdf-lib + pdfjs-dist, generazione e parsing **lato client** |
| Deploy | Vercel, team `elitederma`, progetto `elitederma-calendario` |
| Stile | inline style, nessun CSS framework |

Dipendenze totali: 6 in produzione. È un progetto volutamente essenziale — non
introdurre librerie nuove senza una ragione forte.

## 3. Struttura reale

```
src/App.jsx              84.395 righe — ancora il grosso dell'applicazione
src/main.jsx             entry point
src/Accesso.jsx          gate Supabase Auth (collegato, vedi § 4)
src/comuni-regioni.js    dati statici
src/ui/                  mattoni condivisi: Button, Field, CampoNumero, colori
src/<modulo>/            fette già uscite dal monolite — clienti, consensi,
                         content, contratti, crm, email, eventi, file,
                         iscrizione, iscrizioni, magazzino, notifiche, pos,
                         prezzi, progetti, punti, recesso, regole, rientri,
                         salvataggi, spese, stampe, statistiche
prove/                   128 file, 1.315 prove (Vitest + jsdom), con preparazione e aiuto
eslint.config.js         le regole del controllo
controlla-funzioni.sh    deno check sulle edge function
supabase/functions/      56 edge function + _shared
supabase/migrations/     migrazioni versionate (+ script cumulativi alla radice)
supabase-*.sql           130 script di setup storici, cumulativi e idempotenti
```

`App.jsx` è ancora un monolite, e cresce. Non è una svista da correggere di
slancio: qualunque scomposizione va fatta a fette verificabili, una alla volta —
le cartelle qui sopra sono le fette già staccate.

I 130 file `supabase-*.sql` alla radice sono la storia degli interventi sul
database, non lo stato attuale. **Lo stato attuale è il database**: 152 tabelle,
8 viste, 149 policy distribuite su 145 tabelle.

**Dal 17/10/2026 la RLS è attiva su tutte e 152.** Sette tabelle hanno RLS
*senza* nessuna policy, che con la chiave pubblicabile vuol dire inaccessibili,
e in tutti e sette i casi è voluto: `fic_connessioni`,
`fatture_in_cloud_config`, `fic_documenti_pending` e `fic_sync_log` le tocca
solo `service_role` dalle edge function (l'app non le interroga mai dal
browser — verificato); `movimenti_banca_scartati_20261006`,
`_backup_acconti_pagati_20261011` e `_backup_lunchflow_doppioni_20261013` sono i
tre tavoli di scarto delle pulizie di ottobre, ed erano gli ultimi tre rimasti
*senza* RLS — cioè in lettura e scrittura a chiunque avesse la chiave del
bundle, con dentro movimenti bancari e acconti di allievi. Chiusi con
`20261017181500_rls_sui_tre_backup.sql`. Nessuna vista, funzione o foreign key
dipende da loro, e nel repo li nominano solo le due migrazioni che li hanno
creati: restano in attesa di essere esportati e cancellati.

Le migrazioni nuove vanno in `supabase/migrations/` con timestamp.

Attenzione: lo storico remoto delle migrazioni **non** coincide con la cartella
locale. Non usare `supabase db push` — rieseguirebbe migrazioni già applicate.
Per una migrazione nuova: file in `supabase/migrations/` come traccia, ed
esecuzione mirata (MCP o editor SQL) sul database.

## 4. Sicurezza — stato al 18/10/2026

Verificato interrogando il database e Vercel, non leggendo i file:

- **Le policy sono chiuse. 18/10/2026.** Delle 149 policy di `public`, 133
  erano `for all to anon using (true) with check (true)`: con la chiave
  pubblicabile — che sta nel bundle — si leggevano **e si riscrivevano**
  anagrafiche degli allievi, pagamenti, movimenti di banca, le password in
  chiaro di `venditori` e `utenti_app`. Adesso valgono tutte `to authenticated`.

  **Resta aperta una cosa sola, voluta:** `consensi_modelle` ha un `INSERT`
  per `anon` — la modella che firma col QR scrive il suo consenso e basta.
  Non può rileggere né il proprio né quelli delle altre. Stesso patto dei
  moduli di iscrizione: si carica, non si rilegge.

  **Prima di chiudere è stata spenta la registrazione pubblica** su Supabase
  Auth (`disable_signup: true`, verificato dall'esterno con la sola chiave
  pubblicabile). Senza quel passaggio la chiusura sarebbe stata teatro:
  chiunque si sarebbe creato un account e sarebbe rientrato da
  `authenticated`.

  **Perché stavolta non ha spento l'app**, e il 15/08 sì: allora il cancello
  di `Accesso.jsx` era spento e nessuno aveva una sessione. Dall'08/10 il
  cancello è acceso.

  Verificato dall'esterno subito dopo: `iscritti`, `venditori`, `utenti_app`,
  `movimenti_banca`, `vendite_shop`, `consensi_modelle`, `password_menu` →
  **zero righe**; un `insert` su `iscritti` → **401, violates row-level
  security**. La fotografia delle policy di prima è in
  `_policy_snapshot_20261018`, e il rollback è già scritto in
  `20261018230001_rls_rollback_anon.sql`: rimette tutto com'era leggendo da
  quella fotografia, non a memoria.
- **Le sette rotte pubbliche, e come sopravvivono alla chiusura.** Sei non
  toccano più le tabelle: passano da funzioni `security definer`, che girano
  coi permessi del proprietario e ignorano le policy. Tutte hanno `execute`
  concesso ad `anon` e revocato a `public`.

  | Rotta | Come parla col database |
  |---|---|
  | `?master=` | `master_vista`, `master_segna_incassato` |
  | `?modelle=` | `modelle_vista`, `modelle_leggi_trattamenti`, `modelle_salva_trattamenti` |
  | `?biglietti=` | **tolta il 31/10/2026** |
  | `?ricevuta=` | `ricevuta_pos` |
  | `?modulo=` | `modulo_vista`, `modulo_salva` + caricamento su `moduli-iscrizione` |
  | `?recesso=` | `recesso_vista` + edge function `modulo-recesso` |
  | `?consenso=` | **scrive dritto in `consensi_modelle`** (INSERT per `anon`) + caricamento su `consensi-documenti` |

  **I modelli di consenso sono sei, dal 26/10/2026** (`src/content/consensi.ts`):

  | Codice | Copre | Corsi |
  |---|---|---|
  | `pmu-micro` | trucco permanente **del viso** | 13 |
  | `needling` | microneedling | 1 |
  | `laminazione` | laminazione ciglia (e IKE) | 5 |
  | `trico` | tricopigmentazione | 2 |
  | `areola` | dermopigmentazione dell'areola | 1 |
  | `extension` | extension ciglia | 2 (EXTENSION BASE, EXTENSION VOL) |

  **Extension ciglia (26/10/2026)** è trascritto dal testo del titolare:
  adesivo al cianoacrilato, occhi chiusi per due-tre ore, rischi e
  controindicazioni suoi. Tre cose da sapere: il **patch test** è un campo
  obbligatorio (data ed esito, oppure la rinuncia scritta); chi opera si
  scrive (`esecutore`); le foto sono **due caselle facoltative
  indipendenti**, `immagini` (con volto, sito e social) e
  `immagini_senza_volto` (solo l'occhio, uso interno), perché il cartaceo
  aveva tre opzioni e sono due consensi diversi. Le condizioni economiche
  del cartaceo erano caselle a penna: il titolare le ha dettate il
  26/10/2026 — **gratuito, nessun contributo; non incluse le successive
  sedute di mantenimento** (non «ritocchi»). Corretto sul posto, nessuna
  firma ancora raccolta.

  Trico e areola si sono staccati dal PMU perché quel modulo si intitolava
  «trattamento di trucco permanente», e né il cuoio capelluto né un'areola
  sono un trucco. Ma il motivo vero non era l'intestazione: era il
  **questionario**. Il PMU non chiedeva le dermatiti del capo né la caduta in
  fase attiva; e soprattutto non chiedeva **mastectomia, radioterapia,
  linfonodi ascellari** — e l'areola si pigmenta spesso proprio dopo una
  mastectomia, su cute operata o irradiata. Ogni modulo dice anche la cosa che
  gli altri non direbbero: il trico che **non fa ricrescere i capelli**,
  l'areola che serve il **nulla osta del medico** e che si tratta di una
  **zona intima**, con il diritto di farsi accompagnare e di interrompere.

  `consenso-trico-v1.ts` e `consenso-areola-v1.ts` sono gli unici **non
  trascritti da un cartaceo**: li ho scritti partendo dal corpo neutro del PMU,
  e **il titolare li ha letti per intero e approvati il 25/10/2026**, insieme
  al Punto 9 dell'informativa. Una sola correzione sua: la soglia dell'areola
  è **sei mesi** dall'intervento e dalla radioterapia, non i dodici che avevo
  scritto io. Nessuna modella aveva ancora firmato l'areola, quindi il testo è
  stato corretto sul posto senza una v2. **Non c'è un consulente**: il
  titolare è l'unico responsabile della privacy e dei contratti, e li firma
  lui.

  Una stessa condizione deve chiamarsi allo stesso modo in tutti i moduli: la
  chiave `diabete` non può essere «Diabete» in un modello e «Diabete mellito»
  in un altro, o contare quante modelle l'hanno dichiarato vorrà dire conoscere
  quattro nomi per la stessa cosa. Dove la chiave è condivisa **comanda il
  PMU**, che è quello congelato da 26 firme; una prova nel banco confronta
  tutti i modelli a due a due e ha già trovato quattro derive il giorno in cui
  è stata scritta. Ognuno ha codice — che *è* il QR —, testo e
  anamnesi propri; `consensi_corsi` dice a quali corsi vale ognuno, e da lì
  il QR compare nella scheda della classe.

  **Un corso sta su un consenso solo** (19/10/2026). Nella scheda di una
  classe compaiono i consensi del suo corso: due consensi sullo stesso corso
  vorrebbero dire due QR accanto, inquadrati in aula a caso — cioè una modella
  trattata a microneedling che firma il modulo del trucco permanente. La
  tendina mostra i corsi già presi *spenti, col nome di chi se li è presi*
  (farli sparire manda a cercarli), e `collegaConsensoACorso` li rifiuta
  comunque: la tendina è comodità, la funzione è la serratura.

  Due regole nate con il secondo modello: **la versione del testo porta
  dentro il nome del modello** (`needling-v1`, non `v1`), e
  `contenutoDaVersione` vuole anche il codice. Senza, un consenso needling
  salvato come `v1` avrebbe pescato il testo PMU, e l'archivio avrebbe
  mostrato accanto a quella firma le domande del trucco permanente. Un
  modello nuovo si aggiunge con **due** righe: una in `CONSENSI` e una in
  `VERSIONI`, che tiene ogni versione mai uscita insieme al modello a cui
  apparteneva — da lì una firma vecchia risale al foglio che le stava
  davanti, e non si cancella una riga nemmeno quando il testo viene
  sostituito. Le prove in `prove/consensi-modelli.test.jsx` controllano che
  codici e versioni restino unici e che nessun modello resti senza la sua
  versione registrata.

  **Le dichiarazioni da spuntare sono separate** (19/10/2026). Ce n'era una
  sola e diceva tre cose insieme — «ho letto e compreso, le informazioni sul
  mio stato di salute sono vere, e acconsento al trattamento» — quindi non si
  poteva dire a quale dei tre consensi la persona avesse aderito; e mancava
  del tutto l'**art. 9**, il consenso esplicito ai dati sulla **salute**, che
  è poi quello che il questionario raccoglie. Ora ogni modello dichiara le sue
  `caselle`: quattro obbligatorie (trattamento, maggiore età e veridicità,
  dati di salute, informativa privacy) e una facoltativa (foto e video),
  staccata dalle altre perché un consenso ottenuto per inerzia non è un
  consenso. Ognuna si salva con il suo istante in `consensi_modelle.consensi`;
  i due booleani di prima restano scritti, perché 26 consensi già raccolti
  parlano solo quella lingua.

  Cambiare quei testi **cambia ciò che si firma**: per questo il PMU è passato
  alla **v3** — stesso testo e stessa anamnesi della v2, parola per parola,
  solo le caselle separate — e la v2 resta viva accanto per le 19 firme già
  raccolte. `consenso-v3.ts` è una copia e non uno spread di `consensoV2`:
  un'istantanea che si muove quando qualcuno tocca l'originale non serve a
  niente.

  **Il testo va aperto e richiuso prima di firmare** (19/10/2026), su tutti
  e tre i consensi e sul modulo di iscrizione. La tendina è chiusa di suo: si
  poteva scorrere fino in fondo, spuntare «ho letto e compreso» e firmare
  senza averla mai aperta — su un documento che esiste proprio per dire che
  la persona ha capito a cosa si sottopone. Si segna alla **chiusura** e non
  all'apertura: aperto e lasciato aperto vuol dire che ci si è scorsi
  attraverso. Prima di allora spunte spente e, al posto della lavagna per
  firmare, un riquadro che dice perché. Sopra al tasto c'è un avviso
  **ATTENZIONE** in rosso, che resta anche dopo la lettura.

  **Se c'è una domanda, c'è dove scrivere. Sempre.** Il campo libero del
  questionario compariva solo su alcune domande e solo dopo aver premuto SÌ:
  sotto «Si è sottoposta a interventi chirurgici al seno» si leggeva «Quale
  intervento e in che mese e anno» e poi due bottoni, senza nessuna casella —
  una richiesta senza posto in cui rispondere. Ora la nota c'è su **ogni**
  domanda, da subito, e vale anche per chi risponde NO ma ha qualcosa da
  aggiungere. Dove la risposta esatta serve (`specifica`), quella richiesta fa
  da suggerimento **dentro** la casella invece di stare sopra i bottoni.

  **Una domanda la cui risposta si conosce prima di farla non è una domanda.**
  «Si è sottoposta a interventi al seno?» su un consenso per l'areola ha
  sempre risposta sì. È diventata un campo obbligatorio — *quale intervento e
  quando* — perché quella data è ciò da cui dipende se il trattamento si può
  fare. Un modello può dichiarare `campiExtra`, salvati in
  `consensi_modelle.campi_extra`.

  **Le righe da riempire a penna diventano campi.** Il cartaceo del
  microneedling ha tre righe vuote per il nome di chi opera («incarico
  ______ di eseguire su di me»): nella prima trasposizione erano diventate
  una formula generica e il nome spariva. Ora il modello può dichiarare
  `esecutore` e il modulo chiede **Chi esegue il trattamento**, salvato in
  `consensi_modelle.esecutore` e mostrato nell'archivio come pastiglia,
  senza dover aprire la scheda. Oggi lo chiede solo il needling, perché è
  l'unico cartaceo che ha quelle righe.

  **Gli elenchi di condizioni dei cartacei diventano l'anamnesi**, anche
  quando sul foglio sono dichiarazioni al negativo («di non soffrire di
  patologie oculari» → «Soffre di patologie oculari?»). Una dichiarazione al
  negativo si firma in blocco e una condizione presente passa sotto silenzio;
  una domanda vuole una risposta sua, e un «sì» finisce nel riquadro che la
  master legge prima di toccare la modella.

  La versione precedente di questo file diceva che modelle e biglietti
  «non sono ancora collegati»: non è più vero dal 18/10/2026.
- **`Accesso.jsx` ORA è collegato. Verificato il 08/10/2026.** In
  `main.jsx` la costante `CANCELLO_ACCESO` è `true`, e l'app rende
  `<Accesso />` con `<App />` dentro: chi entra fa un vero accesso
  Supabase e **ha una sessione**. La versione precedente di questo file
  diceva il contrario — era vero fino a metà settembre, non più.

  Due cose restano però come prima, e sono quelle che contano:
  **le policy non sono state chiuse** (vedi il punto qui sopra: 132 delle
  136 policy di `public` valgono ancora per `anon`), quindi la sessione
  c'è ma non protegge niente; e **il ruolo e l'identità dentro l'app li
  decide ancora il Gate interno** di `App.jsx`, con la password
  confrontata lato client su `venditori`/`utenti_app`/`password_menu` —
  è da lì che esce `utenteLoggato.masterId`, non dal JWT.

  Ordine di quello che manca: dare un account a chiunque debba entrare →
  verificare che nessuno resti fuori → chiudere le policy a
  `authenticated`. Le tre rotte pubbliche (`master`, `modelle`,
  `biglietti`) restano la deroga.
- **`VITE_ACCESS_CODE` e `VITE_ADMIN_CODE` finiscono nel bundle pubblico.** In
  Vite tutto ciò che inizia con `VITE_` è visibile. `ADMIN_CODE` ha anche un
  fallback in chiaro nel sorgente (`"ED26"`). Da eliminare quando i ruoli
  passeranno al JWT.
- **UN SOLO ACCOUNT SUPABASE PER TUTTI. È il prossimo passo di sicurezza.**
  Scoperto il 18/10/2026 guardando `auth.users`: le utenze sono tre, e una
  sola è in uso — `commerciale.elitederma@gmail.com`, con **58 sessioni
  aperte da 26 dispositivi diversi** e 2.507 rinnovi di accesso. Le colonne
  `email_accesso` su `utenti_app`, `venditori`, `master` e `assistente`
  esistono ma sono **vuote: zero su 52 persone**.

  Cosa comporta, e perché viene prima di tutto il resto:

  - la chiusura delle policy è **un cancello, non un'identità**:
    «authenticated» vuol dire «uno dei 26 dispositivi che hanno quella
    password», non «questa persona»;
  - **i permessi per ruolo sono impossibili** finché è così, perché nel JWT
    non c'è niente da cui dedurre se chi scrive è un venditore, una master o
    l'amministratore;
  - **non si revoca una persona sola**: cambiare quella password lascia
    fuori tutti e 26 insieme;
  - **niente è attribuibile**: chi ha modificato quell'iscrizione o
    cancellato quella spesa è sempre «commerciale.elitederma».

  L'impianto per rimediare c'è già e non è mai stato usato: le colonne
  `email_accesso`, la edge function `crea-accesso`, il tasto «Crea accesso».
  L'ordine obbligato è: un'utenza a testa → verificare che nessuno resti
  fuori → ruolo e identità dal JWT invece che dal Gate interno di App.jsx →
  solo allora le policy per ruolo.

- **Password in chiaro** nelle colonne `venditori.password` e `utenti_app.password`.
  Dal 18/10/2026 non sono più leggibili da chiunque abbia la chiave del bundle,
  ma restano leggibili **da chiunque abbia una sessione**, cioè da tutto lo
  staff. È il primo dei prossimi passi. Esisteva PBKDF2 via edge function
  `venditori-login`, poi abbandonato. Da ripristinare.
- **Lo storage: 18 secchi pubblici, non 10.** `allegati-iscritti`,
  `master-documenti`, `venditori-documenti`, `spese-allegati`,
  `leve-assistenti-documenti` e altri. «Pubblico» è un'impostazione del secchio:
  chi conosce l'indirizzo di un file lo scarica, policy o non policy.

  **Dal 18/10/2026 però da fuori non si scrive più.** Diciassette policy
  `for all to anon` sono passate a `authenticated`: si potevano sostituire
  loghi, locandine, allegati delle spese e documenti dei venditori. Restano ad
  `anon` due sole policy, tutte e due di solo INSERT, e sono le due pagine
  pubbliche che caricano un file: `moduli-iscrizione` e `consensi-documenti`.
  A `consensi-documenti` è stata tolta la lettura: i documenti d'identità delle
  modelle non si rileggono da fuori.

  **Resta da fare la lettura**: i secchi sono ancora pubblici, e chiuderli
  richiede di sostituire `getPublicUrl` con `createSignedUrl` in 14 punti
  dell'app. È il prossimo passo di questo capitolo.
- **Fatto bene**: le credenziali WooCommerce stanno in variabili d'ambiente delle
  edge function (`WC_CONSUMER_KEY`, `WC_WEBHOOK_SECRET`…), e `woo-webhook` verifica
  la firma HMAC. È il pattern da estendere a Stripe, WhatsApp ed email.
- **Email (dal 15/10/2026).** Invio tramite Resend con la edge function
  `invia-email`, mittente `notifiche@elitederma.net`, risposte a
  `notifiche@elitederma.it`. Dominio separato perché elitederma.it sta su Jimdo,
  che non permette i record DNS di Resend; elitederma.net è su GoDaddy e
  verificato. La chiave è il secret `RESEND_API_KEY`. La funzione accetta solo
  una sessione valida o la service role key: la chiave pubblicabile, che è nel
  bundle, non basta. Massimo 20 destinatari per invio; le campagne agli ex
  allievi avranno una funzione propria (disiscrizione, lotti, registro).

  Il testo delle mail sta in **`email_modelli`** (una riga per `chiave`, la
  prima è `conferma_iscrizione`), scritto da Setting → Modelli email. I
  segnaposti fra graffe li sostituisce `componiMailConferma` in App.jsx; se la
  riga manca o è stata svuotata vale il testo scritto nel codice, che resta lì
  apposta. È la **prima tabella con una sola policy `to authenticated`** e non
  `anon`: da qui si decide cosa esce a nome di Elitederma, e la chiave
  pubblicabile è nel bundle. Funziona perché il cancello di `Accesso.jsx` è
  acceso — se un giorno lo si spegnesse, questa tabella diventerebbe illeggibile
  e le mail tornerebbero al testo del codice senza dire niente a nessuno.

  **La copia firmata, allegata alla conferma (18/10/2026).** Quando
  l'allieva manda il modulo, la conferma di ricezione le arriva con
  allegato il **PDF di quello che ha sottoscritto**: dati, il testo del
  regolamento *com'era quel giorno* (da `iscritti.contratto_firmato`,
  congelato alla firma e mai riscritto — `coalesce` in `modulo_salva`),
  le dichiarazioni con la loro ora e l'elenco delle clausole degli
  artt. 1341-1342 c.c., la firma e il documento d'identità. Lo costruisce
  `_shared/modulo-pdf.ts` e lo archivia in `moduli-iscrizione` accanto
  agli originali (`iscritti.modulo_pdf_path`).

  Il formato di ciò che l'allieva carica **si legge dai primi byte**, non
  dal nome: chi compila da PC allega una scansione **in PDF**, che viene
  trapiantata pagina per pagina; una foto da telefono viene ridotta a
  1100 px e riscritta in JPEG — due foto da 11 MB diventano un PDF di
  118 KB. Quello che non si apre non ferma la conferma, ma finisce in
  `scartate` e si vede: per un allegato scartato in silenzio nessuno si
  accorgerebbe di una mail partita senza il documento.

  **Il timbro della società in fondo alla copia (19/10/2026).** La copia che
  l'allieva riceve portava una firma sola, la sua. Ora porta anche timbro e
  firma di Elitederma, con «ricevuto e accettato»: il file sta nel secchio
  **privato** `moduli-iscrizione/_azienda/`, e il percorso in
  `intestazione_societa.timbro_path`.

  **Il file si ritaglia sulla finestra visibile, e non è un dettaglio.** Il
  timbro fornito è una pagina A4 intera (595×842) con sopra un CropBox di
  162×107: aprendolo si vede solo il timbro, ma sotto c'è il foglio da cui è
  stato ricavato — un preventivo, con gli importi. `embedPdf` prende la pagina
  intera e **ignora il ritaglio**: al primo provino in fondo al contratto è
  comparso «Totale Formazione € 2.750,00» rimpicciolito. Si usa `embedPage`
  con il riquadro letto dal CropBox del file stesso. Vale per qualunque PDF
  si innesti: quello che si vede aprendolo non è detto sia tutto quello che
  contiene.

  **La ricevuta: com'è adesso, e cosa si è perso per strada.** Resend
  richiama `email-eventi` (firma Svix verificata, `RESEND_WEBHOOK_SECRET`)
  e scrive consegna, apertura e rimbalzo su `email_inviate`: quello resta,
  ed è quello che dice il postino.

  La conferma dell'allieva invece è cambiata il **19/10/2026, su
  richiesta esplicita**. C'era un tasto in fondo alla mail
  (`email-presa-visione`, che registra solo sul POST perché gli antispam
  aprono i link da soli); è stato **tolto** e sostituito dalle
  intestazioni standard di conferma di lettura — `Disposition-Notification-To`,
  `Return-Receipt-To`, `X-Confirm-Reading-To` — che `invia-email` aggiunge
  quando chi chiama passa `ricevuta: true`.

  Va scritto cosa comporta, perché non è un pareggio: il tasto funzionava
  su **ogni** programma di posta e finiva in `confermata_il`, leggibile
  dal fascicolo. Le intestazioni **Mail di iPhone e di Mac non le
  implementa affatto**, Gmail le ignora sugli account normali (solo
  Workspace, se l'amministratore l'accende), dove compaiono il
  destinatario può rifiutare, e la ricevuta torna come una **mail a
  `notifiche@elitederma.it`**: non entra nel registro e non compare nella
  scheda. In pratica, per chi legge da iPhone, non arriva niente.

  La funzione `email-presa-visione` e le colonne `token_conferma` /
  `confermata_il` restano in piedi e funzionanti, non raggiunte da nessun
  link: rimettere il tasto è una riga in `componiMailRicezione`.

  Tutto questo si guarda dalla tessera **Modulo ricevuto** della fascia
  di stato, che da oggi si preme (`src/iscrizioni/Fascicolo.jsx`) — ma
  solo da quella tappa in poi, perché prima la cartella è vuota. Da lì
  si rigenera anche la copia per le iscrizioni più vecchie, con
  `{ soloPdf: true }`, che scrive il documento senza far ripartire
  nessuna mail.

  **Il codice fiscale lo calcola l'app (20/10/2026).** La scheda e il
  modulo chiedono **sesso, data e luogo di nascita** (`iscritti.sesso`,
  `data_nascita`, `comune_nascita`, `stato_nascita` — vuoto = Italia) e
  il codice lo scrive `calcolaCodiceFiscale` in
  `src/iscrizione/codice-fiscale.js`. Lo si chiedeva e basta, e **11 dei
  253 in archivio avevano la lettera di controllo sbagliata**: copiati a
  mano, con un errore che nessuno ha visto.

  Tre regole, ognuna nata da un modo di sbagliare. **Sesso mancante =
  niente calcolo**, perche' il giorno di una donna e' il giorno + 40 e un
  sesso indovinato produce un codice che *passa la lettera di controllo*
  ed e' di un'altra persona — il peggiore dei risultati, perche' nessuno
  lo mette in dubbio. **Si rifa' solo il codice che abbiamo scritto noi**:
  quello che la casella contiene se non l'ha toccato nessuno e' nostro e
  segue i dati che lo generano, mentre uno scritto, incollato o corretto
  a mano non si tocca — esiste l'omocodia e un calcolo non puo' saperla.
  Cancellato a mano resta cancellato. **Un codice che contraddice la data
  scritta sopra si segnala**, non si corregge.

  La regola di prima era «si scrive solo se la casella e' vuota», e
  produceva il caso peggiore: **il calendario del telefono parte da
  oggi**, quindi chi apriva il campo e lo chiudeva si portava il codice
  calcolato sulla data di oggi, congelato li', e sotto l'avviso che non
  torna — l'app generava un codice e poi dava torto a se stessa. Per lo
  stesso motivo una data **di quest'anno o nel futuro** adesso si dice,
  e sotto i 18 anni anche.

  **Il comune di nascita si sceglie da un elenco** (`CampoComune.jsx`).
  Era testo libero, e `codiceCatastale` vuole il nome ufficiale parola
  per parola: chi scriveva «REGGIO CALABRIA» — cioe' chiunque, perche'
  il «di» non lo dice nessuno — non otteneva nessun codice e nessun
  motivo. Ora `cercaComuni` cerca come si scrive (ogni parola e' l'inizio
  di una parola del nome, le paroline di mezzo non vanno sapute) e
  propone il comune con la sua provincia accanto, che serve a
  distinguere i quattro Paterno. Un comune fuori elenco lo dice sotto la
  casella. Niente rete: l'elenco ISTAT sta gia' nel bundle.

  Il codice fiscale *contiene* data, sesso e comune, quindi le 253 schede
  che ne avevano uno non avevano niente da chiedere a nessuno:
  `20261020120000_nascita_dal_codice_fiscale.sql` ne ha letti **242**, e
  tutti e 242 ricostruiscono esattamente le nove cifre centrali del loro
  codice. I 17 che restano — 7 senza codice, 10 col codice malfatto —
  vanno letti dal documento. I comuni e i 232 Stati esteri (codici `Z`)
  stanno in `src/comuni-regioni.js`, generato da `genera-comuni.mjs`:
  non si aggiungono a mano.

  **Quattro mail a un indirizzo inesistente (22/10/2026).** Un modulo è
  partito quattro volte verso `elitederma@europe.con` — `.con` invece di
  `.com` — ed è rimbalzato tutte e quattro, in mezzo secondo ogni volta.
  Resend accettava (la forma è valida), il registro diceva `esito: ok`,
  la fascia diceva «Modulo inviato» in verde. Il rimbalzo *era* scritto,
  in `email_inviate.rimbalzata_il`, e il fascicolo lo mostrava — ma il
  fascicolo si apriva solo da «Modulo ricevuto» in poi, cioè dalla tappa
  che non arriverà mai proprio perché la mail è rimbalzata. **Era
  registrato in un posto raggiungibile solo se il guasto non fosse
  successo.** Quattro difese, una per anello:

  - **Prima**: `src/iscrizione/email.js` (`avvisoEmail`, da `avvisoCampo`)
    segnala le code che *non esistono* e i fornitori scritti storti. Solo
    quelli: `.co`, `.cm`, `.ir`, `.lt` sembrano sviste e sono code vere, e
    una casella che dà torto a un indirizzo buono non la legge più nessuno.
  - **Dopo**: `iscritti.modulo_mail_rimbalzata_il`, scritta da
    `email-eventi`, azzerata dal primo invio riuscito. La fascia tiene il
    pallino rosso e dice «Non arrivata».
  - **Il rinvio si ferma** se l'indirizzo è *ancora* quello che ha
    rimbalzato (confronto col destinatario vero dell'ultimo rimbalzo).
    Corretto anche di una lettera, riparte.
  - **Il fascicolo si apre da «Modulo inviato» in poi**: dentro ci sono il
    registro delle mail e il link, cioè quello che si cerca quando il
    modulo non torna.

  **Quello che nessun controllo può prendere** è un indirizzo ben formato
  e sbagliato (`maria` per `mario`): lì non rimbalza niente e la mail
  arriva a qualcun altro. L'unico segnale è che il modulo non torna, e
  **oggi un modulo consegnato e mai tornato resta invisibile per sempre**
  — manca l'elenco di chi aspetta da troppo.

  **Riaprire un modulo già arrivato (22/10/2026).** La serratura è
  `modulo_ricevuto_il`; il gesto per toglierla sta nel fascicolo e chiama
  `modulo_riapri`, che **prima archivia** in `moduli_riaperture` firma,
  documenti, contratto, PDF, data e stato, e solo dopo sblocca — così il
  guasto del 19/10 (seconda spedizione che sovrascriveva) non può
  tornare. Il tasto è spento finché la copia firmata non è stata
  generata, `contratto_firmato` torna vuoto apposta (si firma il testo di
  adesso), e la mail **non riparte da sola**.

  **Senza firma non si spedisce (22/10/2026).** `modulo_salva` non
  controllava niente: accettava un modulo senza firma, segnava
  `modulo_ricevuto_il` e faceva partire la conferma col PDF — un
  contratto non sottoscritto, archiviato. La pagina teneva già spento il
  tasto, ma **un controllo che vive solo nel browser non è un controllo**.

  **Il link si può ripassare a mano (22/10/2026)**, dal fascicolo, con la
  traccia in `moduli_link_copiati`: chi l'ha preso e quando. Serve quando
  la mail è consegnata ma non arriva (posta indesiderata). **Non** segna
  il modulo come inviato — era il peccato di `segnaInviatoAMano` — e
  sparisce quando il modulo è tornato.

  **Il link del modulo vale una volta sola (19/10/2026).** `modulo_salva`
  si fermava solo davanti a un'iscrizione già *confermata*, ma fra «il
  modulo è arrivato» e «l'iscrizione è confermata» passa l'acconto: in
  mezzo chi riapriva la mail poteva rifirmare e rispedire, e la seconda
  spedizione **riscriveva** `firma_path`, `doc_fronte` e `doc_retro`
  (quelli arrivano pieni, il `coalesce` non li protegge) mentre
  `contratto_firmato` e `modulo_ricevuto_il` restavano della prima. Il
  PDF archiviato avrebbe mostrato una firma e nel secchio ce ne sarebbe
  stata un'altra.

  Adesso la serratura è `modulo_ricevuto_il`, su tutti e due i lati:
  `modulo_vista` non apre la pagina e restituisce `motivo`
  (`confermato` | `gia_inviato`) perché le due cose meritano due frasi
  diverse, `modulo_salva` rifiuta, la tessera di invio della fascia non
  si preme più e `eseguiInvio` ricontrolla sulla riga riletta. Se serve
  far rifare un modulo **oggi non c'è modo**: va aggiunto un gesto
  apposta, deliberato.

  **Il regolamento va aperto e richiuso prima di firmare.** Non dimostra
  che sia stato letto — niente lo dimostra — ma toglie il caso in cui si
  scorre, si spunta «ho letto» e si firma senza sapere che esiste. Fino
  ad allora dichiarazioni spente e, al posto della lavagna della firma,
  un riquadro che dice perché.

  **La bozza resta sul telefono di chi compila.** Il modulo si apre quasi
  sempre dentro la finestra interna dell'app di posta, e quella finestra
  si chiude da sola: basta aprire la fotocamera per allegare il documento
  e cambiare idea. Risposte e spunte vanno in `localStorage`
  (`modulo-bozza-<token>`), si ripristinano all'apertura con un avviso, e
  si cancellano appena il modulo parte. Le foto no: un file non si mette
  da parte.

  **Il campo del documento non si apre più da codice.** Era un input
  nascosto (1×1, `pointer-events: none`) aperto con `.click()`: su iPhone
  funzionava una volta sola, e chi entrava in fotocamera e tornava
  indietro non riusciva più ad allegare niente — unica via d'uscita,
  chiudere la pagina e rifare il modulo da capo. Ora il tasto **è** il
  campo, dentro una `label`: il tocco arriva all'input senza passare da
  JavaScript, che è l'unica forma che iOS accetta sempre.

  **E un invio fallito non cancella più il modulo.** `errore` (non sono
  riuscito ad aprire) ed `erroreInvio` (non sono riuscito a spedire)
  erano la stessa variabile, e il controllo sul primo esce *prima* di
  disegnare il modulo: un rifiuto in fase di invio sostituiva l'intera
  pagina con «Qualcosa non ha funzionato», portandosi via tutto quello
  che era stato scritto e firmato.

  **Registro e invii automatici (15/10/2026).** Ogni invio lascia una riga in
  `email_inviate`, anche quando fallisce. Un indice unico *parziale*
  (`chiave_modello + iscritto_id`, solo `automatica and esito = 'ok'`) impedisce
  a una mail automatica di partire due volte, lasciando però che il tasto a mano
  rimandi quante volte serve. `email_regole` dice *quando* parte cosa
  (`scarto_giorni` negativo = prima dell'evento) e **nasce sempre spenta**. Il
  lavoro notturno è la edge function `email-programmate`, che con
  `{ "prova": true }` dice solo cosa partirebbe senza mandare niente — è il
  pulsante «Guarda cosa partirebbe oggi». La composizione sta in
  `supabase/functions/_shared/email.js`, importata **sia** da App.jsx **sia** da
  Deno: due copie vorrebbero dire che l'anteprima mostra una mail e l'allieva ne
  riceve un'altra.

  **Il cron è acceso dal 16/10/2026** (`email-programmate-giornaliero`, `0 6 * * *`),
  e la policy di `email_regole` è `to authenticated`. Ma **non parte niente**:
  l'unica regola che esiste (`dettagli_organizzativi`, −3 giorni dall'inizio
  corso) è spenta, e il giro di prova risponde «Nessuna regola accesa.»

  Come si autentica il cron, e perché non con la service role key: la funzione
  confronta il gettone ricevuto con la propria `SUPABASE_SERVICE_ROLE_KEY`
  carattere per carattere, e il JWT `service_role` che il vault ha da agosto
  (`fic_service_key`) è di prima del passaggio alle chiavi nuove — provato, 403.
  Mettere dentro quella giusta voleva dire far passare da una chat o da un file
  una credenziale che scavalca ogni policy. Quindi il cron manda **due** header:
  `Authorization: Bearer <JWT anon>`, che serve solo a passare il cancello
  `verify_jwt` di Supabase, e `x-cron-token`, un gettone di 32 byte **nato dentro
  Postgres** (`gen_random_bytes`) e mai uscito dal database, che la funzione fa
  verificare a `public.email_cron_ok` — `security definer`, eseguibile solo da
  `service_role`, così la chiave pubblicabile del bundle non lo può usare come
  oracolo. Verificato: gettone giusto 200, inventato 403, assente 403.
  Per rigenerarlo: cancellare la riga `email_cron_token` dal vault e rieseguire
  `20261016133139_email_cron_gettone.sql`.

  Gli altri cinque lavori notturni del progetto si limitano a mandare un JWT del
  progetto e si fidano del cancello: le loro funzioni non controllano nient'altro.
  Per una che spedisce posta a nome nostro non bastava.
- **Il testo del contratto si corregge dall'app (16/10/2026).** Regolamento,
  informativa privacy e consensi stanno in `src/iscrizione/contenuto.js`,
  trascritti parola per parola dal modulo del sito. Da Setting → Modulo di
  iscrizione → **Il contratto** si leggono per intero e si correggono; la
  correzione va in **`modulo_iscrizione_testi`** (`chiave`, `corpo` jsonb), che è
  la seconda tabella con una sola policy `to authenticated`.

  Come `email_modelli`: **riga mancante = vale il testo del codice**. La tabella
  nasce vuota apposta, e «Rimetti com'era» cancella la riga invece di riscrivere
  il testo. Quello che una persona firma non può dipendere dal fatto che una
  select sia andata a buon fine.

  Qui niente si salva da solo: sono clausole contrattuali, e una parola cambiata
  uscendo da un campo è una cosa di cui nessuno si accorge. Si entra in
  correzione, si scrive, si preme Salva.

  **Attenzione a cosa cambia davvero.** Oggi `contenuto.js` lo legge solo questa
  pagina: il modulo che l'allieva riceve **non esiste ancora** (è la Fase 2).
  Correggere il testo adesso prepara quel modulo, non cambia niente di ciò che
  gira oggi.
- **`.env` non è mai stato committato**, `.gitignore` corretto, nessuna chiave nella
  storia git. Il repository è però **pubblico** su GitHub.
- **L'SSO di Vercel risulta attivo nelle impostazioni ma non blocca.** L'API dice
  `ssoProtection: enabled`, `deploymentType: all_except_custom_domains`. Provato
  davvero, il 5 settembre 2026, con una `curl` senza cookie né sessione:

  ```
  GET https://elitederma-calendario.vercel.app/  ->  200, index.html vero
  GET /assets/index-CZlCCs46.js                  ->  200, 2,2 MB
  ```

  Dentro quel bundle c'è la chiave pubblicabile del progetto Supabase
  (`sb_publishable_…`). Chiunque conosca l'indirizzo la scarica in due comandi.

  **Messo insieme al punto sulle policy, questo significa che oggi chiunque su
  internet può leggere e scrivere l'intero database** — anagrafiche, pagamenti,
  allegati degli allievi. Non è un rischio teorico: la chiave è pubblica e le
  policy dicono `to anon using (true) with check (true)`.

  La versione precedente di questo file dava l'SSO come "l'unica barriera". Non
  è una barriera: non c'è. Chiudere le policy non è più un passo di igiene, è
  la cosa che manca.

- **In Home ci si entra tutti (21/10/2026).** Chi entrava con la sola password
  venditore atterrava dritto sulla Dashboard venditori. Aveva senso quando le
  password erano poche e i permessi non esistevano; adesso la Home mostra le
  aree che spettano a quella persona, e saltarla vuol dire non sapere di
  averle. Premendo «Dashboard venditori» la dashboard resta **bloccata sui
  propri dati** (`apriLoginVenditore` riconosce `utenteLoggato.venditoreId`), e
  `operatoreCorrente` sa chi opera anche senza `venditoreLoggato`. Resta un
  solo salto, voluto: il profilo *kiosk* (Gestione utenti → Solo calendario),
  che ha Home/Indietro/Avanti nascosti e in Home resterebbe intrappolato.

Regola operativa: dati di allievi (nome, residenza, email, pagamenti) sono materia
GDPR. Ogni modifica che li tocca passa da una verifica delle policy prima del merge.

### Regolamenti e l'assistente flottante (25/10/2026)

Le decisioni prese nel tempo — prezzi, sconti, procedure, cosa fare
quando — vivevano nelle chat. Ora stanno in **Regolamenti**, tessera in
Home con la sua casella nei permessi (`regolamenti` in `TASTI_HOME`;
programmatore e amministratore la vedono comunque). Chi amministra
**scrive** le schede (`src/regole/PaginaRegolamenti.jsx`, tabella
`regolamenti`: titolo, argomento, testo, `visibile_a`, `decisa_il`,
`attivo`); gli altri le leggono. **Nasce vuota, per scelta del titolare**:
la riempie lui, scheda per scheda.

L'**icona flottante** in basso a destra (`AssistenteRegole.jsx`) c'è per
chiunque abbia fatto accesso, tranne il profilo kiosk. **Dal 3/11/2026
risponde anche su come funziona l'app e sui dati delle aree che quella
persona vede**: vedi «L'assistente risponde anche sull'app e sui dati»
più avanti. La edge function
`assistente-regole` (Haiku, `getUser` obbligatorio: senza sessione 401,
verificato) passa al modello **solo** le schede attive visibili a quel
ruolo e la domanda — niente dati di allievi né di vendite — e gli impone di
rispondere **solo** con quello che c'è scritto, citando le schede. Se
nessuna risponde lo dice e segna `senza_risposta`: quelle domande finiscono
in `regolamenti_domande` e compaiono in fondo alla pagina per chi scrive,
con un «Fatto» quando la scheda è stata scritta. È da lì che le FAQ si
costruiscono dalle domande vere. Il registro lo scrive solo la funzione;
l'app lo legge e cancella. Prove in `prove/regolamenti.test.jsx`.

**Due registri, dal 25/10/2026 sera.** Il titolare ha chiesto «un po' più
di intelligenza, non solo una cosa macchinosa»: l'assistente (ora Sonnet)
risponde **dalle regole** quando una scheda copre la domanda, e quando non
c'è **ragiona** col venditore sul caso — domande di chiarimento, come lo
gestirebbe, i rischi — dicendo sempre che è un ragionamento e che prima di
agire va sentito chi amministra. L'etichetta nel pannello lo distingue
(«Un ragionamento, non una regola scritta», bordo blu; dalle regole, bordo
oro). La cronologia va al modello come veri turni. `senza_risposta` resta
vero per ogni domanda di regola non coperta, anche se ha ragionato: è così
che l'elenco delle regole mancanti continua a riempirsi.

**Le disposizioni dette in dialogo diventano schede** (25/10/2026 sera).
Quando chi amministra dà una disposizione all'assistente («da oggi in aula
lo sconto è il 10% con carta»), la funzione rimanda `proposta_regola`:
titolo, argomento, testo scritto come regola, per chi vale, e la scheda
esistente che contraddice (`sostituisce`). Il pannello la mostra
modificabile con «Salva come regola»; a voce basta «sì» / «salva». Niente
si scrive da solo: la decide il titolare, l'assistente la mette in bella.
Salvata, la scheda sostituita si **spegne**, non si cancella. In fondo a
Regolamenti, accanto a «Fatto», c'è il **cestino** per le domande di prova.

**E si parla con l'assistente** (`src/regole/voce.js`, 25/10/2026 sera):
il microfono nel pannello apre una conversazione a mani libere come quella
dell'app di Claude — ascolta, manda la frase, **legge la risposta** con la
voce italiana di sistema, torna in ascolto; un tocco mentre parla lo
interrompe, il tasto la chiude. Il modello legge e scrive testo: la voce
sono le due cose che il browser sa già fare (Web Speech API e
`speechSynthesis`), zero fornitori e zero voce verso terzi. Il limite è lo
stesso del tasto «Detta»: su iPhone il riconoscimento del browser è
capriccioso. Per la qualità della voce di Claude su iPhone servirebbe una
trascrizione esterna (Whisper, Deepgram): fornitore in più, costo, privacy —
**decisione del titolare, non presa**.

**La voce naturale** (25/10/2026 sera, chiesta dal titolare: «non mi
interessa poter scegliere la voce ma solo la voce naturale»). Il telefono
non ce l'ha: la edge function `leggi-voce` manda il **testo** della
risposta a OpenAI (`gpt-4o-mini-tts`, voce «nova», secret
`OPENAI_API_KEY`) e restituisce l'audio, che il pannello suona
(`leggiNaturale` in `voce.js`). Esce solo il testo, mai la voce di chi
parla. **Senza chiave la funzione risponde 503 e si torna alla voce del
telefono**: la conversazione non si ferma per una voce. La tendina di
scelta della voce è stata tolta; resta l'ordinamento che preferisce le
voci italiane migliorate per il ripiego. La chiave la crea il titolare su
platform.openai.com e la mette nei secret di Supabase, mai in chat.

**Le regole si dettano** (`src/regole/Dettatura.jsx`): un microfono accanto
al testo, con il riconoscimento vocale **del browser** (Web Speech API,
`it-IT`): niente server, niente costi, e dove il browser non lo ha il tasto
non compare. La frase si **accoda** al testo quando il browser la dà per
definitiva, così si detta, ci si ferma, si corregge a mano e si riprende.

**E si sistemano** («✨ Sistema il testo», edge function `sistema-testo`,
Haiku, `getUser`): corregge ortografia e punteggiatura e rende la frase
chiara **senza cambiare cifre, percentuali, date e senso** — se un passaggio
è ambiguo lo lascia e lo dice nelle note. La proposta compare sotto, e si
sceglie «Usa questo testo» o «Tieni il mio»: niente si sostituisce da solo,
sono regole che altri applicheranno alla lettera.

**E hanno «↶ Indietro» e «↷ Avanti»**: ogni cambiamento del testo — battuto,
dettato, sistemato — entra in una pila, e i tasti battuti di seguito entro
un secondo contano come un passo solo. Nato perché una cancellazione
sbagliata in un testo dettato per dieci minuti non si rifà a voce.

### Il metodo di pagamento si corregge, ma non su Stripe (27/10/2026)

In Vendite al banco la colonna **Incasso** è una tendina (POS, Contanti,
Buono Amazon) con conferma dentro la riga: il totale non si tocca, si
sposta solo la ripartizione imponibile/IVA. C'era già; da oggi è **solo
di chi amministra** (programmatore, amministratore): le master vedono il
metodo scritto e la rettifica la fa l'ufficio. E su una vendita
**incassata con Stripe** la tendina non c'è per nessuno: i soldi sono sul
conto, e rietichettarla «contanti» la toglierebbe dalle fatture da
emettere e la metterebbe in una busta che non li ha mai visti. Lo vieta
anche il database (`vendite_shop_metodo_non_si_cambia_se_stripe`, che
guarda `pagamenti_pos.pagato_il` per vendita o per codice; provato sulla
vendita di Lia: rifiutato).

**E sistema la busta** (stesso giorno, chiesto dal titolare: «aggiorna pure i
contanti che uno si aspetta in busta»). Fatture da emettere, provvigioni e
prima nota leggono il metodo dal vivo; la busta della classe no, perché il
suo importo si congela quando rientra in cassa. Quindi da contanti a carta
la vendita **esce dalla busta** con la stessa logica della cancellazione
(`sganciaDallaBusta`, condivisa): busta in cassa → si riapre, o se ha già
appendici il suo importo scende; da carta a contanti **entra nel contante
atteso**, senza numero di busta, e il Riepilogo la mette nella busta aperta
o nell'appendice. La riga lo dice **prima** di confermare.

### Iscrivi allievo: il modulo non si carica più, parte dall'app (29/10/2026)

Tolti dalla scheda dell'allievo l'area «Carica modulo di iscrizione», il
tasto «Leggi dati dal modulo» e le due funzioni che li servivano; dalla
pagina Iscrizione allievi il vecchio link al modulo del sito
(`elitederma.eu/modulo-iscrizione-corsi`) e, nelle tappe, le frasi «invia
il link» e «carica il modulo compilato». La strada è una: dalla scheda
si preme «Invia il modulo», l'allieva lo firma dal telefono, torna
firmato nella scheda. Il testo di quella pagina vive in `normative_testi`
(`iscrizione_allievi`), che comanda sul testo di partenza nel codice:
corretti tutti e due. Resta, in sola lettura, il link ai moduli cartacei
caricati in passato (`iscritti.file_iscrizione`).

### La quota coordinatore, intestata a una persona (28/10/2026)

Esisteva dal 1° al 14 ottobre come «percentuale del coordinatore» senza
nome (0,25%, poi 0,5%) e si confondeva con la quota venditore: tolta il
14/10. Il titolare l'ha rivoluta, **di qualcuno**: in **Setting → Corsi →
Quota coordinatore** si scelgono la persona (Elena), la percentuale sul
pattuito di ogni iscrizione e da quale data di inizio corso vale; si
salva in `impostazioni_layout_tabelle` (`quota_coordinatore`), con un
tasto e non da sola. In **Commissioni sui corsi** — anche nella Dashboard
venditori, dov'è la scheda che Elena legge — compare in cima una scheda
sua, separata, con **solo mese e quota**: i mesi passati con il loro
importo, il mese in corso come «Maturato al 28 ottobre 2026: …» (cresce
con le iscrizioni), **nessun mese futuro**. Chi la prende vede quanto le
spetta, non da quante iscrizioni né su quale pattuito. L'**analisi**
(iscrizioni, pattuito, totale, calcolata sui valori scritti nei campi,
anche prima di salvare) sta dentro Setting → Quota coordinatore. Il calcolo è
`quotaCoordinatorePerMese`, vivo (non congelato), e **non è un costo
della classe**. Impostato il 28/10/2026: Elena, 0,5%, corsi dal
01/10/2026. Prove in `prove/quota-coordinatore.test.jsx`.

### E quella scheda la vedevano tutti (28/11/2026)

Il titolare: «le commissioni sui corsi di Elena le vedono tutti.
allarme». Vero. **La scheda non aveva nessuna condizione**: stava dietro
al solo `mesiCoordinatore.length > 0 &&`, quindi la leggeva chiunque
aprisse la linguetta «Commissioni sui corsi» della Dashboard venditori.

**Misurato prima di toccare niente:** quella tessera ce l'hanno
**quattordici venditori**, Elena compresa — cioè tredici persone che
leggevano, mese per mese, quanto spetta alla quattordicesima. Il
compenso di una persona, in chiaro, a tutta la squadra.

**La regola era già in quella pagina, due riquadri sopra:**
`PannelloNotifiche` si mostra solo a chi è entrato come sé stesso
(`venditoreBloccato?.id === venditoreSel.id`), e per lo stesso motivo —
accendere le notifiche di un altro dal proprio telefono. Qui la stessa
cosa: `vedeQuotaCoordinatore` dice che **la vede chi la prende, o chi
amministra**, cioè chi la paga. Agli altri non compare niente, nemmeno
un riquadro che dica «qui c'è una scheda che non puoi vedere»:
racconterebbe comunque che quella persona prende una quota.

**L'IDENTITÀ È QUELLA BLOCCATA, MAI QUELLA DELLA TENDINA**, ed è il
primo modo di riaprire il buco credendo di averlo chiuso. Nello stato
con la tendina — quella da cui si scegli un venditore — ci arriva
**chiunque non sia l'utente generico**: lo decide `apriLoginVenditore`
su `chiave_sistema !== "__user"`, non il ruolo. Quindi leggere
`venditoreSel` vorrebbe dire che basta scegliere ELENA dalla tendina per
aprire la sua scheda. Per la stessa ragione «amministra» è
`programmatore || amministratore` e **non** l'assenza del blocco: la
dashboard adesso riceve `ruoloUtente`, che prima non le arrivava.

**E L'ID VIENE PRIMA DEL NOME.** L'impostazione ha sempre salvato il solo
`personaNome`, e da oggi quel nome decide anche chi vede la scheda — ma
un nome non è un'identità. **Elena ne ha due**: il venditore «ELENA» e
l'utenza d'ufficio «Elena Rocca», collegate dallo stesso
`utenti_app.venditore_id`. Un confronto sul nome di chi è entrato
l'avrebbe esclusa proprio dalla scheda che è sua, perché da quella porta
il nome che arriva è «Elena Rocca». Quindi la riga porta ora anche
`personaId` (migrazione `20261128120000`, scritto solo dove il nome
combacia con **un** venditore solo: un id sbagliato non è un id
mancante, nasconderebbe la scheda a chi la prende e la mostrerebbe a
un'altra). Il nome resta come ripiego per un coordinatore che fra i
venditori non c'è, e in quel caso Setting lo **dice in giallo** invece
di tacere. Da Setting l'id si scrive da sé a ogni salvataggio.

Nessun importo si muove e non cambia chi prende la quota: cambia da cosa
si riconosce chi la legge.

Prove in `prove/quota-coordinatore-la-vede-chi-la-prende.test.jsx` (16):
la regola e i suoi bordi, la scheda **montata per davvero** nei tre casi
— un altro venditore che non vede la scheda e non legge nemmeno il nome,
Elena che la vede con le sue righe, chi amministra che la vede anche
guardando la dashboard di un altro — e le guardie che rileggono
`src/App.jsx`: la condizione nuda che non deve tornare, l'identità che
viene dal venditore bloccato e non dalla tendina, il ruolo che arriva da
chi monta la dashboard. **Provata rossa** rimettendo il buco: cadono tre
prove, compresa quella montata.

**Una cosa da sapere per chi cerca guasti simili:** una prova che monta
una pagina questo buco non l'avrebbe mai visto da sola. Il componente
mostrava fedelmente quello che gli arrivava — mancava una *condizione*,
e la condizione la decide chi lo monta. È la stessa famiglia del
19/11/2026 («è anche venditore» e «venditore collegato»): il difetto sta
nel collegamento, e lì arrivano solo le guardie che rileggono il codice.

**E POI LA SEZIONE INTERA È SPARITA PER GLI ALTRI** (28/11/2026, poche
ore dopo). Messo davanti alla misura, il titolare ha deciso più in
grande di quello che gli avevo proposto, parola per parola:
«commissioni sui corsi è una sezione aperta solo ad elena che ha una
percentuale sui corsi. fine. gli altri neppure devono sapere che
esiste».

Quindi non si nasconde la scheda dentro una linguetta che tutti vedono:
**si toglie la linguetta**. Una tessera che si apre su una pagina vuota,
o che dice «non puoi vedere questo», racconta comunque che qualcuno
prende una percentuale sui corsi. La decide la stessa
`vedeQuotaCoordinatore`, e il contenuto resta chiuso anche se la
linguetta fosse rimasta accesa da prima — nascondere un tasto non è
chiudere una porta.

**Conseguenza voluta, e va saputa: un venditore non vede più le proprie
quote in nessun posto dell'app.** Controllato prima di dirlo: «Le tue
iscrizioni» non le mostra. Era la richiesta, non una dimenticanza.

**E QUELLA PAGINA MOSTRAVA PIÙ DI QUELLO CHE SEMBRAVA.** Il conto dei
mesi (`mesi`) non filtra per chi guarda: somma `quota_venditore` di
**tutte** le iscrizioni. Quindi ogni venditore leggeva il monte
commissioni di ogni classe — misurato: a ottobre **8.835 € su 99
iscrizioni** spalmati su 14 venditori, con la fetta più grande da
**3.710 €**. Non è stato filtrato: la pagina adesso la apre solo chi la
deve leggere, e per Elena e per chi amministra quella vista d'insieme è
giusta.

**LIQUIDARE È UN ATTO CONTABILE, e non aveva nessun controllo.**
«Liquida» congela un importo e dichiara che quel mese è stato pagato;
«Riapri» cancella la riga. Li poteva premere **qualunque** venditore che
aprisse la linguetta, e la riga che nasceva non diceva chi avesse
premuto. Dal 28/11 i due tasti sono di chi amministra e la riga porta il
nome dell'operatore, che lo storico mostra accanto alla data
(«liquidato il … da …»). Migrazione `20261128130000`, applicata: una
colonna, rollback dentro.

**Nessun dato da rimettere in pari:** `commissioni_corsi_liquidazioni`
è **vuota** (zero righe, misurato prima di toccare), quindi nessuno
l'aveva mai premuto — e una firma messa «per coerenza» su una
liquidazione mai avvenuta sarebbe un fatto inventato.

**Una prova esistente è andata rossa, giustamente:** quella del
14/11/2026 premeva «Commissioni sui corsi» montando Mario, cioè una
tessera che da oggi lui non ha. Adesso preme «Le tue iscrizioni» — lo
spostamento dell'acceso è quello che quella prova guarda — e accanto c'è
una prova nuova che pretende che per lui quella tessera non esista.

### Le liste delle password si archiviano (28/11/2026)

Il titolare: «possiamo mettere vicino alla lista dove sono le password di
ogni utente il tasto archivia, che le mette in una lista di archiviati
senza cancellarne i dati e almeno pulisco le liste?».

**Misurato prima di toccare niente, e non era una pulizia estetica:** 22
venditori, 19 master, 8 assistenti, 7 utenze — **56 righe**, e sui
venditori **tutti e 22 hanno una password che apre l'app**. Tre non hanno
mai chiuso un'iscrizione (MARIA LAURA, MARIO, VALENTINA) e sette sono
fermi da agosto o prima, mentre in cima ce ne sono cinque che lavorano
ogni settimana. Sono porte aperte di cui nessuno ricorda il perché.

**PERCHÉ NON SI CANCELLA**, ed è la ragione per cui il titolare ha chiesto
l'archivio e non il cestino: queste righe sono la storia di chi ha
venduto, tenuto un corso, firmato un consenso o incassato. `iscritti` le
nomina — **per NOME**, in `tutor` — `corsi_date.master_id` le punta, e
punti, provvigioni e commissioni le contano. Cancellarne una vuol dire
staccare quelle iscrizioni dal loro venditore.

**ARCHIVIATO VUOL DIRE CHE LA PORTA SI CHIUDE**, deciso da lui messo
davanti alle due strade. La lista si pulisce **e** la password non apre
più niente. L'altra strada — pulire la lista e lasciare la password buona
— è la peggiore delle due: l'accesso resta aperto e quella riga non si
vede più da nessuna parte, quindi nessuno se ne accorge. È la regola che
questo file ripete da ottobre: nascondere un tasto non è chiudere una
porta.

**Dove vive quella serratura, detto con precisione:** nel **Gate** di
`App.jsx`, cioè dove vive la password. Con un account Supabase solo per
tutto lo staff (§ 4) l'accesso non è un accesso del database e una policy
non può distinguere una persona dall'altra: **non è una serratura più
profonda di quella che protegge la password stessa**, e va saputo. Il
giorno in cui i ruoli passeranno dal JWT diventa una policy.

**TRE COLONNE E NON UNA** (migrazione `20261128160000`, applicata, nessun
dato toccato — 56 righe, zero archiviate): `archiviato_il` dice da quando
(«da quando questa persona non entra più» è la prima domanda davanti a un
accesso che non funziona), `archiviato_da` **chi** ha premuto — come
`liquidato_da` di stamattina, perché togliere un accesso è un atto e un
atto senza un nome non si spiega a nessuno — e `archiviato_motivo` il
perché, che fra sei mesi è l'unica cosa che distingue «ha smesso» da
«archiviata per sbaglio». Il motivo è **facoltativo**: si batte Invio e si
archivia, perché il senso del tasto è pulire una lista in fretta;
obbligarlo vorrebbe dire una frase inventata ogni volta.

**UNA PASSWORD, DUE PORTE: l'archivio segue la persona, non la riga.** Una
master con un venditore collegato ha **una** password sola — quella della
master, ricopiata sulla riga del venditore (`allineaPasswordVenditore`).
Archiviandone solo una, quella password continuerebbe ad aprire l'app
dall'altra porta: lista pulita e cancello aperto. Quindi le due righe si
archiviano insieme e insieme si ripristinano (`righeCollegateDaArchiviare`).
Un'**utenza d'ufficio** collegata a un venditore **non segue**, ed è
voluto: quella è una password di un altro mestiere — Raffaele fa ufficio e
vende — e chiuderla di nascosto sarebbe una sorpresa.

**LE TRE RIGHE DI SISTEMA NON SI ARCHIVIANO.** «Utente generico»,
«Amministratore», «Programmatore» non sono persone, sono identità
condivise: archiviare la prima vuol dire che nell'app non entra più
nessuno. Il tasto vive sotto `!sistema`, come l'Elimina che gli sta
accanto — e **Archivia viene prima**, perché dei due è quello che si
disfa.

**CHI È IN ARCHIVIO LO LEGGE, invece di credere di aver sbagliato a
battere.** La sua password è quella giusta e non apre più niente:
«Codice non corretto» lo manda a riprovarla, poi a farsela ridire, e
infine a segnalare un guasto che non c'è. Ora si legge «questo accesso è
stato archiviato: la password è giusta, ma non apre più l'app». Non si
rivela niente a nessuno — chi batte quella password è la persona che ce
l'ha.

**E CHI VIENE ARCHIVIATO MENTRE È DENTRO non resta dentro.** Il Gate non
lo fa più entrare, ma la sessione vive nel browser: la rilettura dei
permessi all'apertura (7/11/2026) adesso legge anche `archiviato_il` e
**esce**, invece di lasciar lavorare un accesso che non c'è più.

**SPARISCE DOVE SI SCEGLIE, RESTA DOVE È GIÀ SCRITTO** (seconda decisione
sua). Dieci tendine filtrate — il master di una classe in Operativo corsi
e nella scheda corso, il master alla creazione del corso, il «venditore
collegato» dei due pannelli, i selettori delle due dashboard, l'accesso
venditore, la persona della quota coordinatore, chi firma il reperimento
di una modella, e il **tutor** di un'iscrizione.

**La sola accortezza che conta è `daScegliere`:** un archiviato non si
può più scegliere, **ma quello già scritto su quella riga resta in
elenco**, marcato «(archiviato)». Una tendina che non contiene il valore
che sta mostrando lo cancella al primo tocco — è la lezione del
14/11/2026 sui kit spenti, e qui sarebbe peggio: il legame fra
un'iscritta e il suo venditore è **il nome**, quindi un nome sparito
dalla tendina si porterebbe via la provvigione al primo salvataggio della
scheda. Per questo `daScegliere` confronta sia l'id sia il nome.

**Due conseguenze volute, e vanno sapute.** La prima: dai selettori delle
due dashboard un archiviato non si scegli più, quindi la sua pagina non
si apre da lì — i suoi numeri però restano in Statistiche venditori, in
Commissioni e nelle classi passate, e dall'elenco «Archiviati» si rimette
in servizio con un tasto. La seconda: le tre liste di chi può firmare il
reperimento che arrivano dalla **pagina pubblica** delle modelle
(`modelle_vista`) **non portano** `archiviato_il`, quindi di là un
archiviato compare ancora. Cambiare quella funzione vuol dire toccare una
`security definer` di una rotta pubblica per un guadagno estetico: non è
stato fatto.

**L'elenco unito dei venditori porta l'archivio della master**, o una
flaggata «è anche venditore» e messa in archivio resterebbe nelle tendine
dei venditori, che leggono quell'elenco e non la tabella `master`.

**E l'archivio si scrive contando le righe cambiate** (`.select("id")`):
un update senza select dice «va bene» anche a zero righe, e qui vorrebbe
dire una lista che sembra pulita con la porta ancora aperta.

Prove in `prove/archivio-delle-liste.test.jsx` (28): le regole e i loro
bordi (la colonna assente che vale «in servizio», il già scelto per id e
per nome, il motivo vuoto che non diventa una frase), le pagine **montate
e premute** — la lista senza gli archiviati, «Archiviati (1)» che si apre
e dice chi/quando/da chi/perché, la sezione che non c'è quando l'archivio
è vuoto, il tasto che scrive **solo** le tre chiavi e su quella riga, la
domanda annullata che non scrive niente, la master che trascina il suo
venditore — la tendina del tutor nella scheda vera, e le **guardie che
rileggono `src/App.jsx`**: tutte e quattro le select del cancello devono
chiedere `archiviato_il` e tutte e quattro le ricerche devono escludere
gli archiviati. **Provate rosse** rimettendo il buco: cadono sei prove,
fra cui quella della colonna mancante — che è il modo in cui questo si
riaprirebbe davvero, perché `undefined` non dà nessun errore e fa entrare.

**Provato anche sul database vero, in transazione annullata:** archiviato
MARIO, il cancello con la sua password trova **zero** righe, in lista
restano 21, le iscrizioni che lo nominano non si muovono. Dopo il
rollback: 22 righe, zero archiviate.


### «Il tasto non funzionava»: la contabilità della master non contava la merce (29/11/2026)

Il titolare: «ieri la master Andrea Paura non è riuscita a mettere pagato
nella scheda della contabilità corso di un allievo. L'allievo ha pagato e
il tasto non funzionava». E poi, sul rimedio: «sistema la faccenda del
totale inclusi i prodotti».

**IL TASTO NON SI È ROTTO: NON C'ERA.** L'unico tasto con cui una master
segna «pagato» sta nella pagina **Contabilità Classe**, e quella tessera
compare solo dove l'ufficio ha acceso **A.C.M.** su quella edizione.
Sulla sua classe di ieri — LAMIN IND SOPRA+IKE a Napoli del 28/11, una
sola iscritta, saldo 395 € in contanti — A.C.M. è **spento**, e lo era
già ieri: su quella riga non è passata nessuna scrittura né ieri né oggi.

**E il server lo conferma: da lei non è arrivato niente.** In tutta la
giornata le aperture di una Contabilità Classe sono state **due** e le
pressioni del tasto **tre**, tutte e tre riuscite (risposta `true`,
quattro byte) — ed erano di un'altra classe, il MICRO BASE di Roma di
ELIA CITO: alle 08:14, 08:15 e 08:16, tre allieve segnate incassate, e in
archivio ci sono tutte e tre con `saldo_incassato_il` del 28/11. Su
`iscritti` non è passata **nessuna** altra scrittura, di nessun tipo.
Quindi il meccanismo funziona; quello che mancava era il tasto sulla sua
schermata. **Lei se l'aspettava** perché ce l'ha avuto: A.C.M. era acceso
sulle sue classi del 20/09, 10/10, 23/10, 24/10 e 15/11, ed è spento sul
21/11, sul 28/11 e su tutte e otto le sue classi di gennaio-marzo. In
archivio è spento su **104 classi su 138**. **Chi tiene l'interruttore
resta l'ufficio, e questa è una decisione del titolare del 10/09/2026**
(«quella pagina mostra quanto ha pagato ogni allievo: è l'ufficio a
decidere quando la master può vederla, edizione per edizione»): non è
stata toccata.

**MA MISURANDO È VENUTO FUORI UN BUCO VERO, e quello è stato chiuso.**
Dal 25/11/2026 «quanto questo allievo deve dare al corso» lo dice una
funzione sola, `daIncassareAlCorsoDi`: saldo + modelle + dermografo
pagato col corso + materiale prenotato. Le pagine dentro l'app erano
state sistemate quel giorno; **questa, che è l'unica che la master ha
davvero in mano, no** — il conto era lo stesso, ma `master_vista` non
mandava i campi del dermografo e del materiale. È la trappola del
16/11/2026 scritta in jsonb: **chiave assente = colonna non chiesta**.
Non dà nessun errore — arriva `undefined`, il conto lo legge come zero, e
la pagina mostra con sicurezza una cifra più bassa di quella vera.

Cosa costava, sulla classe che parte domani (**PMU BASE ROMA del 30/11**,
A.C.M. acceso, master ANDREA PAURA): **GIUSEPPA PENNINO** deve dare 390
di saldo + 60 di modella + **650 di dermografo «con il corso»** + 60 di
aghi prenotati = **1.160 €**. La contabilità della master diceva **450**.
Settecentodieci euro che non si vedevano, e dentro c'è una macchina che
il pacco porta in aula: esattamente il rischio che il titolare aveva
nominato il 25/11 — «si rischia che non venga pagato il dermografo ma
venga ugualmente consegnato».

**E c'era un secondo effetto, peggiore del numero sbagliato: a zero la
fascia NON SI PREME.** È giusto che non si prema (segnare «incassato» una
cifra che non esiste non vuol dire niente), ma un allievo la cui unica
cifra da incassare era il dermografo o il materiale si presentava con
«Da incassare 0,00», senza nessun tasto e senza nessuna spiegazione. Il
tasto non è che non funzionava: non c'era, e la pagina non lo diceva.

Quattro cose, e ognuna è un modo in cui questo si vedeva o non si vedeva:

- **le dieci chiavi della merce** (migrazione `20261129120000`, applicata,
  nessun dato toccato): dermografo e materiale arrivano alla pagina, e con
  essi il totale giusto e le due righe lette **voce per voce** in «Dati
  operativi», col prezzo e col metodo — che è la forma scelta dal titolare
  il 25/11 («non potevi elencare i prodotti in alto in colonna?»);
- **costi, sconti e imponibili restano fuori**, ed è il patto di questa
  pagina dal 17/09/2026: solo i campi che la pagina disegna. Una prova
  pretende che `dermografo_imponibile`, `dermografo_sconto` e
  `dermografo_prezzo_listino` non compaiano mai lì dentro;
- **la fascia dice cosa c'è dentro la cifra** («comprende il dermografo e
  il materiale prenotato: l'elenco è qui sopra, voce per voce»), la stessa
  riga che la scheda dell'ufficio porta dal 25/11, e a zero si legge
  **«Nulla da saldare»** invece di «Da incassare 0,00»;
- **il tasto che non riesce lo dice.** Qui c'era un `return` muto
  (`if (error || data !== true) return;`): la fascia restava rossa e chi
  aveva premuto non poteva sapere se il gesto fosse arrivato. Davanti a
  dei soldi appena incassati di persona è il peggio che questa pagina
  possa fare — si riprova, si conclude che «il tasto non funziona», e
  l'incasso resta non segnato senza che nessuno lo sappia. Un `false`
  della funzione adesso si legge per quello che è: questo link non
  raggiunge più quell'allievo (token rigenerato, o allievo spostato di
  classe), ricarica la pagina.

**Provato sul database vero**: dopo la migrazione il totale di GIUSEPPA
PENNINO che la funzione serve alla pagina fa **1.160**; era 450.

Prove in `prove/contabilita-master-conta-la-merce.test.jsx` (10), sui
numeri veri di quella classe: il conto e i suoi bordi (la merce già
pagata che esce dal totale, il dermografo comprato a parte che non è
denaro della classe), la pagina **montata e premuta** — il totale, le due
voci con i loro prezzi, la frase, il tasto che scrive esattamente
`{token, iscritto, true}`, il `false` che si legge, lo zero che non si
preme — e la **guardia** che rilegge la migrazione.

**Provate rosse tutte e quattro**, un pezzo per volta. E la prima dice la
cosa che vale oltre questo caso: togliendo le dieci chiavi dalla funzione
cade **soltanto la guardia**, mentre le nove prove montate restano verdi —
perché il componente mostra fedelmente quello che gli arriva. È la stessa
famiglia del 19/11 e del 28/11: **il difetto sta nel collegamento, e lì
arrivano solo le guardie che rileggono il codice.**

**Resta da sapere, e non si corregge da qui.** Due iscritte di quella
classe — MARZIA PIA LABANCA e FABRINA FORNACIARI — non hanno **nessun
saldo scritto in scheda**, quindi il loro totale è zero e la fascia non
si preme nemmeno adesso: lì non manca un tasto, manca il dato, e lo
scrive l'ufficio. E sulla scheda convivono due cifre che parlano del
corso: la riga «Importo da pagare al corso», che è la **quota saldo**
(390), e la fascia in fondo, che è il **totale** da incassare (1.160). La
seconda richiama la prima, ma se un giorno si legge come una
contraddizione va rinominata la riga, non il totale.

### «Apri copia firmata»: leggere non è spedire (01/12/2026)

Il titolare, con la funzione appena pubblicata e sei contratti firmati da
spedire: «prima di spedire la copia firmata la vorrei aprire per vedere
se sono stati allegati documenti validi e se la forma è valida». E
subito dopo: «un tasto su ogni riga che si chiama apri copia firmata e
la genera in pdf per leggere tutto, **e quella sarà anche la copia che
riceveranno le master**».

**Quella frase è la specifica, e cambia il meccanismo.** «Fai la copia»
faceva due cose in un gesto: componeva e spediva. Quindi la copia
partiva a due persone senza che nessuno l'avesse mai guardata. Ora sono
**due tasti**: **«Apri copia firmata»** compone il documento se non c'è,
l'archivia e lo apre — e non manda niente; **«Manda la copia»** lo
spedisce.

**E L'INVIO ALLEGA IL FILE ARCHIVIATO, non una ricomposizione.** È
l'unica cosa che rende quel controllo sensato: ricomponendo si
spedirebbe un documento che nessuno ha letto — identico nelle
intenzioni, mai confrontato con quello guardato. `apri: true` torna la
copia archiviata se c'è (senza rifarla), e l'invio prende quella.

**E «rimanda» non ricompone**, che è una distinzione da una riga e vale
un documento: rimandare vuol dire «spedisci di nuovo quello che le avevo
mandato», non «fanne un altro». Confondendole, «Rimanda la copia»
manderebbe un file diverso da quello che quella persona ha già in mano.
Chi vuole davvero rifarlo passa da **`ricomponi: true`**, che oggi
nessun tasto chiede: se in una copia c'è qualcosa che non va — una foto
del documento illeggibile — non si ricompone lo stesso materiale, **si
riapre il contratto e si rifirma**. `contratto_master_riapri` azzera
`pdf_path`, quindi dopo una riapertura non può restare attaccata una
copia vecchia (verificato sulla funzione viva).

**Il PDF torna come PDF, non in base64 dentro un JSON:** `invoke`,
davanti a `application/pdf`, consegna un Blob, e una foto di documento
in base64 cresce di un terzo per niente. Pagine e allegati scartati
viaggiano nelle intestazioni, che vanno **esposte** (`Access-Control-Expose-Headers`)
o il browser non le lascia leggere. E si riconosce **da cosa sa fare**
(`typeof data.arrayBuffer === "function"`) e non con `instanceof Blob`:
il Blob di una risposta non è sempre lo stesso oggetto Blob della
pagina, e un controllo che dipende dall'ambiente un giorno dice no a un
documento valido.

**E DIETRO QUEL TASTO CE N'ERA UN SECONDO CHE NON POTEVA RIUSCIRE.**
`urlAllegato` torna una **stringa** e **lancia**; due punti dei
contratti la destrutturavano come `{ url, errore }` — «Copia firmata →»
in Contratti master e `apriLaCopia` nella pagina della master. `url`
restava `undefined`, quindi rispondevano **«Non riesco ad aprire la
copia» su qualunque copia, sempre**. Non se n'era accorto nessuno
perché **nessuno dei sei contratti firmati ha una copia archiviata**: la
funzione che la compone non era pubblicata, quindi era un tasto che non
poteva riuscire nascosto dietro un altro tasto che non poteva riuscire.
Corretti tutti e due, e la **finestra ora si apre dentro il gesto**,
vuota — aperta dopo l'attesa, su iPhone la mangia il blocco dei popup
(lezione dei documenti evento del 22/10, che qui mancava in tutti e
due).

**La guardia è la parte che dura**: una prova rilegge tutti i file di
`src` e pretende che **nessuno destrutturi** il risultato di
`urlAllegato`. Una prova che monta una pagina questo non lo vede — il
componente mostrava fedelmente il suo errore. **Provata rossa**
rimettendo la destrutturazione in uno dei due punti.

Prove in `prove/chi-ha-aperto-il-contratto.test.jsx` (35) e
`prove/allegati-riservati.test.jsx` (6): il tasto che compone e **non
manda** (`apri: true`, niente `rimanda`, niente `ricomponi`), la
finestra aperta vuota e riempita dopo, la copia già in archivio che si
riapre **senza chiamare la funzione**, il tasto che si chiama «Manda la
copia» e poi «Rimanda la copia», e la **guardia che rilegge la edge
function** — l'archivio viene prima, `rimanda` non ricompone, e `apri`
esce prima del blocco che spedisce (quella regola gira in Deno, dove
nessuna prova di questo banco arriva).

**Pubblicata la funzione il 01/12/2026**, dal titolare con la CLI
(`supabase functions deploy contratto-master-firmato`), dopo tre
tentativi miei negati dal classificatore. **Verificata rileggendo i
quattro file serviti e confrontandoli byte per byte col repo: identici**
— e una cosa imparata nel confronto, che vale per ogni verifica di
questo tipo: cercare il file **per nome** non basta, sotto
`supabase/functions` ci sono **58 file chiamati `index.ts`** e il primo
confronto dava «diverso» perché stava guardando la funzione sbagliata.
Si confronta per percorso.

**Le firme senza copia al 01/12/2026 sono SEI, non cinque:** alle cinque
del 25-27/11 si è aggiunta ANGELICA BURELLI, che ha firmato l'1/12 alle
09:28. **Questo cambio va pubblicato** (la funzione è di là nella
versione di stamattina, che non conosce `apri`): finché non lo è, «Apri
copia firmata» su un contratto senza copia risponde che la richiesta non
parte.

### Le consegne dicono il vero, e «non lo sappiamo» è un esito (01/12/2026)

Il titolare: «vedi se i dati di consegna delle email sono aggiornati e
costruisci un sistema infallibile che dice sempre il vero su mail
consegnate e non».

**NON ERANO AGGIORNATI, misurato prima di toccare niente.**

| | |
|---|---|
| avvisi di Resend di quel giorno fermi in `email_eventi_orfani` | **93**, nessuno applicato |
| di quelli, con la riga già pronta | **79** — 71 consegne e **8 RIMBALZI** |
| righe ferme su «spedita» dal 24/11 | **150** (la prima riletta su Resend: **consegnata**) |

**Perché il cassetto non si svuotava**, ed è la lezione che vale oltre
questo caso: dal 25/11 `email-eventi` **mette da parte** l'avviso che
arriva prima della sua riga (giusto), e ad applicarlo è
`crm_campagna_segna_inviate` — che però la chiama solo
`crm-campagna-invia`, **in produzione ancora la v2 del 31/10**. Metà del
rimedio era pubblicata e metà no, e il risultato era *peggio* di prima:
gli avvisi non si perdevano più e non li applicava nessuno. Gli otto
rimbalzi non registrati sono indirizzi morti che sarebbero rientrati
nella lista della campagna dopo.

**Da qui la regola: un meccanismo che dice il vero non può dipendere da
quale versione di una edge function è di là.** Il rimedio sta nel
database.

- **Gli avvisi si applicano da soli**, con un trigger su
  `crm_campagne_destinatari`: appena una riga riceve il suo `resend_id`,
  gli avvisi arrivati prima di lei vengono applicati. Vale uguale per i
  cento id in blocco della versione nuova e per l'uno-per-uno della v2.
  È **di istruzione** con la tabella di transizione, non di riga: un
  trigger di riga che aggiorna una riga già toccata dallo stesso comando
  Postgres lo rifiuta. E non può avere l'elenco delle colonne (le
  transition table non si combinano con `update of`), quindi la prima
  riga della funzione è l'uscita immediata col cassetto vuoto.
- **LA RICORSIONE MI HA PRESO AL PRIMO GIRO**, e va scritta:
  `crm_campagna_applica_evento` scrive sulla stessa tabella, quindi
  riscatta il trigger; marcando l'avviso come applicato *dopo* averlo
  applicato, al rientro era ancora da fare — «stack depth limit
  exceeded». **L'avviso si marca prima di applicarlo**, più una guardia
  di rientranza.
- **`email_orfani_applica()`** è la rete sotto il trigger, per quello che
  era già nel cassetto: applicati **79**; i 14 che restano sono avvisi di
  mail che non appartengono a nessuna campagna.

**E UN INDIRIZZO CHE RESEND NON PUÒ SPEDIRE FACEVA CADERE CENTO MAIL.**
Trovato misurando, non cercandolo: quel pomeriggio un lotto era stato
rifiutato in blocco con «Resend 422: Invalid `to` field. The email
address contains non-ASCII characters», e **tutte e cento le righe erano
segnate «non riuscita»**. Il colpevole era **uno**: un indirizzo con una
«e» accentata prima della chiocciola. Novantanove persone raggiungibili
dichiarate irraggiungibili, e fuori da quella campagna per sempre, perché
«fallita» non torna in coda. In coda ce n'erano **altri 7** così.

`email_spedibile()` dice se Resend lo rifiuterebbe a prescindere (forma,
caratteri fuori ASCII, virgole che spezzerebbero il campo `to`), e
`crm_campagna_prendi_lotto` **scarta prima di scegliere** — è l'ultimo
cancello prima di Resend, quindi copre anche le campagne già preparate.
La riga esce dalla coda **col suo motivo**, non sparisce; le 99 innocenti
sono tornate in coda.

**«NON LO SAPPIAMO» È UN ESITO.** `v_email_consegne` dà per ogni campagna
sei numeri che **sommano i destinatari**: consegnate · non arrivate · mai
partite · in coda · in viaggio (partite da meno di un'ora) · **non lo
sappiamo** (partite da più di un'ora senza esito). Una mail senza esito
non vuol dire che non sia arrivata: vuol dire che l'esito non ci è
tornato, e tenerla dentro «spedite» fa leggere una campagna meglio di
com'è andata. In pagina sta in una pastiglia sua, separata dalle
consegnate. `v_email_consegne_salute` dice invece se il meccanismo è
fermo — un numero giusto scritto da un meccanismo fermo è un numero
vecchio.

**Due controlli nel test notturno** (24: nessun avviso resta da
applicare, rotto se > 0; 25: di ogni mail spedita si sa com'è finita),
innestati sulla funzione viva ancorandosi a `return; end;`.

**QUELLO CHE MANCA PER CHIUDERE IL CERCHIO, ed è del titolare:** le 150
righe del 24/11 si rimettono in pari solo rileggendo da Resend, e la
chiave che spedisce **non sa leggere** (401 su `GET /emails/{id}`,
provato il 25/11). Serve una chiave **Full access** nei secret di
Supabase come **`RESEND_API_KEY_LETTURA`**: da lì il cron orario
`campagne-stati-in-pari` — che esiste e gira già — rimette in pari da
solo, per sempre. Finché non c'è, quelle righe non dicono «non
arrivata»: dicono «non lo sappiamo», ed è il massimo di vero che si può
dire.

Migrazioni `20261201170000_le_consegne_dicono_il_vero.sql` e
`20261201190000_il_test_guarda_le_consegne.sql` (rollback dentro). Prove
in `prove/le-consegne-dicono-il-vero.test.jsx` (9), **provate rosse**. Il
trigger è stato provato sul database vero, in transazione annullata:
avviso che arriva prima, id scritto dopo, riga che diventa `consegnata`.

### Un modulo arrivato resta arrivato (01/12/2026)

Il titolare, davanti alla scheda di un'allieva che giurava di aver
spedito: «se l'allieva lo spedisce, pure se Olga lo riapre, nel frattempo
deve darmi sempre come modulo ricevuto e magari scrive sotto in attesa di
ricezione della seconda copia, perché così è un disastro. Io vado a
leggere e risulta non ricevuto. Chiamo la ragazza e dice che l'ha
spedito. Olga non mi dice niente ed è una follia.»

**IL CASO VERO, al minuto.** Un'allieva di PMU BASE ROMA del 30/11. Il
23/10: alle 13:24 le parte il link, alle **13:33 firma e spedisce** —
firma, documento, contratto congelato, copia archiviata, e le arriva la
conferma di ricezione **con il PDF allegato**, consegnata. Alle **13:36**,
tre minuti dopo, il modulo viene riaperto, senza motivo scritto (è
facoltativo). Da quel momento la scheda dice «modulo non ricevuto» — e
**l'iscrizione, che era CONFERMATA, torna a «modulo inviato»**:
`stato_prima` nell'archivio lo dice. Il link le è stato rimandato il
30/11, trentotto giorni dopo.

**DUE BUGIE IN UNA.** La riapertura dice due cose e ne scriveva una sola:
«il link torna valido» (vero, è il suo mestiere) e «il modulo non è mai
arrivato» (falso). La seconda cancellava anche l'acconto già incassato
dallo stato dell'iscrizione.

**Adesso si riapre la serratura, non la storia.** `modulo_ricevuto_il`
resta la serratura e viene azzerata come prima; quante copie sono
arrivate lo dice `modulo_ricevuto_volte`, che **non torna mai indietro**
e lo scrive un **trigger** — le strade per cui un modulo «arriva» sono
due (`modulo_salva` e `segnaModuloRicevuto`) e un domani saranno tre, e
un contatore scritto da chi salva è un contatore che la terza strada
dimenticherà di toccare. `modulo_riapri` non scrive più lo stato.

In pagina la fascia resta verde e **sotto si legge «Il modulo è arrivato
· in attesa di ricezione del modulo modificato n. 1»**, poi n. 2, poi
n. 3 — il numero è quante volte è stato riaperto, come l'ha dettato lui.
La riga sta **dentro la fascia**, non nelle due pagine che la montano,
perché la fascia si legge in tutti e due i posti. In attesa **il link
torna rimandabile** (la serratura è aperta davvero), la data mostrata è
quella della **prima** copia (`modulo_prima_ricezione_il`, che non si
azzera) e il fascicolo non dice più «modulo non presente»: dice che è
arrivato, quando, chi l'ha riaperto e quale copia si aspetta.

**Tre schede in archivio erano riaperte, non una**, e una era in attesa
da undici giorni senza che si vedesse. Lo stato di chi era stato
riportato indietro è stato rimesso a quello che l'archivio dice che era:
non si decide niente di nuovo, si restituisce quello che quel gesto aveva
portato via.

Migrazione `20261201180000_un_modulo_arrivato_resta_arrivato.sql`
(rollback dentro, e dice che tornando indietro le schede riaperte tornano
a mentire). Prove in `prove/modulo-arrivato-resta-arrivato.test.jsx`
(16), **provate rosse**, con la **guardia che rilegge la migrazione**:
`modulo_riapri` non deve tornare a scrivere `stato = 'modulo_inviato'`.
Quel guasto nessuna prova che monti una pagina lo vedrebbe, perché il
componente mostrava fedelmente lo stato che gli arrivava.

### Le immagini dentro il testo di una campagna (01/12/2026)

Il titolare: «nell'editor della mailing list che abbiamo costruito puoi
fare in modo che io possa inserire immagini nel testo?».

**Il tasto c'era, e chiedeva la cosa che mancava.** Dal 30/10
«Immagine» apriva una domanda — *l'indirizzo dell'immagine, dev'essere
già online: le mail non portano file* — cioè pretendeva che l'immagine
stesse già da qualche parte su internet. Era vero e inutile: il lavoro
che non c'era è proprio quel «da qualche parte».

**UN'IMMAGINE IN UNA MAIL È UN LINK, non un allegato**, e da lì scende
tutto il resto. Il programma di posta la scarica quando il messaggio si
apre — stasera, o fra sei mesi, dalla casella di qualcuno che non ha
nessuna sessione del gestionale. Quindi il secchio **`campagne-immagini`
è pubblico in lettura**, e non è una distrazione: un link firmato scade,
e una mail si riapre. Si scrive solo con una sessione, come gli altri
tredici secchi pubblici dal 18/10. **Le immagini non si cancellano con
la campagna**, nemmeno se la campagna si annulla: quel messaggio è nelle
caselle di chi l'ha ricevuto, e un'immagine cancellata diventa un
riquadro rotto dentro una mail già spedita.

**`data:` E `blob:` SONO IL GUASTO CHE NON SI VEDEVA**, ed è la parte
che vale più del tasto. Incollando uno screenshot nel riquadro
`contentEditable` il browser mette da sé un `<img>` con l'immagine
dentro (`data:`) o un riferimento alla scheda aperta (`blob:`):
**nell'anteprima si vede benissimo — è la stessa scheda — e nella
casella di ventiquattromila persone non arriva niente.** Gmail, Outlook
e Mail buttano via le `data:` nelle immagini, e un `blob:` fuori da
quella scheda non esiste. Chi scrive non aveva **nessun** modo di
accorgersene. Per questo incollare e trascinare non si lasciano fare al
browser: si intercettano, il file si carica e nel testo entra
l'indirizzo vero. Due prove lo inchiodano, e incollare del **testo**
resta quello che è sempre stato.

**Si rimpicciolisce prima di caricare.** La cornice della mail è larga
560 pixel (`APRE_HTML`): si carica a **1120**, il doppio per gli schermi
fitti, e una foto da telefono passa da quattro mega a duecento chili.
Non è pignoleria — quella foto la scaricheranno in ventiquattromila,
molti col telefono in giro. Il **PNG resta PNG**: convertito in JPEG, un
logo col fondo trasparente si ritrova il fondo **nero** dentro la mail,
e i loghi sono la cosa che si caricherà più spesso. La **GIF non si
tocca affatto**: ridisegnarla su una tela terrebbe il primo fotogramma e
butterebbe l'animazione, cioè il motivo per cui è una GIF.

**E QUELLO CHE NON SI SA CONVERTIRE SI RIFIUTA**, invece di partire. Una
foto **HEIC** scattata con l'iPhone e caricata dal Mac: Safari la sa
decodificare, Chrome no, e **nessun programma di posta la mostra**. Lì
il tasto dice di no e dice cosa fare («apri la foto, salvala in JPEG») —
meglio un rifiuto letto da una persona che un riquadro vuoto letto da
tutti. Stessa cosa oltre i 2 MB.

**Il tasto È il campo file**, dentro una `label`, e il tocco arriva
all'input senza passare da JavaScript: su iPhone un input nascosto
aperto con `.click()` funziona **una volta sola**, e chi entra in
fotocamera e torna indietro non allega più niente (lezione del modulo di
iscrizione, 22/10). **E il punto dove infilarla si ricorda**: scegliere
un file porta via il fuoco dal riquadro e in mezzo c'è un caricamento
che dura, quindi il cursore si salva prima. Senza un punto salvato
l'immagine va **in fondo**, che è il posto onesto — una in fondo si
sposta, una che non compare sembra un tasto rotto.

**Il tag è scritto per i programmi di posta, non per un browser**
(`tagImmagine`): `width` come **attributo**, perché Outlook sul CSS
delle immagini fa quello che vuole ma l'attributo lo rispetta;
`max-width:100%` o su un telefono da 360 punti un'immagine da 560
sfonda la colonna; `height:auto` o la proporzione si perde appena la
larghezza cede; `display:block` perché da `inline` i client lasciano
sotto una striscia bianca che sembra un errore di impaginazione. Una
larghezza non si **gonfia**: un logo da 240 resta 240.

**E L'IMMAGINE NON SPARISCE DALLA PARTE IN TESTO.** Ogni mail parte in
due versioni, HTML e testo semplice, e il testo lo ricava `htmlInTesto`
buttando via i tag: una mail di sola locandina aveva la parte in testo
**vuota**. Due conseguenze, e la seconda è peggiore — chi legge in testo
semplice non vedeva niente, e **una mail HTML ricca con la parte testo
vuota è uno dei segnali che gli antispam pesano**, su un dominio da cui
partono anche le conferme dei moduli e le copie dei contratti firmati.
Adesso si legge `[immagine: Locandina PMU]`, e **una locandina che si
preme porta con sé il suo indirizzo** — quella regola viene prima delle
altre due, o passando da loro il link si perderebbe.

**La pagina dice la cosa che un tasto non può risolvere:** molti
programmi di posta le immagini non le mostrano finché non si preme
«mostra immagini», quindi **quello che conta va scritto anche in
parole**. Una mail fatta di sola immagine, lì, resta vuota.

Migrazione `20261201120000_le_immagini_delle_campagne.sql` (secchio
pubblico, 5 MB, solo immagini, una policy `to authenticated`; il
rollback **avverte** che cancellare il secchio apre rotte le mail già
spedite). Nessun dato toccato. Prove in
`prove/immagini-nelle-mail.test.jsx` (24): le regole pure e la pagina
**montata e premuta** — il file scelto che finisce nella cartella di
*quella* campagna, lo screenshot incollato che non lascia un `data:`, la
foto HEIC che non carica **niente**, e la campagna in invio dove non si
carica più (duecento persone hanno già quel testo). **Provate rosse**
rimettendo i due buchi: cadono tre prove.

**Da sapere, ed è il limite di sempre:** la parte in testo la compone il
**server**, e `crm-campagna-invia` in produzione è ancora la **v2 del
31/10** (vedi «Fai la copia» del 27/11, dove la stessa funzione aspetta
di essere pubblicata). Quindi le immagini nelle mail funzionano da
subito — l'HTML è `corpo_html`, che passa di là così com'è — mentre
`[immagine: …]` nella parte in testo arriva quando quella funzione viene
pubblicata dalla CLI.

### Il Black Friday è chiuso, e lo era in un posto su tre (01/12/2026)

Il titolare: «accertati che il codice sconto del black Friday sia
terminato e non funzioni più sul sito web». Non era terminato.

**MISURATO PRIMA DI TOCCARE NIENTE, e la misura è il carrello.** Il
coupon `black26` in archivio era **`stato: attivo` con
`valido_fino_a` NULLO** — nessuna scadenza, né da noi né sul sito — e lo
specchio dei coupon (`woo_coupon`) è fermo al **16/10/2026**, cioè a
prima che quel codice nascesse: da lì non si poteva sapere niente. La
risposta vera l'ha data un **carrello di prova sulla Store API**, lo
stesso gesto del 20/11 sulla batteria Horus: Glucan-Age aggiunto,
`BLACK26` applicato, **88,64 € → 72,97 €, 12,84 € di sconto**. Il codice
scontava, dodici giorni dopo il Black Friday.

**E ANNUNCIARLO NON È SCONTARLO: sono tre cose, e vivono in tre posti.**
Il codice sta su WooCommerce; il **popup** e la **barra scorrevole** sono
due snippet su WordPress, e tutti e due erano **nella pagina servita ai
clienti** (`ed-barra` e `ed-bf` nell'HTML della home, chiesta con un
parametro in coda per aggirare la cache). Spegnere il codice e lasciare i
due riquadri è il peggio dei mondi: il popup regala un codice che il
carrello rifiuta, e **la discussione arriva alla cassa** — che è la
ragione per cui il 19/11 il testo diceva «fino al 20%» e non «20%».

**Il codice è stato fatto scadere, non cancellato**, con
`woo-aggiorna-coupon` (`validoFinoA: "2026-12-01"`): prima il sito, poi
noi, che è l'ordine scritto in quella funzione — il sito è quello che
sconta davvero. **WooCommerce scade un codice a MEZZANOTTE del giorno
scritto** in `date_expires`, quindi l'ultimo giorno buono resta il 30/11
e da stanotte non sconta più. Cancellarlo avrebbe portato via anche la
storia di una campagna che ha venduto.

**Riprovato sul carrello**, perché una scrittura riuscita non è una
prova: `BLACK26` e `black26` tornano ora **«Il codice promozionale
"black26" è scaduto»**, carrello senza sconto.

**Le tre date adesso dicono la stessa cosa.** Popup e barra finivano alle
**23:59:59 dell'1/12**, cioè si sarebbero spenti da sé stanotte — e la
finestra la decide l'orologio di chi guarda, non il server, quindi
nessuna cache da svuotare. Ma fra la mezzanotte in cui il codice è morto
e le 23:59 restavano ventiquattro ore in cui i due riquadri promettevano
uno sconto che non esisteva. Portate tutte e due a **`2026-12-01T00:00:00+01:00`**,
con il perché scritto accanto alla riga.

**E QUELLO CHE RESTA DA FARE NON SI PUÒ FARE DA QUI, ed è lo stesso
limite di sempre:** gli snippet vivono in Code Snippets su WordPress,
dove da qui non si scrive — le chiavi WooCommerce toccano prodotti,
ordini e coupon, non codice, e il ponte `wp-gestisci-menu` sa fare solo
i menù. Quindi **il repo è avanti al sito**: i due `.json` rigenerati si
importano da Snippets → Importa (il nome combacia con quelli installati,
o l'importazione ne crea un secondo accanto), oppure — ed è un tocco
solo — si **spengono i due snippet** dal pannello. Finché non si fa una
delle due, i riquadri restano in pagina fino a stanotte. **Il codice
invece è già chiuso**, e quella è la parte che costa soldi.

**Una prova rossa trovata per strada, e non era di questo lavoro.**
`prove/piu-slide-per-corso.test.jsx` fissa la classe a **oggi** e
calcolava oggi con `toISOString()`, cioè **in UTC**, mentre il codice lo
calcola dalle parti locali (`dataOggiStr()`): alle 00:40 italiane «oggi»
nella prova era ancora ieri, la finestra delle slide risultava chiusa e
la prova accusava il codice di un guasto che non c'era. Verificata rossa
anche **senza** le modifiche di stasera, prima di correggerla. È la
sorella della lezione del 16/11 e del 23/11 — **una data scritta a
calendario in una prova è una prova con una scadenza** — e questa scadeva
un'ora al giorno, che è il modo peggiore: rossa solo per chi lavora di
notte.

### «Listino acquisti»: foto grandi il doppio, nome e prezzo di acquisto (02/12/2026)

Il titolare: «mi devi fare una nuova area in magazzino/shop che si chiama
listino acquisti, che è un listino con immagini nome del prodotto e
prezzo di acquisto di ogni prodotto, divisi per categorie come tutti gli
altri listini, con un flag che se attivato esclude o la categoria o il
prodotto e un tasto per generare un pdf. In questo listino le immagini
sono grandi il doppio del solito».

Tessera **«Listino acquisti»** in Gestione magazzino e shop, accanto agli
altri tre listini (`src/prezzi/PaginaListinoAcquisti.jsx`).

**NON PORTA NESSUN CONTO SUO.** Le righe arrivano da `v_prezzi_listini`,
la stessa vista di tutti gli altri listini: il costo di un kit è la somma
della sua distinta e lo fa il database. Un secondo conto in pagina
direbbe un costo diverso da quello su cui il listino rivenditori calcola
i prezzi — ed è il difetto che questo progetto ha già pagato tre volte.

**Misurato prima di costruire:** 196 prodotti in listino, **tutti e 196
con il costo d'acquisto**, 195 con la foto, nessun kit con la distinta
incompleta. Quindi oggi il foglio esce pieno; il caso del prodotto senza
costo è coperto lo stesso, perché un domani ce ne sarà uno.

**LE FOTO SONO GRANDI IL DOPPIO, e non basta ingrandire il quadrato.** Il
listino rivenditore le ha in 30 punti, qui in **60**; in pagina le altre
liste di prodotti (kit, logistica, raccolta) le tengono in 34, qui in
**68**. Ma una foto scaricata a 120 px dentro il doppio dello spazio si
vede **sgranata**: `fotoPerPdf` adesso accetta il lato in pixel e questo
listino chiede **240**. Chi non lo passa resta a 120 com'era.

**DUE ESCLUSIONI, DUE LISTE, DUE CHIAVI PROPRIE.** I reparti per **nome**
(`listino_acquisti_reparti_esclusi`), i prodotti per **id**
(`listino_acquisti_prodotti_esclusi`). Separate da quelle del listino
rivenditori: «fuori dal listino da consegnare» e «fuori dal listino
acquisti» sono due decisioni diverse, e una chiave sola vorrebbe dire che
una spunta di là cambia il foglio di qua — una prova lo inchioda. Il
reparto si salva per **nome** e non per numero: il numero cambierebbe
significato il giorno che qualcuno riordina il menu del sito, e
l'esclusione salvata punterebbe altrove.

**IL FILTRO È UNO SOLO** (`righeDelPdfAcquisti`), e da lui passano il
PDF, il conteggio scritto in pagina e il tasto che si accende. Tre filtri
scritti a parte direbbero tre numeri diversi sullo stesso listino, e
quello sbagliato sarebbe sempre quello che si guarda. **Provata rossa**
facendo filtrare il PDF per conto suo.

**Un prodotto senza costo d'acquisto resta fuori e si nomina**: su un
listino acquisti una riga con un trattino al posto del prezzo non è un
prodotto da ordinare, è un buco — e chi lo legge per confrontare i
fornitori non ha niente da confrontare. La sua spunta è spenta, perché
non c'è niente da escludere: è già fuori.

**Le righe escluse restano in elenco, smorzate** (la regola del 18/11):
nasconderle vorrebbe dire non poter più togliere la spunta. E con il
reparto escluso le spunte dei suoi prodotti si spengono — due spunte che
dicono cose diverse sulla stessa riga non si leggono.

**QUESTO FOGLIO PORTA I COSTI, e va detto su ogni pagina.** Il listino
rivenditori esiste apposta perché i costi non escano mai: una pagina
staccata da questa pila, senza una riga che dica cos'è, è
indistinguibile da un listino da consegnare. Il piede scrive in rosso
**«DOCUMENTO INTERNO · prezzi di acquisto»** su tutte le pagine, e la
pagina lo dice prima di generare. **Chi lo vede è chi entra in Gestione
magazzino**, come il «Listino privato» che sta già lì accanto: non è un
permesso nuovo, è la decisione del titolare del 20/11/2026 («questa area
è accessibile da tutti coloro che possono accedere a gestione
magazzino»).

**La carta intestata è quella di sempre** (`intestazione.js`), come gli
altri tre documenti: due disegni dello stesso marchio si scostano al
primo ritocco. E la pipeline delle foto è quella del listino rivenditore
— `fotoPerPdf`, `inParallelo`, `accorcia` sono state **esportate** invece
che ricopiate.

**Il tasto dice cosa uscirà prima di premerlo**: quanti prodotti, quanti
reparti fuori, quanti prodotti esclusi, e il **valore a costo** di quello
che si sta stampando. A zero righe si spegne e lo dice. La ricerca filtra
quello che si vede e **non** quello che entra nel foglio, e la riga lo
scrive.

**E LO STESSO GIORNO È DIVENTATO TRILINGUE, IN TRE MONETE, CON LA
SPEDIZIONE DA TOGLIERE.** Il titolare: «fai il listino bilingua italiano
e inglese e cinese, e fai gli importi in euro, dollari e yuan cinesi. Fammi
un altro flag vicino a ciascun prodotto che cliccato decurta dal prezzo di
acquisto il 30% che è il prezzo della spedizione».

**Le tre lingue si leggono INSIEME, impilate, e non si sceglie quale:**
questo foglio lo legge il fornitore e lo legge chi sta di qua, e
rigenerarlo per ogni lettore vorrebbe dire due fogli che un giorno non
coincidono. Titolo, intestazioni, reparti e piede in italiano, inglese e
cinese (`listinoAcquistiLingue.js`); un reparto che non è nel dizionario
resta in italiano — è meglio di un buco, e si vede, quindi si aggiunge.

**E POI ANCHE OGNI SINGOLO PRODOTTO** (stesso giorno, guardando il
risultato: «vedo i titoli multi lingua ma non ogni singolo prodotto»).
Vero: la cornice era tradotta e i nomi no, perché in anagrafica ce n'era
uno solo. Adesso `prodotti_shop` ha **`nome_en`** e **`nome_zh`**
(migrazione `20261202190000`), e sono **piene: 196 su 196**.

**LA REGOLA DELLA TRADUZIONE: si traduce quello che DESCRIVE, si lascia
quello che NOMINA.** «Colla Ultra Clear 10ml» diventa «Ultra Clear Glue
10ml» e «Ultra Clear 睫毛胶 10毫升»; «Arizona» resta **Arizona** in tutte
e tre le lingue, perché è il nome stampato sulla boccetta e un fornitore
cinese cerca esattamente quella parola — tradurlo lo confonderebbe. Sono
**29 su 196** i nomi uguali in tutte e tre le lingue, e sono segnati
come tradotti apposta: «vuoto» e «non c'è niente da tradurre» sono due
cose diverse, e lasciarli vuoti li renderebbe indistinguibili da quelli
che nessuno ha ancora guardato.

**E UN NOME UGUALE NON SI STAMPA TRE VOLTE:** il PDF scrive la
traduzione solo se è **diversa** dall'italiano. Tre righe identiche di
fila non sono un listino trilingue, sono una riga ripetuta. La regola la
tiene una **guardia sul sorgente**, perché pdf-lib comprime i flussi di
testo e quello che ha disegnato non si rilegge dai byte.

**`nome_tradotto_il` È LA COLONNA CHE CONTA DI PIÙ**, e non è una data
per curiosità: dice che quel nome **l'ha scritto una traduzione
automatica e non una persona**. Questo foglio va a un fornitore, e una
riga tradotta male che nessuno ha riletto è un ordine sbagliato. La
pagina scrive quanti sono, ogni riga lo dice («tradotto in automatico ·
da rileggere»), e **correggendone uno a mano la data si azzera**: quella
riga esce dal conto.

**Le due traduzioni si correggono DOVE SI LEGGONO**, due caselle sotto il
nome che si salvano uscendo — come il nome di un pacchetto: non c'è
niente da confermare, ed è una parola. La scrittura conta le righe
cambiate, o una correzione che non ha toccato niente si crederebbe
salvata.

**`v_prezzi_listini` NON è stata toccata** per aggiungerci due colonne:
quella vista decide anche i **punti delle master e le provvigioni**, e
ricrearla per un nome in inglese sarebbe un rischio senza guadagno. I
nomi tradotti si leggono con una seconda query e si accostano per id.

**I CAMBI SE LI PRENDE DA SOLO, OGNI GIORNO** (chiesto subito dopo: «i
cambi rilevi ogni giorno quelli aggiornati»). La fonte sono i **cambi di
riferimento della BCE**, via `api.frankfurter.dev`: pubblici, senza
chiave, **con la CORS aperta** — quindi li chiede il browser e **non
serve nessuna edge function da pubblicare**, cioè la cosa funziona dal
momento in cui la pagina è online. Si leggono all'apertura della pagina e
col tasto «Aggiorna dalla BCE», e si **scrivono solo se è cambiato
qualcosa**: salvare lo stesso numero a ogni apertura farebbe sembrare
«aggiornato oggi» un cambio fermo da venerdì.

**LA DATA DEL CAMBIO NON È «OGGI», ed è il punto da non sbagliare:** la
BCE pubblica nei giorni lavorativi, verso le 16. Di domenica il più
recente è quello di **venerdì**, e scrivere «oggi» su quel numero sarebbe
una data falsa su un foglio che va a un fornitore. Si tiene la data che
dice la fonte, e il PDF la stampa insieme a da dove viene: «1 EUR =
1,0856 USD · 7,2306 CNY — BCE / ECB 02/12/2026». **Quattro decimali**,
come li pubblica la BCE: 7,23 al posto di 7,2306, su duecento prodotti,
si vede nel totale.

**E UN CAMBIO SCRITTO A MANO NON SI SOVRASCRIVE DA SOLO.** Le due caselle
restano per chi ha un cambio suo — un accordo col fornitore, non il
mercato — e quel cambio si marca `fonte: "a mano"`: l'aggiornamento
automatico lo **lascia stare**, perché è una decisione e una decisione non
si disfa in silenzio. La pagina lo dice e offre «Aggiorna dalla BCE», che
è un gesto esplicito e la disfa.

**Se i cambi non arrivano il listino non si ferma:** restano quelli di
prima, con la loro data, e la pagina lo scrive. Un cambio vecchio
dichiarato è molto meglio di un cambio nuovo inventato — e molto meglio
di un listino che non esce. Senza nessun cambio il foglio esce **solo in
euro** e lo dice. Virgola per euro e yuan, punto per il dollaro — un
listino che le scrive tutte uguali si legge come tradotto male.

**Nessun cron**, ed è voluto: l'unico che legge quei cambi è questa
pagina, e la pagina se li prende quando si apre. Un lavoro notturno in
più sarebbe una cosa da sorvegliare per niente.

**«STIMA CONSUMO PERSONALE»: la colonna del consumo annuo** (03/12/2026).
Il titolare: «sarebbe possibile usare il calcolo consumi nell'app, per
mettere vicino ad ogni prodotto del listino il calcolo dei prezzi
stimati annui della nostra accademia? Una colonna disattivabile».
L'etichetta è parola sua, e così la nota: «scrivi che sono numeri
personali, non la previsione delle vendite».

**IL CONTO NON È NUOVO**: è quello di «Calcolo consumi» (24/11/2026),
chiamato per tutti i prodotti invece che per uno — `stimeAnnue` in
`src/prezzi/consumoAnnuo.js` importa `consumoPerAllieva` e `proiezione`
da `consumi-previsti.js`. Un secondo motore direbbe un numero qui e un
altro di là sullo stesso prodotto, ed è il difetto da cui viene metà di
questo file. **E costa come calcolarne uno**:
`quantitaPerEdizione` restituisce la mappa di *tutti* i prodotti di
un'edizione, quindi le edizioni si percorrono una volta sola; le vendite
arrivano già sommate per prodotto da `pezziVendutiPerProdotto`, che in
App.jsx è **un giro solo** su tutti gli ordini — e da cui adesso somma
anche `pezziVendutiNelPeriodo`, così la regola di cosa conta sta in un
posto solo.

**SOTTO IL NUMERO NON C'È UN COSTO.** 03/12/2026: «non ti ho chiesto di
avere sotto al numero del consumo annuo un costo. È una tua iniziativa
che ti prego di eliminare». Era mia, e l'ho tolta da **tutti e tre** i
posti — la riga in pagina, il totale e il foglio — perché lasciarla in
uno solo sarebbe la stessa iniziativa spostata altrove. Con lei sono
sparite `euroAnnui` e `scriviImportoGrande`, che non le chiamava più
nessuno: una cosa che sembra viva e non lo è è peggio di una che manca.
La colonna dice **quanto se ne consuma**, e basta; il prezzo sta nelle
colonne accanto. Due prove lo inchiodano, una sul foglio generato e una
sulle due funzioni che non devono tornare.

**IL NUMERO È UNO, ed è «al ritmo»** (sua scelta: «va bene, ma non serve
indicare che sono misurati»). La proiezione ne dà due — «con quello che
è a calendario» e «al ritmo dei mesi misurati» — e a un anno di distanza
il primo è quasi vuoto: a settembre 2027 c'è **una** classe a
calendario. Quindi la colonna porta il secondo, senza etichette di
misura addosso a ogni riga.

**SI MISURANO GLI ULTIMI DODICI MESI INTERI**, non «da un anno fa a
oggi»: quella finestra tocca **tredici** mesi di calendario, e il ritmo
al mese usciva diviso per tredici — ventiquattro pezzi venduti in un
anno diventavano ventidue nella stima. Il mese in corso resta fuori
apposta: è mezzo mese, e contato per intero abbasserebbe la media.
`finestraMisurata` sta in un posto solo perché la chiede anche chi conta
le vendite: su un periodo diverso i due ritmi non si parlerebbero dentro
lo stesso numero. Al 03/12/2026 la finestra è dicembre 2025 – novembre
2026: **58 classi, 246 iscritte, 1.070 vendite incassate**, e davanti ci
sono **80 classi** già a calendario.

**UN TRATTINO, MAI UNO ZERO.** Misurato prima di costruire: dei 299
prodotti del listino, **174 stanno nei kit e 122 sono stati venduti**,
ma **72 non hanno né l'una né l'altra cosa** — cancelleria, imballaggi,
dispense. Per quelli una stima a zero si leggerebbe come «non lo
compriamo», che è falso: è lì proprio perché lo compriamo. `stimeAnnue`
**l'elenco dei prodotti non lo riceve nemmeno**, quindi uno zero non lo
può inventare; a scrivere il trattino è la pagina, ed è lì che quella
regola si prova rossa. È la stessa lezione di `importo(null)` del
02/12: `Number(null)` fa zero, non «non lo so».

**LA COLONNA VA ANCHE NEL FOGLIO**, ed è una decisione sua («sì, voglio
dargli l'informazione»): quei numeri li legge il fornitore. Per questo
il piede scrive, su **ogni** pagina e in tre lingue, che **le quantità**
sono il nostro consumo interno e **non una previsione di vendita** — una colonna di
quantità accanto a dei prezzi, senza una parola, si capisce come quanto
pensiamo di *vendergli*, che è un'altra cosa e lo impegnerebbe a tenere
della merce per noi. Il piede cresce di una riga, e il contenuto si
ferma più in alto: senza, l'ultima riga ci finisce sopra.

**E LA PRIMA PUBBLICAZIONE NON LA MOSTRAVA AFFATTO**, né in pagina né
nel foglio. Errore mio, e di quelli che valgono: avevo dichiarato le
tabelle della stima in **`AREA_MADRE_VISTA`** — la mappa che dice a
quale area della Home appartiene una vista, cioè un **permesso** — e non
in **`TABELLE_PER_VIEW`**, che è quella che le carica. Le due si
somigliano (`listinoacquisti: ["magazzinoshop"]`) e stanno a
sessantamila righe di distanza. Risultato: nessuna tabella caricata, il
conto che esplodeva, e **una `catch` muta che restituiva `null`** —
quindi la colonna semplicemente non c'era, senza un errore, senza una
riga, senza niente.

Due cose corrette oltre alla riga sbagliata. **La `catch` non tace
più**: se la stima non esce, la pagina lo scrive e dice perché. E le
**guardie rileggono `src/App.jsx`**: le otto tabelle devono stare nella
mappa che carica, `AREA_MADRE_VISTA` deve essere tornata
`["magazzinoshop"]`, la pagina deve ricevere davvero le cinque prop del
conto, e `pezziVendutiNelPeriodo` deve sommare dalla mappa invece di
rifare il giro. **Provate rosse** rimettendo il guasto: cadono le prime
due. Nessuna prova che monti una pagina l'avrebbe visto — il componente
mostrava fedelmente quello che gli arrivava, e non gli arrivava niente.
È la famiglia del 19/11 e del 28/11: **il difetto sta nel collegamento.**

**E L'INTERRUTTORE STA IN CIMA, non in fondo alle impostazioni.** Al
primo giro l'avevo messo sotto i cambi e sotto il blocco del font — in
fondo a una colonna di pannelli — e il titolare non l'ha trovato: «avevo
chiesto che il consumo fosse deflaggabile se non lo voglio». C'era, e
**un interruttore che non si trova è un interruttore che non c'è**: è la
stessa lezione del «POS fisico» del 7/11, di «Importa pacchetto» del
9/11 e dei prezzi corsi dentro la cartella sbagliata. Adesso sta nel
riquadro che dice **cosa uscirà nel foglio**, cioè dove si decide, e una
prova inchioda che venga **prima** dei cambi, del font e della
spedizione.

**L'interruttore non compare se la stima non si può calcolare**: un
interruttore che accende una colonna di trattini è peggio di un
interruttore che manca. La scelta si ricorda
(`listino_acquisti_stima_annua`). E la vista `listinoacquisti` carica
adesso le stesse tabelle di «Calcolo consumi»: la pagina si apre più
pesante, ed è il prezzo di avere **un solo conto**.

Prove in `prove/stima-consumo-personale.test.jsx` (25): la finestra e i
suoi bordi (febbraio bisestile compreso), oggi preso **locale** e non in
UTC, le tre basi (corsi, vendite, tutt'e due), il foglio con e senza
colonna, e la pagina **montata e l'interruttore premuto**. **Provata
rossa** la regola del trattino.

**E «Genera il PDF» si preme per davvero** (03/12/2026). Il titolare:
«non funziona più il listino, ho cliccato stampa e si è cancellato
tutto» — era la connessione, e il foglio regge. Ma andando a cercare
quel guasto è venuto fuori un buco mio nel banco: le prove il PDF lo
facevano **chiamando la funzione**, e montare la pagina e premere il
tasto — l'unico gesto che fa chi usa l'app — non lo faceva nessuna.
Adesso sì, con la console guardata.

**L'INTESTAZIONE DEI PREZZI DICE A COSA SERVE IL FOGLIO** (03/12/2026,
parole del titolare: «nel listino in alto sui prezzi c'è scritto prezzo
di acquisto, ma deve diventare: prezzo di acquisto attuale da
abbassare»). Non è una didascalia: questo foglio va al fornitore, e
l'intestazione dice perché glielo si manda. Nelle tre lingue —
«Current purchase price · to be reduced», «当前采购价 · 需下调».

**Ed è tre volte più lunga di prima**, quindi si **restringe invece di
accavallarsi**: un titolo che sborda finisce stampato sopra quello della
colonna accanto, ed è il guasto del 18/11/2026 sul listino rivenditori,
dove non si capiva più quale numero stesse sotto quale colonna. Lo
spazio è quello che resta a destra delle tre righe «PRODOTTO»; oggi
entra a misura piena sia con tre monete sia col solo euro (provato
leggendo le posizioni nel PDF: il titolo parte a x=382, «PRODOTTO» sta a
106). In pagina non cambia niente: lì un'intestazione dei prezzi non
c'è, la riga mostra il numero.

**LE FOTO NOSTRE NON PASSAVANO DAL PONTE, e mancavano da sempre**
(02/12/2026 sera, il titolare su una riga senza immagine: «perché qui
manca l'immagine? sul listino c'è»). `immagine-prodotto` è la edge
function che fa da ponte perché il sito non manda il permesso di leggere
i suoi byte da un'altra origine, e ammette **solo** gli indirizzi del
sito (`elitederma.shop/wp-content/uploads/`): una foto **caricata
dall'app**, che sta nel nostro secchio, veniva rifiutata con un 400 e il
PDF la saltava **in silenzio**.

| | dal sito | **dal nostro secchio** | senza foto |
|---|---|---|---|
| listino acquisti (299) | 190 | **78** | 31 |
| listino di vendita (196) | 189 | **6** | 1 |

Quindi **non era un difetto del listino acquisti**: sei foto mancavano
anche al listino rivenditori, da sempre. Il nostro secchio manda
`access-control-allow-origin: *` (provato), quindi per le nostre foto il
browser legge i byte **dritti**: niente ponte, e **nessuna funzione da
pubblicare**. Quelle del sito continuano a passare di là, perché senza
non si potrebbero leggere.

**E i 31 prodotti senza foto la pagina li conta e li nomina**: la loro
riga esce con un quadrato vuoto, ed è esattamente quello che si legge
come un guasto. Dirlo è l'unico modo di non far cercare un difetto che
non c'è.

**E I 103 NOMI MAI TRADOTTI** erano la mia omissione del pomeriggio:
allargando il listino da 196 a 299 prodotti, i 103 entrati non erano mai
passati dalla traduzione — avevo misurato «196 su 196», che era vero del
*vecchio* elenco. Tradotti con la regola di sempre (si traduce quello che
descrive, si lascia quello che nomina: Proomix, Exelash, Tekna,
Swarovski, Johnson's restano), e segnati `nome_tradotto_il`, quindi la
pagina li conta fra quelli **da rileggere**. Adesso **299 su 299**, e il
font copre i **331 caratteri** ora in uso con **zero** senza glifo
(misurato, non dato per buono).

**IL CINESE NEL PDF HA BISOGNO DI UN FONT, e senza non esce.** I font di
serie di pdf-lib sono **WinAnsi**: un carattere cinese disegnato con loro
`soloWinAnsi` lo butta via **in silenzio** — che su un foglio «trilingue»
è il peggio possibile. Quindi il cinese si disegna solo con un font vero
innestato, **in sottoinsieme** (un CJK intero pesa dieci megabyte e un
listino non si manda per email), e senza quel font il listino esce in
italiano e inglese **dicendolo**: la pagina lo scrive prima di generare, e
il risultato porta `cinese: false`. Il font **sta nell'app**
(`public/font-cinese.ttf`, Noto Sans SC Regular statico — non il
variabile, vedi qui sotto) e come ripiego nel secchio
pubblico `font-pdf` (migrazione `20261202180000`); in alternativa
`public/font-cinese.ttf`, che il codice prova per primo. **Pubblico in
lettura** perché il PDF lo compone il browser: dentro non ci sono dati di
nessuno, è un font. E il file si riconosce **dalla firma dei byte**, non
dal nome: una pagina HTML scambiata per font fa esplodere `embedFont` a
metà documento, e il listino non esce affatto.

**IL FONT È STATO PROVATO PER DAVVERO (02/12/2026), e le prove del banco
provavano solo il contrario.** Nel banco c'erano i due casi negativi —
niente font e un file che non è un font, tutti e due `cinese: false` — e
il caso positivo non l'aveva mai esercitato nessuno: un CJK vero dentro
`embedFont`. Fatto a mano con **Noto Sans SC variabile** (17,8 MB,
`NotoSansSC[wght].ttf` da google/fonts, firma `00 01 00 00`):

| | |
|---|---|
| `subset: true` | il font dentro il PDF pesa **5 KB**, in 35 ms |
| senza sottoinsieme | **11.163 KB** |
| il listino a due prodotti, col font dentro | 10 KB |

Poi il PDF **riletto con pdfjs**, perché «è uscito» non vuol dire «si
legge»: tornano `Ultra Clear 睫毛胶 10毫升`, `非目录物料`, `不含运费`,
cioè i nomi, il reparto 13 e la riga della spedizione. Gli undici
megabyte di differenza sono la misura di quanto vale quel `subset`.

**Un campione piccolo da tenere nel banco NON si ricava**: il subsetter
autonomo di `@pdf-lib/fontkit` (`createSubset().encode()`) esplode su
quel font variabile — il percorso interno di pdf-lib funziona, il suo no.
Quindi questa verifica resta a mano, e nel banco ci sono le **guardie sul
sorgente**, come per il resto di ciò che pdf-lib nasconde.

**E FONTKIT NON DIPENDE PIÙ DA CHI CHIAMA.** Era la trappola vera:
`creaListinoAcquistiPdf` leggeva `fontkit` da quello che gli passava chi
lo chiamava, e il ripiego — `caricaPdfLibLocale`, cioè quello che vale
per chi non passa `getPdfLib` — **fontkit non lo contiene**. Bastava una
prop dimenticata e il foglio «trilingue» usciva in **due lingue**, senza
un errore, con un `cinese: false` che nessuno guarda. Oggi se manca se lo
importa da sé, e **solo quando un font c'è davvero**: a chi stampa in due
lingue quel pacchetto non si scarica. Nell'app la prop c'era e c'è: il
guasto era in agguato, non in produzione.

**E IL FONT CARICATO IN PRODUZIONE È QUELLO SBAGLIATO** (02/12/2026
sera). Nel secchio `font-pdf` c'era già un `font-cinese.ttf` da 11,3 MB,
caricato alle 16:58 dal titolare. Letto il suo nome interno:
**«Noto Sans TC Thin»** — cinese **TRADIZIONALE**, e di peso **Thin**.
`embedFont` riusciva, il risultato diceva `cinese: true`, e il PDF usciva
**con dei buchi dentro le parole**: `产品` stampato ` 品`, `采购价` →
`采 价`, `非目录物料` → `非目 物料`, `内部文件` → ` 部文件`. Un carattere
che il font non ha non alza nessun errore — pdf-lib disegna il glifo
`.notdef`, che è vuoto.

Misurato sul testo vero del listino, **325 caratteri cinesi distinti**:

| | senza glifo |
|---|---|
| **Noto Sans TC Thin** (quello caricato) | **70** — di cui **14 nella cornice** (`购 产 费 单 计 内 汇 纹 绣 针 飘 烫 饰 录`) e 56 nei nomi |
| **Noto Sans SC** | **0** |

Più di un carattere su cinque, e `烫` manca — cioè il nome del reparto
**LAMINAZIONE** si sarebbe stampato bucato su ogni pagina che lo
contiene. Serve un **Noto Sans SC**, Regular: è quello dei fornitori
della Cina continentale, e il Thin a 8-9 punti su carta è comunque un
filo di capello.

**E DAL 02/12/2026 SERA IL FONT STA NELL'APP, non si carica più.** Il
titolare, messo davanti al foglio bucato: «ma tu che tutto puoi non ti
puoi scaricare da solo un font cinese?». Scaricarlo sì — è caricarlo nel
secchio che non posso, perché scrivere lì vuole una sessione e dal
browser ho solo la chiave pubblica. Ma la terza strada era la migliore e
non l'avevo presa: **`public/font-cinese.ttf`** (Noto Sans SC Regular,
7,9 MB, SIL OFL, licenza accanto nel file
`public/font-cinese-LICENSE.txt`), che il codice prova **per primo**.
Così non c'è niente da caricare, per nessuno, e **non si può più
caricare quello sbagliato**. Non pesa sul bundle: `public/` non si
impacchetta, e quel file lo scarica solo chi genera il listino.

**Il secchio resta come ripiego**, per il giorno in cui servisse un font
che l'app non ha, e `caricaFontCinese` torna adesso `{ bytes, origine }`
— `"app"` o `"secchio"`. Due conseguenze volute: la pagina **dice da
dove viene** il font, e col font dell'app **non offre «Sostituisci»**,
perché quel tasto scrive nel secchio che il file dell'app copre — un
tasto che non può riuscire è peggio di un tasto che manca. Quello che
sta nel secchio oggi (il TC Thin) non viene più letto.

**La guardia è una prova che rilegge `public/font-cinese.ttf`** e pretende
che sia un font vero e che pesi megabyte: senza, il giorno che quel file
si perde o al suo posto finisce una pagina HTML il cinese si spegne in
silenzio, e lo scopre un fornitore. **Provata rossa** togliendo il file.

**E «Noto Sans SC» DA SOLO NON BASTA: ci vuole il REGOLARE STATICO.** Il
file variabile di Google (`NotoSansSC[wght].ttf`, 17,8 MB) ha un asse di
peso che **parte da 100**, e pdf-lib innesta l'**istanza di partenza**:
quindi copre tutti i 325 caratteri e li stampa **a filo di capello**, che
su carta a 8-9 punti non si legge. È anche il motivo per cui il file
caricato si chiamava «Noto Sans TC **Thin**». Quello giusto è
**`NotoSansSC-Regular.otf`** (8,3 MB, da notofonts/noto-cjk
`Sans/SubsetOTF/SC/`): `fullName` «Noto Sans SC», `usWeightClass`
**400**, nessun asse — provato, 0 caratteri senza glifo e il foglio
riletto per intero, `产品` `采购价` `纹绣机` `睫毛/眉毛烫` `非目录物料`
tutti pieni. Il PDF pesa 54 KB col font dentro (un CFF si sottoinsieme
meno del TrueType: 54 KB invece di 5, e non cambia niente).

**LA COPERTURA ADESSO SI CHIEDE, invece di essere data per buona.**
`cineseSenzaGlifo(fontkit, bytes, testo)` domanda a fontkit carattere
per carattere, e il testo da coprire lo dice `testoCineseDelFoglio` —
**una funzione sola**, letta dal PDF e dalla pagina: due idee di «cosa ci
sarà scritto» vorrebbero dire un pannello che dice «a posto» e un foglio
coi buchi.

**I due pezzi valgono in modo diverso, ed è la decisione di fondo.** La
**cornice** — intestazioni, nomi dei reparti, piede — è nostra, fissa e
piccola: un buco lì vuol dire che il font è della **lingua sbagliata**, e
allora il cinese **non si disegna affatto** (`cinese: false`,
`fontDellaLinguaSbagliata: true`), perché mezzo foglio di parole bucate è
peggio di un foglio in due lingue dichiarato. Un buco in **un nome di
prodotto** no: è un carattere raro in una riga, e non deve portarsi via
il cinese delle altre centonovantacinque — si disegna e si dice quali.

**E il pannello lo dice PRIMA di generare**, nominando i caratteri e la
causa probabile («un TC al posto di un SC»): scoprirlo aprendo il PDF
vuol dire scoprirlo dopo averlo mandato a un fornitore. **E il font si
può sostituire**, cosa che prima non si poteva: il tasto compariva solo
quando il font *mancava*, quindi con un font sbagliato in archivio da
quella pagina non c'era modo di cambiarlo.

**DUE DIFETTI TROVATI LEGGENDO IL FOGLIO, non da una prova** — ed è la
stessa famiglia dell'«EUR» al posto di «€» del 18/11/2026: jsdom non
impagina, il documento si apre.

- **«1 products».** La banda del reparto scriveva `${n} products`: l'unica
  etichetta di sola lingua inglese di un listino trilingue, e su un
  reparto da un prodotto solo sbagliata anche di grammatica. Adesso
  `conteggioReparto` dà «1 prodotto · product» / «31 prodotti ·
  products», più `产品` quando il font c'è; il cinese il plurale non lo
  ha.
- **Il reparto fuori dizionario si stampava TRE VOLTE.**
  `repartoTradotto` ricade sull'italiano, ed è giusto — meglio di un
  buco — ma stampato tre volte di fila non è «resta in italiano», è una
  riga ripetuta. È **la stessa regola dei nomi dei prodotti**, che la
  banda non aveva: una lingua si scrive solo se dice qualcosa di diverso.
  Oggi tutti e **quattordici** i reparti veri sono nel dizionario
  (misurato), quindi vale per il giorno che qualcuno aggiunge una
  categoria al sito.

**LA SPUNTA DELLA SPEDIZIONE, letta alla lettera:** `costo × 0,70`, cioè
su 10,00 si stampa **7,00**. C'è un'altra lettura possibile e va saputa
perché sono soldi — se quel 30% fosse un ricarico **già dentro** il
prezzo, toglierlo vorrebbe dire `costo / 1,30` = **7,69**, settantanove
centesimi per pezzo di differenza. Vale la prima perché è quello che dice
la frase, e il giorno che si scopre che era l'altra si cambia in un punto
solo. **La percentuale si cambia dalla pagina** (non è un 30 battuto nel
codice, che sarebbe una soglia che non si può cambiare senza pubblicare), e
una percentuale storta — zero, negativa, oltre cento — **vale il prezzo
pieno**: meglio il pieno che uno negativo o inventato.

**E SUL FOGLIO LA SPEDIZIONE TOLTA NON SI ANNUNCIA** (02/12/2026 sera,
il titolare guardando il listino generato: «questa frase non ci deve
essere»). C'era — «senza spedizione / shipping excluded (-30%)» in rosso
sotto il nome, più `不含运费` — e l'argomento scritto accanto era che un
prezzo più basso degli altri senza una parola accanto si legge come un
prezzo diverso. **Vale il contrario, ed è una sua decisione:** quel 30%
è un conto **nostro**, e scriverlo su un foglio che va al fornitore gli
racconta come ci formiamo il prezzo. La spunta resta, il prezzo scende
(10,00 → 7,00), e la riga non lo dice più. **In pagina il prezzo pieno
barrato resta**: lì serve a chi preme la spunta, e non lo legge nessun
altro.

La guardia sta nel banco perché quel commento argomentava il contrario:
è esattamente il genere di riga che qualcuno rimette credendo di
correggere una dimenticanza. E **rilegge il codice senza i commenti** —
al primo giro è inciampata nella propria spiegazione, che cita la frase
tolta: una prova che non distingue il codice dalla sua spiegazione
protegge niente e accusa a caso (già pagato il 24/11/2026).

**La spunta sta accanto al PREZZO e non accanto all'altra**: due spunte
vicine che fanno cose opposte — una toglie il prodotto, l'altra gli cambia
il prezzo — si premono per sbaglio una per l'altra. Sulla riga il prezzo
pieno resta **barrato** accanto a quello nuovo. Nel PDF invece **non si
scrive niente**: lo diceva, ed è stato tolto la sera stessa — vedi il
punto qui sopra.

**E il totale è la somma del FOGLIO, non del costo pieno:** scende con le
spunte. Due numeri diversi — uno in pagina, uno nel PDF — sarebbero il
difetto da cui viene tutta questa pagina.

**Un difetto trovato dal banco di prova:** `importo(null, moneta)`
tornava **zero** invece di niente, perché `Number(null)` fa zero e non
«non lo so». Un prodotto senza prezzo sarebbe uscito a «$ 0.00» invece che
col trattino — e zero su un listino acquisti si legge come «ve lo
regaliamo».

**E LEGGEVA IL LISTINO SBAGLIATO** (stesso giorno: «nel listino che
stiamo lavorando non vedo i rotoloni, l'olio johnson, cotton fioc. Come
mai»). Perché nasceva da `v_prezzi_listini`, che è il listino di
**VENDITA**: la sua regola d'ingresso è `prezzo_vendita > 0`. Un rotolo
lettino, l'olio Johnson's e i cotton fioc **si comprano e non si
vendono**, quindi restavano fuori.

**Misurato: i prodotti attivi sono 301, nel listino di vendita ne entrano
196, e dei 105 che restano fuori 96 HANNO UN COSTO D'ACQUISTO.** Mancava
quasi un terzo di quello che si compra, ed era proprio la roba di
consumo: quella che si riordina più spesso. Adesso il listino acquisti ha
**la sua vista** (`v_listino_acquisti`, migrazione `20261202200000`), e la
sua regola è l'altra: **ci sta dentro quello che ha un costo
d'acquisto**, venduto o no. Da 196 a **294**.

**«MATERIALI FUORI CATALOGO», il reparto 13** (chiesto mentre la vista si
scriveva: «dobbiamo costruire una categoria specifica… dove inserire
tutti i prodotti che non hanno una categoria», e poi «meglio materiali
fuori catalogo»). La regola è esattamente quella: **nessuna categoria sul
sito**. Ci finiscono **47** prodotti — cotton fioc, olio Johnson's, rotolo
lettino, cancelleria, imballaggi, dispense dei corsi. Un **pezzo sfuso** di
un prodotto a catalogo (l'ago singolo, la lama singola) una categoria ce
l'ha e **resta nel suo reparto**: lì lo cerca chi riordina.

**Restano 23 prodotti in ALTRI PRODOTTI, e non è un residuo:** sono tutti
di **«Gemme Dentali»**, una categoria vera del sito che fra i dodici
reparti non ha un posto. Darglielo è una decisione del titolare.

**E una riga dice perché un prodotto sta qui e non negli altri listini:**
«si compra, non si vende». Senza, sembra una dimenticanza di quell'altro.

**IL REPARTO SI DECIDE IN UN POSTO SOLO, E UNA COPIA SI TIENE ONESTA CON
UN CONTROLLO.** La corrispondenza fra le categorie del sito e i dodici
reparti stava dentro `v_prezzi_listini`; adesso è la funzione
`listino_blocco_ordine`. **`v_prezzi_listini` non è stata toccata** — è la
vista che decide anche i punti delle master e le provvigioni, e rifarla
per spostare un CASE sarebbe un rischio senza guadagno — quindi la copia
resta, e a tenerla onesta c'è il **controllo 26 del test di sistema**
(migrazione `20261202210000`): se i due reparti smettono di coincidere, il
referto lo dice la notte stessa. Il giorno che qualcuno aggiunge una
categoria al sito e la mappa in un posto solo, lo stesso prodotto
finirebbe in due scaffali diversi secondo chi lo guarda — e non se ne
accorgerebbe nessuno, perché i due listini si aprono in due momenti
diversi. **Verde al primo giro: 0 prodotti in due reparti diversi.**

Migrazioni `20261202180000` (il secchio del font), `20261202190000` (i
nomi tradotti), `20261202200000` (la vista degli acquisti) e
`20261202210000` (il controllo 26) — rollback dentro ognuna, nessun dato
toccato tranne le traduzioni. Prove in
`prove/listino-acquisti.test.jsx` (85): le regole e i loro bordi, la
pagina **montata e le due spunte premute davvero** (compreso il controllo
che scrivano nella chiave giusta e non in quella dell'altro listino), e
il **PDF generato per davvero** — con le esclusioni, con un logo
illeggibile e con un nome pieno di caratteri fuori WinAnsi, che è quello
che fa fallire pdf-lib a metà strada senza che nessuna prova sulla
struttura lo veda. Più le **tre guardie sul sorgente** del 02/12 sera —
fontkit che non dipende da chi chiama, il conteggio nelle tre lingue, il
reparto che non si ripete — e le tre della **copertura del font**, con un
fontkit finto che sa disegnare solo quello che gli si dice (un CJK vero
nel banco non ci può stare). **Provate rosse** tutte.

### Il codice di un rivenditore non ha uno sconto fisso: segue i suoi scaglioni (02/12/2026)

Il titolare, mandando la tabella «5. I riassortimenti» del regolamento:
«sugli sconti dobbiamo far capire al sistema che si tratta di un
rivenditore che a differenza degli altri non ha sconto fisso ma se fa dei
minimi d'ordine più bassi l'app deve seguire la tabella dei
riassortimenti». E subito dopo: «quindi quando vado a creare un codice
devo dire se è di un rivenditore che segue i suoi scaglioni».

**UN CODICE PORTA UN LIVELLO, NON UNA PERCENTUALE** (colonna
`coupon.rivenditore_livello`, migrazione `20261202150000`, nessun dato
toccato: 94 coupon, zero con un livello). Una Professional che ordina 300 €
prende il 30%; la stessa che ne ordina 180 prende il 20%; sotto 100 €
niente. `valore` resta scritto e resta vero — è la percentuale **massima**
del livello, quella che la tabella del regolamento chiama così — perché la
leggono la pastiglia del banco, il controllo del tetto e il coupon di
WooCommerce.

**La percentuale del livello NON si scrive in tabella**: è `frazione ×
tetto_sconto_pct`, e tutte e due si cambiano da Listini rivenditori. Una
terza dichiarazione della stessa cosa, un giorno, si contraddice con le
altre due. Per lo stesso motivo nel modulo il campo del valore è **in sola
lettura** appena si scegli il livello.

**LA FASCIA SI MISURA SU UN TOTALE CHE DIPENDE DALLA FASCIA**, ed è il
punto che rende questo lavoro diverso da un filtro. Il regolamento dice
«il controllo si fa sul totale dell'ordine **ai prezzi del livello
candidato**»: quindi la fascia decide lo sconto e lo sconto decide il
totale su cui si misura la fascia. Il giro si chiude provando i livelli
**dal più alto in giù** e fermandosi al primo che si regge coi suoi
prezzi — lo stesso algoritmo di `avvisoFasciaSuperiore`, che esisteva già.
`fasciaDelCarrello` (in `src/rivenditori/regole.js`, accanto alle altre
regole dei riassortimenti) riceve `nettoAlLivello(livello)` e di prezzi non
ne tocca nessuno: li sa chi ha il carrello in mano. Tornando `null` quella
funzione dice «non lo so», e quel candidato **si salta** invece di essere
contato come zero — contarlo zero abbasserebbe la fascia, cioè sconterebbe
meno del dovuto per un dato mancante.

**Il netto è di ogni prodotto, non diviso 1,22.** La tabella si intitola
«Ordine netto» e due consulenze sono a IVA 0: dividere tutto per 1,22
direbbe il falso su di loro.

**IL CODICE DI UN RIVENDITORE PASSA SEMPRE DAL LISTINO**, qualunque sia la
fascia, e va scritto perché è il modo in cui questo si rompe in silenzio:
Partner fa il **10%** e la soglia dello sconto libero è **10**, quindi
`passaDalListino` direbbe di no e quel codice sconterebbe **piatto** su
tutto il carrello — N2 Fixa compreso, che di margine non ne ha. La soglia
esiste per le promozioni, non per un listino. Vale in **tre posti**: il
banco, `woo-crea-coupon` e `woo-aggiorna-coupon`; al banco la si ottiene
passando `soglia: 0` dentro `listinoCoupon`, perché
`scontoCouponCarrello` la ricontrolla per conto suo riga per riga.

**E NON SI FORZA.** Forzare vuol dire scontare piatto contro il listino, e
questo codice esiste per seguirlo scaglione per scaglione: le due cose
insieme non vogliono dire niente, e sulla stessa riga vincerebbe a caso
quella che un ramo guarda per prima. Lo vieta il database
(`coupon_rivenditore_non_si_forza`) e il modulo non offre la spunta — un
rifiuto del database su una scheda piena si legge come un guasto.

**IL LIVELLO DEVE ESISTERE** (chiave esterna verso
`rivenditori_livelli.codice`): scritto «profesional», il codice non
troverebbe nessuna fascia e sconterebbe **zero in silenzio**, mentre al
banco si legge «codice valido» e il cliente paga pieno.

**Cosa si legge al banco**, sotto il codice: «Rivenditore Professional ·
fascia Standard su 198,40 € netti — il suo massimo è 30,00%, ma su questo
importo la tabella dei riassortimenti dà 20,00%». Senza quella riga,
«−20%» su un codice che dice 30 sembra un difetto dell'app — ed è invece
la tabella che funziona. **E sotto il minimo non si legge verde:** un
rivenditore che non arriva ai 100 € non sconta niente, e «Codice valido:
−0,00%» in verde farebbe credere a chi batte di aver scontato. Si legge
«Codice valido, ma su questo carrello non sconta niente» più quanto manca.

**E «TIPO DI SCONTO» NON SI TOCCA PIÙ**, trovato da una domanda sua
mentre creava il codice: «se seleziono dalla tendina il livello del
rivenditore, alla riga successiva, tipo di sconto, non devo mettere
niente giusto?». Giusto — ma la tendina era rimasta **premibile**, e
scegliere «Importo fisso sul carrello» *dopo* il livello avrebbe salvato
un coupon da **30 EURO** al posto del 30%: l'effetto che rimette
«percent» guarda il livello, e il livello non era cambiato. Adesso la
tendina è spenta col perché nel titolo, e `tipo_sconto` lo forza anche il
payload — la tendina spenta è comodità, il payload è la serratura, e vale
anche per una scheda aperta da prima della pubblicazione.

**Nel modulo, gli scaglioni si leggono prima di salvare** — «da € 250 in
su → 30,00% · da € 150 a € 249,99 → 20,00% · da € 100 a € 149,99 → 10,00%
· sotto € 100 → nessuno sconto» — ricavati dai minimi dei livelli e mai
oltre il livello scelto: una Professional non prende il 40% nemmeno con un
ordine da duemila euro.

**IL SITO NON SA FARE LE FASCE, e il rimedio è la spesa minima.** Un
coupon di WooCommerce porta **una** percentuale: lo snippet
`elitederma-sconto-fasce.php` sa applicare la frazione per prodotto, non
sa quale fascia spetta a quell'ordine. Quindi un codice di rivenditore
nasce con `spesa_minima` = il **minimo del suo livello**: sotto quella
cifra il sito **rifiuta il codice** invece di concedere il massimo del
livello. È più severo della tabella e mai più generoso — al banco le
fasce basse continuano a valere, perché lì il conto lo fa l'app. Per
avere le fasce anche sul sito servirebbe mettere i minimi nelle meta del
coupon e aggiornare lo snippet, che da qui non si scrive.

**Un difetto vero trovato dal banco di prova, e non era di questo
lavoro:** `dettaglioNetto` — le due righe «Netto scontato / Netto non
scontato» nel riquadro dei conti — nasce da **una** percentuale sul netto
coperto, ma dal 19/11 col listino ogni prodotto sconta la sua parte,
quindi quei numeri non tornavano col totale che si incassa. Adesso quelle
righe **non compaiono quando comanda il listino**: due numeri veri che
insieme dicono una cosa falsa. Era sbagliato anche su `need30` da due
settimane, senza che si vedesse. E il `useMemo` non aveva
`listinoCoupon` fra le dipendenze, quindi restava quello di prima mezzo
secondo dopo l'arrivo dei cedibili.

**La tendina del banco ha una famiglia in più**, prima di tutte: «Codici
dei rivenditori — a scaglioni», e la voce dice «rivenditore Professional:
a scaglioni, max 30%». Mescolarlo ai codici per tutti vorrebbe dire
leggere il suo tetto come se fosse lo sconto.

Prove in `prove/codice-rivenditore-a-scaglioni.test.jsx` (27). La prima
vale più delle altre: **la tabella del regolamento, riga per riga e
colonna per colonna** — trenta numeri — ricavata dai cinque minimi dei
livelli, più il confronto fra `fasciaRiassortimento` e
`fasciaDelCarrello`, che devono dire gli stessi numeri. Poi il caso
circolare (480 € a prezzi Distributor, 520 a prezzi Premium: vince
Premium), il livello che non si supera mai, il prezzo sconosciuto che
salta il candidato, il banco **montato e battuto** nei due carrelli, e il
modulo con la spunta, il livello, il valore in sola lettura, la forzatura
assente e il payload salvato davvero. Più tre guardie che rileggono la
migrazione, le due edge function e App.jsx.

**Provata rossa** rimettendo la percentuale fissa: cadono due prove — e la
prima volta **non ne cadeva nessuna**, perché controllavano la frase e non
i soldi. È la trappola di questo banco: una prova che legge la
spiegazione passa anche quando il conto è sbagliato. Adesso guardano gli
euro — 161,64 di sconto su dodici pezzi, zero su uno.

**DUE EDGE FUNCTION DA PUBBLICARE** (il classificatore nega il deploy a
me; `deno check` verde su tutte e due):

```
supabase functions deploy woo-crea-coupon --project-ref snhvvipszhfllrgemsdu
supabase functions deploy woo-aggiorna-coupon --project-ref snhvvipszhfllrgemsdu
```

Finché non lo sono, un codice di rivenditore **al banco funziona da
subito** — lì il conto lo fa l'app — mentre sul sito un codice di livello
**Partner** arriverebbe senza la frazione e sconterebbe piatto il 10%. Dai
livelli Standard in su il sito è già giusto, perché quelle percentuali
superano la soglia da sé.

### Tutti i codici sconto, al banco di chi amministra (02/12/2026)

Il titolare: «ho creato un codice claudia30, tutti i codici devono
essere visibili e applicabili sul POS di quelli dell'amministrazione,
come adesso succede per need30, perché in quel modo se una rivenditrice
chiama telefonicamente Stefano per fare un ordine telefonico Stefano, o
io, o Raf, possono applicare lo sconto al loro carrello per far
risultare al rivenditore quella serie di prodotti».

**`claudia30` NON ESISTE, e questa è la prima metà della risposta.**
Cercato in tutti e due i posti dove un codice può vivere: in
`coupon` non c'è (e l'ultimo codice scritto da una persona è `black26`
del 19/11 — dopo di lui solo il cron dei referral), e sul sito non c'è
nemmeno — provato col carrello della Store API, lo stesso gesto del
Black Friday: **«Il codice promozionale "claudia30" non può essere
applicato perché non esiste»**. Quindi nessuna tendina poteva mostrarlo.
Sul sito c'è invece **`claudia10`** — 10%, nato il 21/05/2025, 14 usi,
spesa minima 60 € — e quello è il caso del punto qui sotto.

**UN CODICE NATO SOLO SU WOOCOMMERCE IL POS NON LO PUÒ APPLICARE**, e va
saputo: sul sito ci sono **281 coupon**, in `coupon` una novantina. Lo
specchio `woo_coupon` tiene codice, tipo e importo e **non** tiene base
(netto o lordo), ambito, fasce né spesa minima — cioè proprio le cose da
cui il banco ricava il prezzo. Applicarne uno da qui vorrebbe dire
inventargli le regole. **Un codice che deve valere anche al banco si
crea da Genera Coupon**, che scrive da noi e sul sito nello stesso
gesto.

**LA TENDINA MOSTRAVA UN CODICE SU QUARANTATRE.** Misurato il
02/12/2026, i codici attivi e dentro la loro finestra sono **43**: 1
senza padrone (`need30`), 7 d'aula, 17 referral delle master, 18 di
acquisto personale. La tendina «Codice sconto» ne offriva **uno**, perché
chiedeva `!master_id && !corsi_date_id`; gli altri quarantadue
funzionavano — `trovaCouponPerCodice` li trova — ma solo sapendone la
sigla a memoria e battendola nel campo del codice extra: TG997U, MS468K,
AP8C43. **Un codice che si può usare solo ricordandoselo è un codice che
non si usa**, ed è la stessa famiglia del «POS fisico» del 7/11 e di
«Importa pacchetto» del 9/11 — la strada c'era e non la trovava nessuno.

**LE FAMIGLIE SI NOMINANO**, e non è decorazione: applicare il referral
di una master e applicare il codice con cui compra per sé sono due gesti
con due conseguenze diverse, e chi scegli deve leggere quale dei due sta
prendendo invece di dedurlo da una sigla. Quattro `optgroup`, in
quest'ordine: **codici per tutti · codici d'aula · referral personali ·
acquisto personale di una master**.

**L'ORDINE DEI CONTROLLI È IL PUNTO IN CUI SI SBAGLIA IN SILENZIO:** un
codice d'aula porta **anche** il `master_id` di chi tiene quella classe,
quindi guardare prima il master farebbe sparire l'intera famiglia dei
codici d'aula dentro i referral — lo sconto di una classe offerto sotto
il nome di un referral personale. `famigliaCodiceBanco` guarda
`acquisto_master`, poi la classe, poi il master.

Tre cose che la voce dice, perché ognuna è un modo di sbagliare al
telefono:

- **di chi è il codice.** I diciassette referral scontano tutti il
  4,38%: senza il nome della master sono diciassette righe identiche.
  Per questo dentro una famiglia l'ordine è per **descrizione** e non per
  sigla;
- **quale classe**, per un codice d'aula — corso, città e date, non la
  descrizione: due edizioni dello stesso corso hanno la stessa frase
  addosso, ed è la lezione del 05/10/2026;
- **fino a quando vale.** Un codice che scade domani va saputo *prima* di
  prometterlo a chi sta al telefono.

**E DICE A CHI VANNO I PUNTI.** Non è un dettaglio tecnico:
`v_punti_master_righe`, quando l'operatore non è una master, attribuisce
la vendita leggendo il `master_id` **del codice** — quindi applicando
TG997U dal banco dell'ufficio i punti diventano di Tommaso. È il
comportamento giusto per un referral, e adesso sta scritto dove si
scegli (`data-punti-del-codice`), con la frase cambiata per il codice di
acquisto personale, che è un'altra cosa.

**Solo al banco di chi amministra** (`puoScontare`, cioè amministratore e
programmatore: oggi John, Stefano, Raf, Elena e Chiara da supervisore).
A una master la tendina non compare, e non è una dimenticanza: il codice
con cui compra un'altra master non si scegli da lì. Lei ha le sue voci
in «Opzioni di vendita» — referral, acquisto personale, codici ristretti
— e il campo del codice extra.

**La bozza resta fuori**, come prima: un codice in bozza non è ancora
nato, e proporlo al banco vorrebbe dire pubblicarlo di fatto.

Nessuna migrazione, nessun dato toccato. Prove in
`prove/tutti-i-codici-al-banco.test.jsx` (14): la regola e i suoi bordi
(il codice d'aula che non diventa referral, l'acquisto personale che
viene prima, la bozza e le due date fuori finestra), la pagina **montata
e la tendina scelta per davvero** — i quattro gruppi, il nome della
master sulla voce, la classe sul codice d'aula, la riga dei punti, e il
banco di una master dove la tendina non c'è — e **la guardia che rilegge
`src/App.jsx`**: la condizione di prima non deve tornare. **Provata
rossa** rimettendola: cadono sei prove, la guardia compresa — e una
prova che monta la pagina questo guasto non lo vedrebbe, perché il
componente mostrava fedelmente l'elenco che gli arrivava.

**Una prova del 7/11 è andata rossa, giustamente:** inchiodava la regola
di prima («il codice di una master non è di tutti») e adesso pretende il
contrario, con il perché scritto accanto.

**Resta da fare, ed è del titolare:** creare `claudia30` da Genera
Coupon, perché un codice al 30% non è una riga da scrivere al posto suo
— sopra la soglia del 10% la percentuale è un **tetto** e ogni prodotto
sconta quanto il listino rivenditori gli consente (19/11/2026), quindi un
30% piatto sarebbe una **forzatura** col motivo scritto. E va deciso se
i codici dei rivenditori che vivono solo sul sito — `claudia10` e gli
altri — vanno ricreati da noi per poterli applicare al banco.

### I contanti di ieri si segnano oggi: due giorni di coda sul tasto (30/11/2026)

Seguito immediato del punto qui sopra. Accesa A.C.M. sulle otto classi
future di ANDREA PAURA, restava il caso che l'aveva fatta scattare: i
**395 € in contanti di MARIAROSARIA VITALE**, incassati in aula il 28/11,
che il 30/11 non avevano più nessun posto dove essere segnati. Il
titolare: «mi devi sbloccare quella classe per far registrare ad Andrea
Paura i soldi del corso anche se la classe è finita. Che ne so,
**spostati 2 giorni** la possibilità di inserire i soldi sulle classi».

**La finestra si chiudeva con l'ultimo giorno di lezione**, e il motivo
per cui è sbagliato si legge in una riga: **l'incasso avviene in aula, la
registrazione avviene quando ci si siede.** Sono due momenti diversi, e
fra i due ci sta una notte. Una master che incassa alle 19 di sabato e
apre l'app domenica mattina trova una pagina che non c'è più — e i soldi
li ha in mano lei.

**ADESSO LA FINESTRA HA UNA CODA DI DUE GIORNI**: apre tre giorni prima
dell'inizio (com'era) e si chiude due giorni dopo `data_fine`. Sul caso
vero i due giorni **coprono esattamente oggi** — 28 + 2 = 30 novembre —
quindi non è servita nessuna eccezione a mano: la regola che il titolare
ha dettato apre quella classe adesso e **la chiude da sé domani**, che è
poi quello che aveva chiesto («poi magari domani la stacchi»).

**E SI CHIUDE DA SÉ, che è la parte che conta.** Nessun lavoro notturno
che passi a spegnere gli interruttori rimasti aperti, e niente che
qualcuno debba ricordarsi di staccare: un permesso concesso «solo per
oggi» e tolto a mano è un permesso che resta aperto per sempre, perché
chi l'ha dato il giorno dopo ha altro da fare.

**IL CONTO STA IN UN POSTO SOLO**, ed è la metà del lavoro che non si
vede: `ultimoGiornoAcm(data_fine)` la leggono **tutti e due i lati** — la
scheda della master (`acmNellaFinestra`) e l'interruttore dell'ufficio
(`acmScaduto`, che decide anche se il tasto A.C.M. si può ancora
premere). Con due confronti separati l'ufficio avrebbe letto «si è chiuso
da solo» mentre lei aveva il tasto davanti, e **nessuno dei due avrebbe
saputo quale dei due aveva ragione**. Era già scritto due volte prima di
oggi: è quello che rende questa correzione una riga sola invece di due.

**UN CORSO FINITO STA NELLO STORICO, e per due giorni il tasto era
lì dentro.** Un corso passa nello storico il giorno dopo la fine — e
deve, perché prima restava fra i prossimi per cinque giorni e la master
leggeva «in programma» su un corso già fatto. Ma con la coda esiste per
due giorni un corso **con la contabilità ancora aperta in un'altra
linguetta**: il tasto c'è e non si trova, perché si guarda «Prossimi
corsi». È lo stesso modo di mancare di «il tasto non funzionava» — non
mancava, non era dove si guardava. Adesso la dashboard lo **dice in tutte
e due le viste**, nominando il corso e fino a quando («LAMIN IND
SOPRA+IKE del 28/11/2026 — fino al 30/11/2026»), con il tocco **«Aprilo
in Storico →»** che porta là. Compare **solo quando è vero**: una riga che
c'è sempre si impara a saltare.

**L'interruttore non si allarga, ed è il patto del 10/09/2026.** La coda
sposta **quando** la finestra si chiude, non **a chi** si apre: senza
A.C.M. acceso su quella edizione non si vede niente, né prima, né
durante, né nei due giorni dopo. Una prova lo inchioda.

**Controllato che il server accetti la scrittura**, perché un tasto che
compare e un server che rifiuta sarebbero peggio di niente:
`master_segna_incassato` non guarda nessuna data e non guarda A.C.M. —
cerca la classe dal token e scrive. Quindi la coda vive tutta nella
pagina, e non è servita nessuna migrazione.

Prove in `prove/contabilita-master-due-giorni-di-coda.test.jsx` (15), sui
numeri veri di quella classe: la somma che non inciampa sul cambio di
mese né di anno, i sei bordi uno per uno (quattro giorni prima no, tre
sì, l'ultimo giorno di lezione sì, il primo e il secondo di coda sì, il
terzo no), la finestra che **non** è il permesso, e la scheda **montata e
premuta** nei quattro casi. **Provate rosse tutte e due le guardie**:
rimettendo `oggiStr <= data_fine` nella scheda cadono tre prove (due
montate e la guardia), e rimettendo il confronto vecchio nell'ufficio
cade quella che pretende che i due lati chiudano lo stesso giorno — cioè
il difetto che nessuna prova montata vedrebbe.

**Acceso A.C.M. anche sulla classe del 28/11**, che era spenta: senza
l'interruttore la coda non avrebbe mostrato niente.

### La cassa contanti si legge un mese alla volta (28/10/2026)

Deciso dal titolare: chi usa la cassa non deve leggere «quanto è entrato
e uscito in tutto». La sezione «Come si compone» — buste, vendite,
versamenti, prelievi e spese sommati dall'apertura in poi — è sostituita
da **«Il mese»**: frecce per scegliere il mese (dall'apertura a oggi), il
**riporto dal mese precedente** (o il saldo all'apertura nel primo mese),
i parziali di quel mese e il **saldo a fine mese**. Lo storico mostra solo
i movimenti del mese scelto. Il **saldo in cassa** in cima resta: è il
cassetto, e chi preleva deve saperlo. Ogni flusso ha la sua data: le buste
quella del rientro, le vendite quella dell'ordine, le spese quella del
pagamento. Prove in `prove/cassa-contanti-per-mese.test.jsx`.

### Il POS fisico a una master che sta in una classe a Roma (04/12/2026)

Il titolare: «mi devi attivare la modalità di pagamento POS sulle master
quando stanno in un corso a Roma. Nelle altre località glielo lasci
disattivato, ma se la master apre il suo POS perché sta in una classe a
Roma, devi attivare il pagamento anche con il POS fisico».

**È il terzo caso della stessa regola, e per lo stesso motivo dei due di
prima:** il terminale è un **oggetto**, e conta dove si trova. Chi
amministra ce l'ha perché sta in amministrazione (7/11/2026); chi sta al
banco di una fiera perché lì lo si porta (7/11/2026); e una master che
tiene una classe a **Roma** perché la sede è lì.

**Le altre città restano come erano**, ed è metà della richiesta: a
Milano o a Napoli il terminale non c'è, e offrirlo vorrebbe dire
dichiarare incassata una vendita su una macchina che non è in quella
stanza. Lì la carta resta il **QR**, che è l'unica strada in cui il
pagamento si **prova** (23/10/2026) — col terminale si **dichiara**.

**«IN QUALE CLASSE STA ADESSO» NON È UNA NOZIONE NUOVA:** sono le classi
che il POS già considera sue (`corsiEleggibiliPos`) — i giorni del corso
più i cinque dopo, e solo dove è assegnata, seconda master compresa. Due
idee di questa cosa direbbero due cose sullo stesso banco: la tendina del
corso una classe e il terminale un'altra. La coda di cinque giorni è
voluta: una vendita incassata col terminale durante il corso si registra
anche il giorno dopo, e se la scelta sparisse non si potrebbe più
scrivere com'è stata incassata.

**IL TRANELLO È IL TIPO DI OPERATORE, e senza quella riga la regola si
apre a tutti:** per chi **non** è una master `corsiEleggibiliPos` sono
**tutte** le classi della finestra, e a Roma ce n'è quasi sempre una —
quindi il terminale comparirebbe a qualunque venditore, sempre. Una prova
lo inchioda, e **provata rossa** togliendo il controllo cadono due prove.

**VELLETRI NON È ROMA** (tre classi in archivio): è provincia, ma il
terminale sta in ufficio. La città si confronta **normalizzata**, perché
in `corsi_date.citta` Roma è sempre «ROMA» (48 su 48, misurato) ma altre
no — «san severo», «Camaiore (LU)». L'elenco sta in **un posto solo**
(`CITTA_COL_TERMINALE` in `src/pos/terminale.js`), e una prova pretende
che App.jsx non ne tenga una copia: due liste aprirebbero il terminale in
una città e non nell'altra. Aggiungerne una è **una parola**, ed è una
decisione del titolare.

**Un'assistente non ce l'ha**, ed è quello che è stato chiesto («sulle
master»). Non costa niente — la carta una strada ce l'ha comunque, il QR
— e aprirla anche a lei è una decisione, non una casella da allargare di
nascosto.

**La riga che dice PERCHÉ il tasto è comparso** si scrive solo alla
master («Sei in una classe a ROMA, dove c'è il terminale… nelle altre
città questa scelta non compare»): chi amministra ce l'ha sempre e chi è
in fiera ha già il suo avviso, e un tasto che un giorno c'è e un giorno
no, senza una parola, si legge come un difetto.

**E resta una dichiarazione, non una prova**, come dal 7/11: il database
accetta `terminale_fisico` da chiunque, perché con un account Supabase
per tutto lo staff nel JWT non c'è il ruolo (§ 4). Questa è una
serratura della pagina, e diventa una policy il giorno in cui i ruoli
passeranno dal JWT. Per lo stesso motivo **non diventa la scelta di
partenza**: dal 9/11/2026 il POS nasce senza nessun metodo scelto.

Nessuna migrazione, nessun dato toccato. Prove in
`prove/terminale-a-roma.test.jsx` (15): la città e i suoi bordi, chi lo
prende e chi no, il tranello del tipo, e il **banco montato per davvero**
— a Roma i quattro tasti e la riga che spiega, a Milano tre tasti e
nessuna riga. **Provate rosse** tutte e due le guardie.

### La firma stampata è del modello, non della master (04/12/2026)

Il titolare, davanti a un diploma di COLORI E CORREZIONI senza firma:
«Chiara faceva solo Evolution Strokes e io ho caricato il diploma di
Evolution Strokes già con la firma sopra, e quindi avevamo disattivato
la creazione della firma per Chiara. Invece adesso Chiara si è trovata a
fare colori e correzioni, e siccome c'è questa disattivazione, anche il
diploma di colori e correzioni non viene firmato».

**LA SPUNTA ERA SULLA COSA SBAGLIATA.** `master.diploma_gia_firmato`
dice «questa **persona** non si firma», quindi la segue addosso su ogni
corso che prende: era una scorciatoia per dire «quel **modello** è già
firmato», e il giorno che Chiara ha preso anche COLORI E CORREZIONI quei
diplomi sono usciti vuoti. La firma dei diplomi non è un'immagine, è il
nome della master scritto nel font corsivo, e quel flag lo lascia in
bianco.

**MISURATO LEGGENDO I PDF, non i commenti:** tutti e 28 i modelli in
archivio aperti con pdfjs, uno per uno. I file con la firma stampata
dentro sono **due**:

| modello | firma dentro | corso | master di oggi |
|---|---|---|---|
| `template-...-Evolution.pdf` | «Chiara Colonnelli», a `y=81` | EVOLUTION STROKES | CHIARA COLONNELLI |
| `template-...-Areola.pdf` | «Chiara Colonnelli», a `y=81` | AREOLART | **VALENTINA CALASCIBETTA** |

**E IL SECONDO È PEGGIO DEL PRIMO**, e non lo cercava nessuno: su
AREOLART l'app scriveva la firma di **Valentina sopra quella di Chiara
già stampata**. Due firme, una di chi non ha tenuto il corso. Le due
edizioni sono del 14/02 e del 07/03/2027, quindi non è ancora uscito
niente — ma era un foglio da non consegnare.

**LA RIGA È PER FILE, non per pacchetto e non per corso**
(`diplomi_modelli`, chiave il percorso). I modelli **sono condivisi**: il
Micro sta addosso a 7 pacchetti, il PMU BASE a 11, il Needling a 7,
Evolution a 2. Con una colonna sul pacchetto, marcare il PMU base
vorrebbe dire spuntare **undici** caselle, e dimenticarne una vuol dire
un pacchetto che stampa due firme mentre gli altri dieci no. E non è del
corso: `PMU BASE` ha **sette** modelli diversi fra i suoi pacchetti, e
il modello del Micro lo usano tre corsi.

**LA FIRMA SI DECIDE PER ALLIEVA, non per classe.** Il modello lo decide
il **pacchetto** di ciascuna (`percorsoDiplomaDi`), quindi due allieve
della stessa classe possono averne due diversi — uno già firmato e uno
no. Prima era un testo solo, calcolato una volta in cima alla funzione.

**La riga porta anche DI CHI è la firma** (`firma_di`), e non è una
curiosità: è l'unica cosa che permette di dire «questo modello porta la
firma di un'altra persona» quando il corso passa a qualcun altro — cioè
il caso di AREOLART. Chi stampa lo legge **prima del foglio**, in tutti
e due i posti che generano diplomi.

**Le due ragioni per non firmare restano due, e sono fatti diversi:** il
modello è già firmato (segue il **file**) oppure quella master firma a
mano su qualunque corso tenga (segue la **persona**). La colonna sulla
master non si cancella e il suo ramo resta; **la spunta di Chiara è
stata spenta**, ed era l'unica delle 19 master ad averla.

**E `toTitleCase` è uscito da App.jsx** (`src/testo-maiuscole.js`): la
regola della firma ha bisogno della stessa, e la mia prima copia
maiuscolava anche dopo l'apostrofo — su «D'ANGELO» una diceva
«D'angelo» e l'altra «D'Angelo», sullo stesso diploma. Lo leggono 220
punti e nessuno di loro è cambiato.

La spunta sta in **Impostazioni → Tipologie di kit**, sotto il modello
associato, e dice a quanti pacchetti vale quel file. La scrittura conta
le righe cambiate: un upsert che non ha toccato niente dice «va bene»
uguale, e qui vorrebbe dire una firma che si crede segnata e un diploma
che continua a uscire con due nomi sopra.

Migrazione `20261204180000` (tabella, le due righe misurate, la spunta
di Chiara spenta; rollback dentro, e dice che tornando indietro COLORI E
CORREZIONI torna senza firma e AREOLART torna a portarne due). Prove in
`prove/firma-del-modello.test.jsx` (25): il caso vero, i tre casi del
calcolo, i bordi (modello sconosciuto = si firma, `firma_inclusa` senza
nome che non segnala), la pagina **montata e la spunta premuta** — con
il nome chiesto e normalizzato, la domanda annullata che non scrive
niente — e le guardie: la decisione per allieva, i chiamanti che passano
i modelli, la tabella nella mappa che **carica** (è il guasto del
03/12), e l'avviso che si legge prima del foglio. **Provate rosse**
rimettendo i guasti: cade la regola in 5 prove, la tabella non chiesta
in 1, la scrittura che non conta in 1.

### Il viaggio è di una persona, e lo stato del corso si calcola (04/12/2026)

Il titolare: «lo stato del viaggio di un corso è salvato in più punti che
non coincidono, e chi legge i dati dal database vede informazioni
sbagliate», con quattro classi che a schermo risultano complete e in
tabella hanno `viaggio_prenotato = false`.

**MISURATO PRIMA DI TOCCARE NIENTE, E LA MISURA RIBALTA IL SOSPETTO.**

| | |
|---|---|
| `corsi_date` | 140 righe |
| ↳ `viaggio_stato` valorizzato | **140** ← la colonna viva |
| ↳ `viaggio_prenotato = true` | **7**, e **sei** dicono `viaggio_stato = 'non_occorre'` |
| ↳ `viaggio_file` con dentro qualcosa | 30 |
| ↳ `viaggio_assistente_prenotato` / `_file` | **0 / 0**, vuote da sempre |
| `corsi_date_docenti` | 26 righe, `viaggio_stato` su tutte e 26, `viaggio_prenotato` su **zero** |

La schermata scrive `viaggio_stato` e `viaggio_file` — sulla riga del
master in `corsi_date`, su quella degli altri in `corsi_date_docenti` —
e **non scrive `viaggio_prenotato`**: in tutto il codice non c'è un
punto che lo tocchi. Quel booleano è congelato a un'interfaccia che non
esiste più, e si contraddice da solo.

**QUINDI NON C'ERA NIENTE DA SPOSTARE**, ed è il risultato di una misura
e non una comodità: nelle colonne deprecate non ci sono file (zero), non
ci sono note (zero), e l'hotel non le ha mai usate — sta in
`alloggio_id` e `costo_hotel`, che non si toccano.

**LA FONTE È IL PARTECIPANTE.** Il master non ha una riga in
`corsi_date_docenti`: la sua riga **è la classe**, ed è esattamente il
motivo per cui lo stato del corso non poteva che divergere. La vista
`v_viaggio_partecipanti` li mette in fila, e `v_viaggio_corsi` calcola
lo stato: **non_occorre** se a nessuno serve, **completo** se a qualcuno
serve e tutti quelli a cui serve l'hanno prenotato, **da_prenotare** se
ne manca uno. I due non si fondono in un verde solo: un corso dove
nessuno viaggia e uno dove i biglietti sono stati comprati sono due
fatti diversi, e chi compra i biglietti deve distinguerli. Al
04/12/2026: **60 da prenotare, 43 non occorre, 37 completo**.

**E L'ASSISTENTE VEDEVA I BIGLIETTI DELLA MASTER.** Trovato strada
facendo, ed è la parte che toccava delle persone: `CardDataMaster`
leggeva `corsoData.viaggio_file` e `corsoData.viaggio_stato`, cioè
**sempre** il viaggio del master titolare. Quindi un'assistente, e dal
24/11/2026 anche una **seconda master**, aprivano la propria scheda e
trovavano i documenti di qualcun altro — con sicurezza, e senza modo di
accorgersene. Adesso la scheda riceve il viaggio **di chi guarda**
(`viaggioDiChiGuarda`), e chi non ha una riga sua — il titolare — ricade
sulla riga della classe, che è la sua.

**La schermata di Stefano non è cambiata di un pixel**, ed era la
richiesta: le due celle restano dov'erano e scrivono dove scrivevano.
Una prova lo pretende.

**Le colonne doppie restano, deprecate.** Non si cancellano — sette
righe sono la traccia di com'era — ma ognuna porta scritto nel database
che è deprecata e cosa guardare al suo posto: in questo progetto una
colonna che sembra viva e non lo è ha già fatto danni. E
`biglietti_vista`, la funzione della rotta `?biglietti=` tolta il
31/10/2026, è stata **eliminata**: zero chiamanti, eseguibile solo da
`service_role`, ed era l'ultimo punto del database che nominava
`viaggio_assistente_file` — un lettore dimenticato è il modo in cui una
colonna deprecata torna viva. Si ricrea dalla migrazione
`20260917010000`.

**Due controlli nel test notturno** (`20261204170000`): le colonne mai
scritte devono restare a **zero** (rotto se no — nessuno deve mai
scriverle), e `viaggio_prenotato` non deve **crescere** oltre i sette
congelati (guarda se sì). «Non si scrivono più» è una promessa, non un
fatto che il database faccia rispettare: la prova del banco rilegge
`src/App.jsx`, ma un domani a scriverle potrebbe essere una edge
function o una query a mano, e lì solo il numero le vede.

**LA VERIFICA, sui corsi dei prossimi 60 giorni:** 24 corsi, lo stato
calcolato coincide con i pallini della schermata su **24 su 24, zero
divergenze** — confrontando la vista con la stessa regola riscritta con
un'espressione **diversa**, così una svista dentro la vista si sarebbe
vista. Il vecchio booleano, su quei 24, sbagliava **5 volte**.

Prove in `prove/viaggio-dai-partecipanti.test.jsx` (18): le regole e i
loro bordi, il ripiego sul valore mancante uguale a quello della
schermata, i tre casi del calcolo, l'assistente e la seconda master che
vedono i **loro** biglietti, e le guardie — nessuno scrive le colonne
deprecate, le due celle della schermata sono ancora quelle, e **la
regola SQL e quella JS dicono la stessa cosa**, condizione per
condizione.

### Il tracking delle spedizioni dei fornitori (04/12/2026)

Chiesto dal titolare: «nella sezione riordini aggiungi il tracking delle
spedizioni dei fornitori». Di un ordine si sapeva solo **quando** era
stato fatto: misurato prima di costruire, **dodici righe erano ferme su
«ordinato»**, la più vecchia dal 9 ottobre, e per sapere dove fosse la
merce bisognava chiamare il fornitore.

Quattro colonne su `riordini_in_corso` (migrazione `20261204120000`) —
`corriere`, `tracking_numero`, `tracking_url`, `arrivo_previsto` —
**tutte facoltative**, ed è il patto: i **184** riordini già in archivio
restano validi con le colonne vuote, e un ordine fatto per telefono
senza corriere si segna come prima. Nessun dato toccato.

**IN RITARDO VUOL DIRE DUE COSE INSIEME**: ancora `ordinato` **e** con
l'arrivo previsto già passato. La prima non è pleonastica — un ordine
*ricevuto* il 20 che era atteso il 15 è arrivato tardi, ma non è più un
problema, e segnarlo in rosso vorrebbe dire un elenco che si riempie di
allarmi per cose risolte, e allora non lo si guarda più. Senza
`arrivo_previsto` **non si sa**: non è in ritardo e non è in orario. La
regola sta in `src/magazzino/tracking-riordini.js`, letta dalla riga che
si colora e dal filtro, e in `v_riordini_in_ritardo` per chi la chiederà
al database: due idee di «in ritardo» direbbero due numeri sulla stessa
merce.

**IL LINK SI APRE SOLO SE È UN INDIRIZZO WEB.** Quel campo lo riempie
una persona incollando quello che le ha mandato il fornitore, e un
`javascript:` finito lì dentro diventerebbe **un tasto che esegue del
codice dentro il gestionale**: passano `http` e `https`, il resto si
mostra come testo e il pannello lo dice mentre si scrive. Il link porta
`rel="noopener"`, o la pagina aperta può toccare quella che l'ha aperta.

**Il vuoto si scrive come vuoto** (`null`, non `""`): una stringa vuota
passerebbe ogni controllo di «c'è qualcosa» e mostrerebbe una pastiglia
vuota accanto alla riga. È la stessa famiglia di `Number(null)` che fa
zero (02/12/2026).

**La ricezione e il carico del magazzino non sono stati toccati**, ed era
la richiesta esplicita: una prova rilegge `confermaRicezione` e pretende
che passi ancora da `muoviStock` con la sua origine e che **non nomini
nessuna delle quattro colonne nuove**.

**UNA TRAPPOLA PRESA DALLA PROVA MONTATA, e vale oltre questo caso:**
dentro `PaginaAdvisor` esiste già un `const inRitardo` — l'elenco dei
prodotti da ordinare in ritardo, **un array** — e copriva il mio import
per tutta la pagina: `inRitardo is not a function`. Leggendo il codice
non si vedeva; si è visto **montando la pagina**. In un file da
novantaseimila righe un nome si riusa, e l'import adesso si chiama
`riordinoInRitardo`.

Prove in `prove/tracking-riordini.test.jsx` (15): le regole e i loro
bordi (il ricevuto che non si segna, la data storta, il `javascript:`),
la migrazione riletta — quattro colonne **senza** `not null` — e la
pagina **montata e premuta**: il link col suo `target` e il suo
`noopener`, il rosso solo su chi è in ritardo, il filtro che toglie gli
altri e si disfa, e il pannello che scrive **solo** le quattro chiavi su
**quel** riordino. **Provate rosse.**

### Una voce della cassa si apre sulle sue righe (04/12/2026)

Il titolare, dal telefono: «ho aperto adesso la cassa contanti e sulla
riga dei movimenti c'è scritto **prelievi 8**. Io col dito vorrei
cliccare su prelievi 8 e vedere il dettaglio».

**Un numero senza le righe che lo compongono si può solo credere.** Per
sapere *perché* erano usciti dei soldi bisognava andarli a cercare da
un'altra parte — e il conteggio fra parentesi, scritto lì apposta, era
l'invito a premere una cosa che non si premeva.

Adesso ogni voce del mese con almeno un movimento si apre sotto di sé:
data, **cos'era** e importo. **Il riporto e il saldo no**, e non è una
dimenticanza: non sono una lista, sono due somme — e una riga che si
preme e non fa niente è peggio di una che non si preme, perché fa
credere che manchi qualcosa.

**LA NOTA NASCE COL FLUSSO, non la ricostruisce chi disegna**: un
prelievo porta il suo motivo, una spesa la sua descrizione, una busta la
**classe** da cui è rientrata (nome del corso, città e data, lette da
`corsi`/`corsiDate` che la pagina ha già), un'appendice anche il suo
numero, e una vendita mista dice che in cassa è entrata solo la parte in
contanti. Due idee di «che cos'era questo movimento» un giorno direbbero
due cose sulla stessa riga.

Sul telefono la riga premibile è più alta (il dito non mira), e si
richiude ripremendola. Prove in `prove/cassa-contanti-per-mese.test.jsx`
(7), col pannello montato e la riga premuta davvero: le righe giuste e
non quelle delle altre voci, l'ordine per data, il riporto e il saldo
che non si premono, e una voce senza movimenti nel mese che non si apre.
**Provate rosse.**

### L'alloggio provvisorio in Operativo corsi (28/10/2026)

Da «Gestisci» della colonna Hotel, anche su un corso già stabilito, la
scheda ha due strade come la creazione corso: **Registrato** (la tendina
degli hotel) e **Provvisorio / occasionale**, una scheda completa — nome,
via e civico, città, telefono, chi chiedere, tariffe a notte cash e con
fattura, note. Salvando nasce una riga di `hotel` marcata `solo_edizione`
(come fa `creaDataCorso`), la riga del corso la aggancia con `alloggio_id`,
e notti, pattuito e scadenze funzionano come per un hotel qualunque; le
tariffe scritte lì valgono anche per quel soggiorno. Se la riga del corso
non si scrive, l'hotel appena nato si cancella. Il primo giro di
stamattina era un testo libero (`alloggio_provvisorio`): il titolare ha
chiesto «tutti i dati come nella creazione corso», e le due colonne sono
state tolte prima di qualunque uso. Prove in
`prove/alloggio-occasionale-da-gestisci.test.jsx`.

### Il POS si apre anche a un'assistente (28/10/2026)

Martina Tora, assistente, premeva la tessera POS in Home e vedeva «una
sfilza di errori e zero apertura». Dal 15/10 il POS leggeva
`corsiDateDocentiPos` — le assegnazioni per capire di quali classi è
assistente chi vende — **350 righe prima di dichiararlo**: `Cannot access
before initialization`. Solo il ramo dell'assistente lo legge, per le
master non si vedeva, e la build non se ne accorge perché è un ordine di
righe. Il giro delle sezioni non lo prendeva: il suo profilo «assistente»
non aveva `assistenteId`, quindi entrava come utente generico. Ora la
dichiarazione sta prima dell'uso e `prove/pos-si-apre-per-assistente.test.jsx`
monta l'app con un'assistente vera e preme la tessera. Nei log questo guasto
**non lascia traccia**: muore nel telefono prima di qualunque richiesta.
L'unica cosa che si vedeva era un 400 della Dashboard master (punti chiesti
con l'id «ass:»), corretto lo stesso giorno.

### Il cestino delle vendite (26/10/2026)

**Il 26/10 alle 11:18 tre vendite incassate di Elia Cito** (PMU Napoli,
8-9/10, contanti, 763,02 € in tutto) sono sparite da Vendite al banco con
il cestino: nessuna copia, e l'app non registrava chi aveva premuto (era
Stefano, detto dal titolare). L'unica
traccia era il magazzino, dove i pezzi erano rientrati con la nota
«Vendita cancellata». Deciso dal titolare: **una vendita non si cancella,
si mette nel cestino**, da cui si ripristina per sei mesi.

Com'è fatto: `vendita_cestina(id, chi)` copia la riga intera di
`vendite_shop` in **`vendite_cestino`** (con spedizione, righe preparate
e movimenti collegati, in jsonb) e cancella, nella stessa transazione;
`vendita_ripristina(id)` rimette tutto com'era. Lo stock resta affare
dell'app: lo rimette `eliminaVendita` prima di cestinare, e lo riscarica
`CestinoVendite` dopo il ripristino, con `muoviStock` e la nota
«ripristinata dal cestino». Il tasto **Cestino (N)** sta in cima a Vendite
al banco e Vendite shop. Un cron (`vendite-cestino-svuota`, 04:20) cancella
quello che ha più di sei mesi. Le tre vendite di Elia sono state
**ricostruite dai rientri di magazzino e messe nel cestino** con il motivo
scritto: i prezzi riga per riga sono ripartiti dal listino in proporzione
al totale, che è quello vero. Il titolare le ripristina se servono.

### Progetti: allegati e l'area «Progetti Ruh» (26/10/2026)

Ogni progetto ha in fondo alla scheda gli **allegati**: uno o più file
insieme (bozze, preventivi, grafiche), tabella `progetti_allegati`, secchio
**privato** `progetti-allegati`, aperti con link firmato di un'ora
(`src/progetti/AllegatiProgetto.jsx`). Stesse tre regole dei documenti
evento: il tasto è il campo file in una `label`, la finestra si apre nel
gesto, un file la cui riga non si scrive viene tolto. Un file che fallisce
non ferma gli altri: si dice quale.

**«Progetti Ruh»**, accanto a «Storico progetti», è la stessa pagina con un
filtro acceso: i soli progetti con Ruh fra gli incaricati (riconosciuta dal
nome, non dall'id). Lì si fa tutto come nell'area principale, e «Aggiungi
progetto» crea il progetto già assegnato a Ruh: nasce in una lista e si
vede in tutte e due, perché la lista è una.

### Chiedi ai dati (25/10/2026)

In cima a **Statistiche**, solo per programmatore e amministratore, una
barra dove si scrive una domanda in italiano — «i 10 prodotti più venduti
a maggio», «quale master vende di più», «ricavi da settembre a oggi»,
«quale spesa possiamo abbassare» — e si riceve la risposta coi numeri.
Sotto ogni risposta ci sono **I numeri** (le righe) e **Come l'ho
calcolato** (la query): chi legge controlla, e un conto che non si può
controllare non è un conto. Componente `src/statistiche/ChiediAiDati.jsx`.

**Il modello compone e commenta; i numeri li fa Postgres.** La edge
function `analisi-domanda` fa due passi: Claude (`claude-sonnet-5-5`,
chiave nel secret `ANTHROPIC_API_KEY`, mai in una `VITE_*`) traduce la
domanda in **una** SELECT sulle sei viste `analisi_*` (vendite, righe,
iscrizioni, incassi, spese, edizioni — catalogo in
`_shared/analisi.js`); la SELECT passa da `controllaSql` e poi da
`analisi_esegui`, una `security definer` eseguibile **solo da
`service_role`** che accetta solo quelle viste, una sola istruzione,
niente scritture, 8 secondi, 300 righe; se Postgres rifiuta, l'errore
torna al modello che riprova una volta. Poi il modello scrive la
risposta **dalle righe restituite**, con l'ordine di non inventare
cifre. Le viste **non contengono dati degli allievi**: nomi, residenze,
email non arrivano al modello (artt. 5 e 22 GDPR: aggregati, nessuna
decisione automatizzata). Ogni domanda lascia una riga in
`analisi_domande` (domanda, query, quante righe, token): niente righe.

**Si vende il pacco, non i pezzi dentro (25/10/2026, sera).** Quando il
sito vende un kit scrive la riga del kit col prezzo **e** una riga per ogni
pezzo contenuto, a 0 €: la pelle da 3 diventa «3 pz» più «1pz» ×6 a zero,
un kit di pigmenti diventa il kit più i tre pigmenti a zero. L'assistente
dava «Pelle sintetica 1pz, 26 pezzi» come più venduto di settembre: era
il componente, e il titolare ha chiesto come avrebbe mai saputo se
l'offerta da tre funziona. La vista `analisi_vendite_righe` ora esclude i
prodotti con `conta_incassi = false` e **ogni riga a 0 € in un ordine che
contiene un pacco** (se non è lei il pacco). Le righe a 0 € in ordini
senza pacco restano: sono omaggi e sconti al 100%, e la pagina Analisi
dell'app li conta come pezzi usciti. È una regola nella vista, non nel
prompt: una regola che il modello deve ricordare non è una regola.

**`verify_jwt` non basta.** Al primo giro la funzione ha risposto alla
sola chiave pubblicabile del bundle, che è un JWT valido (`anon`). Ora
chiede `auth.getUser` sul gettone ricevuto: senza una sessione, 401.
Il ruolo resta deciso dalla pagina, finché l'account è uno per tutti.
Le prove in `prove/analisi-sql.test.js` e `prove/chiedi-ai-dati.test.jsx`.

### Dettaglio vendite di un evento (22/10/2026)

Accanto al **Conto** — che dice se la fiera è andata in pari, in
imponibile — c'è **Dettaglio vendite**, che dice cosa è passato dal
banco: incassato, scontrino medio, come hanno pagato, la classifica dei
più venduti e ogni scontrino con le sue righe (si aprono premendo).
Vale anche per le fiere passate, che hanno già la loro linguetta
nell'elenco.

Qui si ragiona in **euro incassati**, non in imponibile: la domanda è
«quanto è entrato in cassa». Tre regole dentro `prodottiPiuVenduti` e
`totaliVendite`:

- **si raggruppa per `prodotto_id`, mai per nome** — sulla riga c'è il
  nome del giorno della vendita, e per nome un prodotto rinominato
  diventa due righe che sembrano due prodotti. Il nome da mostrare si
  rilegge dall'anagrafica; quello della riga resta come ripiego per i
  pezzi venduti a mano, che un id non ce l'hanno;
- **gli omaggi non sono incasso ma sono pezzi usciti**, contati in una
  colonna loro: in fiera si regala, e contarli come venduti gonfia il
  ricavo mentre non contarli fa sparire materiale;
- **lo scontrino medio sta accanto al totale**, perché distingue «tanta
  gente che compra poco» da «pochi che comprano tanto» — due fiere
  diverse da rifare in due modi diversi.

Le prove girano sulle **righe vere** della fiera di Tirana
(`prove/tirana-righe.json`, 13 scontrini, 798,18 €) e controllano che
la somma della classifica faccia **esattamente** il totale degli
scontrini: se non tornasse, i due riquadri direbbero due cose diverse
sulla stessa fiera.

### I documenti organizzativi degli eventi (22/10/2026)

Ogni evento ha la sua sezione **Documenti**: certificazioni, regolamento
della fiera, planimetrie, permessi, assicurazione — la roba che serve
averla sottomano il giorno che qualcuno la chiede in loco, e che fino a
oggi stava nelle chat di chi l'aveva ricevuta. Tabella
`eventi_documenti`, secchio **privato** `eventi-documenti`. Sono **schede chiuse**
come Stampe packaging: «Aggiungi documento» crea la scheda col titolo da
scrivere, e dentro si carica (o sostituisce) il file, si scrivono le note, si
elimina. Una riga può esistere senza file (`percorso` nullable).

**Privato, ed è il punto:** dei 22 secchi solo quattro lo sono. Si legge
con `createSignedUrl` (un'ora), come `moduli-iscrizione` — qui dentro
finiscono certificazioni aziendali e contratti di fiera, e «pubblico»
vuol dire che chi conosce l'indirizzo scarica, policy o non policy.

Tre cose imparate altrove e riapplicate qui: il tasto per caricare **è**
il campo file dentro una `label` (su iPhone un input aperto con
`.click()` funziona una volta sola); la finestra per aprire il documento
si apre **dentro il gesto**, vuota, e solo dopo si riempie; e se la riga
non si scrive il file caricato viene rimosso, invece di restare orfano.

Il controllo sul link firmato non si accontenta di una stringa piena: il
client incolla la propria base a quello che gli torna, e con una
risposta storta esce `.../storage/v1undefined` — una stringa vera e un
indirizzo che non esiste, che aperto sembra un documento rotto invece di
una risposta sbagliata. L'ha trovato il banco di prova.

### L'ordine sa se il link è stato pagato (23/10/2026)

La cliente di POS-1792423132290 aveva pagato col link alle 16:37 e il
dettaglio ordine proponeva ancora «Genera un link»: il pagamento stava
su `pagamenti_pos`, legato per `vendita_id`, e la scheda non lo guardava.
Ora `ModaleDettaglioOrdine` legge le richieste della vendita (per
`vendita_id` o per `pagamento_codice`): pagata → riquadro verde
**Pagamento ricevuto** con ora, importo e codice al posto del tasto; in
attesa e non scaduta → si rimostra *quel* link invece di generarne un
secondo. E `stripe-webhook` (v11) scrive `vendite_shop.pagamento_codice`
quando paga una richiesta con `vendita_id`, se la vendita non ne ha già
uno: da lì Fatture da emettere la toglie dalle «senza codice». Modal:
spazio in fondo da 96 a 170 px su telefono, perché col dock aperto le
ultime righe finivano sotto — ma **come elemento vuoto dopo la scheda,
non come padding**: Safari ignora il padding in fondo a un contenitore
flex che scorre, e i 96 px non erano mai esistiti sul telefono. Finché la
finestra è aperta il body è chiuso (`overflow: hidden`, rimesso com'era
alla chiusura) e l'overlay ha `overscroll-behavior: contain`: arrivati in
fondo il dito non scorre più la pagina dietro.

### Il documento si legge da solo (25/10/2026)

Gli allievi scrivono dati sbagliati; il documento che allegano dice il
vero. Appena la foto del **fronte** è pronta nel modulo, la pagina la
manda alla edge function **`leggi-documento`** (`--no-verify-jwt`, porta
= `token_modulo` di un'iscrizione non ancora tornata; secret
`ANTHROPIC_API_KEY`; modello `claude-haiku-5-5`), che restituisce i soli
dati anagrafici in JSON e li salva in `iscritti.documento_letto`
(`{fronte:{…}, retro:{…}}`, con modello, ora e token usati; **mai la
foto**). `src/iscrizione/documento.js` confronta letto e modulo
(maiuscole, accenti, province e formati di data non contano);
`LetturaDocumento.jsx` lo mostra all'allieva riga per riga — «Usa i dati
del documento» scrive solo nei campi che può toccare, quelli del venditore
si segnalano — e `DocumentoLetto` (App.jsx) lo mostra al venditore in
cima alla scheda e alla fotografia, con «N dati non tornano — da
verificare». **Niente decide niente** (art. 22): si può spedire anche con
differenze, e corregge una persona. Se il lettore è giù, il modulo si
manda lo stesso. L'informativa che lo copre è il Punto 9 (lettere d,
e, e-bis). Prove: `documento-confronto`, `lettura-documento`.

**Il ritaglio è facoltativo, e lo fa il lettore** (stesso giorno). Scelta
o scattata la foto, la si rimpicciolisce e comprime da sola (1600 px,
JPEG) e la lettura parte subito; il modello restituisce anche `riquadro`
(dov'è il documento, in frazioni) e `rotazione`, e la pagina ritaglia e
raddrizza da sola — la foto ritagliata porta `giaLetta` e non si rilegge.
Giudica anche la foto: `qualita` «illeggibile» (buio, sfocata, tagliata,
non è un documento) **ferma il modulo** e chiede di rifarla dicendo i
`problemi` — l'unico caso in cui la lettura ferma qualcosa; «scarsa»
avvisa e lascia andare. Al modello è detto di non indovinare: meglio
`null`. **Il tipo di documento si confronta per primo**: dichiarato
«Passaporto» e caricata una patente → contestazione in rosso («Hai
indicato…, ma la foto sembra una patente»), e «Usa i dati» corregge
`doc_tipo` con il valore di `TIPI_DOCUMENTO`; `tipoDocumentoCanonico`
riduce a un nome solo i modi in cui un tipo può essere scritto.

### La taglia della divisa la sceglie l'allieva (29/10/2026)

I venditori segnalavano che le allieve «non possono selezionare la
taglia» nel modulo. Due regole giuste messe insieme: la scheda
obbligava il venditore a scegliere una taglia prima di salvare, e
`modulo_campo_bloccato` blocca al primo invio ogni campo già pieno.
Risultato: una «M» tirata a indovinare per poter salvare, che l'allieva
trovava bloccata fra i «Dati organizzativi» in sola lettura. Ora
`taglia_divisa` è come `tipo_cliente`: **non si blocca mai** e
`modulo_salva` la riscrive con quello che manda lei (solo valori di
`TAGLIE`, in `src/iscrizione/campi-scheda.js`). Nel modulo ha il suo
riquadro «La tua divisa», tendina precompilata se il venditore aveva
scritto qualcosa; la scheda non la pretende più per salvare. **Ed è
obbligatoria per spedire** (deciso dal titolare lo stesso giorno): la
pagina la elenca in «Manca ancora» e `modulo_salva` rifiuta con
`senza_taglia` se non arriva né dalle risposte né dalla scheda.
Migrazione `20261029100000_taglia_la_sceglie_l_allieva.sql`, prova in
`prove/modulo-iscrizione.test.jsx`.

### Il materiale di un evento resta in magazzino (30/10/2026)

Terza versione della regola, e stavolta è una decisione del titolare,
testuale: «i prodotti impegnati negli eventi non devono essere scalati
nel magazzino, è come se si spostasse una parte del magazzino
all'evento; verranno scalati solo una volta venduti». Fino al 08/10 il
materiale restava in giacenza senza essere impegnato; dal 08/10 al 30/10
«Partito» scaricava e «Rimetti in magazzino» ricaricava. Da oggi:

- quello che è in elenco **resta in giacenza e non è impegnato in
  niente** (precisato dal titolare lo stesso giorno: «tutti lo possono
  vendere»): il banco, lo shop e la fiera lo vendono tutti dalla stessa
  giacenza. `impegniMagazzino` conta solo i carrelli sospesi. L'Advisor
  (`simulaScorte`) tiene le fiere in fila con le edizioni, ma come
  **informazione**: «ti avvisa quanto materiale ci vuole a fare l'evento
  e quanti prodotti servono per i corsi nel caso in cui i prodotti
  vengono portati via dal magazzino, ma nessun impegno». I dipendenti
  devono capire da lì se le quantità bastano per corsi ed evento;
- **scende solo quando qualcuno lo vende**: alla fiera col POS (tendina
  «Sei a un evento?»), o altrove. È la vendita che scarica, come sempre;
- **«Partito»** scrive `quantita_portata` dove non c'è già un numero a
  mano e **non muove niente**; «Rimetti in magazzino» non esiste più;
- al rientro **non si scrive un numero, si conta**: la riga dice
  «Venduti all'evento N (di cui M in omaggio), ne riporti in magazzino P»
  e chi apre lo scatolone **spunta** (`rientro_verificato_il`). Solo
  verifica sulle quantità. Se il POS ne ha registrati più dei partiti la
  riga lo dice in rosso. La chiusura dell'evento chiede la spunta su ogni
  riga partita (`problemiDiChiusura`), e il conto valorizza a costo
  quello che il POS ha registrato.

`quantita_scaricata`, `quantita_ricaricata`, `quantita_rientrata` restano
come **storico del periodo 08/10–30/10** e non si scrivono più; il
giorno del cambio nessuna riga le aveva diverse da zero (Catania 17
righe, Napoli 152), quindi niente da rimettere in pari. Migrazione
`20261030150000_materiale_evento_resta_in_magazzino.sql`, prove in
`prove/materiale-evento-resta-in-magazzino.test.jsx`.

### CRM Contatti: tutti quelli che hanno scritto, importati da Vetta (30/10/2026)

Vetta (il CRM commerciale, su base Twenty) aveva 23.847 persone: clienti,
scartati, da richiamare. Ora stanno in Genion, **una persona molte
richieste**: `crm_contatti` (23.757, i doppioni per email o telefono uniti)
e `crm_richieste` (23.847, una per record Vetta, con data, corsi, canale,
form, chi l'ha trattata e la qualifica di quel momento). Il contatto tiene
`corsi_interesse` come unione, `primo_contatto_il`/`ultimo_contatto_il`,
la qualifica e lo stato trattativa (`venduto` / `in_trattativa` /
`nessuna`, dalle opportunità), il luogo normalizzato sul comune ISTAT
accanto a quello scritto, il collegamento allo Storico allievi o a un
iscritto (`certo` / `dubbio` / `nessuno`, con la nota del perché) e i flag
`da_verificare` (nome vuoto, nome di attività, nome senza lettere, senza
email né telefono, omonimi non uniti) e `nome_nota` («solo il nome, senza
cognome»: informazione, non motivo di verifica, deciso dal titolare).

**Lo script** è `scripts/importa-vetta.mjs` (REST di Vetta con
`VETTA_API_KEY`; con una chiave `sb_secret_` di Supabase va messa solo in
`apikey`, mai in Authorization), con `scripts/vetta-normalizza.mjs` per
nomi, telefoni, comuni, corsi canonici. È idempotente per `vetta_id`. Le
826 opportunità che in Vetta non puntano a nessuna persona si agganciano
per nome solo se una persona sola porta quel nome con nome e cognome (un
nome solo basta solo se è già CLIENTI): 605 agganciate, 100 ambigue, 118
senza nessuno. Riepilogo e dubbi in `.importa-vetta/`, fuori da git.

**In Vetta non esiste un consenso al marketing** (verificato su tutti i
campi). Il titolare ha deciso: si scrive a tutti, il consenso è quello
raccolto sul sito, e ogni mail porta il link per disiscriversi. **Chi si
disiscrive resta in archivio** con `disiscritto_il` e `disiscritto_come`:
di default è fuori dalle liste (filtro «Disiscritti» per vederli), dalle
campagne è fuori sempre. Il blocco vale per email, così un re-import o una
richiesta nuova non lo riportano dentro.

**La pagina** è `src/crm/PaginaContatti.jsx`, tessera «Contatti» nel CRM.
Non carica la tabella: chiede una pagina da 50 a `crm_cerca_contatti`
(filtri in jsonb, totale vero) e i valori dei filtri a
`crm_filtri_valori`, entrambe `security invoker` per `authenticated`.
Periodo (anno o dal/al) e corso filtrano **sulle richieste**; regione,
provincia, comune, qualifica, stato, trattato da, mestiere, Genion sul
contatto. La scheda aperta legge le richieste e mostra la cronologia
(«03/2024 Microblading · 05/2025 Laminazione»), le opportunità e il tasto
per segnare un disiscritto a mano. Prove in `prove/crm-contatti.test.jsx`.
**La data della richiesta non è sempre vera.** 16.327 record su 23.847
sono nati in Vetta il 9 marzo 2026, il giorno del caricamento in blocco:
`crm_richieste.data_certa = false`. La pagina scrive «data non nota», il
filtro Anno ignora quelle date e guarda anche le vendite (2022–2026),
la spunta «Data non nota» isola chi non ha nessuna data vera.

**Componi mail** (`src/crm/ComponiMail.jsx`, stesso giorno). Dalla lista
filtrata nasce una `crm_campagne` (filtri, oggetto, HTML, stato bozza →
pronta → in_invio → inviata); l'editor è un `contentEditable` senza
librerie; l'anteprima usa `componiCampagna` di `_shared/email.js`, **la
stessa funzione del server**, con il piede fisso (chi siamo, perché
ricevi questa mail, link di disiscrizione). «Prepara i destinatari» è
`crm_campagna_prepara`: li congela in `crm_campagne_destinatari` (un
indirizzo una mail, mai disiscritti, mai da verificare, mai un indirizzo
già rimbalzato) e dice quanti restano fuori e perché. La lista e le
campagne usano la stessa `crm_contatti_filtrati`: due copie della WHERE
darebbero due conteggi diversi. L'invio è la edge function
`crm-campagna-invia`: cento mail a chiamata con l'API batch di Resend,
una a testa, con `List-Unsubscribe` e `List-Unsubscribe-Post` (il tasto
«Disiscriviti» di Gmail e Mail); la pagina richiama finché la coda è
vuota, e se si chiude a metà da «Campagne» si riprende. «Mandami una
prova» spedisce a un indirizzo solo con valori finti. Il webhook
`email-eventi` annota consegna, apertura, rimbalzo e segnalazione spam
sul destinatario; chi segnala spam viene disiscritto con il motivo.

**Chi ha aperto.** Su Resend il tracciamento di aperture e clic sul
dominio `elitederma.net` era spento: acceso il 30/10/2026 sera, deciso dal
titolare. Da lì il webhook segna «aperta» sul destinatario; nella campagna
il pannello «Destinatari, uno per uno» li elenca per stato (in coda,
spedita, consegnata, aperta, rimbalzata, segnalata, non riuscita) con
ricerca per nome, e la scheda del contatto mostra le mail di campagna
ricevute con lo stato. Va detto a chi legge: «aperta» è un'immagine
scaricata dal programma di posta, Mail di iPhone la scarica per tutti e
Gmail solo se mostra le immagini; è una tendenza, non una prova di lettura.
Il tracciamento dei clic riscrive i link facendoli passare da Resend.

**La disiscrizione** è `crm_disiscrivi(token)`, security definer
eseguibile da `anon`: scrive `disiscritto_il` su tutte le schede con
quell'email. Due ingressi: la rotta pubblica `?disiscrizione=<gettone>`
(`src/crm/PaginaDisiscrizione.jsx`, disiscrive appena si apre) e la edge
function pubblica `crm-disiscrivi` (POST = one-click dal programma di
posta, GET = rimanda alla pagina). Prove in `prove/crm-campagna.test.jsx`.

### La mailing list arriva anche ai clienti dello shop (17/11/2026)

Il titolare: «dobbiamo attivare la possibilità di fare mailing list
anche per i clienti shop, anche lì ci deve essere la possibilità di
filtrarli e selezionarli comporre una mail come succede per la lista di
tutti i contatti importati dal CRM». E, sul come: «metti un filtro che
si chiama "solo quelli che non sono in CRM"», e si scrive a «tutti».

**Misurato prima di toccare niente**: i clienti shop sono **1.888 email
distinte su 4.291 ordini** WooCommerce dal 15/03/2022. Di quelle, **772
erano già in `crm_contatti`** e 1.116 no. Le **235 vendite al banco non
hanno nessuna email** (al POS non si chiede) e restano fuori: non c'è
niente da spedire. E **in WooCommerce non esiste un consenso al
marketing**, verificato su tutte le `meta_data` degli ordini: esattamente
come in Vetta, quindi vale la stessa decisione del 30/10 — si scrive a
tutti, ogni mail porta il link per disiscriversi.

**UNA LISTA SOLA, e il motivo è la disiscrizione.** I clienti shop
diventano righe di `crm_contatti` e non una lista a parte, perché
`crm_disiscrivi` scrive per **email** su tutte le righe e
`crm_campagna_prepara` esclude per email: con due liste separate, chi si
è disiscritto dalle mail del CRM continuerebbe a ricevere quelle dello
shop, e la sua seconda disiscrizione non avrebbe dove essere scritta. Le
772 in comune non ricevono due copie perché il dedup per email in
`crm_campagna_prepara` c'era già.

**E non è servito toccare né «Componi mail» né l'invio**:
`crm_cerca_contatti` e `crm_campagna_prepara` delegano tutto il
filtraggio a `crm_contatti_filtrati(filtri)`. I filtri nuovi stanno **là
dentro**, in un posto solo, e valgono insieme per l'elenco, per il
totale e per i destinatari che una campagna congela — due copie della
WHERE darebbero due conteggi diversi sulla stessa lista.

| Filtro | Cosa chiede |
|---|---|
| `cliente_shop` | ha comprato almeno una volta sullo shop |
| `non_in_crm` | «solo quelli che non sono in CRM»: nessun record Vetta e nessuna richiesta |
| `acquisto_dal` / `_al` | ha comprato **in quel periodo** (si guardano gli ordini, non il primo/ultimo acquisto) |
| `reparto` | ha comprato roba di quel reparto, **nello stesso ordine** che rispetta il periodo |
| `speso_da` | ha speso almeno tanto, in tutto, sullo shop |

**«Non in CRM» si CALCOLA, non si congela.** È `vetta_id_principale is
null` più nessuna riga in `crm_richieste`: così il giorno che quel
cliente scrive e gli nasce una richiesta **esce da sé** da questo filtro,
che è la risposta giusta — da quel momento è anche in CRM. Leggerlo da
`fonte_lista` (la colonna che dice dove è nata la riga) l'avrebbe
lasciato «non in CRM» per sempre. Una prova lo inchioda.

**`vetta_id_principale` non è più NOT NULL**, ed è il punto in cui la
tabella ha smesso di essere solo-Vetta: il primo cliente shop è stato
rifiutato con un 23502 sul database vero. Il vincolo UNIQUE resta (in
Postgres ammette più NULL) e l'importatore di Vetta continua a scriverlo
sempre; mettere un id inventato avrebbe voluto dire un puntatore a un
record che non esiste, e il filtro avrebbe risposto il falso.

**Gli ordini non si copiano.** Sulla riga del contatto va il **riassunto**
— `acquisti_shop`, `speso_shop`, `primo`/`ultimo_acquisto_shop_il`,
`reparti_acquistati`, `fonte_lista` — perché è quello su cui si filtra; i
singoli ordini la scheda li rilegge da `vendite_shop`, che è il loro
posto. Un dato copiato in due posti un giorno dice due cose.

**Quattro regole nella sincronizzazione** (`crm_sincronizza_clienti_shop`,
idempotente, provata due volte di fila: il secondo giro crea zero):

- **un disiscritto non torna dentro** — la funzione non scrive mai
  `disiscritto_il`, come l'importazione di Vetta;
- **i dati di Vetta non si riscrivono**: telefono, città e provincia si
  riempiono **solo se erano vuoti**;
- **`da_verificare` solo senza nome**, perché `crm_campagna_prepara`
  esclude le righe da verificare: marcarle con larghezza vorrebbe dire
  gente che non riceverà mai niente senza che si veda. Oggi sono **2**;
- **`numero_richieste = 0`** per chi nasce dallo shop: il default della
  colonna è 1, e lascerebbe scritto «una richiesta» addosso a chi non ha
  mai scritto.

**Il comune normalizzato non si inventa.** `crm_contatti.comune` tiene il
nome ISTAT e da lì nasce la tendina dei comuni: scriverci la città di
fatturazione così com'è battuta farebbe comparire «ROMA», «roma» e
«Roma» come tre comuni diversi. La città grezza va in `citta_originale`;
**provincia e regione invece si scrivono**, perché vengono dalla sigla
(`billing.state`) tradotta da **`province_regioni`**, 107 righe generate
da `src/comuni-regioni.js` con `node scripts/genera-province-sql.mjs` —
una prova confronta la migrazione con quell'elenco. Conseguenza voluta:
il filtro **Comune** non trova i clienti nati dallo shop, Regione e
Provincia sì (1.105 su 1.108 hanno la regione).

**Il reparto comprato è la categoria radice**, la stessa regola del
9/11/2026 per le liste dei kit, e il prodotto di una riga si riconosce
**per id e poi per nome**: misurato sulle 12.920 righe in archivio, 7.094
non hanno nemmeno il `woo_product_id` (sono gli ordini dello storico, col
solo nome) e altre 4.601 ne hanno uno che in anagrafica non c'è più. Per
solo id si riconoscevano **1.225 righe su 12.920**; col nome si passa a
5.905, e i clienti con almeno un reparto riconosciuto da 118 a **1.026 su
1.888**. Non contraddice «raggruppa per prodotto, mai per nome»: quella
regola vale per i conti delle statistiche, qui il nome è l'unica cosa che
quelle righe hanno, e un nome che non combacia più non dà un reparto
sbagliato ma «Senza categoria».

**E il limite lo dice la pagina**, sotto i filtri: su 7.015 righe il
prodotto non è più a catalogo in nessun modo, quindi il filtro per
reparto trova chi ha comprato *fra quello che si riconosce*, non tutti.
Un filtro che tace su ciò che non sa fa credere di aver scritto a tutti.

**Il riassunto si rifà ogni notte alle 04:50** (cron `crm-clienti-shop`,
che chiama la funzione SQL direttamente) e c'è il tasto **«Aggiorna i
clienti shop»** in pagina, perché chi ha appena venduto non deve
aspettare domani. Un ordine cestinato azzera il riassunto di quella
persona ma **non cancella la sua riga**: una persona non sparisce perché
un ordine è stato annullato.

**Fatto girare il 17/11/2026**: 1.888 email, **780 righe aggiornate**
(772 per email principale + 8 che stavano in `email_aggiuntive`, e senza
quel controllo sarebbero nati 8 doppioni) e **1.108 create**. La lista
passa da 23.757 a **24.865**, quindi una campagna senza filtri adesso
raggiunge anche loro — che è la decisione «tutti». Provato in una
transazione annullata anche il giro completo di una campagna con
`non_in_crm`: **1.106 destinatari congelati** su 1.108, i 2 esclusi sono
quelli senza nome di fatturazione.

Migrazione `20261117150000_la_mailing_list_dei_clienti_shop.sql`
(rollback dentro, e non cancella chi ha già ricevuto una mail). Prove in
`prove/crm-clienti-shop.test.jsx` (19).

**Resta da sapere**: la sincronizzazione crea una temp table
`on commit drop`, quindi non si può chiamare due volte nella stessa
transazione — come `crm_campagna_prepara`, che ha lo stesso limite da
sempre. In produzione è una chiamata per richiesta e non si vede.

### Il filtro per operatore nei contatti CRM (24/11/2026)

Il titolare: se un operatore esce, si deve poter scrivere a tutti i suoi
lead. «Trattato da» c'era, ma leggeva `crm_contatti.trattato_da`, cioè
l'operatore dell'**ultima** richiesta: chi aveva scritto a Katia e poi a
Olga era solo di Olga. Ora `crm_contatti_filtrati` cerca fra **tutte** le
richieste, e accanto c'è **«Esito con l'operatore»** (`esito_operatore`),
letto dalla stessa richiesta: `chiusi` (CLIENTI o opportunità
CLOSED_WON), `non_chiusi`, `da_richiamare`, `scartati`. **In Vetta un
campo «non ha risposto» non esiste** (verificate le opzioni di categoria,
gestione chiamata, qualità): il più vicino è «da richiamare», e la tendina
lo dice. Al 24/11: Katia 5.631 lead, 554 chiusi; Olga 5.190 / 244; Simona
Fiorenza 5.223 / 308. Migrazione `20261124090000_crm_filtro_per_operatore.sql`,
prove in `prove/crm-filtro-operatore.test.jsx`. **La pagina va pubblicata
solo dopo la migrazione**: senza, il database ignora `esito_operatore` e
«chiusi da Katia» restituirebbe tutti i suoi lead.
### Nessuna campagna poteva partire: «in spedizione» non era uno stato ammesso (24/11/2026)

Il titolare, alla prima campagna vera: «ho provato a spedire una campagna
con la mailing list… la prova ha funzionato ma l'invio massivo no: *Edge
Function returned a non-2xx status code*».

**Il difetto non stava nella funzione d'invio, stava fra lei e il
database.** Il 30/10 `crm_campagne_destinatari.stato` è nato con sette
stati; il **31/10** (`20261031180000`) il lotto ha smesso di essere *letto*
e ha iniziato a essere **preso**: `crm_campagna_prendi_lotto` marca le cento
righe **`in_spedizione`** con `for update skip locked`, ed è quello che
impedisce i doppi invii. Il CHECK non è stato allargato. Quindi il database
rifiutava con un **23514**, PostgREST lo restituiva come errore della RPC,
e la funzione lo girava in un 500 — il «non-2xx» che si leggeva in pagina.
La prova funzionava perché non passa da lì: manda una mail sola e non tocca
i destinatari.

**Misurato prima di toccare niente, e la misura dice quanto è vecchio:** in
archivio c'erano **52.883 righe di destinatari, tutte `in_coda`**, con
`ultimo_evento` vuoto su ognuna, e **nessuna campagna `inviata`**. Non si è
rotto oggi: **dal 31/10/2026 una campagna non è mai potuta partire**, e non
lo sapeva nessuno perché nessuno aveva ancora premuto «Spedisci» su una
lista vera. Le 5.291 righe della campagna di oggi non sono state toccate,
quindi non c'è nessuna mail partita a metà da recuperare.

**Come si è trovato, ed è il metodo che vale la pena ricordare.** I log
delle edge function dal canale MCP non rispondevano, quindi la diagnosi è
venuta dal **dato**: campagna ancora `pronta`, righe tutte `in_coda` e
`ultimo_evento` nullo vogliono dire una cosa sola — l'invio è morto **prima
del primo gesto**, e in quella funzione fra l'ingresso e il lotto ci sono
quattro righe. Poi `crm_campagna_prendi_lotto` chiamata **in una
transazione annullata**, che ha stampato il vincolo per nome.

**E L'ERRORE NON DICEVA IL PERCHÉ**, che è il motivo per cui questo è
costato un giro. `supabase.functions.invoke`, davanti a una risposta non
2xx, lascia `data` nullo e appende il corpo a `error.context`: un
`data?.errore || error?.message` mostra sempre la frase inutile.
`testoErroreFunzione` esiste dall'8/11/2026 apposta, e questa pagina non la
usava — adesso la usano tutti e due gli invii, la prova e il lotto. Una
prova pretende che `error?.message` nudo non torni.

**La guardia è la parte che dura** (`prove/campagna-si-spedisce.test.js`,
6): rilegge **le migrazioni**, ricava l'elenco degli stati che il database
ammette *adesso* (l'ultima migrazione che definisce il vincolo, non una
lista inchiodata nella prova) e pretende che ogni stato che il codice scrive
o legge — la funzione d'invio e la funzione SQL del lotto — sia dentro
quell'elenco, e che ogni stato ammesso abbia la sua etichetta e il suo
colore in pagina. Gli stati della **campagna** sono un elenco a parte, nel
loro vincolo: confonderli vorrebbe dire una prova che accusa `in_invio` di
non esistere. Provata rossa rimettendo il CHECK di prima. **Una prova che
monta una pagina questo guasto non l'avrebbe mai visto**: il componente
mostrava fedelmente quello che gli arrivava.

Migrazione `20261124120000_lo_stato_in_spedizione_non_era_ammesso.sql`
(rollback dentro, e dice che tornare indietro rimette anche l'impossibilità
di spedire). Nessun dato toccato. In pagina `in_spedizione` ha ora la sua
etichetta — dura dei secondi, ma per quindici minuti è quello che si legge
se la pagina si chiude a metà invio.

**Controllato prima di dire che si può ripartire:** l'endpoint batch di
Resend accetta `headers`, `tags` e `reply_to` e regge cento messaggi per
chiamata, che è esattamente quello che la funzione manda — gli allegati no,
e non ce ne sono. Quindi i 5.291 destinatari partono in 53 lotti dalla
pagina aperta.

### La prima campagna vera: 200 mail, il tetto di Resend e l'invio a gruppi (24/11/2026)

Seguito del punto qui sopra, nello stesso pomeriggio. Sbloccato il
vincolo, la campagna è partita per davvero: **200 mail spedite e
consegnate alle 11:49** (3 rimbalzi). Poi Resend ha risposto **429, «you
have reached your daily email sending quota»**, e la pagina l'ha riportato
così com'era — che è la correzione dell'ora prima che funziona.

**Il tetto non è nostro, è del piano.** Letto dall'account Resend lo
stesso giorno: **207 mail su 100 al giorno**, 230 su 3.000 al mese, piano
**gratuito**. Due lotti da cento accettati e poi la porta chiusa. Non è
aggirabile dal codice — il conto lo tiene il fornitore — e **non va
aggirato**: più account o più domini sono contro i termini (sospensione
dell'account, cioè anche le conferme di iscrizione) e bruciano la
reputazione del mittente, che è il contrario dell'obiettivo. La strada è
il piano **Pro a 20 $/mese: 50.000 mail al mese e nessun tetto
giornaliero**, e ci basta quello (i piani «marketing» da 40 $ servono per
i contatti ospitati su Resend, e la lista è in casa). **Lo attiva il
titolare**: nei dati di Resend si legge, non si compra.

**E il tetto, oggi, ci ha fatto un favore.** `elitederma.net` ha 230 mail
di storico in tutto; su 200 partite ci sono **3 rimbalzi, l'1,5%**, mentre
Gmail inizia a filtrare intorno allo 0,3% di segnalazioni. Dallo stesso
dominio parte la posta che non si può perdere — conferme, moduli firmati,
contratti. Quindi l'invio va **spalmato e crescente** (500 → 1.000 →
1.500 → 2.000 copre i 5.091 restanti in quattro giorni), non tutto in
un'ora. Resta una scelta del titolare, non un divieto.

**Due campagne con lo stesso testo, e una annullata su sua parola.**
Quella delle 11:06 era morta sul vincolo; ricaricando la pagina alle 11:48
ne è nata una nuova, ed è quella che ha spedito. La vecchia è stata messa
ad **`annullata`** (una riga cambiata, il `returning` lo prova): da lì non
si spedisce più, e la funzione d'invio la rifiuta comunque. **Annullata,
non cancellata**: le sue 5.291 righe restano come traccia e le campagne
non hanno un cestino.

**«ESCLUDI QUELLE GIÀ SPEDITE»** (chiesto subito dopo: «così non mando
doppioni se dovessi sospendere e riprendere»). Prima di costruire, cosa
c'era già: **dentro la stessa campagna il doppione era impossibile** — la
ri-preparazione cancella le sole righe `in_coda` e l'inserimento salta le
email già presenti (`where not exists`), e il lotto prende solo `in_coda`.
Il buco era **fra campagne diverse**, cioè esattamente il caso di oggi:
una terza campagna sullo stesso pubblico avrebbe riscritto a quelle 200,
perché la preparazione esclude disiscritti, da verificare, chi ha
rimbalzato e i doppioni di email — **ma non chi ha già ricevuto**.

Adesso lo fa se glielo si chiede: la chiave `escludi_gia_spedite` nei
filtri della campagna, letta da `crm_campagna_prepara`. Tre decisioni:

- si escludono `inviata`, `consegnata`, `aperta` di **altre** campagne.
  **`fallita` no**: quella mail non è arrivata, e trattarla come spedita
  vorrebbe dire non riprovare mai più con quella persona;
- **nasce spenta**, ed è voluto: una campagna nuova con un testo nuovo
  deve poter arrivare a tutti. Accesa di suo salterebbe in silenzio
  chiunque abbia ricevuto la prima mail della storia dell'Accademia;
- la regola sta **in SQL**, come le altre esclusioni. La pagina mostra una
  spunta e il numero di quante mail risultano già spedite; chi entra fra i
  destinatari lo decide un posto solo. Provata in transazione annullata su
  una campagna di prova: **24 escluse** perché già servite oggi.

E la spunta **dice anche cosa non serve**: sotto c'è scritto che dentro
quella campagna chi ha già ricevuto è segnato uno per uno e riprendendo
l'invio non riceve due volte. La paura era quella, e una spunta non la
toglie se nessuno spiega come funziona.

**«SALVA CAMPAGNA», E L'AREA DA CUI SI RIENTRA** (sempre suo: «un tasto
salva campagna, che non è bozza… un'area in cui ci sono le campagne in
corso, anche se stoppate»). L'area **c'era** — «Campagne» nella lista
contatti — e da lì si riapriva una campagna e si premeva «Riprendi
l'invio». Quello che mancava:

- il tasto si chiamava **«Salva bozza»**, e una campagna a metà invio non
  è una bozza. Ora è **«Salva campagna»** e dice dove la si ritrova;
- dalla composizione non si arrivava alle Campagne senza passare da
  Contatti: ora c'è il tasto, anche a invio iniziato;
- in cima all'elenco c'è **«Da finire»**, con quante mail restano in coda
  e un **«Riprendi →»** per riga. Il tasto **apre**, non spedisce:
  spedire da un elenco con un tocco vorrebbe dire far partire mail vere
  senza vedere il testo.

**Una campagna in invio resta chiusa in scrittura, e non è una
dimenticanza:** duecento persone hanno ricevuto *quel* testo, e cambiarlo
a metà vorrebbe dire due mail diverse spedite con lo stesso nome. Una
prova lo inchioda. **(Superato il 03/12/2026: il testo si corregge e il
testo di prima si archivia — vedi il capitolo qui sotto.)**

**«USA QUESTO TESTO PER UNA CAMPAGNA NUOVA»**, nello storico (chiesto lo
stesso giorno: «nelle campagne già usate… nello storico delle campagne»).
È il gesto che rende praticabile spedire a gruppi — lo stesso testo ai
clienti, poi a chi è da richiamare, poi agli altri — senza riscriverlo e
senza rimetterlo dentro una campagna già partita, che è chiusa in
scrittura apposta. Tre decisioni: si copiano **solo oggetto e testo** (il
pubblico no: il senso è cambiare gruppo, e portarsi i filtri di prima
vorrebbe dire ritrovarsi le stesse persone); nasce con **«escludi quelle
già spedite» ACCESA**, ed è l'unico caso in cui accenderla da sé è giusto,
perché quel testo è già partito a qualcuno; nasce **bozza e senza
destinatari**, quindi non può partire niente per sbaglio. Il tasto ferma
il tocco (`stopPropagation`): sta dentro una riga che si preme, e senza
aprirebbe anche la campagna di prima — una prova lo inchioda.

**E sta in due posti, non in uno** (corretto dal titolare con una
schermata: «dovrebbe essere qui il tasto riusa testo»): nello storico e
**dentro la campagna aperta**, che è dove il testo si ha davanti —
compare solo su una campagna chiusa in scrittura (in invio, spedita,
annullata), perché su una bozza il testo è quello che si sta scrivendo.
Il gesto però è scritto **una volta sola** (`usaTesto` in
`PaginaContatti`, passato a tutti e due): due copie vorrebbero dire due
idee di cosa si porta dietro una campagna nata da un'altra.

**E SUBITO DOPO È SALTATO FUORI CHE «PREPARA I DESTINATARI» VOLEVA DIRE
TUTTI.** Il titolare, con la campagna appena copiata: «quando vado a
cliccare su prepara i destinatari non mi entra più nella schermata dove
posso selezionare i filtri, ma mi rimane in quella schermata». I due tasti
fanno due cose diverse e si chiamavano quasi uguale: **«Seleziona
destinatari»** porta alla lista coi filtri, **«Prepara i destinatari»**
congela chi i filtri *già scritti sulla campagna* dicono. Su una campagna
nata da «Usa questo testo» quei filtri non ci sono — apposta — quindi quel
tasto voleva dire **tutto l'archivio**: provato in transazione annullata,
**23.213 destinatari** congelati in un colpo, e senza chiedere niente.

Tre correzioni, e nessuna cambia cosa fanno i due tasti:

- il tasto **si chiama come quello che farebbe**: senza filtri scelti
  diventa **«Prepara: TUTTI i contatti»**, e prima di scrivere chiede
  conferma **col numero** («Stai per congelare TUTTI i 24.866 contatti…
  per mandarla a un gruppo, annulla e premi «Scegli i destinatari»»);
- l'altro si chiama **«Scegli i destinatari»**, che è quello che si cerca,
  e su una campagna senza pubblico è lui il tasto **in evidenza**;
- un elenco così grande può far **scadere il tempo della richiesta**: il
  messaggio di PostgREST non lo capisce nessuno e chi guarda resta sulla
  pagina senza sapere perché, quindi ora si legge «sono troppi contatti
  per una volta sola: restringi con «Scegli i destinatari» e riprova».

E `escludi_gia_spedite` **non conta come un pubblico**: dice cosa
togliere, non chi prendere — se contasse, una campagna copiata sembrerebbe
avere dei filtri e quella domanda non comparirebbe mai.

**E I CONTEGGI DI QUELL'AREA ERANO FALSI.** La pagina leggeva le righe dei
destinatari con `.limit(100000)` e le contava nel browser, ma **PostgREST
ne serve mille**: su 58.000 righe consegnate, aperte, rimbalzate e
«quante restano in coda» erano i numeri delle prime mille — falsi senza
dirlo, proprio nella schermata da cui si decide se riprendere una
spedizione. È la regola «PostgREST tronca a mille», pagata un'altra volta.
Il conto lo fa il database: **`crm_campagne_riepilogo`**, una riga per
campagna, `security_invoker` e niente SELECT ad `anon`.

Migrazione `20261124140000_campagne_escludi_gia_spedite_e_riepilogo.sql`
(rollback dentro). Prove in `prove/campagna-a-gruppi.test.jsx` (13), con
le pagine montate: la spunta che nasce spenta e finisce **nei filtri**
senza perdere quelli di prima, la frase degli esclusi, «Salva campagna»
che non si chiama più bozza, il tasto per l'area, «Da finire» in cima col
conto in coda, la riga che premuta apre, i numeri che arrivano dal
riepilogo **e non dalle righe** — e la guardia che rilegge la migrazione e
pretende che l'esclusione guardi solo le *altre* campagne e non conti
`fallita`.

**Due prove rosse trovate per strada, e nessuna delle due era un guasto:**
`registrazione-clienti` è caduta due volte nel giro completo e passa
tutte e 18 da sola in 14 secondi — è il banco sotto carico, non il codice.
Resta la regola: davanti a una prova rossa si guarda prima se era rossa
anche prima.

### Il testo di una campagna si corregge a invio iniziato (03/12/2026)

Il titolare, con una campagna ferma e **4.508 mail ancora in coda**: «se
voglio riprendere l'invio delle mail che si erano bloccate… e volessi
cambiare una parte del testo prima di fare "riprendi l'invio", per
favore mi attivi la possibilità di scrivere nel messaggio: perché non me
lo fa fare».

**NON GLIELO FACEVA FARE PER UNA RAGIONE**, scritta il 24/11/2026:
cambiare il testo a metà vuol dire **due mail diverse spedite sotto lo
stesso nome**, e nessun modo di sapere chi ha ricevuto cosa. La ragione
resta vera — ma il rimedio non è tenere la porta chiusa, è **archiviare
il testo di prima**. `crm_campagna_cambia_testo` (migrazione
`20261203120000`) mette la versione sostituita in
`crm_campagne.testi_precedenti` con **quante mail erano già partite** in
quel momento, poi scrive la nuova. Da lì, dopo, si ricostruisce chi ha
letto che cosa: chi è partito prima del cambio ha il testo archiviato.

**Tre cose che la funzione fa e che il browser non deve rifare.** Il
conto delle già partite lo fa **lei**, dentro la stessa transazione del
cambio (`for update` sulla riga), o fra il conteggio e la scrittura
potrebbero partirne altre. L'archivio si scrive **solo se il testo
cambia davvero e solo se qualcuno l'ha già ricevuto**: su una bozza non
c'è niente da ricordare, e un salvataggio che non tocca una virgola non
è una versione nuova (provato). E **una campagna `inviata` o `annullata`
si rifiuta**: lì non parte più niente, quindi riscriverne il testo non
cambierebbe nessuna mail — cambierebbe solo la memoria di che cosa è
stato mandato, cioè falsificherebbe un fatto.

**DUE BLOCCHI DOVE PRIMA CE N'ERA UNO.** Il testo si apre a invio
iniziato; **il pubblico no**. Non è la stessa cosa: correggere il testo
tocca chi deve **ancora** ricevere, rifare i destinatari tocca chi ha
**già** ricevuto. Quindi niente «Scegli i destinatari», niente «Rifai i
destinatari», niente spunta «escludi quelle già spedite» — e i filtri
non si riscrivono nemmeno salvando, perché sarebbero una regola che non
vale più per nessuno.

**E LE IMMAGINI SEGUONO IL TESTO.** Il 01/12 erano chiuse insieme a
tutto il resto; tenerle chiuse adesso vorrebbe dire poter correggere una
parola e **non** poter sostituire la locandina sbagliata che le sta
accanto. Su una campagna spedita restano chiuse.

**Si dice prima, coi numeri.** La pagina scrive, su una campagna in
invio, quante sono già partite e quante restano in coda, che chi resta
riceverà il testo salvato adesso, che **le già partite non si possono
richiamare** e che il testo di prima resta archiviato; più quante volte
è già stato cambiato. E prima di salvare chiede conferma ripetendo i due
numeri. Una decisione che si può volere — ed è il motivo per cui questa
porta è stata aperta — non deve succedere senza che chi preme lo sappia.

Provata in transazione annullata sulla campagna vera («Copia di Copia di
KATIA anche contattati», 4.508 in coda): primo cambio → **101 già
partite** archiviate, secondo salvataggio con lo stesso testo → nessuna
versione in più, e su una campagna `inviata` → rifiutato. Prove in
`prove/campagna-a-gruppi.test.jsx` (26) e
`prove/immagini-nelle-mail.test.jsx` (25) — **due prove di novembre e
dicembre sono state riscritte**, col perché accanto, perché
inchiodavano la regola di prima. **Provata rossa** facendo salvare il
testo con un update normale invece che dalla funzione che archivia.

### «Calcolo consumi»: quanto servirà, in funzione dei corsi (24/11/2026)

Il titolare: «in gestione magazzino un nuovo tasto che si chiama calcolo
consumi: si seleziona uno dei prodotti del magazzino e gli diciamo calcola
i consumi teorici dal al, in modo che in base ai consumi che ci sono stati
ci fa una stima delle necessità fino ad arrivare a X mesi — da settembre
2026 a settembre 2027 — **in funzione dei corsi che ci sono stati**, il
consumo medio che potrebbe esserci di quel prodotto, delle magliette
taglia M o di tutta la categoria».

**PERCHÉ NON SI PROIETTA UNA MEDIA AL MESE.** Misurato prima di scrivere
una riga: a settembre sono partite 15 classi, a ottobre 23, a dicembre 3.
Una media spalmata su dodici mesi direbbe lo stesso numero per dicembre e
per ottobre, cioè un numero che non vale per nessuno dei due. Il consumo
dei kit segue le **allieve**, e le allieve seguono le classi: si misura
quanto consuma una allieva e si moltiplica per le allieve che ci saranno.

**E LE ALLIEVE CHE CI SARANNO NON SONO QUELLE GIÀ ISCRITTE.** Il dato che
ha deciso l'impianto: gennaio 2027 ha **19 classi a calendario e 38
iscritte** (2 per classe), febbraio 10 classi e 7 iscritte, da giugno 2027
zero — mentre nei mesi misurati la media era **4,8 per classe**. Le classi
di marzo si riempiono a marzo. Proiettare sulle iscritte di oggi direbbe
«a marzo non serve quasi niente» e qualcuno ordinerebbe troppo poco: è il
modo peggiore di sbagliare, perché il numero sembra un dato. Le allieve di
una classe futura sono quindi **la più alta fra le iscritte di oggi e la
media di quel corso**, e mai più dei posti.

**E ANCHE IL CALENDARIO LONTANO È MEZZO VUOTO:** settembre 2027 ha **una**
classe a calendario, settembre 2026 ne aveva **quindici**. Per questo la
pagina mostra **sempre due numeri**, e li legge una persona:

| | cosa conta | come si legge |
|---|---|---|
| **Con quello che è a calendario** | solo le classi già scritte, riempite come si riempivano | un **pavimento** |
| **Al ritmo dei mesi misurati** | aggiunge, mese per mese, le classi che mancano per arrivare a quante ce ne si aspetta | un **ritmo normale** |

Il numero vero sta in mezzo, e chi ordina deve vedere i due estremi invece
di un numero solo che non sa di essere incerto.

**IL TREND DEI MESI, SCRITTO DAL TITOLARE** (chiesto lo stesso giorno,
mentre la pagina si scriveva): «devi farmi esprimere la percentuale di
iscrizioni rispetto agli altri mesi — settembre 90%, ottobre 100%,
dicembre 60%, gennaio 60%, febbraio 70% — in modo che definisco il trend
dei mesi… una sezione all'inizio della pagina in cui si definisce
annualmente qual è il trend mensile. **Per i mesi per cui esiste una
statistica valgono i mesi, per i mesi che non esiste valgono le
percentuali che esprimo io.**»

E, sul significato della percentuale (sua precisazione, e cambia il
conto): «è espressa rispetto al fatturato medio, quindi **100% dei mesi in
cui si lavora di più**, 40% è rispetto al 100%». Quindi 100 non vuol dire
«come la media»: vuol dire «come un mese di punta».

Da cui **il livello pieno**, che è il passaggio che rende i due numeri
confrontabili: i mesi misurati non sono per forza mesi pieni, quindi
settembre al 90% con 15 classi vale **16,7** classi piene, e il livello
risulta **19,2 classi** in un mese di punta. Senza questa normalizzazione
un dicembre al 60% verrebbe calcolato sul 90% di settembre preso per 100,
e tutta la scala slitterebbe. L'ordine di priorità per un mese futuro è
quello dettato da lui: **1.** lo stesso mese se è fra i misurati —
settembre 2027 lo sa da settembre 2026, ed è un dato che batte qualunque
stima; **2.** altrimenti il livello pieno per la percentuale di quel mese.
In tutti e due i casi le classi già a calendario restano il pavimento.

**La tabella nasce con tutti i mesi al 100%, ed è voluto:** finché nessuno
la tocca la stima è identica a quella che sarebbe senza di lei. Una
tabella che nascesse con delle percentuali indovinate da me cambierebbe i
numeri senza che nessuno l'abbia deciso. Sta in
`impostazioni_layout_tabelle` (`consumi_trend_mensile`), quindi si cambia
senza pubblicare niente, e **niente si salva da sé**: si scrive e si preme
Salva, come le clausole del contratto — una percentuale cambiata uscendo
da un campo è una cosa di cui nessuno si accorge.

**LA PAGINA NON PORTA NESSUN CONTO PROPRIO**, e questa è la parte da non
rompere. I pezzi di ogni classe li conta **`quantitaInviataPerProdotto`**
— la stessa funzione che riempie la lista di allestimento, che scarica il
magazzino e che alimenta «Consumo prodotti» — e i pezzi venduti passano da
`venditaIncassata` e `prodottoDellaRiga`, cioè dalle regole che decidono
ogni altra statistica (solo ordini pagati, per id e mai per nome quando un
id c'è). Un secondo conto qui direbbe un consumo diverso da quello che il
magazzino ha visto uscire. I conti della proiezione stanno in
`src/magazzino/consumi-previsti.js`, puri e provati senza database.

**Le vendite si leggono dalle VENDITE e non dai movimenti di magazzino**, e
il motivo è il difetto trovato strada facendo (vedi il punto qui sotto):
dal 31/10 gli ordini dello shop non scrivono più il loro movimento, quindi
i movimenti direbbero «lo shop non vende». Entrano come media al mese, in
una colonna loro: le vendite non seguono i corsi, seguono il tempo.

Quattro cose che la pagina **dice invece di tacere**, perché ognuna è un
modo in cui una stima mente: un prodotto che nei kit **non compare**
(«la stima sui corsi è zero, se dovrebbe esserci va messo nella distinta»);
un periodo **senza classi** (non produce nessuna stima, invece di una media
su niente); un corso futuro **mai misurato** nel periodo (si usa la media
di tutti e si segnala); e una media fatta su **una classe sola**, marcata
debole — la stessa soglia di `consumi.ts`. Più il promemoria che i
movimenti partono dal **27 agosto 2026**: prima non c'è niente da misurare.

**«O di tutta la categoria»** è il secondo modo del selettore, e la
categoria è il **reparto**, cioè la radice (la regola del 9/11/2026): è lo
scaffale, e un pigmento sta in «TUTTI I PIGMENTI» e non in quattro
sottocategorie che lo spezzerebbero in quattro righe.

**Dove sta, e la differenza con le due pagine vicine:** tessera «Calcolo
consumi» in Gestione magazzino e shop, accanto a «Consumi ai corsi».
Rispondono a tre domande diverse e nessuna sostituisce le altre —
«Consumi ai corsi» (`consumi.ts`, dagli inventari chiusi) dice **quanto si
consuma in aula e chi si discosta**; l'**Advisor** dice «con le iscritte
di oggi e lo stock di oggi arrivi fino a…»; questa dice «se i corsi si
riempiono come si sono riempiti finora, da qui a settembre 2027 ti servono
N pezzi».

Nessuna migrazione: la pagina legge e non scrive niente, tranne la riga
del trend. Prove in `prove/calcolo-consumi.test.jsx` (32): il motore e i
suoi bordi, le due regole misurate (le iscritte di oggi, il calendario
vuoto), il livello pieno sui numeri veri di settembre-novembre, il mese
misurato che batte la percentuale, e la pagina montata e premuta —
compreso il salvataggio del trend, che manda al database **solo** quella
chiave e lascia gli altri mesi a 100. Provata rossa togliendo la priorità
dello storico.

### In fondo alla scheda mancava quello che si paga AL CORSO (25/11/2026)

Il titolare, due schermate dopo il lavoro sul dermografo: «anche se hai
messo che il pagamento del dermografo è in contanti, il suo valore
comunque non risulta da incassare in fondo al modulo: la somma da
ricevere al corso non comprende comunque il dermografo». E subito dopo:
«idem per i materiali extra che elenchi».

**«Restano da pagare» era giusto, ed era la cosa sbagliata da leggere.**
Quel numero è il residuo del **pattuito** — `totale_pattuito` meno le
quote già pagate — e dermografo, materiale e modelle nel pattuito non ci
sono: sono merce e servizi comprati **accanto** al corso. Ma è la cifra
in fondo alla scheda, quella che si guarda per sapere quanto quella
persona deve ancora dare, e ne diceva una più bassa di quella vera:
**390 € invece di 1.340**. Due numeri diversi sulla stessa allieva,
perché la lista della classe il conto giusto lo fa già.

**Il pattuito resta quello che è** — con accanto scritto «del corso», o
tornerebbe a sembrare il totale — e sotto c'è un riquadro rosso, **«In
più, da incassare al corso»**, che elenca le voci una per una col loro
nome (modelle, dermografo, materiale prenotato) e chiude con **«In tutto
al corso»**. Le voci si nominano: un numero solo non dice che dentro c'è
una macchina da 890 € da farsi pagare prima di consegnarla.

**Il totale passa da `daIncassareAlCorsoDi`**, la stessa funzione della
lista, della cassa e della prima nota — con un oggetto composto dai
valori della scheda **come se fosse salvata**, perché qui si guarda
quello che si sta scrivendo. Un quattordicesimo conto scritto a mano
direbbe un quattordicesimo numero, ed è il difetto da cui viene tutta
questa giornata.

Prove in `prove/materiale-prenotato.test.jsx` (18).

### «Un errore nella ristampa del modulo»: il tasto non poteva riuscire (25/11/2026)

Il titolare, con una schermata del fascicolo: premendo **«Genera la copia
firmata»** si leggeva in rosso «Edge Function returned a non-2xx status
code».

**Erano due cose, e la seconda è quella che conta.**

**1. L'errore non diceva niente, e il motivo c'era.** La funzione
risponde **409 con «Il modulo non risulta ancora ricevuto»** — ma
`supabase.functions.invoke`, davanti a una risposta non-2xx, lascia
`data` nullo e appende il corpo a `error.context`, quindi `error.message`
è sempre quella frase inutile. È **la lezione dell'8/11/2026 pagata una
seconda volta**: `testoErroreFunzione` esiste apposta, e questa pagina
non la usava.

**2. Il tasto non doveva esserci.** Il fascicolo si apre da «Modulo
inviato» in poi, e quel tasto compariva su **ogni** scheda. Misurato:
**265 iscrizioni su 313 non hanno mai mandato il modulo**, e **254 di
quelle sono confermate lo stesso** — iscritte prima, o su carta. Lì non
c'è nessuna firma da fotografare, e premerlo rispondeva sempre 409. **Un
tasto che non può riuscire è peggio di un tasto che manca:** chi lo preme
crede di aver sbagliato lui.

E dei **48 moduli davvero tornati, oggi ce l'hanno tutti** la loro copia:
quel ramo non serve più a un recupero, resta per i moduli che torneranno.

**La frase è del titolare, parola per parola** («scrivi almeno: modulo
non presente, inviato con vecchio sistema»): su un'iscrizione confermata
senza modulo online si legge **«Modulo non presente: inviato con il
vecchio sistema»**, e su una che il modulo deve ancora mandarlo «comparirà
qui appena lei lo invia». Due frasi perché sono due situazioni: una è
storia, l'altra è attesa.

Prove in `prove/copia-firmata-solo-se-firmato.test.jsx` (5), col
fascicolo montato nei tre casi. **E una prova esistente è andata rossa**,
giustamente: `prove/fascicolo.test.jsx` montava un'iscritta senza
`modulo_ricevuto_il` e si aspettava il tasto — adesso quel caso ha il
modulo tornato, che è la condizione in cui il tasto ha senso.

### «Dermografi previsti nei kit + i prenotati» (25/11/2026)

Il titolare, davanti alla lista di allestimento di una classe PMU:
«quando un kit prevede un dermografo, lo devi elencare sotto in
dermografi. **Attenzione però a non doppiare lo scarico**: la voce
dermografi è solo una specifica di quello che è previsto nei kit,
inclusi quelli acquistati a parte».

**Il conto era vero e diceva un'altra cosa.** Quella sezione contava
**solo** i dermografi comprati a parte: sulla sua classe si leggeva
**1**, e nella scatola ne andavano **sette** — cinque Tekna dentro i KIT
ELITE, un Horus dentro il KIT PRO, e un Tekna comprato a parte.
Misurato: **tredici pacchetti su cinquantasei** contengono un
dermografo, tutti come riga `tipo: "kit"` della loro distinta.

Adesso la sezione si chiama come l'ha chiamata lui e ogni riga dice da
dove vengono i pezzi: **«Nei kit: 5 · prenotati a parte: 1»**, la colonna
«Previsti» è la loro somma, e il totale aggiunge la riserva.

**E LO SCARICO NON SI DOPPIA, che è tutta la parte delicata.** Un
dermografo dentro un kit **scala già con la distinta del suo kit**, come
ogni altro suo pezzo; sommarlo anche a `scarico_dermografi` vorrebbe dire
farne uscire due, cioè 890 € in silenzio. Quindi
`dermografiNeiKitEdizione` è **un conto per chi guarda, non un ordine al
magazzino**, e una prova rilegge il corpo di `sincronizzaMagazzinoInterno`
pretendendo che quella funzione lì dentro non compaia mai. Dal magazzino,
da questa sezione, continuano a uscire **i comprati a parte e quelli di
riserva**, esattamente come prima.

**Su una cosa la frase del titolare e il codice di oggi non coincidono, e
non l'ho cambiata da solo:** «si scaricheranno dal magazzino solo i
dermografi immessi di riserva». Oggi scalano anche quelli **comprati a
parte** dall'allieva e ritirati al corso — e devono, perché non stanno in
nessuna distinta: nessun altro li scaricherebbe, e il pacco partirebbe con
una macchina e la giacenza ferma (il guasto dello shop del 24/11). Resta
com'è finché non lo dice lui.

La sezione compare ora **anche dove il corso non manda dermografi di
sicurezza**, se un kit ne contiene uno o qualcuno l'ha comprato: una
scatola con dentro un dermografo non può non averlo scritto da nessuna
parte. La lista di raccolta non cambia di una riga — lì i dermografi dei
kit erano già contati dalla distinta, e lo dice il suo commento dal
30/10.

**Una trappola ripagata scrivendo questo**, la terza volta in questo
file: `mostraDermografi` adesso legge `dermografiNeiKit`, e la `const`
stava **sotto**. In App.jsx una const usata prima della sua riga non dà
un avviso: dà la pagina che non si apre. Le tre dichiarazioni sono state
spostate sopra.

Prove in `prove/lista-allestimento.test.jsx` (26), sui numeri veri di
quella classe.

### «Su 400 e passa mail, ricevute solo 92»: gli avvisi arrivavano prima della loro riga (25/11/2026)

Il titolare, guardando il pannello della prima campagna vera.

**MISURATO PRIMA DI TOCCARE NIENTE, e la fonte vera è Resend:** sul
24-25/11 sono partite **652 mail**, ne sono state **consegnate 555** e ne
sono **rimbalzate 97** (il 15%). L'app ne aveva registrate **133
consegnate e 43 rimbalzate**: mancavano all'appello **circa 420 consegne
e 54 rimbalzi**, e di quella campagna **301 righe su 437** erano ferme a
«preso in carico».

**LA CAUSA, in una riga.** Resend risponde al lotto con cento id, e
l'invio li scriveva sulle righe **uno per uno**: cento scritture in fila,
due o tre secondi. Ma Resend consegna — e incassa i rimbalzi — **in meno
di un secondo**, e manda subito l'avviso a `email-eventi`, che cerca la
riga **per id di Resend**. In quei secondi la riga quell'id non ce l'ha
ancora: nessuna riga trovata, si rispondeva **200**, e l'avviso era perso
per sempre, perché a Resend avevamo detto «ricevuto».

**E a perdersi erano soprattutto i RIMBALZI, che sono i più veloci:**
Gmail e Libero rifiutano un indirizzo inesistente all'istante, cioè
esattamente nella finestra in cui la riga è cieca. Di sei righe ferme
prese a caso, le due controllate una per una a Resend risultavano
**rimbalzate** mentre da noi erano «inviata» — quindi quegli indirizzi
**restano in lista** e alla campagna dopo si riscrive loro, perché il
filtro «chi ha già rimbalzato» non li conosce.

**TRE DIFESE, UNA DAVANTI ALL'ALTRA** (migrazione
`20261125180000`, rollback dentro):

1. **Gli id si scrivono in una volta sola.** `crm_campagna_segna_inviate`
   prende tutto il lotto in un `jsonb` e lo scrive con un `update … from`:
   la finestra cieca passa da secondi a millisecondi. Torna anche quante
   righe ha segnato — una scrittura che non dice quante righe ha toccato
   mente.
2. **Un avviso che non trova la sua riga si mette da parte**
   (`email_eventi_orfani`), e la scrittura degli id lo applica subito
   dopo. Un id sconosciuto quasi sempre vuol dire **in anticipo**, non
   **di un altro**. Si parcheggia solo quello che sposterebbe lo stato: un
   «differita» senza riga non racconta niente, e in una notte di rinvii
   sarebbero centinaia di righe per nulla.
3. **Ogni ora si chiede a Resend com'è finita** ogni riga ferma su
   «inviata» da più di un'ora (`crm-campagna-riallinea`, cron
   `campagne-stati-in-pari` alle :40). È la rete sotto le altre due: un
   avviso può sempre perdersi davvero, e allora quella riga non dice «non
   arrivata», dice «non lo sappiamo». In pagina c'è lo stesso gesto a
   mano, **«Rimetti in pari gli stati»**, dentro «Destinatari, uno per
   uno».

**LA SCALA DEGLI STATI STA NEL DATABASE, IN UN POSTO SOLO**
(`crm_campagna_applica_evento`): la chiamano il webhook, la scrittura del
lotto e il riallineamento. Prima viveva dentro `email-eventi`; con tre
chiamanti, due copie direbbero due verità sulla stessa riga. Lo stato si
sposta **solo in avanti** — un «consegnata» che arriva dopo un rimbalzo
non lo cancella — e `ultimo_evento` si scrive sempre.

**QUELLO CHE MANCA PER RIMETTERE IN PARI LE 461 RIGHE FERME, ed è una
cosa del titolare:** la chiave di Resend che usiamo **non sa leggere**.
Le chiavi sono «Sending access» o «Full access», e `GET /emails/{id}`
vuole la seconda: provata davvero, risponde **401** su ogni riga. Serve
una chiave **Full access** creata su Resend e messa nei secret di
Supabase come **`RESEND_API_KEY_LETTURA`** — separata da quella che
spedisce, così chi spedisce continua solo a spedire. Finché non c'è, il
cron gira e non fa niente **dicendo perché** (e la funzione si ferma al
primo 401 invece di fare cento domande identiche).

**Da sapere, e non è un numero da pannello: il 15% di rimbalzi.** Da
`elitederma.net` partono anche le conferme dei moduli e le copie dei
contratti firmati, e una lista che rimbalza così brucia la reputazione
del mittente per tutto il resto.

**COSA E' PUBBLICATO E COSA NO, al 25/11/2026 sera.** Sono in produzione
`email-eventi` **v15** (parcheggia invece di buttare) e
`crm-campagna-riallinea` **v2** (nuova), e il cron gira. **NON è ancora
pubblicata `crm-campagna-invia`**: il canale MCP vuole il contenuto di
ogni file del pacchetto, e quella funzione si porta dietro
`_shared/email.js` — 14 KB che ricopiare a mano vorrebbe dire rischiare
un carattere sbagliato dentro la composizione delle mail, cioè il
difetto più invisibile che ci sia. Va pubblicata dalla CLI, che legge i
file dal disco:

```
supabase functions deploy crm-campagna-invia --project-ref snhvvipszhfllrgemsdu
```

Finché non lo è, **gli avvisi non si perdono comunque** (li parcheggia
`email-eventi`), ma nessuno li applica da sé: li rimette in pari il
riallineamento orario. Il repo è avanti alla produzione, e una funzione
non pubblicata non è un ramo che non si usa — è un tasto che fa
un'altra cosa.

Prove in `prove/avvisi-in-anticipo.test.jsx` (10). **Una prova esistente
è andata rossa, giustamente**: quella del 24/11 contava a mano gli usi di
`testoErroreFunzione` in ComponiMail («due: la prova e il lotto») ed è
caduta il giorno che è nata la terza chiamata. Adesso conta le `invoke` e
pretende che ognuna abbia la sua lettura del corpo, invece di inchiodare
un numero.

### Il materiale prenotato scala col pacco, e i prodotti si leggono in colonna (25/11/2026)

Due cose dello stesso pomeriggio, tutte e due decise dal titolare.

**1. LA DECISIONE CHE MANCAVA.** Testuale: «il materiale prenotato lo
mette Raf nel pacco e scala quando esce dal magazzino insieme con la
roba dei kit». Era l'unico punto lasciato aperto la mattina: quei pezzi
partivano nella scatola e la giacenza restava ferma, e la sezione in
logistica lo scriveva in giallo. Adesso lo dice al contrario — «scalano
dal magazzino insieme ai kit» — perché una cosa vera va scritta in tutti
e due i versi.

Com'è fatto, e segue in tutto la strada del **dermografo**, che ha lo
stesso problema: non sta in nessuna distinta, lo portano le schede degli
iscritti.

- **`materialePrenotatoEdizione(iscrittiEdizione)`** somma le righe per
  prodotto: due allieve che prenotano lo stesso ago fanno **una** riga da
  cinque pezzi. Il legame col magazzino è l'**id**, e una riga senza id
  **si nomina** (`senzaProdotto`) e **ferma lo scarico**: senza, il pacco
  partirebbe con della merce che la giacenza non vede uscire — il guasto
  dello shop del 24/11 da un'altra porta.
- **Si applica sempre la DIFFERENZA**, contro il registro
  `logistica_kit_edizioni.scarico_materiale` (migrazione
  `20261125160000`, rollback dentro): un'allieva che cambia prenotazione
  restituisce l'uno e prende l'altro, e una risincronizzazione non fa
  uscire niente due volte. È la lezione di Udine del 22/09.
- **Nessun doppio scarico da temere**: questa merce non passa da una
  vendita (si paga al corso, dentro `daIncassareAlCorsoDi`), quindi il
  magazzino la vede uscire una volta sola. È il contrario degli extra «da
  vendere», che restano fuori dallo scarico proprio perché li scaricherà
  la vendita.
- **Chi prepara la trova nella lista di raccolta**, sommata ai pezzi dei
  kit: un prodotto che arriva da tutte e due le strade resta **una** riga
  che dice da dove viene. Senza, Raf dovrebbe prenderla da un'altra
  schermata, e il tasto «preso» non coprirebbe quei pezzi.
- **Tornando indietro i pezzi tornano a scaffale** (lo stesso registro
  letto al contrario), mentre **a fine corso il registro si azzera e la
  merce NON rientra**: se l'è portata a casa chi l'ha comprata, e non sta
  in nessun inventario di fine corso. Per la stessa ragione resta fuori
  dalla fotografia del rientro (`registraPartenza` legge kit, accessori,
  merce da vendere e dermografi di riserva): chiederne conto alla master
  vorrebbe dire farle cercare della roba che non c'è più.
- **Una prenotazione aggiunta DOPO lo scarico** compare fra le cose «da
  riallineare», come un kit in più.

**Nessun dato da rimettere in pari**: misurato prima di toccare niente,
l'unica classe con del materiale prenotato (PMU ROMA del 30/11, due
pezzi) non aveva ancora allestito il pacco — quindi nessuno scarico già
avvenuto da ricostruire e nessuno da annullare.

**Quello che NON è stato toccato, e va deciso:** `quantitaInviataPerProdotto`
— cioè «Prodotti usati per i kit», il Bilancio del corso e il Calcolo
consumi — **non** conta questa merce. È una scelta: quelle tre pagine
misurano il **consumo** di una classe per allieva, e il materiale
prenotato è merce comprata una volta sola. Ma ne segue un'asimmetria da
sapere, ed è di denaro: il Bilancio del corso **conta il ricavo** del
materiale (`materialeRicavoDi`, dal 25/11 di stamattina) e **non conta il
costo** dei pezzi che escono dal magazzino, quindi su quella classe
risulta un po' più ricco del vero. Finché le prenotazioni sono due righe
da 53,80 € non sposta niente; va deciso prima che diventino un'abitudine.

**2. «MA INVECE DI FARE STA PECIONATA NELLA MACCHIA ROSSA IN BASSO».**
Il titolare, davanti alla scheda: «non potevi elencare i prodotti in alto
in colonna ben visibili sotto a dati operativi, incasso modella, poi
prodotti ecc...?».

Aveva ragione. Dermografo e materiale stavano in due righe piccole dentro
la fascia rossa dell'incasso — «di cui 53,80 € di materiale prenotato (2
voci) · contanti» — cioè la stessa cosa detta due volte, una da leggere e
una da saltare, e quella stipata in fondo a un riquadro rosso è sempre la
seconda. Sono **merce**: qualcuno deve metterla in una scatola e farsela
pagare, quindi si legge **dove si leggono le modelle e la taglia**, in
«Dati operativi», voce per voce:

> **Dermografo col corso** · Dermografo Tekna → 890,00 €
> contanti · da pagare prima di consegnarlo
>
> **Materiale prenotato** · Gold Master 1RL **× 2** 26,90 € · Gold Master
> 3RL **× 1** 26,90 € · **Totale 53,80 €** — contanti

Tre decisioni: il **metodo mancante si dice lì**, in rosso, sulla riga di
quella merce e non in fondo alla scheda; il **modello si legge** («la
macchina» non dice quale si consegna, e senza modello scritto resta
«Dermografo» invece di una freccia che comincia nel vuoto); e la fascia
rossa **dice quanto, non cosa** — resta una riga sola che richiama
l'elenco qui sopra, perché dentro quella cifra c'è della merce e chi
guarda solo il totale deve saperlo.

Vale in tutte e due le pagine che montano `RiepilogoVenditaIscritto`: la
scheda del venditore e la pagina della master.

Prove in `prove/materiale-prenotato.test.jsx` (33), con il riepilogo
montato per davvero — i nomi dei prodotti, i pezzi, il totale, il metodo
mancante, e chi non ha comprato niente che non vede nessuna riga in più.

### «Altro materiale»: quello che l'allieva compra insieme al corso (25/11/2026)

Il titolare, subito dopo il lavoro sul dermografo: «nella stessa casella
dove si imposta la prenotazione del dermografo si deve poter aggiungere
anche "altro materiale"… la creazione della lista avviene con una casella
di ricerca con la lente in cui si trova il prodotto voluto tra tutti
quelli in magazzino, si seleziona, e sotto si crea un elenco: "Aghi 1RL
× 2 €xx, Lampada da dermopigmentazione €xx", totale da pagare, metodo di
pagamento (come se fosse un mini POS), e anche questo si somma nelle
cifre da ricevere al corso nella contabilità. In più in logistica appare
una nuova casella, dopo quella dei dermografi, "MATERIALE PRENOTATO".»

**È il fratello del dermografo pagato col corso** — merce che parte col
pacco e si paga in aula — e segue le stesse tre decisioni prese quella
mattina: **una spunta sola** al corso, i soldi **in contabilità come il
saldo**, e un materiale non pagato che **avvisa senza bloccare**.

**Il conto era già in un posto solo**, ed è il motivo per cui questa
seconda parte è costata poco: `daIncassareAlCorsoDi` esisteva da
stamattina, e il materiale si è aggiunto lì. Se «saldo + modelle» fosse
ancora scritto a mano in tredici punti, ne avremmo aggiornati undici.

**Una colonna jsonb e non una tabella**, ed è una scelta: queste righe
nascono, si leggono e muoiono con la scheda dell'allieva, nessuno le
interroga per conto loro, e sono due o tre per iscritto — la stessa forma
di `tipi_modelle`, che fa lo stesso mestiere da sempre.

Ogni riga è `{prodotto_id, nome, quantita, prezzo}`. Tre cose da sapere:
il legame col magazzino è **l'id** e il `nome` è solo il ripiego del
giorno in cui si è prenotato (la regola del 22/10); **il prezzo è il
lordo congelato alla prenotazione**, perché il listino cambia e quello
che si chiede all'allieva è il prezzo che le è stato detto; e si
**corregge a mano**, per uno sconto concordato. Lo stesso prodotto
prenotato due volte **non fa due righe**, cresce la quantità: due righe
uguali sono due righe da sommare a mente, e in aula si legge un elenco.

**Si cerca, non si scorre** (`CampoCerca`, la stessa casella del comune di
nascita e del calcolo consumi): si scrive, l'elenco si apre lì sotto, si
tocca una voce. **Un prodotto fuori listino non si prenota**: dal
19/11/2026 non si vende più, e offrirlo qui vorrebbe dire prometterne uno
che non si riordina.

**Il metodo è suo, e in prima nota ha una riga sua.** Come il dermografo:
la stessa allieva può saldare a bonifico, pagare il dermografo in
contanti e il materiale col POS, e in busta ci vanno solo i contanti.

**In logistica** la casella «Materiale prenotato» sta **dopo i
dermografi** e compare **solo se qualcuno ha prenotato** — una sezione
sempre presente e quasi sempre vuota si impara a saltare. Dentro: il nome
dell'allieva, la pastiglia «da pagare al corso: 205 €» (verde quando è
pagato) e le sue righe. La numerazione delle sezioni **si conta invece di
essere scritta**, come già per i dermografi: saltare da 02 a 04 fa
cercare una sezione che non esiste.

**QUELLO CHE MANCA, DETTO IN PAGINA E NON SOTTACIUTO:** questi pezzi
partono col pacco ma **il magazzino non li scala**. I kit e i dermografi
scalano perché qualcuno ha deciso che fosse così; per questi quella
decisione non è stata presa, e prenderla da solo vorrebbe dire o merce
che esce senza scalare, o un doppio scarico il giorno che qualcuno la
batte anche al banco. Finché non è decisa, la sezione in logistica lo
**scrive in giallo**: è l'unico modo di non ripetere il guasto dello shop
del 24/11 — merce uscita e giacenza ferma per ventiquattro giorni senza
che nessuno lo sapesse.

Migrazione `20261125120000_materiale_prenotato_dall_allieva.sql` (tre
colonne, rollback dentro — e il rollback **avverte** che porta via
prenotazioni già promesse a qualcuno). Prove in
`prove/materiale-prenotato.test.jsx` (15), sull'esempio del titolare: due
aghi e una lampada, 205 €, che si sommano ai 390 di saldo e ai 60 della
modella senza sostituire il dermografo.

### Il dermografo pagato col corso è denaro che la master deve esigere (25/11/2026)

Il titolare, davanti alla scheda di **PMU ROMA del 30/11**: «quando in un
PMU parziale una persona decide di acquistare un dermografo e viene
spuntata la casella "lo paga con il corso", deve venire fuori anche il
metodo di pagamento previsto, e la somma dovuta deve risultare nella
contabilità della classe dove la master deve esigere quei soldi,
altrimenti si rischia che **non venga pagato il dermografo ma venga
ugualmente consegnato**. Come vedi, nel totale dovuto il pagamento del
dermografo non è previsto».

**Misurato prima di toccare niente:** i dermografi «con il corso» in
archivio sono **due, 1.780 €**, **tutti e due senza metodo di pagamento**
e nessuno segnato pagato. Uno parte fra cinque giorni, e il pacco lo
porta in aula.

**E quei soldi non stavano in NESSUN conto.** `dermografo_totale`,
`dermografo_imponibile`, `dermografo_metodo` e `dermografo_pagato` li
scriveva la scheda e li rileggeva **solo la scheda**: non la contabilità
della classe, non la prima nota, non la cassa, non il bilancio. Il
dermografo esce dal magazzino col pacco (`dermografiRichiestiEdizione`) e
**non passa da nessuna vendita** — quindi non c'era nessun doppio
conteggio da temere, c'era solo un incasso che non esisteva.

**Tredici punti, non uno.** «Quanto deve dare al corso» era scritto a
mano come `saldo + modelle` in tredici posti — la scheda della classe, la
lista, il riepilogo, la stampa, i totali, la cassa, il cruscotto ERP, lo
scadenzario — e **nessuno dei tredici contava il dermografo**. È la
stessa dimenticanza ripetuta del 18/11 sugli ordini non pagati: quando
una somma vive in tredici copie, il giorno che le si aggiunge una voce se
ne aggiornano undici. Adesso è **`daIncassareAlCorsoDi`**, un posto solo.

**Le tre decisioni sono del titolare**, prese messo davanti ai conti:

| | scelta | perché |
|---|---|---|
| la spunta | **una sola** | al corso si incassa tutto insieme; due caselle vogliono dire che una resta indietro, e la casella che resta indietro è sempre quella che nessuno guarda |
| i soldi | **in contabilità come il saldo** | entrano in prima nota, nella cassa e nel bilancio della classe col loro imponibile e la loro IVA |
| la consegna | **avvisa, non blocca** | un dermografo non pagato si vede in rosso in aula; consegnare o no lo decide la master |

**Ricavo e incasso sono due domande diverse**, ed è la ragione delle due
funzioni: `dermografoRicavoDi` vale sempre (è un ricavo della classe
anche se già pagato in anticipo), `dermografoDaIncassareDi` toglie chi
l'ha già saldato. Senza quella distinzione il bilancio della classe si
sarebbe mosso ogni volta che qualcuno spunta una casella. E **la cifra da
incassare non cala quando si segna «Incassato»**: resta scritta come
saldo e modelle, o la scheda direbbe un numero prima e un altro dopo per
gli stessi soldi.

**IL METODO SEGUE IL DERMOGRAFO, NON IL SALDO.** La stessa allieva può
saldare a bonifico e pagare il dermografo in contanti: in busta ci vanno
solo i contanti, quindi cassa e prima nota leggono
`dermografo_metodo` e il dermografo ha **una riga sua** in prima nota.
I metodi offerti sono quelli del **saldo** e non quelli delle quote: al
corso si incassa di persona, niente sito e niente finanziamenti.

**Il metodo adesso sta dove lo si cerca**, dentro il riquadro «L'allievo
acquista il dermografo a parte?», sotto il prezzo. Prima viveva in un
**blocco quota a parte**, più in basso fra le altre quote — ed è il
motivo per cui in tutti e due i casi in archivio era rimasto vuoto.
Quel blocco è stato **tolto**: totale e imponibile sono già nel riquadro,
e due posti per la stessa cosa sono un posto di troppo. Senza metodo, la
tendina è rossa e sotto si legge «la master non sa come incassare questi
soldi».

**In aula si vede** (`data-dermografo-da-pagare`): la lista che la master
si porta in classe diceva «+ Tekna da ritirare al corso» senza dire che
quella macchina va pagata. Ora, finché la classe non è incassata, porta
la pastiglia rossa «Dermografo da pagare: 890 € · metodo non scelto». E
nella fascia dell'incasso della scheda si legge «di cui 890 € di
dermografo»: dentro quella cifra ci sono fino a tre cose, e un numero
solo non dice che una è una macchina da consegnare.

Nessuna migrazione: le colonne c'erano già, nessun dato toccato. Prove in
`prove/dermografo-col-corso.test.jsx` (14), sui numeri veri del caso —
890 € e 729,51 di imponibile — con **la guardia che dura**: nessun punto
può tornare a sommare `saldo_totale + modelleTotaleDi` a mano, tranne la
riga «Saldo al corso» della prima nota, **scusata per iscritto** perché
lì il dermografo entra con una riga sua che porta il suo metodo.

### «Nostra da cercare» su una modella che nessuno ha chiesto (25/11/2026)

Il titolare: «quando un iscritto ha richiesto una sola modella, nella
pagina Assegna modelle risultano come "nostra da cercare" anche le
modelle per le altre tecniche che lui non ha richiesto e che deve
portare autonomamente. Il problema lo abbiamo riscontrato su PMU Roma.»

**Misurato prima di toccare niente**, su **PMU BASE ROMA del 30/11** — la
classe parte fra cinque giorni. Due allieve con **una modella chiesta a
testa** comparivano «da trovare» in tutti e tre i giorni del corso:

| ha chiesto | compariva «da trovare» anche in |
|---|---|
| 1 modella, eyeliner del **giorno 6** | giorno 2 (sopracciglia), giorno 5 (labbra) |
| 1 modella, sopracciglia del **giorno 2** | giorno 5 (labbra), giorno 6 (eyeliner) |

Quattro modelle che nessuno deve cercare.

**LA CAUSA È LA DIFFERENZA FRA DUE COSE CHE SI SOMIGLIANO:**
`iscritti.richiede_modelle` è un flag **dell'allievo**, mentre i posti
(`tipi_modelle`) sono **per trattamento**. La vista per giorno elencava
`iscrittiDelGiorno` = **chi è presente** quel giorno, non chi quel giorno
ha chiesto qualcosa; e per chi non aveva posti disegnava comunque una
riga di ricerca vuota, con la pastiglia NOSTRA e la scheda **rossa**.

**E quella riga era anche INERTE**, che è la parte peggiore: il
salvataggio passa da `creaSeMancante`, che vale `!nostra` — quindi
scrivendoci dentro non si scriveva niente. Un posto che invita a
lavorarci e non registra è peggio di un posto che manca.

**La Dashboard modelle diceva già il numero giusto**, perché parte dai
posti (`calcolaSlotModelle` itera `tipi_modelle`, non i giorni): erano
**due pagine con due fabbisogni diversi per la stessa classe** —
esattamente quello che il commento di `giorniDeiPostiModella` dice di
voler evitare.

**La regola adesso sta in `statoModelleDelGiorno`**, pura ed esportata,
e la vista non decide più da sé: un allievo NOSTRA senza posti in quel
giorno non è rosso, la pastiglia dice **«NON PER QUESTO GIORNO»**, e
sotto si legge perché («per questo giorno non ha chiesto nessuna modella
a noi: quella tecnica se la porta da sé»). Una scheda che si limita a
tacere si legge come «ce ne siamo dimenticati». **La riga vuota resta per
chi porta la SUA modella**: lì serve a segnare il nome quando lo si sa, e
il posto nasce al primo carattere.

**Quello che NON è stato fatto, e va deciso:** oggi da quella pagina non
si può **aggiungere** una modella nostra per un giorno che l'allievo non
aveva chiesto — prima si poteva, ma solo in apparenza, perché la riga non
salvava. Aggiungere un posto vuol dire aggiungere un costo, quindi è una
decisione del titolare e non una casella da riaprire di nascosto. Oggi si
fa dalla scheda dell'iscritto.

**E IL CONTROLLO È ENTRATO NEL TEST DI SISTEMA**, su sua richiesta («la
problematica va nel pacchetto dei test»). Il guasto però stava nella
**pagina**, e dal database non si vedrebbe: la guardia che lo tiene
chiuso è nel repo (`prove/modelle-non-chieste.test.jsx`, 9), e rilegge
`src/App.jsx` pretendendo che il fondo, la pastiglia e la riga vuota
passino dalla funzione. **Provata rossa** rimettendo il
`background: !nostra`.

Misurando quel caso ne è però uscito **un gemello che si vede dal dato**,
ed è il controllo n. 23 del referto: un **posto modella di un trattamento
che quel corso non fa**. Un'iscritta al **NEEDLING di Milano** del
28/03/2027 porta tre posti di PMU — sopracciglia, labbra, eyeliner
sfumato — su un corso che ha un giorno solo, di needling. Non combaciando
con nessun giorno, `giorniDeiPostiModella` li appoggia sul giorno di
**ripiego**: tre modelle da cercare per tecniche che in quell'aula non si
faranno. È **«guarda» e non «rotto»**, e non si corregge da sé: può
essere una richiesta vera concordata a voce, e cancellarla da qui
vorrebbe dire buttare via quello che qualcuno ha chiesto.

Migrazione `20261125100000_test_modelle_di_un_trattamento_che_il_corso_non_fa.sql`
(rollback dentro, nessun dato toccato). **Una cosa imparata
applicandola**, e vale per ogni migrazione che innesta codice in una
funzione viva: il controllo «il corpo non è quello atteso, non tocco
niente» **è scattato al primo giro** — i commenti della funzione in
produzione non coincidono con quelli del file della migrazione, quindi un
commento non è un ancoraggio. Si innesta su `return; end;`, che è
struttura e non prosa.

Al 25/11/2026 il referto ha **23 controlli: 1 rotto (43 rimbalzi da
leggere), 5 da guardare** — fra cui i 3 posti di quel needling — **e il
resto a posto**.

### «Perché la stima parte da novembre se gliel'ho chiesta da settembre?» (24/11/2026)

Il titolare, con la schermata della tabella: le due date dicevano «dal
01/09/2026», e l'elenco dei mesi cominciava da **novembre**.

**La risposta è che le due date non sono l'inizio della stima.** Guardano
**indietro** — quanto si è consumato — mentre la stima guarda **avanti**,
da oggi al mese scritto in «Stima fino a». Settembre e ottobre il
magazzino li ha già serviti: metterli nella proiezione vorrebbe dire far
ordinare il materiale di corsi già fatti. Era scritto solo nelle
etichette dei campi, e nessuno deve doverlo dedurre: ora la pagina lo
dice sotto le tre caselle, e il campo si chiama «Misura i consumi **già
avvenuti** dal».

**E ACCANTO ALLA DOMANDA C'ERA UN DIFETTO VERO, nel mese in corso.** Le
due colonne che si confrontano non parlavano dello stesso pezzo di mese:

| | novembre 2026, misurato |
|---|---|
| «Attese» | **13** — il mese INTERO, cioè le 13 classi già partite |
| «Classi a cal.» | **5** — solo quelle che devono ancora cominciare |
| il ritmo aggiungeva | **+8** classi già fatte e già uscite dal magazzino |

Otto classi fantasma nel primo mese dell'elenco, cioè quello che si ha
sotto gli occhi. Adesso nel mese in corso le attese valgono per la
**frazione di mese che resta** (`frazioneDiMeseRestante`): il 24 novembre
sono 13 × 6/30 = **2,6**, meno delle 5 a calendario, quindi non si
aggiunge niente. La riga lo scrive («di 13: resta il 20% del mese»)
invece di mostrare un numero che non si capisce.

**Il giorno di oggi non conta**, ed è il punto da non cambiare: una
classe futura è quella con `data_inizio > oggi`, quindi le due regole
devono guardare lo stesso pezzo di calendario — col `+1` si tornerebbe a
contare due volte il giorno in cui si sta guardando.

Nessuna migrazione: la pagina legge e non scrive niente. Prove in
`prove/calcolo-consumi.test.jsx` (47): la funzione pura e i suoi bordi
(primo del mese, ultimo giorno, febbraio, un mese che non è quello di
oggi, nessuna data), il caso vero di novembre con le sue 13 e le sue 5, e
**la prova che inchioda il difetto** — lo stesso conto senza `oggi`
aggiunge 8 classi e dà un totale più alto.

### Il campo «mese» che metà dei browser non disegna, e le magliette che non erano nei kit (24/11/2026)

Due cose trovate dalla stessa schermata del titolare: «qualcosa non
funziona nella ricerca per data», con «Stima fino a» **vuota** e sotto
l'errore «il mese deve essere questo o uno successivo».

**1. `<input type="month">` NON ESISTE SU META' DEI BROWSER.** Lo
disegnano Chrome ed Edge; **Firefox e Safari lo mostrano come un campo di
testo libero** — una casella vuota in cui nessuno sa cosa scrivere, e il
valore di partenza non si vede nemmeno. Nella schermata si riconosce a
colpo d'occhio: i due campi `type="date"` accanto hanno l'icona del
calendario, quello no. Adesso sono **due tendine**, mese e anno, che
tutti disegnano allo stesso modo. (Resta un `type="month"` in App.jsx,
in un filtro delle statistiche: va cambiato quando qualcuno ci passa.)

**2. E IL PERIODO DA MISURARE ANDAVA NEL FUTURO**: nella stessa
schermata c'era «dal 01/09/2026 **al 01/09/2027**». Non rompeva niente
(le classi misurate sono solo quelle già cominciate) ma si legge come se
la stima partisse da lì. Le due date ora si fermano a oggi, e forzando il
calcolo si legge perché, con l'indicazione di dove si imposta la stima in
avanti.

**3. E LE MAGLIETTE NON ERANO CONTATE**, che è la lacuna vera — scoperta
misurando il suo caso: cercava **«T-Shirt Elitederma Tg. L»**, e la
pagina gli avrebbe risposto «nei kit questo prodotto non compare». Vero,
e inutile: **le magliette non stanno nelle distinte**, si contano dalla
taglia che ogni allieva sceglie (`iscritti.taglia_divisa`, dal
29/10/2026) — ed erano uno degli esempi della sua richiesta originale,
«delle magliette taglia M o delle magliette taglia S».

Il conto delle taglie **è uscito da dentro la lista di allestimento**
(`contaTaglie`, era inline) e ora lo usano tutte e due: due conti delle
stesse magliette darebbero due numeri sullo stesso scaffale. Il legame
fra la taglia scelta e il prodotto è **il nome** (`tagliaDellaMaglietta`:
«T-Shirt Elitederma Tg. L» → L), perché un altro aggancio non c'è — niente
sku, e la variazione del sito ce l'ha una taglia sola su otto. Le regole
restano quelle della lista: una maglietta per allieva, **«NO DIVISA» non
è una taglia**, e una taglia senza prodotto in anagrafica non inventa un
consumo.

Al 24/11/2026 le classi già cominciate da settembre hanno **171 M, 38 L,
10 XL, 1 S**, più 3 «NO DIVISA» e 2 ancora da scegliere: sono i numeri su
cui girano le prove.

### «Non esce nessuna ricerca»: due caselle erano una di troppo (24/11/2026)

Seguito immediato del punto qui sotto, e **la correzione giusta era
un'altra**. Messa la lente, il titolare ha provato e ha mandato una
schermata: «quando faccio scegli prodotto la ricerca non funziona e nella
tendina di destra non ci sono neppure tutti i prodotti». Poi: «in questo
caso "ma" non trova proprio niente». Poi: «non esce nessuna ricerca».

**Tre difetti, e ognuno è una lezione diversa.**

**1. Si cercava per pezzo in mezzo, non per inizio di parola.** Scrivendo
«ma» tornavano «Bur**ro der(ma)tologico**», «Consenso infor(ma)to»,
«Gem(ma) swaroski»: giusti per un `includes`, sbagliati per chi cerca
Matita. Il resto dell'app cerca per **inizio di parola** — `cercaComuni`,
i prezzi al banco, le locandine — e **i miei commenti lo promettevano
mentre il codice faceva un'altra cosa**. La regola ora sta in
`src/cerca-testo.js` (`combaciaPerParole`), spezza anche su trattini e
punteggiatura (i nomi ne sono pieni: «Gold Master - FineArt - 1RL 0.25
LT-T - 20pz» si trova con «fine», «lt», «20pz») e la usano tutte e due le
pagine nuove. Le tre ricerche che c'erano già non sono state riscritte:
hanno in più un ordinamento per pertinenza, e un refactor non chiesto su
una ricerca che funziona è un rischio senza guadagno.

**2. La tendina ne mostrava quaranta su duecento.** Era prudenza mia, e
lui l'ha vissuta per quello che è: «non ci sono neppure tutti i
prodotti». Quaranta voci senza dire quali fanno credere che il prodotto
non esista.

**3. E LA FORMA ERA SBAGLIATA IN PARTENZA**, che è la lezione vera. Due
caselle affiancate — «cerca» a sinistra, la tendina a destra — chiedono a
chi guarda di **capire che la prima filtra la seconda**. Chi non lo
capisce scrive, non vede succedere niente lì dove sta scrivendo, e torna
a scorrere la tendina: cioè il difetto da cui eravamo partiti. «Non esce
nessuna ricerca» non voleva dire che il filtro non funzionasse: voleva
dire **che i risultati non erano dove li stava cercando**.

Ora è **una casella sola**, `CampoCerca` — la stessa ricerca del comune di
nascita e dello Stato di residenza: si scrive, l'elenco si apre **sotto
quella casella**, si tocca una voce. Niente tendina, niente limite,
niente legame da indovinare fra due campi.

**Due cose imparate rifacendola**, e servono a chi tocca `CampoCerca`:
`onScegli` riceve **solo il valore** (non `(chiave, valore)` come la
cascata della residenza — leggendo il secondo argomento la scelta non
arriva e il tasto resta spento), e le voci rispondono a **`mousedown`**
e non a `click`, apposta: il click arriverebbe dopo il blur del campo,
con l'elenco già chiuso. Una prova che preme `click` non sceglie niente
e sembra accusare il codice.

Prove: `prove/lente-nei-consumi.test.jsx` (13) — «ma» che dà Matita e
Mascara e **non** il burro, i nomi coi trattini trovati a pezzi, e il
gesto intero (si scrive, compare la voce, si preme, il tasto si accende)
— e `prove/calcolo-consumi.test.jsx` riscritta sul gesto nuovo, con
`scegliProdotto` scritto **una volta sola**: otto prove usavano la
tendina, e una tendina che sparisce deve far cadere le prove che la
premevano, non lasciarle verdi su un gesto che non esiste più.

### La lente dove si guarda quale prodotto è stato usato (24/11/2026)

Il titolare: «nella barra di ricerca dei prodotti, quelli che per
calcolare le statistiche di quale prodotto è stato usato, non posso
scrivere con la lente di ingrandimento la ricerca di un prodotto
specifico, devo scorrere una lista. Inserisci pure la lente di ricerca.»

**Due pagine rispondono a quella domanda, e nessuna delle due si
cercava.** Sono state sistemate tutte e due, perché la frase vale per
entrambe e correggerne una sola sarebbe stata una pubblicazione a metà —
la lezione dell'11/11 («si fa dire quale tasto si preme») vale anche al
contrario: quando lo stesso gesto manca in due posti, si guardano tutti e
due.

- **«Prodotti usati per i kit» → Consumo prodotti** non aveva
  **nessuna** ricerca: duecento righe ordinate per quantità, perfette per
  sapere *cosa si consuma di più* e inutili per sapere *quante pelle
  sintetiche sono uscite* — quella domanda si fa col nome;
- **«Calcolo consumi»** (nato la mattina dello stesso giorno) ne aveva
  una che **non si riconosceva**: un campo nudo accanto a una tendina, e
  si finiva a scorrere la tendina. Adesso è la barra dell'app, e la
  tendina **dice quanti prodotti sta mostrando** («40 su 224: scrivi qui
  accanto») invece di tacere: quaranta voci senza una spiegazione fanno
  credere che il prodotto non ci sia.

**I TOTALI SEGUONO LA RICERCA**, ed è la decisione che conta. Sopra la
tabella ci sono tre schede — pezzi usati, spesa netta, spesa lorda — e
con un prodotto cercato dicono i numeri **di quel prodotto**, con scritto
che sono di quella ricerca. Lasciarle sui totali di tutto vorrebbe dire
tre numeri grandi che non c'entrano con le righe sotto, e nessuno
saprebbe quale dei due leggere.

**`CampoRicerca` è uscito da App.jsx ed è andato fra i mattoni
condivisi** (`src/ui/base.jsx`): le pagine staccate — il calcolo consumi
sta in `src/magazzino/` — non possono importare da App.jsx, sarebbe un
giro chiuso. Lo spostamento non ha cambiato nessuno dei trenta punti che
lo montano: stesso componente, importato da un altro posto.

**E il guardiano delle cancellazioni l'ha preso al primo giro.** La
funzione `svuota` della barra era scusata per iscritto come
`App.jsx::svuota`; spostata in `ui/base.jsx` è diventata un gesto «mai
guardato», e la prova dell'11/11 è andata rossa. Giustamente: **un gesto
che cambia file e lascia la sua scusa di là non è più scusato.** La riga
l'ha seguito, e quella del `svuota` rimasto in App.jsx ora nomina solo
quello che fa davvero (la cache del sito).

**Una cosa imparata scrivendo le prove**, e serve a chi ne scriverà
altre su questa pagina: il legame fra un'allieva e il suo kit è il
**nome** del pacchetto (`iscritti.pacchetto_kit`), non un id, e le righe
della distinta vogliono `tipo: "kit"`. Senza una di queste due cose
`quantitaInviataPerProdotto` torna una mappa vuota, la tabella resta
vuota, e la prova sembra accusare il filtro appena scritto.

Prove in `prove/lente-nei-consumi.test.jsx` (8), con le due pagine
montate: la lente c'è, filtra, cerca a parole spezzate («pelle prem»), i
totali seguono, la ricerca a vuoto lo dice e dice come tornare indietro,
e svuotandola tornano tutti.

### «Test di sistema»: ripassare i guasti vecchi per vedere se sono tornati (24/11/2026)

Il titolare, dopo il guasto dello shop: «creiamo una funzione di test in
cui mandiamo tutte le verifiche da fare per testare l'app in base a tutti
i malfunzionamenti che hai trovato nel tempo, in modo che se un giorno
vogliamo ripassare tutto abbiamo un sistema che si basa su vecchi bug e
sulla loro risoluzione. Si può fare e chiamarlo test di sistema?»

**PERCHÉ LE 1.542 PROVE DEL BANCO NON BASTAVANO**, ed è la ragione che
decide tutta la forma di questa cosa. Il guasto dello stesso giorno — lo
shop che non scaricava il magazzino da ventiquattro giorni — **nessuna
prova poteva vederlo**: il codice nel repo era giusto, l'indice parziale
stava nel database, e il danno nasceva soltanto in produzione, dove
nessuna prova arriva (e non deve: una prova che parla col database vero
non è una prova, è un incidente in attesa su dati di allievi).

Quindi il test ha **due metà**, e vanno tenute distinte:

| | dove | cosa guarda |
|---|---|---|
| `public.test_di_sistema()` | database | lo **stato vivo**: dati, vincoli, permessi, cron, quanto tempo è passato da quando una catena ha funzionato l'ultima volta |
| `prove/test-di-sistema.test.jsx` | repo | il **codice e le migrazioni**: le trappole che nel database non si vedono, perché là è tutto in regola |

**I 22 CONTROLLI SONO GUASTI VERI, NON IDEE.** Ognuno porta dentro la sua
storia e la sua data, e non è decorazione: è la sola cosa che permette,
fra un anno, di capire perché quel numero va guardato. Alcuni esempi —
«lo shop scala il magazzino» (24/11, ON CONFLICT su indice parziale), «la
sincronizzazione degli ordini gira» (1-2/11, un giorno e mezzo di ordini
mai arrivati), «nessun ordine del sito senza numero o data» (1/11, la riga
vuota che azzerava il cursore), «ogni ordine porta uno stato» (18/11,
717.712 € mai entrati contati come fatturato), «il registro e la giacenza
coincidono» (19/10), «ogni vendita col QR ha il suo incasso» (19/10,
117,13 € mai incassati e il pacco partito), «nessun codice di incasso su
contanti» (9/11, il QR che restava nello stato del POS), «gli stati dei
destinatari sono tutti ammessi» (24/11, nessuna campagna poteva partire),
«nessuna tabella aperta ad anon» (18/10), «le funzioni di servizio non
sono eseguibili da anon» (31/10, e la lezione che la migrazione che lo
dichiara non basta: va letto il `proacl` vivo).

**Tre esiti e non due**: `ok`, **`guarda`** — non è un guasto, ma quel
numero merita l'occhio di una persona — e `rotto`, che vuol dire «questo è
il guasto di allora, ed è tornato». Il gradino di mezzo serve: senza, dieci
scostamenti di magazzino diventerebbero un allarme rosso che si impara a
premere via.

**NON CORREGGE NIENTE, e non è una dimenticanza:** un controllo che
aggiusta da sé è il modo di non sapere più cosa era rotto. Dice la misura,
cosa ci si aspetta, da quale guasto nasce e cosa fare. La funzione è
`stable` e una prova pretende che nel suo corpo non ci sia nessun
`update`, `insert` o `delete`.

**Il referto si legge in app**, quarta linguetta di Impostazioni accanto a
Setting, Utenti e Aspetto (`src/sistema/TestDiSistema.jsx`): i tre
conteggi in cima, le righe ordinate col rotto per primo, e ogni riga che
si apre sulla propria storia. Un referto che si legge solo via SQL non lo
guarda nessuno.

**LA GUARDIA CHE IL 24/11 È MANCATA**, e che è il motivo per cui la metà
nel repo esiste: rilegge **tutti** gli `onConflict` del codice, ricava la
tabella dall'ultimo `.from("…")` che li precede, e pretende che nessuno
nomini le colonne di un indice unico **parziale** di quella tabella —
perché Postgres risponde 42P10 e **la scrittura non avviene**. Provata
rossa rimettendo l'upsert di prima: nomina il file della migrazione che
contiene l'indice e dice cosa accadrà.

**Due imprecisioni mie, prese dalla prova stessa al primo giro**, e
valgono come regola: la guardia confrontava le **sole colonne** e
accusava `magazzino-termometro`, che fa `onConflict: "prodotto_id"` su
`magazzino_scarti_shop` dove quell'indice è la **chiave primaria** —
`prodotto_id` ha un indice parziale su un'ALTRA tabella
(`riordini_in_corso`), e senza la tabella si dà torto a chi non ha
nessuna colpa. E due prove inciampavano **nei propri commenti** («for
update skip locked» citato in una spiegazione, la parola `onConflict`
dentro il commento che spiega perché non si usa): una prova che non
distingue il codice dalla sua spiegazione protegge niente e accusa a caso.

**Il primo giro, il 24/11/2026 alle 17:45: 22 controlli, 16 verdi, 6 da
guardare, zero rotti.** I sei: 23 rimbalzi ancora da leggere, 2 impegni
annullati da ricontrollare, 1 vincolo NOT VALID (quello dell'8/11, voluto),
10 scostamenti di magazzino (erano 84: la conta del 20-23/11 ne ha chiusi
74), 1 scarico a terra (la Batteria horus nero di oggi) e zero mail
risultate aperte.

**Una cosa da sapere leggendo il verde di «lo shop scala il magazzino»:**
oggi è verde perché l'ultimo scarico (il recupero delle 17:43) è più
recente dell'ultimo ordine. Dice «lo scarico non è indietro», **non**
ancora «il webhook ha scritto da sé»: quello lo prova il primo ordine
nuovo, e se non scrivesse il controllo diventerebbe rosso entro il giorno.

**E DAL 24/11/2026 GIRA DA SOLO OGNI NOTTE**, su sua richiesta («fallo
girare da solo ogni notte»): cron `test-di-sistema-notturno` alle **06:20**
→ `test_di_sistema_notturno()`.

**L'ora non è casuale:** dopo il controllo dei saldi (05:15), il
riallineamento del sito (05:30) e il termometro (05:45), perché sono loro
a produrre i numeri che il test legge. Girando prima leggerebbe la
fotografia di ieri e direbbe «a posto» su un magazzino che nessuno ha
ancora ricontato.

Tre decisioni, e ognuna ha una prova che la difende:

- **lo storico viene prima dell'avviso.** Ogni notte il referto intero
  resta in **`test_sistema_esiti`**, e si scrive **prima** di provare a
  mandare la mail: se la mail non parte, resta comunque cosa guardare —
  e al contrario (avvisare senza registrare) si avrebbe un allarme senza
  niente da leggere. Da quello storico si vede **il giorno** in cui un
  controllo è passato da verde a rotto, che è la prima domanda davanti a
  un guasto: «da quando?»;
- **l'avviso parte solo per quello che è NUOVO** — un controllo che
  *diventa* rotto — e per quello che dura si ricorda **una volta a
  settimana**. È la lezione di `sync-shop-vigilanza`: «un avviso
  ripetuto ogni quarto d'ora è un avviso che si spegne». Dieci
  scostamenti di magazzino che durano da una settimana non devono
  svegliare nessuno ogni mattina;
- **l'avviso non decide niente.** La edge function
  `test-di-sistema-avviso` (gettone nato in Postgres, come gli altri
  cron) **legge il referto già scritto** e lo manda: nessuna soglia e
  nessun controllo duplicato là dentro, perché due posti che decidono
  «cosa è rotto» darebbero due verdetti sullo stesso database. Nella mail
  ci va, per ogni controllo rosso, **il guasto da cui nasce**: un avviso
  che dice solo «rosso» manda a cercare cosa.

**Perché serve una edge function per una mail:** il cron ha solo la
chiave pubblicabile, e `invia-email` non la accetta — giustamente, da lì
esce posta a nome dell'Accademia. Serve la service role, che vive
nell'ambiente delle edge function e non nel vault (quella del vault è di
prima del passaggio alle chiavi nuove: provata, 403).

**I destinatari sono quelli di `sync_shop_vigilanza`** (oggi
`commerciale.elitederma@gmail.com` e le push di GianLuca Rocca), e non è
pigrizia: sono già «chi riceve gli avvisi di sistema» e si cambiano da
Vendite shop. Due liste vorrebbero dire due posti da aggiornare il giorno
che una mail cambia, con la certezza che uno resta indietro.

**Collaudato, non dichiarato (24/11/2026).** Il giro vero: referto
scritto, 17 a posto, 5 da guardare, zero rotti, **nessun avviso** — che è
il comportamento giusto quando non c'è niente da dire. Poi il ramo
dell'avviso, con un controllo finto marcato «PROVA DEL COLLAUDO»: mail
**consegnata** alle 17:16 e `avvisato = true` sul referto. La riga di
prova è stata cancellata subito, perché nello storico sarebbe rimasta
come un guasto che non c'è mai stato e avrebbe falsato il confronto della
notte dopo.

**E IL TEST HA TROVATO UN DIFETTO DI SE STESSO un minuto dopo essere
stato acceso:** «ogni lavoro notturno è riuscito di recente» segnalava
«1 fermo da oltre tre giorni», ed era **il cron appena creato**, che non
aveva ancora mai girato. Un lavoro neonato non è un lavoro fermo: ora
chi non ha **nessuna** esecuzione registrata non si giudica (è nuovo),
mentre chi ha solo giri falliti resta rotto — `test_di_sistema_cron_fermi()`.
È il genere di difetto che un sorvegliante ha il dovere di non avere:
avrebbe mandato una mail di allarme ogni notte per sempre, e quella è la
strada più breve per non leggere più nessun avviso.

**Una trappola di plpgsql pagata DUE VOLTE in un giorno, e va ricordata:**
una variabile che si chiama **come una colonna** rende la query ambigua
(42702) e la funzione **si rifiuta di girare — non alla scrittura, al
primo giro**. È successo con `esito` (che è anche una colonna di
`sync_shop_esiti`) e con `referto` (colonna di `test_sistema_esiti`).
Da cui il prefisso `v_` su quello che esiste anche come colonna, e
l'alias su ogni tabella interrogata dentro una funzione.

Migrazione `20261124200000_test_di_sistema.sql` (`revoke` ad `anon`,
rollback dentro, nessun dato toccato). Prove in
`prove/test-di-sistema.test.jsx` (10), col referto montato e premuto.

### Lo shop non scaricava il magazzino: `ON CONFLICT` su un indice PARZIALE (24/11/2026)

**Trovato misurando i consumi, non cercandolo**, e riparato lo stesso
giorno su richiesta del titolare («verifica e aggiusta»).

| | |
|---|---|
| ultimo movimento `ordine_online` | **31/10/2026, 15:00** |
| ultimo ordine shop pagato | **24/11/2026, 16:13** |
| ordini pagati nel mezzo | **64** |
| movimenti di magazzino scritti | **zero** |

**LA CAUSA, e il database la dice in una riga.** Ogni scarico passava da
`scriviMovimentoOnline`, che scriveva così:

```js
.upsert(movimento, { onConflict: "prodotto_id,riferimento", ignoreDuplicates: true })
```

ma l'indice che protegge dal doppio scarico è **parziale**:

```sql
unique (prodotto_id, riferimento) where origine = 'ordine_online' and riferimento is not null
```

e **Postgres non può inferire un indice parziale** se la scrittura non
ripete il suo predicato — cosa che PostgREST non manda. Provato in
transazione annullata: **`42P10 — there is no unique or exclusion
constraint matching the ON CONFLICT specification`**. Quindi la giacenza
veniva scritta, il movimento **no**, e il codice si fermava a un
`console.error`: un messaggio a nessuno.

**Perché prima funzionava e dal 31/10 no:** quel ramo si usa solo quando
il movimento porta un `riferimento`, che è nato col lavoro sui doppi
scarichi. Finché il riferimento era nullo si passava dal ramo `insert`
semplice. **È nato col riferimento, ed è morto in silenzio** — e in
archivio si vede: **zero** movimenti `ordine_online` con un riferimento,
in tutti i mesi.

**LA CORREZIONE: si scrive e basta, e il doppione lo ferma l'indice.** Un
`insert` normale; se torna **23505** quel movimento c'era già — un webhook
rimandato non è un errore, è una ripetizione, e la risposta giusta è «l'ho
già fatto». La protezione resta identica, solo che adesso il database
rifiuta *la ripetizione* invece di rifiutare **tutto**. Provato in
transazione annullata: primo insert passa, il secondo identico è fermato
con 23505.

**E un movimento non scritto non finisce più in un `console.error`:** va
in `scarichi_non_riusciti`, che Logistica mostra in cima agli ordini. È
esattamente così che questo guasto è vissuto ventiquattro giorni.

Pubblicate `woo-webhook` **v41** e `woo-import-storico` **v41**, verificate
rileggendo i file serviti.

**Due errori miei in questo giro, e vanno scritti.** Ho pubblicato
`woo-webhook` con un file **«placeholder»** (il canale MCP vuole il
contenuto, non un percorso): per qualche minuto la funzione in produzione
era vuota — gli ordini non si sono persi perché li recupera comunque il
cron ogni quarto d'ora, ma è stato un guasto causato da me. E ho
ripubblicato con `--no-verify-jwt` senza prima guardare com'era: per
`woo-webhook` è il valore giusto (è un webhook pubblico che verifica la
firma HMAC da sé, come `stripe-webhook`), ma non lo sapevo quando l'ho
scritto. **La lezione: la CLI `supabase functions deploy` è autenticata su
questa macchina** (`supabase projects list` risponde) e legge i file **dal
disco** — è la strada giusta per pubblicare, e togliere di mezzo la
trascrizione a mano toglie di mezzo questa classe di errori.

**IL BUCO DEI 24 GIORNI, misurato, e la conta lo riduce quasi tutto.** Le
218 righe d'ordine dal 31/10 si riconoscono **tutte** in anagrafica, e
valgono **274 pezzi** mai scalati. Ma l'inventario del 20-23/11 ha già
contato gli scaffali: per ogni prodotto verificato, quello che era uscito
fino a quel giorno **è già dentro la giacenza vera**. Restano quindi
**58 pezzi su 29 prodotti**, cioè gli ordini successivi alla verifica di
quel prodotto (o tutti, per i prodotti che nessuno ha contato).

**RECUPERATI IL 24/11/2026 ALLE 16:43, su «scala i 58» del titolare:**
**75 movimenti, 300 pezzi, 41 prodotti.** Trecento e non cinquantotto
perché i 58 erano **righe d'ordine**, e un kit venduto si apre nei suoi
componenti: una confezione di Aftercare scala 25 bustine. I bundle non
hanno giacenza propria, quindi si scalano i componenti — esattamente
quello che avrebbe fatto `applicaMovimentoBundle`.

Come, e ognuna di queste è una protezione:

- **da `stock_muovi`**, il punto unico che scrive lo stock: blocca le
  righe in ordine di id, **rifiuta l'intero blocco** se un prodotto
  andrebbe sotto zero, e scrive giacenze e movimenti nella stessa
  transazione. Provato prima in transazione annullata: `ok: true`, nessun
  prodotto insufficiente;
- **con i riferimenti che avrebbe scritto la funzione**
  (`woo:<ordine>:scarico:<prodotto>`, e `…:scarico:kit:<bundle>:<comp>`
  per i componenti). Non è un dettaglio: l'indice unico parziale li rende
  **irripetibili**, quindi questo recupero non si può applicare due volte,
  e se un domani quei webhook riarrivassero il database li rifiuterebbe.
  Un recupero applicato due volte sbaglia nel verso opposto, e sarebbe
  invisibile come il guasto che l'ha reso necessario;
- **quello che non c'è non si inventa:** l'unico caso che non si poteva
  scalare — **Batteria horus nero**, zero in casa e due vendute
  sull'ordine 11047 — è finito in `scarichi_non_riusciti`, dove la
  Logistica lo mostra: due pezzi da contare allo scaffale;
- e **le giacenze sono state rispinte sul sito** (`woo-riallinea-shop`:
  189 scritte, zero errori, cache svuotata). Senza, per una notte il
  sito avrebbe venduto pezzi che non ci sono più.

**Quello che il recupero NON ha toccato, ed è la ragione per cui i numeri
tornano:** i **216 pezzi** degli ordini precedenti alla verifica di quel
prodotto. L'inventario del 20-23/11 ha contato gli scaffali, quindi quei
pezzi sono già dentro la giacenza vera: riscalarli avrebbe portato il
magazzino **sotto** il reale. Il filtro è per prodotto, non per data
globale (`l.data_ordine > v.verificato_il`, dove `v` è l'ultima verifica
di QUEL prodotto), perché la conta non ha coperto tutto il catalogo.

### Dal 31/10/2026 gli ordini dello shop non scaricavano il magazzino — la misura (24/11/2026)

**Trovato misurando i consumi, non cercandolo**, ed è il motivo per cui il
calcolo consumi legge le vendite e non i movimenti.

| | |
|---|---|
| ultimo movimento `ordine_online` | **31/10/2026, 15:00** |
| ultimo ordine shop pagato | **23/11/2026** |
| ordini `completed` a novembre | **61** (su 75 arrivati) |
| movimenti di magazzino che hanno scritto | **zero** |

A settembre 75 ordini avevano prodotto 202 movimenti, a ottobre 93 ne
avevano prodotti 371. Da novembre niente: **ventiquattro giorni di vendite
online che non scendono dalle giacenze.** Quindi il registro è più alto del
fisico di tutto quello che lo shop ha venduto a novembre — ed è coerente
con i 74 scostamenti su 84 del 20/11 che dicevano «in magazzino ce n'è
meno di quanto risulta a registro».

**Quello che ho verificato:** lo scarico lo fanno `woo-webhook` e
`woo-import-storico`, tutti e due con la stessa condizione
(`!eraVivo && oraVivo` → scarica), e nel **repo quella logica è giusta**;
`STATI_VIVI` contiene ancora `processing` e `completed`. Quindi il difetto
non è nel codice che si legge qui: va guardata la **versione pubblicata**
delle due funzioni e i loro log. La data — 31 ottobre — è lo stesso giorno
delle migrazioni dello stock (`20261031190000`, `20261031200000`) e del
giro di sicurezza, e quella coincidenza è il primo posto da guardare.

**Non toccato niente**: le edge function si pubblicano quando lo dice il
titolare, e una correzione allo scarico del magazzino è una decisione sua.
Da decidere anche cosa fare dei pezzi usciti e mai scalati: si contano
allo scaffale col tasto «Verificato» del 20/11, oppure si ricostruiscono
dagli ordini di novembre — e la seconda strada vuole un conto fatto una
volta sola, perché applicata due volte sbaglia nel verso opposto.

### I venti rimbalzi si leggono, e quelli recuperabili si correggono (24/11/2026)

Il titolare, dopo la prima campagna vera — 437 mail, **20 rimbalzi**:
«clicco sui 20 indirizzi rimbalzati e vedo se sono recuperabili, del tipo
Gmail, se fossero scritti in un modo inappropriato… a sinistra
l'indirizzo rimbalzato, a destra un campo pulito dove posso mettere la
correzione, e alla fine un tasto rinvia la mail agli indirizzi corretti».

**I venti letti uno per uno sono TRE famiglie, e per questo contarli non
serviva a niente:**

| | quanti | cosa si può fare |
|---|---|---|
| un tasto sbagliato — `libero.ti`, `gmail.con`, `ggmail.con` | 3 | si corregge, e la mail arriva |
| indirizzi messi per riempire un campo obbligatorio — `no@claa.com`, `no@francesca.com`, un nome di battesimo su gmail | ~8 | niente: non esistono. Quella persona ha un telefono |
| forma giusta, casella piena o chiusa | il resto | niente da correggere |

Tre persone non hanno ricevuto niente **per una lettera**, e nessuno
poteva saperlo senza aprire l'elenco.

**IL SUGGERIMENTO SI OFFRE, NON SI SCRIVE.** La casella nasce vuota —
come l'ha chiesta — e la correzione evidente compare accanto come
pastiglia «usa «carmen.riccic@libero.it»» da premere. Precompilarla
vorrebbe dire una mail che parte verso un indirizzo indovinato dall'app e
guardato da nessuno. Dove non c'è niente da proporre **lo dice**
(«Nessuna correzione evidente da proporre») invece di tacere: una riga
muta si legge come un'app che non ha capito.

**Chi propone è `correzioneEmail`, dentro `src/iscrizione/email.js`**, che
legge **le stesse due tabelle** di `avvisoEmail` — le code che non
esistono e i fornitori scritti storti, dal 22/10/2026. Un secondo elenco
vorrebbe dire una casella che segnala «.ti» nel modulo di iscrizione e una
proposta che non lo sa correggere nelle campagne, sullo stesso indirizzo.
E non indovina: su `.co` (Colombia, e la usano molte aziende) tace, come
ha sempre fatto.

**PERCHÉ LA RIGA RIMBALZATA NON SI RISCRIVE**, ed è la decisione di fondo.
Nasce una riga **nuova** con l'indirizzo corretto e quella vecchia resta
dov'è, con scritto «corretto in …». Non è prudenza:
`crm_campagna_prepara` tiene fuori dalle campagne future chi ha una riga
`rimbalzata` **confrontando l'email**, e quella riga è l'unica cosa che
impedisce di riscrivere all'indirizzo morto — sovrascrivendola si
perderebbe il blocco insieme alla storia. E siccome il confronto è per
email, l'indirizzo corretto, che non ha mai rimbalzato, **rientra da sé**.
Il vincolo `UNIQUE (campagna_id, email)` fa il resto: lo stesso indirizzo
non entra due volte nella stessa campagna.

**E IL CONTATTO SI CORREGGE**, o la campagna di domani ripete lo stesso
errore. Ma solo se porta **ancora** l'indirizzo che ha rimbalzato: uno
cambiato a mano nel frattempo non si tocca — è la regola del codice
fiscale, si rifà solo quello che abbiamo scritto noi.

**Le cinque cose che il database rifiuta**, una per volta e col motivo
scritto (le altre correzioni passano comunque): la stessa email che ha
appena rimbalzato, un indirizzo che ha rimbalzato **in un'altra
campagna**, uno che si è **disiscritto**, uno già fra i destinatari di
questa campagna, e qualunque cosa che non abbia la forma di un indirizzo.
Senza il secondo, correggere un indirizzo con un altro già morto
rimanderebbe la mail nel vuoto — provato: `maria@gmail.com` →
`tosy@libero.it` **rifiutato**.

**Il rinvio passa dalla macchina d'invio che c'è già**: stessa campagna,
stesso testo, stessi lotti. Una campagna `inviata` torna **`in_invio`** —
senza, l'invio la rifiuterebbe e le righe appena create resterebbero in
coda per sempre — e le 437 mail già spedite non si rispediscono perché
sono fuori dalla coda. Il ciclo dei lotti è stato estratto in
`spedisciLotti`, usato da «Invia» e dal rinvio: due copie vorrebbero dire
due idee di cosa fare quando Resend rifiuta un lotto, e quella sbagliata
si scoprirebbe con delle mail a metà strada.

**Il tasto dice QUANTI** («Rinvia la mail a 1 indirizzo corretto») e nasce
spento con sotto il perché: un tasto che promette di rinviare due mail e
ne manda una è un tasto che mente — una correzione uguale a quella che ha
rimbalzato non conta, anche scritta in maiuscolo.

Migrazione `20261124180000_i_rimbalzi_si_correggono.sql`
(`crm_campagna_correggi_rimbalzi`, `revoke` ad `anon`, rollback dentro e
non tocca nessun dato). **Provata in transazione annullata sui rimbalzi
veri**: 2 corrette, **tutti e cinque i rifiuti** col loro motivo, e dopo
il rollback 437 righe, zero in coda, campagna ancora `inviata`, contatto
ancora con l'indirizzo storto. Prove in
`prove/rimbalzi-si-correggono.test.jsx` (18), col pannello montato e
premuto, più la guardia che rilegge la migrazione e pretende che i cinque
rifiuti ci siano e che la riga rimbalzata non venga **cancellata**.
**Provata rossa** togliendo il filtro «diversa da quella che ha
rimbalzato» — e al primo giro era verde per il motivo sbagliato: scrivere
in un campo controllato da React vuole il setter nativo, cioè `scrivi()`
del banco, e senza quello la casella restava vuota e il tasto spento da sé.

### Due master su una classe la vedono tutte e due (24/11/2026)

Il titolare: «se associo 2 master a un corso entrambe devono vedere il
corso nella loro dashboard come se fossero master tutte e due. Ci sono
problemi che possono accadere?» E, sul caso: «lei è Debora Fumagalli».

**Il caso era vivo mentre si scriveva questa riga:** PMU BASE a MILANO,
**22-27 novembre 2026**, master STEFANIA SANNA e seconda master **DEBORA
FUMAGALLI** — una riga di `corsi_date_docenti` con `tipo: "master"`, come
le crea «Aggiungi docenti». In aula in quel momento, e la classe non le
compariva da nessuna parte.

**Il difetto non era un filtro sbagliato: era la stessa domanda scritta
quattro volte.** «Quali classi sono di questa master» viveva in quattro
punti, a mano, e tre rispondevano diverso:

| chi se lo chiedeva | cosa rispondeva |
|---|---|
| calendario e Operativo corsi | principale **e** master aggiunte |
| «Assegnazione Master» | principale **e** master aggiunte |
| **dashboard della master** | solo la principale (più le classi dove assiste) |
| **POS al banco** | **solo la principale** |

Quindi Debora in dashboard non aveva la classe — e con essa niente slide,
niente elenco allieve, niente QR dei consensi, niente scheda della busta —
e al banco non la trovava, cioè non poteva vendere con lo sconto d'aula né
far entrare quelle vendite nella contabilità della classe. **Un'assistente
invece quel ramo ce l'aveva da sempre: fino a oggi un'assistente vedeva più
di una seconda master.**

Adesso la risposta è una, `edizioniDellaMaster(corsiDate,
corsiDateDocenti, masterId)`, accanto a `edizioniComeAssistente` e scritta
come lei: chi è `corsi_date.master_id` **o** ha una riga `tipo: "master"`
su quella classe, senza contarla due volte se è tutt'e due. La chiamano la
dashboard e il POS; il giorno che la regola cambia si cambia lì.

**Una correzione che da sola non avrebbe funzionato, ed è il genere di cosa
che si vede solo guardando il dato:** il POS chiedeva al database le righe
dei docenti **solo per le assistenti** (`.eq("tipo", "assistente")`, e
l'intera lettura dietro un `if` sul tipo dell'operatore). Per una master
quell'elenco restava vuoto, quindi il filtro nuovo avrebbe risposto come
quello vecchio — correzione invisibile e muta. Ora le due specie di riga si
chiedono insieme.

**E I PROBLEMI CHE RESTANO SONO DI DENARO, non di codice.** Messi davanti
al titolare perché sono decisioni sue:

- **il compenso.** `compensiMaster` conta già le master aggiunte, con le
  quote scritte sulla loro riga, e prende le fasce dall'assegnazione
  corso→master. Nel caso vero **Debora non ha nessuna assegnazione su PMU
  BASE** e la sua riga non ha quote né giorni: quella classe oggi **non le
  sta pagando niente**. Se le spetta, va scritto — non lo indovina nessuno.
  Al contrario, con entrambe assegnate la classe si carica **due compensi
  pieni**: con due master che si dividono i giorni, giorni di presenza e
  quote vanno messi a mano;
- **il deposito del contante è UNO per classe** (`corsi_date.deposito_master_il`,
  `_da_id`, `_importo`): la prima che preme «Depositato» congela il
  promemoria per tutta la classe, e il contante in mano all'altra non
  risulta dichiarato da nessuno. Stessa cosa per la **busta**, che è una:
  con due persone che incassano, le borse sono due;
- **il rientro del materiale e l'inventario di fine corso** li dichiara chi
  ha la classe in dashboard: da oggi sono due, e va deciso chi;
- **punti e provvigioni invece seguono lo scontrino**, non la classe: quelli
  tornano da sé.

**LE DUE DECISIONI SONO ARRIVATE LO STESSO GIORNO, e sono queste.** Sul
compenso: «Debora non avrà un compenso segnato, daremo a lei una parte del
compenso di Sanna» — quindi **non si tocca niente**, ed è anche la cosa più
semplice: la classe porta un compenso solo, quello della master con
l'assegnazione, e come si divide fra loro due è un accordo che sta fuori
dall'app. La riga «Costo Master — DEBORA FUMAGALLI» compare a **0,00 €**
perché non ha fasce su quel corso né quote scritte, e quello zero dice il
vero: dalla classe non esce un secondo compenso. Il giorno in cui qualcuno
scrivesse una quota su quella riga, il costo della classe salirebbe —
quindi va lasciata vuota.

Sul deposito del contante e sul rientro del materiale: «lo fa o l'una o
l'altra, idem il rientro del materiale. Chi lo fa per prima lo fa». È il
comportamento che c'era, quindi niente da costruire — **ma una frase era
falsa**: il riquadro diceva «**Hai** segnalato il deposito» a tutte e due,
anche a quella che non l'aveva fatto. Il dato per dirlo c'era già
(`deposito_master_da_id`, e il flag `daLei` nella dashboard), e non lo
usava nessuno. Adesso l'altra legge «**L'ha segnalato STEFANIA SANNA** il
23 novembre», e a deposito confermato «Li aveva lasciati Stefania Sanna».
Due prove in più lo inchiodano, una per parte.

Prove in `prove/due-master-su-una-classe.test.jsx` (8): la funzione e i
suoi bordi (la classe non contata due volte, un'assistente che non diventa
master, l'elenco mancante che non inventa niente), la **dashboard montata
per davvero** con Debora che vede il PMU BASE e non vede la classe di
un'altra, e la guardia che rilegge `src/App.jsx` — i due filtri scritti a
mano non devono tornare, e il POS deve chiedere al database anche le righe
`master`. Provata rossa rimettendo il filtro di prima.

### Un ordine che non è stato pagato non è un incasso (18/11/2026)

Il titolare, davanti a «Clienti shop»: «come è possibile che questi
clienti dello shop online abbiano totalizzato in pochi mesi dello stesso
anno cifre che arrivano quasi a 50.000 euro con pochi acquisti?».

**Non avevano speso niente.** Elvira Palminteri risultava con 15 ordini e
45.000 €: tutti e quindici `cancelled` o `failed` — tentativi di comprare
un corso da 3.000 € che non sono mai andati a buon fine. Dei primi otto
della classifica, **sei avevano incassato zero euro** e gli altri due
520,13 € e 405,80 €. WooCommerce quegli ordini li conserva come ordini
veri, e **nessuna delle sei letture guardava `stato`**.

| stato | ordini | importo | |
|---|---|---|---|
| `completed` | 3.564 | **646.706,45 €** | gli unici incassati |
| `cancelled` | 469 | 507.710,51 € | |
| `failed` | 156 | 91.588,97 € | |
| `on-hold` | 34 | 87.797,40 € | |
| `pending` | 20 | 23.656,00 € | |
| `refunded` | 49 | 6.959,30 € | entrati e restituiti |

**717.712,18 € mai entrati, contati come fatturato.** Il danno peggiore
non è il numero sbagliato, è che sembrava giusto: nessuno mette in dubbio
una classifica dei migliori clienti.

**La regola sta in `venditaIncassata`, un posto solo.** Di WooCommerce
contano `completed` e `processing` — il secondo in archivio non c'è, ma è
lo stato normale di un ordine pagato e non ancora evaso, e il giorno che
compare deve contare da sé. `refunded` sta fuori, e si legge a parte.
**Per le altre origini vale il contrario**: al banco si registra solo
quello che si è incassato, e dal 23/10/2026 il database pretende la prova
del pagamento — quindi una riga del POS conta sempre, anche senza stato.
Pretendere `completed` anche lì vorrebbe dire far sparire dalla
contabilità una vendita vera per una colonna vuota.

**Sei letture, non una.** Era la stessa dimenticanza ripetuta: l'elenco
dei clienti, la classifica dei prodotti, le **statistiche globali**, le
**statistiche per canale** (`src/App.jsx`), più la vista
`vendite_shop_reparti` e la funzione `crm_sincronizza_clienti_shop`
(migrazione `20261118170000`). Le ultime due alimentano i filtri delle
campagne: **«ha speso almeno tanto» selezionava gente che non ha mai
pagato un euro**. Rifatta la sincronizzazione: `speso_shop` passa da
1.364.418,63 € a **646.706,45 €**, i clienti da 1.888 a **1.756**, e
**132 persone che risultavano clienti vanno a zero** — restano in lista,
perché sono contatti, non vendite.

**E DENTRO QUELLO CHE RESTA, I CORSI NON SONO PRODOTTI** (chiesto dal
titolare lo stesso giorno: «devi vedere che siano prodotti acquistati, ho
il dubbio che stai calcolando anche gli acconti dei corsi che prima
passavano sotto la voce kit»). Il dubbio era fondato e la misura è
grossa: dei 646.706,45 € incassati, **242.435,70 € sono righe di corso**
(acconti e saldi comprati dal sito) e **372.997,92 €** prodotti veri.
Chi ha versato l'acconto di un corso da 3.000 € stava davanti a tutti in
una classifica di compratori dello shop senza aver preso niente dal
magazzino.

La classificazione esisteva già (`voci_shop_classificazione`, 453 voci
prodotto e 66 corso) e la usava **solo** la classifica dei prodotti.
Adesso la regola sta in `classificatoreVociShop`, in un posto solo, e la
usano tutte e due: due idee di «questa riga è un corso» darebbero due
numeri diversi sullo stesso ordine. Il nome storico di un prodotto si
impara però da **tutti** gli ordini, anche quelli non pagati — sapere
come si chiamava non dipende dal fatto che quell'ordine sia andato a buon
fine.

**Come si legge la lista adesso.** Le colonne nominano ciò che
contengono: **Ordini pagati**, **Prodotti**, **Corsi**, **Totale
incassato**, e i tentativi hanno una colonna loro, **Non riusciti**, con
quanti e quanto. Nella scheda del cliente i tre numeri **tornano** —
prodotti + corsi + spedizione e altro fa esattamente il totale incassato
(il «resto» sono spedizione e differenze di sconto, 31.177,26 € su tutto
l'archivio): un totale che non torna con i suoi pezzi è un totale che
nessuno sa più leggere. Si parte ordinati per **Prodotti**, che è la
domanda per cui quella pagina esiste.

Tre decisioni, e ognuna è un modo di sbagliare:

- **I tentativi non si cancellano.** Che una persona abbia provato tre
  volte a comprare un corso da 3.000 € senza riuscirci è l'informazione
  commerciale più interessante di quell'elenco. Solo, non è fatturato:
  ha una colonna sua, e chi ha **solo** tentativi resta in elenco con
  zero euro invece di sparire.
- **Quello che non è entrato si scrive sopra la tabella**, non dentro
  una colonna: è la cifra che per anni è stata contata come fatturato, e
  va letta prima dei numeri, non cercata.
- **Un account con più intestatari si dichiara.** Il raggruppamento è per
  `customer_id` di WooCommerce e il nome mostrato è quello dell'ordine
  più recente: sui soli ordini pagati **49 gruppi su 2.043** portano più
  di un nome, e adesso lo dicono con una pastiglia. È anche il motivo per
  cui lo stesso Vincenzo Curatola compariva due volte con la stessa email
  — due account, due righe.

**La guardia è la parte che dura** (`prove/ordini-non-pagati.test.js`,
24): oltre alle regole, rilegge `src/App.jsx` e pretende che **ogni**
punto che raccoglie gli ordini del sito passi da `venditaIncassata`,
oppure dichiari per iscritto perché no (sono due: la scheda del cliente,
che deve mostrare anche i tentativi, e la mappa dei nomi storici). Se un
giorno nasce la settima lettura senza quel filtro, la prova diventa rossa
invece di farci scoprire il guasto fra due anni guardando una classifica.

**Il rovescio della medaglia, e come si chiude.** Se adesso un ordine
del sito arrivasse **senza stato**, sparirebbe dai conti in silenzio —
lo stesso guasto all'incontrario, e altrettanto invisibile. Oggi non
capita (tutte e 4.292 le righe ne portano uno valido, misurato), e la
migrazione `20261118180000` lo pretende dal database con un vincolo.
**Non è ancora applicata**: è una modifica di schema su produzione e
aspetta il via libera del titolare. Al banco il vincolo non vale — lì si
registra solo quello che si è incassato, e una riga del POS senza stato
continua a contare.

**Resta da decidere:** se `refunded` debba comparire come voce a sé anche
nelle statistiche (oggi è semplicemente fuori dall'incasso); se gli stati
`on-hold` e `pending` (111.453,40 €, ordini in attesa di un bonifico che
non risulta arrivato) vadano guardati uno per uno prima di darli per
persi; e se il filtro «ha speso almeno tanto» delle campagne debba
guardare i soli **prodotti** invece del totale incassato — oggi guarda il
totale, che è giusto ma mette insieme chi ha comprato merce e chi ha
pagato un corso.
### «È anche venditore» e «venditore collegato» sono due cose (19/11/2026)

Il titolare, in Impostazioni → Utenti: acceso il flag **«è anche
venditore»** su VALENTINA CALASCIBETTA e scelto il suo nome dalla tendina
accanto, l'app rispondeva `insert or update on table "master" violates
foreign key constraint "master_venditore_id_fkey"`.

**Il database aveva ragione, e il difetto era nel collegamento.** Dal
22/10/2026 `venditori` — il nome che quasi trecento punti dell'app
leggono — **non è la tabella**: è la tabella PIÙ le master col flag
acceso, presentate come venditori **con il loro id di master**. Una riga
così in `venditori` non esiste, e `master.venditore_id` è una chiave
esterna verso `venditori.id`. Il pannello «Utenti» riceveva l'elenco
unito, quindi la tendina «Venditore collegato» offriva anche le master
flaggate: una scelta impossibile, e **proprio quella che si fa per
istinto subito dopo aver acceso il flag**.

**Erano tre punti, non uno**, tutti alimentati dall'elenco sbagliato:
la tendina di **Password Master** (`master.venditore_id`), quella di
**Gestione utenti** (`utenti_app.venditore_id`) e quella della scheda in
**Definisci Master**. Al quarto il database non diceva niente: in
**Password venditori** le master flaggate comparivano come righe, e
scrivere lì password o permessi faceva un update su `venditori` con un id
di master — **zero righe cambiate, nessun errore** (è la regola «un
update senza select mente», e qui nemmeno il select avrebbe aiutato: la
riga non c'è). Era anche il contrario di quello che questo file prometteva
dal 22/10: una master flaggata «non compare in Gestione venditori, si
gestisce da qui».

**La regola, adesso scritta accanto all'elenco:** chi **scrive** sulla
tabella `venditori`, o ci aggancia una chiave esterna, riceve
`venditoriTabella`; l'elenco unito resta per chi **legge** — tendina
tutor, Dashboard venditori, commissioni, obiettivi. Due prop cambiate
(`propsUtenti` e `PaginaGestioneMaster`); `PaginaGestioneVenditori` la
tabella la riceveva già, ed è il motivo per cui lì il guasto non si
vedeva.

**E il pannello dice che non c'è niente da collegare.** Col flag acceso e
nessun collegamento, sotto la tendina si legge «Col flag acceso non serve
collegare nessuno: vende con questa password». Togliere la scelta
sbagliata non basta: chi aveva appena acceso il flag cercava comunque
cosa fare dopo. La tendina resta, perché le dieci persone che stanno in
tutte e due le liste un collegamento vero ce l'hanno.

**La guardia è la parte che dura** (`prove/master-anche-venditore-non-si-collega.test.jsx`,
8): il componente mostra quello che gli danno, quindi **nessuna prova che
monti una pagina poteva vedere questo guasto** — stava nel collegamento.
La guardia rilegge `src/App.jsx` e pretende che i tre pannelli che
scrivono su `venditori` ricevano `venditoriTabella`, e che l'elenco unito
continui a marcare `da_master` — l'unico segno che quella riga non esiste
nella tabella.

**Oggi riguarda tre persone**: DEBORA FUMAGALLI, MARTINA TORA e VALENTINA
CALASCIBETTA hanno il flag e nessuna riga in `venditori` (TOMMASO
GIUMBINI ce l'ha, collegata). Nessun dato è stato toccato: la scrittura
non era mai andata a buon fine.

### Un prodotto che non si vende più si toglie dal listino (19/11/2026)

Il titolare, davanti all'«Ago 5 Magnum Universale 0.35 Cheyenne»: «quell'ago
non lo vendiamo più». E subito dopo: «non ho una funzione per spegnere i
prodotti senza cancellarli … in modo che non vengano più elencati nei
listini ma magari siano validi ancora per le statistiche di vendita».

**Cancellare non era una strada**: il cestino in Gestione magazzino esiste
solo per i prodotti **mai venduti**, perché una scheda cancellata spezza le
vendite che la citano. Un prodotto ritirato restava quindi in listino per
sempre.

**IL FLAG C'ERA GIÀ ED È `prodotti_shop.attivo`**, e faceva già esattamente
quel lavoro — verificato sulle viste, non sui commenti:

| | |
|---|---|
| `v_prezzi_listini` (da cui nascono tutti i listini) | `WHERE p.attivo IS NOT FALSE` → **esce dai listini** |
| `analisi_vendite_righe` (le statistiche) | `attivo` è una **colonna**, non un filtro → **le vendite restano** |
| `analisi_prodotti` (l'assistente ai dati) | idem: distingue, non nasconde |

Mancavano **il gesto e la pagina**: quel flag non lo scriveva nessun tasto,
e l'unica riga spenta in archivio era stata messa così a mano.

**Il gesto sta nella tendina «Disponibilità»**, come quarta voce accanto a
Pubblicato / Privato / Bozza — scelta del titolare, dopo che gli avevo
proposto una colonna su ogni riga: «aggiungere "Fuori listino" e il prodotto
finisce nella cartella storico prodotti fuori listino». È la soluzione
migliore, e il motivo è che per chi apre la scheda **la domanda è una sola**
— dove sta questo prodotto — e due comandi vicini che rispondono alla stessa
domanda si leggono come due cose diverse.

**I primi tre valori sono stati di WooCommerce, il quarto no**, ed è
l'unica cosa da sapere di questa tendina: «Fuori listino» è `attivo = false`.
Sul sito il prodotto va in **privato**, non in bozza, perché `private` è
esattamente quello che `woo-riallinea-shop` scrive da sé sui prodotti spenti
— due verdetti diversi se lo rimbalzerebbero avanti e indietro ogni notte.

**Tre regole di scrittura, in un posto solo** (`campiFuoriListino`, pura ed
esportata, perché sono tre modi di sbagliare in silenzio):

- **`attivo` si scrive SEMPRE**, in tutti e due i versi. Scrivendolo solo
  quando si spegne, un prodotto rimesso in listino resterebbe spento per
  sempre e nessuno capirebbe perché;
- **la data si mette solo NEL MOMENTO IN CUI ESCE.** Riscriverla a ogni
  salvataggio direbbe «uscito oggi» su un prodotto uscito tre mesi fa e
  riaperto per correggere una descrizione: uno storico che mente sulla sola
  cosa che gli si chiede. Per questo la scheda si porta dietro
  `eraFuoriListino`, com'era quando è stata aperta;
- **rientrando la data si azzera**, o resterebbe addosso a un prodotto che
  in listino c'è.

**La domanda prima di scrivere nomina dove il prodotto è ancora impegnato.**
Uscendo dal listino esce anche dai **kit dei corsi** e dalle **distinte dei
bundle**, perché quelle liste filtrano `attivo`: dirlo dopo sarebbe una
scatola che parte senza un pezzo col tasto che dice di sì — il guasto del
6/11 da un'altra porta. Il conteggio si chiede **solo quando serve**
(scegliendo «Fuori listino»), e compare sia nel riquadro sotto la tendina
sia nella conferma. E si dice «togliere», non «cancellare»: non sparisce
niente, e chiamarla cancellazione farebbe credere di distruggere una scheda
con tutto il suo storico.

**La pagina «Prodotti fuori listino»** sta in Magazzino e shop, accanto a
«Omaggi». Un gesto solo: **rimettere in listino**. E non ripubblica sul
sito — torna in listino e basta, dove deve stare online lo decide chi apre
la scheda: riaccendere una vetrina pubblica da un elenco che si guarda per
tutt'altro sarebbe una vendita riaperta per sbaglio. I prodotti senza data
(usciti prima che questa pagina esistesse) dicono **«data non nota»** invece
di inventare un giorno — la regola delle 16.327 richieste del CRM.

**E SI GUARDANO ANCHE DA GESTIONE MAGAZZINO** (stesso giorno, subito dopo:
«vorrei vederlo in questa pagina ma non lo trovo»). La tessera stava un
livello sopra, nel pannello Magazzino/Shop, e chi cerca un prodotto che «non
c'è più» lo cerca invece nella tabella del magazzino. Ora è una pastiglia
accanto a **Tutti · Sotto scorta · Esauriti · Senza costo · Fermi**.

È l'unico di quei filtri che cambia la **sorgente** invece di restringere
quella di sempre: i ritirati non stanno nell'elenco normale, e mostrarli
insieme agli altri vorrebbe dire rimetterli in catalogo. Per questo
`prodottiConStato` adesso arricchisce **tutti** i prodotti — arricchirli una
seconda volta sarebbe un secondo conto sullo stesso prodotto — e i
segnalatori in cima leggono `inListino`: **un prodotto che non si vende più
non è «sotto scorta» né «fermo da 90 giorni», è fermo apposta**, e contarlo
lì farebbe salire quei numeri senza che nessuno abbia smesso di comprare
niente. Col filtro acceso la pagina scrive cosa si sta guardando: le righe
hanno la forma di sempre, e senza quella frase sembrerebbero prodotti in
vendita con lo stock a zero.

Migrazione `20261119140000_prodotti_fuori_listino.sql`: due colonne,
`fuori_listino_il` e `fuori_listino_da`, rollback dentro. Nessun dato
toccato. Prove in `prove/prodotti-fuori-listino.test.jsx` (17), con la
pagina montata e premuta: la lista, la data non nota, il tasto che scrive
**esattamente** le tre chiavi su quel prodotto, il «no» che non scrive
niente, e lo zero righe che lo dice.

**Da sapere per chi controlla:** un costo d'acquisto scritto **0** vale
«non lo so» per `listino_cedibile`, che in quel caso dà il **tetto pieno
del 50%**. È così che l'ago sarebbe finito in un listino Distributor a
14,35 € senza che nessuno sapesse il margine. **Resta da sistemare**, ed è
il punto 6 della specifica dei listini rivenditori: un costo mancante deve
dare **nessuno sconto**, non il massimo.

### «Verificato»: il conto che non torna si chiude contando lo scaffale (20/11/2026)

Il titolare, davanti alle **84 righe** di «I conti non tornano»: «metti un
tasto verificato vicino a ciascun prodotto per eliminare il prodotto dalla
lista una volta verificato il quantitativo in magazzino».

**Un tasto che cancella la riga sarebbe un tasto che non fa niente**, e il
peggio è che per una notte sembrerebbe aver funzionato:
`controlla_saldi_magazzino()` riscrive quell'elenco ogni notte alle 05:15
con un **upsert**, quindi finché `saldo di partenza + somma dei movimenti`
non coincide con la giacenza, la riga torna il giorno dopo identica.

**E C'ERA DI PEGGIO, trovato guardando il dato: nessun gesto dell'app
poteva chiudere una di quelle 84 righe.** Una rettifica normale non lo fa:
`muoviStock` scrive la giacenza **e** il movimento con lo stesso delta,
quindi alza tutti e due i numeri della stessa cifra e la differenza resta
identica. Chi andava a contare e correggeva il numero si ritrovava la riga
ancora lì, senza capire perché — e non c'era niente da capire, era l'unico
esito possibile.

**Cosa vuol dire «Verificato».** Vuol dire: sono andato allo scaffale e ho
contato N pezzi. Da lì discendono due scritture, e **una sola delle due
tocca il magazzino**:

| | |
|---|---|
| la giacenza | diventa N — e se N è quella che c'era già, **non si muove di un pezzo** |
| il registro | riceve il movimento **mancante**, `N − atteso`, con nome e data |

Quel movimento non è merce che si muove: è la riga che qualcuno non ha
scritto quando ha toccato il numero da fuori, messa lì adesso. Da quel
momento i due conti tornano e la riga sparisce **per sempre, non per una
notte** — provato rifacendo girare il controllo notturno in una transazione
annullata: `riga_dopo_il_giro: 0`.

**Non contraddice «il controllo non corregge» del 19/10**, e vale la pena
dire perché: lì si vietava di scrivere **la giacenza** da un quarto punto,
di nascosto, per far tacere un allarme. Qui la giacenza la scrive una
persona che ha contato, e quello che si aggiunge è una riga di **registro**
— esattamente il pezzo che mancava.

**L'atteso si ricalcola nel database, non arriva dal browser.** I numeri
della pagina sono la fotografia delle 05:15, e durante la giornata vendite
e corsi muovono tutti e due i conti: fidarsi di quella cifra vorrebbe dire
scrivere un movimento sbagliato, cioè **uno scostamento nuovo creato dal
tasto che serve a toglierli**. `magazzino_verifica(prodotto, contato, chi)`
blocca prima la riga del prodotto (`for update`, come `stock_muovi`) e poi
somma i movimenti, così una vendita che sta scrivendo in quell'istante o è
già dentro al conto o aspetta. Dalla pagina parte **solo il conteggio**.

**Il gesto chiede quanti pezzi, e la casella parte dal numero dell'app**:
il caso normale è confermarlo e si chiude con un tocco. Ma la casella
c'è, e non è un di più — è l'unico posto in cui può finire il numero vero
di chi ha contato diverso, e senza di lei quella persona non avrebbe
nessuna strada (vedi sopra: la rettifica non chiude niente). Sotto, la
frase dice **prima di premere** cosa succede ai due numeri, e cambia
mentre si scrive. Dopo, il riquadro racconta quello che è successo
**davvero**, coi numeri che il database ha ricalcolato: se non coincidono
con la previsione, è quella la cifra giusta.

Tre decisioni minori, ognuna per un motivo:

- **zero è un conteggio valido.** Rifiutarlo vorrebbe dire non poter
  chiudere proprio le righe dei prodotti finiti, che sono quelle che si va
  a contare più volentieri;
- **verificato l'ultimo, il riquadro resta** per dire com'è andata. Con
  l'elenco vuoto sparirebbe, e il gesto più importante della pagina non
  lascerebbe traccia;
- **se la giacenza cambia, WooCommerce si riallinea** (`allineaShop`), come
  dopo ogni altro movimento di magazzino. Confermando il numero che c'era
  non parte niente, perché non c'è niente da allineare.

**Chi può premerlo: tutti quelli che entrano in Gestione magazzino, e
dal 20/11/2026 è una decisione del titolare**, non più una coerenza
scelta da me con la correzione a mano dello stock (che un permesso suo
non ce l'ha). Testuale: «questa area è accessibile da tutti coloro che
possono accedere a gestione magazzino». Quindi niente casella in
`TASTI_HOME` e niente cancello per ruolo: quello che resta scritto è
**chi ha contato** (`movimenti_magazzino.utente`). Il giorno che servisse
restringere, è una decisione nuova e va ridetta.

**E le 84 righe si chiudono UNA A UNA, contando.** Gli avevo offerto un
giro in blocco da approvare a mucchi — le righe nate da una correzione a
mano, le più vecchie di un mese, quelle da uno o due pezzi — e ha
risposto no: «i prodotti verranno verificati uno a uno». È la risposta
giusta, ed è il motivo per cui quel tasto non ha un «seleziona tutti»:
premerlo senza essere andati allo scaffale vuol dire dichiarare un
conteggio che non è stato fatto, e da quel momento quel numero porta una
firma — nessuno lo rimetterà più in dubbio. Delle 84, **74 dicono che in
magazzino ce n'è meno di quanto risulta a registro**, e la più vecchia è
del 20 ottobre: non è rumore, è un mese di pezzi usciti senza la loro
riga.

Migrazione `20261120110000_il_conto_che_non_torna_si_verifica.sql`,
rollback dentro — e dice che i movimenti `verifica_magazzino` già scritti
restano, perché sono la storia di chi ha contato cosa. Provata in
transazione annullata su «Colla Ultra Clear 5ml» (registro 64, magazzino
24) e su «Nairobi» (210 / 195): conferma del numero dell'app → giacenza
ferma e movimento −40; conteggio diverso (20 su Nairobi) → giacenza 20 e
movimento −190; secondo giro sullo stesso prodotto → delta 0 e **nessun
secondo movimento**; conteggio negativo e prodotto inesistente rifiutati.
Niente committato: 84 righe prima e dopo. `anon` non ha EXECUTE
(`proacl` riletto sul database vivo, non la migrazione).

**Una cosa da sapere per chi controlla:** `movimenti_magazzino` **non lo
legge nessuno in tutta l'app** — misurato prima di scrivere: l'unico che lo
somma è `controlla_saldi_magazzino`. Quindi l'origine nuova
`verifica_magazzino` non sporca nessun conto, nessuna statistica e nessun
margine.

Prove in `prove/scostamento-si-verifica.test.jsx` (16), col pannello
montato e premuto, più **la guardia che dura**: rilegge `src/App.jsx` e
pretende che il pannello passi da `magazzino_verifica` e **non cancelli
niente a mano**, e rilegge la migrazione per pretendere che fra i parametri
non compaia nessun `p_atteso`. È la scorciatoia che si riscrive in dieci
secondi e che funziona finché nessuno guarda.

### Un ordine non pagato tiene la merce, e chi riprova si blocca da solo (20/11/2026)

Il titolare: «una cliente dice che non riesce a comprare la batteria
dell'horus dal sito perché dice che non sono disponibili anche se ce ne
sono due».

**La giacenza non c'entrava, e il primo sospetto era sbagliato.** «Non
disponibile» sul sito di solito vuol dire pagina in cache (2/11/2026,
«Leggi tutto» su N2 Fixa) oppure un bundle che non si compone
(4/11/2026). Qui no: *Batteria horus nero* aveva **2 pezzi**, nessuno
impegnato in un carrello sospeso, e il sito diceva `instock`,
`purchasable: true`, `stock_quantity: 2`. Anche la pagina servita dalla
cache scriveva «Solo 2 pezzi disponibili» col tasto per comprare.

**L'ha risolto la schermata, non il ragionamento:** l'errore non stava
sulla scheda, stava **nel carrello**, e rifiutava **un solo pezzo**:
«Non è presente abbastanza "Batteria horus nero" in magazzino. Riduci la
quantità nel carrello».

**IL MOTIVO È CHE WOOCOMMERCE RISERVA LA MERCE DEGLI ORDINI NON PAGATI**
(«Hold stock»), e la riserva **non si vede da nessuna parte**: la scheda
mostra `stock_quantity`, il carrello conta `stock_quantity − riservato`.
Due numeri veri che dicono due cose opposte sullo stesso prodotto.

Ricostruito dagli ordini, tutti della stessa persona in nove minuti:

| ordine | ora (UTC) | pezzi | metodo |
|---|---|---|---|
| 11033 | 14:21 | 2 | Scalapay |
| 11035 | 14:25 | 2 | Stripe |
| 11036 | 14:26 | 1 | Stripe |
| 11037 | 14:28 | 1 | Stripe |
| 11038 | 14:30 | 1 | Stripe |

**Sette pezzi riservati su due.** Il primo tentativo con Scalapay è nato
`pending` e si è preso **tutti e due** i pezzi; da quel momento il
magazzino era a zero per chiunque, lei compresa. E ogni riprova lasciava
**un altro ordine in attesa che riservava altra merce**: più riprovava,
più si chiudeva la porta.

**La riserva è durata un'ora** (misurata, non letta da un'impostazione):
alle 15:30 UTC un `add-item` sulla Store API ha riaccettato tutti e due
i pezzi. Il blocco si era sciolto da sé.

Tre cose da ricordare, perché ricapiterà:

- **Davanti a «non riesco a comprare», chiedere la schermata.** Scheda e
  carrello sono due posti diversi, e dicono due numeri diversi: mezz'ora
  è andata a controllare la cache di una pagina che era giusta. È la
  stessa lezione dell'11/11 sulle sedi — *prima si fa dire quale tasto
  si preme*.
- **Il gesto si prova per davvero.** `POST /wp-json/wc/store/v1/cart/add-item`
  (serve l'intestazione `Nonce`, presa da un GET su `/cart`) è esattamente
  quello che fa un cliente, non crea ordini e non muove giacenze: è
  l'unico modo di sapere se il carrello accetta, perché né l'anagrafica
  né la Store API dei prodotti conoscono la riserva.
- **Su due pezzi in casa, un checkout abbandonato spegne la vendita per
  un'ora.** Il back order lo eviterebbe (la batteria ce l'ha spento, il
  *Dermografo Horus* acceso): **decisione del titolare, non presa.** E
  restano da annullare a mano i cinque ordini `pending`, 256,30 € di
  tentativi mai incassati — che dal 18/11/2026 **non entrano nel
  fatturato**, perché `venditaIncassata` conta solo `completed` e
  `processing`: li si legge nella colonna «Non riusciti».

**LA RISERVA È STATA PORTATA DA 60 A 10 MINUTI** (20/11/2026). Il titolare:
«ma non si può fare in modo che solo gli ordini riusciti impegnino il
prodotto?». Si può — «Mantieni lo stock (minuti)»
(`woocommerce_hold_stock_minutes`, WooCommerce → Impostazioni → Prodotti →
Inventario): **svuotando il campo la riserva si spegne del tutto.** Non si è
fatto, e il motivo è che quel campo fa **due** lavori: tiene la merce E
annulla da sé gli ordini non pagati. A campo vuoto i cinque ordini fantasma
di oggi non si chiuderebbero più da soli — resterebbero «in attesa» per
sempre, da cancellare a mano uno per uno, e i 32 annullamenti del trimestre
sono in buona parte quella pulizia automatica.

**Il valore si è scelto misurando, non a sentimento.** Su 320 ordini
incassati in sei mesi: la metà paga entro **12 secondi**, 95 su 100 entro
**6 minuti**, **10 su 320** oltre i dieci minuti e **1 su 320** oltre
l'ora. L'ora di attesa serviva a **un ordine su trecentoventi** e in cambio
spegneva la vendita per un'ora **una volta su cinque** (in 90 giorni: 189
riusciti, 47 no). A dieci minuti sono coperti 310 clienti su 320, la merce
si libera sei volte più in fretta e gli ordini abbandonati continuano a
chiudersi da soli.

**E il rischio che la riserva esiste per evitare non è mai accaduto**: in un
anno intero di ordini pagati non c'è **un solo caso** in cui due clienti
abbiano preso l'ultimo pezzo nella stessa ora — i pezzi contesi sono sempre
2 o 3 su giacenze da 18 a 320.

**Il valore attuale non si legge da qui**, e va detto come tale: le chiavi
WooCommerce in `ispeziona-prodotto` toccano solo
`/wp-json/wc/v3/products/{id}`, non le impostazioni; i 60 minuti di prima
erano **misurati** (bloccato alle 14:21 UTC, libero alle 15:30) e
coincidevano col valore con cui WooCommerce nasce. **Il campo l'ha scritto
il titolare dal pannello il 20/11/2026: 10 minuti.**

**E I 111.453,40 € «IN ATTESA» NON SONO MAI STATI SOLDI NOSTRI** (20/11/2026).
Il titolare, davanti a quella cifra: «non abbiamo mai gestito ordini con
bonifico o in attesa di che poi?». Aveva ragione, e la risposta cambia come
si legge quel numero: **di bonifici dal sito ne esiste UNO in tutta la
storia dello shop** (43,80 €, 10/06/2025). Il resto sono **domande di
finanziamento a rate**:

| gateway | ordini | importo | quando |
|---|---|---|---|
| AppPago «paga in comode quote» | 33 | **87.753,60 €** | tutto maggio 2024 |
| Scalapay Pay in 3 / Pay in 4 | 20 | 23.656,00 € | marzo-maggio 2024 |
| Bonifico bancario | 1 | 43,80 € | 10/06/2025 |

Quei due sistemi **aprono l'ordine quando il cliente scegli la rata** e lo
lasciano in attesa finché la finanziaria non approva; se la pratica non si
conclude **non lo annulla nessuno**, perché quei gateway non chiamano
l'annullamento. Resta in attesa per sempre.

**Nessuno dei 54 porta un id di transazione**: non è denaro perso, è denaro
mai entrato. E le righe non sono prodotti ma **saldi e acconti di corsi**
battuti a mano sul sito — cioè lo stesso guasto del 20/11/2026 moltiplicato:
26 persone, e le prime tre hanno riprovato **otto volte in due giorni**
(21.502 € di tentativi), **sette volte in un giorno** (21.000 €) e quattro.
Quei corsi, se sono stati fatti, sono stati incassati fuori dal sito.

**Il cerchio non si chiude, e va detto come tale:** chi di quelle 26 abbia
poi frequentato non si sa, perché `storico_allievi` **non ha nemmeno
un'email** (zero righe su tutte) e `iscritti` parte dal 29/07/2026. Quello
che si misura è che **14 su 26 hanno poi comprato sul sito** (13.443,14 € in
tutto): come clienti non si sono perse.

**I 53 ordini a rate si possono annullare senza conseguenze**, verificato
prima di proporlo: delle loro 58 righe **zero** corrispondono a un prodotto
in anagrafica e **zero** muovono magazzino. Non cambia il fatturato (dal
18/11 `venditaIncassata` li esclude già): ripulisce la cifra scritta sopra
l'elenco dei clienti shop. **L'ordine 8330 resta fuori**: è l'unico bonifico
e l'unico con una **data di pagamento** scritta (10/06/2025, 17:01), quindi
potrebbe essere arrivato davvero — e dall'app non si controlla, l'estratto
conto in archivio parte dal 01/07/2026. Si guarda dal portale della banca.

**Le due cose da decidere, e nessuna è urgente** (il titolare, messo davanti
alla scelta: «non so cosa dirti» — quindi restano qui, non in sospeso su di
lui): se annullare quei 53; e se il pagamento a rate di un **saldo corso** da
3.000 € vada tenuto così — AppPago e Scalapay sono ancora accesi, l'ordine
11033 di oggi era Scalapay, e **un finanziamento che si ferma a metà oggi non
avvisa nessuno**: resta un ordine in attesa e una persona che crede di aver
pagato.

**E una cosa corretta sul posto:** la scheda del nero portava la
descrizione dell'argento («Batteria di ricambio per Horus colore
argento»), in anagrafica **e** sul sito — il prodotto era nato
duplicando l'altro. Riscritta con `woo-gestisci-prodotto` azione
`modifica`, che scrive il sito e **riallinea l'anagrafica dalla risposta
del sito nella stessa chiamata**: correggerla solo di là sarebbe tornata
indietro al primo salvataggio della scheda. Verificata in tutti e tre i
posti, cache del sito compresa.

### Il popup del Black Friday si accende e si spegne da solo (19/11/2026)

Il titolare: «come si attiva il popup su WooCommerce per dire che è iniziato il
black friday?» — e la risposta era che **non c'è niente da attivare**: sul sito
non è installato nessuno strumento per i popup (controllato sull'HTML della
home: nessun Popup Maker, nessun OptinMonster, niente), e l'avviso negozio
nativo di WooCommerce è spento.

**IL VINCOLO CHE DECIDE LA FORMA È LA CACHE.** Misurato sulla home:
`cf-cache-status: HIT`, `cache-control: max-age=0, s-maxage=2592000` — la
pagina arriva dalla copia di Cloudflare, buona trenta giorni. Qualunque cosa
decisa dal **server** resta congelata in quella copia: il popup non comparirebbe
il giorno che comincia e **non sparirebbe** il giorno che finisce. È lo stesso
guasto che a novembre ha tenuto «Leggi tutto» su N2 Fixa per cinque ore.

Quindi il riquadro **sta sempre nella pagina** e a decidere se mostrarlo è
**l'orologio di chi guarda**: le due date sono scritte nello snippet, il
confronto lo fa il browser. Si accende e si spegne da solo, e la cache si
svuota **una volta sola**, quando lo si installa.

**IL TASTO NON MANDA DOVE SEI GIÀ**, ed è una correzione sua davanti
all'anteprima: «ma a che serve "vai allo shop" se siamo nello shop?». Chi vede
il riquadro sta già guardando i prodotti, e l'unica cosa utile in quel momento è
prendersi il codice. Il tasto d'oro quindi **copia e chiude**, dicendo «Codice
copiato» prima di sparire — chiudere subito lascerebbe il dubbio di aver
copiato, e il codice è il motivo per cui il riquadro esiste. Se la copia non
riesce **non si chiude**: seleziona il codice e dice di premere Cmd+C. Resta
possibile un secondo link, spento di default, che compare solo se porta davvero
altrove.

**Il logo sta DENTRO lo snippet** (un data URI, 16 KB): niente da caricare da
nessuna parte, niente che si rompa il giorno che un file si sposta, e sparisce
con la campagna. Il PNG l'ha dato il titolare — bianco su trasparente, 1599×198,
rimpicciolito a 480 — ed è l'unico che si veda sul blu. Non è stato messo nello
storage di Supabase perché la chiave pubblicabile non ci può scrivere, e sta
bene così: le policy sono chiuse dal 18/10.

I colori vengono dal **brand book** e non dalle costanti dell'app (sono due
palette diverse, vedi la memoria): Blu Elite `#0B1A33`, Oro `#D1A570`, Avorio
`#F2EDE8`.

Tre regole di comportamento, ognuna per un modo di infastidire: compare dopo
**2 secondi** e non in faccia; **una volta per visitatore** (`localStorage`, con
l'identificativo della campagna nella chiave, così una campagna nuova si rivede);
**mai nel carrello, al checkout e nell'area account** — lì si sta pagando, e il
controllo è doppio, lato server e lato browser, perché anche quelle pagine
arrivano dalla cache.

**E il testo dice «fino al 20%», non «20%».** BLACK26 fa il venti pieno su gran
parte del catalogo, meno sulla laminazione e niente su sedici prodotti: «20% su
tutto» è una promessa che il carrello non mantiene, e la discussione arriva alla
cassa.

`wordpress/elitederma-popup-black-friday.php`, importabile da
`wordpress/json/`. L'anteprima si costruisce **estraendo il markup dallo
snippet** e risolvendo i segnaposti PHP, non riscrivendolo: una seconda copia si
scosterebbe alla prima correzione, e si guarderebbe una cosa diversa da quella
che si installa.

### Sopra il 10% lo sconto di un coupon lo decide il listino rivenditori (19/11/2026)

Il titolare: «quando faccio un coupon che genera uno sconto del 20%, deve
seguire cmq i listini dei rivenditori con il 20% di sconto, ovvero **il tetto
è 20 ma non tutto ha 20**… da oggi non sarà più possibile creare sconti liberi
di qualsiasi percentuale perché sopra al 10% subentreranno i calcoli che fanno
i listini attuali dei rivenditori». E, sulla legge: **«il riferimento, la legge
deve essere il listino rivenditori»**.

**LA REGOLA È LA PROPORZIONE, NON IL MINIMO**, e la scelta è sua fra le due che
gli ho messo davanti coi numeri:

```
frazione            = valore_coupon / tetto_sconto        (30 / 50 = 0,6)
sconto_del_prodotto = cedibile_del_prodotto × frazione
```

Un coupon al 30% vale **tre quinti** di quello che ogni prodotto può cedere:
Arizona (cedibile 50%) → 30%, Kit laminazione ciglia (14,7%) → **8,82%**,
N2 Fixa (0%) → **niente**. Col minimo il Kit avrebbe preso 14,7: è la
differenza che ha deciso lui.

**Non si inventa un meccanismo: se ne estende uno che gira da settembre.** Il
codice di acquisto delle master cede già una quota del cedibile, al banco e sul
sito. La regola nuova ha la stessa forma, con un'altra frazione.

**Le altre tre decisioni, sue:** la soglia è **10% e si cambia dalla pagina**
(`rivenditori_parametri.soglia_sconto_libero_pct`, col registro); la regola vale
**per tutti** i codici, `need30` compreso («è solo su una categoria ma presto
sparirà»); un **costo mancante dà zero** cedibile.

**E C'ERANO DUE LEGGI PER LA STESSA COSA.** Il codice di acquisto delle master
leggeva `v_prezzi_listini` — la scala vecchia, quella che decide punti e
provvigioni — e il listino rivenditori un'altra. Sui 187 prodotti dello shop le
due non coincidono su **nessuno**: cedibile medio **29,2% contro 40,8%**. Adesso
tutti e due i meccanismi leggono `coupon_cedibili()`.

**Conseguenza voluta, da dire alle master prima che alla cassa:** su **16
prodotti** (quasi tutta la linea LAMINAZIONE) il cedibile nuovo è zero, quindi
l'acquisto personale di una master lì non sconta più. **I punti non si muovono**:
restano su `v_prezzi_listini`, che non è stata toccata di una riga.

**`coupon_cedibili()` NON restituisce i costi**, ed è il punto: al banco ci sta
una master, e per incassare le serve solo quanto si può cedere — percentuale,
euro per pezzo e numero del reparto. Stessa ragione per cui l'export del listino
non manda i costi.

| tetto del coupon | prendono il pieno | meno | niente |
|---|---|---|---|
| 12,30% (i codici master) | 166 | 5 | 16 |
| 15% | 165 | 6 | 16 |
| **20%** | **158** | **13** | **16** |
| 30% | 146 | 25 | 16 |

**LA FORZATURA.** Richiesta sua, con l'esempio: «se un giorno decido di mettere
il 30% sui prodotti di laminazione per sbarazzarmene e quindi venderli sotto
prezzo, **tu mi devi segnalare che io non ho quel margine e io ti devo
confermare la forzatura**». Misurato su quel caso: forzando un 30% piatto su
LAMINAZIONE, **6 prodotti vanno sotto costo** — Mascara espositore −14,04 €/pz,
Brow Wow espositore −12,12, Excellentia −10,21 — e 21 sotto il margine minimo.

Il riquadro nomina i prodotti e gli euro, non il numero: «sei prodotti sotto
costo» senza i nomi è un allarme che si impara a premere via. **Il motivo è
obbligatorio** e lo pretende anche il database (`coupon_forzatura_col_motivo`),
perché un prezzo sotto costo senza il perché accanto, fra sei mesi, si legge
come un difetto dell'app. Resta sul coupon con nome e data, e si vede come
pastiglia **«Forzato»** dovunque quel codice compare. **Oltre il tetto (50%) è
una forzatura per definizione**: chiedere più di tutto il cedibile non è una
frazione.

**La formula sta in `_shared/sconto-listino.js`**, letta dall'app e da Deno come
`email.js`: due copie vorrebbero dire una percentuale detta in pagina e un'altra
incassata dal sito — il guasto del 7/11/2026, quando le due copie della formula
del carrello si sono staccate per davvero. E al banco **il conto del coupon ha
un punto solo**, perché il totale è la somma delle righe.

**Sul sito lo applica lo snippet, e il sito non sa i margini.** Un coupon di
WooCommerce porta **una percentuale sola**: il per-prodotto lo fa
`elitederma-sconto-fasce.php` (v1.4, **CASO R**), che legge la frazione dal
coupon (`_ed_frazione_cedibile`) e il cedibile dal prodotto
(`_ed_cedibile_riv_pct`, scritto da `woo-allinea-margini`). Sul coupon va la
frazione e non la percentuale per prodotto, per la stessa ragione della quota
master: cambiare il coupon non deve obbligare a riscrivere duecento prodotti.
Nel campo `amount` va la **media effettiva pesata sui prezzi**, così se lo
snippet fosse spento il totale resta vicino al vero invece di scontare la
percentuale piena su tutto. Un coupon **forzato non riceve la frazione**: senza
quel contrassegno il sito sconta piatto da sé.

**Due difetti trovati facendo questo, e nessuno dei due si sarebbe visto:**

- **`_ed_blocco` porta il NUMERO del reparto, non il nome.** La quota per
  reparto delle master si cerca con quello (`listino_master_quota` ha per chiavi
  1…12 e 99): scrivendoci il nome sarebbe ricaduta sulla quota generale, su
  tutti i reparti, in silenzio. Preso guardando il dato prima di scrivere.
- **`woo-aggiorna-coupon` mandava `valore` dove la creazione manda
  `valore_woo`.** Su `need30` voleva dire **30 al posto di 24,59**: premere
  «Riscrivi sul sito» cambiava la percentuale di ripiego di un coupon che
  nessuno aveva toccato. Allineato.

**E un errore mio, che il banco ha preso al primo giro:** `serveIlCedibile`
usava `couponSegueIlListino` **prima** della sua riga — in questo file una
`const` usata prima della sua dichiarazione non dà un avviso, dà il POS che non
si apre. Undici file di prove rossi, fra cui tutti quelli che montano il banco.
È la stessa trappola del 28/10 (`corsiDateDocentiPos`), e la regola resta: in
App.jsx **si guarda l'ordine delle righe**, non solo che il nome esista.

**Un prodotto fuori dal listino non si sconta**, e il banco lo dice sulla riga.
Misurato prima di scegliere questo verso: in tre mesi le sole righe del POS
senza prodotto in anagrafica sono **la spedizione** — che non si sconta comunque
— e **una** vendita al corso battuta a mano.

Migrazioni `20261119180000` (la soglia, il costo mancante che dà zero, le
quattro colonne della forzatura col vincolo sul motivo, `coupon_cedibili`) e
`20261119181000` (il reparto come numero). **Il listino non si è mosso di una
riga**: 128 prodotti al tetto prima e dopo, perché i prodotti senza costo erano
zero su 195 — era il momento in cui quella correzione non costava niente.

Prove in `prove/coupon-segue-il-listino.test.jsx` (23) e il banco PHP
`wordpress/prova-sconto-fasce.php`, che finge quel tanto di WooCommerce che
serve: lo snippet dà **gli stessi centesimi del POS** (13,47 · 20,72 · 0).
`php -l` dice solo che il file si legge, e questo snippet decide dei prezzi sul
sito. Il banco **non si importa** in Code Snippets — ridefinisce `add_filter` e
`has_term` per girare senza WordPress — e `genera-json.mjs` adesso salta i file
`prova-*` come già saltava `-ORIGINALE`.

**PUBBLICATO E ALLINEATO IL 19/11/2026, SERA**, nell'ordine obbligato — prima
l'allineamento, poi i coupon: invertirli vorrebbe dire un coupon che arriva al
sito con la frazione e i prodotti senza il cedibile, cioè **zero sconto** su
tutto quello che copre.

1. `woo-allinea-margini` **v20**, verificata identica al repo;
2. il **giro di allineamento**: **197 prodotti scritti, zero errori**, 22
   secondi. Controllato sul sito con `ispeziona-prodotto`: Kit laminazione
   ciglia `_ed_cedibile_riv_pct: 14.7` e `_ed_cedibile_eur: 28,30` (prima
   **35,62**, la scala vecchia), Arizona `50` / `18,40`, N2 Fixa **`0` / `0``;
3. `woo-aggiorna-coupon` **v21** e `woo-crea-coupon` **v25**. Provate con un id
   inesistente e senza parametri: rispondono 404 e 400 con la loro logica,
   quindi `_shared/sconto-listino.js` è arrivato nel pacchetto — se mancasse
   darebbero 500 all'avvio.

**Da quel momento il cedibile sul sito è quello nuovo anche per le master**: il
loro acquisto personale su N2 Fixa e sugli altri 15 non sconta più. Al banco era
già così da qualche ora, quindi i due posti sono tornati a dire la stessa cosa —
ed è il motivo per cui l'allineamento andava fatto subito e non domani.

**Restano due cose non verificate, e vanno dette come tali:** che lo snippet
v1.4 sia **attivo** (da fuori non lascia nessun segno: lo dice solo Code
Snippets, o un carrello di prova), e che le **meta del coupon** arrivino
davvero — per saperlo serve un coupon di prova creato e poi cancellato sul sito
vero, che è un'azione sullo shop e si fa su richiesta.

**E I CODICI DELLE MASTER RESTANO SUL LORO MECCANISMO**, deciso dal titolare la
sera stessa: «i codici delle master fanno riferimento ad un altro trattamento,
in seguito passeranno ad acquisire la qualifica di rivenditore». I 22 codici in
vita non sono stati riscritti e continuano a cedere una quota del cedibile
**della scala vecchia**.

**Ed è stato un dietrofront, perché per qualche ora erano stati uniti.** Su
«vale per tutti» avevo spostato anche la base su cui le master scontano — al
banco e sul sito — e la misura dice perché si è tornati indietro:

| sconto di una master, su tutto il catalogo | |
|---|---|
| prima | 1.007,47 € |
| con la scala nuova | **1.385,25 €** |
| | **+377,78 €, +37,5%** |

Su **161 prodotti** scontava di più, su 17 di meno, su 17 niente. Avevo
avvisato dei prodotti che lo perdono e **non avevo misurato il verso opposto**:
il cedibile nuovo è in media più alto (40,8% contro 29,2%), quindi quasi ovunque
la master ci guadagnava. Non era stato chiesto, ed è denaro.

Adesso **le due scale sono due, ed è la forma giusta**: `_ed_cedibile_riv_pct`
(listino rivenditori) per i coupon sopra la soglia, `_ed_cedibile_eur` (scala
vecchia) per il codice di acquisto delle master. Tenerle separate non è
pignoleria: è la differenza fra lo sconto di una master e quello di un
rivenditore, e la scala vecchia è anche quella che decide i suoi **punti** e le
sue **provvigioni** — così sconto e punti parlano la stessa lingua. Il giorno
che una master prenderà la qualifica di rivenditrice passerà all'altra, e sarà
una decisione scritta invece di una conseguenza.

### Una fattura a rate ha una spesa per rata (19/11/2026)

Il titolare, sulla fattura Orthostetica n. 771: **«anche se è pagata devo
poterci unire la fattura ricevuta da Fatture in Cloud, ma che cambia?»**

**Prima di tutto: non c'era niente da sistemare, e la mia prima diagnosi era
sbagliata.** Guardando le spese avevo visto due righe da 910,04 e 910,05
nate a 54 secondi di distanza con lo stesso numero di documento, e le avevo
chiamate doppioni. Lo erano, nella forma. Ma il dato di Fatture in Cloud dice
un'altra cosa:

> **La 771 è di 1.820,09 €, e 910,04 + 910,05 fa 1.820,09 esatto.**

Non due doppioni: **le due rate**, e in `documento_fornitore.rate` c'è il
piano scritto da FIC — 910,05 il 13/11 e 910,04 il 13/12. Stessa cosa per la
846: 1.843,58 in due rate da 921,79. Avevo contato 5.797,83 € di «debito
fantasma» che è invece debito vero. **La lezione: due righe quasi identiche
dello stesso fornitore sono un piano rate finché il totale della fattura non
dice il contrario** — e quel totale sta in `fatture_ricevute_fic.totale` e in
`documento_fornitore.rate`, non nelle spese.

**Il difetto vero stava nella FORMA del legame.** `fatture_ricevute_fic` aveva
una colonna `spesa_id`: **una fattura, una spesa**. E il quadro «Associa una
fattura» mostra apposta solo le fatture *libere*, per non staccarne una da
dove sta. Messe insieme, le due cose fanno questo: attaccata la fattura alla
prima rata, **la seconda non poteva più riceverla** — quell'uscita sarebbe
rimasta «da associare» per sempre, senza nessun modo di chiuderla. Il
commento nel codice lo diceva già («la fattura si attacca a UNA spesa —
`spesa_id` ne tiene una»), come un limite da conoscere invece che da togliere.

**IL LEGAME SI SPOSTA SULLA SPESA** (`spese.fattura_fic_id`), che è la parte
«molte»: una fattura, tante spese quante sono le rate. Da lì la **copertura si
calcola** — `coperturaFattura(fattura, spese)`, pura ed esportata: somma dei
totali delle spese legate contro il totale della fattura, con `resta`,
`completa`, `iniziata` ed `eccede`.

**Non si tiene in una colonna, ed è la decisione di fondo.** Un numero
riassuntivo può contraddire le righe che dovrebbe riassumere, e il giorno in
cui lo fa non si sa più a quale dei due credere. `documento_fornitore` ha
`importo_allocato` proprio per questo mestiere e lo si aggiorna a mano in sei
punti: qui no.

Cosa cambia nei quattro posti che leggevano quel legame:

| | prima | adesso |
|---|---|---|
| Prima nota, riga pagata | «Riconciliata» o «da associare» | «Riconciliata · una rata: della fattura resta € X» |
| «Associa una fattura» | solo le fatture **libere** | quelle **non coperte per intero**, col piano rate di FIC e quanto resta |
| Registro documenti | «Importata» | «Importata in 2 rate», oppure «Coperta 910,05 di 1.820,09» |
| Segnalatore «Spese da importare» | senza spesa | non ancora coperta per intero |

Quattro decisioni, e ognuna è un modo di sbagliare:

- **il verde «importo esatto» ora confronta quello che RESTA**, non il totale.
  Su una fattura intonsa è lo stesso numero, quindi la segnalazione di prima
  resta vera; su una a rate diventa utile per la prima volta — è lei a dire
  che quei 910,04 sono la rata che manca.
- **il legame si scrive su TUTTE le spese della riga**, non sulla prima. Un
  bonifico solo che paga due spese è una riga sola: attaccando la fattura a
  una delle due, l'altra resterebbe senza, e il giorno in cui quel gruppo si
  scioglie nessuno saprebbe più quale fattura la giustificava.
- **coperta più del dovuto si segnala e non si vieta** («Coperta più del
  dovuto», e una domanda prima di scrivere). Vuol dire che una delle spese
  collegate appartiene a un'altra fattura, e quale lo sa una persona.
- **«Errore, non pagata» stacca la fattura nella STESSA scrittura della
  spesa.** Erano due richieste: la seconda poteva non partire, e lasciava una
  spesa da pagare con la sua fattura ancora addosso.

**Nessun importo si muove**: questo legame non è contabilità, dice solo quale
documento giustifica un'uscita dal conto. Al 19/11/2026 le fatture ricevute
sono **835 e quelle legate a una spesa 6**.

Migrazioni **due, e l'ordine conta**: `20261119160000` aggiunge la colonna e
travasa i 6 legami; `20261119161000` **toglie**
`fatture_ricevute_fic.spesa_id` e si applica **dopo la pubblicazione** —
finché in giro ci sono schede aperte col bundle di prima, quelle scrivono
ancora là, e togliendola il loro tasto risponderebbe un errore. Tutte e due
applicate il 19/11/2026, la seconda dopo aver verificato lo sha servito e che
non fosse rimasto **nessun** legame scritto soltanto di là (il controllo è
scritto nel file). I 6 legami sono intatti, la colonna vecchia non c'è più:
due dichiarazioni dello stesso fatto, un giorno, si contraddicono.

Prove in `prove/fattura-a-rate.test.jsx` (16), sui numeri veri della 771 e
della 846: il conto e i suoi bordi (i centesimi, la fattura di un altro, la
copertura eccedente), il quadro montato — una fattura mezza coperta che
compare e dice quanto resta col piano rate, una coperta per intero che **non**
compare, il tasto premuto che scrive su tutte e due le spese della riga, e lo
zero righe che lo dice. E la guardia che dura: **nessun punto dell'app legge
più `f.spesa_id`**, verificata rossa rimettendo il filtro vecchio.

### La raccolta del materiale, a tutta pagina (30/10/2026)

In Logistica → Spedizioni corsi, in alto a destra nella scheda di
allestimento di un'edizione, c'è **«Prepara»**: apre a tutta pagina la
lista di **tutto** quello che serve a quell'edizione, prodotto per
prodotto, con le quantità già sommate («7 Aghi 1RL», «3 Dermografo
Horus»), perché chi prepara passa fra gli scaffali una volta sola prima
di comporre le scatole. La lista la compone `listaRaccoltaMateriale`
dalla stessa fotografia del pacco di `componiSpedizione`: le distinte
dei kit per iscritti e di riserva, i dermografi comprati a parte e di
riserva (quelli dentro un kit stanno già nella sua distinta), gli
accessori didattica, gli extra, la merce da vendere, le consulenze. Un
prodotto che arriva da più strade ha una riga sola e dice da dove.

Si spunta col dito o col mouse: la riga diventa verde e la spunta si
salva in `logistica_kit_edizioni.checklist` (chiave → chi e quando), così
si riprende da dove si era e un altro turno vede cosa è già stato preso.
L'ordine delle righe non cambia mentre si spunta. È una lista di
raccolta, non un movimento: il magazzino scende come prima, a «Materiale
preparato». Prove in `prove/raccolta-materiale.test.jsx`.

### Il controllo di sicurezza del 31/10/2026, e cosa ha chiuso

Advisor di Supabase, policy, funzioni pubbliche e quattro revisioni del
codice (CRM, modulo pubblico, POS e logistica, contabilità ed eventi).
**Fatto, una correzione alla volta:**

- **Viste aperte agli anonimi.** `v_consensi_allievi` dava a chiunque
  avesse la chiave pubblicabile 273 righe con nome, cognome ed email;
  `v_prezzi_listini` costi e margini; `v_punti_master(_righe)` i punti di
  ogni master. Ora `security_invoker` e niente SELECT ad `anon`, anche
  sulle altre quattro viste del gruppo. Dall'esterno 401.
- **`recesso_registra` e `modulo_riaperto` solo `service_role`.** Il
  commento di `modulo-recesso` lo prometteva, ma sul database vivo `anon`
  aveva EXECUTE: con il gettone del recesso si scioglieva il contratto
  senza ricevuta né avvisi. **Lezione: i grant di default di Supabase su
  `public` danno EXECUTE ad `anon`; una funzione riservata va revocata
  esplicitamente, e la migrazione che lo dichiara non basta, va letto
  `pg_proc.proacl` sul database vivo.**
- **`modulo-ricevuto`: `prova` e `soloPdf` solo con sessione di staff.**
  Con il gettone del modulo la prova restituiva la mail intera, link di
  recesso compreso, cioè il gettone di un altro diritto.
- **`modulo_salva`**: i file devono stare nella cartella del gettone e non
  contenere `..` (prima si poteva indicare il documento di un'altra
  iscrizione); i documenti obbligatori si controllano anche sul server.
  **Il contratto firmato lo compone il server** (31/10/2026, richiesta del
  titolare): vedi il paragrafo qui sotto.
- La pagina del modulo chiudeva su **qualunque** `motivo` del rifiuto
  («Iscrizione già confermata» al posto del modulo, anche per una taglia
  mancante): ora chiudono solo `gia_inviato` e `confermato`.

- **Funzioni di servizio chiuse agli anonimi** (31/10/2026, migrazione
  `20261031150000`). Lette le definizioni: `recupera_vendite_qr_in_ritardo`
  e `riprova_vendite_pos_in_attesa` *registravano vendite*,
  `controlla_saldi_magazzino` scriveva saldi, `fic_avvia_sync` e
  `sincronizza_*` chiamavano le edge function con la chiave di servizio del
  vault. Le usa solo pg_cron (come postgres): revocate a `public`, `anon` e
  `authenticated`. `registra_vendita_pos`, `registra_vendita_da_pagamento`,
  `apri_confezione`, `aggiorna_quote_coordinatore`, `identita_da_accesso`:
  via `anon`, restano a `authenticated` (le usa l'app).

- **Upload anonimi con un tetto** (31/10/2026, migrazione `20261031160000`).
  `consensi-documenti` non aveva limiti: ora 5 MB e solo immagini, e un
  anonimo scrive solo in `<uuid>/(fronte|retro|firma).(jpg|png|webp)`.
  `moduli-iscrizione` aveva peso e tipi ma non il percorso: ora l'anonimo
  scrive solo in `<gettone>/<nome>-<n>.<est>` di un modulo **non ancora
  tornato** (`modulo_cartella_valida`, security definer). Lo staff resta
  libero (carica anche in `_azienda/` e i PDF). Provato in transazione
  annullata: gettone falso, `..` e nomi storti rifiutati; i percorsi veri passano.

- **`leggi-documento` ha un tetto** (31/10/2026): 8 tentativi all'ora e 25 in
  tutto per modulo, contati prima di chiamare il modello (chiave `limite` in
  `iscritti.documento_letto`); oltre, 429 e il modulo si invia comunque.
- **`modulo_vista` serve solo le chiavi di un elenco** (31/10/2026, migrazione
  `20261031170000`). Leggeva da `iscritti` la colonna nominata da ogni riga di
  `modulo_iscrizione_campi`: da Setting si poteva accendere `quota_venditore`,
  `quota_speciale`, `accordi_commerciali` o `note` e finivano nel JSON
  dell'allieva. Ora quelle quattro (e qualunque chiave fuori elenco) si
  saltano anche se la riga e' accesa. **Una chiave nuova del modulo va
  aggiunta all'elenco `consentiti` della funzione**, altrimenti non compare.
  Impronta del risultato su 273 moduli identica prima e dopo.

- **Campagne CRM: quattro difetti chiusi** (31/10/2026, migrazione
  `20261031180000`, funzioni `crm-campagna-invia` ed `email-eventi`
  ripubblicate). (1) **Doppi invii**: il lotto si prende con
  `crm_campagna_prendi_lotto` (`for update skip locked`, righe in
  `in_spedizione`; quelle ferme da 15 minuti tornano in coda) e il batch
  porta una `Idempotency-Key` di Resend; la pagina aspetta se un'altra
  chiamata sta spedendo (`attesa`). (2) **429 e 5xx di Resend non segnano
  piu' `fallita`**: le righe tornano in coda, la funzione risponde
  `temporaneo` con `riprova_tra` e la pagina riprova (cinque volte di fila,
  poi si ferma e si riprende da Campagne). Solo i rifiuti definitivi (4xx)
  segnano `fallita`. (3) **Riattiva/Disiscrivi dallo staff agiscono per
  email** (`crm_disiscrizione_staff`), come la disiscrizione dal link, e
  riattivare chi si era disiscritto da solo chiede una conferma che lo dice.
  (4) **La pagina `?disiscrizione=` non disiscrive piu' all'apertura**:
  serve il tasto «Sì, disiscrivimi», perche' antivirus e programmi di posta
  aprono i link da soli; il tasto «Disiscriviti» di Gmail/Mail (POST a
  `crm-disiscrivi`) non cambia. Inoltre `email-eventi` fa avanzare lo stato
  di un destinatario solo in avanti (inviata < consegnata < aperta <
  rimbalzata < segnalata): un avviso in ritardo non lo riporta indietro.

- **Lo stock si muove nel database, tutto o niente** (31/10/2026, migrazioni
  `20261031190000` e `20261031200000`). `stock_muovi(righe, origine, nota,
  riferimento, utente)` blocca i prodotti in ordine di id, rifiuta l'INTERO
  blocco se uno solo scenderebbe sotto zero (nessuna scrittura), applica
  `quantita + delta` nel database e scrive i movimenti nella stessa
  transazione (nota e riferimento possono stare anche sulla singola riga).
  `muoviStockInBlocco` (in `stock.js`) la chiama e riallinea WooCommerce
  DOPO il commit (prima si scriveva sul sito e poi nel database: deciso dal
  titolare che fa fede l'app); `muoviStock` e' il caso di un prodotto solo.
  Convertiti a un blocco: cancellazione vendita (se poi `vendita_cestina`
  fallisce i pezzi si ritolgono), ripristino dal cestino (il magazzino prima,
  la vendita poi; se la vendita non torna si rimette), scarico kit
  (rientri e scarichi insieme), rientro del kit, ripristino dichiarato dalla
  master, inventario di fine corso e suo annullo, rientro dei bundle. **Il
  database non ha il tetto della soglia di riordino**: quella resta un
  controllo dell'app (`preparaScarichi`). Prove in `prove/stock-in-blocco.test.js`
  e `prove/cestino-vendite.test.jsx`.

- **Resi, annullamenti e cambi si compensano** (31/10/2026). La riga
  negativa che li registra (`tipo_movimento` reso / annullamento / cambio)
  ora EREDITA dalla vendita originale corso, evento, metodo di pagamento e
  `richiede_fattura` (`datiEreditatiDallaVendita`). Prima restava senza, e
  busta, cassa, conto eventi e IVA continuavano a contare la vendita
  annullata. **Regola del titolare: i soldi di una busta gia' chiusa non si
  toccano e la contabilita' non si riapre.** Se l'originale sta gia' in una
  busta chiusa (`busta_numero` valorizzato, contanti, con corso) la riga
  negativa porta `busta_numero = FUORI_BUSTA` (0): non entra in nessuna busta
  ne' appendice e la Cassa contanti la conta come uscita («Resi e
  annullamenti rimborsati in contanti») nel giorno in cui si fa. Con la busta
  ancora aperta (o la vendita nell'appendice aperta) le due righe si
  compensano dentro la busta. Statisticamente, conto eventi, vendite del
  corso e IVA trimestrale la contano sempre. «Fatture da emettere» non
  prende resi e cambi e salta le vendite annullate; la prima nota mostra le
  righe negative. Il cambio conta come differenza. Non c'e' ancora nulla in
  produzione: oggi nessun reso, annullo o cambio in archivio. Prove in
  `prove/storni-vendite.test.js` e `prove/cassa-contanti-per-mese.test.jsx`.

- **Quota venditore nello Scadenzario passivo: una voce per persona**
  (31/10/2026). La parte a bonifico non e' piu' una voce di classe («Quota
  venditore — Katia, Gina») ma una per venditore, «Quota venditore — Katia»,
  con la sua cifra e la chiave `venditore_<classe>_<NOME>`; una spesa
  salvata con la vecchia chiave `venditore_<classe>` vale per tutti (in
  archivio non ce n'era nessuna). **Decisione del titolare sul resto:** la
  quota venditore non cambia dopo «Disponi pagamenti», perche' la classe si
  chiude prima del corso e nessuna quota viene aggiunta o scende dopo —
  quindi il «pagato per classe» di Disponi (una spesa aggregata con i nomi
  nella nota) non e' un difetto da correggere. Prove in
  `prove/quota-venditore-nello-scadenziario.test.js`.

- **Allegati riservati: link a scadenza e secchi privati** (31/10/2026,
  migrazione `20261031210000`). `allegati-iscritti` (moduli cartacei,
  schermate di bonifici e acconti, biglietti di viaggio), `master-documenti`,
  `venditori-documenti` e `leve-assistenti-documenti` sono ora PRIVATI.
  `AllegatoLink` e `scaricaBytesStorage` non costruiscono piu' un indirizzo
  pubblico: `src/file/allegati.js` (`apriAllegato`, `urlAllegato`,
  `scaricaBytes`) chiede un link che vale un'ora e apre la finestra subito,
  nel gesto. Un secchio nuovo con dati riservati si aggiunge a
  `BUCKET_RISERVATI`. **La pagina pubblica dei biglietti
  (`?biglietti=corso/sede/data`) e' stata TOLTA**: il link era indovinabile
  (nome del corso, della sede e data) e restituiva i percorsi dei biglietti;
  le master li leggono dalla Dashboard (`biglietti_vista` revocata a tutti, e **eliminata il 04/12/2026**).
  **Restano pubblici**, perche' senza dati personali: shop-immagini,
  locandine-corsi, loghi-*, diploma-*, intestazione-societa, sfondi-app,
  stampe-packaging, master-foto, venditori-foto, leve-assistenti-foto.
  **Anche `spese-allegati`** (78 fatture dei fornitori) e' privato: le nuove
  spese salvano il percorso, le 66 righe vecchie tengono l'URL pubblico intero
  e `percorsoDaValore` lo legge lo stesso (dati non toccati). Prove in
  `prove/allegati-riservati.test.jsx`.

- **Punti minori chiusi** (01/11/2026, migrazione `20261101170000`).
  `search_path` fisso (`public, extensions, pg_temp`) sulle 13 funzioni che non
  lo avevano (`gettone_sicuro` usa `gen_random_bytes`, che sta in `extensions`);
  quattro indici doppi di `crm_contatti` tolti (restano quelli col nome nudo; la
  vecchia migrazione del 30/10 li ricreerebbe con `if not exists`, quindi non
  rieseguirla); revocato EXECUTE ad `anon` e `authenticated` sulle due funzioni
  trigger `movimenti_banca_spesa_cancellata` e `riapri_impegno_se_spesa_cancellata`.
  Le 12 policy doppie (tre tabelle del magazzino con «accesso interno» e
  «accesso staff» identiche) sono state fuse in una (`20261101180000`, rollback
  scritto nel file).
  **Restano, voluti o da decidere:** 128 chiavi esterne senza indice, `pg_net` in
  `public` (spostarlo puo' rompere i cron), password compromesse spente in Auth
  (impostazione del pannello Supabase).

**Ancora aperto**: nulla di questo elenco (restano i punti minori: `search_path` su 14 funzioni, indici su chiavi esterne, indici duplicati su `crm_contatti`).

### Il testo del contratto sta nel database, e il server lo congela (31/10/2026)

`modulo_iscrizione_testi` era vuota: regolamento, caselle dei consensi e
intestazione vivevano solo nel codice (`src/iscrizione/contenuto.js`) e
`modulo_salva` archiviava come «contratto firmato» il testo che mandava il
browser, quindi con un gettone si poteva far registrare un regolamento
alterato. Ora le tre righe (`intro`, `regolamento`, `consensi`) sono nel
database, **identiche al codice parola per parola** (impronte md5 dei
valori uguali nei due posti, verificate), e `modulo_salva` compone
`iscritti.contratto_firmato` da lì: dal browser prende solo l'elenco delle
caselle che l'allieva ha visto (l'avvio immediato compare solo a ridosso
del corso). Il contratto salvato dice `origine: 'server'` e
`uguale_a_quello_mostrato`, che è falso se il testo è stato corretto o
alterato mentre lei compilava. Se una riga mancasse si ricade sul testo
del client (`origine: 'client'`): meglio un modulo firmato che bloccato.

**Resta modificabile da app a piacimento**, come prima: Setting → Modulo
di iscrizione → Il contratto scrive in quella tabella e il prossimo modulo
firmato congela il testo nuovo; chi ha già firmato tiene il suo (`coalesce`).
Ogni correzione archivia da sola la versione precedente in
`modulo_iscrizione_testi_archivio` (trigger `modulo_testi_archivia`). **«Rimetti
com'era» non cancella più la riga: la riscrive con il testo di partenza**,
altrimenti il server non avrebbe l'originale. Le righe con `aggiornato_da`
che inizia per «testo di partenza» si leggono come «mai corretto». Il codice
resta come rete per far vedere la pagina se la query fallisce, ma non è più
quello che si firma. Prove in `prove/testi-contratto.test.js`.

### «Listini rivenditori»: il programma a livelli (18/11/2026)

Il titolare, con una specifica scritta: una nuova area in Magazzino/Shop
che gestisca «il listino a livelli per i rivenditori, il calcolo degli
sconti in base al costo d'acquisto, la qualifica dei rivenditori e il
regolamento commerciale». Cinque livelli, cinque pagine, due PDF.

**Il conto, e le tre verifiche che tornano al centesimo.** Dal costo
d'acquisto si ricava quanto sconto si può cedere senza scendere sotto
`costo × (1 + ricarico minimo)` — nato a 30%, **portato a 67% il
18/11/2026**, vedi più sotto — limitato al 50%; i cinque livelli se ne
prendono un quinto per volta.

| | netto | cedibile | Partner | Premium | Distributor |
|---|---|---|---|---|---|
| Arizona (44,90 · costo 10) | 36,80 | 64,7% → **50%** | 33,12 | 22,08 | **18,40** |
| Kit laminazione ciglia (234,90) | 192,54 | **33,6%** | 179,60 | 140,79 | 127,85 |
| Ago 5 Magnum (35,00, costo vuoto) | 28,69 | 50% | 25,82 | 17,21 | 14,35 |

(La tabella è la verifica del primo giorno, a ricarico 30: col 67 di oggi
Arizona non si muove — comanda il tetto — mentre il kit passa a 14,7%.)

I due numeri che la specifica dava per buoni — i cinque prezzi di Arizona
e il 33,6% del kit — escono identici dal database. Il costo del kit
(98,34) **non è scritto da nessuna parte**: è la somma della sua distinta,
e per questo la vista si appoggia a `v_prezzi_listini`, che quella somma
la fa già.

**Il conto sta in SQL, e non è un gusto.** `listino_cedibile` e
`listino_prezzo_livello` sono due funzioni immutabili; la vista
`v_listino_rivenditori` le usa per chi amministra, la funzione
`listino_rivenditori_export()` per il file da consegnare. Il motivo è il
punto 6 della specifica — «il listino e l'export per i rivenditori non
devono mai ricevere costi e margini dal server» — e se il prezzo lo
calcolasse il browser il costo dovrebbe uscire per forza. **Conseguenza
voluta:** correggendo un prezzo si salva e si rilegge, invece di
ricalcolare una seconda volta in pagina. Un secondo conto in JavaScript
sarebbe la duplicazione che questo progetto ha già pagato due volte (il
POS del 7/11, la cache del 2/11).

**Quello che la RLS NON può fare oggi, detto per intero.** La specifica
chiede costi e margini «visibili solo agli admin, protetti dalle RLS».
Oggi non è esprimibile: l'account Supabase è uno per tutto lo staff
(§ 4), quindi nel gettone non c'è niente da cui dedurre chi amministra, e
una policy che dicesse «solo admin» sarebbe teatro. Quello che **è** vero
già adesso: l'export è una funzione `security definer` che costo, margine
e cedibile in euro non li restituisce — non li nasconde, non li manda — e
il giorno in cui i ruoli passeranno dal JWT è la sola cosa da concedere a
un rivenditore. Una prova legge il corpo della funzione e pretende che
quelle parole non ci siano.

**Tre decisioni di fondo.**

- **La scala nuova si AFFIANCA, non sostituisce.**
  `v_prezzi_listini.sconto_max_pct` non serve solo al listino: decide i
  **punti delle master** (netto × sconto × 2) e la loro **provvigione**
  (sconto ÷ 3). Rifarlo con la formula nuova avrebbe spostato i punti di
  tutte le master senza che nessuno lo chieda. `v_prezzi_listini` non è
  stata toccata di una riga, e «Prezzi e listini» dice quello che diceva
  ieri — su Arizona 25,21, mentre il programma nuovo dice 18,40 al
  Distributor. **Resta da decidere** se quella colonna va rinominata o
  ritirata: oggi mostra un prezzo rivenditore che nessun rivenditore avrà.
- **L'IVA è quella del prodotto, non 1,22 fisso.** La specifica dice
  «netto = pubblico / 1,22», ma due prodotti sono a IVA 0 (Consulenza
  Bianca e Consulenza Rossa): dividerli per 1,22 direbbe 114,75 invece di
  140,00, venticinque euro di errore su una riga che nessuno metterebbe in
  dubbio. Si usa `aliquota_iva` di ciascuno, e sui 202 al 22% il risultato
  è identico.
- **Si tronca, non si arrotonda.** Il cedibile si taglia al terzo decimale
  per difetto, perché la regola del titolare è che il prezzo non scenda
  **mai** sotto costo × (1 + ricarico): arrotondando per eccesso lo sconto
  cresce di mezzo millesimo e quel pavimento si sfonda.

**La tabella dei riassortimenti non esiste come tabella.** Le sei fasce
della specifica (da 500 → 50%, 400-499,99 → 40%, …) si ricavano dai
cinque `riassortimento_minimo_eur` dei livelli: un ordine da 450 € prende
il tetto del livello più alto il cui minimo ci sta dentro — Premium, 40% —
e la riga «400-499,99» dice infatti 10/20/30/40/40. Tutte e sei tornano da
quei cinque numeri, quindi una tabella in più sarebbe la stessa regola
scritta due volte. Lo stesso per la **revisione annuale**: le sue cinque
fasce sono le soglie di mantenimento, lette da lì.

**Il registro delle modifiche lo scrive un TRIGGER, non la pagina.** Il
prezzo di un prodotto si cambia anche dalla scheda in Gestione magazzino,
dall'elenco a righe e dal sito: un registro scritto dal listino avrebbe
raccontato solo le modifiche fatte dal listino. Il nome di chi ha premuto
arriva da `app.operatore`, che `listino_scrivi_prezzo` imposta per la
durata della transazione; una modifica che arriva da un'altra strada resta
registrata con scritto **«non registrato»** — meglio una riga senza nome
che nessuna riga. Provati tutti e due i casi sul database vero, in
transazione annullata.

**Le soglie si cambiano dalla pagina, senza pubblicare niente** — è il
senso di «tieni soglie e percentuali in una tabella di configurazione
modificabile dall'admin»: il ricarico minimo in testa al listino, e
sotto la spunta dei livelli il pannello «Le soglie dei livelli» con
ingresso, acquisti annui e riassortimento minimo di ognuno. Ogni
scrittura passa dal registro col nome di chi l'ha fatta, e il
riassortimento minimo sposta anche la tabella del regolamento, che da
quei numeri si compone.

**La spunta dei livelli vale anche per quello che si vede**, così si
guarda prima quello che verrà esportato. Con **un livello solo** il file
si intitola «Listino rivenditori – livello Premium», porta la colonna
«Sconto applicato» al posto di «Sconto max sul prodotto» — che sarebbe lo
sconto del Distributor — e **non nomina nessun altro livello**: è la
richiesta «per un rivenditore Professional spunto solo Professional e il
file non deve rivelare nulla degli altri». Senza nessuna spunta i due
tasti si spengono e la pagina dice perché. L'ultima scelta si ricorda.

**L'«Excel» è un CSV** con punto e virgola e virgola decimale, come
l'altro export del listino: si apre con un doppio clic. Un vero `.xlsx`
vorrebbe dire una libreria per scrivere uno zip, e questo progetto ha sei
dipendenze per scelta.

**I rivenditori non esistevano come dato.** Nessuna tabella, e nessun
ordine marcato «di un rivenditore»: fra i 1.888 clienti dello shop
rivenditori e clienti finali sono mescolati, e attribuire a un
rivenditore un ordine che non è suo vorrebbe dire fargli salire un
livello che non ha comprato. Quindi `rivenditori` si cura a mano e gli
acquisti validi si scrivono in `rivenditori_ordini` uno per uno. Un
**reso è una riga negativa**, non una riga cancellata: «resi e note di
credito riducono il volume», e un volume che scende senza lasciare
traccia non si spiega a nessuno. **Ambassador è un flag e non un
livello**, senza nessuno sconto in più. La **verifica trimestrale delle
master** (10% → 20%) la fa una persona con esito e note: i criteri — tag
della pagina, due post al mese, prodotti usati in aula — non stanno in
nessun dato che abbiamo, e vale l'**ultima** verifica scritta.

**Il testo del regolamento manca, ed è un segnaposto dichiarato.** La
specifica dice «se non te lo allego, lascia un segnaposto e
chiedimelo»: non è stato allegato. Il PDF esce con tutto quello che si
ricava dalla configurazione — livelli, soglie, come si entra, ciclo,
verifiche, revisione, rientro con l'esempio numerico, riassortimenti,
condizioni generali, master — e **al posto degli articoli un riquadro che
dice che il testo non c'è**, perché un documento che manca di un pezzo non
deve sembrare completo. Scriverlo io vorrebbe dire inventare clausole
contrattuali e farle firmare a qualcuno. In fondo ci sono le righe per
ragione sociale, luogo, data e firma, e **a parte** la doppia firma delle
clausole degli artt. 1341-1342 c.c. — che è un atto distinto, come sul
contratto master. Caricato il testo (`rivenditori_regolamento`, con
versione e data di entrata in vigore), il segnaposto sparisce da sé.

**Cinque prodotti non reggono nessuno sconto**, e la pagina li nomina in
rosso: Brow Wow espositore 10pz, DragonHawk Mast Pro 2, Dynamic BLKOUT
Ink, Mascara Kerafill espositore 10pz, N3 Hydra Finish opaco. Il loro
prezzo al pubblico è **sotto** costo × 1,30, quindi «rivedere prezzo» non
è un avviso tecnico: è una decisione commerciale da prendere. E **un
prodotto senza costo vale il tetto** (50%) con la nota «Costo mancante» —
è la regola scritta nella specifica, ma va saputo: oggi *Ago 5 Magnum
Universale 0.35 Cheyenne* finirebbe in un listino Distributor a 14,35 €
senza che nessuno sappia quanto ci guadagniamo.

**Il file del 15/11 era l'export dell'app, e il confronto lo dimostra.**
Dei 201 prodotti di `new-listino-2026-11-15.xlsx`, **201 su 201 si
riconoscono per nome**, i costi coincidono tutti, e di diverso c'è **una
cifra sola**: *Lame 18 punte U - box 20pz*, 39,89 nel file e 39,90 in
archivio (cambiata dopo l'export). Più un prodotto che in archivio c'è e
nel file no, *DragonHawk Mast Pro 2 - 3RL 0.18 - 20pz*, aggiunto dopo.
Quindi il punto 7 era **una verifica, non un'importazione**: reimportare
quei numeri avrebbe riportato indietro un centesimo e riscritto 201
prezzi che muovono anche il sito, i punti delle master e i margini.

**Un difetto mio, trovato prima di pubblicare, che vale per tutte le
migrazioni future:** `set search_path to 'public, pg_temp'` **fra apici è
UNO schema** con la virgola nel nome, non due. Le due funzioni di calcolo
non se ne accorgevano (non nominano tabelle), ma `listino_scrivi_prezzo`
rispondeva «relation "prodotti_shop" does not exist». Senza apici e con
l'uguale è una lista. Una prova lo inchioda.

Migrazione `20261118100000_listini_rivenditori.sql` (rollback dentro, e
le righe che porterebbero via anagrafica, registro e regolamento sono
marcate ATTENZIONE). Prove in `prove/listini-rivenditori.test.jsx` (60), e i due PDF si
generano per davvero: un carattere fuori WinAnsi o un font non innestato
fa fallire il documento a meta strada, e nessuna prova sulla struttura lo
vedrebbe.

**IL RICARICO MINIMO È PASSATO DA 30 A 67 (18/11/2026).** Il titolare,
davanti al listino: «se una ring lamp la paghiamo 25 euro come è possibile
che un rivenditore la prenda a 28 lasciandoci 3 euro di margine che per una
srl è zero?». Due cose, e la prima ribalta il conto.

**I 25 € erano IVA inclusa, i 28 erano netti.** In anagrafica il costo della
Ring Lamp è 20,49 — il netto — e 20,49 × 1,22 fa 25,00 esatti. Anche il
28,69 del listino Distributor è un netto: al rivenditore si fatturava 35,00
lordi. Il margine non era 3 €, era **8,20**. Quando si discute di un margine
**i due numeri devono stare sulla stessa base**, e il costo d'acquisto in
`prodotti_shop` è sempre il netto.

**Ma «ricarico 30%» non è «margine 30%», e lì l'obiezione era giusta.** 30%
sul costo è **23,1% sul ricavo** (30/130), e cinquanta prodotti su 201 stavano
appoggiati a quel pavimento. Su un ordine Distributor da 500 € — il
riassortimento minimo — sono 115 €, di cui 60-70 se ne vanno fra corriere,
imballo, prelievo, commissioni d'incasso, capitale immobilizzato e rischio
scadenza: restano ~50 € per aver movimentato 500 € di merce e immobilizzato
il magazzino. Deciso dal titolare dopo la misura: **in casa resta il 40% del
ricavo**, che è un ricarico del **67%** sul costo. (I costi di movimentazione
sono una stima: in archivio ci sono 1.050 € di corrieri e le spese partono dal
02/07/2026, quindi un costo per ordine dai libri non si ricava — servirebbe
tracciare il corriere sulla singola spedizione.)

**Alzare il pavimento non è costato niente sul catalogo sano**, ed è il senso
di un pavimento: non si vede dove le cose vanno bene. Sul mix di vendita vero
degli ultimi 12 mesi, prezzato al Distributor, il margine complessivo *sale*.

| | con 30 | con 67 |
|---|---|---|
| margine garantito sul ricavo | 23,1% | **40,0%** |
| prodotti al 50% pieno di sconto | 146 | 128 |
| con sconto fra 30 e 50% | 18 | 21 |
| con sconto fra 15 e 30% | — | 20 |
| con sconto sotto il 15% | — | 13 |
| a 0% («rivedere prezzo») | 5 | **19** |
| margine sul mix venduto | 42,4% | **44,6%** |

Arizona non si muove (18,40 al Distributor): il suo costo è così basso che
comanda il **tetto** del 50%, non il pavimento. La Ring Lamp passa da 28,69 a
**34,26** netti (41,80 lordi), 13,77 € di margine, 40,2%.

**I 19 che escono dal programma non sono un danno del programma.** A prezzo
pieno al pubblico rendono meno del 40% anche vendendoli a un cliente finale:
*Brow Wow espositore 10pz* lo si paga 77,71 e si vende 89,90 — **13,6% su una
vendita al dettaglio**. Sono tre famiglie, e ognuna è una decisione diversa:
i **cinque espositori** (Brow Wow 1,16× il costo, Mascara Kerafill 1,27×,
Excellentia 10pz 1,31×, Hydrafill 10pz 1,33×, Excellentia 8pz 1,43×), dove il
prezzo è già quello dei pezzi singoli meno uno sconto quantità — il margine
è ceduto prima che il rivenditore entri in scena; la **linea laminazione**
(N1 Wave, N2 Fixa, N3 opaco e lucido, Kerafill bio, Shampoo Ciglia, Medical
soap, Pennello), coi prezzi al pubblico fermi mentre i costi salivano; e i
**marchi di terzi** (Cheyenne, DragonHawk, Dynamic Ink, Ago 3 Nano, Batteria
Horus, Kit combo), dove Elitederma è distributrice e non proprietaria — lì
25-30% è normale, ma allora un 50% al rivenditore non si può concedere.

**E i tredici che restano con meno del 15% da cedere vanno guardati**, perché
un 10% non interessa nessun rivenditore: le sette taglie della T-Shirt
(10,3%), **Kit laminazione ciglia** (da 33,6% a **14,7%**), **Kit laminazione
essential** (9,8%), Colla laminazione (6,5%), Optibond (4,0%), 3 slope PEAK
(9,1%), Brow Wow cera gel (10,2%). Sui due kit è il caso più serio — sono
prodotti di punta — e la causa è strutturale: **il costo di un kit è la somma
della sua distinta**, cioè di pezzi già marginati, quindi un kit ha sempre
poco da cedere. Chi vuole dare un kit a un rivenditore deve deciderlo sul
kit, non sul pavimento.

**Nessuna migrazione, ed è esattamente il senso del lavoro del 18/11**: il
ricarico è una riga di `rivenditori_parametri`, si cambia dalla pagina, e il
trigger ha scritto nel registro chi, quando e **30 → 67**. Il seed della
migrazione resta 30, perché le migrazioni sono la storia e lo stato è il
database. **I punti e le provvigioni delle master non si sono mossi di un
centesimo**: controllato che `rivenditori_parametri` lo legge solo
`v_listino_rivenditori`, mentre quei conti stanno su
`v_prezzi_listini.sconto_max_pct`, che non è stata toccata.

**LA LISTA È PER CATEGORIE, E UNA CATEGORIA SI ESCLUDE (18/11/2026).** Il
titolare: «dividi la lista dei prodotti per categorie, con un flag che mi
consenta di escluderne alcune dalla generazione del listino per il
rivenditore». In pagina ogni categoria ha la sua **banda** — come nel PDF —
con dentro la spunta, il nome e quanti prodotti contiene.

Tre decisioni, e ognuna è un modo di sbagliare:

- **La spunta decide che cosa ESCE, non che cosa si vede.** Le righe di una
  categoria esclusa restano in pagina, smorzate e con la pastiglia «fuori
  dal listino»: da qui si correggono prezzo e costo, e nasconderle
  vorrebbe dire non poterle più toccare. È il contrario della spunta dei
  livelli, che invece filtra anche l'anteprima, perché là si tratta di
  colonne e qui di righe da lavorare.
- **Si tiene l'elenco di quelle ESCLUSE, non di quelle incluse.** Una
  categoria nuova nel catalogo entra nel listino da sé, che è quello che
  uno si aspetta; al contrario resterebbe fuori in silenzio. La chiave è
  il **nome** (`blocco` è testo, non un id): una categoria rinominata
  rientra nel listino, ed è il male minore — l'alternativa è che resti
  esclusa per sempre senza comparire in nessun elenco.
- **Il filtro sta in `righeEsportabili`, in un posto solo**, perché da lì
  passano tutte e tre le uscite — il PDF, il foglio e il conteggio che la
  pagina scrive. Tre filtri scritti a parte direbbero tre numeri diversi
  sullo stesso listino. E le categorie si contano sulle righe
  **esportabili**: una fatta di sola merce da banco non si offre da
  escludere, sarebbe una spunta che non fa niente.

La scelta sta in `impostazioni_layout_tabelle`
(`listini_rivenditori_categorie_escluse`), come la spunta dei livelli: si
cambia senza pubblicare niente e si ricorda alla volta dopo. Sopra ai due
tasti la pagina scrive che cosa resta fuori e quanti prodotti avrà il file,
perché chi arriva lì per generare deve leggerlo senza scorrere duecento
righe.

**LA CARTA INTESTATA È UNA SOLA, E IL MARCHIO È IL FILE VERO (18/11/2026).**
Il titolare ha chiesto di prendere «l'intestazione dell'altra generazione
dei listini» e ha mandato il logo. Ora la testata sta in
`src/prezzi/intestazione.js` e la usano **tutti e tre** i documenti: il
listino del 15/11, il listino rivenditori e il regolamento. Sono fogli che
arrivano alla stessa persona nella stessa settimana, e due disegni dello
stesso marchio si scostano al primo ritocco.

Il marchio non è più «ELITEDERMA» disegnato in Times con le lettere
distanziate ma `public/logo-elitederma-testata.png` (652×102, il marchio
orizzontale). Il motivo non è estetico: nel marchio vero la E centrale è il
simbolo ≈, e **nessun font di serie di pdf-lib lo contiene** — il testo
disegnato era un'approssimazione. Il file in `public/logo-elitederma.png`
non è stato toccato: è un altro taglio, e lo usa la schermata d'accesso.

**Il ripiego resta, ed è voluto:** se il file non arriva si scrive il nome
come prima. Un listino senza marchio è meno grave di un listino che non
esce — la stessa regola di `datiSocieta()`. Vale anche per un PNG
illeggibile: `innestaLogo` torna `null` invece di far fallire il documento
a metà strada.

**E tre difetti che si vedevano solo guardando il documento vero**, trovati
generandolo e aprendolo (jsdom non impagina: è la stessa lezione del banco
visivo del 23/10):

- **«EUR 500» invece di «€ 500», ovunque.** `soloWinAnsi` sostituiva il
  simbolo per prudenza, e la prudenza era di troppo: WinAnsi l'euro ce
  l'ha (0x80) e i font di serie lo disegnano — provato. Sul regolamento da
  far firmare ogni soglia diceva «EUR», e le tre lettere in più erano
  anche la causa del difetto qui sotto. Il simbolo è U+20AC, cioè sopra
  0xFF: va **escluso a mano** dal filtro finale, o lo butta via la riga che
  toglie tutto quello che WinAnsi non ha.
- **Le celle della tabella del regolamento sbordavano nella colonna
  accanto**: «ordine singolo € 1.000» finiva sopra gli acquisti annui. Lì
  non c'era nessun taglio. Su un documento che si firma, due colonne
  sovrapposte si leggono come un numero sbagliato.
- **I titoli delle colonne del listino si accavallavano** quando sono
  lunghi: le colonne sono larghe 66 punti e i titoli si scrivono allineati
  a destra, quindi «PREZZO PROFESSIONAL» (85 punti) finiva stampato sopra
  «PREZZO NETTO» — e non si capiva più quale numero stesse sotto quale
  colonna. Adesso `intestazioneACapo` li manda a capo su due righe, misurando
  col font vero, e quello che non ci sta nemmeno così si taglia coi puntini.

Prove nuove in `prove/listini-rivenditori.test.jsx` (76 in tutto): le
categorie escluse su tutte e tre le uscite, la pagina con le bande e la
spunta che scrive davvero, il marchio che finisce **dentro** il PDF
(`/Subtype /Image`) e il listino che esce lo stesso senza, un PNG rotto che
non ferma niente, l'euro che passa il filtro, i titoli che vanno a capo, e
una guardia che pretende che **nessuno dei due listini disegni il nome per
conto suo**: se un giorno torna un `drawText("ELITEDERMA")` lì dentro, sono
di nuovo due carte intestate.

**Resta da fare, e va deciso:** il **testo del regolamento**; i **19 prezzi
al pubblico** che non reggono il 40% (gli espositori, la linea laminazione, i
marchi di terzi) e i **due kit** scesi sotto il 15% di sconto cedibile; se i
marchi di terzi meritano un listino separato con un tetto più basso; se la
colonna «prezzo rivenditore» di «Prezzi e listini» va rinominata o
ritirata, ora che convive con la scala nuova; se le due consulenze a IVA 0
devono stare in un listino per rivenditori (oggi ci sono, col netto
giusto); e il **collegamento fra gli ordini dello shop e un rivenditore**,
che oggi non esiste e che è l'unico modo per far girare ciclo e verifiche
senza scrivere gli acquisti a mano.

**E una cosa che manca nella pagina:** il **tetto di sconto** si cambia solo
in tabella, non c'è un campo accanto al ricarico minimo. Dalla misura del
18/11 si vede che su 128 prodotti su 201 è **lui** a decidere il margine e
non il pavimento, quindi è la leva più importante delle due ed è l'unica
che non si può muovere senza SQL.

### Il listino rivenditore diceva due basi diverse senza dirlo (15/11/2026)

Il titolare: «non mi ricordo più se quando si genera il listino del
rivenditore il suo prezzo è IVA inclusa o IVA esclusa». Misurato sul
dato: **il prezzo rivenditore è il NETTO**
(`prezzo_vendita × (1 − sconto)` in `v_prezzi_listini`), mentre la
colonna «Prezzo al pubblico» stampava il **lordo**.

Due basi diverse sullo stesso foglio, e nessuna delle due scritta. Sul
Dermografo Horus: 600,00 contro 290,16 si legge come uno sconto del
**51,6%**, mentre quello vero sul netto è il **41%**. E in fondo a ogni
pagina c'era scritto «prezzi IVA inclusa», **falso proprio sulla
colonna che il rivenditore guarda**: chi leggeva 290,16 come totale si
vedeva arrivare una fattura da 354,00.

Deciso dal titolare: **quattro colonne pari** — netto e lordo per tutti
e due i prezzi, con il gruppo scritto sopra e `netto`/`lordo` sotto. Il
prezzo al pubblico in grigio, quello del rivenditore in navy col netto
in grassetto, che è la cifra che gli verrà fatturata.

Tre cose decise lì dentro:

- **il lordo si calcola in un posto solo** (`conIva` in
  `src/prezzi/listinoPdf.js`): due conti diversi sullo stesso prezzo
  sono il difetto da cui viene tutta questa correzione;
- **un'aliquota che manca vale 22, non zero.** `Number(null)` fa zero,
  non «non lo so»: senza questa accortezza la colonna del lordo
  ripeterebbe il netto, cioè dichiarerebbe che l'IVA non è dovuta;
- **la nota in fondo si legge dai prodotti stampati**
  (`notaIvaListino`), non da una costante. Oggi i 187 prodotti del
  listino sono tutti al 22% e dirlo in cifra vale più di una formula,
  ma una riga che dicesse «22%» con dentro un prodotto a un'altra
  aliquota mentirebbe su quello.

Prove in `prove/listino-rivenditore.test.js` (8), sui numeri veri dei
due dermografi, compreso lo sconto apparente contro quello vero.

### Gli snippet di WordPress si importano, non si incollano (10/11/2026)

Gli snippet stanno in `wordpress/` come file PHP veri — si leggono, si
correggono, `php -l` li controlla — ma su WordPress si mettono da
**Snippets → Importa**, che vuole un `.json`. Incollarli nell'editor di
Code Snippets, su uno lungo, rovina il testo (gia' pagato). Ora
`node wordpress/genera-json.mjs` scrive `wordpress/json/`: un file per
snippet, pronto da importare.

Tre cose che il generatore fa apposta: il nome e' il **Plugin Name**
dell'intestazione, cioe' il nome con cui quello snippet e' gia'
installato — se non coincide l'importazione ne crea un SECONDO accanto al
vecchio, e due snippet uguali attivi insieme fanno girare lo stesso
codice due volte; il `<?php` iniziale si toglie, perche' Code Snippets lo
mette da se'; e `-ORIGINALE` resta fuori, perche' non e' uno snippet da
installare ma la copia di com'era prima un altro — importarla vorrebbe
dire due motori di sconto sullo stesso carrello.

**E la PURGE di Varnish adesso va al SERVER.** Era mandata a
`home_url('/')`, cioe' all'indirizzo pubblico: usciva su internet,
passava da Cloudflare — che una PURGE non sa cosa sia — e tornava **400**.
Varnish, che sta sulla stessa macchina, non la vedeva nemmeno. E' il
motivo per cui lo svuotamento completo rispondeva «ok» senza cambiare
niente, e per cui le pagine «si sistemavano da sole» dopo qualche ora:
scadevano, non venivano svuotate. Ora si chiama `127.0.0.1` con
l'intestazione `Host` del dominio. **Su quale porta ascolti non si puo'
sapere da qui** (su Cloudways sta davanti ad Apache: 80 o 8080), quindi
si prova in ordine — 80, 8080, l'indirizzo pubblico — ci si ferma alla
prima che risponde, e **quale ha risposto resta scritto nei passi**: senza,
al prossimo guasto si ricomincerebbe a indovinare. Resta il ripiego
pagina-per-pagina se nessuna funziona. **Va importato per valere**: nel
repo e' corretto, sul sito no.

### I contatti del CRM: si torna dov'eravamo, e i titoli ordinano (10/11/2026)

Il titolare: «nei contatti scaricati dal CRM abbiamo messo dei filtri e
poi abbiamo provato ad aprire una mail. Quando abbiamo fatto indietro,
invece di tornare ai contatti con i filtri che avevamo messo, è proprio
uscito». Erano **due** cose, e una sola non bastava.

**«Componi mail» e «Campagne» non cambiano la `view` dell'app**: sono
sotto-viste della pagina Contatti. Quindi l'Indietro in alto — e con esso
il gesto di scorrimento e il tasto fisico di Android — non le vedeva e
tornava alla schermata *prima* dei contatti, saltando la pagina intera.
Rimediato come per il calendario di Gestione corsi e i modali di Setting:
finché una sotto-vista è aperta la pagina registra cosa vuol dire
«indietro» lì dentro (`registraInterceptaIndietro`). Scegliendo i
destinatari di una campagna già aperta, «indietro» è la campagna — lo
stesso posto a cui porta «Torna alla campagna».

**E i filtri vivevano solo nella pagina**, quindi uscire li buttava via:
con «Avanti», o rientrando dal CRM, si ripartiva da 23.757 contatti e
dalla ricerca da rifare. Ora la pagina consegna a chi la monta filtri,
pagina, ordine e scheda aperta (`onStato`) e li riprende da lì
(`statoIniziale`). Due scelte: la memoria sta nel **genitore** e non in
una variabile di modulo — una memoria che nessuno può spegnere, e due
prove della stessa pagina si passerebbero i filtri — ed è un **ref**, non
uno stato: quei valori non disegnano niente, e in uno stato
ridisegnerebbero App a ogni lettera scritta nella ricerca.

**I titoli delle colonne si premono** (chiesto subito dopo: «metti il
titolo delle colonne sull'elenco, cliccando il quale si possono ordinare
per nome, per ordine alfabetico o per data»). Prima l'elenco non aveva
nessuna intestazione: un nome, un luogo e una data senza sapere che erano
colonne. Si ordina per **Nome**, **Dove**, **Richieste** e **Ultimo
contatto**; il gesto è quello delle tabelle del gestionale — crescente,
decrescente, al terzo tocco l'ordine naturale — e si riparte dalla prima
pagina.

**A ordinare è il database** (`crm_cerca_contatti`, migrazione
`20261110140000`): quello che si vede è **una pagina di 50 su 23.757**, e
ordinare le 50 che si vedono vorrebbe dire mettere in fila un campione
scelto con un altro ordine — un elenco che sembra alfabetico e non lo è.
Il nome della colonna non entra mai nella query: entra in un `case` che
restituisce una delle espressioni scritte nella funzione, e qualunque
altra cosa vale l'ordine naturale.

**Si ordina per quello che si legge**, mai per una colonna nascosta, e
sono tre decisioni:

- il **nome** è «nome cognome» (poi `nome_originale`, poi l'email), come
  lo scrive `nomeDi`. L'ordine naturale di prima era per `cognome`:
  alfabetico per il database, disordinato per chi guarda, perché la prima
  parola che si legge è il nome;
- **dove** è comune, o provincia, o regione, o la città scritta in Vetta:
  la stessa scaletta della riga;
- la **data** è quella che la riga mostra: l'ultimo contatto *solo* se la
  persona ha una richiesta con data certa, altrimenti la data della
  vendita, altrimenti niente. Ordinare per `ultimo_contatto_il` metterebbe
  in fila 16.327 persone secondo il 9 marzo 2026 — il giorno del
  caricamento in blocco da Vetta, una data che la pagina non mostra
  apposta. Chi non ha niente da mostrare va in fondo in tutti e due i
  versi.

**Qualifica non si ordina, ed è voluto**: a video si legge l'etichetta
(«Cliente»), nel database il valore di Vetta («CLIENTI»), e i due ordini
alfabetici non coincidono. Tradurre le etichette anche in SQL vorrebbe
dire la stessa tabella scritta in due posti. Per raccogliere i clienti
c'è già il filtro Qualifica, che è lo strumento giusto.

**E in coda all'ordine c'è sempre l'`id`.** Senza un criterio unico due
righe uguali escono in ordine diverso a due letture diverse, e con
`limit/offset` la stessa persona compare in due pagine e un'altra in
nessuna. Succedeva anche prima con «cognome, nome», ma ordinando per
numero di richieste i pari sono migliaia. Prove in
`prove/crm-contatti.test.jsx` (11).

### «Disponibile su ordinazione» non l'avevamo scritta noi (10/11/2026)

Il titolare, davanti alla scheda dell'Espositore del Siero: «puoi
cambiare Disponibile su ordinazione in "Disponibile in 4 giorni"?».

Quella frase è di **WooCommerce**, e compare ogni volta che il prodotto
arriva al sito senza la nostra. Succedeva in due casi, e tutti e due
erano buchi veri: **un bundle** eredita il back order dai componenti, e
se il componente non aveva una frase scritta il bundle partiva con il
vuoto; **un prodotto semplice** manda quella meta solo quando qualcuno
salva la sua scheda, quindi i 20 prodotti ordinabili a scorte zero su cui
nessuno aveva mai premuto Salva erano al sito senza frase. In archivio le
frasi erano quattro su ventiquattro prodotti, e in tre versioni diverse.

Adesso la frase sta in **un posto solo** (`BACKORDER_TESTO_PREDEFINITO` in
`_shared/bundle.js`), la leggono la scheda del gestionale e le due edge
function che scrivono sul sito, e **il vuoto non arriva mai a
WooCommerce**: `messaggioBackorder` ci mette quella predefinita. Il giro
notturno (`woo-riallinea-shop`) la scrive anche sui prodotti semplici che
hanno il back order acceso — solo su quelli: sugli altri quella meta non
la guarda nessuno, e una scrittura inutile è solo un rischio.

**Pubblicate e allineate il 10/11/2026** (`woo-gestisci-prodotto` v31,
`woo-riallinea-shop` v25; un giro completo ha scritto 183 giacenze,
`falliti: []` per la prima volta). **E la frase ancora non si vede**, per
una ragione che non e' nostra: lo snippet
`wordpress/elitederma-backorder-messaggio.php` **non e' mai stato
installato** sul sito, quindi WooCommerce mette la sua. Verificato sulla
pagina dell'Espositore del Siero chiesta con un parametro in coda (che
aggira la cache): classe `available-on-backorder` e non
`elitederma-backorder`. Il `.json` da importare sta in
`wordpress/json/elitederma-backorder-messaggio.json`. E restano **quattro prodotti
con una frase propria** («Disponibile in circa 4 giorni», «…lavorativi»):
scritte a mano, non si toccano da sé — per allinearle si svuota il campo
sulla scheda, e vale la predefinita.

### Da cellulare la scheda di un corso si legge in verticale (10/11/2026)

Il titolare: «da cellulare in operativo corsi fai in modo che tutti i dati
di ciascun corso si leggano nella scheda in verticale senza scorrere
lateralmente».

La fascia degli incarichi aveva **nove colonne a misura fissa** — 86, 150,
26, 44, …, 186, 96 — circa novecento pixel, piu' i duecento del pannello
di sinistra. Su un telefono da trecentonovanta quella fascia scorreva di
lato **dentro** una pagina che scorre in su e in giu': hotel, camera e
note hotel non erano scomodi, erano **invisibili** — una striscia che
scorre dentro qualcosa che scorre non dice di poter essere trascinata.

Adesso, sotto i 700 px (`useIsMobile`), la scheda e' una colonna sola:

- il pannello di sinistra — data, corso, citta', sede — **sta sopra**
  invece che a fianco, e il filo che lo divide dagli incarichi cambia
  lato con lui;
- **ogni dato prende una riga sua con la sua etichetta sopra** (Nome,
  Nota, Viaggio, Hotel, Camera, Note hotel). «Avvisata» e il tasto che
  aggiunge o toglie la riga stanno in cima accanto alla pastiglia del
  ruolo, che e' quello che si guarda per primo;
- **le intestazioni della fascia si spengono**: servono a dire a cosa
  corrisponde una colonna, e senza colonne sono una fila di parole da
  scorrere;
- il **nome del corso resta grande e va a capo**. Il corpo calcolato
  (`corpoNome`) esiste per far stare il nome nei duecento pixel del
  pannello: sul telefono il pannello e' largo quanto la scheda, e
  rimpicciolire un nome che ha tutta la larghezza lo rende illeggibile
  per niente;
- la finestrella **«Aggiungi docente» si apre verso dentro**: il «+» sta
  all'estremita' destra della riga, e aperta a sinistra del tasto quella
  finestra da 220 px finirebbe oltre il bordo;
- «Carico assegnazioni master» passa da **quattro colonne a due**: a 1fr
  non scorreva niente, ma ogni nome finiva nei puntini.

**Le colonne fisse restano sul computer**, ed e' l'altra meta' del
lavoro: «niente scorrimento» si otterrebbe anche buttando via la tabella
di chi lavora al monitor, dove quelle nove colonne sono il motivo per cui
tre righe si confrontano a colpo d'occhio.

Prove in `prove/operativo-corsi-da-cellulare.test.jsx` (3). Guardano la
**causa** e non l'effetto: jsdom non impagina, quindi la larghezza vera
non si misura — si controlla che a 390 px non esistano piu' ne'
`overflow-x: auto` ne' la colonna da `186px`, che ogni etichetta ci sia,
e che a 1400 px la griglia e le intestazioni siano ancora al loro posto.
Il **pollice su un telefono vero** resta l'unica prova del resto.

### La sede occasionale anche su una classe già a calendario (11/11/2026)

Seguito del punto qui sotto, e la **diagnosi giusta era un'altra**. Il
titolare chiedeva «cliccando sugli hotel» di poter scegliere fra
registrato e occasionale; il tasto che premeva era invece quello della
**sede**: «clicco su gestisci, si apre una finestra che si chiama
gestisci sede e dalla tendina ci sono solo le sedi registrate». Aveva
ragione — e la prima correzione, fatta sull'alloggio, era nel posto
sbagliato.

**La lezione, che vale oltre questo caso:** quando qualcuno dice «non
posso fare X», prima di correggere si fa dire **quale tasto preme**. Due
celle accanto — Sede e Hotel — e l'una scambiata per l'altra sono una
pubblicazione buttata. Qui è costata un giro intero.

**Com'era**: la sede occasionale si poteva scrivere **solo creando il
corso**. Una classe già a calendario che si spostava in uno studio non
registrato non aveva dove dirlo: «Gestisci sede» offriva la sola tendina
delle sedi della città. Adesso ha le due strade della creazione corso —
**Sede registrata** e **Sede occasionale** — con la stessa forma (due
tasti alti 44, mezza finestra). Salvando nasce una riga di `location`
marcata `solo_edizione` / `occasionale`, come fa `creaDataCorso`, e se la
riga del corso non si scrive la sede appena nata si porta via.

Tre cose decise lì dentro, e ognuna è un modo di sbagliare:

- **La città non si scrive, si vede.** Resta quella del calendario: da
  lei dipendono le statistiche per zona e quello che le allieve hanno
  letto iscrivendosi. La sede di questa volta nasce in quella città, e
  per spostare un corso altrove si rifà la data. La regione si ricava
  dalla città e si chiede solo quando non si sa.
- **La fotografia sulla classe si riscrive.** `corsi_date` tiene città,
  regione, indirizzo e telefono di dov'è stato *questo* corso, e quei
  campi **vincono** sulla riga della sede: li legge la mail di conferma
  dell'allieva. Scrivere il solo `location_id` avrebbe mandato la classe
  in un posto e l'indirizzo dell'altro per mail. Vale anche per il
  cambio fra due sedi **registrate**, che prima non lo faceva: oggi le
  due cose coincidono su tutte e 115 le classi in archivio (controllato
  prima di toccare) e devono continuare a coincidere.
- **La tariffa della sede di prima non segue su un altro posto.** Questa
  finestra riempie da sé il costo a giorno con la tariffa generale della
  sede: passando a una sede occasionale quelle cifre sono di un posto in
  cui non si va, e salvate diventano un costo di classe falso — che
  nessuno mette in dubbio, perché l'ha scritto l'app. Si svuotano solo
  se sono ancora *quelle della sede* (cioè non le ha trattate nessuno) e
  tornano se si torna sulla strada di prima. Per lo stesso motivo il
  **listino** della sede di prima non vale su una sede occasionale.

E dopo il salvataggio si rilegge anche `location`: una sede nata adesso
che l'elenco in memoria non conosce farebbe tornare la cella a dire
«Gestisci» su un corso che una sede ce l'ha.

Prove in `prove/sede-occasionale-da-gestisci.test.jsx` (7), con la
finestra montata: le due strade, la sede che nasce nella città della
classe, la fotografia riscritta (anche cambiando fra due sedi
registrate), nessuna casella per la città, il nome obbligatorio, e la
tariffa che si svuota e torna.

### L'alloggio di un corso si scegli, e si vede che si scegli (11/11/2026)

Il titolare: «in operativo corsi, quando per un corso non è stato
assegnato l'hotel, come succede per le sedi, che si può scegliere sede
occasionale o sede già registrata, deve accadere la stessa cosa
cliccando sugli hotel, che devi poter scegliere o un hotel alloggio di
quelli registrati o inserire alloggio occasionale».

**Le due strade c'erano, dal 28/10** (vedi «L'alloggio provvisorio in
Operativo corsi»), e sono anche in produzione — controllato nel bundle
servito, non nel repo. Quindi qui non c'era niente da costruire: c'era
da **farle trovare**, ed è la stessa famiglia del «POS fisico» del
7/11 e dell'«Importa pacchetto» del 9/11 — **una scelta annidata la
trova solo chi sa già che esiste.**

Due cose non si vedevano:

- **la cella diceva «Gestisci»**, che è una parola che non promette
  niente: non dice che lì dentro si scegli un hotel, e meno ancora che
  si può scriverne uno nuovo. Adesso un corso senza alloggio dice
  **«Scegli alloggio»**, in rosso come la sede che manca, e il
  suggerimento nomina tutte e due le strade — sul computer è dove si
  guarda prima di premere. Il tasto è scritto in **un posto solo**
  (`cellaAlloggio`): era lo stesso tasto copiato due volte, per la
  master e per i docenti extra;
- **dentro la finestra erano due pastiglie da 12,5 px** appoggiate
  sopra la tendina degli hotel: chi apriva leggeva per prima la tendina
  e dava per scontato che fosse l'unica via. Adesso hanno la forma che
  hanno nella creazione corso — due tasti alti 44, mezza finestra
  ognuno, prima di tutto il resto — perché sono la prima scelta da
  fare, non una rifinitura.

**E la riga che spiega compare solo dove serve**: «per questo corso un
alloggio non c'è ancora: scegline uno fra quelli registrati, oppure
scrivi qui l'alloggio di questa volta» si vede soltanto quando
l'alloggio manca. Su una riga già a posto sarebbe una frase che si
impara a saltare, e si porterebbe dietro anche quelle che contano.

**Resta un'asimmetria vera, da decidere:** la sede occasionale si può
scrivere **solo alla creazione** del corso — «Gestisci sede», su una
classe già fatta, non la offre, mentre l'alloggio sì. Nessuno l'ha
chiesta: va ridetta, non indovinata.

Prove in `prove/alloggio-occasionale-da-gestisci.test.jsx` (4): le due
che c'erano sulla creazione dell'hotel occasionale, più la pagina vera
montata — la cella che dice il gesto, il suggerimento che nomina le due
strade, i due tasti alti 44 e non le pastiglie, e la riga di
spiegazione che su un alloggio già scelto non c'è.

### Cancellare si chiede (11/11/2026)

Il titolare: «ogni cancellazione nell'app che sia di prodotto o di
iscritto o eliminazione da una lista di iscritti o di prodotti deve
essere preceduta dall'avviso di "sei sicuro di voler cancellare?"». E,
davanti alla sezione della fiera: «le iscritte della fiera non puoi
poterne cancellare così cliccando "non iscritta" e sparisce».

**Misurato prima di toccare niente**: dei 124 gesti che togliavano
qualcosa, **62 non chiedevano nulla**. Il patto esisteva — 157
`window.confirm` scritti a mano — ma valeva dove qualcuno si era
ricordato di scriverlo, e un patto che vale a memoria non è un patto.

**La domanda sta in un posto solo**, `src/ui/conferma.js`:
`confermaCancellazione(cosa, conseguenza)` e `confermaRimozione(...)`.
Sessantadue frasi scritte a mano sarebbero sessantadue promesse che un
giorno si scostano — una dice «Sei sicuro?», un'altra «Confermi?», e la
terza non dice niente perché chi l'ha aggiunta non sapeva che le altre
esistessero.

**E chi chiama deve dire COSA.** Non «Sei sicuro?» da solo: davanti a un
elenco di venti righe quella frase non dice **quale** riga si è premuta,
e la conferma diventa un tasto da premere a occhi chiusi, cioè una
conferma che non protegge niente. Per questo `rimuovi(rigaId)` nei
pacchetti ha preso un secondo parametro, il nome del prodotto, invece di
chiedere «questo prodotto».

**Togliere e cancellare sono due parole diverse**, e sbagliarla è peggio
che non dirla. L'iscritta della fiera non si cancella: l'iscrizione
resta dov'è, si stacca un'attribuzione. Chiamarla «cancellare» fa
credere a chi legge di distruggere una scheda, e quella persona non
preme più. Quindi `confermaRimozione` dice «togliere», e nel caso della
fiera aggiunge *dove va a finire* («torna fra le iscrizioni di questi
giorni da segnare»).

**Segnare non si chiede.** Nella stessa sezione, «È della fiera»
aggiunge, e un gesto che aggiunge si disfa col tasto di fianco: una
domanda a cui si risponde sempre sì insegna a premere a occhi chiusi, e
allora anche quella del togliere smette di proteggere. Vale anche per
`svuotaCarrello`, che chiede quando lo preme una persona
(`chiedi: true`) e tace dopo una vendita registrata, dove non c'è niente
da chiedere.

**Dove la domanda NON è stata messa, ed è una scelta.** Un avviso su
tutto è un avviso che nessuno legge. Restano muti i gesti che non fanno
sparire niente da rimpiangere: svuotare la riga di ricerca, azzerare un
modulo in composizione, togliere la spunta da una selezione, pulire la
lavagna della firma — che esiste per essere rifatta —, togliere una
pastiglia di categoria che si riprende dalla tendina, lo sfondo e la
tinta di un tasto. E restano muti i due casi in cui **il gesto è il
pannello**: il progetto e la vendita hanno una finestra che elenca cosa
sparisce, e la funzione che cancella è il tasto *dentro* quella
finestra.

**La domanda vive dove c'è una persona, non nel magazzino dei dati.**
`eventi/dati.js`, `stampe/dati.js`, `progetti/AllegatiProgetto.jsx` e
`consensi/dati.ts` scrivono e basta: la conferma sta sulla pagina che li
chiama, e tutte le strade sono state verificate una per una. Dove invece
la funzione sta **dentro** il componente, la domanda è in cima a lei e
non sul tasto: così vale per ogni strada che ci arriva, anche quelle di
domani.

**La guardia è la parte che dura**, in `prove/cancellare-si-chiede.test.jsx`
(13). Rilegge tutte le funzioni il cui nome dice che togliono qualcosa e
pretende che ognuna chieda, **oppure** che stia nell'elenco delle
eccezioni **con scritto il perché**; e controlla che nessuna eccezione
sia scaduta — se un gesto scusato impara a chiedere, la sua riga lì deve
sparire, altrimenti il giorno che quel nome torna su un gesto nuovo
nasce già scusato. Il primo giro ha trovato una mia imprecisione:
contava come «chiede» anche `set…DaEliminare(`, per riconoscere i
pannelli — ma `eliminaVendita` chiama quel `set…(null)` in fondo, **per
chiudere il pannello dopo aver cancellato**, quindi passava senza aver
chiesto niente. Adesso conta solo una domanda vera.

**Quello che la guardia non può fare**: riconosce i gesti dai verbi con
cui questo progetto chiama i suoi tasti (elimina, rimuovi, togli,
cancella, scollega, svuota, cestina). Un tasto nuovo chiamato in un
altro modo le sfugge — non sostituisce la lettura del codice, la rende
ripetibile.

### La contabilità aggiuntiva vale anche per il POS (12/11/2026)

Il titolare: «verifica che se la busta è stata spedita, nel caso in cui la
master riceve un pagamento al corso in contanti **o con POS**, si apre una
contabilità aggiuntiva e non viene intaccata quella che già è stata
spedita. La nuova contabilità aggiuntiva avrà un suo percorso e dovrà
essere chiusa a parte.»

**Verificato, e la risposta era «no» per metà.** Per i contanti funzionava
(è il lavoro dell'11/11). Per il POS no: una vendita con carta fatta dopo
la chiusura **finiva dentro la prima contabilità**, quella già chiusa e
portata via. Misurato con la busta spedita e tre vendite — una dentro, una
in contanti dopo, una POS dopo: `venditeDellaPrimaBusta` tornava
`[v1, v3]`, e l'appendice raccoglieva solo `v2`.

**La causa non era la regola, era la marcatura.** `venditaInAppendice`
chiedeva `incassaContanti`, ma sotto c'era di peggio: alla chiusura si
scriveva `busta_numero = 1` **solo sulle vendite in contanti**. Per il POS
non esisteva nessuna marcatura, quindi una vendita con carta fatta prima e
una fatta dopo erano **indistinguibili in archivio**: il «dopo» non era
conoscibile, e la regola non si poteva nemmeno scrivere.

**Adesso la chiusura marca TUTTE le vendite della classe**, con qualunque
metodo, omaggi e righe negative compresi: `busta_numero` non vuol più dire
«in quale busta stanno questi contanti» ma **«a quale contabilità della
classe appartiene questa riga»**. Se sta nell'envelope lo dice il metodo di
pagamento, non il numero.

**Ma il passato non si riscrive, ed è una scelta del titolare**
(«allinea solo le classi aperte non ancora in cassa, la regola vale da
adesso in avanti»). Le 41 buste chiuse prima di oggi hanno solo i contanti
marcati: là una vendita con carta senza numero vuol dire «non marcata», non
«arrivata dopo». Leggerla come «dopo» avrebbe spostato **3.561 € di 33
vendite** fuori dalla prima contabilità di **15 classi** di settembre e
ottobre, riaprendo conti a posto. Per questo esiste
`corsi_date.busta_vendite_marcate`: dice se quella chiusura ha marcato
tutto, e **solo dove è true** la regola vale anche per il POS. Misurato
prima di toccare: le classi con la busta chiusa e non ancora in cassa sono
**zero**, quindi l'allineamento autorizzato tocca zero righe e l'archivio
non è stato modificato.

Tre conseguenze, tutte volute:

- **Una contabilità aggiuntiva può non avere contante.** Fatta di sole
  vendite con carta esiste, ha il suo elenco e va chiusa, ma non c'è niente
  da spedire né da versare: al posto dei due tasti ce n'è **uno**, «Chiudi
  contabilità N», che scrive la riga con importo zero ed è lei a far
  nascere la successiva. In «In arrivo» **non compare**, perché quel
  riquadro parla di contante che sta per arrivare; il semaforo della classe
  invece resta arancione, perché c'è una contabilità da chiudere.
- **Una vendita che esce dalla busta non cambia contabilità.** In
  `sganciaDallaBusta`, quando la busta ha già delle appendici e non si può
  riaprire, il numero 1 **non si toglie più**: azzerarlo adesso vorrebbe
  dire spostare quella vendita nella contabilità aggiuntiva, dove non è mai
  stata. Quello che scende è il contante dentro la busta.
- **La correzione di una contabilità chiusa non entra in quella aperta.**
  `datiEreditatiDallaVendita` non chiede più `incassaContanti`: una vendita
  con carta che porta un numero sta in una contabilità chiusa esattamente
  come una in contanti, quindi la sua riga negativa porta `FUORI_BUSTA`.
  Sulle vendite con carta di prima del 12/11 il numero non c'è, quindi là
  non cambia niente.

Prove in `prove/contabilita-aggiuntiva-anche-col-pos.test.jsx` (11), che
inchiodano le due facce: la regola vale per ogni metodo dove la chiusura ha
marcato tutto, e **non** vale dove non ha marcato.

### Il contratto delle master si firma dall'app (16/11/2026)

Il titolare: «dobbiamo creare una nuova area nella home page che si
chiama contratti master. La compilazione del contratto deve avvenire
come quella del modulo di iscrizione. Le master troveranno in ciascuna
delle loro dashboard una nuova nuvola che si chiama firma del contratto
(ad esclusione di Tommaso Giumbini le cui condizioni vanno riscritte).»

**Il testo è trascritto, non riscritto, e nemmeno battuto a mano.**
`Contratto_Elitederma_completo.pdf` — ventun pagine, versione sintetica
del 14 novembre 2026 — letto con pdfjs e ricomposto in paragrafi dalle
coordinate delle righe, non dal taglio delle righe stesse. Sono clausole
contrattuali: un «quasi uguale» qui vuol dire far firmare una cosa
diversa da quella consegnata, e battere a mano quarantamila caratteri è
il modo di sbagliarne uno e non accorgersene. Sta in
`supabase/functions/_shared/contratto-master.js`: premesse (le sei
lettere), **ventitré articoli**, l'approvazione specifica delle clausole
degli artt. 1341-1342 c.c. con le **sedici voci**, e l'Allegato A —
Manifesto, **diciannove blocchi**.

**Cosa sostituisce, e cosa no (17/11/2026).** Il titolare ha chiesto di
verificare se il contratto dica che sostituisce qualunque accordo
commerciale firmato prima. Lo dice la **premessa F)** — ed è nel
cartaceo, verificata sul PDF — ma con un confine: sostituisce i
precedenti accordi **«di pari oggetto»**, salvi i diritti già maturati,
le obbligazioni già eseguite e le pattuizioni che le parti indichino per
iscritto come ancora efficaci; e nessuna penale qui prevista opera per
fatti anteriori alla firma. Le premesse sono parte integrante del
contratto, quindi quella riga vincola.

**Confermato dal titolare lo stesso giorno: «sostituisce solo gli
accordi sulla docenza e sullo stesso argomento».** Quindi quelle tre
parole restano, e **non si allargano**: un accordo di un'altra materia —
una quota venditore, una provvigione sui prodotti, un accordo da
rivenditrice, una partecipazione a un progetto — **resta in piedi**, e
non è una dimenticanza. Lo dicono anche due articoli: l'**art. 14.1**
(«il contratto non costituisce né sostituisce l'accordo tra il titolare
e la Società» sul marchio) e l'**art. 7.6**, che prevede un «accordo
commerciale scritto con Elitederma» *accanto* a questo contratto. Una
prova inchioda la premessa F parola per parola: se un giorno si allarga,
è una decisione del titolare e quella prova deve cadere con il perché
scritto accanto — togliere «di pari oggetto» vorrebbe dire far firmare
la cancellazione di accordi che nessuno ha nominato.

**Gli spazi in bianco del cartaceo sono di due specie, e non si
riempiono nello stesso modo.** Uno solo era testo: l'art. 9.6, «entro il
giorno [___] del mese successivo», il giorno in cui si pagano le dodici
rate del patto di non concorrenza — deciso dal titolare, **il giorno 5**,
e scritto nel testo. Tutti gli altri **non sono testo, sono dati**:
l'epigrafe del/della Master (nome, codice fiscale, nascita, residenza,
P. IVA, PEC, email) la compone `epigrafeMaster` dai valori veri, e
«Luogo e data» dal comune di residenza e dal giorno della firma — «la
data farà fede quella della compilazione». Lasciarli come trattini su un
PDF da riempire a penna vorrebbe dire un contratto che si firma senza
sapere chi lo firma.

**Il gesto è quello del modulo di iscrizione, e i mattoni sono gli
stessi.** `DaRiempire`, `Foto`, `Dichiarazione`, `Letto` e `Avviso` sono
stati esportati da `PaginaModulo.jsx`, e la cascata della residenza è
uscita da dentro quella pagina in `src/iscrizione/cascata-residenza.js`.
Riscriverli avrebbe voluto dire due modi di scattare la foto di un
documento e due idee di dove abita una persona — una che offre i cantoni
svizzeri e una che non li offre, e nessuna delle due che sa di essere
quella sbagliata. L'estrazione della cascata è un refactor del modulo
pubblico: le 68 prove della residenza l'hanno verificata.

**Dove è diverso dal modulo, ed è una semplificazione vera:** la master
NON arriva da un link pubblico. È già dentro il gestionale con la sua
password, quindi ha una sessione Supabase — le funzioni si aprono ad
`authenticated` e non ad `anon`, e i file vanno in `master-documenti`,
che è già privato (31/10/2026). Resta il limite del § 4: con un account
per tutti, «authenticated» vuol dire «uno dei dispositivi che hanno
quella password», non «questa persona», e chi firma lo decide ancora il
Gate interno.

**Le serrature che il database fa rispettare comunque**, perché non
dipendono dall'identità — provate tutte e nove in una transazione
annullata: senza firma non si registra (`senza_firma`); un file fuori
dalla cartella `contratti/<id della master>/`, o con `..` dentro, è
rifiutato (`percorso_non_valido`); senza le due foto del documento no
(`senza_documento`); senza le tre dichiarazioni no
(`senza_dichiarazioni`); un dato obbligatorio mancante è rifiutato e la
funzione dice **quale** (`dati_incompleti`, con `campo`); un contratto
già firmato non si rifirma (`gia_firmato`); una master esclusa non firma
(`escluso`); e un vincolo impedisce che una riga «firmato» esista senza
firma, senza data e senza testo congelato.

**Il testo che si firma lo compone il server**, come per il modulo
(31/10/2026): sta in `master_contratti_testi`, sette righe, e
`contratto_master_salva` congela quelle — dal browser accetta solo
`p_contratto` per dire se la pagina mostrava la stessa cosa
(`uguale_a_quello_mostrato`). Se le righe mancassero si ricade sul testo
del client e lo dice `origine: 'client'`, che «Contratti master» segna
in rosso: meglio un contratto firmato che un contratto bloccato, ma si
deve vedere.

**Le due copie del testo nascono identiche, e lo si controlla invece di
crederlo.** `scripts/genera-testi-contratto.mjs` genera
`supabase/testi-contratto-master.sql` dal file del codice e stampa
l'impronta sha256 di ogni chiave; «Contratti master → Il testo del
contratto» mette accanto l'impronta del database e quella del repo. Una
prova del banco legge lo script e il codice e pretende che il testo sia
identico carattere per carattere: se qualcuno corregge il testo e si
dimentica di rigenerare, il database e il repo farebbero firmare due
contratti diversi.

**Quello script NON sta in `supabase/migrations/` ed è voluto:** sono 78
KB di insert, e il canale con cui questo progetto applica le migrazioni
non li regge. Sta fra gli script cumulativi e idempotenti della radice,
e si carica in due modi che scrivono le stesse righe — dall'editor SQL,
oppure dal tasto **«Carica il testo di partenza»** in Contratti master.
**Al 16/11/2026 le righe nel database sono zero:** va premuto quel tasto
una volta.

**Tre dichiarazioni, non una**, perché il cartaceo ha **tre righe di
firma** — in fondo al contratto, in fondo all'approvazione delle
clausole, in fondo al Manifesto — e tre atti distinti non si provano con
una spunta sola (è la lezione del 19/10/2026 sui consensi delle
modelle). Ognuna si salva col suo istante. **La firma col dito è una** e
si stampa su tutte e tre le righe: disegnarla tre volte non aggiunge
niente, e quello che distingue i tre atti è la spunta, non il tratto.
Le tre frasi sopra le caselle sono le sole **NON trascritte** dal
cartaceo — le ho scritte io, e **vanno lette e approvate dal titolare**
prima della prima firma vera, come si fece per il consenso del trico e
dell'areola.

**Il testo va aperto e richiuso prima di firmare**, e si segna alla
chiusura: aperto e lasciato aperto vuol dire che ci si è scorsi
attraverso. Vale **a parte** per il contratto e per l'Allegato A — sono
due documenti, e la terza dichiarazione è la ricevuta del secondo. Fino
ad allora le spunte sono spente e, al posto della lavagna, un riquadro
che dice perché.

**Niente è bloccato, ed è la differenza voluta dal modulo.** Lì il
prezzo e il pacchetto li ha scritti il venditore e l'allieva non li deve
toccare; qui ogni casella è un dato suo — il suo codice fiscale, la sua
residenza, la sua partita IVA — e l'unica che li sa per certo è lei.
Quello che l'anagrafica sa già è precompilato e si corregge tutto; alla
firma i dati restano **congelati** sul contratto e, in avanti e solo
dove la colonna era vuota, finiscono sulla sua scheda. **Di 19 master
nessuna aveva una data di nascita e dodici nemmeno la città**: non che
non li abbiano, è che nessuno li aveva mai chiesti. Le colonne nuove su
`master` sono `codice_fiscale`, `sesso`, `data_nascita`,
`comune_nascita`, `stato_nascita`, `provincia`, `cap`,
`stato_residenza`.

**Il codice fiscale qui NON si calcola, si controlla.** Nel modulo si
calcola da sesso, data e comune; qui il nome è **una casella sola**
(`master.nome` è una colonna sola, e spezzare «MARIA T. NAPOLEONE»
vorrebbe dire decidere noi dove finisce il nome), e un cognome indovinato
produce un codice che **passa la lettera di controllo** e appartiene a
un'altra persona. Resta `avvisoCampo`, che confronta il codice scritto
con la data e il sesso dichiarati due righe sopra.

**I due Stati subito dopo il nome**, come nel modulo dal 7/11/2026, e
per lo stesso motivo: una casella di luogo incontrata prima dello Stato
si riempie col paese sbagliato. Una prova confronta le posizioni.

**La partita IVA è obbligatoria, ed è una conseguenza del contratto**:
l'art. 2.3 vuole che il/la Master operi con propria posizione fiscale e
l'art. 12.3 che emetta fattura. Oggi **quattro master in anagrafica non
ce l'hanno scritta** — Andrea Paura, Chiara Colonnelli, Giulia Tamasi,
Maurè Acosta — e da qui glielo si chiede. **Se il titolare decide che
qualcuna firma senza, va cambiato `obbligatorio` in `CAMPI` e detto
perché:** è una decisione sua, non una casella da allargare di nascosto.

**Chi resta fuori è un dato, non un nome nel codice.**
`master.contratto_escluso` + `contratto_escluso_motivo`, acceso su
Tommaso Giumbini con «Condizioni da riscrivere». A chi è dentro quella
colonna la nuvola **non compare** — una tessera che si apre su una
pagina che dice solo «non c'è niente da fare» è peggio di una tessera
che manca — e in Contratti master si legge il motivo e si toglie o si
rimette senza pubblicare niente. Una prova controlla che nei file
dell'area non ci sia nessun nome di persona.

**Un contratto firmato non si rifirma.** `contratto_master_riapri`
**prima archivia** la riga intera in `master_contratti_riaperture` —
firma, documenti, testo congelato, consensi e date — e solo dopo riporta
a «da firmare», azzerando `contratto_firmato` apposta: si rifirma il
testo di adesso, non quello di allora. Il motivo si scrive. Non è una
cancellazione e la domanda lo dice: «togliere la firma», non
«cancellare» — chiamarla cancellazione farebbe credere di distruggere un
documento, e nessuno premerebbe più.

**La copia firmata la compone il server**, ed è la seconda deroga
dichiarata alla regola «i PDF si fanno nel browser», per la stessa
ragione della prima: deve **partire allegata** a una mail che manda il
server — a lei e all'Accademia («una volta confermato io lo riceverò
firmato»). La fa `contratto-master-firmato` con
`_shared/contratto-master-pdf.ts`: contratto per intero con l'epigrafe,
«Luogo e data», le tre firme, l'Allegato A, le dichiarazioni con la loro
ora, il timbro della società (ritagliato sul CropBox, come nel modulo) e
le due foto del documento. **Si archivia prima di mandare**: se la mail
non parte, quel documento deve esistere comunque, e si rimanda da
«Contratti master». Se la copia non parte **la firma è comunque
registrata** e la pagina lo dice invece di far rifirmare.

**La funzione è scritta e controllata (`deno check` verde) ma NON
pubblicata:** le edge function si pubblicano quando lo dice il titolare.
Finché non lo è, la firma si registra e la pagina dice che la copia
arriverà — che è esattamente il ramo scritto per quel caso.

Migrazione `20261116120000_contratti_master.sql` (rollback dentro).
Prove in `prove/contratto-master.test.jsx` (43): il testo per intero, le
regole pure, **i due elenchi dei campi obbligatori — SQL e JavaScript —
che devono coincidere**, e le pagine montate per davvero.

**E LA FIRMA NASCE CHIUSA** (16/11/2026, sera, poche ore dopo la
consegna: «blocca per il momento l'accesso alle master alla firma del
contratto»).

Un interruttore solo, in cima a «Contratti master»: **«Apri la firma
alle master» / «Chiudi la firma»**. È un dato
(`impostazioni_layout_tabelle`, chiave `contratti_master_firma_aperta`,
con dentro chi l'ha mosso e quando), quindi si riapre senza pubblicare
niente — che è esattamente quello che serve a un «per il momento».

**Non si spegne master per master, ed è il punto.** La strada corta
sarebbe accendere `master.contratto_escluso` su tutte e diciannove. Non
si fa: quella colonna vuol dire «questa persona, per un motivo suo, non
firma questa versione» — oggi Tommaso Giumbini, «condizioni da
riscrivere» — e riempirla di diciannove righe identiche farebbe perdere
la sola che aveva un significato, con nessuno che il giorno della
riapertura sa più quale esclusione era vera. Sono due cose diverse: una è
una decisione su una persona, l'altra è una porta chiusa per tutti.

**E non è una tendina tirata.** La nuvola sparisce dalla dashboard, ma la
serratura sta nel database: `contratto_master_salva` e
`contratto_master_bozza` controllano la porta **prima di tutto il
resto** e rifiutano con `motivo: 'chiusa'`. Senza, chi avesse la pagina
aperta da prima firmerebbe comunque — nascondere un tasto non è chiudere
una porta.

**Assenza = chiusa**, in tutti e due i posti: se la riga mancasse, o
avesse dentro qualcosa che non si capisce, non si firma. Una porta che si
apre perché un'impostazione non è stata trovata è una porta che non è mai
stata chiusa.

**Aprire si chiede e chiudere no.** La domanda dice **quante** persone
potranno firmare («sei sicuro?» da solo non dice cosa si sta aprendo), e
se il testo non è ancora nel database lo avverte prima — aprire in quel
momento vorrebbe dire congelare alla firma il testo del browser. Chiudere
non fa sparire niente e si disfa con lo stesso dito: chiederlo
insegnerebbe a premere a occhi chiusi, e allora anche la domanda
dell'apertura smetterebbe di proteggere (regola dell'11/11/2026).

**Chiudere non cancella quello che è stato firmato:** un contratto già
sottoscritto si continua a leggere, con la sua copia. «Per ora non si
firma» non vuol dire «quello che hai firmato non si vede più».

Migrazione `20261116200000_la_firma_del_contratto_si_apre_con_un_interruttore.sql`,
provata in una transazione annullata (firma e bozza rifiutate a porta
chiusa con zero righe scritte, la vista che si apre e lo dice, la firma
che passa a porta aperta, la riga cancellata che vale «chiusa»). Nove
prove in più nel banco, fra cui quelle che leggono la migrazione e
pretendono che il controllo venga **prima** di ogni altra cosa.

**E IL CONTRATTO CARICATO SI RILEGGE** (25/11/2026, chiesto dal
titolare: «io che ho caricato il contratto master, devo avere un tasto
dove posso rileggere e verificare il contratto caricato»). La sezione
«Il testo del contratto» diceva se le sette parti c'erano e se la loro
impronta coincideva col repo: rispondeva a «è quello giusto?» **con un
numero**, e chi l'aveva caricato doveva fidarsi di sedici cifre
esadecimali o aprire il repo. Ora c'è **«Rileggi il contratto
caricato»**, che lo apre per intero — e ogni riga ha il suo **«Leggi»**,
perché per controllare le premesse non si scorrono ventitré articoli.

Tre regole, e sono tutte e tre la stessa cosa: **quello che si rilegge
dev'essere quello che si firma.** Il testo arriva dal **database** (è da
lì che il server lo congela alla firma); i blocchi li compongono
`blocchiContratto` e `casellePronte`, **le stesse funzioni** della
pagina di firma e del PDF archiviato — un secondo modo di comporre il
documento vorrebbe dire rileggere una cosa e farne firmare un'altra; e
l'epigrafe del/della Master resta **a trattini**, perché lì non c'è
nessuna master e quei dati si compongono alla firma.

**La verifica è la riga sopra ogni parte**, non l'impronta: «dal
database», «dal database · diverso dal repo», oppure in rosso **«non è
nel database: questo è il testo del codice»** — che è il solo caso
davvero grave, perché alla firma quella parte arriverebbe dal browser di
chi firma. Per poterlo dire, `blocchiContratto` adesso marca ogni blocco
con la sua `chiave` (parti / premesse / articoli): è
un'informazione in più sul blocco, chi disegna e chi stampa continuano a
leggere `titolo` e `punti`.

Al 25/11/2026 nel database ci sono **tutte e sette le parti**, caricate
quel giorno alle 12:08. Prove in `prove/contratto-master.test.jsx` (71),
con la pagina montata e i tasti premuti davvero.

**E SI CORREGGE DOVE SI LEGGE** (25/11/2026, subito dopo: «qui nel
testo del contratto vorrei un tasto modifica, che senza spostare il
documento dalla posizione in cui ho la lettura in quel momento lo rende
editabile e, una volta eseguita la modifica, salvabile»). Era l'ultima
cosa che in questo capitolo restava «da fare». Dentro il lettore c'è
**«Modifica»**: ogni capoverso diventa una casella **lì dov'era**, e la
posizione di lettura si rimette al pixel (`scrollTop` salvato prima del
cambio e rimesso dopo) — entrare in correzione non deve far ricominciare
da capo un documento di ventitré articoli.

Cinque decisioni, e ognuna è un modo di sbagliare:

- **Si correggono i CAMPI SALVATI, non il documento composto.** Le
  caselle nascono da una camminata sulle stringhe del `corpo` jsonb, con
  il loro percorso: così quello che si batte torna esattamente dov'era,
  invece di passare da una seconda composizione che un giorno si
  scosterebbe da quella che si firma. È anche il motivo per cui in
  correzione l'epigrafe della master non compare: alla firma la compone
  il server coi dati di chi firma, e non c'è niente da correggere.
- **Quello che è MECCANISMO non diventa una casella di testo**
  (`chiave`, `tipo`, `daClausole`): decidono quale spunta è una
  dichiarazione e se è obbligatoria. Correggerli non cambierebbe una
  parola del contratto, romperebbe la firma.
- **Niente si salva da sé**, come le clausole del modulo di iscrizione:
  si entra in correzione, si scrive, si preme Salva. E si **chiede**
  prima di scrivere, nominando **quali parti** si stanno riscrivendo —
  «sei sicuro?» da solo non dice cosa cambia in un contratto.
- **Si scrivono solo le parti davvero cambiate.** Salvare tutte e sette
  a ogni virgola corretta vorrebbe dire sette versioni identiche in
  archivio, e la storia persa dentro il rumore. Ci si ferma al primo
  rifiuto del database: andare avanti lascerebbe un contratto corretto a
  metà, e nessuno saprebbe quale metà.
- **`salvaTesto` adesso conta le righe** (`.select("chiave")`): un
  upsert senza select dice «va bene» anche a zero righe, e qui zero
  righe vuol dire una correzione che si crede salvata mentre la prossima
  firma congelerebbe il testo di prima.

**E MENTRE SI SCRIVE LA VISTA NON SI MUOVE** (corretto un'ora dopo, su
sua segnalazione: «se inizio a digitare in un paragrafo, appena digito
la vista si sposta da dove avevo iniziato»). Era un difetto mio, e la
causa è di quelle che valgono oltre questo caso: il ripristino della
posizione aveva `bozza` fra le dipendenze, e `bozza` cambia **a ogni
lettera battuta** — quindi a ogni tasto la pagina tornava al punto in cui
si era premuto «Modifica». Adesso dipende dal solo **entrare e uscire**
dalla correzione; mentre si batte la posizione la tiene il browser, che
è l'unico che sa dov'è il cursore. Una prova lo inchioda — scorre a 900,
preme «Modifica», scorre a 1800, batte: col difetto rimesso torna a 900,
ed è rossa.

Chi ha già firmato **tiene il suo testo**, congelato alla sua firma, e
la versione sostituita finisce in archivio da sé (trigger
`modulo_testi_archivia` del gemello, qui `master_contratti_testi`). Il
pannello lo scrive in giallo prima che si tocchi una casella.

**E SI SOSTITUISCE PER INTERO** (25/11/2026, subito dopo: «manca anche
il tasto "sostituisci contratto" nel caso io lo voglia cambiare
integralmente»). «Modifica» cambia una parola dov'è; non aggiunge un
articolo, non ne toglie uno, non accetta un testo con un numero diverso
di commi. **«Sostituisci il contratto»** apre ogni parte come **un testo
solo**, dentro cui si incolla quello nuovo — e dentro la correzione ogni
parte ha il suo «Sostituisci tutta questa parte», per farne una sola.

**Il formato è quello che si vede, ed è scritto sopra la casella**: una
riga per capoverso, una riga vuota fra un articolo e il successivo, la
prima riga di ogni blocco è il suo titolo. Nessun capoverso del
contratto contiene un a capo (misurato: 277 stringhe, zero), quindi la
riga è un'unità sicura.

**La garanzia è il giro completo.** `aTesto` e `daTesto`
(`src/contratti/testo-piano.js`) sono una cosa sola, e una prova le
confronta **sul contratto vero, parte per parte**: scritto come testo e
riletto deve tornare identico. Se una virgola non tornasse, un documento
aperto e richiuso senza toccare niente si salverebbe diverso da com'era.

Tre regole che vengono da lì:

- **Quello che non si capisce non entra.** Un testo malformato — un
  articolo col solo titolo, le premesse senza capoversi — si dice
  **mentre si scrive**, e finché non si capisce la bozza resta quella di
  prima e il tasto Salva è fermo: su un documento che qualcuno firma,
  «ho fatto del mio meglio» è la risposta sbagliata.
- **Si dice cosa si è capito**: «23 articoli · 148 commi». Un contratto
  che entra storto deve dirlo qui, non alla prossima firma.
- **Le dichiarazioni restano tre e nello stesso ordine.** `chiave`,
  `tipo` e `daClausole` non sono testo: dicono quale spunta è e se è
  obbligatoria, e da un testo incollato non si deducono. Si tengono
  dalla versione di prima, per posizione, e toglierne una si rifiuta.

**Un difetto del testo trovato facendo questo, e va detto:** il blocco
**«Lo Stile Elitederma»** del Manifesto è un **titolo senza testo** —
nel file del repo ha un capoverso bucato (`punti: [ , ]`), e la riga nel
database, generata da lì, se lo porta uguale. È un pezzo perso nella
trascrizione del PDF del 14/11, e il PDF non sta nel repo: il testo non
si recupera da qui, lo deve dare il titolare. Da oggi se lo incolla da
solo col tasto nuovo.

**E SI VEDE CHI HA APERTO IL TESTO, ANCHE SENZA FIRMARE** (27/11/2026,
chiesto dal titolare: «un segnalatore per vedere almeno chi abbia aperto
il testo magari senza firmare perché non so chi ha posto attenzione o
meno al contratto»).

**Prima non restava niente.** La pagina obbliga ad aprire e richiudere il
contratto e l'Allegato A prima di firmare, ma quelle due spunte vivevano
**solo nello stato del browser**: chiusa la pagina senza firmare, di quel
passaggio non c'era traccia. `testo_letto_il` esisteva come colonna e la
scriveva soltanto `contratto_master_salva`, cioè si riempiva nello stesso
istante della firma — diceva «ha letto» solo di chi aveva già firmato,
l'unico caso in cui non serve saperlo.

**E l'elenco diceva una cosa falsa.** «Contratti master» scriveva «Ha
cominciato a compilarlo» su ogni riga `da_firmare`. Ma quella riga
**nasceva da sé**: la pagina salvava la bozza al montaggio con i dati
**precompilati dall'anagrafica**, senza che nessuno avesse battuto un
tasto. Misurato prima di toccare niente: **dodici righe su dodici**,
tutte nate la sera del 25/11 fra le 18:17 e le 20:39, e nessuna di quelle
persone aveva scritto niente.

**Cinque gradini, esclusivi** (`src/contratti/lettura.js`, puro e
provato senza database): **firmato** · **ha letto** (aperto e richiuso il
testo, non ha firmato) · **solo aperto** (la pagina sì, il testo mai) ·
**mai aperto** · **fuori**. «Da firmare» da solo metteva nella stessa riga
chi non è mai entrato e chi ha letto ventitré articoli e si è fermato
davanti alla firma: **sono due persone da richiamare in due modi
diversi.** Il conto lo fa `contaGradi` e le righe usano `gradoContratto`:
un segnalatore che non torna con l'elenco che ha sotto non si legge più.

**Il tempo risponde alla sua domanda, e va letto per quello che è.** Si
registra **quanto il testo è stato tenuto aperto**, sommato su tutte le
volte, e la pagina lo scrive accanto alla data. Non prova la lettura —
niente la prova, ed è scritto accanto a questa regola da sempre — ma un
contratto di ventitré articoli richiuso dopo quattro secondi dice
qualcosa, e fino a oggi non lo diceva a nessuno. La pagina lo dichiara
sotto i segnalatori, invece di far credere il contrario.

Tre decisioni dentro `contratto_master_segna_lettura` (tre eventi:
`pagina`, `contratto`, `manifesto`):

- **una firma non si tocca.** Chi rilegge il proprio contratto firmato
  non deve muovere una data su una riga sottoscritta: ogni scrittura vale
  `where stato = 'da_firmare'`, e una prova lo inchioda;
- **i secondi hanno un tetto** (un'ora per apertura). Una scheda lasciata
  aperta tutta la notte direbbe «sette ore di lettura»: un numero falso
  che nessuno metterebbe in dubbio;
- **la riga nasce dall'apertura**, vuota, e **la bozza parte solo dopo un
  tocco suo** — `dati_scritti_il` lo scrive `contratto_master_bozza`
  soltanto se i dati che arrivano sono **diversi** da quelli già in riga.
  Una bozza identica a quella che c'è non è una scrittura, ed era
  esattamente quello che mandava la pagina al montaggio.

E **l'inserimento si protegge con l'eccezione, non con un `ON
CONFLICT`**: l'indice che impedisce due contratti aperti sulla stessa
master è **parziale**, cioè la trappola del 24/11/2026 che ha tenuto lo
shop senza scaricare il magazzino per ventiquattro giorni.

**Una conseguenza voluta:** chi ha aperto e richiuso il testo ieri **non
deve riaprirlo oggi** per poter firmare. La regola («non si firma un
documento che non si è aperto») resta soddisfatta da quella volta, e
adesso la lettura è scritta invece di vivere in una variabile del
browser.

**Dove siamo al 27/11/2026, misurato:** 19 master, 7 fuori, 12 dentro.
**Tutte e dodici hanno aperto la pagina** (il 25/11 fra le 18:17 e le
20:39), **una ha firmato** (Debora Fumagalli, 18:52) e **nessuna delle
altre undici ha mai aperto il testo** né ha scritto un dato suo. Il
backfill ha letto `creato_il` come prima apertura: fino a oggi una riga
di contratto nasceva in un modo solo — quella pagina che si apriva — e
quindi non inventa niente.

**E convive con la spunta «Escludi»** del 25/11/2026, che il titolare
aveva scritto sulla stessa pagina da un'altra macchina: l'elenco tiene
dentro anche le escluse — la spunta deve restare dove la si è messa — e
una riga esclusa dice **prima** che è fuori e **poi dove era arrivata**.
Se quella persona aveva già letto il testo va saputo, ed è il genere di
cosa che si scopre proprio nel momento in cui si spunta la casella. Quel
commit non aveva prove («su questa macchina manca Node»): adesso ce ne
sono due, la casella su ogni riga e l'esclusa che non perde la sua
lettura.

Migrazione `20261127120000_chi_ha_aperto_il_contratto.sql` (rollback
dentro; tornando indietro si perde la traccia di chi ha aperto senza
firmare, e i contratti firmati non si toccano). Prove in
`prove/chi-ha-aperto-il-contratto.test.jsx` (26), con le due pagine
montate e i tasti premuti davvero — **provata rossa** togliendo la
registrazione dell'apertura.

**Resta da fare, e va deciso:** l'invio di un **promemoria**
a chi non ha ancora firmato — che adesso si saprebbe a chi mandare, e a
chi invece basta ricordare che il contratto esiste perché non l'ha
nemmeno aperto.

**E IL TESTO SI PORTA VIA IN PDF** (27/11/2026, chiesto dal titolare:
«le maestre che devono firmare il contratto mi hanno chiesto un tasto
che generi un PDF per la lettura del testo. Quindi nella loro area,
vicino a dove c'è scritto apri, puoi anche mettere un tasto che fa il
PDF»).

Accanto a **«Apri e leggi»** del contratto c'è **«Scarica il PDF»**:
diciassette pagine A4 — il contratto per intero con l'epigrafe composta
dai dati che lei sta scrivendo, le sedici clausole degli artt. 1341-1342
c.c., le tre dichiarazioni **vuote** e l'Allegato A. Lo compone il
browser con pdf-lib, come ogni altro PDF di questa app tranne i due che
devono partire allegati a una mail del server.

**NON È LA COPIA FIRMATA, e il foglio lo dice tre volte**: in testa, in
fondo a **ogni** pagina («COPIA PER LA LETTURA — NON È IL DOCUMENTO
FIRMATO») e nel nome del file. Non è prudenza: il danno peggiore qui è
una master che crede di avere in mano il documento sottoscritto, e una
pagina staccata dalle altre non deve poter passare per una pagina del
contratto firmato. Sotto il tasto si legge cosa c'è dentro e che la
copia firmata arriva per email dopo la firma.

**IL TASTO È UNO**, sul contratto, e l'Allegato A sta dentro quel foglio
(lo dice il suo sottotitolo): due tasti che scaricano lo stesso file
sono una scelta che non esiste.

**SCARICARE IL PDF NON APRE NESSUNA PORTA.** La lettura si segna
richiudendo il testo nella pagina, come dal 16/11: se bastasse il PDF,
«non si firma un documento che non si è aperto» diventerebbe «non si
firma un documento che non si è scaricato». Una prova lo inchioda, ed è
stata **provata rossa** facendo accendere le due spunte dal tasto nuovo.

**MA LO SCARICO SI REGISTRA, e questa è la parte che non si vedeva.**
Il segnalatore di stamattina dice chi ha posto attenzione al contratto
guardando chi ha aperto e richiuso il testo **nella pagina**. Una master
che si scarica il PDF e se lo legge sul computer — cioè esattamente
quello che le maestre hanno chiesto di poter fare — nella pagina quel
testo non lo apre: senza una riga che lo dica, comparirebbe fra quelle
che «non l'hanno mai aperto», e il segnalatore direbbe il contrario del
vero **proprio di chi ci ha messo più cura**. Il tasto nuovo, da solo,
rompeva la misura di ieri.

Quindi `contratto_master_segna_lettura` ha un quarto evento, `pdf`
(`pdf_scaricato_il`, `_ultimo_il`, `pdf_scaricati`), e in «Contratti
master» la riga dice «PDF del contratto scaricato 2 volte: la prima
volta il …». Tre decisioni:

- **il gradino NON cambia.** I cinque gradini dicono dove quella persona
  si è fermata *dentro la pagina* e sono esclusivi: un sesto gradino
  rifarebbe tutti i conteggi per una cosa che si legge meglio come una
  riga accanto. Chi scarica e non apre resta «aperto, non letto» — che è
  vero — e la riga sotto dice il resto;
- **la frase cambia, perché due righe non si contraddicano.** Dove c'è
  uno scarico non si legge più «il testo del contratto non l'ha mai
  aperto» ma «il testo non l'ha aperto in questa pagina: se l'è portato
  via in PDF». È la stessa storia, non due;
- **il PDF non ha secondi.** Quanto quel foglio sia stato tenuto davanti
  agli occhi, fuori dall'app, non lo sa nessuno: uno zero fra i secondi
  del testo abbasserebbe una media che non c'entra niente. Una prova lo
  pretende.

**Quello che il PDF non riscrive è il testo.** Le sezioni le compone
`sezioniDaLeggere` (pura) dalle **stesse** funzioni della pagina della
firma e della copia del server — `blocchiContratto`, `casellePronte`, le
righe di `master_contratti_testi` — quindi una correzione fatta da «Il
testo del contratto» si vede nel PDF alla prossima apertura. Una prova
rilegge `contrattoPdf.js` e pretende che non contenga nemmeno un pezzo
di clausola. **L'impaginazione invece è sua**, e somiglia a quella della
copia firmata senza esserne una copia: quel file gira in Deno, importa
pdf-lib da un indirizzo che Vite non sa risolvere, e rifattorizzarlo
adesso vorrebbe dire metterci le mani il giorno prima che componga il
suo primo contratto vero (quello di Debora, ancora da fare). Quello che
non deve divergere è il testo, e il testo è condiviso.

**La funzione pura esiste per una ragione tecnica che vale ricordare:**
pdf-lib comprime i flussi di testo, quindi un PDF generato **non si
rilegge con un confronto sui byte** — una prova sui soli byte direbbe
«il file esiste» senza dire «dentro c'è il contratto». Da `sezioniDaLeggere`
si controlla articolo per articolo; e il PDF vero si genera comunque in
jsdom, perché un carattere fuori WinAnsi fa fallire pdf-lib a metà
strada e nessuna prova sulla struttura lo vedrebbe. **Il foglio è stato
riletto per davvero** (estratto il testo con pdfjs): 17 pagine, contratto
1-11, clausole 12, dichiarazioni 13, Allegato A 14-17, l'avviso su tutte
e diciassette.

**Lo scarico di un PDF stava in TRE posti** (`prezzi/listinoPdf.js`,
`eventi/bolla.js`, `scaricaPdfBytes` in App.jsx), otto righe identiche:
ora è in `src/file/pdf.js` e i primi due lo ri-esportano, così i cinque
punti che lo importano non cambiano una riga. **App.jsx ha ancora la
sua**: quando qualcuno ci passa, la faccia delegare lì.

Migrazione `20261127160000_il_contratto_si_scarica_in_pdf.sql` (tre
colonne, rollback dentro — e il rollback dice che il tasto continua a
funzionare ma lo scarico non lascia più traccia). **Nessun backfill, e
non è una dimenticanza**: prima di oggi quel tasto non esisteva, quindi
nessuno può aver scaricato niente, e una data messa «per coerenza»
sarebbe un fatto inventato. Provata in transazione annullata: due
scarichi fanno contatore 2 con prima e ultima volta, i secondi del testo
non si muovono, un evento inventato è rifiutato e su un contratto
**firmato** non si scrive niente. Prove in
`prove/contratto-in-pdf-da-leggere.test.jsx` (22).

**Da decidere:** lo stesso tasto in «Contratti master → Rileggi il
contratto caricato», per chi lo controlla prima di aprire la firma. È la
stessa funzione e due righe di pagina; non è stato chiesto, e la
richiesta parlava dell'area delle master.

### «Fai la copia» non poteva riuscire: la funzione non era pubblicata (27/11/2026)

Il titolare, il 26/11: «ho premuto "fai una copia" all'unico firmato ma mi
ha dato un errore».

**Il tasto non poteva riuscire.** `contratto-master-firmato` — quella che
compone la copia firmata in PDF e la manda — **non è mai stata
pubblicata**: è scritta dal 16/11, `deno check` verde, e in produzione non
c'è. Verificato in due modi: l'elenco delle funzioni vive (58 nel repo, 58
pubblicate, e **l'unica del repo che non c'è di là è lei**) e una chiamata
vera, che risponde **404 `{"code":"NOT_FOUND","message":"Requested
function was not found"}`**.

**Conseguenza già accaduta, ed è di documenti. Al 28/11/2026 sono
CINQUE, non una.** Dal 25/11 hanno firmato DEBORA FUMAGALLI (25/11
22:22), MARIA T. NAPOLEONE (27/11 11:37), VALENTINA CALASCIBETTA (27/11
13:44), ELIA CITO (27/11 18:17) e ANDREA PAURA (27/11 21:44) — ore di
Roma, da `firmato_il`; la riga di prima diceva «18:52» per Debora, che
era una lettura in UTC presa per locale. **Nessuna delle cinque ha la
sua copia** (`pdf_path` e `copia_inviata_il` vuoti su tutte e cinque).
Hanno sottoscritto un contratto e non ne hanno niente in mano.

**La buona notizia è che non si perde nulla e non si rifirma niente:**
controllato riga per riga, tutte e cinque portano firma, fronte e retro
del documento, il testo congelato e le tre dichiarazioni con la loro
ora. Appena la funzione è pubblicata, «Fai la copia» le compone tutte e
cinque dal fascicolo — è esattamente il ramo scritto per questo caso.

**E L'ERRORE NON DICEVA IL PERCHÉ — la terza volta per lo stesso
motivo.** `supabase.functions.invoke`, davanti a una risposta non-2xx,
lascia `data` nullo e appende il corpo a `error.context`: il pannello
faceva `data?.errore || error?.message` e mostrava «Edge Function returned
a non-2xx status code». `testoErroreFunzione` esiste dall'8/11/2026
apposta, **e nemmeno lei bastava**: legge `corpo.errore`, e il 404 della
piattaforma porta `message` e `code`, non `errore` — quindi tornava
comunque la frase inutile, proprio nel caso in cui il tasto non poteva
riuscire per niente.

Adesso in `src/errore-funzione.js` c'è **`dettaglioErroreFunzione`**, che
legge il corpo **una volta sola** e torna `{ testo, nonPubblicata, stato }`.
Tre decisioni:

- **il corpo si legge da una COPIA** (`clone()`). `Response.json()` consuma
  il flusso: due funzioni che leggono lo stesso errore a turno funzionano o
  no secondo l'ordine in cui le si chiama, e un errore che dipende
  dall'ordine è un errore che un giorno tace. È un difetto che mi sono
  fatto da solo nel primo giro, e si vedeva solo chiamandole due volte;
- **una funzione non pubblicata si riconosce dalla coppia 404 +
  `code: "NOT_FOUND"`**, non dal 404 da solo: una funzione viva che non
  trova la riga che cerca risponde 404 e quel messaggio va letto per quello
  che dice;
- **quel caso si dice per intero**: «questa funzione non è pubblicata sul
  server, quindi il tasto non può riuscire: non dipende da chi lo preme», e
  sulla riga del contratto si aggiunge che **la firma è registrata e non si
  perde**. Un tasto che non può riuscire è peggio di un tasto che manca —
  chi lo preme crede di aver sbagliato lui (la regola del 25/11/2026).

**E un contratto firmato senza la sua copia lo dice la riga**, in rosso:
«La copia firmata non è stata composta: lei non ce l'ha». Il tasto accanto
dice «Fai la copia» invece di «Rimanda la copia», ma da solo si legge come
una comodità e non come una cosa che manca a qualcuno.

**E DAL BROWSER QUEL 404 NON SI VEDE (01/12/2026).** Il titolare ha
ripremuto «Fai la copia» e ha letto **«Failed to send a request to the
Edge Function»** — un errore diverso da quello di giovedì, e per un
motivo che vale oltre questo caso. Misurato sul progetto vero:

```
OPTIONS /functions/v1/contratto-master-firmato  ->  404
OPTIONS /functions/v1/cerca-indirizzo           ->  204
```

Il **controllo preliminare** del browser (il preflight CORS), davanti a
una funzione che non c'è, riceve un **404** — e un preflight deve
rispondere 2xx — quindi il browser **blocca la chiamata prima di
spedirla**. Il 404 con `{"code":"NOT_FOUND"}` esiste e lo vede soltanto
una `curl`: a JavaScript non arriva **nessuna** risposta, `invoke` torna
un `FunctionsFetchError`, e **il riconoscimento scritto il 27/11 — che
legge quel codice dal corpo — dal browser non può scattare mai.** Il
rimedio era giusto e irraggiungibile: si vedeva solo premendo il tasto,
che è quello che è successo.

Adesso `dettaglioErroreFunzione` torna anche **`senzaRisposta`** e quel
caso nomina **tutte e due** le cose che possono averlo prodotto — la
connessione caduta e la funzione che non c'è — **senza spacciarne una
per certa**: dire solo «controlla la rete» manderebbe a cercare un
guasto che non esiste, e `nonPubblicata` resta un fatto provato dal
corpo. La riga del contratto firmato dice la stessa frase che conta in
tutti e due i casi: **la firma è registrata e non si perde**.

**Una trappola da ricordare, che mi ha preso al primo giro:**
`FunctionsFetchError` **ha** un `context` — ci mette dentro l'errore che
il `fetch` ha lanciato, non una risposta (letto in
`@supabase/functions-js`). Guardare se `context` esiste non distingue
niente: si guarda se da quel `context` si può **leggere un corpo**.
Scritta nell'altro modo, la correzione non sarebbe scattata mai, cioè
avrei rifatto lo stesso difetto una seconda volta. Prove in
`prove/errore-funzione.test.jsx` e
`prove/chi-ha-aperto-il-contratto.test.jsx`, **provate rosse**.

**DUE FUNZIONI DA PUBBLICARE DALLA CLI, e vanno lanciate dal titolare**
(il classificatore dell'auto-mode nega `supabase functions deploy`; il
canale MCP vuole il contenuto di ogni file, e qui sono 134 KB fra cui i
93 KB del testo del contratto — ricopiarli a mano vorrebbe dire rischiare
un carattere sbagliato dentro un documento che qualcuno archivia):

```
supabase functions deploy contratto-master-firmato --project-ref snhvvipszhfllrgemsdu
supabase functions deploy crm-campagna-invia --project-ref snhvvipszhfllrgemsdu
```

La seconda è quella in attesa dal 25/11: in produzione c'è ancora la **v2**
del 31/10 — verificato leggendo il file servito, che scrive gli id di
Resend **uno per uno** invece di passare da `crm_campagna_segna_inviate`,
cioè la finestra cieca di secondi in cui gli avvisi si perdevano è ancora
aperta. Tutte e due passano `deno check`.

**Ricontrollato il 28/11/2026, e niente è cambiato:** delle funzioni vive
`contratto-master-firmato` **continua a non esserci** e
`crm-campagna-invia` è ancora la **v2** del 31/10; la CLI su questa
macchina è autenticata e il progetto collegato (`supabase projects list`
risponde, `Elitederma-Genyon` linked), e `deno check` è verde su tutte e
due — quindi non manca niente, manca il comando. Nel frattempo le firme
senza copia sono passate da una a cinque (vedi sopra). Riprovato il
deploy: negato di nuovo dal classificatore.

**E il riallineamento orario gira a vuoto, per la ragione già scritta:**
il cron `campagne-stati-in-pari` ha girato il 28/11 alle 11:40 con esito
`succeeded`, ma **150 destinatari restano fermi su «inviata» dal 24/11**.
`crm-campagna-riallinea` ricade su `RESEND_API_KEY` quando
`RESEND_API_KEY_LETTURA` non c'è, quella chiave non sa **leggere**, e la
funzione si ferma al primo 401 dicendo perché. Gli avvisi parcheggiati
non applicati sono **zero**, quindi `email-eventi` v15 fa la sua parte:
quello che manca è solo la chiave «Full access». Finché non c'è, quelle
150 righe non dicono «non arrivata» — dicono «non lo sappiamo».

Prove in `prove/chi-ha-aperto-il-contratto.test.jsx` (+3) e
`prove/errore-funzione.test.jsx`: il 404 della piattaforma che dice la
cosa giusta, un rifiuto vero della funzione che si legge per quello che
dice, lo stesso errore letto **due volte** senza perdere il motivo, e la
riga del firmato senza copia. **Provata rossa** rimettendo
`data?.errore || error?.message`.

### Il buono Amazon verificato risultava non verificato (16/11/2026)

Dalla logistica: «quando clicchiamo il tasto con cui diciamo che abbiamo
verificato il pagamento con buono Amazon, compare "La verifica non è
stata scritta: forse qualcun altro l'ha già fatta", ma nessun altro
l'ha fatta e non possiamo proseguire».

**Misurato prima di toccare niente, e il messaggio diceva il vero a
metà:** la verifica *era* scritta — `pagamento_verificato_il` su
POS-1794752606485, alle 10:54 di quel giorno, con il nome di chi aveva
premuto. **L'aveva scritta lui stesso, al primo tocco.** Il secondo
tocco non trovava più niente da scrivere (`.is("pagamento_verificato_il",
null)`, perché una verifica fatta non si riscrive), zero righe, e
l'avviso dava la colpa a un collega.

**La causa vera è un piano più sotto: il caricatore di `vendite_shop`
elenca le colonne una per una, e quelle due non erano nell'elenco.** Dal
12/09/2026 quella lettura non è più `select("*")` — serviva a non
portarsi dietro 4 MB di storico a ogni apertura — e il lavoro del
23/10/2026 sul buono Amazon ha aggiunto le colonne al database senza
aggiungerle lì. **Una colonna che manca in quell'elenco non dà nessun
errore: arriva `undefined`**, e tre punti dell'app leggono quel vuoto
come «non verificato» — il tasto che resta «In attesa di verifica
pagamento», il blocco di «Spedita» in Ordini in arrivo e quello in
Spedizioni POS. Il pacco non poteva partire da nessuna delle due strade.

**Nello stesso elenco mancava `pagamento_codice`**, trovato di fianco e
dello stesso giorno: senza, la pastiglia «pagato con Stripe» e il
dettaglio ordine (23/10/2026) riconoscevano un incasso solo quando il
pagamento portava `vendita_id`, e non quando lo legava il codice.
Aggiunte tutte e tre.

**Perché le prove non l'avevano preso, ed è la parte che insegna.**
`prove/buono-amazon-si-verifica-in-logistica.test.jsx` monta la pagina
con una vendita *che il campo ce l'ha*: il componente è sempre stato
giusto. Il difetto non stava in un componente, stava **fra il database e
tutti i componenti insieme**, e lì non arriva nessuna prova che monti
una pagina. Ora una prova legge il sorgente, prende l'elenco delle
colonne di `vendite_shop` e pretende che contenga quelle che la
logistica legge da una vendita. È la stessa famiglia di «elenco vuoto =
tabella non chiesta»: **campo assente = colonna non chiesta**, e si
riconosce dal fatto che la pagina mostra con sicurezza il contrario di
quello che dice il database.

E l'avviso non accusa più nessuno: dice che l'ordine risulta già
verificato e che la pagina si ricarica per mostrarlo.

**Una prova rossa trovata per strada, la seconda in due giorni.**
`prove/vendita-fiera.test.jsx` montava il flag con la Fiera di Napoli
del 7-9 novembre: il componente il giorno di oggi se lo legge da solo, e
il 16/11 quella fiera è uscita dalla coda dei sette giorni
(`GIORNI_DI_CODA`) — la tendina con due fiere non compariva più. Le
fiere di quelle prove adesso nascono rispetto a oggi. **Una data scritta
a calendario in una prova è una prova con una scadenza.**

### «Tipologie di kit» sul mockup, e la quantità che mancava (15/11/2026)

Il titolare, con il secondo mockup: «nella pagina "Tipologie di kit"
applica questo mockup». Stessa famiglia del lavoro sulla lista di
allestimento, stesse misure (`ALLESTIMENTO`), e una cosa che non è
grafica.

- **Gli accessori didattica sono bande che si aprono.** Erano trenta
  righe in fila sotto le loro intestazioni: tre schermate da scorrere
  per arrivare al tasto sotto. Ora ogni reparto è una banda crema con la
  sua icona, il nome e una pastiglia che dice **quanti prodotti
  contiene anche da chiusa** — l'indice si legge in un colpo e si apre
  quello che serve. Resta aperta **la prima**, così la pagina mostra di
  che cosa sono fatte le bande invece di presentarsi tutta chiusa.
- **E dentro c'è la quantità, che da qui non si poteva scrivere.** Ogni
  accessorio nasceva a 1 e restava a 1; quel numero non è decorativo, è
  **quello che la logistica si ritrova già scritto nella casella di ogni
  edizione** (`accessoriDaElencare`), e chi lo voleva diverso lo
  correggeva a mano su ogni classe. Ora c'è il contatore a freccette,
  come in Logistica, e la scrittura conta le righe cambiate
  (`.select("id")`): un update senza select dice «va bene» anche quando
  non ha toccato niente.
- **L'icona della banda è decorazione, con un ripiego.** Una mappa su
  qualche parola del nome (consumabili, hennè, stampe, uncategorized) e
  la scatola per tutto il resto: i reparti sono un dato che cambia, e
  una mappa che non li copre tutti deve restare una mappa incompleta,
  non un buco nella pagina.
- **Il resto è peso.** Il filo oro fra il tasto «Impostazioni» e il
  titolo, i tre tasti del corso come pastiglie con **«+ Nuovo
  pacchetto» pieno** (fra tre tasti affiancati uno solo crea qualcosa, ed
  è quello che si cerca), il nome del pacchetto da 14,5 a 17, e il
  **cestino al posto della crocetta**: una ✕ accanto a quattro pastiglie
  si legge come «chiudi», e quel tasto cancella un pacchetto.

**E dentro ogni reparto i prodotti sono in ordine alfabetico**
(15/11/2026: «tutti i prodotti nelle varie categorie del materiale
presente dei kit deve essere in ordine alfabetico sotto ad ogni
categoria»). Arrivavano nell'ordine in cui le righe erano state
scritte, cioè in nessun ordine: dentro LAMINAZIONE, con tredici
boccette che si somigliano, trovare quella che si ha in mano voleva
dire leggerle tutte. Si ordina dentro `raggruppaPerReparto`, in un
posto solo, perché le liste sono tre — il contenuto di un kit, gli
accessori didattica e la raccolta in logistica — e una ordinata accanto
a due a caso sembra un difetto. Con `numeric: true`, o «N2» verrebbe
dopo «N10». Il parametro `nomeDi` è facoltativo: chi non lo passa tiene
l'ordine che gli arriva.

**Il cestino al posto della crocetta, in tutte e due le liste**
(15/11/2026: «qui sulle liste sostituisci la X rossa con l'iconcina del
cestino e prima di eliminare il prodotto chiedi conferma»). La domanda
**c'era già** — `confermaCancellazione`, dall'11/11 — e adesso ci sono
anche le prove che la premono: finché nessuno preme quel tasto in una
prova, «chiede» resta una cosa che si crede, non una che si sa.

**E di fianco è saltato fuori un gesto che non chiedeva niente**: la
crocetta che toglie una consulenza dall'allestimento (Logistica). Il
guardiano delle cancellazioni dell'11/11 riconosce i gesti dal **nome**
della funzione, e questa si chiama `impostaQuantitaConsulenza` — un nome
che non dice che a zero la riga sparisce. Adesso chiede, nominando la
consulenza, e ha il cestino come le altre.

**«+ Aggiungi accessorio»** (15/11/2026, chiesto subito dopo). La
casella per cercare un prodotto stava sempre aperta in cima alla scheda:
chi arrivava per guardare l'elenco si trovava davanti una ricerca, e chi
voleva aggiungere non aveva un gesto da cercare — doveva **capire** che
quella casella serviva a quello. Ora c'è un tasto che lo dice, e sotto,
quando si preme, le due strade per aggiungere: un prodotto per volta dal
magazzino, o la lista intera di un altro corso.

Prove in `prove/kit-per-reparto.test.jsx` (23): le bande ci sono tutte,
la prima aperta, la pastiglia conta anche da chiusa, premere la seconda
mostra le sue righe, la quantità scrive davvero, il cestino chiede e col
«no» non cancella niente, e la ricerca compare solo dal tasto.

### La lista di allestimento, ridisegnata sul mockup (15/11/2026)

Il titolare, con un mockup in mano: «rifai il design della pagina
rispettando a perfezione la mia proposta, con particolare attenzione
alla grandezza delle icone e dei numeri rispetto al testo e al rispetto
della grandezza dei titoli».

**Quello che è cambiato non è la decorazione, è la gerarchia.** Chi apre
quella pagina ha una domanda sola — quanta roba preparo — e doveva
ricavarla da etichette tutte della stessa misura: il nome del corso 19,
il titolo della lista 12,5 in maiuscoletto, i conti 16, le intestazioni
di colonna 10,5. Tutto importante vuol dire niente importante. Adesso:

| Cosa | Misura | Perché |
|---|---|---|
| i due conti in cima | 30 | sono la risposta alla domanda per cui si apre la pagina |
| i conti di riga e i totali | 24 | si leggono per primi, prima del nome |
| «Lista di allestimento» | 26 | è il titolo della pagina, non un'etichetta |
| «01 KIT DIDATTICI» | 17 | il gradino sotto |
| il nome di un articolo | 15 | |
| intestazioni di colonna e note | 11,5–12 | testo di servizio, grigio |

Le misure stanno in **una costante sola** (`ALLESTIMENTO` in App.jsx) e
le leggono tutte e tre le sezioni: due blocchi che si somigliano al 90%
ma hanno tre numeri diversi si notano, e si correggono in due posti.
Stessa cosa per la griglia delle quattro colonne (`grigliaAllestimento`),
scritta una volta per l'intestazione e per le righe — due copie si
disallineano al primo nome lungo.

Com'è fatta adesso: **intestazione** (la tessera della data, il filo oro,
il nome del corso in maiuscolo e la città sotto, i due tasti impilati a
destra), **i due conti** in una fascia crema con le icone in un tondo
bianco — Allievi iscritti e Kit da preparare — e poi le **sezioni
numerate**, ognuna una scheda bianca con la sua banda: `01 Kit
didattici` (Articolo · Iscritti · Riserva · Totale), `02 Dermografi`
(Modello · Allievi · Riserva · Totale), `03 Abbigliamento` (Magliette
totali e le pastiglie delle taglie). In fondo la barra **Specifiche
degli allievi**, chiusa, che si apre sulla riga per persona.

Quattro decisioni:

- **Il totale è una colonna, e non c'era.** «8 iscritti» e «2 di
  riserva» erano due numeri da sommare a mente, e quello che parte è la
  somma. Il conto in cima è lo stesso di `totaleKitPerEdizione`, cioè
  quello che il magazzino scarica: un secondo calcolo direbbe un altro
  numero.
- **La numerazione si conta, non si scrive.** I dermografi hanno la loro
  sezione solo dove il corso li manda (`prevede_dermografi_sicurezza`):
  saltare da 01 a 03 farebbe cercare una sezione che non esiste, quindi
  senza dermografi l'abbigliamento è 02.
- **Le magliette sono uscite da dentro l'elenco degli iscritti.** Il
  totale per taglia serve a chi va allo scaffale, e stava in fondo a una
  lista chiusa dietro un tasto. La riga per persona resta, dove serve a
  chi riempie una scatola per volta — **dal 15/11/2026 dentro la stessa
  scheda**, dietro la parola «Dettagli» accanto a «Magliette totali»:
  la barra «Specifiche degli allievi» che stava sotto era una seconda
  scheda per la stessa cosa, con la sua icona, il suo bordo e il suo
  conto di allievi. Una parola e basta, perche' li' accanto c'e' il
  numero grande, ed e' quello che si guarda.
- **Il riepilogo «8 KIT KIT COLORI / 8 KIT TOTALI» è stato tolto**
  (`RiepilogoKitPacchetti`, che lo usava solo questa pagina): quelle
  stesse quantità adesso si leggono riga per riga nella sezione 01, con
  il totale accanto. Una colonnina che ripete quello che c'è due
  centimetri sotto è rumore.

**E la coda della pagina è la sezione 04** (15/11/2026, secondo
mockup: «prosegui e rifai anche l'ultima parte della pagina»). Erano
tre blocchi di fila senza niente che li tenesse insieme — accessori
didattica, consulenze, prodotti extra — con due tasti tratteggiati
sparsi in mezzo. Per chi prepara sono la stessa cosa: **quello che va
nella scatola oltre ai kit**. Adesso sono una scheda sola, «04
Accessori per il corso», con le righe tutte della stessa forma (foto
incorniciata, nome in grassetto, contatore a freccette a destra) e i
**due tasti che aggiungono affiancati in fondo**, dove si arriva dopo
aver guardato cosa c'è già. Consulenze ed extra tengono la loro
sottointestazione grigia e i loro comandi — «Da vendere», la crocetta —
e la casella della quantità è diventata lo stesso contatore degli
accessori: tre modi di scrivere un numero nella stessa scheda erano
tre, non uno. Quando una delle due ricerche si apre prende il posto del
suo tasto e basta: chi cerca una consulenza non ha smesso di poter
aggiungere un extra.

**«Componi kit» sta in un posto solo** (15/11/2026, detto davanti alla
scheda: «togli il tasto "componi kit": quel tasto si trova solo nella
sezione prepara, dopo che hai messo da parte tutti i materiali»).
Comporre le buste è il gesto **dopo** la raccolta, e un tasto che lo
offre prima invita a cominciare dalla fine. Ora sta in cima alla pagina
«Prepara», dove arriva chi ha appena finito di raccogliere, dice a che
punto sono i kit («Componi i kit · 1/2 →») e **si accende in verde
quando non resta più niente da prendere**. Non si spegne mai, però: un
prodotto in attesa di ricezione non deve impedire di riempire le buste
che si possono già riempire.

**E il pannello ha un fondo suo** (15/11/2026): lo stesso crema della
scheda scelta a sinistra (`FONDO_ALLESTIMENTO` = `#FBF3E4`, letto anche da
`RigaCorsoLogistica`). Le due metà della pagina parlano dello stesso
corso: due crema vicini ma diversi si leggono come due cose diverse, e
nessuno sa quale delle due sia sbagliata. Su una scheda bianca come
tutto il resto le sezioni bianche non si staccavano da niente; adesso
il bianco è quello su cui si lavora, e il fondo è solo il foglio sotto.
La fascia dei due conti resta grigio-crema, o su quel fondo sparirebbe.

**Le bande delle sezioni sono blu scure con il testo bianco**
(15/11/2026: «il fondo deve essere blu scuro e il testo bianco, a parte
l'icona del numero che resta uguale»). Erano crema come la scheda che
le contiene tutte: quattro bande di un colore che c'è già sotto non
dividevano niente, e la pagina si leggeva come un elenco solo. Il
numero resta nella sua pastiglia oro — è l'indice, e sul blu si vede
meglio di prima.

**La lista parte dal corso che si è scelto** (15/11/2026: «quando
selezioni un corso, la lista di preparazione relativa sia graficamente
collegata al corso e parta sempre da quel corso a scendere, non
attaccata in alto»). Il pannello stava incollato in cima, e con otto
corsi in colonna quello scelto poteva essere il sesto: si premeva una
scheda a metà pagina e la risposta compariva due schermate più su,
senza niente che dicesse che le due cose fossero la stessa. Adesso
scende fino alla riga della sua scheda, e nel vuoto fra le due colonne
c'è una **striscia dello stesso crema** (`data-ponte-corso`) alta
quanto la scheda, che le tiene insieme.

**E la scheda scelta ha il bordo oro** (15/11/2026): il solo fondo
crema non bastava più, perché lo stesso crema sta anche nel pannello
accanto e nella striscia che li unisce — a colpo d'occhio non si vedeva
più dove finisce la scheda. Il bordo lo dice senza aggiungere una
parola, e il pixel in più per lato lo recupera il padding: la misura
dell'aggancio viene dal DOM, quindi segue da sé.

**La striscia passa DIETRO, e le schede restano tonde.** La prima
versione squadrava il fianco della scheda scelta per farne una forma
sola col pannello — un vassoio a elle: il titolare l'ha scartata («gli
angoli della scheda di sinistra non tornano arrotondati»). Adesso il
nastro sta sotto (`zIndex: 0`, le due colonne a 1), sborda di dodici
pixel per lato così nessuno dei due angoli tondi lascia uno spiraglio,
e si vede solo nel vuoto fra le colonne. Il pannello prende lo stesso
bordo oro della scheda, e tutti e due restano tondi da quattro parti.

**E la data non si scrive due volte** («avevo fatto delle modifiche al
contenuto delle schede eliminando la doppia data»). Da quando il
pannello è attaccato alla scheda del suo corso, quella scheda ha già
tessera della data, nome e città a cinque centimetri: ripeterli era
un'intestazione che non diceva niente di nuovo e allontanava la lista.
Via, e **«PREPARA» sale accanto ai due conti** — si legge quanto c'è da
fare e lì si preme. L'intestazione resta dove il pannello sta da solo:
sul telefono, e quando nessuna scheda è agganciata, perché lì non lo
dice nessun altro.

**La misura si prende dal DOM, non si calcola**: l'altezza di una
scheda dipende da quante fasi ha, se la lista mancanti è aperta, se c'è
la gestione rientro — un conto a mano sbaglierebbe al primo corso
diverso dagli altri. Si rimisura con un `ResizeObserver` sulla griglia e
sul ridimensionamento della finestra, e lo stato si riscrive solo se i
numeri sono cambiati, o il pannello che si allunga rifarebbe partire la
misura all'infinito. Su telefono non vale: le colonne non sono
affiancate.

**E la tessera della data è una sola** (`TesseraData`, «il numero della
data della cella di destra deve avere lo stesso stile di quello della
cella di sinistra»): la usano la cella dell'elenco e il pannello
accanto. Due tessere disegnate in due punti si scostano al primo
ritocco, e stanno una accanto all'altra sulla stessa schermata.

**E le righe sono compatte** (15/11/2026: «c'e' troppo spazio bianco
sopra e sotto a ogni prodotto, gli elenchi diventano troppo lunghi»).
Una riga alta 60 px per quindici accessori sono tre schermate per una
lista che si legge in una. L'altezza la decideva **la foto**, 42 px,
non quello che su quella riga si fa: adesso la foto e' 32, il contatore
e' il modello compatto (30) come nella sezione dei kit, e sopra e sotto
restano 4 px. La riga la decide il contatore, perche' e' il pezzo che
si preme col dito e sotto i 30 px non deve scendere.

**E le tre liste della sezione 04 sono in ordine alfabetico**
(15/11/2026: «questi accessori vanno in ordine alfabetico»).
Arrivavano nell'ordine in cui le righe erano state scritte sulla scheda
del corso, cioè in nessun ordine: con quindici righe fra cui tre tipi di
guanti che si somigliano, trovare quello che si ha in mano voleva dire
leggerle tutte. Vale per accessori, consulenze ed extra insieme — una
lista ordinata accanto a due a caso sembra un difetto.

Prove in `prove/lista-allestimento.test.jsx` (16), con il pannello
montato: i due conti, le tre sezioni col loro numero e le loro colonne,
la numerazione che non salta, il totale che è iscritti + riserva, le
taglie, la barra che si apre — e **due prove sulla gerarchia**: il
numero di riga più grande del nome che accompagna, e i tre titoli in
ordine di grandezza. Senza quelle, la prima modifica distratta rimette
le cose come stavano e non se ne accorge nessuno. Quello che le prove
**non** vedono è l'impaginazione vera: jsdom non impagina, e il
confronto col mockup si fa con gli occhi.

### Le fasi di un corso sono una linea, non quattro tasti (15/11/2026)

Il titolare, con un mockup: «in spedizioni corsi ridisegna le celle dei
corsi con questa grafica e con questo criterio. Come vedi i pulsanti
rossi esistono solo per le fasi ancora da fare, poi diventano cerchietti
verdi».

**Una fase fatta non è più una cosa da fare, quindi non merita un
tasto.** Erano quattro pastiglie affiancate, tutte colorate e tutte
della stessa misura: tre verdi e una rossa, e per sapere a che punto
fosse un corso bisognava leggerle tutte. Adesso sono una **linea**: un
cerchietto per tappa, verde con la spunta dove è fatto, l'etichetta
grigia sotto; rosso con «!» e la pastiglia rosa dove c'è ancora da
lavorare. Il rosso si vede da lontano, che è tutto il suo mestiere.

- **Rossa è una sola, ed è una decisione del titolare.** Le fasi più in
  là restano cerchietti grigi: rosso vuol dire «tocca a questa adesso»,
  e su un corso appena nato tre pastiglie rosse di fila direbbero tre
  urgenze dove ce n'è una.
- **Il filo è fatto di due mezze linee per tappa**, così non esce dal
  primo cerchietto né oltre l'ultimo, e ogni tratto dice da solo se quel
  pezzo di strada è stato fatto (verde) o no (grigio).
- **La freccia «›» della testata apre il corso a destra**, cioè fa
  quello che fa premere la scheda — che resta premibile, ma un bordo che
  si preme non lo vede nessuno. **Non** è il passo indietro: quello è
  scritto, «← Indietro», perché una freccia nuda in una fila di
  cerchietti non dice che cosa disfa, e **sta in fondo alla riga dei
  cerchietti**, non sotto la linea: sotto, in mezzo alle etichette,
  sembra l'etichetta di una quinta tappa (corretto dal titolare lo
  stesso giorno).
- **Le etichette sono 13 e vanno a capo su due righe.** A 11 erano
  troppo piccole.
- **E dal secondo mockup («rispettando al pixel ogni dettaglio») la
  linea è fatta di DUE RIGHE incolonnate**: sopra i pallini uniti dal
  filo, sotto il nome di ogni tappa. Le due righe usano la **stessa
  griglia** (`repeat(n, 1fr)`): scritte con due misure diverse, il
  pallino si scollerebbe dalla sua etichetta al primo nome lungo.
- **La nuvola è SOLO della fase da fare, e nessuna tappa ha un'icona**
  (corretto due volte dal titolare lo stesso giorno: «elimina le icone e
  le celle verdi intorno al testo, scrivi solo il testo sotto l'icona di
  spunta verde», poi «anche in queste nuvole rosse devi togliere l'icona
  e il testo non deve uscire dalla nuvola»). Una fase fatta è già detta
  dal pallino verde e una da fare dal pallino rosso: l'icona accanto al
  nome è la terza volta che si dice la stessa cosa, e in una colonna
  stretta si prendeva metà riga — il nome restava con due parole per
  riga e usciva dal riquadro. Sotto il pallino c'è il nome e basta,
  centrato, con `box-sizing: border-box` e `overflow-wrap: anywhere` che
  lo tengono dentro la nuvola anche quando è una parola sola più lunga
  della colonna. `ICONA_FASE` è stata cancellata.
- **Tutte le date sono blu** (deciso dal titolare: «tutte le date dei
  corsi avranno lo stesso colore blu»). Era `corso.colore`: sei corsi in
  colonna erano sei tessere di sei colori, e il colore — che serve a
  riconoscere un corso nel calendario — qui diventava la cosa più grossa
  della pagina senza dire niente che il nome, due centimetri a destra,
  non dicesse già. La tessera è navy con il bordo oro; accanto un filo
  oro la separa dal nome, scritto **in maiuscolo**; i kit stanno in una
  pastiglia oro con l'icona della scatola.
- **La scritta rossa o verde sotto «N KIT» è sparita** («Verifica pacco
  a destinazione»): la diceva la stessa cosa della linea, e scritta due
  volte era una da leggere e una da saltare. Resta come suggerimento
  sulla freccia.
- **La stessa linea vale per i corsi in sede centrale** (tre tappe) e
  per il **viaggio di ritorno** della «Gestione rientro»: due disegni
  per la stessa cosa si leggono come due cose diverse. `PillaFaseLogistica`
  e `TastoFaseSede` sono state cancellate, non lasciate lì.
- Restano dov'erano la **lista mancanti**, la spunta «Gestione rientro»
  e il link «Cosa torna in magazzino →», e resta la banda rossa
  «Magazzino in movimento» che prende il posto della linea mentre lo
  scarico lavora (`BandaMagazzinoInMovimento`, scritta una volta per
  tutte e due le strade).

Prove in `prove/fasi-a-linea.test.jsx` (14): chi è verde, chi è rosso e
chi è grigio nei tre momenti di un corso, la rossa che si preme e la
futura che non fa niente, «Indietro» che torna di una fase e che su un
corso appena nato non c'è, la freccia che apre e non disfa, le tre
tappe della sede e la banda del magazzino.

### Composizione kit, e il prodotto che non è ancora arrivato (15/11/2026)

Il titolare: «aggiungi la pagina "Composizione kit", che si apre dopo la
raccolta del materiale […] Ogni blocco ha come titolo la quantità e il
nome del kit (es. "10 kit PMU Pro") e sotto la lista dei prodotti che Raf
deve mettere in ciascuna busta». E, nella raccolta: «un nuovo pulsante, a
destra del flag, "In attesa di ricezione", che colora la riga di
arancione […] Finché la lista mancanti di un corso non è vuota, il
pulsante "Pacco preparato" di quel corso resta disattivato».

**Sono due domande diverse sullo stesso materiale.** La raccolta
(30/10/2026) risponde a «quanti pezzi in tutto prendo dallo scaffale» —
7 aghi, una riga per prodotto, le quantità già sommate su tutti i kit. La
composizione risponde a «quanti ne metto in OGNI busta» — 2, il numero
scritto nella distinta del pacchetto, quello che la mano ripete dieci
volte. Un numero solo per tutte e due le domande vorrebbe dire sbagliarne
una delle due.

Le quantità dei kit arrivano da **`componiSpedizione`**, la stessa
fotografia da cui nasce la raccolta: due conti separati vorrebbero dire
una lista che manda a prendere sei pelli e un'altra che ne fa mettere
sette nelle buste. Una prova confronta le due strade sugli stessi pezzi.

**«In attesa di ricezione» è un TERZO stato, non il contrario di
«preso».** Per questo ha una mappa sua (`logistica_kit_edizioni.in_attesa`,
migrazione `20261115100000`) e non un valore dentro `checklist`, dove
qualunque cosa scritta vuol dire «preso». La riga diventa arancione, e il
flag verde resta dov'è: è con quello che si dice «è arrivato». I due
gesti si escludono a vicenda, perché una riga verde e arancione insieme
non vorrebbe dire niente.

Quattro decisioni:

- **Arancione non ferma il lavoro.** Si continua a raccogliere e a
  comporre le buste: un pezzo in arrivo non blocca le mani, blocca una
  cosa sola — **dichiarare preparato un pacco a cui manca un pezzo**. È
  il primo gesto della fila, quello che scarica il magazzino e congela la
  fotografia della spedizione: dirlo con un buco dentro vuol dire far
  partire una scatola che qualcuno sapeva già incompleta.
- **La lista mancanti sta sulla riga del corso**, non dentro il pannello:
  è lì che si preme il tasto che blocca, e un avviso che vive in un'altra
  pagina è un avviso che non si legge. Dice quale prodotto, **in quale
  kit** e in che quantità («7 × Aghi 1RL — 6 per PMU Pro · 1 per PMU
  Base»), perché la domanda di chi guarda è se aspettare o comporre le
  buste a metà.
- **Il divieto non vive solo nel tasto.** Lo ricontrollano
  `cambiaFaseLogistica` e `preparaMateriale` (il gemello dei corsi in sede
  centrale, dove «Materiale preparato» vuol dire la stessa cosa con
  un'altra parola). Chi programma passa comunque, come su ogni altra
  serratura di questa pagina: quando il dato e la realtà non coincidono
  qualcuno deve poterli riallineare.
- **Una chiave in attesa su un prodotto uscito dal pacco non blocca per
  sempre.** `listaMancanti` guarda sempre la raccolta **di adesso**: se
  un'iscritta cambia pacchetto e quel prodotto non serve più, la riga
  sparisce da sola invece di tenere fermo un corso per un pezzo che
  nessuno aspetta più.

Due note di forma. La riga della raccolta **non è più un tasto**: è una
riga con due tasti dentro (il flag, che resta largo quanto tutta la riga
e si prende col pollice senza mirare, e «In attesa» a destra) — un tasto
dentro un tasto il browser non lo accetta. E un **kit senza distinta
resta in elenco** e lo dice: farlo sparire vorrebbe dire che chi prepara
cerca un blocco che non c'è e non sa perché (la stessa regola del bundle
aperto a vuoto del 6/11).

**E un extra che il pacco sta già portando lo dice prima** (15/11/2026,
chiesto lo stesso giorno: «se Raf aggiunge "prodotto extra o da
vendita" e quel prodotto è già elencato tra quelli presenti dei kit, il
sistema deve avvisare con un popup»). Il rischio non è estetico: un
extra scarica il magazzino come tutto il resto, quindi lo stesso
prodotto aggiunto due volte esce due volte — e la seconda nessuno la
mette in dubbio, perché l'ha scritta qualcuno apposta. «Ruota colori»
sta nella distinta del Kit Colori **e** fra gli accessori didattica: è
esattamente il caso. Ora l'elenco della ricerca scrive «già nel pacco: 5
pezzi · 5 dai kit» sotto il nome, e premendo si apre la domanda —
quanti pezzi, di quale prodotto, da dove, e «Sei sicuro di aggiungerne
altri?» con sì e no. Con «no» non si aggiunge niente e la ricerca resta
aperta dov'era. **Un prodotto che nel pacco non c'è non chiede niente**:
un avviso che compare sempre si impara a saltare, e si porta dietro
anche quelli che contano. I pezzi dei kit si contano dai blocchi della
composizione — lo stesso conto che riempie le buste — e quelli degli
accessori dalla quantità che partirà davvero, scritta a mano se c'è.

«Terminato», in cima alla composizione, **chiude e basta**: non dichiara
niente. Quello che è fatto lo dicono i tasti verdi dei blocchi, uno per
kit (`kit_composti`), che si disfano con lo stesso dito.

Prove in `prove/composizione-kit.test.jsx` (19): il conto e la sua
coincidenza con la raccolta, le due pagine montate per davvero, e la
riga del corso — la lista mancanti con i kit e le quantità, la pillola
che bloccata non avanza, e che vuota la lista il pacco si dichiara
preparato come sempre.

**Una prova rossa trovata per strada, e non era questa.**
`prove/classe-dal-venditore.test.jsx` fissava una classe al **14/11/2026**:
«domani» il giorno in cui è nata, ieri il giorno dopo — e l'elenco dei
corsi programmati restava vuoto. Una data scritta a calendario in una
prova scade da sola; adesso è *fra un mese da oggi*, e la prova non ha
più una data di scadenza.

### Più di una slide per corso (14/11/2026)

Il titolare: «in associa slide al corso avrei bisogno, una volta
inserita la prima slide del corso, di un segno + che permetta di
caricare una seconda slide per lo stesso corso».

**Il «+» è la punta; sotto c'era che le slide erano una sola e scritte
in due posti.** Il PDF in tre colonne di `corsi`
(`slide_pdf_path/_nome/_caricato_il`), il link in una riga di
`impostazioni_layout_tabelle` (chiave `slide_link_corsi`, una mappa
corso → indirizzo). Da lì veniva la regola «o il PDF o il link, mai
tutti e due», scritta nel browser: non era una scelta, era il fatto che
il posto fosse **uno solo per tipo**.

Adesso le slide sono **righe** di `corsi_slide` (migrazione
`20261114110000`): `tipo` pdf|link, `titolo`, `percorso`+`nome` oppure
`url`, `ordine`. Quante ne servono, dei due tipi insieme, in fila. Un
vincolo nel database (`corsi_slide_pdf_o_link`) impedisce la riga a
metà, che esisterebbe senza vedersi da nessuna parte — il modo in cui
una slide sparisce senza errori.

**I due posti di prima sono stati chiusi nello stesso giro**: le tre
colonne di `corsi` sono state eliminate e la riga delle impostazioni
cancellata, dopo aver travasato **4 PDF e 14 link su 18 corsi** — lo
stesso 18 che la pagina scriveva prima della migrazione. Una colonna che
sembra viva e non lo è è peggio di una che manca; il rollback, che
ricostruisce tutti e due i posti dalla prima slide di ogni corso, è
scritto dentro il file — e dice che tornando indietro **si perdono le
slide oltre la prima**.

Quattro decisioni:

- **PDF e link stanno nella stessa fila.** Per la master sono la stessa
  cosa — quello che proietta in aula — e due liste separate vorrebbero
  dire due ordini che non si parlano. Le slide nuove si **accodano**:
  l'ordine lo decide chi carica, caricando.
- **Il titolo è facoltativo, ed è il prezzo di ammissione della
  richiesta.** Con due link accanto, due tasti «Apri link» identici
  sulla scheda della master non dicono quale sia quale — e un link, a
  differenza di un file, un nome suo non ce l'ha. `nomeSlide` sceglie:
  il titolo, poi il nome del file, poi «Slide 1», «Slide 2». Con **una**
  sola slide senza titolo si legge quello che si è sempre letto —
  «Apri link», «Scarica le slide» — perché dare un nome a una cosa sola
  è un'informazione che non serve.
- **Un riquadro oro solo, con dentro una riga per link**, e non un
  riquadro per link: «SLIDE CORSO» scritto tre volte di fila su una
  scheda che ha già sei tasti è rumore.
- **Le due finestre non cambiano**: i PDF compaiono una settimana prima
  dell'inizio e spariscono con l'ultimo giorno; i link ci sono sempre.
  La regola vive in `SlideDelCorsoMaster`, in un posto solo, perché la
  scheda la disegnano **due** pagine (dashboard master e dashboard
  assistente) e due copie vorrebbero dire sette giorni di qua e nessuna
  di là.

Nella pagina di Setting ogni corso ha le sue slide numerate, con la
casella del nome che si salva uscendo (come il nome di un pacchetto: non
c'è niente da confermare, e un tasto «Salva» per una parola facoltativa
è un tasto che non si preme), e i due tasti in alto a destra che da
«Carica PDF»/«Carica link» diventano **«+ PDF»/«+ Link»** appena una
slide c'è. Togliere **chiede**, e la domanda nomina quale: davanti a tre
righe «sei sicuro» non dice niente. Il file si cancella dal secchio solo
**dopo** che la riga è sparita davvero, e un upload la cui riga non si
scrive viene tolto dal secchio: al contrario resterebbe un file che
nessuno può più collegare a niente.

**`corsi_slide` va chiesta** nella mappa delle viste di `App.jsx` per
`slidecorsi`, `dashboardmaster` e `dashboardassistente` — la regola di
sempre: elenco vuoto = tabella non chiesta.

Prove in `prove/piu-slide-per-corso.test.jsx` (16): l'ordine e i nomi, la
pagina montata (il «+» che compare solo dove una slide c'è già, il
secondo link che scrive una riga nuova con `ordine` in fondo, il nome
che si salva, il togliere che chiede e col «no» non scrive), e la scheda
della master — un link solo che resta «Apri link», due che si
distinguono per nome, un tasto per PDF, e i PDF che fuori dalla finestra
spariscono mentre i link restano.

**Una cosa imparata dal banco:** una prova che fa uscire il fuoco da una
casella deve mandare **`focusout`**, non `blur`. React ascolta alla
radice e `blur` non bolle: la scrittura non parte mai e la prova sembra
accusare il codice.

### Un kit si spegne, e resta (14/11/2026)

Il titolare: «metti sulla barra di ogni kit un selettore che spegne il
kit e non lo renda più selezionabile quando iscrivi gli allievi. Il kit
continua ad esistere per la logistica e gli allievi già iscritti mentre
non si vedrà più per gli allievi futuri dal momento che il selettore
sarà spento.»

**C'era un modo solo di togliere un pacchetto dal listino, e faceva
troppo.** Il cestino: cancella la riga, e sulle iscrizioni che lo
avevano scelto resta il solo nome, marcato «non più in elenco» — da lì
quegli allievi **non portano più nessun prodotto in preparazione**. Un
pacchetto che si smette di vendere non è un pacchetto che non esiste: le
classi di dicembre lo preparano ancora, e chi l'ha comprato a ottobre
l'ha comprato.

**Adesso è una levetta** (`kit_definizioni.attivo`, migrazione
`20261114100000`), per prima sulla barra del pacchetto perché comanda su
tutto quello che segue. Spento, il nome si barra e accanto compare «NON
SI VENDE PIÙ». Cambia **una cosa sola**: non si può più scegliere.

| Cosa | Kit spento | Kit cancellato |
|---|---|---|
| la distinta | c'è | non c'è più |
| la logistica lo prepara | sì | no |
| il costo della classe lo conta | sì | no |
| chi l'ha già comprato | ce l'ha, valido | ce l'ha come testo, senza prodotti |
| chi iscrive lo può scegliere | no | no |

Tre decisioni, e ognuna per un motivo:

- **Si filtra solo dove qualcuno STA SCEGLIENDO**, e sono due posti: la
  tendina «Pacchetto/Kit» della scheda di iscrizione e il «Kit da
  assegnare» dell'Advisor. Ogni altra lettura di `kit_definizioni` —
  fabbisogno, diplomi, costo del kit, messaggi, Assegnazione kit — legge
  per id o per nome quello che è **già stato scelto**, e filtrare lì
  vorrebbe dire far sparire del materiale dalla scatola di un'allieva
  perché qualcuno ha spento una levetta.
- **Il pacchetto già scritto su una scheda resta nella tendina**, con
  «— non più in vendita» accanto. Toglierlo vorrebbe dire che aprendo la
  scheda di un'allieva per tutt'altro il suo kit si svuota, e il primo
  salvataggio se lo porta via. E non è «non più in elenco»: quella frase
  dice «non porta nessun prodotto in preparazione», e qui sarebbe falsa
  — li porta tutti. Sotto la tendina c'è scritto.
- **Non si chiede conferma**, ed è la regola dell'11/11: spegnere non fa
  sparire niente e si disfa con lo stesso dito. Una domanda a cui si
  risponde sempre sì insegna a premere a occhi chiusi, e allora anche
  quella del cestino smette di proteggere.

**Una colonna mancante vale ACCESA** (`attivo === false`, non
`!attivo`): le 60 righe in archivio sono nate senza, e se `undefined`
contasse come spento nessun kit si potrebbe più scegliere. I divisori
non hanno la levetta: non sono pacchetti, sono righe di separazione, e
non si sceglie nessuno di loro.

Prove in `prove/kit-si-spegne.test.jsx` (9), con la pagina montata: la
levetta c'è su ogni pacchetto e non sui divisori, premuta scrive **solo**
`attivo` e solo su quel pacchetto (nessun prodotto, nessuna iscrizione),
a zero righe cambiate lo dice invece di far finta, e le due facce della
tendina — lo spento che sparisce, e quello già scelto che resta senza il
cartello sbagliato.

### Il tasto della master è un promemoria, non una scrittura contabile (12/11/2026)

Il titolare: «sulla scheda di ciascun corso, nella dashboard della master,
nel caso in cui questa master abbia incassato dei pagamenti in contanti, ci
dovrà essere un riepilogo con scritto "devi depositare euro". Dopodiché,
una volta che la master ha depositato, ci deve essere a fianco un tasto con
scritto "depositato", e quando la master schiaccia il tasto depositato si
accende un tasto sul riepilogo amministrativo di Stefano, Elena, John,
Chiara, con scritto "ricevuto deposito master euro", e la master a sua
volta nella dashboard il tasto deposita si trasforma in "conferma di
ricevuta" con vicino la data.»

**La prima versione, della mattina, faceva troppo** — e il titolare l'ha
corretta lo stesso giorno: «il tasto della master non fa operazioni
contabili, è solo una funzione di promemoria con cui la master segnala di
aver lasciato i soldi e l'amministrazione conferma di averli ricevuti», e
«i soldi non vanno a sommare in cassa, funge da deposito».

Quel tasto chiamava `chiudiContabilitaClasse`: scriveva
`busta_spedita_il`, **congelava** `busta_importo`, marcava col numero 1
tutte le vendite della classe e scriveva chi aveva chiuso. Cioè: dalla
dashboard di una master, dal telefono, si chiudeva la contabilità di una
classe — e da quel momento ogni vendita del giorno dopo apriva una
contabilità aggiuntiva. Nessuno l'aveva chiesto: la richiesta diceva
«segnala», e io avevo letto «chiudi».

**Adesso sono DUE DATE e nient'altro.** `deposito_master_il` (con
`deposito_master_da_id` e `deposito_master_importo`, quello che lei ha
dichiarato di aver lasciato) e `deposito_master_ricevuto_il`. Non chiudono
niente, non marcano nessuna vendita, non mettono niente in cassa:

| Chi | Dove | Gesto | Cosa scrive |
|---|---|---|---|
| la master | dashboard, scheda del corso | «Depositato» | `deposito_master_il`, chi e quanto — **un promemoria** |
| l'amministrazione | Riepilogo, riga sua | «Ricevuto deposito master € X» | `deposito_master_ricevuto_il` |
| la master | dashboard | legge «Conferma di ricevuta» con la data | niente |
| **l'amministrazione** | Riepilogo, i due tasti della busta | «Spedisci busta» / «Deposita in cassa» | **tutto il resto: è lei che chiude la contabilità e mette il contante in cassa** |

Cinque decisioni, e ognuna per un motivo:

- **Due colonne nuove, non quelle della busta.** Le date della busta hanno
  degli effetti: `busta_spedita_il` chiude la contabilità e fa nascere la
  busta 2, `busta_depositata_il` fa entrare il contante nella cassa
  contanti. Appoggiare un promemoria su una di loro vuol dire che un
  promemoria muove una cassa — che è esattamente il guasto da cui questa
  correzione viene.
- **I due tasti della busta non si travestono più.** Nella prima versione
  il tasto arancione, su una busta chiusa da una master, cambiava nome in
  «Ricevuto deposito master € X». Un tasto che a volte dichiara l'arrivo
  di una busta e a volte conferma la ricevuta di un promemoria sono due
  gesti travestiti da uno, e chi preme non può sapere quale sta facendo.
  Adesso il promemoria ha **una riga sua**, sopra i due tasti, perché è
  quello che si legge prima di decidere.
- **L'importo è uno, e lo calcola `contanteDaDepositare`** — la stessa
  funzione del Riepilogo amministrativo, cioè il «Cash pulito in busta».
  Sono gli stessi soldi, e due conti li farebbero diventare due cifre.
  Alla dichiarazione si **congela in `deposito_master_importo`**: è quello
  che lei ha detto di aver lasciato, e se i conti della classe si muovono
  domani il suo promemoria non deve cambiare da solo.
- **La riga c'è solo se c'è davvero del contante**, e nel Riepilogo solo
  se qualcuno ha dichiarato qualcosa. Una riga che dice «nessun deposito
  segnalato» su ogni classe si impara a saltare, e si porterebbe dietro
  anche quelle che contano.
- **Due passi indietro, uno per parte.** La master può togliere la sua
  segnalazione finché nessuno l'ha confermata; l'amministrazione può
  togliere la **sola** conferma, e la dichiarazione della master resta —
  è una cosa che ha detto lei, e chi si è sbagliato a confermare non
  cancella quello che ha dichiarato un'altra. Lo dice anche il database
  (`corsi_date_deposito_master_confermato_dopo`): una conferma non esiste
  senza la sua dichiarazione.

**E la colonna di stamattina è stata tolta.** `busta_spedita_da_master_id`
esisteva solo per dire «questa busta l'ha chiusa una master»: da adesso
nessuna master chiude nessuna busta. Misurato prima di toglierla: **zero
righe su 116** la avevano valorizzata. Una colonna che sembra viva e non
lo è è peggio di una che manca, perché chi apre la tabella ci ragiona
sopra.

**Quello che resta da sapere, ed è una conseguenza voluta:** il promemoria
e la contabilità possono dire due cose diverse. La master segnala di aver
lasciato 350 €, e la busta di quella classe può restare aperta per
giorni; oppure l'amministrazione chiude la busta a 300 € dopo aver
disposto dei pagamenti in contanti. **Non si allineano da soli**, e non
devono: uno è un messaggio fra due persone, l'altra è la cassa. Lo
scostamento fra l'importo dichiarato e quello della busta lo legge una
persona, che è la stessa regola del riquadro dello scostamento.

**E una cosa che NON è stata fatta:** non si registra **chi**, in
amministrazione, ha confermato di aver ricevuto il contante — solo la
data. Scriverlo vuol dire far arrivare l'operatore collegato fino a quel
pannello attraverso due pagine che oggi non lo conoscono. Su una stretta
di mano che riguarda del contante è un'informazione che vale: va chiesta,
non indovinata.

Migrazione `20261112200000_il_deposito_della_master_e_un_promemoria.sql`
(le quattro colonne, il vincolo, la colonna tolta, rollback dentro).
Prove in `prove/deposito-master.test.jsx` (19): il numero che coincide con
quello del Riepilogo, il promemoria che **non** si legge dalle date della
busta, i tre stati della scheda, i due passi indietro, la riga
dell'amministrazione separata dal tasto arancione — che su una busta in
viaggio continua a chiamarsi «Busta in viaggio» — e la dashboard montata
per davvero: premere «Depositato» scrive **le tre chiavi del promemoria e
nessun'altra**, e non marca nessuna vendita.

**Una prova rossa trovata strada facendo, e vale la lezione.** Togliendo
il travestimento ho tolto anche il parametro `etichetta` di `TastoBusta`,
convinto che fosse morto perché nessuno lo passava più nella prima busta.
Lo passano le **appendici**: «Spedisci busta 2», «Contabilità 3 chiusa».
Due prove rosse in un secondo. Prima di cancellare un parametro «che non
usa nessuno» si guarda chi lo passa, non chi lo passava nel punto che si
sta guardando.

### «Ricevuta» e «in cassa» sono due cose (12/11/2026)

Il titolare: «il tasto "ricevuta e in cassa" diventa solo "ricevuta", e
sblocca un nuovo tasto che si chiama "Deposita in cassa" che si trova
sulla destra. Quindi, quando si preme "spedisci busta", "deposita in
cassa" si disattiva fintanto che non è su "ricevuta". Mentre se Stefano è
già a Roma e non ha bisogno di spedire la busta, preme direttamente
"Deposita in cassa", che disattiva il tasto "spedisci busta".»

**Ieri le tappe erano tre e il giorno dopo erano quattro**, per lo stesso
motivo per cui ieri da due erano diventate tre: due momenti che sembravano
uno. La busta arriva in amministrazione, e il contante entra nel cassetto
quando qualcuno lo mette nel cassetto — e in mezzo passano delle ore o un
giorno, in cui quei soldi sono su una scrivania e non in cassa.

**Sono DUE tasti**, perché sono due storie della stessa busta: a sinistra
il **viaggio** (dov'è l'oggetto), a destra la **cassa** (dove sono i
soldi).

| | Tasto | Cosa scrive | Cosa vuol dire |
|---|---|---|---|
| giallo | «Spedisci busta» | `busta_spedita_il`, `busta_importo` congelato, `busta_numero = 1` sulle vendite | la contabilità si chiude: non ci si aggiunge più niente |
| arancione | «Busta in viaggio» | `busta_rientrata_il` | è arrivata in amministrazione. I soldi **non** sono ancora in cassa |
| verde chiaro | «Ricevuta» | niente, non si preme | |
| navy | «Deposita in cassa» | `busta_depositata_il` | **adesso** quel contante è nella cassa contanti |
| verde pieno | «In cassa» | niente, non si preme | |

**Il verde pieno sta su una cosa sola: i soldi nel cassetto.** Se lo
portassero tutti e due i tasti, due verdi affiancati direbbero «fatto»
mentre il contante è ancora in una borsa — che è esattamente il guasto da
cui vengono queste due giornate.

**E c'è la busta che non viaggia.** Se chi incassa e chi tiene la cassa
sono nello stesso posto non c'è niente da spedire: «Deposita in cassa» si
preme da subito, chiude la contabilità e **spegne il tasto giallo**.
Quella busta resta scritta come **non partita e non ricevuta**, perché è
quello che è successo: in archivio si riconosce per `busta_depositata_il`
piena con le altre due vuote, e il pannello lo dice («non è mai partita»).

Quattro decisioni, e ognuna per un motivo:

- **La soglia che chiude la contabilità non è più «è partita», è «è
  chiusa»** (`bustaChiusa`, che ha sostituito `bustaSpedita` in tutte le
  letture). Ci portano tre strade — spedita, ricevuta, depositata senza
  mai partire — e si guardano tutte e tre: una lettura che si fidasse di
  una colonna sola riaprirebbe la contabilità di una classe chiusa se
  quella colonna mancasse. **Il deposito diretto chiude la contabilità
  come la spedizione**, ed è la cosa che conta per le vendite che arrivano
  dopo: la master che resta in aula apre comunque la busta 2.
- **Una chiusura, non due.** `chiudiPrimaBusta(modo)` è una funzione sola
  per i due tasti che chiudono: congela l'importo, marca le vendite col
  numero 1 e scrive la data giusta. Due funzioni avrebbero voluto dire due
  idee di cosa chiude una contabilità, e un giorno una delle due si
  sarebbe dimenticata di marcare le vendite. Per lo stesso motivo il
  rifiuto coi **pagamenti in contanti ancora da disporre** vale per tutti
  e due: depositare dei soldi già promessi a qualcuno è lo stesso errore
  che spedirli.
- **La cassa contanti legge `busta_depositata_il`**, e le appendici
  `depositata_il`. È l'unica riga di contabilità che è cambiata, ed è
  quella che conta: una busta arrivata e appoggiata sulla scrivania non è
  in cassa, e dirlo sarebbe un saldo che non si trova. La migrazione ha
  riempito la data del deposito con quella del rientro su **tutte e 41**
  le buste storiche e sull'unica appendice: senza quel backfill il saldo
  della cassa avrebbe perso 41 buste in un colpo.
- **Un passo indietro per tasto, e la cassa viene prima.** Dal viaggio:
  «non è ancora arrivata» (ricevuta → in viaggio), «non è partita» (in
  viaggio → aperta). Dalla cassa: «rimettila fuori dalla cassa». Con il
  contante **già in cassa il viaggio non si corregge** — prima si tira
  fuori dal cassetto — e il passo indietro sul viaggio non compare
  nemmeno. E se la busta non era mai partita, rimetterla fuori dalla cassa
  **riapre tutta la contabilità**: quel deposito era l'unica cosa che la
  teneva chiusa.

**Il semaforo e «In arrivo» hanno cambiato soglia.** Verde adesso vuol
dire *tutto depositato*: una busta ricevuta e non depositata è arancione
quanto una per strada. E in «In arrivo» le due attese si leggono
separate — «In viaggio: da ricevere» e «Ricevuta: da depositare in cassa»
— perché sono due attese diverse: una la sblocca il corriere, l'altra un
gesto in ufficio.

**Le appendici hanno gli stessi due tasti**, deposito diretto compreso.
Quindi `corsi_date_buste.spedita_il` **non è più obbligatoria** (la riga
può nascere dal deposito), e al suo posto c'è il vincolo
`corsi_date_buste_partita_o_depositata`: una riga né partita né
depositata non vuol dire niente.

Migrazione `20261112120000_la_busta_si_deposita.sql`, con il rollback
scritto dentro — e il rollback **rimette «ricevuta»** dove c'era solo il
deposito, o la versione precedente perderebbe quelle buste dalla cassa.
Prove in `prove/busta-si-spedisce.test.jsx` (15, la regola) e
`prove/busta-si-spedisce-il-gesto.test.jsx` (18, il pannello montato: i
cinque stati dei due tasti, cosa scrive ognuno, il deposito diretto che
spegne il giallo, i passi indietro e i due rifiuti).

### La busta si spedisce, poi arriva (11/11/2026)

Il titolare: «ci deve essere un tasto giallo che si chiama "spedisci
busta". Lo usa Elena quando è a Milano o in una sede esterna. Dispone i
pagamenti con i soldi contenuti nella busta o rinvia in scadenziario
passivo le spese che non ha potuto pagare. Da quel momento chiude la busta
e la porta via con sé. Non è possibile aggiungere altro alla busta. La
master che però resta in classe potrebbe fare altre vendite in contanti
che prima si andavano a sommare erratamente alla busta che era stata
portata via.»

**Il difetto era che le tappe erano due e i momenti sono tre.** Fino a ieri
una busta era «aperta» oppure «in cassa», e la soglia che chiudeva la
contabilità era l'ARRIVO in amministrazione. Ma fra la mano di chi la
chiude in una sede esterna e il cassetto di chi la riceve passano dei
giorni, e in quei giorni ogni vendita in contanti della master che resta in
aula finiva dentro una busta già partita: contante contato di qua e mai
arrivato di là. Ora la tappa di mezzo esiste e ha una data sua.

**Un tasto solo che cambia faccia**, e non tre tasti affiancati — che
direbbero che ci sono tre cose da fare, invece di una sola che avanza:

| | Tasto | Cosa scrive | Cosa vuol dire |
|---|---|---|---|
| giallo | «Spedisci busta» | `busta_spedita_il`, `busta_importo` congelato, `busta_numero = 1` sulle vendite | la contabilità si chiude: non ci si aggiunge più niente |
| arancione | «Busta in viaggio» | `busta_rientrata_il` | è arrivata: **adesso** quel contante entra nella cassa contanti |
| verde | «Ricevuta e in cassa» | niente, non si preme | |

Le stesse tre tappe valgono per ogni **appendice** (buste 2, 3…): la riga
di `corsi_date_buste` adesso nasce alla **spedizione** (`spedita_il`), non
all'arrivo, ed è lei a chiudere quella busta e a far nascere quella dopo.
`rientrata_il` è diventata facoltativa: vuota = è per strada.

Quattro decisioni, e ognuna per un motivo:

- **L'importo si congela alla PARTENZA, non all'arrivo.** È lì che qualcuno
  ha contato delle banconote e ha chiuso la busta. Chi la riceve conferma
  quello che gli è stato consegnato, non un numero ricalcolato nel
  frattempo — e se i conti si sono mossi mentre viaggiava lo dice il
  riquadro dello scostamento, che lo decide una persona.
- **Non si spedisce una busta con dentro dei soldi già promessi.** Con dei
  pagamenti in contanti ancora da disporre il tasto rifiuta e dice le due
  strade: disporli, oppure rinviare allo scadenziario passivo quello che la
  busta non copre. È il giro che fa Elena prima di chiuderla, e senza il
  controllo si spedirebbero soldi che devono uscire.
- **La soglia di `venditaInAppendice` è `bustaSpedita`, non
  `busta_rientrata_il`.** È tutta la correzione: una riga sola, e da lì
  l'appendice si apre nel momento giusto. `bustaSpedita` guarda anche
  `busta_rientrata_il` perché una busta arrivata è per forza partita — le
  41 già in cassa sono state allineate dalla migrazione, ma una lettura che
  si fida di una colonna sola riaprirebbe la contabilità di una classe
  chiusa se quella colonna mancasse.
- **Due passi indietro, non uno.** Da «in cassa» si torna **in viaggio**
  (l'importo esce dalla cassa, la contabilità resta chiusa); da «in viaggio»
  si torna **aperta**, e le vendite perdono il numero 1 — ma solo se dopo di
  lei non è già nata un'appendice. Sono tasti per correggere un errore
  appena fatto, non per rifare i conti.

**Il semaforo e «In arrivo» seguono.** Rosso = non ancora spedita; arancione
= in viaggio **oppure** con un'appendice da chiudere (in tutti e due i casi
c'è del contante che non è nel cassetto); verde = tutto arrivato. Una busta
in viaggio compare in «In arrivo» col suo importo **congelato** e non con un
conto rifatto adesso, marcata «In viaggio: da ricevere»: chi guarda la cassa
deve sapere cosa sta per arrivare.

**La cassa contanti non è cambiata di una riga, ed è il punto**: legge solo
`busta_rientrata_il` e, per le appendici, solo le righe con `rientrata_il`
valorizzata — esplicitamente, perché un confronto di date con `null`
passerebbe per caso.

Migrazione `20261111160000_la_busta_si_spedisce.sql`, con rollback scritto
dentro e il vincolo `corsi_date_busta_arrivata_solo_se_partita`: una busta
non può essere arrivata senza essere partita. Prove in
`prove/busta-si-spedisce.test.jsx` (15, la regola) e
`prove/busta-si-spedisce-il-gesto.test.jsx` (7, il pannello montato per
davvero: i tre tasti premuti uno per uno, cosa scrive ognuno, i due passi
indietro e il rifiuto coi pagamenti da disporre).

### «Impegni senza riga» non esiste: via i rimandi a un posto che non c'è (11/11/2026)

Il titolare: «mi continui a dire che c'è un'area che riguarda gli impegni
senza riga quando non esiste nessun posto con impegni senza riga che li
genera». **È andato a cercarla e non l'ha trovata, perché non c'è.**

Il riquadro del Riepilogo che una volta si chiamava così oggi compare
**solo** per gli impegni già coperti in parte, e dice un'altra cosa («una
voce è rimasta nello scadenziario e non si può allineare da sola»).
Quel nome sopravviveva in due frasi dello Scadenzario, che mandavano in un
posto che non esiste. **Una frase che manda da qualche parte deve nominare
un posto che c'è** — e da quando queste righe si annullano da sé non c'è
più niente da mandare a fare a nessuno. Tolto anche dai commenti, che
promettevano lo stesso nome a chi legge il codice.

**E adesso la riga a zero dice perché è ancora lì.** Dall'allineamento
automatico resta visibile **un caso solo**: la chiave porta già una spesa
pagata, e lì non si tocca niente di proposito. La riga lo scrive («il
contante di questa voce risulta già registrato come spesa pagata, quindi
resta scritto ma non si paga una seconda volta»), invece di dare un
compito a qualcuno.

**Il caso vero, e il dato storto che c'era sotto.** «Costo Alloggio —
CASA MANUELA» restava visibile proprio per quel motivo, e la spesa che lo
proteggeva era **attaccata a un'altra classe**: 180 € pagati il
21/09/2026 via PayPal, `classe_id` = NEEDLING Roma **20-21 settembre**,
ma `origine_scadenziario_chiave` = `cash_alloggio_<classe di NOVEMBRE>`.
Il pagamento era vero e sulla classe giusta; la **chiave** era di
un'altra. Due effetti: il Riepilogo di novembre credeva che il contante
del suo alloggio fosse già pagato, e l'impegno nato il 10/11 non si
annullava perché «protetto».

**Risolto l'11/11/2026 su scelta del titolare**: svuotata la chiave su
quella spesa, che resta com'era — 180 €, pagata il 21/09, sulla classe di
settembre — con il perché scritto nella sua nota. Da lì l'impegno di
novembre non è più protetto e si annulla da sé.

Controllate le altre: in archivio ci sono **quattro** spese la cui chiave
`cash_…` nomina un id diverso dal loro `classe_id`, e sono **tutte e
quattro giuste** — la chiave di un assistente o di un master extra porta
l'id della sua riga in `corsi_date_docenti`, non quello della classe.
Chi controlla questa cosa deve risolvere l'id dalle due tabelle, non
confrontarlo col `classe_id`.

**Annullati i tre relitti del 18/08/2026** (due `location_…` e un
`alloggio_…`, 561,20 + 561,20 + 240 €, classe cancellata), su sua parola:
«erano prove». Restano scritti come `annullato`, non cancellati.

### Un impegno annullato non è un rinvio (23/11/2026)

Il titolare: «nel corso del 21 di novembre di Patrizia Savi di Enne non
risulta la vendita di Simona, non sta in scadenzario».

**La vendita c'era, ed era la sua quota venditore a essere svanita.** HENNE,
Roma, 21/11: cinque iscritte, cinque quote da 50 € — **250 €**. Il 23/11 ne
sono state pagate quattro dalla cassa contanti (Patrizia Savi, Raffaele,
Andrea, Olga); la quinta, di SIMONA, non è stata **nemmeno proposta**.

**Dov'era finita.** Il suo impegno era nato il 20/11 alle 16:00:59 e
l'allineamento l'ha messo ad `annullato` alle **16:02:20**, nello stesso
secondo in cui su quella riga si riscriveva la modalità di pagamento
(`quote_venditori_split`, SIMONA, 16:02:20.457). L'annullamento era giusto:
in quell'istante quella riga non prevedeva contanti. Sbagliato era
continuare a **leggerlo come un rinvio** quando la quota è tornata dovuta.

**IL DIFETTO ERA UNA RIGA SOLA, e non stava in nessun componente**:
`impegniPerChiave`, nel Riepilogo della classe, costruiva la mappa degli
impegni **senza guardare lo stato**. Da lì:

| | |
|---|---|
| nel Riepilogo | la riga di Simona risultava su **«Scad.»** |
| nello Scadenzario | **non c'era**: quell'elenco filtra `aperto`/`parzialmente_coperto` |
| nella busta | fuori, perché «rinviata» |

Cinquanta euro in nessuno dei due posti, e nessuna pagina che lo dicesse.
**E nemmeno i due tasti della riga potevano riprenderla:** «Busta»
rispondeva «il contante di questa classe non basta, resta nello
scadenziario» — dove non era — e «Scad.» non scriveva niente, perché
`rinviaCashAgliImpegni` vedeva una riga con quella chiave e la dava per
fatta. Un vicolo chiuso, ed è il motivo per cui il titolare l'ha cercata e
non l'ha trovata.

**La correzione** è `impegniRinviatiPerChiave` (pura ed esportata): un
impegno `annullato` non entra nella mappa, quindi la quota torna dovuta e
la passeggiata della busta decide di nuovo. **`chiuso` e `coperto` restano
dentro, ed è la metà da non toccare mai:** quei soldi sono usciti davvero, e
rimetterli a carico della busta vorrebbe dire pagarli due volte (misurato il
23/11: tutti e 25 gli impegni chiusi in archivio hanno la loro spesa con la
stessa chiave, quindi sarebbero coperti comunque — ma una cassa non si
lascia appesa a un «anche senza»). **Chi invece deve vedere un annullato è
`rinviaCashAgliImpegni`**, che legge `impegni` diretto: la chiave è unica, e
senza quella riga non saprebbe di doverla far rinascere.

**Lo Scadenzario non aveva il buco** (`vociCashRinviate` filtra già lo
stato): il punto cieco era uno, e quello.

**Misurato prima di toccare niente: era l'unico caso in archivio.** Degli
altri tre impegni annullati nessuno ha una quota ancora dovuta (due
`location_` e un `alloggio_` del 18/08, più Casa Manuela dell'11/11, dove il
cash è davvero zero). A Simona quei 50 € non erano stati pagati da nessun'altra
strada — ha ricevuto le quote di altre tre classi, non questa.

**Il ripristino**, fatto il 23/11/2026 su richiesta del titolare: l'impegno
di Simona rimesso ad `aperto`, 50 € previsti, niente coperto e niente
effettivo — la forma identica a quella che avrebbe nascendo adesso dal tasto
«Scad.». Una riga cambiata, nessun importo inventato. La classe adesso torna:
quattro quote pagate più una nello scadenziario, 250 €. La busta di quella
classe era già stata depositata (23/11), quindi quei 50 € si pagano dalla
cassa contanti come le altre quattro — non dalla busta.

Prove in `prove/impegni-seguono-la-riga.test.js` (+7): i cinque stati uno per
uno, e **la guardia che dura** — rilegge `src/App.jsx` e pretende che la
mappa passi dalla funzione e che la riga di prima, il `new Map` senza filtro
sullo stato, non torni. Una prova che monti una pagina questo guasto non
l'avrebbe mai visto: il componente mostrava fedelmente quello che gli veniva
dato.

**E otto prove erano rosse prima di toccare niente, per la seconda volta
per lo stesso motivo** (23/11/2026). `deposito-master`,
`alloggio-occasionale-da-gestisci` e `operativo-corsi-da-cellulare`
fissavano un corso al **20-22/11/2026**: al push del 20/11 passavano, il 23
quel corso era concluso, usciva dall'elenco di Operativo corsi e dalla
dashboard, e le prove accusavano il codice di un guasto che non c'era. È la
lezione del 16/11 sulla fiera di Napoli — **una data scritta a calendario in
una prova è una prova con una scadenza** — e si chiude nello stesso modo: le
tre classi nascono rispetto a oggi (`fraGiorni`). Prima di correggere si è
messa da parte la modifica e si sono rigirati i tre file sul codice di
`1ee4f58`: già rosse lì. **Davanti a una prova rossa si guarda prima se era
rossa anche prima**, o si corregge il codice sbagliato.

### Un impegno non più dovuto si toglie da sé anche dallo Scadenzario (11/11/2026)

Il titolare, davanti a «Costo Alloggio — CASA MANUELA» a **zero** in
fondo allo Scadenzario passivo: «a cosa serve, se ti ho detto che negli
impegni ci voglio solo spese collegate alla riga che le generano e un
software che aggiorna in tempo reale queste spese».

**Aveva ragione, e il difetto era mio del giorno prima.** L'allineamento
del 10/11 funziona, ma lo faceva **solo il Riepilogo della classe**:
finché nessuno apriva *quella* classe, il relitto restava qui — a zero,
con scritto «si toglie dal Riepilogo», cioè **un compito dato a una
persona** proprio dove lui aveva chiesto che non ce ne fossero.
«Tempo reale» non vuol dire «quando passi da quella pagina».

**Il caso vero, misurato:** NEEDLING Roma 8-9/11, CASA MANUELA (RM), due
notti, 180 €. Il pagamento dell'alloggio è passato a **bonifico**,
quindi in contanti oggi non è più dovuto niente: l'impegno
`cash_alloggio_<classe>` da 180 € era rimasto aperto dal 10/11 alle
11:54.

**Adesso si allinea anche la pagina in cui si guarda.** Lo Scadenzario
ha appena rifatto il conto di tutte le classi (`cashRicalcolati`), quindi
sa già quali impegni non sono più dovuti, e li annulla da sé con la
stessa funzione pura del Riepilogo. Tre cose decise lì dentro:

- **Da qui si ANNULLA, non si riscrive nessun importo**
  (`soloAnnullamenti`). Riscrivere l'importo lo fa solo il Riepilogo, che
  ha in mano anche le scelte che si stanno facendo adesso (lo split di
  una quota, i giorni di presenza): due pagine che riscrivono lo stesso
  numero lo rimbalzerebbero avanti e indietro a ogni visita. E non serve,
  perché la cifra che lo Scadenzario mostra e che si paga è già quella
  viva.
- **Si guarda solo dentro le classi davvero ricalcolate**
  (`classiConsiderate`, nuovo valore di ritorno di
  `calcolaVociScadenziario`). Una chiave assente da `cashRicalcolati` può
  voler dire due cose opposte: la riga non esiste più, **oppure** quella
  classe non è stata nemmeno guardata perché è troppo in là nel tempo.
  Senza quell'elenco un impegno di una classe futura sarebbe stato
  annullato perché «la riga non c'è più» — un debito cancellato che
  nessuno ha deciso di cancellare, che è il guasto peggiore possibile qui.
- **Quello che si è tolto si dice**, in un riquadro verde in cima
  all'elenco, con il motivo. Un debito che sparisce in silenzio è la
  stessa famiglia di guasti da cui veniamo. E resta `annullato`, non
  cancellato.

Resta a mano **un caso solo**, e sempre lo stesso: l'impegno **coperto
anche solo in parte**, dove quei soldi sono in parte usciti davvero. Lì
si mostra col perché e lo toglie una persona.

**Tre relitti veri in archivio, da decidere** (trovati guardando il
dato): tre impegni del 18/08/2026 — due `location_…` e un
`alloggio_…`, 561,20 + 561,20 + 240 € — la cui **classe non esiste più**.
Non sono chiavi `cash_`, quindi non li tocca nessun allineamento e non
compaiono in nessuna lista: sono righe morte che reggono solo una data.
Si annullano con un `UPDATE`, che è una decisione del titolare.

Prove: `prove/impegni-seguono-la-riga.test.js` (19, +7 sul giro dallo
Scadenzario: il caso di Casa Manuela, nessuna riscrittura, la classe non
ricalcolata che non si tocca, più classi in un colpo, il coperto e la
chiave protetta) e `prove/cash-rinviato-segue-il-riepilogo.test.js` (6,
+1 su `classiConsiderate`).

### Un impegno è legato alla sua riga, e la segue da sé (10/11/2026)

Il titolare: «devi vincolare sempre gli impegni di spesa
indissolubilmente alla riga che li ha generati e modificarli in tempo
reale, mai lasciare relitti». È il passo che mancava a «Il cash rinviato
segue il Riepilogo» del 30/10: lì l'importo **mostrato** seguiva già la
riga, ma quello **scritto** restava, e il relitto lo doveva togliere una
persona da «Impegni senza riga». Decisione ribaltata: adesso si allinea
l'app.

Il legame è la chiave, `cash_<tipo>_<rigaId>`, e non cambia mai. Il
Riepilogo della classe mette in fila quanto ogni riga prevede **adesso**
in contanti e `allineaImpegniAllaClasse` (pura, provata senza database)
decide; applica la pagina, che poi rilegge. Tre regole:

- **cash a zero, o riga che non c'è più** → `stato = 'annullato'`, **non
  cancellato**. Sparisce da tutte le liste — scadenziario, Quadro
  impegni, «Impegni senza riga» filtrano `aperto`/`parzialmente_coperto`
  — e resta scritto quanto era, da quando e per cosa. Un debito
  cancellato non lascia niente da controllare, e qualcuno un giorno
  chiederà dov'erano finiti quei 150 €. I due motivi si dicono
  **separati** («la riga non c'è più» ≠ «la classe non prevede più
  contanti»): sono due storie diverse, e chi legge deve capire quale;
- **cash cambiato** → si riscrive `importo_previsto`;
- **impegno coperto anche solo in parte** (`importo_coperto > 0`) → **non
  si tocca**. Quei soldi sono in parte usciti davvero, e riscriverli o
  annullarli di nascosto vuol dire muovere una cassa da una pagina che
  sta facendo un'altra cosa. Resta in «Impegni senza riga» con il tasto a
  mano e il motivo scritto accanto. Stessa cosa per una chiave il cui
  contante è già una spesa pagata.

Quello che l'allineamento fa **si dice**: un riquadro verde nel Riepilogo
elenca cosa è stato annullato o riscritto. Un debito che cambia in
silenzio è la stessa famiglia di guasti da cui veniamo.

**E il rinvio è diventato un upsert**, in tutti e due i punti che lo
scrivono (`rinviaCashAgliImpegni` e «Disponi pagamenti»).
`impegno.chiave_origine` è **unica**: da quando un impegno si annulla
invece di essere cancellato, la sua riga resta a occupare la chiave, e un
`insert` sarebbe fallito con 23505 — cioè non si sarebbe più potuta
rimandare nello scadenziario una quota che ci era già stata. Un impegno
annullato **rinasce** con l'importo di adesso; uno `chiuso` o `coperto`
no, e si dice perché: quei soldi sono usciti.

**Cosa NON tocca**, ed è voluto: le chiavi senza `cash_`
(`alloggio_…`, `location_…`, `master_…`) sono la parte a **bonifico**, e
quella non è un impegno — è una voce virtuale che lo Scadenzario
ricalcola a ogni lettura (`importiRicalcolati`), quindi i 300 € a
bonifico di Angelica erano già giusti da soli. Prove in
`prove/impegni-seguono-la-riga.test.js` (12), compreso il caso di Udine
per intero.

### Il cash rinviato segue il Riepilogo (30/10/2026)

Udine, LAMINAZIONE BASE del 28/10: lo Scadenzario passivo mostrava per
Angelica Burelli **300 € a bonifico più 150 € «Costo Master»**, e nessuno
sapeva da dove venissero i 150. Erano un **impegno** scritto da «Disponi
pagamenti» alle 9:27 di quel giorno, quando il compenso era ancora diviso
a metà di default (150 bonifico, 150 cash) e la busta non copriva il
cash; poi il bonifico è stato portato a 300 e il cash a 0, ma l'impegno
è rimasto aperto con la cifra del giorno del rinvio. E il Riepilogo non
lo mostrava fra gli «Impegni senza riga» perché l'impegno teneva viva
la propria chiave (`cashRinviato`).

Due correzioni, nessuna cancellazione automatica (un impegno è un debito
scritto: sparire da solo è peggio che restare):

- `calcolaVociScadenziario` restituisce anche **`cashRicalcolati`**,
  quanto vale oggi la parte in contanti di ogni voce (anche per
  venditore). `vociCashRinviate` usa quella cifra finché l'impegno non è
  coperto nemmeno in parte: se oggi è zero la riga resta, **vale 0 €**,
  dice «non è più dovuto» e non si può pagare; se è cambiata lo dice.
- Nel Riepilogo della classe una riga con la quota in contanti a zero
  **non tiene più vivo il suo impegno**: compare fra «Impegni senza
  riga», con il tasto per toglierlo.

Prove in `prove/cash-rinviato-segue-il-riepilogo.test.js`.

### Il modulo riaperto si ricompila (24/10/2026)

Riaperto il modulo, l'allieva non riusciva a correggere la data di
nascita: `modulo_vista` marcava **bloccato** ogni campo già pieno in
scheda e `modulo_salva` non riscriveva un campo già pieno — due regole
giuste al *primo* invio (proteggono quello che ha scritto il venditore),
ma dopo il primo invio la scheda è piena di quello che ha scritto **lei**.
Ora `modulo_riaperto(iscritto)` (riga in `moduli_riaperture` e modulo non
ancora tornato) sblocca i campi dell'allieva, precompilati, e `modulo_salva`
sovrascrive con quello che manda; i campi del corso restano fissi. La
pagina lo dice in testa («Il modulo è stato riaperto…»). Verificato sul
link di Elena Petrone: `riaperto = true`, data di nascita sbloccata.

### Modelle e note si cambiano a contratto firmato, e la firma si ricomincia (24/10/2026)

L'allieva firma senza modelle e due giorni dopo le vuole. La scheda
confermata è chiusa (prezzo e pacchetto si toccano solo col codice) e il
venditore vede la **fotografia** dell'iscrizione, non la scheda: ma
`richiede_modelle`, `numero_modelle`, `prezzo_speciale_modelle` e `note`
le deve poter cambiare da solo. `PannelloRifirma` (App.jsx) sta in fondo
alla fotografia del venditore e dentro la scheda in sola lettura, fuori
dai `fieldset disabled` (lì dentro un campo non si riaccende): scrive
**solo** quelle quattro colonne con un update mirato. Se il modulo era
già tornato firmato, chiede se riaprirlo — `modulo_riapri` archivia
firma, documenti, contratto, PDF e stato in `moduli_riaperture`, poi
azzera e riporta a `modulo_inviato` — e apre il dialogo di rinvio della
mail. **«Ricomincia procedura di firma» sta IN ALTO** (il titolare: «prima
entri, resetti, poi scrivi ovunque e rispedisci»), per chiunque e per
qualunque motivo (resta scritto). Dopo il reset lo stato torna a
`modulo_inviato` e **la scheda si riapre tutta, anche i dati in alto**:
dalla fotografia si passa alla scheda in modifica, e il venditore vede la
fotografia solo a modulo ricevuto o iscrizione confermata. La mail si
rimanda dopo, dalla fascia di stato, quando la scheda è a posto. Prove in
`prove/modelle-e-note-a-contratto-firmato.test.jsx`.

### La bolla di accompagnamento di un evento (27/10/2026)

Nella testata della scheda di un evento c'è **«Bolla di accompagnamento»**:
apre un pannello con partenza (la sede della società), destinazione (il
luogo dell'evento), vettore, causale, colli e aspetto, tutti correggibili;
«Genera la bolla» salva quei dati in `eventi.bolla` (jsonb, con numero
`DDT aaaa-mm-gg/XYZ` e date) e scarica il **PDF** fatto nel browser con
pdf-lib (`src/eventi/bolla.js`): mittente, destinatario, causale, vettore,
l'elenco dei materiali di `eventi_materiali` con quantità maggiore di
zero, colli e aspetto, tre firme. Alla ristampa il tasto diventa
«Ristampa la bolla», gli indirizzi tornano com'erano salvati e si possono
cambiare; il numero resta lo stesso. Si salva **prima** di generare: se il
PDF non uscisse, la ristampa trova comunque gli indirizzi. Prove in
`prove/bolla-evento.test.jsx` (il PDF viene generato davvero, in jsdom).

### Il civico sta dentro la via (23/10/2026)

Gli indirizzi letti dai moduli cartacei sono una riga sola («Via monte
pasubio 8a»): su **255 iscritti con una via, 244 non hanno il civico a
parte** e in 208 il numero sta in fondo alla via; 12 hanno la città
sporca («, BELLARIA-IGEA MARINA, RN, ITALIA»). Il banco il civico lo
pretende per spedire, quindi scegliendo l'allieva dall'elenco la
spedizione risultava «senza dati». `src/iscrizione/indirizzo-pezzi.js`
(`separaCivico`, `pulisciCitta`) lo stacca al volo quando la casella è
vuota; **l'archivio non è stato corretto** — è una scelta del titolare.

### Una vendita con carta vuole la prova del pagamento (23/10/2026)

Il 19/10 una master ha chiuso un carrello con «Carta» mentre il QR non
era mai nato (Stripe aveva rifiutato la richiesta). Il banco ha
**svuotato il carrello e scaricato il magazzino prima di scrivere**,
`registra_vendita_pos` ha rifiutato la riga per una colonna NOT NULL
nuova (`fattura_manuale`, aggiunta il 18/10), la vendita è finita nella
coda dei ritentativi, e alle 16:16 il ritentativo l'ha registrata e ha
creato l'ordine di spedizione: **117,13 € mai incassati, pacco partito
il giorno dopo** (POS-1792423132290, Lia Patania). Nessuno dei tre
pezzi chiedeva «ma i soldi sono arrivati?».

Da oggi lo chiede il **database**, che nessuna strada aggira: una
vendita `metodo_pagamento = 'pos'` si registra solo se porta un
`pagamento_codice` che in `pagamenti_pos` risulta **pagato**, oppure se
è marcata `terminale_fisico` — il POS esterno dell'amministrazione, che
il banco scrive solo quando chi amministra ha scelto «POS esterno».
Altrimenti `PAGAMENTO_NON_PROVATO`. Il ritentativo, davanti a quel
rifiuto, **si ferma** (`arreso`), scrive un avviso
`vendita_senza_pagamento` e lascia decidere una persona dall'Advisor.
Il banco non arriva nemmeno lì: con la carta e senza pagamento il tasto
«Incassa vendita» è spento, con scritto perché. E **il carrello salvato
non si toglie più prima che la vendita sia scritta**.

Contanti e buoni non cambiano: lì l'incasso lo constata chi sta al
banco.

**E la prova la scrive solo il server (23/10/2026, stesso giorno).** Il
guardiano leggeva `pagato_il` da una tabella scrivibile da chiunque abbia
la sessione dell'app (policy `to authenticated`, tutto permesso): nessun
tasto lo fa, ma dalla console del browser si poteva scrivere «pagato» su
una richiesta e il database ci avrebbe creduto. Ora un trigger su
`pagamenti_pos` (`pagamenti_pos_solo_il_server_dice_pagato`) lascia alla
sessione — anon o authenticated, secondo `auth.role()`, che resta tale
anche dentro una RPC security definer — solo `cliente`, `note_fattura`,
`vendita_id`, `aggiornato_il` e `stato` nel solo passo in_attesa →
annullato; niente insert, niente delete. `pagato_il`, `importo`,
`codice` e il resto li scrivono le edge function con la service role, le
migrazioni e il cron. E il guardiano ha imparato due cose: **un
pagamento vale per una vendita** (stesso codice su un altro numero
d'ordine → rifiutato) e **per quell'importo** (tolleranza un centesimo;
sulle 10 vendite col QR in archivio coincidono tutte). Provati tutti e
quindici i rami in una transazione annullata.

Restano dichiarazioni, non prove: **contanti**, **buono Amazon** e **POS
esterno** — chi amministra e, dal 7/11/2026, chi sta al banco di una
fiera (vedi «Il POS fisico al banco»).

E una cosa da sapere per chi controlla: **`terminale_fisico` non si
salva**. `registra_vendita_pos` lo legge per decidere se accettare la
vendita e poi lo **toglie** dal corpo (`p_vendita - 'terminale_fisico'`);
in `vendite_shop` quella colonna non esiste. Quindi una vendita incassata
sul terminale si riconosce per assenza: `metodo_pagamento = 'pos'` e
`pagamento_codice` nullo — che è l'unico modo in cui una carta può stare
in archivio senza un pagamento provato.

**Il buono Amazon si verifica in logistica (23/10/2026, deciso dal
titolare).** L'ordine pagato con buono arriva in Ordini in arrivo con il
tasto **«In attesa di verifica pagamento»**; chi lo preme dichiara di
aver controllato il buono, compare «Pagamento verificato da X il …», e
solo allora «Spedita» si accende. La verifica sta sulla **vendita**
(`vendite_shop.pagamento_verificato_il` / `_da`), non sul pacco: è il
pagamento che si verifica. La serratura è il trigger
`spedizioni_pos_spedito_vuole_pagamento_verificato`: senza verifica il
passaggio a `spedito` è rifiutato da qualunque pagina. Le quattro
spedizioni con buono già uscite restano com'erano. Prove in
`prove/buono-amazon-si-verifica-in-logistica.test.jsx`. L'omaggio è incasso zero dichiarato:
amministratori e chi ha «può fare omaggi» — oggi GianLuca Rocca,
Raffaele Villanno, Stefano Di Napoli. Il flag `terminale_fisico` il
database lo accetta da chiunque, perché con un account Supabase per
tutti nel JWT non c'è il ruolo: è l'altra faccia del punto «UN SOLO
ACCOUNT» del § 4.

### «Assegnazione kit»: senza pacchetto vuol dire senza pacchetto (22/10/2026)

Fino a oggi in quell'elenco finiva anche chi il pacchetto ce l'aveva, se
al pacchetto mancava il **modello di diploma**: il titolo diceva «senza
pacchetto», la scheda mostrava il pacchetto, e si salvava tre volte
cercando l'errore nel posto sbagliato (Gaetana Dicasola, «Kit Individuale
Soprac. + ike»). Deciso dal titolare: il diploma si carica prima del
corso, in Tipologie di kit, e non è un motivo per stare lì. Restano i
casi veri — nessun pacchetto, nome scritto ma non collegato, nome che
non è un pacchetto del corso, pacchetto collegato che non esiste più — e
la tessera in home conta con la stessa regola.

### «Assegnazione kit» è una casella come le altre (22/10/2026)

Era «provvisoria, senza permesso»: la tessera compariva a chiunque finché
qualcuno era senza pacchetto — quindi anche sulla home delle master, a
cui non spetta, e in Password Master non c'era nessuna casella per
toglierla. Ora `assegnazionekit` sta in `TASTI_HOME`: la vede chi
amministra (programmatore, amministratore) o chi ha la casella accesa, e
sempre solo finché c'è qualcuno senza pacchetto.

### Una master che vende è un flag, non una seconda riga (22/10/2026)

`master.e_venditore`, acceso da *Password Master* accanto a «Venditore
collegato». La master entra con la **sua** password e i **suoi**
permessi; il flag di suo le apre la Dashboard venditori, bloccata su di
lei; e compare fra i venditori — tendina tutor, Dashboard venditori,
commissioni — **senza** comparire in Gestione venditori, che si occupa
solo della tabella.

**Com'è fatto, e dove non mettere le mani:** in `Gestionale` lo stato
della tabella si chiama `venditoriTabella`; `venditori` — il nome che
quasi trecento punti leggono — è un `useMemo` che somma la tabella e le
master flaggate, presentate come venditori con il loro id di master
(`da_master: true`). Niente doppioni: chi ha già una riga in `venditori`
(per `venditore_id` o per nome) resta quella riga, che è la sua storia.
Nel Gate: `e_venditore` senza riga collegata → `venditoreId = master.id`.

**Le dieci che stanno in tutte e due le liste non si toccano**, per
scelta del titolare: Andrea Paura, Angelica Burelli, Elia Cito, Giulia
Tamasi, Marianna Silvestri, Martina Mei, Maurè Acosta, Patrizia Savi,
Stefania Sanna, Tommaso Giumbini. Il «venditore collegato» e
l'allineamento delle password restano per loro. Nessuna vendita o
incasso punta a quelle righe per id; i legami sono per nome
(`iscritti.tutor`, acconti) — e Andrea in `tutor` è «ANDREA», come
master «ANDREA PAURA».

### La capienza della sede segnala, non chiude (21/10/2026)

`postiMaxEffettivi(cd, corso)` torna `cd.posti_max ?? corso.posti_max` e **non
prende più la sede**: il parametro è sparito dalla firma, così nessuno può
rimettercela per sbaglio. Teneva il *minore* fra i due con un `Math.min`, e la
sede chiudeva l'iscrizione per conto suo — LAMINAZIONE BASE a UDINE era
«Completo» con **due iscritti su un corso da dieci**, e non si riapriva nemmeno
alzando i posti dell'edizione. In `location` ci sono **sedi doppie per la
stessa città con capienze diverse** (ROMA 4 e 12, MILANO 3 e 12, NAPOLI 2 e 10,
UDINE 2 e 10): una classe attaccata al gemello piccolo si chiudeva da sola.
L'aula piena la dice `avvisoSedePiena`, come avviso, nella scheda della classe.
Le righe doppie **non sono state unite**: va deciso quali tenere.

### Il magazzino si controlla da solo (19/10/2026)

Ogni notte alle 05:15 `controlla_saldi_magazzino()` ricostruisce la giacenza di
ogni prodotto — **saldo di partenza + somma dei movimenti** — e la confronta con
quella vera. Chi non torna finisce in `magazzino_scostamenti` e compare in cima
a Gestione magazzino, sopra i segnalatori: sotto scorta ed esaurito sono fatti
normali, questo è il magazzino che contraddice la sua storia.

Uno scostamento significa **una cosa sola**: qualcuno ha scritto quel numero
senza passare da `muoviStock`. Il controllo **non corregge** — correggere da lì
vorrebbe dire scrivere lo stock da un quarto punto, cioè creare il problema che
esiste per trovare.

`magazzino_saldi_base` è **un'assunzione dichiarata**, non un inventario:
nessuno ha contato, si sono prese per buone le giacenze del 19/10. Da lì in poi
ogni scostamento è vero; quello che era già sbagliato prima resta sbagliato
finché non si conta.

**I movimenti da ordine online non si applicano due volte.** Ognuno porta un
riferimento (`woo:<ordine>:<scarico|ripristino>:<prodotto>`) e un indice unico
*parziale* lo fa rispettare. Prima la protezione era il confronto fra stato
vecchio e nuovo dentro `woo-webhook`: vera, ma dentro un `if`. Il vincolo vale
**solo** per `ordine_online`, perché `kit_corso` ha 137 coppie ripetute su 1018
e sono legittime.

**E ogni notte alle 05:30 si misura lo scarto col sito.**
`magazzino-termometro` confronta la nostra giacenza con quella di
WooCommerce prodotto per prodotto e scrive `magazzino_scarti_shop`. Non
corregge: la direzione giusta non la sa un programma — due pezzi in meno sul
sito possono essere un ordine non arrivato o un ammanco, e si rimedia in modi
opposti.

**I bundle si misurano sulla disponibilità componibile**, non su `quantita` —
che su un bundle non vuol dire niente. La formula (`min(floor(giacenza
componente / quantità per bundle))`) è copiata da
`sincronizzaDisponibilitaBundle`: misurare con un conto diverso da quello che
*scrive* il numero vorrebbe dire misurare la differenza fra i propri due conti,
non uno scarto vero. Un bundle **con** giacenza fisica è un prodotto normale e
resta fuori.

**E i pezzi promessi a un carrello sospeso non sono in vendita**: quello che
il sito può vendere è la giacenza *meno* quelli già impegnati al banco. Vale
per i semplici e — dal 19/10/2026 — anche per i bundle.

**Il valore che fa fede è quello dell'app** (deciso il 19/10/2026). Quindi
ogni notte, in quest'ordine: **05:15** controllo del saldo, **05:30**
`woo-riallinea-shop` che spinge sul sito la situazione dell'app, **05:45** il
termometro. L'ordine conta: ciò che resta negli scarti dopo un riallineamento
è ciò che il riallineamento *non ha saputo* sistemare, e solo quello merita di
essere guardato.

**Misurare il numero che scrive chi scrive.** La prima versione del termometro
diceva 33 scarti col peggiore a −983; dopo due correzioni sono **zero** su 161
prodotti. Sbagliava due volte: confrontava `quantita` sui bundle (che su un
bundle non vuol dire niente) e non toglieva i pezzi promessi ai carrelli
sospesi. Ogni volta i numeri sembravano un allarme ed erano un errore di
misura. La regola che ne resta: **non misurare il numero che sembra giusto,
misurare quello che scrive la funzione che lo scrive** — e se non coincidono,
il difetto è nella misura finché non si dimostra il contrario.

Il termometro ha però trovato **un guasto vero**: `woo-riallinea-shop` non
toglieva dalla disponibilità di un bundle i pezzi promessi, perché dava per
scontato che nel carrello ci fossero i *componenti*. Al banco si mette nel
carrello l'espositore, non i dieci pezzi — quindi il sito continuava a offrire
bundle già promessi a qualcuno. Corretto.

La funzione è chiusa dal gettone del cron (lo stesso delle email): senza,
risponde 403. Il cron manda `timeout_milliseconds := 120000`, perché il
limite di 5 secondi di `pg_net` scadeva sempre e il lavoro risultava fallito
anche quando era riuscito.

**`giacenza` e `giacenza_magazzino` sono in dismissione.** Non le legge nessuno
in tutta l'app — la giacenza è `quantita` — ma venivano ancora scritte da due
edge function, e questo è peggio di una colonna morta: sembra viva, e chi apre
la tabella ci ragiona sopra. Dal 19/10 non si scrivono più. **Non sono ancora
state cancellate**: prima si guarda per qualche giorno che nessuno le cerchi.

### Gli ordini del sito si sono fermati, e adesso c'è un sorvegliante (2/11/2026)

Dall'**1/11/2026 alle 10:01 UTC** gli ordini dello shop non entravano più
in app, e non se n'è accorto nessuno per un giorno e mezzo. La catena, che
vale la pena leggere per intero perché ogni anello ha insegnato una cosa:

1. in `vendite_shop` è comparsa **una riga con `origine = 'woocommerce'` e
   nient'altro** — nessun numero d'ordine, nessuna data, `payload_raw`
   nullo, quindi non veniva dal sito. **Chi l'ha scritta non è accertato**;
2. il cursore della sincronizzazione cercava l'ultimo ordine con
   `order by data_ordine desc limit 1`, e **in Postgres il decrescente
   mette i NULL per primi**: «l'ultimo ordine» è diventato `null`;
3. senza cursore `woo-import-storico` chiedeva a WooCommerce **lo storico
   intero** (14 pagine, 1.300 ordini col loro JSON) più tutti i 57 ordini
   aperti in un colpo: usciva con **546 WORKER_RESOURCE_LIMIT**, uccisa a
   metà;
4. e il cron diceva `succeeded`, perché `net.http_post` è asincrona:
   spedisce la richiesta e non aspetta la risposta.

**Le difese, una per anello.** Il database rifiuta righe `woocommerce`
senza numero e senza data (`vendite_shop_woocommerce_vuole_numero_e_data`,
convalidato su 4.248 righe); il cursore salta comunque le righe senza
numero e senza data; senza cursore si guardano **30 giorni** e non tutto
lo storico (il passato lontano si chiede con `{"dopo": "..."}`); ogni
chiamata a WooCommerce ha **25 secondi** e il giro un budget di **110**;
gli ordini aperti si riallineano **quindici a caso per giro** invece di
tutti; quello che non riesce finisce in `sync_shop_esiti` invece di non
lasciare traccia; e il cron passa **da un'ora a un quarto d'ora**, così un
giro fallito costa quindici minuti. La riga vuota è stata cancellata con
la sua copia nel commento di `20261102190000`.

**Il sorvegliante (`sync-shop-vigilanza`), e perché sta fuori.** Un
controllo dentro la cosa controllata non vede il caso in cui la cosa
controllata muore: quel giorno la funzione non arrivava a scrivere il
proprio esito, e non sarebbe arrivata a mandare un avviso su se stessa.
Quindi un cron a parte (`vigila_sync_shop`, ai minuti 8/23/38/53) chiama
una edge function che guarda **il silenzio** da fuori — non «l'ultimo giro
è andato male», ma «da quanto non ne arriva uno riuscito». Si autentica col
gettone nato in Postgres, come il lavoro notturno delle email (gettone
sbagliato: 403, provato).

Manda **notifica push e mail**: guasto nuovo subito, guasto che dura di
nuovo ogni sei ore (un avviso ripetuto ogni quarto d'ora è un avviso che
si spegne), e un messaggio solo al rientro. La soglia — **70 minuti** senza
un giro riuscito, oppure **due giri falliti di fila** — e il testo
dell'avviso stanno in **`_shared/sync-vigilanza.js`**, condiviso fra il
browser e Deno come `email.js`: due copie vorrebbero dire riquadro verde e
telefono che squilla. Il semaforo in app diventa rosso al **primo** giro
fallito e la notifica aspetta il secondo, e non è un'incoerenza: davanti
alla pagina c'è una persona che può premere «Recupera ordini mancanti»
adesso.

Destinatari in **`sync_shop_vigilanza`** (una riga sola, si cambia da
Vendite shop): mail a `commerciale.elitederma@gmail.com`, notifica a chi
amministra, scelti dal titolare. I telefoni si nominano **per utente** e
non per endpoint, che cambia a ogni reinstallazione. **Oggi non
corrisponde nessun dispositivo**, perché l'iPhone di GianLuca Rocca ha la
riga delle push spenta (`attiva = false`): va riaccesa da Notifiche push,
e finché non lo è arriva solo la mail — la pagina lo scrive in rosso
invece di far credere il contrario. C'è «Mandami una prova» per verificare
la catena fino al telefono.

E la vigilanza scrive `ultimo_controllo_il` a ogni giro, anche quando non
avvisa, e l'app lo mostra: **un sorvegliante morto, senza, è
indistinguibile da tutto a posto** — che è lo stesso guasto, un piano più
in su. Prove in `prove/vigilanza-sync-shop.test.js`.

**Resta da capire**: a volte la sincronizzazione viene invocata **due
volte nello stesso minuto** (17:00, 18:00 e 16:01 del 2/11), a pochi
millisecondi di distanza. Il cron è uno e scatta una volta, quindi è un
rinvio del runtime: non duplica dati, perché l'importazione è idempotente,
è lavoro doppio.

### «Leggi tutto» al posto del tasto per comprare (2/11/2026)

Il titolare: «N2 Fixa è presente sul sito e ordinabile ma ai clienti
appare "Leggi di più" e tutti pensano che è esaurito e non lo comprano».

**«Leggi tutto» vuol dire una cosa sola**: WooCommerce non considera quel
prodotto acquistabile — niente prezzo, oppure esaurito, oppure un tipo che
non si compra direttamente (`grouped`). Il prezzo c'era, quindi era la
disponibilità.

Com'è andata. Il **31/10 alle 02:00** due ordini online hanno preso gli
ultimi due pezzi: giacenza a zero, «Leggi tutto», ed era giusto. Il **2/11
alle 18:02** una rettifica in Gestione magazzino ha rimesso 6 pezzi e
l'app li ha spinti sul sito. Alle **23:06** il cliente leggeva ancora
«Leggi tutto»: **il dato era giusto da cinque ore, la pagina no**. La
griglia di `/product-category/laminazione/` veniva da Breeze + Cloudflare,
che tengono una copia fino a 30 giorni.

**La regola che ne esce**: un giro mirato di `woo-riallinea-shop` (quello
che parte dopo ogni movimento di magazzino) svuotava **solo le pagine dei
prodotti toccati**. Giusto per un prezzo o per un numero che scende da 6 a
5; sbagliato quando un prodotto **attraversa lo zero**, perché lì cambiano
anche le **griglie** — shop, categorie, correlati, pagina iniziale — e a
quelle la pulizia mirata non arriva. Ora, prima di scrivere, un giro
mirato chiede al sito com'era (`stock_status`, `stock_quantity`) e se anche
un solo prodotto passa lo zero in un verso o nell'altro svuota tutto il
sito; se il sito non risponde svuota tutto lo stesso, che costa di più e
non sbaglia. Stessa regola in `woo-aggiorna-prodotto`, che per il «prima»
usa la giacenza che aveva in archivio.

**Era già successo, ed è la parte che insegna di più.** A settembre la
stessa pagina `/laminazione/` aveva lo stesso sintomo; la correzione di
allora — la PURGE regex su Varnish — è finita **solo nel ramo "svuota
tutto"** dello snippet `wordpress/elitederma-svuota-cache.php`, e il ramo
mirato è rimasto quello di prima. Una correzione messa su una sola delle
due strade che portano allo stesso posto non è una correzione.

Trovato strada facendo: **«Kit laminazione combo» era componibile (1
pezzo) e il sito lo dava esaurito** — rimesso in vendita dallo stesso
giro, che è anche la prova del ramo nuovo. Restano fuori, e **correttamente**:
`Mascara Kerafill Espositore 10pz` (ne servono 10, ce ne sono 7),
`Ring Lamp 14` e `Camice` (zero in app), e `T-Shirt EliteDerma`, che è
`grouped` — la vetrina delle taglie, non si compra da sé.

`ispeziona-prodotto` ora risponde anche con `acquistabile`, `stock_status`,
`stock_quantity`, `backorders`, tipo e stato: senza, perché un prodotto non
sia comprabile non si vede da fuori e si va a tentativi.

**E da qui in avanti: quello che un cliente può vedere svuota tutto**
(deciso dal titolare la sera stessa). Il salvataggio di un prodotto
(`woo-gestisci-prodotto`) svuotava tutto solo per stato e categorie, e per
prezzo, nome e foto si limitava alle pagine del prodotto — «quelli vivono
sulla scheda e sugli archivi, che il purge mirato copre già». Quella frase
era sbagliata, ed è costata un cliente che non comprava. Ora quel
salvataggio svuota sempre tutto, e `woo-aggiorna-prodotto` fa lo stesso
quando cambia il **prezzo** (che sta scritto sotto ogni riquadro delle
griglie) oltre che quando la disponibilità attraversa lo zero. Resta
mirata la sola quantità che non tocca lo zero: quel numero nelle griglie
non compare.

`woo-allinea-margini` **non** svuota, ed è voluto: scrive solo campi
nascosti (`_ed_margine_pct`, `_ed_cedibile_eur`, `_ed_blocco`) che servono
al calcolo delle fasce nel carrello, e nelle pagine in cache non si vede
niente di loro.

**Il conto di questa scelta, misurato il 2/11/2026**: una pagina di
categoria servita dalla cache impiega **0,11 s**, costruita da PHP **2,2 s**.
Svuotare tutto costa quei due secondi al primo visitatore di ogni pagina,
una volta sola. Mostrare un prezzo o una disponibilità falsi costa un
cliente. Non è uno scambio alla pari.

**Quello che resta, e non si risolve da qui**: su ogni pagina del sito
arriva `cache-control: s-maxage=2592000`, trenta giorni, perfino sul
carrello che WordPress dichiara `no-store` — la mette l'infrastruttura di
Cloudways, non WordPress, ed è il motivo per cui lo snippet
`elitederma-cache-breve-prodotti.php` (scritto apposta per accorciarla)
**non fa effetto**. Si corregge solo dal pannello Cloudways, a cui il
titolare **non ha accesso**: l'account è di chi ha montato il sito. Finché
è così, il sito vive di svuotamenti; e, cache a parte, un negozio il cui
server è in mano a un terzo è un rischio suo. La buona notizia del
2/11/2026 è che lo svuotamento **arriva fino a Cloudflare**
(`cloudflare_attivo: true`, `costanti_cdn: true`, passo `cloudflare:sì`):
la documentazione precedente diceva il contrario, e non è più vero.

### Il bilancio di una classe, kit compresi (2/11/2026)

In cima alla sezione **Costi** del riepilogo di una classe c'è **«Bilancio
del corso»**: ricavi, spese, guadagno e la pastiglia **ATTIVO / PASSIVO**.
Serve a sapere se una classe è in pari **prima** che tutti abbiano pagato —
il riquadro «Incassi» conta solo quello che è entrato, quindi fino alla
fine del corso ogni classe sembra in perdita.

- **Ricavi**: tutto il pattuito di ogni iscritta — acconto, pre corso,
  saldo, rate extra, modelle — **anche non incassato**, più altri incassi e
  vendite al corso. Al netto dell'IVA con gli imponibili **già scritti**
  sulle schede: non si scorpora niente di nuovo. Dove l'imponibile non c'è
  quella quota vale zero (oggi 25 acconti su 268), ed è la stessa
  convenzione del riquadro «Incassi», non una regola nuova.
- **Spese**: tutto quello che la classe costa, pagato o da pagare;
  compensi, quote e righe automatiche restano all'importo registrato.

**E i kit** (aggiunti il 2/11/2026, segnalati dal titolare): il materiale
consegnato all'allieva è merce comprata, ed è un costo del corso — ma non
ha una riga in `spese`, perché si è comprata prima, a magazzino. Senza, una
classe risultava più ricca di quanto fosse. Lo conta
`costoKitDellaClasse`, che per i pezzi chiama **`quantitaInviataPerProdotto`,
la stessa funzione di «Prodotti usati per i kit»** in Gestione magazzino:
due conti diversi sullo stesso materiale darebbero due numeri, e quello
sbagliato sarebbe sempre quello che si guarda. Si usa il **costo netto
d'acquisto**, e il riquadro dice quanto pesa.

**Un prodotto senza costo d'acquisto resta fuori dal totale e viene
nominato in rosso**, invece di valere zero: sommare zeri farebbe sembrare
la classe più redditizia di quello che è — lo stesso errore che «Costo dei
kit» aveva già imparato a non fare. Oggi riguarda tre prodotti: *Box
Anellini x i Kit 10 pz* (in 13 kit), *Aftercare post trattamento vit A+D
25pz* (12 kit), *Strisce colori* (2 kit).

Il numero è lo stesso aprendo la classe dal calendario o da «Prossime
contabilità»: i tre elenchi (`kitDefinizioni`, `corsiKitProdotti`,
`logisticaKitEdizioni`) arrivano al pannello da tutte e due le strade.
Prove in `prove/bilancio-del-corso.test.js`.

### L'assistente risponde anche sull'app e sui dati (3/11/2026)

Il titolare: «il tasto dell'intelligenza artificiale, oltre a rispondere
sui regolamenti, deve rispondere anche sulle funzionalita' e sui dati
dell'app, pero' solo limitatamente alle funzioni che ciascun utente
vede». I registri del tondo con il punto interrogativo diventano
**quattro**, e la risposta dice sempre quale sta usando (bordo e
etichetta): **dalle regole** (le schede di `regolamenti`, oro), **come
funziona l'app** (navy), **dai dati dell'app, adesso** (verde, con «I
numeri» e «Come l'ho calcolato» da aprire sotto), **un ragionamento**
(azzurro, e dichiara di non essere una regola).

**Sui dati non risponde a memoria**: usa il motore di «Chiedi ai dati» —
il modello scrive UNA select, Postgres la esegue, il modello scrive la
risposta dalle righe tornate. Quindi «che corso c'e' a novembre a Bari»,
«chi tiene il PMU di Milano», «quanti posti restano», «quanto costa il
kit laminazione», «cosa c'e' dentro il kit» hanno una risposta vera e
controllabile, non plausibile.

**Sei viste nuove** (`20261103100000`), nessuna con dati personali di
allievi: `analisi_calendario` (classi, master, assistenti, posti liberi,
sede: nessuna cifra di denaro), `analisi_corsi`, `analisi_kit`,
`analisi_kit_prodotti`, `analisi_prodotti` (prezzi e disponibilita'),
`analisi_prodotti_costi` (costi e margini, a parte). Due avvertenze sono
scritte **dentro il catalogo**, perche' sono i due punti su cui
l'assistente sbaglierebbe da solo: il **prezzo di un corso non esiste nei
dati** (sta nelle locandine di «Prezzi corsi» e, iscritta per iscritta,
nel pattuito), e su un **bundle** si guarda `disponibilita` e non
`giacenza` — altrimenti direbbe «esaurito» su tutti i kit dello shop, che
hanno giacenza zero e sono in vendita.

**Come si tiene il limite per persona.** Ogni area dichiara con quali
permessi della Home si apre (`AREE_DATI` in `_shared/analisi.js`,
`AREE_GUIDA` in `_shared/guida-app.js`): `permessi: []` vuol dire
«chiunque sia entrato» — il calendario e il catalogo dei corsi, che in app
li vede chiunque. La pagina manda i permessi, la edge function ricava
l'elenco delle viste ammesse e lo passa a **`analisi_esegui(p_sql,
p_viste)`**, che rifiuta qualunque altra vista anche se il modello la
nominasse. La firma a un argomento resta e delega a quella nuova: «Chiedi
ai dati» non cambia di una riga.

**Cos'e' e cos'non e' questo limite, detto con precisione**: decide COSA
L'ASSISTENTE MOSTRA, non cosa la sessione potrebbe leggere. Finche'
l'account Supabase e' uno per tutti i permessi li sa solo la pagina, e dal
browser le tabelle si leggono comunque (vedi «UN SOLO ACCOUNT SUPABASE PER
TUTTI» nel § 4): diventa una serratura il giorno che il ruolo passa dal
JWT. Quello che invece **e' una serratura gia' oggi** e' il motore: al
database arriva una sola SELECT su viste di sola lettura, 300 righe, 8
secondi, qualunque cosa chieda il modello.

**Nessun dato personale, ed e' una decisione, non una dimenticanza.** Non
ci sono nomi, email, telefoni o residenze di allieve, clienti o modelle.
Alla domanda «chi e' iscritta al corso di…» l'assistente risponde quante
sono e dove si leggono i nomi. Il motivo non e' solo il GDPR: domanda e
risposta passano da un modello di terze parti, e mandargli l'anagrafica di
un'allieva e' una decisione del titolare — da prendere, non da dare per
presa.

**La guida alle funzioni dice dove si fa una cosa, mai quanto costa.**
Nessuna cifra: ne' prezzi, ne' percentuali, ne' soglie. Le cifre vivono in
due posti soli, e in tutti e due le ha messe qualcuno che le ha decise: le
schede di «Regolamenti» e i dati. Una percentuale scritta nella guida
invecchierebbe senza che nessuno se ne accorga, e verrebbe creduta perche'
detta dall'app. Una prova del banco la impedisce (cerca `€`, `%`, «euro»,
«per cento» nella guida intera), e altre due controllano che ogni area
della guida sia un tasto vero della Home **e che nessun tasto resti senza
guida** — una chiave scritta male e' un'area che nessuno vedra' mai.

**Una domanda sui dati non e' una regola che manca.** La decisione di cosa
finisce fra «le domande senza risposta» in fondo a Regolamenti e' uscita
dalla edge function e sta in `_shared/assistente.js` (`senzaRisposta`),
dove il banco la prova: ci finisce solo una domanda **di regola** che
nessuna scheda copriva. Un dato, una spiegazione dell'app, una chiacchiera
e una disposizione che sta diventando scheda no — un elenco che si riempie
di roba che non c'entra nessuno lo guarda piu'.

Il registro delle domande (`regolamenti_domande`) tiene adesso anche
`registro`, `sql`, `righe` e `aree`: `aree` dice **cosa quella persona
poteva vedere** quando ha chiesto, non cosa ha chiesto.

### E lo stesso giorno è diventato un agente (3/11/2026, pomeriggio)

Il titolare, provandolo: «perché non ragiona come un modello Claude un po'
sveglio e deduttivo?». Aveva ragione, e **la colpa non era del modello**.

Il giro era «una domanda → UNA query → la risposta», e il difetto sta in
una riga: **un risultato vuoto non è un errore.** Se la query falliva
l'errore gli tornava indietro e correggeva; se tornava *vuota* doveva
rispondere da quel vuoto. Nessuna seconda mossa, nessun «strano, fammi
guardare quali kit esistono».

È successo davvero, e si legge nel registro delle domande: il 3/11 alle
**9:41** il modello aveva scritto **da solo la query giusta** sul costo
dei kit — kit, articoli, pezzi, somma dei costi, quanti senza costo — il
database ha risposto **zero righe**, e lui ha detto l'unica cosa che
poteva: «per PMU Base non ho trovato nessun kit». Il buco era in
`analisi_kit_prodotti`: il corso lo leggeva da `corsi_kit_prodotti.corso_id`,
valorizzato **solo sulle righe degli accessori**, mentre per il contenuto
dei kit sta sulla definizione del kit. Corso nullo su **957 righe su
1565**, e «il kit di PMU BASE» tornava 34 righe invece di 270.

**La lezione, che vale oltre questo caso:** quando l'assistente «non
ragiona», prima di riscrivere il prompt si guarda **la query che ha
scritto** e si esegue a mano. Qui la query era giusta.

**Com'è adesso.** Il modello ha uno strumento (`interroga_dati`) e lo può
usare fino a cinque volte: vede le righe e decide se bastano. Tre cose le
impone il codice, non il prompt:

- **zero righe tornano con l'avviso** «non concludere: guarda prima cosa
  esiste» (`esitoInterrogazione` in `_shared/assistente.js`) — è il passo
  che prima non poteva fare;
- l'errore torna scritto in italiano, così corregge la query;
- oltre cinque interrogazioni si chiude e si risponde con quello che si ha:
  un assistente che pensa per un minuto non serve a chi è al banco.

Più il **ragionamento esteso** (1.600 token: corto, perché la risposta
spesso si ascolta in piedi) e la **cache del prompt** — guida, catalogo e
schede sono identici a ogni domanda, e ripagarli ogni volta era tempo di
attesa e soldi.

Due regole del prompt nate dalle risposte vere: **deduci invece di
chiedere** («quanto costa il kit di PMU base, quello completo Elite» vuol
dire *KIT ELITE Completo* del corso *PMU BASE*: si va a cercarlo, non si
chiede quale kit intenda) e **i nomi li scrive chi vende, non chi
programma** (sempre `ilike`, su pezzi di parola).

**Il registro «dati» lo decide quello che ha fatto**, non quello che
dichiara di aver fatto (`registroFinale`): se ha interrogato, ha risposto
dai dati. «Come l'ho calcolato» mostra **tutti** i passi, anche quelli a
vuoto: è così che si vede dove ha cercato e cosa non ha trovato.

**«Quanto costa il kit X» ha una vista sua** (`analisi_kit_costi`), con lo
stesso conto di «Costo dei kit» in Gestione magazzino: un articolo senza
costo d'acquisto resta fuori dal totale, si conta e **si nomina**. Si
potrebbe comporre unendo due aree, ma sono due permessi diversi e il
conto andrebbe rifatto a ogni domanda.

### La voce parte dalla prima frase (3/11/2026)

Sempre il titolare: «è ancora lento nell'acquisizione dell'audio». Due
attese, entrambe tolte:

- **la lettura**: prima si mandava la risposta *intera* alla sintesi e si
  aspettava tutto l'audio prima di aprire bocca. Ora `spezzaPerVoce` la
  taglia in frasi — il primo pezzo corto di proposito — e mentre un pezzo
  suona si sta già scaricando il successivo. Il tempo prima della prima
  parola non dipende più dalla lunghezza della risposta. Se la sintesi
  esterna manca al primo pezzo si ripiega sulla voce del telefono; se si
  rompe a metà, il resto lo legge il telefono — meglio una voce diversa
  che una frase mangiata.
- **l'ascolto**: si aspettava che il browser dichiarasse la frase
  «definitiva», e su iPhone quel momento arriva quando vuole lui. Ora il
  riconoscimento resta aperto e **il silenzio lo misuriamo noi**: 900 ms
  senza parole nuove e la frase parte.

Resta una leva non tirata, ed è la più grossa: **la risposta in
streaming** dal server, per iniziare a parlare prima che il modello abbia
finito di scrivere. Vuol dire SSE dalla edge function fino al browser, ed
è un lavoro a parte.

Prove in `prove/assistente-sui-dati.test.js` (36).

### Il materiale dell'evento: la spunta a sinistra, e una casella in meno (3/11/2026)

In Gestione eventi → scheda dell'evento → **Materiali**, la spunta del
rientro (`rientro_verificato_il`) era in fondo alla riga, 16 px e
attaccata alla frase che dice quanti pezzi devono tornare. Chi gira fra
gli scaffali con lo scatolone in mano cerca **un quadrato da toccare**,
non una riga da leggere: ora è il primo elemento della riga, a sinistra
della foto, 40×40 di area premibile con la casella da 24, verde quando è
spuntata. La frase resta sotto, allineata alla foto: la spunta si tocca,
il conto si legge.

E le caselle numeriche sono **una sola**, «Da portare». «Partito» era il
posto per scrivere a mano una quantità uscita diversa da quella da
portare — mai usata, mentre il tasto «Partito» in cima fa la stessa cosa
per tutte le righe insieme. Il dato (`quantita_portata`) resta e lo
scrive quel tasto; **cambia che non si corregge più riga per riga**: se
dalla sede esce una quantità diversa, va corretto il «Da portare» prima
di premere Partito. Due frasi che mandavano a quella casella sono state
riscritte.

### La banca si interroga indietro nel tempo, guardando prima (3/11/2026)

Il titolare: «collegandoti al servizio che gestisce la connessione con la
banca, risali a tutti i bonifici a MT.DERM fino a oggi». Non si poteva: il
collegamento Lunch Flow è nato il **13/10/2026**, il primo giro ha preso
novanta giorni e `lunchflow-sync` sapeva chiedere solo «dall'ultimo
movimento meno cinque giorni» oppure «novanta giorni». Sotto il
**30/07/2026** l'estratto conto in app non esiste, e metà anno non aveva
dati su cui rispondere.

Ora la funzione accetta il periodo, e sa **guardare senza scrivere**:

```
{ dal: "2026-01-01" }                          lo chiede e lo importa
{ dal: "2026-01-01", prova: true }             lo chiede e NON scrive
{ dal: "...", prova: true, cerca: "mt.derm" }  e dice quali righe, col totale
```

La prova viene prima perché **la risposta non è garantita**: un consenso
PSD2 spesso si ferma a novanta giorni, quindi la prima cosa da sapere è
se la banca quella storia ce l'ha. In prova non si scrive niente — né
movimenti, né saldo, né l'ora dell'ultimo giro, nemmeno in caso di
errore. Il periodo lungo si chiede **un mese alla volta** e ogni mese
torna col suo conto: non sappiamo se l'aggregatore tronchi una risposta
troppo grande, e una risposta troncata in silenzio è peggio di un errore.

In Riconciliazione banca, accanto a «Aggiorna ora», c'è **«Risali nel
tempo»**: la data, un filtro facoltativo sulla controparte, «Guarda cosa
c'è». Il tasto che importa **compare solo dopo la risposta** e passa da
una conferma che dice cosa entra in prima nota — mesi di movimenti sono
una decisione, non l'effetto collaterale di una domanda.

**Pubblicata il 4/11/2026** (versione 15; fino a quel momento in
produzione c'era ancora quella del 13/10, che `prova` non la leggeva —
cioè il tasto «Guarda cosa c'è» avrebbe **scritto**. Una funzione non
pubblicata non è un ramo che non si usa: è un tasto che fa un'altra
cosa).

**E la domanda ha una risposta, misurata lo stesso giorno in prova.**
Verso MT.DERM è uscito **un solo bonifico: 2.175,00 €** il 24/09/2026
(più 1,00 € di commissione), «Invoices RO 5003, RO 5004», riconciliato
con la spesa «Acquisto pigmenti vecchia fattura»; e 94,50 € il
07/10/2026, ma via PayPal.

**Da gennaio a luglio non si può sapere, e adesso è un fatto e non
un'ipotesi**: interrogata mese per mese, la banca ha risposto **zero
righe** per tutti e sette i mesi, e 93/195/205/17 da agosto a novembre.
Il consenso PSD2 non arriva sotto **agosto 2026**. In app l'estratto
conto copre dal 01/07/2026 (645 righe dal file, 128 da Lunch Flow),
quindi tutto quello che la banca possiede è già dentro e non c'è niente
da importare. Per gennaio–giugno le strade sono fuori dall'app: il
portale della banca, o le fatture passive di MT.DERM su Fatture in
Cloud. Che qualcosa prima ci sia lo suggerisce il bonifico stesso, che
si chiama «vecchia fattura» e ne salda due insieme.

### Le statistiche di canale si filtrano per categoria (3/11/2026)

Chiesto dal titolare per **Statistiche Vendite al Banco** e **Statistiche
Vendite Shop Online** (`PaginaStatisticheVenditeCanale`, una pagina per
tutti e due i canali). La tendina sta accanto alla barra del periodo —
sono le due domande che si fanno insieme, «come è andata la laminazione a
ottobre» — e rispecchia l'albero dello shop, coi figli rientrati.

**La regola che decide i numeri:** una categoria non è una proprietà
dell'ordine, è una proprietà delle **righe** — in uno scontrino ci sono un
kit di laminazione e un pigmento. Quindi scegliendo un reparto non si
filtrano gli ordini continuando a sommarne il totale (sarebbe «il
fatturato degli ordini che contengono laminazione», un altro numero che
sembra lo stesso): si tengono **le sole righe di quel reparto**, e
incasso, pezzi e classifica sono quelli. La spedizione resta fuori,
«Vendite» conta gli ordini con almeno una riga dentro, e una riga che è
solo una parte dell'ordine lo dice («parte dell'ordine»). **Senza filtro
non cambia niente**: l'incasso resta il totale dell'ordine, com'era.

Le categorie si leggono **con i padri** (`collegamentiConPadri`): chi
sceglie un reparto si aspetta dentro le sue sottocategorie. La riga si
riporta al prodotto con `prodottoDellaRiga` e **mai per nome**. C'è anche
«Righe senza categoria (e non a catalogo)», che al banco è dove finiscono
gli acconti e i saldi dei corsi battuti a mano.

Le tre tabelle (`prodotti_shop`, `categorie_prodotti`,
`prodotti_categorie`) sono state aggiunte alle due viste nella mappa di
`App.jsx`: senza, la tendina sarebbe vuota e non lo direbbe nessuno.
Prove in `prove/statistiche-filtro-categoria.test.jsx`, che montano l'app
vera, navigano fino alle due pagine e controllano i numeri sotto filtro.

### Registrazione clienti, in Home per tutti (3/11/2026)

Chiesta dal titolare: una tessera in Home **visibile da tutti**, master
comprese, dove chi incontra un cliente lo registra. Due sezioni in una
pagina (`src/clienti/RegistrazioneClienti.jsx`): **Registra un cliente** e
**Clienti registrati**, l'elenco di tutti, con ricerca.

**Il permesso nasce acceso per tutti, e resta un permesso vero.**
`registrazioneclienti` è in `TASTI_HOME` — quindi ha la sua casella in
Gestione utenti, Password master, Password venditori e Password
assistenti — e la migrazione `20261103170000` l'ha scritta nei permessi di
**tutte le 53 righe** esistenti (7 utenti, 17 master, 21 venditori, 8
assistenti). Un utente creato domani la trova dentro da sé, perché il
tasto «Genera nuovo utente» ora parte da **`PERMESSI_DI_PARTENZA`** invece
che da una lista vuota: una tessera «di tutti» che non entra nei default
sarebbe «di tutti tranne chi arriva dopo», e nessuno se ne accorgerebbe.
Una tessera sempre visibile a prescindere dalla casella sarebbe stata più
breve da scrivere, ma la casella avrebbe mentito.

**Il luogo non si scrive, si scegli.** La città si cerca scrivendola — lo
stesso meccanismo del comune di nascita in Iscrizione allievi
(`cercaComuni` sull'elenco ISTAT che l'app si porta già dietro, nessuna
rete) — e scelta dal suggerimento riempie da sé **provincia, regione e
CAP**. Provincia e regione sono in sola lettura: una regione battuta a mano
diventa «Puglia», «puglia», «PUGLIA» e «Apulia», e l'elenco dei clienti
per regione non si fa più. Dove i CAP sono molti (Roma ne ha 82) resta la
tendina, perché quello non lo può sapere nessuno al posto di chi registra.
`CampoComune` ha preso un `onScegli` facoltativo che restituisce la
proposta intera — `{ nome, sigla }` — perché la sigla della provincia la
sa solo l'elenco; chi non lo passa non cambia comportamento.

**Il telefono è forzato col +39**: il prefisso sta fuori dalla casella e
non si tocca, e in archivio finisce sempre nella stessa forma
(`telefonoIta`: «347 123 4567», «+39 3471234567» e «0039 347-1234567»
diventano `+393471234567`; lo zero davanti a un cellulare si toglie). Un
numero estero oggi da qui non si registra: è una decisione da prendere,
non un campo da allargare di nascosto.

**Chi è «già registrato», che è la regola vera.** Parole del titolare: «in
caso di omonimia l'utente va considerato già registrato se tutto
corrisponde, anche la mail e il numero di telefono, perché se abbiamo un
utente con lo stesso nome ma numero di telefono e mail sono diversi, per
noi è un secondo utente». Quindi l'identità è **nome + cognome + email +
telefono**, e la città ne resta fuori di proposito: chi trasloca non
diventa un secondo cliente. Per questo email e telefono sono
**obbligatori** — sono loro a distinguere due omonimi, e senza di essi la
seconda persona con lo stesso nome verrebbe respinta come doppione.

La regola sta in un **indice unico** sulla tabella (normalizzato:
maiuscole indifferenti, spazi ripuliti, del telefono contano le sole
cifre), non nel browser. Il controllo che la pagina fa prima di salvare
serve a mostrare **quale** riga è già in archivio — «utente già
registrato» senza dire chi lascia il dubbio — ma due venditori che premono
Salva nello stesso istante li ferma solo il database, e il 23505 torna
come lo stesso messaggio. Provato in transazione annullata: la stessa
persona scritta in un altro modo rifiutata, l'omonimo con contatti diversi
accettato.

`chiaveIdentita` e l'indice **devono normalizzare allo stesso modo**, e
qui il banco di prova ha trovato un difetto vero: la chiave della pagina
confrontava le cifre grezze, quindi «333 111 2223» appena battuto e
«+393331112223» in archivio sembravano due persone — la pagina non vedeva
il doppione e lo fermava solo il database, dando il messaggio giusto per
il motivo sbagliato. Ora il telefono passa prima dal `+39`.

**La matita e il cestino** (stesso giorno, chiesti subito dopo). Ogni riga
dell'elenco ha due tastini da 44×44 a destra: **modifica** porta la riga
dentro lo stesso modulo — un modulo gemello vorrebbe dire due posti dove
cambiare una regola — e salvando **aggiorna quella scheda**, non ne crea
una nuova; **cancella** chiede conferma **col nome davanti** e la toglie.

Tre dettagli che sono il punto: la scheda in correzione è esclusa dal
controllo del doppione (`giaRegistrato(..., esclusoId)`), altrimenti si
rifiuterebbe da sola — «utente già registrato» sarebbe lei; il `+39` si
toglie dal valore che si vede, o rientrerebbe due volte; e **chi ha
registrato la riga non si riscrive**, è la storia di quella riga —
la correzione aggiunge `modificato_il` / `modificato_da` (migrazione
`20261103180000`) e l'elenco lo mostra accanto.

**E dal 4/11/2026 la cancellazione ha il suo cestino** (migrazione
`20261104110000`), chiesto dal titolare. Prima cancellava e basta — era
scritto nella pagina, «non si recupera», ed era la stessa forma del
guasto del 26/10 sulle vendite di Elia Cito: nessuna copia e nessun nome
di chi aveva premuto. Ora `cliente_cestina(id, chi)` copia la riga in
**`clienti_cestino`** e la cancella **nella stessa transazione**, e
`cliente_ripristina(id)` la rimette com'era; un cron alle 04:25 svuota
quello che ha più di sei mesi, come il cestino delle vendite alle 04:20.

Tre cose decise lì dentro, e ognuna per un motivo:

- **la copia è la riga intera in jsonb**, non colonna per colonna: il
  giorno che `clienti_registrati` prende una colonna nuova, una copia a
  colonne la perderebbe in silenzio, e un ripristino che restituisce una
  scheda incompleta è peggio di nessun ripristino. Accanto restano nome,
  cognome, email e telefono in chiaro, perché il cestino si deve poter
  leggere senza aprire il jsonb;
- **il ripristino può essere rifiutato, ed è giusto**: se nel frattempo
  la stessa persona è stata registrata di nuovo, l'indice unico
  sull'identità non lo lascia passare. La funzione traduce quel rifiuto
  in una frase che dice cosa fare, e la pagina mostra **quella** invece
  di una traduzione propria. Provato in transazione annullata: cestina,
  ripristina, ripristino rifiutato dopo una nuova registrazione, e
  cestinare una riga che non esiste;
- **la linguetta «Cestino (N)» compare solo se c'è qualcosa dentro**, e
  il conteggio si chiede sugli **id nel corpo** della risposta e non con
  `head: true`. Con `head` il numero arriva in un'intestazione HTTP
  (`Content-Range`): dove quella non c'è il numero resta sconosciuto e
  la linguetta non compare — cioè proprio quando il cestino è pieno.

La conferma col nome davanti resta: un cestino non è una scusa per far
cancellare le cose con leggerezza.

Prove in `prove/registrazione-clienti.test.jsx` (18): le regole una per
una, e la pagina montata per davvero — si scrive la città, si preme il
suggerimento, si controlla che provincia/regione/CAP si siano riempiti, si
salva, si rilegge il doppione, si cambia il telefono e la seconda persona
entra; poi la matita (la riga torna nel modulo, il telefono senza prefisso
doppio, l'update sull'id giusto) e il cestino, con la conferma annullata
che non cancella niente.

### «Stampe»: l'elenco dei corsi per chi deve solo stampare (3/11/2026)

Chiesta dal titolare per **Raffaele**: una tessera in Home con la lista
dei corsi **in ordine cronologico** e, accanto a ogni nome, **Diplomi** e
**Nomi**. Niente altro — non si entra nelle classi, non si modifica, non
si cancella, non c'è il calendario. È la stessa lista di Gestione corsi
con gli stessi filtri (corso, città, master), la stessa ricerca e le due
tab Programmati/Passati, che qui servono più che altrove: i diplomi si
stampano a corso finito.

**Com'è fatta, e cosa NON è stata duplicata.** La pagina è `GestioneDate`
in `soloLettura` — la modalità che esisteva già per il profilo kiosk — con
un solo pezzo nuovo: `azioniRiga(cd)`, una prop facoltativa che arriva
fino a `DateRaggruppatePerCitta` e mette i tasti del chiamante accanto a
ogni riga. Chi non la passa non cambia di niente.

**I due PDF li compone un solo posto.** `generaPdfDiplomi` e
`generaPdfSegnaposti` sono usciti da dentro `SchedaData` e stanno a
livello di modulo: li chiamano sia la scheda della classe sia «Stampe».
Non aprono finestre e non scaricano niente — tornano i byte, l'elenco di
chi è rimasto fuori e un `esito` che dice cosa è successo; a parlare ci
pensa chi chiama, che sa dov'è l'utente. Due copie avrebbero voluto dire
due diplomi diversi dallo stesso archivio, e il giorno in cui qualcuno
sposta il nome di mezzo centimetro in un posto solo non se ne accorge
nessuno finché il foglio non è in mano all'allieva. Le regole delicate
non si sono toccate: il diploma viene **solo** dal pacchetto, e il motivo
per cui non esce si dice allieva per allieva.

**Il permesso è `stampe` e ce l'ha solo lui** (migrazione
`20261103190000`: la riga `utenti_app` «Raffaele Villanno», la sua riga
`venditori`, e il profilo Programmatore che serve a verificarla).
**Nessun bypass per chi amministra**, a differenza di Regolamenti: chi
amministra entra nelle classi e stampa da lì, questa pagina esiste per
chi non ci deve entrare.

**Due cose trovate dal banco di prova, e vale la pena ricordarle.** La
prima è la trappola di questo file: i nuovi `useState` erano accanto alla
funzione che li usa, cioè **dopo i return anticipati del gate**, e la
pagina moriva con «Rendered more hooks than during the previous render» —
ora stanno con gli altri stati, in cima. La seconda: in `soloLettura` la
riga riceveva `onApriData={() => {}}`, quindi mostrava la freccina e il
dito del mouse **per non fare niente**; adesso riceve `undefined` e non
finge (vale anche per il profilo kiosk).

Prove in `prove/stampe.test.jsx` (7): la tessera solo col permesso, i due
tasti su ogni riga, l'assenza di matita/cestino/calendario/barra di
Gestione corsi, la riga che premuta non apre la classe, i filtri e la
ricerca uguali, e i due messaggi che spiegano perché un diploma non esce
(«non ha nessun pacchetto») o che la classe è vuota — senza generare
nessun PDF.

### Il bundle eredita il back order dai suoi pezzi (4/11/2026)

Il titolare: «nonostante con il mascara abbia attivato il backorders, il
relativo bundle del mascara da 10 pezzi, non leggendo disponibili i pezzi
necessari per comporsi, mi risulta sempre indisponibile». Aveva ragione, e
il caso era esatto: **Mascara Kerafill 1pz**, 7 pezzi in casa e back order
acceso, quindi ordinabile a scorte zero; **Espositore 10pz**, bundle
virtuale, 7 ÷ 10 = **zero componibili** → sul sito indisponibile. Il pezzo
singolo si ordinava, l'espositore no, senza nessuna ragione perché
fossero diversi: il conto della disponibilità guardava solo le giacenze,
e per lui un componente a back order era un componente che non c'è.

**La regola, decisa dal titolare: il bundle lo eredita.** Se ogni
componente che lo blocca — quello che finisce prima, cioè quello che
decide il minimo — è a sua volta ordinabile a scorte zero, il bundle va
sul sito come ordinabile, con la frase del pezzo singolo (o la sua, se
qualcuno l'ha scritta sull'espositore). Si accende e si spegne da sé
seguendo i componenti: nessuna casella da ricordare su ogni bundle.

**I limitanti, non tutti.** Un componente che ne ha cinquanta non blocca
niente, e pretendere il back order anche da lui terrebbe fermo
l'espositore per colpa di un pezzo che abbonda. Ma **basta uno** che
manca e non si riordina perché il bundle resti chiuso: prometterlo
vorrebbe dire prendere un ordine che non si può evadere.

**E la disponibilità resta il numero vero.** Non si gonfia la quantità
per far comparire il tasto: al sito va **zero** — quanti espositori si
compongono davvero — e il back order di WooCommerce fa il resto («su
ordinazione», e si compra). Dichiarare due espositori che non esistono
vorrebbe dire prometterli a chi paga.

**La regola sta in `_shared/bundle.js`, e il perché è il punto.** Il
conto dei bundle vive in **due** posti: `sincronizzaDisponibilitaBundle`
(`_shared/woo.ts`), che gira quando un ordine **online** muove i
componenti, e `woo-riallinea-shop`, che gira ogni notte e dopo ogni
movimento di magazzino — cioè dopo le vendite **al banco**. Una regola
scritta in uno dei due sarebbe giusta per metà delle vendite, e nessuno
saprebbe quale metà. (Le altre due copie della formula, nella scheda
prodotto e al POS, rispondono a un'altra domanda — «quanti se ne
compongono adesso» — e restano come sono: quel numero non cambia.)

In `woo-riallinea-shop` questo è l'unico caso in cui si scrive sul sito
qualcosa oltre alla quantità, e non contraddice la regola scritta lì
sopra: su un prodotto normale il back order è **una scelta di chi apre la
scheda** e resta sua, su un bundle virtuale è un **valore calcolato**,
come la quantità accanto. Il flag viene riscritto anche in locale
(`prodotti_shop.backorder_attivo`), dopo la conferma del sito e prodotto
per prodotto: se restasse spento in app mentre il sito vende a scorte
zero, la scheda mentirebbe a chi la apre.

Prove in `prove/bundle-backorder.test.js` (18), sui numeri veri del
mascara e sui casi che la farebbero sbagliare.

**Pubblicata e verificata lo stesso giorno**, su quattro funzioni — i due
moduli condivisi stanno dentro il pacchetto di ognuna, quindi
`woo-riallinea-shop`, `woo-webhook`, `woo-import-storico` e
`assistente-regole` sono state ripubblicate insieme. **Erano tre, non
uno:** il giro in prova ha trovato da riaprire anche **Kit laminazione
essential** e **Excellentia Siero ricrescita Ciglia — Espositore 10pz**,
fermi per lo stesso motivo e senza che nessuno lo sapesse. Dopo il
riallineamento, sul sito tutti e tre risultano `onbackorder`,
`backorders: notify`, quantità **0** e acquistabili.

### L'assistente dichiara il periodo, e le date se le misura (4/11/2026)

Nasce dalla risposta che Chiara si è sentita dare: «quanti pigmenti da
luglio?» → «900 e passa». Il conto era giusto, il **periodo** no — 936
boccette è gennaio-novembre, da luglio sono 274 — e il periodo non era
scritto da nessuna parte. **Un conto giusto sul periodo sbagliato è il
modo peggiore di sbagliare, perché sembra giusto** e nessuno lo mette in
dubbio.

Sotto, misurato, c'era di peggio: **le fonti non cominciano insieme.**

| Fonte | I dati cominciano |
|---|---|
| Shop online, incassi di prodotti | 15/03/2022 |
| Acconti dei corsi | 30/08/2025 |
| Spese | 02/07/2026 |
| Iscrizioni | 29/07/2026 |
| Classi in calendario | 08/08/2026 |
| Vendite al banco | 05/09/2026 |
| Pre corso e saldi | 16/09/2026 |

Quattro anni e mezzo fra la più vecchia e la più giovane. «Com'è andato
maggio» dà una risposta che **sembra** completa e contiene solo lo shop;
confrontare il 2024 col 2026 vuol dire confrontare un canale con sette.

**La vista `analisi_copertura`** (migrazione `20261104100000`) misura
quelle date **sul dato stesso a ogni lettura** — 61 ms — e il catalogo
che il modello legge finisce col riquadro «DA QUANDO CI SONO I DATI» più
quattro regole obbligatorie: dichiara sempre il periodo con le date
anche se nessuno l'ha chiesto; se il periodo chiesto comincia prima dei
dati di quella fonte, dillo; non confrontare due periodi che la fonte
non copre allo stesso modo; di' cosa resta fuori (i pigmenti dati dentro
ai kit dei corsi non sono una vendita, e «quanti ne sono usciti» e
«quanti ne abbiamo venduti» sono due domande diverse).

**Le date NON stanno nel prompt, e una prova lo impedisce.** Scritte a
mano invecchierebbero senza che nessuno se ne accorga: il giorno che si
importa lo storico del banco resterebbero quelle di oggi, e l'assistente
direbbe una cosa falsa con l'aria di saperla. Se il database non
risponde il catalogo resta quello di prima — meglio una risposta senza
l'avvertenza che nessuna risposta.

Vale per **entrambi** i registri, l'assistente flottante e «Chiedi ai
dati», perché il catalogo è uno: per questo `analisi-domanda` costruisce
il suo prompt a ogni domanda invece di tenerlo in una costante di
modulo. `analisi_copertura` è anche interrogabile, con `permessi: []`,
perché non contiene nessun importo e nessun nome: solo fonti, due date e
un conteggio. Prove in `prove/assistente-sui-dati.test.js` (46).

### Lo svuotamento di Varnish non funziona, e si sa perché (4/11/2026)

Verificando gli espositori è venuto fuori il guasto che sta **sotto** a
tre casi già visti. Sull'espositore del mascara: WooCommerce e la Store
API dicono «su ordinazione, acquistabile»; la **pagina servita a un
cliente** diceva ancora **«Esaurito», senza tasto per comprare**, ed era
la copia generata alle 01:21 — prima del riallineamento. La stessa
pagina chiesta con un parametro qualsiasi in coda (che aggira la cache)
rispondeva **«Disponibile su ordinazione»** col tasto. Quindi: dato
giusto, pagina vecchia.

Uno svuotamento completo lanciato a mano risponde `ok` ma non cambia
niente, e nei passi che restituisce c'è il colpevole:

```
passi: [..., "varnish:regex:400", "varnish:200 pagine", "cloudflare:si", ...]
```

**La PURGE «a tappeto» su Varnish torna 400.** L'ipotesi, da verificare
appena si tocca lo snippet: `wordpress/elitederma-svuota-cache.php`
manda quella richiesta a `home_url('/')`, cioè all'indirizzo
**pubblico** del sito — esce su internet, passa da **Cloudflare**, che
non sa cosa sia una PURGE e risponde 400. Varnish, che sta sul server,
non la vede nemmeno. Va mandata al server stesso (`127.0.0.1`) con
l'intestazione `Host` del dominio, che è quello che fa il ripiego
pagina-per-pagina — l'unico passo che non fallisce, e che però copre
solo 200 indirizzi e non prende tutto.

Cloudflare si svuota (`cloudflare_attivo: true`, `cloudflare:si`), ma
non basta: la copia vecchia è **all'origine**. È il motivo per cui le
pagine «si sistemano da sole» dopo qualche ora — scadono, non vengono
svuotate.

**Cosa spiega**: le descrizioni e le foto del microblading corrette il
3/11 e invisibili per sei ore; «N2 Fixa» del 2/11 con «Leggi tutto» per
cinque ore; gli espositori di oggi. Tre sintomi, una causa.

**Perché non è ancora corretto**: lo snippet vive in Code Snippets su
WordPress, dove da qui non si scrive — le chiavi WooCommerce sanno
toccare prodotti e ordini, non codice. La correzione va importata a
mano (il `.json`, non incollata: su uno snippet lungo l'editor rovina il
testo). Per renderlo autonomo servirebbe una password per applicazioni
di un amministratore, cioè la facoltà di **eseguire PHP** sul negozio:
decisione del titolare, non presa.

### Gli sconti della fiera si copiano anche dalle master (4/11/2026)

Il titolare, guardando «Sconto agli eventi, al banco della fiera»: «in
questa area dobbiamo mettere anche il pulsante di copia dagli sconti
master». C'era solo **Copia da corsi**; ora ce n'è uno per fonte, su
tutte e due le serie (carta e contanti).

**Non è un doppione, ed è il motivo per cui ne servono due.** Il codice
d'aula è lo sconto che la scuola fa ai **suoi allievi**; il referral
personale è quello che una master fa a un **cliente qualunque** — e al
banco di una fiera il cliente è proprio quello. Quale delle due tabelle
somigli di più alla fiera lo sa chi la fa, non chi programma.

Tre cose decise lì dentro:

- **Si copia qui e basta.** Premere il tasto scrive solo l'impostazione
  degli eventi: nessun coupon da riallineare, nessuna riga di base da
  riscrivere — quelle servono ai codici, e una fiera un codice non ce
  l'ha. Le **soglie di spesa viaggiano con la tabella**, o la fascia
  copiata finirebbe su un carrello diverso da quello di là.
- **Da una tabella tutta a zero non si copia** (`serieScontoConPercentuali`).
  Qui `serieScontoScritta` sarebbe la domanda sbagliata: la serie delle
  master **nasce già fatta, con sei zeri** (`FASCE_SCONTO_DEFAULT`),
  quindi «esiste» sempre. Un tasto acceso lì sopra prometterebbe di
  ricopiare una tabella e invece azzererebbe lo sconto della fiera, in
  silenzio e con un gesto solo. Niente da copiare = niente tasto.
- **Una serie senza codici mai scritta mostra la tabella vuota**, non
  «Caricamento regole…». Per una serie *con* codici quel null vuol dire
  «la regola non è ancora arrivata» e si aspetta; per gli eventi una
  regola non esiste proprio, quindi vuol dire «mai scritta». Prima si
  restava su quella frase per sempre, e con essa **sparivano i tasti
  Copia da…**: erano invisibili esattamente la prima volta, che è
  l'unica volta in cui servono.

`SchedaFasceCodiceAula` non ha più una fonte sola (`copiaDa` /
`onCopiaCarta` / `onCopiaContanti`) ma un **elenco** `fontiCopia` di
`{ nome, carta, contanti }`; una funzione mancante vuol dire «di là non
c'è niente da copiare» e il tasto non compare. La serie needling passa
la sua unica fonte da quel nuovo elenco. Prove in
`prove/sconti-eventi-copia.test.jsx` (2): il pannello montato per
davvero, i quattro tasti premuti uno per uno, e il controllo che le due
fonti scrivano **numeri diversi** — se copiassero la stessa tabella,
averne due sarebbe peggio che averne uno, perché sembrerebbe una scelta
e non lo sarebbe.

### Il kit apre il bundle prima di guardare le giacenze (6/11/2026)

Il titolare: «l'app non mi fa andare avanti nel confezionamento dei kit
perché dice che mancano i box kit da 10 anellini. I box sono formati
dagli anellini singoli, e di anellini singoli ce ne sono migliaia».
Aveva ragione, e il caso era esatto: **«Box Anellini x i Kit 10 pz»** è
un bundle virtuale (10 anellini + 1 astuccio), con 3.000 anellini e 110
astucci in magazzino, e la preparazione si fermava con «ci sono 0 pezzi,
non posso scaricarne 8». Quello zero era la giacenza **del bundle**, che
di suo non esiste.

**Il difetto era l'ORDINE di due controlli giusti.** Lo scarico dei kit
chiedeva prima «questo prodotto conta a magazzino?» e solo dopo apriva il
bundle nei suoi pezzi. Su un bundle virtuale `conta_magazzino = false` è
giusto — è una ricetta, non una scatola sullo scaffale — e lo faceva
scartare **prima** dell'apertura. Peggio: scartato di lì, finiva nel ramo
dei rientri, che prendeva «delta positivo **oppure** non conta a
magazzino» e quindi raccoglieva anche un delta **negativo**. Al database
arrivava «togli 8 pezzi» su un prodotto che una giacenza non ce l'ha, e
`stock_muovi` lo rifiutava in blocco: giustamente, ed è l'unico motivo per
cui il guasto si è fatto sentire.

**Perché il blocco è stata la fortuna.** Lo stesso difetto, su un bundle
che in quella casella un numero ce l'aveva, non bloccava niente e
scriveva una cifra falsa. **«Aftercare post trattamento vit A+D 25pz»**
(bundle virtuale da 25 bustine, `quantita` 2) se l'è vista scalare
**tredici volte dall'8 settembre al 27 ottobre, in tutto 184**, mentre le
657 bustine vere non sono mai uscite dal magazzino. Il tasto funzionava,
quindi nessuno ha controllato. Stesso giro su «Vassoi minitray monouso 25
pezzi», sette movimenti dal 1° settembre. Quei
movimenti restano in archivio: **le giacenze storiche non sono state
corrette**, perché su un bundle virtuale quel numero non vuol dire niente
e perché cosa sia davvero uscito dagli scaffali lo sa solo chi conta.

**Com'è adesso**: `movimentiKitDaDelta` (in App.jsx, accanto a
`righeScarico`) prende la mappa «prodotto → di quanto si muove» e
restituisce scarichi e rientri **dopo** aver aperto i bundle. Tre cose
decise lì dentro:

- **prima si apre, poi si filtra.** Dopo l'apertura restano solo prodotti
  veri, e `conta_magazzino = false` torna a voler dire quello che dice in
  tutto il resto dell'app: niente giacenza, niente movimento — in
  **nessuno dei due versi**. Il «Microscopio», che ha `1` in quella
  casella col flag spento, prima scendeva a zero e al kit dopo avrebbe
  bloccato la preparazione come il box degli anellini.
- **la stessa porta la usano anche i rientri**, tutti e due
  (`ripristinaMagazzinoDaScaricoInterno` e `ripristinaKitRientro`, che
  prende la lista dichiarata dalla master). Correggere solo lo scarico
  sarebbe stato peggio di non correggere niente: usciti i componenti e
  rientrato il bundle, il magazzino si sbilanciava a ogni giro, e nel
  verso che fa comodo — più pezzi di quelli che ci sono.
- **i versi si sommano dopo l'apertura**, perché lo stesso componente può
  arrivare da due bundle diversi, uno che esce e uno che rientra: due
  righe sullo stesso prodotto sarebbero due conti separati, ognuno
  convinto di essere solo.

**E un bundle aperto a vuoto si nomina** (distinta vuota, o componenti
fuori anagrafica): niente righe, nessun movimento, e il pacco partirebbe
senza quei pezzi con il tasto che dice di sì. È il modo in cui questo
guasto tornerebbe, quindi lo scarico si ferma e dice quale. Oggi non
capita: i soli due bundle dentro ai kit sono questi due, e la distinta ce
l'hanno.

Il POS questo difetto non l'ha mai avuto: `righeScarico` lì sta davanti a
tutto. Prove in `prove/kit-con-bundle-si-apre.test.js` (9), sui numeri
veri degli anellini.

**Un pacco sigillato e una ricetta si somigliano e sono opposti**
(6/11/2026, deciso dal titolare guardando i due numeri rimasti). Il
titolare: «Copriclip sono pacchi da 125 pezzi dalla fabbrica che poi noi
apriamo per fare il pezzo singolo, quindi è giusto che abbia giacenza
propria». **«Copri clip box da 125 pz»** era registrato come bundle
virtuale, cioè come una ricetta che non esiste sullo scaffale: al sito
andava `floor(24.004 / 125) = 192` disponibili mentre i pacchi chiusi
sono **199**, e quel 199 non lo leggeva nessuno. Rimesso nella forma che
hanno già i 18 pacchi veri — aghi, lame, cuffie, microbrush: `semplice`,
`bundle_con_giacenza_fisica`, `prodotto_sfuso_id` verso «Copri clip 1pz»,
125 pezzi per confezione, **nessuna riga di distinta** (lì il legame coi
pezzi passa da «Apri confezione», non da `bundle_componenti`, e tenere
tutte e due le dichiarazioni vuol dire che un giorno si contraddicono).
Migrazione `20261106120000`, col rollback scritto dentro.

Il costo è stato **scritto**, 1,25: finché era virtuale glielo calcolava
`conCostoDeiBundle` dalla distinta (125 × 0,01), e da `semplice` quel
calcolo non lo tocca più — senza, un prodotto che si vende davvero
sarebbe rimasto «senza costo di acquisto», cioè senza margine, senza
fascia di sconto e senza punti alla master. È lo stesso numero di prima,
non una stima.

**«Confezione Anellini Sterili 30 pz» invece è giusta così** (bundle di
30 anellini più bustina e adesivo, confermato dal titolare). Si porta
dietro **983 in `quantita`**, che su un bundle virtuale non legge nessuno
— né il sito, che la disponibilità la calcola dai componenti, né
Gestione magazzino, che su `conta_magazzino = false` quel campo non lo
mostra. Resta scritto qui perché è una trappola per chi apre la tabella
(ha ingannato me): azzerarlo è un movimento di rettifica, e quel gesto lo
decide il titolare, non chi legge.

**Il «Microscopio»** è un accessorio didattica di COLORI E CORREZIONI, un
pezzo solo, non in vendita: `conta_magazzino` spento è giusto e resta
così. Prima scendeva a zero al primo corso e dal secondo in poi avrebbe
bloccato la preparazione come il box degli anellini; adesso semplicemente
non si muove. Accendere quella casella vorrebbe dire sapere che il
microscopio è in aula e non a magazzino — e bloccare un secondo corso che
lo chiede nelle stesse date: è un'informazione vera, ma è una scelta sua.

### «Aggiorna lo shop»: la risposta persa non è un lavoro fallito (6/11/2026)

Il titolare preme «Aggiorna lo shop» in Gestione magazzino e legge **«Non
riuscito: Failed to send a request to the Edge Function»**. Misurato lo
stesso giorno da riga di comando, il giro **non fallisce**: risponde in
**23 secondi**, scrive **182 giacenze**, svuota tutta la cache del sito.
Il tempo si spende quasi tutto in WooCommerce — due blocchi da cento
prodotti, circa dieci secondi l'uno; lo svuotamento completo della cache
ne costa 3,3 (misurato tre volte). La prova a vuoto, che legge e basta,
risponde in 0,8.

Quindi **non era il riallineamento a fallire, era il viaggio di ritorno
della risposta**. `FunctionsFetchError` vuol dire «il `fetch` non ha mai
avuto una risposta da leggere»: non è un 500, non è un rifiuto, non c'è
nessun codice di stato. Ventitré secondi sono tanti per un telefono che
deve tenere aperta una connessione — basta lo schermo che si spegne, un
cambio di app, il passaggio dal wi-fi ai dati. Escluse per prova la CORS
(preflight e risposta portano `access-control-allow-origin: *`, anche sul
401) e la cache del sito (3,3 secondi, costanti).

**«Non riuscito» su un lavoro riuscito è peggio di un tasto che non
risponde**: manda a cercare un guasto che non c'è, e intanto il sito è
già aggiornato. Ora `esitoRiallineaShop` (in App.jsx, fuori dal
componente per poterla provare) distingue i tre casi — andata bene, il
sito ha rifiutato, la risposta non è tornata — e sull'ultimo dice quello
che si sa davvero: che il comando era partito, che quasi sempre il sito è
stato scritto lo stesso, e che ripremere non fa danni (il riallineamento
riscrive gli stessi numeri, non li somma). E si rilegge `prodotti_shop`
**anche** quando la risposta si perde: il giro può aver scritto stato e
back order dei bundle, e la pagina deve mostrare quello che c'è adesso.
Prove in `prove/riallinea-shop-risposta-persa.test.js` (6).

**Resta da decidere, e vale la pena saperlo:** ogni giro completo si
chiude con `ok: false` per un prodotto solo, **«Kit henne business (id
672): ID non valido»**. In app è `attivo = false` con `stato = 'publish'`,
quindi il riallineamento prova a metterlo in privato sul sito a ogni
giro; su WooCommerce il prodotto 672 **non esiste più** (404, verificato).
È un puntatore morto che continuerà a segnare rosso per sempre. Due
strade, tutte e due da decidere: togliergli il `woo_product_id` in
anagrafica, oppure insegnare alla funzione che un 404 mentre si nasconde
un prodotto **è il risultato voluto** — di là non c'è più — e scrivere
`private` in locale. La seconda è la correzione vera e vuole una
pubblicazione.

### L'hennè si paga a totale, comunque lo si paghi (6/11/2026)

Era in sospeso dal 16/10/2026. Il titolare ha dettato la regola: «Costa
un tot e non è importante se lo paghi con iva o cash senza iva. Devi il
totale pattuito. Qualsiasi somma pagata con qualsiasi sistema somma per
raggiungere il totale.»

Nella scheda del corso ci sono **due interruttori vicini che parlano
tutti e due di IVA**, ed è per questo che si confondono:

- **«Come si pattuisce il prezzo»** (`corsi.prezzo_iva_inclusa`) decide
  solo da quale forma parte una scheda **nuova**, netto o già lordo. Non
  converte e non tocca nessun importo.
- **«Verifica sul totale pagato»** (`corsi.saldo_su_totale_pagato`)
  decide quanto «Restano da pagare» toglie dal pattuito per ogni quota
  incassata: l'**imponibile** (spento) o il **totale davvero incassato**
  (acceso). Questo i soldi li tocca: è la cifra che si chiede a una
  persona.

Confrontati tutti i corsi: **uno solo** aveva i due in contraddizione, e
era **HENNE INDIVI** — pattuito lordo, residuo calcolato sull'imponibile.
Acceso con `20261106180000`, rollback scritto dentro; `HENNE` era già a
posto. Nessun importo è stato convertito o riscritto.

Non si era ancora visto perché su quel corso c'è **una sola iscrizione**,
saldata «Cash no iva», dove imponibile e totale coincidono. Sarebbe
uscito alla prima persona che paga con un metodo che l'IVA ce l'ha: 550
pattuiti, 550 incassati, e la scheda avrebbe continuato a chiederne
**99,18** che nessuno deve. **Un residuo sbagliato non lo mette in dubbio
nessuno**: è scritto dall'app, davanti a chi incassa.

Con l'interruttore acceso il conto è quello dettato dal titolare:
`quantoTogliere` prende il `totale` di ogni quota segnata pagata —
acconto, pre corso e le righe aggiunte con «+» — qualunque sia il metodo.

**E dallo stesso giorno la regola la può dire anche la singola scheda.**
Richiesta del titolare: nei «Dati di vendita» dell'iscrizione, accanto a
«netto senza IVA» e «finale IVA inclusa», c'è un **terzo modo — «verifica
sul totale»** (`iscritti.totale_pattuito_modo = 'totale'`). Prima quella
regola stava solo sul corso, quindi per applicarla a una persona sola
bisognava cambiare l'impostazione di tutto il corso.

Tre cose decise lì dentro:

- **La scheda può solo accendere la regola, mai spegnerla**
  (`siVerificaSulTotale`, fuori dal componente per poterla provare). Se
  bastasse scegliere «netto» su una scheda di un corso che si paga a
  totale, le due iscrizioni già salvate come `lordo` e le **189 senza
  niente** cambierebbero di colpo il residuo che mostrano — soldi diversi
  chiesti alle stesse persone, senza che nessuno abbia toccato quelle
  schede. **Il corso resta il pavimento.**
- **Una scheda nuova su un corso che si verifica sul totale parte già da
  lì**: è la regola scritta di quel corso, e farla riscrivere a mano ogni
  volta vuol dire che prima o poi qualcuno se ne dimentica. I soldi non
  cambiano — quel corso sottraeva già il totale incassato; cambia che
  adesso la scheda lo dice invece di lasciarlo implicito.
- **Serve una migrazione per quello che sembra un bottone in più**
  (`20261106190000`): la colonna ha un CHECK che ammetteva due soli
  valori, e senza allargarlo PostgREST avrebbe rifiutato **l'intera**
  scrittura della scheda, non il solo campo — lo stesso guasto del 18/10
  sulle spedizioni POS. Nessuna riga toccata.

Gli altri due modi restano quello che erano: solo la lettura del numero,
che in archivio ci va **digitato e non convertito**. Prove in
`prove/verifica-sul-totale-pagato.test.js` (5), compresi i 550
dell'hennè, che devono fare residuo **zero** e non 99,18.

### Permessi e grado si rileggono all'apertura (7/11/2026)

Due segnalazioni nella stessa ora, dalla fiera, con la stessa causa:
«Olga non vede più i prezzi dei corsi» (il permesso ce l'aveva, dato
dopo che era entrata) e «Chiara non può ancora fare gli omaggi» (il
grado di supervisore acceso mentre lei era dentro — e l'omaggio **è** un
privilegio del grado, `puoScontare`, non una casella personale).

Permessi e grado erano fotografati all'accesso e messi da parte per
tutta la sessione. Esisteva già una rilettura all'apertura, ma **solo
per le utenze d'ufficio**, e il commento diceva che per master e
venditori «non c'è niente da rileggere»: non era vero — i permessi
stanno sulla loro riga esattamente come sulle altre. Ora si rilegge da
**tutte e quattro le porte** (master, venditore, assistente, utenza),
così basta ricaricare la pagina.

**E il conto dei permessi è uscito dal Gate** (`permessiDiAccesso`).
Stava scritto là dentro quattro volte, una per ramo, e fuori non si
poteva rifare — ed è proprio il motivo per cui la rilettura copriva solo
un caso su quattro. Ricostruirlo a mano nella rilettura avrebbe voluto
dire due liste che un giorno si staccano, e quel giorno qualcuno perde
una tessera che ha: i permessi si ereditano in tutte e due le direzioni
(una master col venditore collegato ha i suoi e i suoi; un venditore
collegato a una master eredita i suoi, `dashboardmaster` compreso se lei
ce l'ha).

Tre cose decise lì dentro:

- **`data` deve essere UNA riga con il suo id.** Una finta del banco di
  prova che non filtra restituisce un elenco, e fidarsi di quello
  vorrebbe dire azzerare i permessi di chi sta usando l'app. C'è una
  prova che lo impedisce.
- **Il grado non si abbassa da qui.** `supervisore` vale programmatore e
  `amministratore` vale amministratore, ma chi è entrato con la password
  di sistema resta quello che è: una rilettura non può declassare chi sta
  lavorando.
- **Il grado si scrive anche nella sessione**, o a ogni ricarica si
  ripartirebbe da quello vecchio e la Home lampeggerebbe.

Prove in `prove/supervisore.test.jsx` (7): il grado dato mentre la
persona è dentro vale al ricarico; una casella nuova su un venditore
compare al ricarico (il caso di Olga) e il suo grado **non** si alza da
sé; e se il database non risponde con una riga sola, i permessi non si
toccano.

### Il supervisore: i privilegi del programmatore a chi non lo è (7/11/2026)

Il titolare: «attiva anche a Chiara Colonnelli le stesse mie funzioni di
programmatore e accesso, anche se lei non è programmatore: deve venire a
supervisionare tutte le aree e avere i miei stessi privilegi».

**Il grado, qui, non sta su una riga: lo decide quale password si batte.**
C'è una riga di sistema `__programmatore` con la sua password, una
`__admin`, e tutti gli altri entrano con la propria e valgono «user» più
i permessi scritti. Quindi dare a qualcuno i privilegi del programmatore
aveva due strade, e la prima è stata scartata:

- **dargli la password del programmatore**: due persone dietro la stessa
  identità. Ogni vendita, ogni consenso, ogni modifica risulterebbe del
  programmatore, e per togliere l'accesso a una si dovrebbe cambiare la
  password all'altro;
- **una casella sulla sua riga** (`master.supervisore`, e
  `utenti_app.supervisore` per il giorno in cui servisse a un'utenza
  d'ufficio). Entra con la **sua** password, resta **sé stessa** — nome,
  id, attribuzione — e il grado diventa programmatore. Si revoca
  spegnendo la casella, e quel gesto riguarda lei sola. Migrazione
  `20261107170000`, accesa su Chiara **per id**.

**E il grado adesso apre anche le tessere.** `apriViewProtetta` e
`puoAprireVista` aprivano già al programmatore qualunque vista: era solo
la Home a restare indietro, perché le tessere si leggevano dai permessi
scritti sulla riga. Funzionava per un motivo che non è una regola — la
riga `__programmatore` le ha elencate tutte a mano — e si rompeva a ogni
tessera nuova: `modellefiera` è esistita per mezza giornata senza che
quella riga la conoscesse. Ora `tastoAbilitato` risponde sì al
programmatore. **Non** le sono stati copiati i permessi a mano: copiare
una lista vuol dire ricordarsi di aggiornarla per sempre, e un permesso
dimenticato non si vede — si vede una tessera che non c'è.

**Cosa le apre, detto per intero**: tutte le aree e ogni vista protetta,
i conti e gli incassi, Gestione utenti e i permessi degli altri, il
prezzo a mano sul POS e la cifra «In più €», le impostazioni dei
consensi, e gli strumenti di impaginazione — rinominare le tessere,
spostare le sezioni — che valgono **per tutti**.

Prove in `prove/supervisore.test.jsx` (4): entra col suo codice e il
grado è programmatore mentre nome e id restano i suoi; vede tessere che
le sue caselle non le darebbero; una master senza la casella resta una
master; e la colonna si legge davvero dal database — nel Gate le colonne
si elencano una per una, e `puo_omaggi` era già stato dimenticato una
volta.

### «Non vede più i prezzi dei corsi»: i permessi si leggono all'accesso (7/11/2026)

Il titolare, dalla fiera: «Olga non vede più i prezzi dei corsi. I
venditori tutti le devono vedere». Misurato prima di toccare, e sono
venute fuori **tre** cose diverse.

**Il permesso ce l'aveva già.** `prezzicorsi` era sulla sua riga. Lo
avevano 18 venditori su 21: i tre senza — Alice Salvitto, Angelica
Burelli, Tommaso Giumbini — hanno una casella sola in tutto, quindi non
gliel'ha tolto nessuno, non l'hanno mai avuta. Adesso ce l'hanno tutti e
21 (migrazione `20261107180000`).

**Allora perché non la vedeva: i permessi si leggevano UNA VOLTA,
all'accesso**, e restavano scritti nella sessione del browser
(`sessionStorage.edc_utente`). Una casella data dopo che la persona è
entrata non compariva finché non usciva e rientrava — e nessuno pensa di
doverlo fare. **Risolto lo stesso giorno**, dopo che lo stesso difetto è
costato una seconda segnalazione nella stessa ora («Chiara non può
ancora fare gli omaggi»: il grado di supervisore acceso mentre lei era
dentro): vedi «Permessi e grado si rileggono all'apertura» qui sotto.

**E la cosa più grave, trovata di fianco: Olga non poteva aprire il
POS.** Le quattro master del banco (Chiara, Elia, Stella, Valentina)
hanno `pos`; le quattro righe **venditore** del banco — Andrea, Elena,
Olga, Stefano — no. Non si era visto perché entrando con la password
venditore si eredita anche i permessi della master collegata, e Andrea la
ha; Elena e Stefano entrano da un'utenza d'ufficio. **Olga non ha
nessun'altra identità**: con la sua password la tessera POS non c'era —
cioè la persona per cui il giorno prima si era scritta la preselezione
del banco non poteva aprire il banco. Acceso sulle quattro righe
venditore, ricavate dal team della fiera e non da una lista di nomi.

È la stessa lezione del giorno prima, da un'altra parte: **la tessera
segue la password che si batte**, e la stessa persona ha due o tre
identità. Un permesso dato all'identità sbagliata è un permesso che non
c'è.

### Il POS fisico al banco, e la cifra scritta a mano (7/11/2026)

Due richieste dello stesso momento, con la fiera di Napoli aperta.

**«Anche il POS fisico, che non è necessariamente carta Stripe».** La
scelta fra «POS fisico» e «Stripe» esisteva solo per chi
amministra, perché il terminale sta in amministrazione. Ma a una fiera il
terminale lo si porta al banco, e senza quella scelta chi vende aveva una
strada sola — il QR — che davanti a una cliente che porge la carta non è
una strada. Ora la vede anche **chi ha la preselezione del banco**: non
una lista di nomi, ma chi il database dice che vende al banco di quella
fiera (`eventi_team.vende_al_banco`) e finché l'ora del banco non è
passata. Si accende e si spegne con la fiera, da sé.

**Resta una dichiarazione, non una prova**, e per questo non diventa la
scelta di partenza: col terminale la vendita si registra senza che
nessuno abbia visto i soldi arrivare — il database la accetta solo perché
quel segno c'è (`terminale_fisico`), e resta scritto sulla vendita. Il
banco si apre sul QR, che è l'unica carta che si prova, e si passa al
terminale quando lo si usa.

**E dal 7/11/2026 sera sono QUATTRO TASTI, non due e poi altri due.** Il
titolare, dalla fiera: «non è necessario selezionare prima pagamento con
carta e poi il tasto Stripe o POS esterno. Ci vogliono 4 tasti separati, 2
sopra e 2 sotto: sopra «Stripe» e «POS fisico», sotto «Contanti» e
«Buono Amazon».» Era la seconda segnalazione sullo stesso tasto in
mezza giornata — «non vedo il tasto POS fisico» — e la prima volta la
risposta era stata sbagliata: il tasto c'era, ma **stava dentro il
riquadro che si apre scegliendo la carta**, cioè dietro a un gesto che
non fa chi non sa che dietro c'è qualcosa. Una scelta annidata la trova
solo chi già sa che esiste.

Ora i quattro stanno in una griglia 2×2 (`gridTemplateColumns: "1fr 1fr"`)
e ognuno si preme una volta sola. **Dove il terminale non c'è il tasto non
c'è**, e gli altri tre scorrono a riempire la griglia: un tasto che non
si può premere è un dubbio, non una scelta. Due cose da sapere:

- **Stripe e POS fisico restano tutti e due «POS»** per la vendita, per
  l'IVA e per i punti: `metodoPagamento` resta `pos` e `modoIncassoPos`
  dice quale dei due. Sono due tasti perché al banco sono due gesti
  diversi, non due metodi di pagamento — e cambia una cosa sola, che il
  QR il pagamento lo **prova** e il terminale lo **dichiara**.
- **Il carrello sospeso adesso porta anche QUALE carta** (`modoIncassoPos`
  nella fotografia). Prima non serviva, perché era un dettaglio dentro
  «carta»; da quando è un tasto, un carrello ripreso che tornasse sul QR
  farebbe ricominciare da capo un incasso già battuto sul terminale. Si
  ripristina **solo a chi il terminale ce l'ha**: ripreso dall'ufficio,
  un carrello della fiera mostrerebbe quattro tasti e nessuno scelto, e
  manderebbe `terminale_fisico` su una vendita che nessuno ha battuto.

Il nome a video è **«POS fisico»** — quello che dice il titolare — e con
esso i due messaggi del QR fallito. Dentro, `terminale_fisico` e
`modoIncassoPos === "esterno"` non sono stati rinominati: li guarda il
database, e un rinominare cosmetico su una serratura non si fa.

**«È meglio che scrivo una cifra io da scontare: se vedo che il prezzo fa
7,56 e voglio fare 6,90, scrivo a mano meno 60 euro».** Serve ad
arrotondare il totale, e per questo è una casella **a parte** — «In più
€», nel riquadro degli sconti, solo per il programmatore — e non lo
«Sconto vendita» che c'era già: quello è *alternativo* allo sconto fiera
e ai codici (uno o l'altro, mai sommati, e con la fiera accesa è spento).
Questa invece **si somma** a quello che sta valendo, che è esattamente
la cosa che le altre caselle hanno il divieto di fare. Appena si scrive
la cifra, accanto compare quanto si incassa: cercare una cifra tonda
contando a mente davanti al cliente è il modo di sbagliarla.

Tre cose decise lì dentro:

- **Il tetto al subtotale resta.** Un carrello non si sconta più di
  quanto vale: oltre, il totale si ferma a zero e la riga lo dice.
- **Resta scritta sulla vendita** (`vendite_shop.sconto_a_mano_eur`,
  migrazione `20261107160000`). Senza, in archivio resterebbe solo un
  totale più basso di quello che le tabelle dicono, e nessuno saprebbe
  che un pezzo di quello sconto non viene da nessuna tabella ma da una
  decisione presa al banco. Chi ha battuto è già scritto; questo dice
  quanto ha tolto di suo. Nota tecnica: `registra_vendita_pos` costruisce
  la riga con `jsonb_populate_record`, che **ignora** le chiavi che non
  sono colonne — senza la migrazione il numero non avrebbe fatto fallire
  niente, si sarebbe perso in silenzio.
- **Le percentuali attribuite non la contano.** Le frasi «Codice valido:
  −x%», «Fasce degli eventi: x% su questo carrello», «Sconto del corso
  applicato: −x%» dicono quanto ha fatto *quella* cosa, e ora leggono
  `percentualeDaTabelle` (sconto **meno** la cifra a mano). Sommandoci gli
  euro tolti da una persona, una fascia del 12% comparirebbe come 13,8 e
  un codice al 30% come 34: vero sul carrello, falso sul cartellino — lo
  stesso guasto del «−4,81%» su un carrello che ne riceveva 8,55. Le
  righe del carrello invece la contano, perché lì il numero è quello che
  la cliente paga: con 0,66 a mano la riga passa da 32,21 a 31,55 e il
  totale torna.

La cifra **si azzera a ogni vendita nuova** (un arrotondamento che resta
acceso si ripete sullo scontrino dopo, e nessuno lo vede) e **sta nella
fotografia del carrello sospeso**, come lo sconto fiera: ripreso il
carrello, il totale concordato col cliente deve essere ancora quello.

**E il prezzo scritto a mano su una riga è il prezzo FINALE** (deciso lo
stesso giorno: «il prezzo che posso correggere è anche il prezzo finale,
quello dopo un eventuale sconto»). Prima quella cifra era il nuovo *punto
di partenza* e lo sconto si applicava sopra: scritto 30,00, con il 12%
della fiera si incassavano 26,40 — e chi aveva concordato trenta euro al
banco ne incassava ventisei senza averlo deciso. Misurato, c'era di
peggio: la fascia si scegli sul margine dell'**anagrafica** (listino meno
costo), non sul prezzo scritto, quindi la percentuale non si abbassava
mai. Su un pigmento che costa 10, scritto 13,00, la cliente pagava 11,44
— **9,38 netti, sotto costo**, e niente lo diceva.

Ora una riga con un prezzo concordato esce dallo sconto delle tabelle e
lo dice («prezzo concordato, non si sconta»); il resto del carrello
continua a scontarsi, e il tasto ↺ rimette il listino e con esso lo
sconto. Si riconosce da `prezzoListino`, che la correzione scrive sulla
riga, e sulla vendita resta `prezzo_corretto_a_mano`.

**La terza copia dello stesso conto, e come si è fatta sentire.** Il
totale del carrello lo calcolavano tre funzioni «di carrello»
(`scontoAFasceCarrello`, `scontoCouponCarrello`,
`scontoAcquistoMasterCarrello`) con la stessa formula che
`scontiPerRigaCarrello` applica riga per riga. Finché le due dicevano lo
stesso numero non si vedeva; appena una riga ha smesso di scontarsi, il
totale ha continuato a scontarla e **il riproporzionamento le ha
ributtato addosso la differenza** — cioè il prezzo «finale» tornava a non
essere finale. L'ha preso il banco di prova al primo giro, non l'uso.
Adesso **il totale è la somma delle righe**: `scontiPerRigaCarrello` con
`scontoApplicato: null` restituisce il conto naturale, e da lì esce il
totale. Le tre funzioni restano, usate una riga alla volta.

E i centesimi di resto dell'arrotondamento **non vanno su una riga
concordata**: vanno sull'ultima riga che può prenderseli. Se sono
concordate tutte restano sull'ultima, perché l'alternativa è che le righe
non sommino quello che si incassa — e un totale che non torna con le sue
righe è peggio.

**La quarta copia, e una che resta.** `contoCarrello` — l'elenco dei
carrelli sospesi, e il dettaglio che chi amministra legge mentre chiude
il carrello di un altro — rifà il conto per conto suo: lì la riga col
prezzo concordato è stata allineata, altrimenti mostrava uno sconto che
quella riga non prenderà. **Resta però fuori la cifra «In più €»**: un
carrello sospeso la porta nella sua fotografia, ma quella tabella non la
conosce, quindi per quel carrello mostra un totale più alto di quello che
si incasserà. È informativa e non registra niente, ma va saputo — e va
sistemato.

**Controllate le vendite al banco in archivio** (7/11/2026): le righe
sommano il totale su tutte, comprese le sette della fiera di oggi.
L'unico scarto è POS-1793740596726 del 3/11 — righe per 382,01 e totale
348,12 — ed è giusto: era un **acquisto personale** di una master che ha
speso 33,89 di provvigioni maturate. La merce vale 382,01, in cassa sono
entrati 348,12, il resto l'hanno pagato le provvigioni. Il riquadro dei
conti ha la sua riga «Provvigioni usate» apposta; sulla vendita però quel
numero **non è scritto**, e si ricava solo dalla differenza: è una cosa
da sapere quando si controlla un totale.

Prove in `prove/pos-fiera-terminale-e-sconto-a-mano.test.jsx` (11): il
terminale c'è per chi sta al banco e non per gli altri, si spegne passata
l'ora, il banco si apre sul QR, **si scegli con un tocco e non con due**
(e quel tocco toglie di mezzo il QR); la cifra a mano la vede solo il
programmatore, si somma allo sconto fiera, trascina le righe del
carrello e non sfonda il subtotale. In
`prove/pos-incasso-carta.test.jsx` c'è anche il guardiano della forma
vecchia: «Tipo di incasso carta» non deve ricomparire.

### Il pagamento splittato: contanti più carta, con due sconti (7/11/2026)

Il titolare, dalla fiera: «sotto al totale ci devono essere due tasti,
modalità di pagamento in unica soluzione o splittato. Se scrivi splittato
ti dà due caselle: nella prima ci scrivi quanto paga in contanti, e in
quella sotto, in base a quanto hai scritto, viene riportato l'importo
rimanente con lo sconto aggiornato per la parte residua con POS fisico o
Stripe.» E, subito dopo: «per ora questa funzionalità la aggiorni solo
sul POS programmatore e sul POS Chiara.»

**Perché non è una sottrazione, ed è tutto il punto.** In contanti e a
carta lo sconto non è lo stesso: alla fiera di Napoli le due serie dicono
**4/6/10/13/14/15% la carta** e **6/8/12/14/16/20% il contante**, secondo
il margine del prodotto. Quindi un carrello pagato metà e metà non ha un
prezzo solo da spezzare: ha due prezzi, e bisogna decidere quale vale su
quale parte. Sui tre conti possibili ha scelto il titolare:

> **Il contante compra merce.** I 40 € in contanti comprano 50 € di merce
> allo sconto dei contanti; i 50 € di merce che restano si pagano a carta
> con lo sconto della carta. Su 100 € di merce (80 tutto contanti, 85
> tutto carta) si incassano **82,50**.

Le due prove che è il conto giusto, e sono anche due prove del banco:
dando **tutto** in contanti si torna esattamente al totale «tutto
contanti», dando **zero** a quello «tutto carta». Nessun salto, e nessun
vantaggio inventato in mezzo. Gli altri due conti li ha scartati: scontare
tutto come contanti vorrebbe dire che un euro in contanti vale come darli
tutti; scontare tutto come carta vorrebbe dire che pagare in contanti non
serve a niente.

**Il conto sta in `contoSplittato`, e le righe in
`scontiPerRigaSplittati`.** Ogni riga prende la sua fetta di sconto
contanti e la sua fetta di sconto carta, nella stessa proporzione in cui
il carrello è stato pagato: così la somma delle righe fa lo sconto del
totale senza che nessuno debba fidarsi, e il **margine per prodotto**
resta vero nelle statistiche. Il riproporzionamento dei centesimi è
uscito da `scontiPerRigaCarrello` (`riproporzionaSconti`) ed è lo stesso
per tutti e due i conti: due copie si staccherebbero il giorno che una
impara qualcosa, e le righe smetterebbero di sommare quello che si
incassa. Per la stessa ragione le **tabelle** sono una funzione del metodo
(`fasceDelPagamento(inContanti)`) e non due costanti: lo stesso conto
letto due volte.

**In archivio è una vendita sola con due importi** (deciso dal titolare
fra le due strade). `metodo_pagamento = 'misto'`, più
`incasso_contanti_eur` e `incasso_carta_eur` (migrazione
`20261107200000`). Lo scontrino è uno, il numero d'ordine è uno, il
magazzino si scarica una volta; spezzarla in due vendite avrebbe voluto
dire spezzare le righe dei prodotti — mezzo pigmento su una e mezzo
sull'altra — e due scontrini per un acquisto solo.

Due vincoli nel database, perché qui una bugia non si vedrebbe:
**una vendita mista deve portare i due importi** (una chiave sbagliata nel
payload e `jsonb_populate_record` la ignora in silenzio: resterebbero zero
in tutte e due le casse) e **i due importi devono fare il totale**. E la
**prova del pagamento** vale adesso anche sulla parte a carta: senza,
lo splittato sarebbe diventato la strada per registrare una carta non
provata — bastava scrivere un euro di contanti. Il pagamento col QR deve
corrispondere al **resto**, non al totale, ed è il resto che il QR chiede.
Provati in transazione annullata tutti e sette i casi: misto senza prova
rifiutato, misto sul terminale registrato, somma sbagliata rifiutata,
misto senza i due importi rifiutato, misto con la carta a zero registrato,
e le vendite normali a carta e in contanti esattamente come prima.

**Chi legge quei due numeri.** `incassoContantiDi(v)` e
`incassoCartaDi(v)` (più `incassaContanti(metodo)`) stanno in un posto
solo, e su ogni vendita che non è mista tornano **esattamente** il numero
che l'app leggeva prima: è il modo di insegnare lo splittato alla
contabilità senza rimettere mano a 4.398 vendite in archivio. Da lì
passano la busta della classe (ci entra la parte in contanti, e la vendita
prende il suo numero di busta), le appendici, la cassa contanti, le
vendite del corso divise per cassa, l'avviso prima di cestinare, lo
sgancio dalla busta, e il «come hanno pagato» del conto evento e del
Dettaglio vendite — dove una vendita mista si **divide fra le due voci**,
perché «misto» non è un modo di pagare.

**I punti di una vendita mista si contano come carta**, ed è voluto: la
vista `v_punti_master_righe` decide `e_cash` con
`metodo_pagamento in ('contanti','buono_amazon')`, quindi «misto» per lei
è carta — e il POS mostra lo stesso numero. La master prende qualche punto
in meno di quanti le darebbe la fetta in contanti; vale la regola di
sempre, **la vista comanda**, e due conti diversi sugli stessi punti
sarebbero peggio. Il riquadro dei totali e la dashboard dicono la stessa
cifra.

**E in splittato le due righe del «netto scontato» non si mostrano**: con
un codice sul netto quei due pezzi facevano la riga «Imponibile», che in
una vendita mista si calcola in un altro modo — due numeri veri che
insieme direbbero una cosa falsa.

**L'IVA sta solo sulla parte a carta.** Il contante senza fattura non
genera imposta: è la convenzione di tutta l'app, non una regola nuova.
Quindi su una vendita mista l'imponibile è il contante per intero più il
netto del resto; scorporarla su tutto dichiarerebbe un'imposta che nessuno
verserà.

**Dove lo splittato NON si può fare, e non è una dimenticanza:** con la
**fattura** (una fattura si emette su un incasso solo, e cosa ci va dentro
di una vendita mista è una decisione, non un calcolo), con l'**omaggio**
(non incassa niente) e con l'**acquisto personale** (lì una parte la
pagano le provvigioni maturate e i soldi in gioco sono tre). Al posto del
tasto spento c'è la ragione scritta. E una vendita mista **non si
rietichetta** dalla colonna Incasso di Vendite al banco, come una pagata
con Stripe: i due importi resterebbero a dire un'altra cosa.

**Chi ce l'ha:** `ruoloUtente === "programmatore"`, che vuol dire il
titolare e **Chiara** — il grado di supervisore la porta a programmatore,
quindi non è servito nessun permesso nuovo. La cifra in contanti **si
azzera a ogni vendita nuova** (un contante rimasto scritto finirebbe sulla
cliente dopo) e **sta nella fotografia del carrello sospeso**: ripreso il
carrello, al cliente si chiede lo stesso resto che gli era stato detto.

Prove in `prove/pagamento-splittato.test.jsx` (16): il conto e i suoi due
estremi, il tetto, la cifra a mano che si toglie dal resto, le righe che
sommano **esattamente** lo sconto del carrello con percentuali in mezzo
alle due, le due casse in archivio (compreso un reso che esce da tutte e
due in proporzione), e il gesto col POS vero montato — i due tasti solo al
programmatore, le due caselle, il resto che compare, il QR che chiede
21,73 invece di 32,21, e il contante che copre tutto.

### «Non vedo più i prezzi corso»: era una cartella (7/11/2026, sera)

Terza volta nello stesso giorno che torna la stessa frase, e le prime due
risposte — giuste entrambe — non erano **la** risposta:

1. al mattino «Olga non vede più i prezzi dei corsi» → il permesso ce
   l'aveva; `prezzicorsi` è stato acceso su tutti e 21 i venditori
   (`20261107180000`);
2. subito dopo → i permessi si leggevano una volta sola, all'accesso: una
   casella data a chi è già dentro non compariva. Corretto («Permessi e
   grado si rileggono all'apertura»);
3. la sera, ancora. **E il motivo era in Home**: `prezzicorsi` non è una
   tessera di primo livello, sta **dentro la cartella «Storico allievi»**
   (`impostazioni_layout_tasti`, pagina `home`, creata il 2/10/2026) con
   `crmallievi` e `storicoallievi`. Chi vende al banco — Olga, Andrea,
   Stefano, Elena, Elia — ha il permesso **solo** di quella: in Home
   vedevano una cartella chiamata «Storico allievi» che conteneva una cosa
   sola, i prezzi dei corsi. Nessuno la apre cercando un prezzo.

**La regola che ne resta: una tessera dentro una cartella il cui nome dice
un'altra cosa è una tessera che non esiste.** La cartella funzionava come
scritto — si nasconde solo se dentro non ha niente di visibile, e mostra il
conto delle tessere visibili — quindi non c'era nessun difetto da trovare
nel codice, e cercarlo lì è costato due diagnosi. Quando qualcuno dice «non
vedo più X» e il permesso c'è, **si guarda l'ordine dei tasti di quella
pagina prima del codice**: `impostazioni_layout_tasti` può averlo infilato
in una cartella, e la cartella la vede diversa ogni persona, perché dentro
ci resta solo quello a cui ha diritto.

Deciso dal titolare la sera stessa: `prezzicorsi` **tirata fuori in Home**,
subito dopo la cartella, che resta con CRM e Storico allievi. È un dato
(nessuna pubblicazione), e si vede al ricarico della pagina.

### I carrelli sospesi sparivano, e nessuno poteva saperlo (7/11/2026, sera)

Dalla fiera, col banco aperto: «stanno sparendo i carrelli memorizzati, tra
cui uno molto importante di Ingrid che superava i 1200 euro». Vero, e la
causa non era una cancellazione.

**Com'è fatta quella lista, che è l'origine di tutto.** I carrelli sospesi
non hanno una tabella: stanno tutti dentro **una riga** di
`impostazioni_layout_tabelle` (chiave `pos_carrelliSospesi`), riscritta per
intero a ogni salvataggio da qualunque dispositivo. Per questo esiste la
fusione (`LISTE_DA_FONDERE`): prima di scrivere si rilegge il database e si
uniscono le due liste per id, così nessuno cancella il carrello di un
altro. Due difetti la scavalcavano, e si sommavano:

- **una rilettura fallita cancellava i carrelli degli altri.** Era scritta
  `try { const { data } = await … } catch { … }`, ma **il client di Supabase
  non lancia niente** quando una richiesta va storta: restituisce
  `{ data: null, error }`. Quindi il `catch` non è mai scattato, e un errore
  di lettura — la rete di una fiera, un 401, il server che tossisce —
  arrivava alla fusione come «di là non c'è niente»: si scriveva la copia di
  quel dispositivo, e i carrelli salvati dagli altri telefoni sparivano.
  Ora una lettura che non riesce **ferma la scrittura** e la rimette in coda
  (`riprovaInvioCondiviso`, cinque tentativi a passo crescente): meglio un
  carrello che arriva al server in ritardo che quelli degli altri cancellati
  subito;
- **«salvato» si diceva prima di saperlo.** Il messaggio compariva
  all'istante, la scrittura partiva 600 ms dopo e, se non riusciva, finiva in
  un `console.warn`. Al banco si svuotava il carrello fidandosi di quella
  riga, e il carrello viveva **solo su quel telefono**: alla prima ricarica
  della pagina non c'era più — e il 7/11 ce ne sono state tre, una per
  pubblicazione. Ora `sorvegliaSalvataggioSospeso` aspetta l'esito, dice
  «è salvato su QUESTO dispositivo ma non è arrivato al server, non
  ricaricare la pagina», e quando la riprova riesce lo dice anche: un avviso
  rosso che resta acceso dopo che il problema è passato si impara a ignorare.

E la rilettura automatica non si prende più indietro la copia locale
**mentre una scrittura di quella copia è in viaggio** (`LAYOUT_INVII`
accanto a `LAYOUT_TIMER`): la risposta del database è vecchia per
definizione, e sovrascrivere vorrebbe dire cancellare dal telefono l'unica
copia che esiste.

**Perché non si è potuto ripescare quello di Ingrid.** Quella riga non ha
mai avuto storico, e un carrello sospeso **non muove il magazzino** (i pezzi
sono promessi, non scaricati): nessuna riga cancellata, nessun movimento,
nessun log. Non restava niente da cui risalire — l'unica copia era nel
telefono di chi l'aveva salvato, e si distrugge appena l'app torna in
primo piano e rilegge il database. Da oggi c'è
**`carrelli_sospesi_storico`** (migrazione `20261107213000`, trigger su
`impostazioni_layout_tabelle`): ogni versione della lista, con quanti
carrelli aveva prima e dopo e **gli id spariti** in una colonna sua. Si
archivia solo quella chiave — le altre sono impaginazioni, e perderne una
non costa niente. Il trigger nomina `old` **solo dentro un ramo che gira
per forza su un UPDATE**: su un INSERT quella variabile non è assegnata e
nominarla farebbe fallire la scrittura, cioè rifiutare una chiave nuova di
quella tabella per colpa di un archivio.

**Resta da fare, e va deciso:** i carrelli sospesi meritano una tabella
propria, una riga per carrello. Finché sono un unico JSON riscritto per
intero, ogni salvataggio è l'occasione di cancellare il lavoro di un altro
— adesso ci sono tre difese e uno storico, ma la forma è quella sbagliata.
E nell'app non c'è ancora un posto da cui **ripescare** un carrello dallo
storico: oggi si fa con una query.

Prove in `prove/carrelli-sospesi-non-si-perdono.test.js` (8): la fusione
tiene il carrello di un altro telefono, toglie solo quello che questo
dispositivo ha davvero buttato, e la lettura fallita **non scrive niente** —
era esattamente così che sparivano.

### Si iscrive anche chi vive in Svizzera (7/11/2026, sera)

Il titolare: «estendi la possibilità di iscrivere clienti dalla
Svizzera, quindi il modulo di iscrizione deve recuperare anche città,
province e cap svizzeri, e anche lo Stato deve essere selezionabile».

**Com'era.** La cascata della residenza — stato → regione → provincia →
comune → CAP — valeva per l'Italia e basta. Fuori Italia si premeva
«Altro stato» e si tornava a **tre caselle di scrittura libera**, cioè
esattamente la cosa da cui quella cascata esisteva per scappare: dai
moduli a mano libera erano arrivati «Vollw» per Volla, «Rome» e il CAP
«148» senza lo zero davanti. Chi vive a Sion rientrava lì.

**Gli elenchi stanno per Stato, e la cascata è una sola.** Il pezzo
nuovo è `src/iscrizione/residenza.js`: `elencoResidenza(stato)`
restituisce chi fornisce regioni, province, comuni e codici postali di
quel paese, e i due posti che scendono per gradini — la scheda del
venditore (`AreeAnagrafiche.jsx`) e il modulo dell'allieva
(`PaginaModulo.jsx`) — non sanno di che paese stiano disegnando. Un
`if (svizzera)` avrebbe voluto dire due rami per paese in due file, e
il giorno della Francia sei rami con la certezza che uno si dimentica.

**I dati svizzeri** sono in `src/comuni-svizzera.js`: **26 cantoni e
4.141 località con i loro NPA**, 85 KB nel bundle come i 7.904 comuni
italiani — la residenza si compila senza chiamate di rete, anche col
telefono senza campo. Si rigenera con
`node genera-comuni-svizzera.mjs`, che interroga **OpenPLZ API**
(openplzapi.org), la quale pubblica l'«Amtliches
Ortschaftenverzeichnis» di swisstopo. Non si legge swisstopo
direttamente perché il suo file ufficiale è uno zip, e Node non apre
uno zip senza una dipendenza.

Tre cose decise lì dentro, e ognuna per un motivo:

- **sopra il cantone non c'è niente.** In Italia la regione serve a
  tagliare 107 province in gruppi scorribili; i cantoni sono ventisei e
  stanno in una tendina sola. Quindi l'elenco dichiara `conRegione`, e
  in Svizzera la casella «Regione» dice «—» invece di chiedere una cosa
  che non esiste;
- **le etichette dicono il vero**: Cantone, Località e **NPA**, che è il
  nome del codice postale svizzero ed è quello scritto sulla busta.
  Valgono anche sulle righe bloccate del modulo, o un cantone
  comparirebbe sotto l'etichetta «Provincia». Le frasi delle tendine
  stanno **scritte** e non composte dall'etichetta: «— scegli l'NPA —»
  non si ricava senza indovinare un articolo, e un articolo indovinato
  si vede;
- **i nomi dei cantoni restano quelli della fonte**, bilingui dove lo
  sono («Valais / Wallis», «Graubünden / Grigioni / Grischun»), con la
  sigla accanto. «Svitto» e «Sciaffusa» sono italiano corretto e non li
  riconosce nessuno, e sulla busta c'è scritto l'altro: tradurli
  vorrebbe dire inventare un dato che la fonte non ha.

**Lo Stato ADESSO SI SCEGLIE, in tutti e due i posti.** Nella scheda
erano due voci — Italia e «Altro stato» — e il nome del paese si
batteva a mano: «SVIZERA» e «Svizzera» sono due paesi diversi per
chiunque debba contare. Ora la tendina porta Italia e Svizzera (quelle
con l'elenco), poi gli altri 230 Stati della lista ISTAT — la stessa
dello stato di nascita — e in coda «Altro stato», che apre la scrittura
libera **solo** per quello che in quella lista non c'è. Il modulo usa
la stessa lista e **la stessa scrittura in maiuscolo**: prima scriveva
«Svizzera» e la scheda «SVIZZERA», cioè due forme della stessa cosa in
archivio. Nel modulo la voce «Altro stato» non c'è, perché di là non
esiste una casella accanto in cui scrivere il nome, e una voce che apre
il vuoto è peggio di una voce che manca. Uno Stato che in archivio c'è
e nella lista non c'è **resta in coda marcato**: una tendina che mostra
il vuoto si spedisce senza accorgersene.

**E nel modulo l'allieva scegli anche il cantone.** Di qua la provincia
era una casella libera e la cascata partiva dal comune già scritto dal
venditore; per una svizzera che compila da zero non ci sarebbe stato
modo di arrivare alla propria località. Ora **dove sopra la provincia
non c'è niente** quella casella diventa una tendina — i ventisei
cantoni — e da lì scendono località e NPA. In Italia resta com'era: 107
province senza il gradino della regione sarebbero un elenco da scorrere
a vuoto, e quella casella la riempie quasi sempre il venditore.

**Cambiare paese cancella la sigla e il codice postale, non la città.**
Una sigla italiana sotto un indirizzo svizzero non vuol dire niente, e
un NPA sotto un indirizzo italiano nemmeno; un nome di città invece è
un nome, e se di là non esiste si vede marcato «fuori elenco» invece di
sparire senza dirlo. E **si guarda l'elenco, non il nome dello Stato**:
253 schede su 260 hanno la residenza italiana e lo Stato mai scritto,
quindi la casella vuota vale Italia — se passare dal vuoto a «Italia»
contasse come un cambio di paese, chi non ha fatto altro che dichiarare
l'ovvio cancellerebbe la residenza di quella persona.

**Un normalizzatore solo.** `normalizzaNome` era scritto due volte,
identico, in `AreeAnagrafiche.jsx` e in `comuni-regioni.js`: adesso è
uno (`normalizzaLuogo`, esportato di là e riesportato di qua). Due idee
di «stesso nome» un giorno si staccano, e quel giorno un comune che in
archivio c'è non si riconosce più nell'elenco.

**E LO STATO E' LA PRIMA CASELLA DI LUOGO CHE SI INCONTRA** (7/11/2026,
provando a iscrivere un allievo: «la selezione dello stato deve essere
la prima cosa che trovi in lista, altrimenti, trovando per prima la riga
della città, il risultato sarà sempre sbagliato»). Era una regola
mancante in due punti, e in entrambi il danno era lo stesso: chi compila
riempie dall'alto in basso, e una casella di luogo incontrata prima
dello Stato si riempie col paese sbagliato.

- nella **nascita** il «Comune» stava prima dello «Stato»: lo si cercava
  nell'elenco italiano — dove il paese di chi è nato a Sion non c'è — e
  solo dopo si trovava lo Stato. Che, scelto estero, **cancella il
  comune appena scritto**, perché un comune italiano sotto una nascita
  svizzera non vuol dire niente. Ora lo Stato viene prima e la casella
  del comune si spegne da sé — e il codice fiscale, che da quel comune
  si calcola, non nasce più da un dato da rifare;
- nella **residenza** la «Via» stava sopra lo Stato: si scriveva la via,
  il suggerimento portava con sé comune, provincia e CAP presi
  dall'elenco italiano **e scriveva «ITALIA» nello Stato**, e solo dopo
  si arrivava alla tendina. Per un allievo svizzero il risultato era
  sbagliato prima di cominciare. Ora la cascata è intera e in ordine —
  Stato → Regione/Cantone → Provincia → Comune/Località → CAP/NPA — e
  **la via viene per ultima**: l'indirizzo si legge dall'alto in basso
  come si scrive su una busta, e non si perde il «un tocco invece di
  cinque», perché la proposta riempie ancora quello che è vuoto e con il
  comune già scelto la ricerca si restringe a lui.

L'ordine è una riga di `disposizione.js`, quindi vale **insieme** nella
scheda del venditore, nel modulo dell'allieva e in Impostazioni → Modulo
di iscrizione. Una prova lo blocca confrontando la posizione delle
caselle nella pagina: senza, il giorno che qualcuno rimette la città
davanti non se ne accorge nessuno finché non arriva un altro allievo
straniero.

**UN ELENCO LUNGO SI CERCA, NON SI SCORRE** (7/11/2026, provandola:
«metti la barra di ricerca dove posso scrivere almeno qualche lettera,
per non farmi scorrere tutta la lista»). Gli Stati sono 232 e stavano in
una tendina sola: sul telefono, per arrivare al Portogallo si scorreva
fino in fondo. `CampoCerca.jsx` e' la stessa casella del comune di
nascita con una differenza che e' tutta: **li' quello che si scrive e'
il valore, qui e' solo un filtro**. L'elenco resta CHIUSO — finche' non
si tocca una voce non si e' scelto niente, e «SVIZERA» battuto a mano
non diventa un paese. Si cerca come si scrive (ogni parola e' l'inizio
di una parola del nome: «arab sa» trova Arabia Saudita), si mostrano
dodici voci e **si dice che ce ne sono altre** — dodici righe su
duecentotrentadue sembrano l'elenco intero, e chi non trova il suo paese
crede che non ci sia. Vale per lo Stato di residenza e per quello di
nascita, nella scheda e nel modulo.

**«Identificativo fiscale personale (TIN)»** (7/11/2026, dicitura
dettata dal titolare). Da quando si iscrive anche chi vive in Svizzera,
«Codice fiscale» era il nome di una cosa sola fra le tante che quella
casella puo' contenere. Ma la dicitura da sola sarebbe stata una
bugia: sotto c'erano i **sedici caratteri obbligati**, il filtro che
tiene solo lettere e numeri — e quindi mangia i punti dell'AHV svizzero,
che si scrive `756.1234.5678.97` — l'avviso «mancano quattro caratteri»
addosso a chi aveva scritto il numero giusto, e il **calcolo automatico**
che avrebbe proposto un codice italiano a una svizzera. Ora tutte e
quattro quelle regole valgono **solo per chi risiede in Italia**
(`campoFiscale` in residenza.js, un posto solo per scheda e modulo);
fuori si scrive quello che c'e' sul documento e nessuno lo corregge.
L'avviso dei sedici caratteri nomina «il codice fiscale» e non
l'etichetta intera (`nomeAvviso`): esce solo per chi risiede in Italia,
dove quella cosa si chiama cosi'.

**E I PUNTI DELL'AVS LI METTE LA CASELLA** (8/11/2026, chiesto dal
titolare provando l'inserimento: «mentre scrivi non appaiono i punti
automaticamente, che sarebbe perfetto»). Si battono le sole cifre e
`756.1234.5678.97` si compone da se', cifra dopo cifra; sul telefono
esce il tastierino numerico.

**Quel numero non si puo' CALCOLARE, e non e' una mancanza**: dal 1°
luglio 2008 l'AVS e' *non significativo* — `756` (la Svizzera) + nove
cifre **estratte a caso** + una cifra di controllo EAN-13 — e dentro non
c'e' niente della persona, apposta, perche' il vecchio numero conteneva
data di nascita e sesso. Il codice fiscale italiano si calcola perche'
*contiene* nome, sesso, data e comune; l'AVS lo assegna la Centrale di
compensazione e si copia dalla tessera. L'unica automazione possibile su
di lui e' il **controllo** della cifra finale, che prenderebbe una cifra
invertita o saltata: offerta al titolare, **non ancora chiesta**.

La formattazione sta in `formattaFiscale(testo, campo)` (residenza.js),
che e' l'unico posto in cui si decide cosa fa quella casella mentre si
scrive: la chiamano sia la scheda del venditore sia il modulo
dell'allieva, perche' due copie vorrebbero dire un numero accettato di
qua e rifiutato di la', sullo stesso documento. Il paese viaggia col
campo (`paeseFiscale`, scritto da `campoFiscale`). Due regole, e sono
tutte e due protezioni: **se c'e' una lettera non si tocca niente** (un
italiano che vive a Lugano in quella casella ci scrive il suo codice
fiscale, e levargli le lettere per fare spazio ai punti sarebbe, al
contrario, il guasto da cui veniamo) e **si raggruppa solo cio' che sta
diventando un AVS**, cioe' le cifre che cominciano per 756. Un punto non
si appiccica mai in coda a un gruppo finito: con «756.» gia' scritto il
tasto cancella toglierebbe il punto, la formattazione lo rimetterebbe, e
la casella sembrerebbe inchiodata. Prove in
`prove/residenza-svizzera.test.jsx`, dove si batte una cifra alla volta.

### Il prefisso telefonico si sceglie, e parte dalla residenza (8/11/2026)

Il titolare, subito dopo la residenza svizzera: «il prefisso telefonico
internazionale adesso e' scritto sulla casella nel testo +39, e in
futuro va selezionato da una tendina che ti propone come priorita'
quelli dello stato di residenza che hai appena inserito, e che in ogni
modo ti da' l'opportunita' di cambiarlo».

Era una scritta fissa in due posti — l'etichetta «Cellulare (+39...)» e
il suggerimento dentro la casella — e a chi vive fuori chiedeva un
numero che non ha. Ora accanto alla casella c'e' una tendina che si
cerca (per nome o per cifre), **gia' puntata sul paese di residenza**,
con l'Italia subito sotto e gli altri 231 in ordine.

**In archivio non cambia niente, ed e' il punto.** `iscritti.telefono`
resta UNA colonna di testo con prefisso e numero attaccati
(`+41791234567`), che e' la forma in cui l'app scrive i numeri italiani
da sempre. La tendina non e' un campo nuovo: e' un modo di leggere e
riscrivere quella stringa (`separaPrefisso` / `componiTelefono` in
`src/prefissi-telefonici.js`). Nessuna migrazione, e i numeri gia'
scritti si riaprono spezzati senza essere toccati.

**I dati si generano, non si scrivono a mano** (`genera-prefissi.mjs` →
`src/prefissi-telefonici-dati.js`, chiave = il codice catastale dello
Stato, non il nome). Fonte: il dataset `mledoze/countries` su GitHub,
letto direttamente perche' l'API restcountries l'8/11/2026 risponde
«versione dismessa» su ogni versione, v5 compresa. **L'Italia non e' in
quell'elenco** e non e' una dimenticanza: l'elenco ISTAT e' quello degli
Stati *esteri*, e la riga dell'Italia e' l'unica scritta a mano.

Tre cose che il generatore stampa a ogni giro, e che vanno rilette:

- **gli Stati senza prefisso** (oggi zero su 232). Una tendina che non
  propone il paese di chi si ha davanti e' peggio di una casella da
  scrivere;
- **i nomi riscritti a mano** (16: «Sudafrica» → «Sud Africa»,
  «Maurizio» → «Mauritius»…) **con il paese che hanno agganciato**. Un
  paese preso per assonanza e' un prefisso sbagliato addosso a una
  persona vera;
- **i paesi con piu' di un suffisso** (7). E' da li' che sono usciti due
  numeri falsi: il dataset tiene `root` = la **prima cifra** e il resto
  nei suffissi, quindi la radice da sola dava «Sant'Elena +2» e
  «Vaticano +3». La regola segue il piano di numerazione: un suffisso
  solo → radice+suffisso (Anguilla e' +1264); piu' suffissi su **+1 o
  +7** → la radice, che sono gli unici due prefissi di una cifra che
  esistono e li' i suffissi sono i distretti interni; piu' suffissi
  altrove → radice + il primo. I due casi in cui sbaglia comunque stanno
  in `PREFISSO_A_MANO` col perche': **Vaticano +379** (il dataset mette
  per primo 06698, la linea romana da cui passa davvero) e **Sahara
  occidentale +212** (si chiama attraverso il Marocco).

Due cose decise nella casella (`CampoTelefono.jsx`, una sola per la
scheda del venditore e per il modulo dell'allieva):

- **il prefisso scelto si ricorda anche a numero vuoto.** Lo ha trovato
  il banco di prova: in archivio va una stringa sola, e senza cifre
  quella stringa e' vuota — quindi scegliere «Francia +33» *prima* di
  battere il numero non lasciava traccia, la casella tornava al paese di
  residenza e il numero nasceva col prefisso sbagliato. Ed e' il gesto
  normale: prima il paese, poi il numero;
- **un numero incollato per intero sposta anche il prefisso.** Chi copia
  un contatto incolla «+41 79…» nella casella del numero: senza, quel
  «+41» finirebbe nel filtro delle cifre e il numero resterebbe
  attaccato al +39.

Chiusa, la casella del prefisso mostra **il valore** e non il nome
(`mostraValore` su `CampoCerca`): lo stesso «+1» appartiene a venti
paesi, e dopo aver scelto «Canada» riaprendo la scheda si leggerebbe il
primo di quei venti — una bugia. Aperta, l'elenco mostra i nomi.

**Quello che NON e' stato toccato:** la pagina *Registrazione clienti*,
dove il `+39` e' un riquadro fisso accanto alla casella. Li' non esiste
uno Stato di residenza (le citta' sono l'elenco ISTAT italiano) e il
telefono normalizzato entra nell'**indice unico dell'identita**: allargarlo
vuol dire una migrazione e una decisione su cosa distingue due omonimi.
Da chiedere, non da indovinare.

Prove in `prove/prefisso-telefonico.test.jsx` (16).

**I DUE STATI SUBITO DOPO IL NOME** (7/11/2026, dettato dal titolare
dopo averlo provato davvero: «l'ordine deve essere nome, cognome, stato
di nascita, stato di residenza, poi i dati della nascita e tutto il
resto»). Il primo giro li aveva messi in mezzo, e **non bastava**: il
titolare ha visto il guasto compilando — «il codice fiscale sotto
continuava a essere calcolato come quello dell'Italia».

**Perche' succedeva, ed e' il punto.** La casella vuota dello Stato vale
Italia, ed e' giusto che valga Italia: 253 schede su 260 sono italiane e
quello Stato non l'ha mai scritto nessuno. Ma vuol dire che mentre si
scrivono nome, sesso, data e comune di nascita il codice fiscale
italiano **e' gia' stato calcolato e scritto**; si sceglieva la Svizzera
dopo, e quel codice restava li'. Scritto dall'app, davanti a chi
incassa, e nessuno lo mette in dubbio — e' la stessa famiglia di guasti
del «conto giusto sul periodo sbagliato».

Due correzioni, perche' una sola non bastava:

- **l'ordine toglie l'occasione**: i due Stati si incontrano subito dopo
  il nome, prima di qualunque dato che da loro dipenda;
- **e il codice che abbiamo scritto NOI se ne va col paese**: scelto uno
  Stato senza elenco, la casella fiscale si svuota se dentro c'e'
  esattamente quello che avevamo proposto noi. Quello che ha scritto una
  persona **non si tocca**, come sempre.

L'ordine dei «Dati dell'allievo» adesso e':

```
nome e cognome → STATO di nascita, STATO di residenza
→ sesso, data di nascita, comune di nascita
→ identificativo fiscale (TIN)
→ regione, provincia → comune e CAP
→ via e civico → email → tutor e cellulare
```

**UN ELENCO LUNGO SI CERCA, OVUNQUE** (8/11/2026). La casella che si
cerca non vale più solo per gli Stati: `Tendina` la usa da sé **oltre le
venti voci** (`QUANTE_SI_SCORRONO` in AreeAnagrafiche, e la stessa
soglia nel modulo). Venti perché le regioni italiane sono venti e si
scorrono benissimo, e le province di una regione non arrivano a dodici;
sopra no — i comuni di Torino sono 312, le località del Vallese 303, i
CAP di Roma 82, e sul telefono una tendina così è un rullo che gira. La
soglia sta in **un posto solo**, quindi vale anche per le tendine che
nasceranno domani.

**E si cerca anche per sigla.** `normalizzaLuogo` butta via quello che
sta fra parentesi — serve per i nomi dei comuni — e così «Valais /
Wallis (VS)» perdeva proprio la sigla, che è quella che uno scrive: il
**valore** della voce entra nel testo da cercare. Trovato dal banco di
prova, non dall'uso.

**E LA COPIA FIRMATA DICE LE STESSE PAROLE** (`_shared/modulo-pdf.ts`).
Il PDF che l'allieva riceve allegato alla conferma scriveva ancora «Dati
dell'allievo/a» e «Codice fiscale» mentre la schermata diceva «Dati
anagrafici» e «Identificativo fiscale personale (TIN)». Non e' una
differenza di stile: chiamare «codice fiscale» un AHV svizzero e' dire
una cosa falsa dentro un documento che una persona sottoscrive. Allineato,
e **`modulo-ricevuto` e' pubblicata** (versione 28, verificata il
9/11/2026: i tre file in produzione sono identici al repo). I PDF gia'
archiviati non si toccano e non si devono toccare: sono la fotografia di
quello che quella persona ha firmato quel giorno.

**L'area si chiama «Dati anagrafici»** e non piu' «Dati dell'allievo», e
dentro ha un'intestazione sua: **«Dati residenza:»**, subito dopo il
campo fiscale. Raccoglie due cose diverse — chi e' quella persona e dove
vive — e da li' in giu' comincia la seconda. Un'intestazione e' una riga
della disposizione con un `titolo` e **`campi: []`**, che non e' una
svista: tutto quello che legge quelle righe le scorre con `r.campi`, e
una riga senza quella lista farebbe cadere la pagina invece di saltare
l'intestazione. Nel modulo dell'allieva si disegna **solo se almeno uno
dei campi che le stanno sotto e' davvero arrivato** (`dipendeDa`): li'
le caselle sono quelle che Impostazioni ha acceso, e un'intestazione
sopra il nulla e' peggio di un'intestazione che manca.

Il campo fiscale sta **subito sotto la data di nascita**, dove chi
compila se lo aspetta, e puo' starci perche' sopra di lui ci sono gia'
tutte e due le cose che devono essere decise prima: i dati da cui si
calcola, nella riga appena sopra, e lo Stato di residenza che decide con
quale metro si misura, due righe piu' su. L'ordine qui non e' un gusto,
e' la lista di quello che deve essere gia' stato deciso.

I due si chiamano per esteso — «Stato di nascita» e «Stato di residenza»
— perche' affiancati, uno dei due chiamato solo «Stato» non si sa di che
cosa sia lo stato. Due prove bloccano tutto questo: l'ordine,
confrontando la posizione vera delle caselle nella pagina, e il codice
italiano che se ne va quando il paese cambia.

**E una cosa che il banco di prova ha misurato, e che spiega l'ordine
meglio di qualunque ragionamento:** finche' la scheda e' italiana quella
casella fa rispettare la *forma* del codice italiano — sei lettere, poi
le cifre, poi il mese — quindi un AHV svizzero scritto li' dentro
**non sopravvive alla battitura**. Non e' un difetto del filtro: e' il
motivo per cui lo Stato va scelto per primo.

**LA VIA SI CERCA ANCHE IN SVIZZERA** (8/11/2026). Le vie svizzere
stanno su OpenStreetMap come le italiane: mancava solo **dire a quale
paese chiederle**. L'elenco della residenza dichiara il suo codice
(`paese: "IT"` / `"CH"`), l'app lo passa a `cerca-indirizzo`, e la
funzione lo usa al posto dell'«IT» che era scritto a mano. Chi non lo
manda cerca in Italia, come ha sempre fatto. Il paese entra anche nella
memoria corta della funzione: senza, la stessa via cercata prima in
Italia e poi in Svizzera avrebbe risposto con la risposta di prima. Col
comune già scelto il paese si controlla **solo se Photon lo dice** —
scartare le righe senza `countrycode` toglierebbe risultati buoni che
oggi arrivano. Dove un elenco non c'è (gli altri 230 Stati) **non si
cerca**: la proposta porterebbe un comune e un codice postale che
nessuno sa risolvere. E `riempiDaVia` risolve la proposta contro
l'elenco del paese scelto, quindi da una via svizzera escono il cantone
e l'NPA invece di una sigla italiana.

**Quello che NON copre, e va saputo:** la **fatturazione** a un cliente
estero non è stata toccata — lì «Provincia» e codice destinatario
vogliono una decisione sulla fattura, non un elenco.

Prove in `prove/residenza-svizzera.test.jsx` (16): l'elenco (ventisei
cantoni, Sion 1950, Lugano 6900, Zurigo con molti NPA, il Belgio che
elenco non ha) e il gesto, col pannello e col modulo montati per
davvero — si scegli la Svizzera, il cantone si apre **subito**, la
località scrive l'NPA da sé, a Zurigo l'NPA si scegli, le etichette
dicono Cantone e NPA, e dichiarare «Italia» su una scheda italiana non
cancella niente. In `prove/residenza-a-cascata.test.jsx` la prova che
diceva «una residenza svizzera apre in scrittura libera» adesso dice
il contrario: era giusta finché quell'elenco non c'era.

### «Scrivo un prodotto e mi dice i prezzi del banco» (8/11/2026)

Il titolare: «quando scrivo un nome di un prodotto mi dice il prezzo
normale, poi se sono in fiera mi dice sconto fiera in contanti, il prezzo
finale, e sconto fiera POS, il prezzo finale. In pratica una specie di
simulazione del POS banco».

**Risponde il browser, non il modello.** Scritto un nome di prodotto
nell'assistente flottante, la risposta compare **subito**: i prezzi li sa
gia' l'app, e chiederli a un modello vorrebbe dire aspettare, pagare, e
far dire delle cifre a chi puo' sbagliarle. Se il testo non nomina nessun
prodotto la domanda va al modello come sempre.

**E il conto e' quello del POS, non un secondo conto.** `prezziAlBancoDi`
(App.jsx, accanto a `scontiPerRigaCarrello`) costruisce un carrello di
UNA riga — come fa `aggiungiAlCarrello` — e lo passa a
`scontiPerRigaCarrello`, la stessa funzione che scrive il prezzo sullo
scontrino, una volta per metodo di pagamento, esattamente come
`fasceDelPagamento`. Un secondo conto qui vorrebbe dire un prezzo detto
dall'assistente e un prezzo incassato dal banco che possono non
coincidere: e' il guasto del 7/11/2026, quando le due copie della stessa
formula si sono staccate per davvero. Una prova confronta le due strade
sugli stessi centesimi.

Per lo stesso motivo la simulazione **nasce in App.jsx e arriva al
pannello come prop** (`prezziAlBanco`): il conto vive dove vivono le
funzioni del POS, e il pannello — che App.jsx importa — non puo'
importarlo indietro. Senza la prop il pannello funziona come prima.

**«Se sono in fiera»** vuol dire: c'e' un evento i cui giorni contengono
oggi (`periodoFiera` + `oggiRoma`, gli stessi di «Iscrizioni in fiera»:
due idee dei giorni di una fiera un giorno si staccano) **e** la tabella
carta degli eventi e' scritta. Altrimenti si legge il solo prezzo di
listino, e la riga lo dice. Le due tabelle sono quelle che legge il POS
(Genera Coupon -> Sconti eventi): cambiata una percentuale li',
l'assistente la dice da subito.

Il riconoscimento del testo sta in `src/pos/prezzo-al-banco.js`, e **li'
dentro non si calcola nessun prezzo**. Ogni parola scritta dev'essere
l'inizio di una parola del nome o dello sku («lamin ess» trova «Kit
laminazione essential»), le paroline e le parole del prezzo si buttano, e
serve almeno una parola di tre lettere: senza quelle due prudenze «come
registro un cliente» diventerebbe la ricerca di un prodotto. Un prodotto
**senza costo d'acquisto** si nomina lo stesso, col prezzo pieno, e dice
perche' non ha sconto: un prodotto che non si trova e' un dubbio.

Prove in `prove/prezzo-al-banco.test.jsx` (13).

### Le edge function dell'assistente, pubblicate (9/11/2026)

Il titolare, davanti al tondo che rispondeva ancora 400: «l'assistente non
trova ancora nulla». Il motivo era che **la correzione viveva solo nel
repo**: su `claude-sonnet-5-5` il tetto di token del ragionamento non
esiste piu' (`thinking.type.enabled` -> 400), era corretto dall'8/11 e non
era mai stato pubblicato. Una funzione non pubblicata non e' un ramo che
non si usa: e' un tasto che fa un'altra cosa.

Pubblicate, dopo il «si» del titolare:

- **`assistente-regole` v7**, che porta anche il lavoro del 4/11 rimasto
  in attesa (`analisi_copertura`, il riquadro «DA QUANDO CI SONO I DATI» e
  le quattro regole sul periodo);
- **`analisi-domanda` v5**: in produzione c'era ancora quella del
  25/10/2026, con **sei viste** invece di quattordici. «Chiedi ai dati»
  non sapeva niente di calendario, corsi, kit, prodotti e costi dei kit,
  e nemmeno delle date di copertura.
- **`modulo-ricevuto`: niente da fare.** La versione 28 era gia' allineata
  al repo, diciture del PDF comprese; la riga che la dava in attesa era
  vecchia. **Prima di pubblicare si guarda cosa c'e' di la'**: il
  confronto fra i file serviti e quelli del repo dice in un secondo se
  c'e' davvero qualcosa da mandare.

**E si verifica dopo, non si dichiara.** Pubblicata una funzione, la si
rilegge (`get_edge_function`) e si confrontano i file **byte per byte**
con quelli del repo: su `assistente-regole` i quattro file risultano
identici. Vale la stessa regola del deploy su Vercel — lo sha, non
l'impressione.

### «Ho associato il diploma» e il database dice di no (9/11/2026)

Il titolare, davanti all'avviso «CLAUDIA CECCHI: il pacchetto "MICRO
INDIVIDUALE" non ha un modello di diploma»: **«questo messaggio è falso,
ho associato il diploma»**.

**Misurato prima di toccare qualunque cosa, e l'avviso diceva il vero:**
il pacchetto `MICRO INDIVIDUALE` (uno solo con quel nome) ha
`diploma_path` **null**; l'iscritta è collegata per `kit_id` proprio a
quello, quindi non è il caso del pacchetto «scritto ma non collegato»;
nel secchio `diploma-templates` **nessun file è stato caricato oggi** —
l'ultimo è del 29/10; e il pacchetto è nato **oggi alle 12:31**, mentre
il tasto «Importa diploma» è andato in produzione **alle 12:53**. Delle
56 tipologie di kit, 51 hanno un diploma e 5 no.

Quello che resta è un'ipotesi, e come tale va detta: il gesto è stato
fatto prima che quel tasto esistesse, oppure su un'altra scheda. Ma il
punto non è ricostruire il clic — **è che non si poteva sapere**, ed è
quello che è stato corretto.

**UN UPDATE SENZA SELECT MENTE, e qui è costata una discussione.**
PostgREST risponde «va bene» anche a un update che non ha cambiato
NESSUNA riga (regola già scritta in questo file, e già pagata una volta).
Le tre strade del diploma — carica il PDF, importa da un altro pacchetto,
togli — scrivevano senza contare le righe: chi premeva vedeva una pagina
che non protestava e se ne andava convinto di aver fatto. Adesso tutte e
tre fanno `.select("id")`, contano, e se sono zero lo dicono con una
frase sola (`NESSUNA_RIGA_DIPLOMA`): «il database non ha cambiato nessuna
riga… ricarica la pagina e riprova». Prove in
`prove/importa-pacchetto.test.jsx`: a zero righe parla, a una riga tace.

**E «IMPORTA PACCHETTO» NON PORTAVA IL DIPLOMA** (9/11/2026, stesso
giro: «provo ad importare il diploma da un altro corso e non me lo
importa»). **«Duplica» il diploma se lo porta dietro da sempre**;
«Importa pacchetto» prendeva solo i prodotti. Due tasti vicini e due
idee diverse di cosa sia «il pacchetto» — e chi ne importa uno si
aspetta il pacchetto, non metà. Ora il diploma viaggia col contenuto
**quando qui non ce n'è uno**, la conferma lo dice prima («arriva anche
il diploma «X», che qui manca»), e un diploma già scritto su questo
pacchetto **non si tocca mai**: può essere quello sostituito apposta, ed
è la stessa regola del primo caricamento di un corso. «Importa diploma»
resta per prendere il solo foglio.

**La regola generale, da applicare oltre il diploma:** quando qualcuno
dice «l'ho fatto» e l'app dice di no, prima si guarda **il dato** — e poi
si guarda se quella scrittura era in grado di accorgersi di non aver
scritto. Restano senza conteggio le altre scritture della stessa scheda
(nome del pacchetto, quantità, contenuto): stesso rischio, da sistemare.

### «Prezzi corso di PMU»: l'assistente mostra la locandina (9/11/2026)

Il titolare: «quando all'agente AI chiedo prezzi corso di PMU, vorrei che
mi mostrasse nella chat la locandina, che se è composta di più pagine
posso sfogliare col dito facendo slide da destra verso sinistra, e col
pinch posso zoomare per vedere i prezzi».

**Perché non può risponderlo il modello.** Il prezzo di un corso **non
esiste nei dati**: sta scritto sulle locandine di «Prezzi corsi», che
sono immagini e PDF in un secchio. È perfino scritto nel catalogo che
l'assistente legge — «il prezzo di un corso non esiste nei dati» — e
finora la risposta era quella: «non ce l'ho, guarda in Prezzi corsi». Il
foglio invece ce l'abbiamo, e si mostra. Le cifre **non si riscrivono a
parole**: una cifra ricopiata da qualcuno è una cifra che un giorno
sbaglia, e la voce dice solo che la locandina c'è e quante pagine ha.

**La parola che distingue le due domande è «corso».** In anagrafica ci
sono quattro prodotti che si chiamano PMU (Dispensa PMU, Specchio PMU…),
e «prezzi PMU» deve continuare a essere la simulazione del banco dell'8/11.
Quando il testo dice «corso» — o «locandina», o «listino» — risponde
prima la locandina; senza quella parola l'ordine resta quello di prima, e
la locandina ha comunque un **secondo giro** quando nessun prodotto
combacia e si sta chiedendo un prezzo.

Il riconoscimento sta in `src/regole/locandina-corso.js` e lì dentro non
si disegna e non si legge niente. Due giri, e il secondo serve a un caso
vero: «quanto costa il corso di PMU **a Milano**» non deve finire a mani
vuote per colpa di «Milano», che nel nome di un file non c'è e non ci
sarà mai — quindi se nessuna locandina prende *tutte* le parole, e la
domanda chiede chiaramente il prezzo di un corso, bastano le parole che
combaciano. Quel secondo giro **non si fa senza «corso» e senza
«prezzo»**, o «come funziona il PMU base» mostrerebbe sei cartelli di
prezzi invece di una spiegazione.

**Un PDF di tre pagine sono tre pagine.** «Prezzi Microblading» è un PDF
di tre pagine: si disegnano come immagini in App.jsx, dove vive già
`getPdfjsLib`, e il visore riceve **solo immagini** — di PDF non sa
niente, e con lo stesso componente si sfoglierebbe un diploma. Non un
lettore PDF dentro la chat: su iPhone un PDF in un iframe non si sfoglia
e spesso non si vede nemmeno. Il PDF dei prezzi del needling pesa 52 MB,
e Supabase risponde a richieste a pezzi (verificato: `206` con
`content-range`), quindi pdf.js scarica le pagine che serve e non il
file intero.

**L'elenco delle locandine si legge in un posto solo** (`leggiLocandine`):
lo usano la pagina «Prezzi corsi» e l'assistente. Due letture scritte due
volte vorrebbero dire due idee di cos'è una locandina — una delle due si
dimenticherebbe il PDF chiamato `.png` (ce n'è uno) o la data attaccata
all'indirizzo che aggira la cache — e quello che si vede nella chat non
sarebbe quello che c'è nella pagina. L'assistente lo rilegge **al massimo
ogni cinque minuti**: non è una copia per sempre, una locandina caricata
adesso deve comparire senza riaprire l'app.

**Vale il permesso `prezzicorsi`.** L'assistente mostra solo le aree che
quella persona vede, e un cartello dei prezzi mostrato a chi quella
tessera non l'ha sarebbe un'area aperta da una porta di servizio. Come
tutti i limiti per persona, finché l'account Supabase è uno per tutti
decide **cosa l'app mostra** e non cosa la sessione potrebbe leggere: il
secchio è pubblico e la policy di `storage.objects` vale per
`authenticated`.

**Il gesto, e le tre decisioni che lo rendono usabile**
(`src/regole/SfogliaLocandine.jsx`):

- **Il dito in verticale resta della chat.** Il pannello
  dell'assistente scorre: prendersi anche quel gesto vorrebbe dire una
  conversazione che non si può più far scorrere passando sopra una
  locandina. Si guarda la direzione dei primi 8 px e si decide una volta
  — `sfoglia` o `scorre` — e il riquadro della chat dichiara
  `touch-action: pan-y`, a tutto schermo `none`.
- **I listener si attaccano a mano, con `{ passive: false }`.** React
  registra `touchmove` come listener **passivo**: da dentro un
  `preventDefault()` non fa niente, e il browser continuerebbe a
  scorrere e a zoomare di suo mentre si sfoglia.
- **Il gesto si decide sul gesto, non su quello che è già disegnato.**
  Zoom, spostamento e corsa del dito vivono anche in un ref. React
  accorpa i cambi di stato e li disegna dopo: il dito alzato leggeva i
  valori di *prima* del gesto e la pagina restava dov'era. Lo stato
  serve a disegnare, il ref a decidere — e lo ha trovato il banco di
  prova, dove le prove sfogliavano due volte di fila.

Lo zoom cresce **intorno al punto fra le due dita** (allargando, la riga
che si stava leggendo resta dov'è), il pan non porta mai l'immagine fuori
dal riquadro, e cambiando pagina si riparte da intera. A tutto schermo si
chiude col tasto e con Esc e **non** toccando il fondo: con due dita
addosso a una foto un tocco di troppo è normale, e chiudere per sbaglio
quello che si sta leggendo è peggio. Nel riquadro della chat il tocco
**apre**: in un pannello da 380 px una locandina è un francobollo, e
sfogliarla lì serve a scegliere, non a leggere.

Un'altra trovata dal banco: la freccia «›» sta **dentro** il riquadro che
si tocca, quindi premerla cambiava pagina *e* apriva lo schermo pieno —
due cose per un dito solo.

**Quello che non è stato toccato:** le edge function. Il prompt
dell'assistente continua a dire «il prezzo di un corso non esiste nei
dati», che è vero e che vale per le domande in cui la locandina non si
riconosce; insegnargli che adesso l'app il foglio lo mostra vuole una
pubblicazione, e le edge function si pubblicano quando lo dice il
titolare. E una cosa da sapere sui nomi dei file, perché la ricerca è
quella: `Lamazione-individuale-Sopracciglia-Koreana.png` ha un errore di
battitura nel nome, quindi «laminazione individuale» non la trova —
quella si corregge rinominando il file in Prezzi corsi, non nel codice.

Prove in `prove/locandina-del-corso.test.jsx` (23), sui **nomi veri** dei
24 file del secchio: «prezzi corso di PMU» trova le sei del PMU col
riepilogo per primo, «come registro un cliente» non ne trova nessuna,
«prezzi PMU» resta dei prodotti; e il gesto toccato per davvero — il dito
che sfoglia, quello verticale che non sfoglia niente, il bordo che non va
oltre, le due dita che ingrandiscono e il tocco che apre. **Il pinch vero
però lo prova solo un pollice su un telefono**: jsdom non fa il layout, e
il banco visivo di `prove/banco/` non ha una postazione per questa
galleria.

### Pagata col QR, mai registrata: il codice passava alla vendita dopo (9/11/2026)

Dalla logistica: «Tommaso ieri ha fatto un ordine di aula di 274,61 a
nome di Vecarelli Rossella. **A lei sono stati scalati ma non mi compare
ordine**».

**Com'è andata, al secondo.** L'8/11 alle **14:57:43** il pagamento col
QR `BFG5RE` di **274,61 €** risulta pagato: due Sensitive Cream, un
Glucan-Age, due A+B Peeling e **6,90 di spedizione** (quindi merce da
spedire, non da consegnare in aula). Alle **14:57:46** — tre secondi
dopo — il banco registra un ALTRO carrello: **103,31 €, in CONTANTI**,
tre prodotti diversi, consegnato in aula. E quella vendita si porta
dietro `pagamento_codice = BFG5RE`, perché **`richiestaQr` restava nello
stato del POS dopo la vendita precedente**: `nuovaVendita` azzerava
carrello, sconti, splittato e spedizione, ma non il QR.

**La seconda metà del danno è quella che ha fatto sparire l'ordine.** Il
pagamento risultava già legato a una vendita, e la regola «un pagamento
vale per UNA vendita» (23/10/2026) ha fatto il resto: il recupero
automatico `recupera_vendite_qr_in_ritardo` l'ha visto come già
registrato e non ha mai scritto la vendita vera. Soldi presi, niente in
logistica, **e nessun errore da nessuna parte** — il guasto del 19/10 al
contrario, e invisibile allo stesso modo.

E c'è un terzo effetto, da sapere quando si riconcilia: quella vendita
in contanti porta il codice di un incasso Stripe, quindi la cassa della
classe si aspetta 103,31 € di contante che nessuno ha dato.

**E LA REGOLA NUOVA, dettata dal titolare lo stesso giorno:** «non far
restare il POS in nessuna condizione vendita dopo vendita. Quindi dopo
una vendita si resetta **ogni** tipo di pagamento e l'operatore deve
scegliere ogni volta come chiuderla». **Sostituisce il «il banco si apre
sul QR» del 7/11/2026**: una preselezione sul modo di incassare è
esattamente la cosa che fa chiudere uno scontrino col metodo del cliente
di prima. Ora il POS nasce — e torna dopo ogni vendita — **senza nessuno
dei quattro tasti acceso**, «Incassa vendita» resta spento finché non se
ne preme uno, e sopra al tasto c'è scritto perché («scegli come la
cliente paga: dopo ogni vendita non resta niente di scelto»). L'omaggio,
che non incassa, resta l'unica strada che non chiede un metodo. Un
carrello **sospeso** invece riprende il metodo che era stato scelto: lì
la scelta l'ha già fatta una persona.

**Due difese in più sul codice, nessuna delle due è il promemoria di chi vende:**

- `nuovaVendita` azzera **il QR insieme al carrello** (`richiestaQr`,
  `statoQr`, `msgQr`);
- `codiceIncassoDaRegistrare` è l'ultima parola sul payload: il codice
  si scrive solo su `pos` o su uno **splittato** (dove la parte a carta
  passa davvero dal QR), **mai** su contanti, buono o omaggio.

E la regola sta anche nel database, perché una regola che vive solo nel
browser non è una regola: `vendite_shop_codice_solo_con_carta`
(`20261109150000`), **NOT VALID** di proposito — in archivio c'è **una**
riga che non la rispetta, POS-1794149866157, ed è quella dell'8/11:
convalidare adesso vorrebbe dire impedire di correggerla.

**E IL RECUPERO NON POTEVA RIUSCIRE, nemmeno senza il codice rubato.**
Andando a rimettere in pari i dati è saltato fuori un secondo guasto, più
grave del primo perché spegne la rete di sicurezza:
`registra_vendita_da_pagamento` — la funzione che ricostruisce una
vendita dalle righe del pagamento, quella che usa il cron
`recupera_vendite_qr_in_ritardo` — componeva la vendita con
`metodo_pagamento = 'pos'` ma **senza `pagamento_codice`**. Dal
23/10/2026 `registra_vendita_pos` pretende quel codice per accettare una
vendita con la carta: quindi **ogni** recupero falliva con
PAGAMENTO_NON_PROVATO. La rete c'era e non poteva prendere niente.
Corretta con `20261109160000`, che aggiunge la sola chiave mancante
sostituendo il testo della funzione viva invece di riscriverla a mano.

**La riparazione, fatta il 9/11/2026 su autorizzazione del titolare:**
tolto il codice `BFG5RE` dalla vendita in contanti (che resta in
contanti, con la nota del perché), liberato il pagamento, scritto
l'indirizzo della cliente nella richiesta — preso dalla **sua scheda di
iscrizione**, è un'allieva di quella stessa classe — e poi
`registra_vendita_da_pagamento('BFG5RE')`: è nata **POS-STRIPE-BFG5RE**,
274,61 € (imponibile 225,09 + IVA 49,52), quattro righe, l'ordine di
spedizione per Grosseto in stato «da spedire», e il magazzino sceso di 2
Sensitive Cream, 2 A+B Peeling e 1 Glucan-Age. Tutte e due le righe
portano scritto in nota cos'è successo: una ricostruzione si riconosce,
o fra un anno sembra un dato nato così.

### I prodotti di un kit si leggono per reparto, con la foto (9/11/2026)

Il titolare: «quando creo un kit e inserisco i prodotti li devi dividere
per categorie e assegnare l'immagine, la lista è una confusione sia per
noi che per la logistica. Sia nella Dashboard di creazione che in
logistica per la preparazione».

Un kit sono venti-trenta righe, e in fila indiana aghi, pigmenti e
cartine si somigliano tutti: chi lo compone non vede cosa manca, chi lo
prepara non trova niente. Ora, in **tutte e due** le pagine, le righe
stanno sotto il loro **reparto** e ognuna ha la sua **foto**.

**QUALE categoria, ed è la decisione vera.** Si raggruppa per la
categoria **radice** dell'albero dello shop (Aghi, TUTTI I PIGMENTI, Lash
Extension), non per la sottocategoria. Misurato sui dati: dei **174
prodotti che stanno dentro ai kit, 47 appartengono a più di una
categoria**, e quasi sempre sono la radice **più** una sua figlia («Aghi»
+ «Aghi Universali»). Per la figlia i pigmenti si spaccherebbero in
Eyebrows/Lips/Eyeliner/Trico — e «Dilution» sta in quattro di quelle
insieme, quindi non esisterebbe nemmeno una risposta giusta. Il reparto
invece è **lo scaffale**, che è la domanda di chi prepara.

Un prodotto in più REPARTI (il calibro sta in Accessori, HENNE e
Progettazione) finisce nel primo in ordine alfabetico: non è il più
intelligente, è quello **che non cambia da un giorno all'altro** — una
lista di raccolta che riordina le righe fa perdere il segno fra uno
scaffale e l'altro. Chi non ha nessuna categoria (3 prodotti su 174) va
in «Senza categoria», **in fondo**: è il mucchio di quello che non ha un
posto suo, e non deve stare davanti a quello che ce l'ha.

`repartoPerProdotto` e `raggruppaPerReparto` stanno **in un posto solo**,
accanto a `collegamentiConPadri`, e le usano le due pagine: due idee di
«che reparto è questo prodotto» vorrebbero dire lo stesso ago sotto due
intestazioni diverse, a seconda di chi guarda. Stessa cosa per
`RiquadroFotoProdotto` e `IntestazioneReparto`. La risalita al padre ha
una **guardia a otto passi**: una categoria che si dichiara figlia di sé
stessa girerebbe per sempre, e la pagina non si aprirebbe più senza dire
perché.

Due cose in più, trovate strada facendo:

- **in logistica ogni reparto dice quante ne restano** («Aghi · 2 di 5»,
  e «fatto» quando è finito): è il numero che dice se si può passare allo
  scaffale dopo, e in cima alla pagina c'era solo il totale;
- **nel kit il nome del prodotto non si taglia più**, va a capo. Era in
  un riquadro con l'ellissi, e quello che spariva era la **fine** del
  nome — che su questi prodotti è il formato («Box 10 pz», «ago
  singolo»), cioè la cosa che distingue due righe quasi uguali. È la
  stessa trappola della percentuale di sconto al banco del 7/11.

**E le due tabelle vanno chieste**: `categorie_prodotti` e
`prodotti_categorie` sono state aggiunte alla mappa delle viste di
`App.jsx` per `contenutokit` e `spedizionicorsi`. Senza, l'elenco
uscirebbe tutto «Senza categoria» e non lo direbbe nessuno — è la regola
di «elenco vuoto = tabella non chiesta».

**QUANTO SI LEGGONO** (9/11/2026). Le misure le ha dettate il titolare
guardando la pagina, e **correggendo due volte**: «il titolo della
categoria grande il doppio, grassetto e al centro», poi «anche i
caratteri dei prodotti sono troppo piccoli, raddoppiali e triplica
quelli del titolo» (33 e 26), infine «ora è troppo, riducili del 40%».
Da 11 e 13 si arriva a **20** per il titolo del reparto — al centro, in
grassetto, e a capo invece che fuori dal riquadro, perché «TUTTI I
PIGMENTI» in grande su un telefono non ci sta — e a **16** per il nome
del prodotto, con la foto (34), la casella della quantità e la crocetta
riportate in proporzione: a testo grande erano diventate francobolli, e
a testo piccolo sarebbero rimaste enormi.

Vale la pena tenere il giro intero: una misura giusta non si sceglie a
tavolino, si trova guardando la pagina due o tre volte. Il modo di
sbagliare peggiore sarebbe stato fermarsi al primo numero.

Le due misure stanno in **due costanti sole** (`TESTO_REPARTO`,
`TESTO_PRODOTTO_KIT`) lette da tutte e tre le liste, raccolta in
logistica compresa: tre scale diverse per la stessa lista si notano
passando da una pagina all'altra. Non sono misure di gusto — queste
liste si leggono **in piedi, con lo scatolone in mano** — e una prova le
inchioda, così il giorno che qualcuno le rimpicciolisce «per far stare
più righe» se ne accorge nel banco di prova invece che in magazzino.

**E LA LISTA CHE AVEVA DAVANTI ERA UN'ALTRA** (9/11/2026, subito dopo:
«non vedo categorie nella lista»). Aveva ragione: quello che guardava era
**«Accessori didattica»** — trentuno righe in fila indiana — che non e'
il contenuto di un pacchetto ma una lista del **corso**, disegnata da un
altro componente (`SchedaAccessoriCorso`) rimasto com'era. La lezione
vale oltre questo caso: **«la lista dei prodotti di un kit» per chi la
usa e' UNA cosa, anche quando nel codice sono due** — una correzione
messa su una sola delle due strade che portano allo stesso posto non e'
una correzione (gia' scritto il 2/11 per la cache del sito, e ricapitato
qui).

Prove in `prove/kit-per-reparto.test.jsx` (16) e in
`prove/raccolta-materiale.test.jsx` (3 nuove), con le pagine montate: la
radice che vince sulla figlia, la radice più figlia che fa UN reparto e
non due, l'anello che non blocca niente, l'ordine dei reparti, la foto
che compare solo a chi ce l'ha, e la raccolta che **senza la mappa dei
reparti funziona come prima** — una pagina che si rompe perché mancano le
categorie sarebbe peggio di una pagina senza divisioni.

### «Importa pacchetto»: la lista di un altro kit (9/11/2026)

Il titolare: «quando creo un nuovo pacchetto di un corso ho solo i tasti
duplica e + prodotto e non ho "importa pacchetto" che mi permetterebbe di
importare la stessa lista di prodotti associata ad un altro pacchetto
esistente».

**Si poteva gia' fare, e questo e' il punto.** Copia/Incolla esisteva, ma
quei due tasti compaiono **solo mentre un altro pacchetto e' aperto**:
Copia sta su quello aperto, Incolla su tutti gli altri. Su un pacchetto
appena creato si vedevano davvero solo «Duplica» e «+ Prodotto», e chi non
sapeva gia' della coppia non aveva modo di scoprirla. E' la stessa famiglia
del «POS fisico» del 7/11/2026: **una scelta annidata la trova solo chi sa
gia' che esiste.**

Ora ogni pacchetto ha **«Importa pacchetto»**, sempre: si preme sul
pacchetto che deve RICEVERE — che e' dove sta la persona — e si scegli da
quale prendere la lista, anche di un altro corso. L'elenco dice nome, corso
e quanti prodotti porta: il corso serve perche' due kit si chiamano uguale
in corsi diversi, e il conteggio e' l'unico modo di accorgersi di aver
scelto il pacchetto sbagliato **prima** di premere.

Quattro cose decise li' dentro:

- **La scrittura e' una sola** (`sostituisciContenuto`), usata da Incolla e
  da Importa. Due strade che arrivano allo stesso posto, e due copie del
  conto vorrebbero dire due idee di cosa succede al contenuto di prima.
- **Sostituisce, non aggiunge**, come Incolla ha sempre fatto, e la
  conferma dice i due numeri — «Righe adesso: 2. Dopo: 12, prese da «KIT
  BASE» (PMU BASE)». I numeri si dicono **come numeri** e non dentro una
  frase che deve funzionare al singolare e al plurale: «Le 1 righe» si
  legge come un errore, e un messaggio scritto male lo si salta.
- **Un pacchetto vuoto non si puo' importare.** Importarlo vorrebbe dire
  svuotare questo, che non e' quello che uno si aspetta premendo
  «Importa»: resta fuori dall'elenco.
- **Gli accessori didattica non viaggiano** (`tipo = 'accessorio'`): sono
  del corso, non del pacchetto. E dopo l'importazione **il pacchetto si
  apre**, perche' un elenco che si riempie senza mostrarsi va ricontrollato
  a mano.

L'elenco dei pacchetti con il loro contenuto si compone **una volta per la
pagina** (`pacchettiImportabili` in `PaginaContenutoKit`) e non dentro ogni
scheda: venti schede che se lo rifanno da sole sono lo stesso conto
ripetuto venti volte a ogni lettera battuta nella ricerca.

**Resta da decidere:** adesso Copia/Incolla e Importa fanno la stessa cosa
per due strade. Importa la fa da sola e si vede sempre; la coppia non e'
stata tolta perche' nessuno l'ha chiesto, ma tre tasti per un lavoro solo
sono due di troppo.

**E lo stesso per il DIPLOMA** (9/11/2026, chiesto subito dopo: «mi serve
anche importa diploma»). Il foglio e' quasi sempre quello di un altro
pacchetto, e l'unica strada era ricaricare il PDF — cioe' tenere nel
secchio copie dello stesso file che un giorno si scostano, e nessuno sa
quale sia stata stampata.

- **Si copia il PERCORSO, non il file.** Il modello resta uno solo nel
  secchio, ed e' gia' cosi' che funziona fra i pacchetti di uno stesso
  corso. Sostituirlo su un pacchetto carica un file nuovo e non tocca gli
  altri; toglierlo non cancella niente, perche' se qualcuno ci ha
  stampato dei diplomi quel file deve restare rintracciabile.
- **L'elenco e' uno per FILE, non uno per pacchetto.** Lo stesso foglio
  sta addosso a tutti i pacchetti di un corso, e venti righe identiche
  non sono venti scelte: si raggruppa per percorso e accanto si legge da
  dove arriva e quanti pacchetti lo usano gia'.
- **Scrive solo su questo pacchetto.** Il caricamento del PRIMO diploma
  di un corso lo passa anche agli altri che non ne hanno — li' e' il caso
  normale, lo stesso foglio per tutti; importare e' un gesto mirato, e
  scrivere di nascosto su pacchetti che nessuno ha nominato sarebbe una
  sorpresa.
- **Il tasto non c'e' se nessun pacchetto ha un diploma**, e non c'e' su
  chi il diploma ce l'ha gia': li' si legge il file associato e la
  crocetta per toglierlo, come prima.

Prove in `prove/importa-pacchetto.test.jsx` (12), con la pagina vera
montata. Una cosa trovata dal banco: **la scheda si cerca per nome e non
per posizione** — i corsi sono in ordine alfabetico, quindi LAMINAZIONE
BASE sta sopra PMU BASE, e al primo giro la prova guardava il kit
sbagliato dicendo di guardare quello giusto.

### La riga della ricerca si svuota con un tasto (9/11/2026)

Il titolare, dal banco: «quando cerchi un prodotto e lo inserisci, sulla
riga dove hai scritto il vecchio nome per la ricerca ci vuole il tasto
cancella per svuotare la riga». Il nome di prima resta scritto anche dopo
che il prodotto e' nel carrello — e deve restare, perche' al banco si
batte lo stesso prodotto due volte — ma per cercare il prossimo si
cancellava lettera per lettera, col prodotto appena venduto in una mano e
il telefono nell'altra.

La × sta dentro **`CampoRicerca`**, cioe' **in tutte e trenta le righe di
ricerca dell'app** e non solo in quella del POS: una casella che non si
svuota e' la stessa noia in Gestione magazzino, nello Storico allievi e
nello Scadenzario, e aggiungere il tasto in un posto solo vorrebbe dire
due idee di cos'e' una riga di ricerca.

Tre cose decise li' dentro:

- **compare solo con qualcosa scritto.** Su una casella vuota sarebbe un
  tasto che non fa niente, cioe' un dubbio;
- **svuota chiamando `onChange` con una riga vuota**, invece di azzerare
  uno stato suo. I trenta punti che montano il campo leggono tutti e solo
  `e.target.value`, quindi il loro «la ricerca e' cambiata» passa dalla
  strada che conoscono gia': `cambiaFiltro` riporta il POS alla prima
  pagina, `cambiaRicerca` svuota la selezione. Un tasto che svuotasse la
  casella lasciando l'elenco filtrato sarebbe peggio di nessun tasto;
- **il fuoco torna nella casella.** Si svuota per scrivere un altro nome,
  non per guardarla vuota: sul telefono la tastiera resta aperta.

Resta accanto alla lente, che non cerca niente — chiude la tastiera — e
per questo serve ancora quando si e' finito di scrivere. Prove in
`prove/svuota-la-ricerca.test.jsx` (3), col banco vero montato: senza
niente scritto il tasto non c'e', scritto «pigmento» l'elenco si
restringe e il tasto compare, premuto la riga e' vuota **e tutti i
prodotti sono tornati**.

### L'errore di una edge function dice perche' (8/11/2026)

Scrivendo nell'assistente arrivava **«Edge Function returned a non-2xx
status code»**. La funzione il motivo lo diceva — nel corpo, con
`{ ok: false, errore }` e stato 502 — ma `supabase.functions.invoke`
davanti a una risposta non-2xx lascia `data` **nullo** e appende il corpo
a `error.context`: quindi il classico `data?.errore || error?.message`
mostra sempre la frase inutile. **Un errore che non dice niente manda a
cercare il guasto nel posto sbagliato**, ed e' costata una diagnosi —
chiave, dati e permessi, tutti innocenti.

`testoErroreFunzione` quel corpo lo leggeva gia', ma viveva dentro
App.jsx: ora sta in **`src/errore-funzione.js`**, un posto solo, e la
usano il monolite (9 punti), l'assistente flottante, Chiedi ai dati e
Regolamenti. Nel banco di prova `rispondiCon` accetta una `Response`,
cosi' una risposta che NON e' 2xx si puo' provare: prima era impossibile,
ed e' il motivo per cui nessuna prova aveva preso questo caso.

**E il motivo, appena l'errore ha parlato, era questo:** «Il modello ha
risposto 400: "thinking.type.enabled" is not supported for this model.
Use "thinking.type.adaptive" and "output_config.effort"». Su
`claude-sonnet-5-5` il **tetto di token del ragionamento non esiste
piu'**: `budget_tokens` e' rifiutato, e si dice quanto impegnarsi
(`output_config.effort`) invece di quanti token. `assistente-regole`
manda ora `thinking: { type: "adaptive" }` con **`effort: "low"`**, che e'
il gradino di chi deve rispondere subito — la risposta al banco si
ascolta in piedi. Era l'unico punto in tutte le edge function che mandava
un budget.

Da qui una regola per quando l'assistente «non risponde»: **il motivo e'
quasi sempre gia' scritto**, nel corpo della risposta o nei log della
funzione. Si guarda quello prima di sospettare la chiave, i dati o i
permessi.

Prove in `prove/errore-funzione.test.jsx` (5).

### «Vendita fiera»: l'iscrizione chiusa al banco (8/11/2026)

Il titolare, con la fiera di Napoli aperta: «nel modulo iscrizione in
cima metti un flag che si chiama vendita fiera e quelle vendite le
mostri in una nuova sezione in fiera di napoli in gestione eventi in cui
elenchi i corsi che stiamo chiudendo in fiera. Facciamo anche in modo
che Elena possa aprire quelle iscrizioni che sono avvenute in questi due
giorni per flaggarle.»

**Il gesto è un flag, quello che si scrive è la fiera.** La colonna è
`iscritti.vendita_evento_id` (migrazione `20261108120000`, rollback
scritto dentro), non un `vendita_fiera` vero/falso. Il motivo è che la
sezione sta dentro la scheda di **un** evento: con un booleano la scheda
della prossima fiera mostrerebbe le iscrizioni di Napoli, e fra sei mesi
nessuno potrebbe più dire quale banco ha chiuso quei corsi — è lo stesso
guasto dei sette consensi col QR generico, che non sapevano a quale
corso appartenessero. Una colonna sola e non due dichiarazioni (un
booleano *più* l'id): due dichiarazioni della stessa cosa un giorno si
contraddicono, e si è già pagato con «Copri clip».

**Il flag sta in cima** (`src/eventi/FlagVenditaFiera.jsx`), sopra tutto
il resto della scheda: al banco si compila di corsa col cliente davanti,
e una spunta in fondo a una scheda lunga due schermi non la tocca
nessuno. Si legge anche a scheda chiusa — «questa iscrizione è della
fiera» è una cosa da poter leggere, non solo da scrivere — ma se non c'è
nessuna fiera scritta, a scheda chiusa non compare: una riga che dice di
no in cima a una scheda che si apre per guardare altro è rumore.

Tre cose decise lì dentro:

- **niente casella senza una fiera, e si dice perché.** Una spunta che
  non può scrivere niente è un dubbio, non una scelta — e «vendita
  fiera» senza la fiera è esattamente il dato che quella colonna esiste
  per non avere. Al suo posto una riga che manda a Gestione eventi;
- **con una fiera sola non c'è niente da scegliere** e il nome si legge
  accanto alla spunta; con più di una c'è la tendina, che parte dalla
  più recente. È una preselezione che **si vede**, non una che decide in
  silenzio (la lezione del POS che parte dalla fiera);
- **la fiera già scritta sta sempre in elenco**, anche vecchia di un
  anno: una tendina che non contiene il valore che sta mostrando lo
  cancella al primo tocco. Si offrono le fiere in corso più quelle
  finite da meno di `GIORNI_DI_CODA` (7) — al banco si incassa e si
  corre, le schede si sistemano il lunedì — e mai una annullata, perché
  un banco non c'è stato.

**Il flag si scrive da sé, e subito.** Non passa da `autosalva`, per due
motivi. Il primo è tecnico: `autosalva` ricompone l'intero payload
leggendo lo stato, e lo stato di React non è ancora cambiato
nell'istante in cui si tocca la casella — si salverebbe il valore di
prima. Il secondo conta di più: una spunta che non dice se è arrivata al
server è la stessa forma del guasto dei carrelli sospesi, dove
«salvato» si diceva prima di saperlo. Quindi `segnaVenditaFiera` scrive
quella **sola** colonna con un update mirato, conta le righe cambiate
(un update senza `select` dice «va bene» anche quando non ha toccato
niente) e dice com'è andata; se fallisce, la spunta torna com'era. Su
una scheda ancora da creare non c'è niente da aggiornare e il valore
viaggia nel payload della creazione. **E non resta accesa da una scheda
all'altra**: al banco si iscrive una dopo l'altra, ma una scheda aperta
in sede il giorno dopo nascerebbe «di fiera» senza che nessuno l'abbia
detto.

**La sezione nella scheda della fiera** è `SchedaIscrizioniFiera`
(Gestione eventi → scheda dell'evento → **Iscrizioni in fiera**), e
porta due elenchi che sono due cose diverse:

- **I corsi che stiamo chiudendo in fiera** sono le iscrizioni
  flaggate, raggruppate **per classe e mai per nome del corso**: due
  edizioni dello stesso corso in due città sono due classi, e sommarle
  direbbe che a Napoli si è venduto un corso che parte a Milano. In cima
  il corso su cui la fiera ha portato più gente, che è la domanda a cui
  la pagina serve a rispondere. Chi non ha ancora una classe non si
  perde: al banco si prende l'acconto e la data si decide dopo.
- **Le iscrizioni di questi giorni** sono una **proposta, non un
  conto**: quelle salvate nei giorni della fiera e non ancora attribuite
  a nessuna. In quei giorni si iscrive gente da tutta Italia e chi sta
  in sede continua a lavorare — l'8/11/2026, nella finestra della Fiera
  di Napoli, cadevano **otto** iscrizioni e la maggior parte erano di
  classi di Roma e Milano. Quindi `ts` propone e **una persona decide**:
  nessun flag si accende da solo, e la pagina lo scrive. Quelle già
  attribuite a un'altra fiera restano fuori: proporle vorrebbe dire
  invitare a rubarsele.

**I numeri in cima sono due e non uno**: `pattuito` è quello che quelle
persone pagheranno in tutto, `incassato` quello che è **già** entrato
(le quote segnate pagate, al totale, righe «+» comprese). Al banco si
prende un acconto, e una fiera che pattuisce ventimila euro e ne incassa
mille non è la stessa cosa di una che ne incassa diecimila. Nessuno
scorporo di IVA: ogni cifra registrata resta com'è scritta.

**Elena flagga da lì, e non le è servito nessun permesso nuovo.** Ha già
`gestionieventi` sulla sua utenza d'ufficio, e ci arriva da Gestione
corsi → «Gestione eventi». Si segna **senza aprire la scheda**: a
iscrizione confermata quella scheda è chiusa a chiave, ed entrarci per
dichiarare una provenienza vorrebbe dire sbloccare prezzi e quote per
cambiare un'altra cosa. Il tasto per togliere si chiama «Non è della
fiera» e non è un cestino: non si cancella niente, si toglie
un'attribuzione.

**Il giorno di un'iscrizione è quello di chi compilava.** `iscritti.ts`
è un istante in UTC e le date della fiera sono giorni: tagliare la
stringa (`ts.slice(0, 10)`, che è quello che fa il resto dell'app nelle
statistiche) darebbe il giorno **UTC**, e una scheda chiusa alle 00:30
del 9 a Roma è ancora l'8 in UTC. `giornoRoma` chiede il giorno al fuso
in cui quella persona stava scrivendo.

**Il conto sta in un posto solo** (`src/eventi/fiera-iscrizioni.js`,
senza niente che si disegni): lo leggono il flag nella scheda del
venditore e la sezione nella scheda della fiera. Due copie di «quali
iscrizioni sono di questa fiera» vorrebbero dire due numeri diversi
sulla stessa fiera, e quello sbagliato sarebbe sempre quello che si
guarda.

**Il Conto della fiera NON cambia, ed è deciso** (8/11/2026, il
titolare: «non devo farci entrare le iscrizioni, elencale e basta»). Il
Conto continua a dire una cosa sola: se l'evento è andato in pari sulle
sue spese e sulle vendite del banco, in imponibile. Le iscrizioni ai
corsi restano fuori, e la sezione nuova le **elenca** senza entrare in
nessun totale di quel riquadro — «quanto ha reso la fiera» con dentro un
corso che partirà a gennaio sarebbe una risposta a un'altra domanda. I
due numeri in cima a «Iscrizioni in fiera» (pattuito e incassato)
appartengono a quella sezione e non si sommano a niente altrove: chi
guarda il Conto legge la fiera, chi guarda la sezione legge i corsi.

E il flag **non va sul modulo dell'allieva**: è roba nostra, quindi non
sta in `CAMPI_MODULO` e non ha una spunta in Impostazioni.

Prove in `prove/vendita-fiera.test.jsx` (32): le regole — il giorno a
Roma contro il giorno UTC, quali fiere il flag può nominare, le
iscrizioni di **una** fiera e non di tutte, le due edizioni che restano
due righe, l'incassato che conta solo le quote pagate — e i due gesti,
coi componenti montati per davvero: spuntare scrive *quella* fiera,
togliere scrive il vuoto, senza fiere aperte la casella non c'è, e da
«È della fiera» parte un update su *quella* iscrizione con *questa*
fiera, che se non tocca nessuna riga lo dice invece di far finta.

### «Modelle fiera»: il consenso al banco, legato alla fiera (7/11/2026)

Il titolare, con la fiera di Napoli aperta: «a quelli in fiera nella home
page devi mettere un tasto con i consensi informati da poter far
compilare alle modelle in fiera. Il tasto si chiama Modelle fiera e lo
posso sbloccare io agli utenti a richiesta. Per adesso lo attivo di
default a tutti quelli in fiera.»

**Perché non bastava quello che c'era.** Un consenso si firma inquadrando
un QR, e i QR erano di due specie: quello della scheda di una **classe**,
che porta con sé l'edizione, e quello **generico**, che non porta niente.
In fiera una classe non c'è, quindi restava solo il generico — cioè
esattamente il guasto di ottobre scritto in `QrConsensi.jsx`: sette
consensi che non sapevano a quale corso appartenessero, mentre giravano
due PMU BASE con le stesse date, e nessuno dei due poteva più
rivendicarli. In fiera sarebbe peggio: le modelle sono molte, di nessuna
classe, e se una domani contesta un trattamento quel foglio va ritrovato.

Quindi il QR del banco porta la fiera (`?consenso=<codice>&evento=<id>`) e
la scrive in **`consensi_modelle.evento_id`** (migrazione
`20261107150000`). `salvaConsenso` non prende più «la classe» come terzo
argomento ma **a chi appartiene** (`{ corsoDataId, eventoId }`): mai tutti
e due, perché una firma appartiene a un posto solo. Niente dei due vuol
dire «codice generico», e si ritrova solo nell'archivio generale.

**Un trattamento per volta, e non sei QR in fila.** In aula i codici sono
quelli del corso, e un corso sta su un consenso solo; al banco i modelli
sono tutti e sei. Sei codici accanto su un tavolo vogliono dire una
modella trattata a microneedling che firma il modulo del trucco
permanente — e le domande sulla salute non sono le stesse. Si preme prima
il trattamento, poi compare il suo codice, da solo. Si può stampare e
appendere al banco.

**Senza una fiera aperta la pagina non mostra niente**, e lo dice: un
consenso senza la sua fiera, fra un mese, non si sa più di quale evento
era. La fiera è già scelta quando ce n'è una sola, altrimenti si scegli
da una tendina. In fondo alla pagina ci sono le modelle che hanno già
firmato **a quella fiera**, col riepilogo dei «sì» sotto ogni nome — è
quello che si guarda prima di toccarla — e un tasto «Aggiorna», perché
lei firma dal suo telefono e la pagina non se ne accorge da sola.

**Il permesso è una casella vera** (`modellefiera` in `TASTI_HOME`), e si
sblocca a richiesta da Gestione utenti / Password master / venditori /
assistenti. **Non** sta in `PERMESSI_DI_PARTENZA`: un utente nuovo non la
trova dentro da sé — è l'opposto di `registrazioneclienti`, e lo ha detto
il titolare («lo posso sbloccare io agli utenti a richiesta»). Nessun
bypass per chi amministra.

**Acceso adesso a chi sta al banco, per id e su tutte le identità.** La
migrazione non nomina nessuno: ricava le righe da
`eventi_team.vende_al_banco` — la stessa spunta che decide da dove parte
il POS — e risale ai legami (`master.venditore_id`,
`utenti_app.venditore_id`, `assistente.master_id`). Sono **14 righe per
otto persone**, più il profilo Programmatore che serve a verificarla:
ANDREA PAURA nel team è il venditore «ANDREA», entra come master e ha
anche una riga assistente; ELIA CITO il contrario. Accendere il permesso
su una sola identità vuol dire una tessera che c'è o non c'è secondo la
password battuta, e nessuno capirebbe perché.

Prove in `prove/modelle-fiera.test.jsx` (13): dove finisce scritta
l'appartenenza (fiera, classe, o niente col codice generico), che i
consensi di una fiera si chiedano per la loro colonna, la pagina montata
per davvero — una fiera sola già scelta, nessun codice prima del
trattamento, il codice che porta `&evento=` e non `&edizione=`, due fiere
fra cui scegliere, nessuna fiera aperta — e la tessera in Home, che c'è
solo per chi ha la casella.

### Quanto sconto ha preso QUESTO prodotto (7/11/2026)

Le ragazze al banco della fiera di Napoli: «per ogni prodotto vogliono
vedere quale percentuale il programma ha calcolato con lo sconto fiera,
perché la cliente glielo chiede. Quando battono gli aghi vogliono vedere
sugli aghi che percentuale è stata fatta, poi sul pigmento quella del
colore». E il motivo: «calcola il prezzo intero e poi applica la
percentuale tutta insieme nel carrello, così non si capisce qual è il
prezzo intero e qual è il prezzo scontato di ciascuna riga».

**La percentuale di riga c'era già, e nessuna l'ha mai vista.** Era
scritta in fondo al NOME del prodotto, dentro un riquadro con
`white-space: nowrap` + `overflow: hidden` + `text-overflow: ellipsis`:
cioè un riquadro che taglia quello che non ci sta, e quello che non ci
sta è sempre l'ultima cosa — proprio lo sconto. Su un telefono, con i
nomi che hanno i prodotti qui («Excellentia Siero ricrescita Ciglia —
Espositore 10pz»), l'ellissi se lo mangiava per primo. **Una cosa
aggiunta in fondo a un riquadro che taglia non esiste**, e non lo dice
nessun errore: il numero era calcolato giusto e disegnato fuori dallo
schermo. Adesso sta sulla riga del prezzo, che manda a capo invece di
tagliare, e una prova controlla che il riquadro del nome non contenga
percentuali.

**Cosa si legge adesso**, sulla riga di ogni prodotto del carrello:
`36,60 € → 32,21 € −12% · 2 pz 64,42 €` — il prezzo pieno barrato,
quello scontato, la percentuale di quella riga, e con più di un pezzo
quanto fa la riga intera.

**Il prezzo del pezzo si ricava DALLA RIGA**, non il contrario: totale
della riga diviso i pezzi. Scontare il pezzo e moltiplicarlo
incasserebbe un centesimo in più di quello che la vendita registra — tre
pigmenti fanno 96,62 €, che su tre pezzi non è divisibile (32,2066…), e
32,21 × 3 fa 96,63. Per questo con più di un pezzo si scrive «al pezzo»
e accanto il totale della riga: il pezzo è arrotondato, il conto che fa
fede è quello della riga, e i due numeri si leggono per quello che sono
invece di sembrare l'uno il triplo dell'altro.

**Una riga che non prende niente lo dice** («Su questo nessuno sconto:
prezzo pieno»), ma solo quando una regola di sconto sta valendo sul
carrello. È il caso che al banco si chiede per primo: la cliente ha
visto lo sconto sul pigmento e lo chiede anche sull'altro. Succede quando
del prodotto non risulta il costo di acquisto — senza margine non c'è
niente da cedere. Il riquadro dei totali li elencava già, ma lontano da
lì.

**E il conto di riga adesso è uno solo** (`scontiPerRigaCarrello`).
Erano **due copie della stessa formula** a quattrocento righe di
distanza: una per il carrello che si guarda, una per la vendita che si
registra. Finché quel numero lo leggeva solo chi vende era una
duplicazione; **da quando lo legge la cliente davanti al banco, due
copie vogliono dire un prezzo detto e un prezzo incassato che possono
non coincidere.** Dentro c'è anche il riproporzionamento — se la somma
delle righe non fa lo sconto del totale, per i centesimi o per il tetto
al subtotale, si riproporziona e la differenza va sull'ultima riga — che
prima faceva solo la vendita: era l'unico punto in cui i due numeri si
staccavano davvero.

**Un difetto trovato strada facendo, e sono margini.** Col codice di
acquisto di una master lo sconto è in euro per pezzo (il cedibile), e per
riga non lo calcolava nessuno: le righe venivano tutte zero e il
riproporzionamento buttava **l'intera differenza sull'ultima riga del
carrello**. Il totale era giusto — quello che la master pagava non
cambia — ma `sconto_riga`, `sconto_pct` e `totale_riga` attribuivano
tutto a un prodotto solo, e con essi il margine per prodotto nelle
statistiche. Ora ogni riga porta il suo.

**E la ricevuta dice lo stesso numero.** Le righe che la cliente vede
quando paga — pagina di Stripe, QR, ricevuta — spalmavano lo sconto in
proporzione al lordo, con **un solo fattore per tutte**: il totale
tornava, ma un pigmento scontato del 12% e un pezzo senza margine
scontato dello 0% comparivano ridotti della stessa media. Finché al
banco non si diceva niente di riga era invisibile; da quando la riga
dice «36,60 → 32,21 −12%», la ricevuta direbbe un terzo numero. Ora
quelle righe nascono da `scontiPerRigaCarrello` come tutto il resto
(`righeDaPagare`), e il fattore resta solo per i due casi in cui il
totale non è la somma delle righe: le provvigioni scalate e l'omaggio.
In una vendita normale vale esattamente 1.

Prove in `prove/sconto-di-riga-al-banco.test.jsx` (17): la regola —
margini diversi danno percentuali diverse sulla stessa vendita, la somma
delle righe fa **esattamente** lo sconto del carrello, lo sconto più
grande del carrello non sfonda le righe, l'omaggio, il codice della
master — e il gesto, col POS vero montato: si batte il prodotto e si
legge la riga, compresa quella con due pezzi.

### Il POS di chi sta al banco parte dalla fiera (7/11/2026)

Il titolare, sabato mattina con la fiera di Napoli aperta: «Da oggi fino a
lunedì i POS della vendita al banco di Elia Cito, Andrea Paura, Stefano
Di Napoli, Elena Rocca, Maria Stella Quaresima e Olga devono essere
impostati di default su vendita legata a un evento, fiera di Napoli.
Sconto fiera. Fino a lunedì ore 20.»

**Perché la regola normale qui è rovesciata.** Al banco si parte sempre
da «vendita non legata a un evento» e lo sconto fiera nasce spento: è la
stessa regola del corso («NESSUNA PRESELEZIONE DEL CORSO»), scritta
perché una vendita agganciata da sola a una classe si porta addosso lo
sconto degli allievi senza che nessuno l'abbia chiesto. Per i tre giorni
di una fiera però **tutte** le vendite di chi sta a quel banco sono di
quella fiera, e il giro giusto va ripetuto a mano a ogni scontrino. Chi
se lo dimentica fa due danni insieme: la vendita resta fuori dal conto
della fiera — e il materiale partito non torna in pari al rientro — e il
cliente paga pieno davanti a un banco che lo sconto lo fa.

**Dove vive, e perché non in App.jsx.** Sei nomi e una scadenza scritti
nel codice sarebbero una regola che vive nel browser: per spegnerla, o
per tenerla accesa un'ora in più lunedì sera, servirebbe una
pubblicazione. Sta accanto alla fiera a cui appartiene
(`20261107100000_pos_parte_dalla_fiera.sql`): `eventi_team.vende_al_banco`
dice **chi**, `eventi.pos_banco_fino_al` **fino a quando** e
`eventi.pos_banco_sconto_fiera` se parte anche lo sconto. Si cambia da
Gestione eventi → scheda della fiera → Team, dal riquadro **«Il banco
della fiera»**: la spunta verde a sinistra di ogni nome, l'ora, e
«Spegni». Senza l'ora scritta non si preseleziona niente — che è il
comportamento di sempre per ogni altro evento, passato e futuro.

**«Chi viene alla fiera» e «chi batte gli scontrini» non sono la stessa
lista.** Per questo la spunta è per persona e non per evento: una
preselezione addosso a chi in quei giorni tiene un corso suo altrove
aggancerebbe alla fiera le vendite della sua aula, con lo sconto della
fiera sopra. Nel team di Napoli c'erano dieci righe; il titolare ne ha
nominate sei, e messo davanti ai nomi delle altre due con un'anagrafica
(CHIARA COLONNELLI, VALENTINA CALASCIBETTA) ha aggiunto anche quelle:
**otto**. Le due righe **libere** (Miranda Raffaele, Gianluca Rocca)
restano fuori per forza — senza anagrafica non hanno un'identità
nell'app, quindi non hanno un POS.

**La parte che si sbaglia senza accorgersene: le identità.**
`operatoreCorrente` restituisce **una** identità, quella della password
battuta; in anagrafica la stessa persona ne ha due o tre, e nel team sta
con quella dell'elenco da cui è stata presa. ANDREA PAURA nel team è il
**venditore** «ANDREA» e nell'app entra come **master**; ELIA CITO il
contrario. Una regola scritta su una sola identità li mancherebbe in
silenzio, cioè al banco, davanti al cliente.
`identitaDellaPersona` le unisce **per id** — `master.venditore_id`,
`assistente.master_id` — e **mai per nome**: «ANDREA» e «ANDREA PAURA»
sono la stessa persona e due stringhe diverse, e questa lezione il
progetto l'ha già pagata con la notifica del modulo al venditore.

**Resta una partenza, non un obbligo**, e si dice: sopra la tendina
compare «Sei fra chi vende al banco di *Fiera di Napoli*… se questa
vendita non è della fiera, cambia qui sopra». Una preselezione muta su
dove va la vendita e su quanto paga il cliente è il modo di non
guardarla più, e di non accorgersi il giorno in cui è sbagliata. La
scelta di chi vende vince sempre e non torna indietro (`bancoDeciso`),
anche quando è «nessun evento». E **si spegne da sé**: passata l'ora il
POS riparte da «nessun evento» senza che nessuno debba togliere le
spunte. Quell'ora decide da dove il banco **parte**, non taglia un
carrello aperto a metà.

**E la spedizione parte spenta** (7/11/2026, chiesto il giorno stesso:
«togli la spedizione di default dai POS settati in fiera a Napoli»). Al
banco la merce esce dallo scatolone ed entra nella borsa della cliente:
con il carrello ancora vuoto si leggeva «Totale da incassare 6,90 €», e
su uno scontrino di fiera sono soldi chiesti per un servizio che non
c'è. La spedizione nasce accesa per decisione del titolare del 23/10
(«meglio che le toglie la master piuttosto che le dimentica»), che a un
corso è giusta: quella decisione **non è stata ribaltata per tutti** —
si spegne sul solo POS che parte da una fiera, dove la consegna a mano
non è l'eccezione ma la regola. Resta una partenza e non un divieto: chi
vuole il pacco a casa riaccende la spunta. Una prova controlla le due
facce — spenta al banco, accesa per chi al banco non c'è.

**Da sapere, e da decidere**: oggi la spedizione è accesa **solo sul
primo carrello** dopo l'apertura del POS. Dal secondo in poi
`nuovaVendita` la spegne, e si riaccende scegliendo un corso o
un'allieva. Quindi il «accesa di default» del 23/10 vale in pratica per
una vendita sola a sessione. Non è stato toccato: è una decisione del
titolare, e va ridetta, non indovinata.

**Un buco trovato strada facendo, e sono soldi.** La fotografia di un
carrello sospeso salvava `scontoFiera` ma **non la fiera**: ripreso dopo
un ricaricamento della pagina, `eventoPosId` era vuoto, e lo sconto
fiera senza evento non è «disponibile» — spariva in silenzio insieme
alla sua spunta, che si vede solo con un evento scelto. Il cliente
pagava pieno. Ora `eventoPosId` sta nella fotografia; un carrello
salvato prima non ce l'ha e si riprende con la fiera che la
preselezione ha già messo.

Prove in `prove/pos-parte-dalla-fiera.test.js` (16, la regola: le
identità doppie, le righe libere, lunedì alle 19:59 sì e alle 20:00 no,
la fiera conclusa, due fiere aperte) e
`prove/pos-parte-dalla-fiera-al-banco.test.jsx` (3, il gesto: il POS
vero montato, la tendina già sulla fiera, la spunta accesa, e chi non è
al banco che si apre come sempre).

### Due buchi trovati dal banco di prova, non dall'uso (4/11/2026)

Entrambi erano in produzione da ieri, e li ha trovati `npm test` — che
ieri non è stato lanciato dopo le ultime aggiunte. Vale come promemoria:
le tre verifiche prima del push non sono una formalità.

- **Le tessere nuove non avevano la guida.** `registrazioneclienti` e
  `stampe` erano in `TASTI_HOME` ma non in `AREE_GUIDA`, quindi
  l'assistente non sapeva spiegarle: alla domanda «come registro un
  cliente» non avrebbe avuto niente da dire. La prova che controlla che
  **nessun tasto resti senza guida** esiste proprio per questo, ed era
  rossa. Aggiunte le due schede (senza cifre: quella regola vale anche
  qui, e c'è una prova che la fa rispettare).
- **La prova della conversazione a voce era rimasta al patto vecchio.**
  Dal 3/11 la frase si consegna dopo **900 ms di silenzio** e non appena
  il browser la dichiara definitiva; la prova aspettava 120 ms e se ne
  andava prima che la domanda fosse partita, poi dava la colpa alla
  lettura. Ora aspetta il silenzio — e prima controlla che il silenzio
  serva davvero, altrimenti allungare l'attesa nasconderebbe un ritorno
  alla consegna immediata. La lettura si verifica sui pezzi **riuniti**,
  perché la voce legge a frasi e quante frasi stiano in un pezzo dipende
  da una soglia che può cambiare.

### «Loghi e Certificati»: il certificato 42 ore si genera dall'app (23/11/2026)

Il titolare: «Assegna logo» diventa **«Loghi e Certificati»**, una cartella
con due aree — **Assegna loghi** (la procedura di prima, intatta:
`GenerazioneLoghi` dentro `src/certificati/LoghiECertificati.jsx`) e **Crea
certificato** → **Certificato 42 ore**: si compilano le voci del modello, si
preme «Genera Certificato» ed esce un PDF definitivo identico al modello,
firme comprese; sotto, l'elenco di quelli fatti. Il permesso resta
`generazioneloghi` (nessuna casella nuova); i livelli interni passano da
`registraInterceptaIndietro`, così l'Indietro torna alla cartella e non in Home.

**Il modello non è un modulo.** I nove riquadri rossi del PDF sono note
`FreeText` appoggiate sopra la pagina, più un `AcroForm` vuoto.
`generaPdfCertificato42` (`src/certificati/certificato-42-ore.js`) toglie le
note e il modulo e **disegna** i dati nella pagina: è questo che rende il PDF
definitivo, una casella di modulo si riscrive con qualunque lettore. I
rettangoli si rileggono dal file (`riquadriDelModello`); quelli scritti nel
codice sono il ripiego. Sotto le note c'è un riquadrino grigio che si copre
col colore del foglio, **254/255 e non bianco**: col bianco pieno le toppe si
vedono.

**Il modello firmato NON sta nel repo** (che è pubblico) né in un secchio
pubblico: un foglio firmato e vuoto è un certificato che chiunque riempie.
Sta in `certificati/_modelli/certificato-42-ore.pdf`, secchio **privato**, e
si carica una volta dal riquadro «Manca il modello» della pagina. I PDF
generati vanno nello stesso secchio (`42-ore/…`) e ogni certificato ha la sua
riga in `certificati_generati` con i dati scritti sopra — fra un anno si sa
cosa è stato certificato a chi senza aprire il file. Prima il file, poi la
riga; se la riga non si scrive il file si toglie. Le voci si possono prendere
da un'iscrizione (`cercaIscritti` / `datiDaIscritto`): chi ha fatto il corso
è quasi sempre in archivio. **Un certificato fatto per sbaglio si cancella** (23/11/2026,
chiesto dal titolare): ogni riga dell'elenco ha il cestino, con la domanda
che nomina la persona. Si cancella **prima la riga e poi il file** — al
contrario resterebbe in elenco un certificato che punta al vuoto — e il
delete conta le righe. Il **modello** si sostituisce («Sostituisci il
modello (PDF)», con la domanda: quello di prima non si recupera) o si
toglie col cestino accanto; i certificati già fatti non cambiano, sono
PDF a sé.

**Il secondo certificato, «Certificato needling»** (23/11/2026, sera). Il
modello è «Certificato abilitazione PMU 16 ore compilabile», in
`_modelli/certificato-needling.pdf`, e qui le caselle sono **campi di un
modulo vero** (undici, con un nome): si leggono per nome
(`riquadriNeedlingDelModello`) e il certificato si fa allo stesso modo —
via il modulo, i dati disegnati. Ha una voce in più, il **codice fiscale**
(colonna `certificati_generati.codice_fiscale`, migrazione
`20261123200000`; se manca la riga si scrive senza, il codice resta nel
PDF). Ogni certificato è una voce di `src/certificati/tipi.js` — titolo,
modello, cartella, voci, generatore — e la pagina (`PaginaCertificato.jsx`)
è una sola per tutti; l'elenco sotto mostra solo i certificati di quel
tipo.

Migrazione `20261123190000_certificati.sql` (tabella, secchio, policy
`to authenticated`, rollback dentro). Prove in
`prove/certificato-42-ore.test.jsx` (5), con un modello finto costruito con le
stesse note: il PDF esce senza note né modulo, i testi composti come sul
foglio, cosa manca, e la cartella montata.

### Chi non viene più al corso, o viene spostata (21/12/2026)

Il titolare: «se cancellano la ragazza dal corso, i soldi dell'acconto si
devono gestire», «se rimane lì Raf le prepara il pacco», e «le master
devono vedere che è stata spostata, non calcolarla negli incassi, e deve
esserci già segnato che è un kit da riconsegnare».

Prima c'erano solo «Sposta» (l'acconto seguiva per intero) e il cestino,
che **cancellava** la scheda con dentro un acconto incassato. Ora nella
scheda dell'iscrizione c'è **«L'allieva non verrà o va spostata»**
(`src/iscrizioni/PannelloRitiro.jsx`), con una tendina «Cosa è successo?»:

| Voce | Acconto |
|---|---|
| È stata spostata a un'altra data | passa tutto alla nuova data, oppure una parte resta al corso di prima |
| Ha annullato prima del corso | perso (resta nella cassa del corso) · tenuto per un prossimo corso · da rimborsare |
| Non si è presentata | **perso**, senza scelta (deciso dal titolare) |

Le regole stanno in `src/iscrizioni/ritiro.js`, lette da scheda, logistica
e conto della classe:

- **stato `ritirata`**, un'uscita come `recesso`: libera il posto
  (`iscrizioneAttiva`), `daIncassareAlCorsoDi` vale zero, `decidiStato` e
  l'invio del modulo non la disfano. Annullando il ritiro torna
  `stato_prima_ritiro` (non si ricalcola: le schede vecchie si declasserebbero);
- **il kit**: `iscrittiDaPreparare` toglie chi non verrà dai conti della
  logistica (kit, dermografi, materiale, magliette, accessori «1 ogni N»),
  **tranne se il pacco era già partito** quando si è saputo
  (`ritiro_kit_spedito`, `iscritti_spostamenti.kit_spedito`): allora il kit
  è nella scatola e **deve rientrare intero, la master non lo tiene**.
  Partito = oltre «Pacco da ritirare», in sede centrale = consegnato in aula.
  Raf lo legge sulla riga del corso e nel pannello (`AvvisoKitChiNonViene`):
  «non va preparato», «già nella scatola, toglilo», «deve rientrare»;
- **i soldi**: `iscrittiPerIlConto(iscritti, classe)` è quello che
  `contiRiepilogoClasse` riceve in **tutti** i punti (una guardia lo
  pretende). Acconto perso → resta alla classe senza saldo; tenuto o da
  rimborsare → fuori; spostata con una parte trattenuta → la parte al
  corso di prima, il resto al nuovo, e la somma torna. Le righe finte
  portano `_solo_conto` e non vanno mai mostrate come persone;
- **la master**: `master_vista` porta anche chi non verrà e chi è stata
  spostata (da `iscritti_spostamenti`), che la pagina mostra in fondo in
  «Non verranno al corso», senza fascia d'incasso; `master_segna_incassato`
  e `modelle_vista` non le contano.

Migrazione `20261221100000_allieve_che_non_vengono_o_si_spostano.sql`, che
corregge anche un guasto latente: il vincolo su `iscritti.stato` **non
ammetteva `recesso`**, quindi `recesso_registra` sarebbe fallita al primo
recesso vero. Provata in transazione annullata. **Il rimborso vero resta a
mano** (bonifico e spesa in prima nota): la scheda dice solo che è da fare
e quando è stato fatto. Prove in `prove/allieve-che-non-vengono.test.jsx` (23).

**LA QUOTA DEL VENDITORE SEGUE IL CORSO CHE SI FA — regola fondamentale del
titolare** (21/12/2026): «la quota del venditore da pagare segue l'incasso
del corso, ovunque sia la persona. Non c'è una quota di venditore da pagare
se non viene fatto un corso». Ad ogni annullamento (ritirata, anche con
acconto perso o non presentata, e recesso) la quota è **persa**; ad ogni
spostamento va **intera** sul corso di destinazione, e la parte di acconto
rimasta al corso di prima non si porta dietro niente. La regola è
`quotaVenditoreDovuta` in `ritiro.js`, e **tutti** i punti che sommano quote
passano da lì (costo della classe, scadenziario, dashboard venditori,
commissioni sui corsi, prima nota): una guardia impedisce di tornare a
sommare `quota_venditore` a mano. Il valore scritto sulla scheda non si
tocca — è quello che la venditrice ha visto chiudendo — vale zero finché la
persona non frequenta.

### Le spese si leggevano a mille: 164 righe e 75.821 € invisibili (22/12/2026)

Stefano, con lo Scadenzario passivo aperto: «mi dice che ci sono pagamenti
da fare vecchi, ma che sono stati già fatti, non posso eliminarli». Nella
schermata, sotto **agosto 2026**: Zannelli Rossana 1.400 € (canone
d'affitto) e MADDL 366 €, tutti e due «Mensile · In attesa di fattura».

**Non erano le «Evase» del giorno prima**, ed è il motivo per cui una
diagnosi data per buona va misurata: era nella lista «Da pagare (10)», coi
due tasti nuovi che funzionavano.

**LA CAUSA, e non sta in nessuna pagina:**

```js
spese: async () => setSpese((await supabase.from("spese").select("*")…).data || []),
```

Un **select secco** su una tabella arrivata a **1.164 righe**. PostgREST ne
serve mille e tace. Quindi **164 spese, per 75.821,16 €** (e 2.528,30 € di
IVA a credito), non arrivavano **mai** al browser — e con l'ordinamento
`data_documento desc` le tagliate erano le più vecchie, da fine giugno al
18 agosto.

**Come si manifestava.** Le occorrenze dei canoni ricorrenti
(`calcolaOccorrenzeAbbonamenti`) si chiudono quando esiste una spesa con
`origine_scadenziario_chiave = 'abbonamento_<id>_<data>'`. **Quattro di
quelle chiavi stavano fra le 164 righe tagliate** — Zannelli di agosto,
MADDL di agosto e di settembre, BOX MAGAZZINO di ottobre: in archivio le
spese ci sono e sono pagate, al browser non arrivavano, e l'app rigenerava
la voce. «Non posso eliminarli» era esatto: **un'occorrenza non è una
riga, è un calcolo**, e non c'è niente da cancellare.

**E l'uomo che guarda non poteva accorgersene.** Premere «Paga» su quelle
voci avrebbe creato una **seconda spesa su un canone già pagato**: il
guasto invitava a raddoppiare il pagamento. (Controllato: non l'ha fatto —
nessuna riga con quelle chiavi è nata dopo il 18/12.)

**Ma lo Scadenzario era il sintomo, non il danno.** Quelle 164 righe
mancavano da **tutto** quello che legge `spese` nel browser: prima nota,
IVA trimestrale, bilancio delle classi, analisi costi, riepiloghi. Numeri
più bassi del vero, scritti dall'app, che nessuno mette in dubbio.

La correzione è **una riga**: `leggiTutte()`, con **`.order("id")` in
coda** perché quella funzione pagina con `range()` e senza un criterio
unico una riga compare in due pagine e un'altra in nessuna. Nessun dato
toccato. Fra le tabelle caricate con un select secco `spese` era **l'unica
sopra quota mille** (misurate: fornitori 346, eventi_materiali 185,
impegno 46, le altre vuote).

Prove in `prove/spese-si-leggono-tutte.test.js` (3), **provate rosse**: ne
cadono due su tre rimettendo il select secco. **Non montano nessuna
pagina, ed è voluto** — ogni componente mostrava fedelmente le righe che
gli arrivavano, il difetto stava nel caricamento. È la famiglia del 19/11,
del 28/11 e del 03/12: *il difetto sta nel collegamento, e lì arrivano
solo le guardie che rileggono il codice.*

**La regola, scritta per la terza volta: PostgREST tronca a mille.** Una
tabella che cresce attraversa quella soglia senza dire niente, e il giorno
in cui la attraversa i conti iniziano a mentire. Quando una tabella si
avvicina al migliaio, il suo caricatore va guardato.

### La commissione di un bonifico non è una spesa del beneficiario (22/12/2026)

Il titolare, davanti a una riga da 0,77 €: «ma 0.77 non sono le spese dei
bonifici online?». Sì — e io avevo appena letto quella riga come il
residuo di uno stralcio, sbagliando.

**La banca addebita la commissione con una riga SEPARATA che porta la
stessa descrizione del bonifico, beneficiario compreso.** Quindi
«BONIFICO A FAVORE DI MT.DERM · 0,77 €» non sono 77 centesimi di
dermografi: vanno alla banca. È la famiglia già scritta per Meta e
Google — **la riga di banca mente**, e il fornitore che ci si legge non è
chi incassa.

**Cosa costava.** `catalogazioneEreditata` dà a una spesa nuova la
catalogazione dell'ultima dello stesso fornitore. Misurato: **77
commissioni, 74,47 €**, 75 collegate a una spesa, e di quelle **39
catalogate altrove** — 9 fra i **compensi master** (dove entrano nel
costo di una classe), 8 nel **costo del venduto** (dove toccano i
margini), il resto sparso in nove categorie.

**COME SI RICONOSCE, e non è l'importo.** La banca dà alla commissione lo
**stesso numero di operazione (NOP)** del bonifico che accompagna: due
righe con lo stesso NOP sono lo stesso bonifico, e la più piccola è la
commissione. Sull'importo non ci si poteva appoggiare — **fino al 16/11
erano 1,00 €, dal 18/11 sono 0,77 €** — e una soglia scritta nel codice
è una cifra da ripubblicare ogni volta che la banca la cambia. Verificato
su tutto l'archivio: **nessuna coppia con lo stesso NOP è qualcosa di
diverso da bonifico + commissione**, e due importi pari non si indovinano
(si rifiutano, o si catalogherebbe un bonifico vero come spesa di banca).

La regola sta in `src/spese/commissione-bonifico.js`, pura; la usa
`apriNuovaSpesaDaMovimentoBanca`, che per una commissione **non eredita
niente** — ogni campo di quella catalogazione descrive il beneficiario,
non la banca — e scrive la sola categoria.

**IL FORNITORE SI STACCA, ed è la parte che evita il guasto speculare.**
Se la commissione restasse del beneficiario sarebbe lei «l'ultima spesa
di MT.DERM», e la prossima fattura vera di MT.DERM erediterebbe «Servizi
bancari» **da lei**. Il nome resta nella descrizione.

**L'IVA non si tocca.** Tredici di quelle righe portano un'aliquota
ereditata dal beneficiario, e una commissione bancaria è esente — ma in
questo progetto una cifra registrata resta intatta: si segnala e la
corregge una persona.

Migrazione `20261222100000_le_commissioni_dei_bonifici.sql`, **provata
prima in transazione annullata**: 39 da correggere, dopo tutte e 75 in
«Servizi bancari e finanziari», zero col fornitore attaccato. La
fotografia di prima sta in `_backup_commissioni_bonifico_20261222`, e il
rollback legge **da lei, non a memoria**.

Prove in `prove/commissione-bonifico.test.js` (9), **provate rosse**:
cadono tutte e tre le guardie togliendo il collegamento. Due cose
imparate scrivendole, e valgono oltre questo caso: **in una prova che
rilegge il sorgente la fetta si prende fino alla funzione dopo, non a un
numero di caratteri** — con una fetta fissa è bastato aggiungere un
commento perché la guardia smettesse di guardare la riga che protegge, e
passasse per sbaglio. E **un IBAN vero non va in una fixture**: il
repository è pubblico, e il classificatore ha fermato il primo giro.

### «Ce ne sono 2 ma segna 4»: il periodo nascondeva quello che il contatore contava (22/12/2026)

Stefano, subito dopo la correzione delle mille righe: «non ci sono più,
però c'è un errore nelle spese da pagare: ce ne sono 2 (andrea e
commercialista), ma segna "da pagare 4"».

**Tutti e due i numeri erano giusti.** Le quattro sono: Andreozzi
(consulente del lavoro, 114,19 € il 28/12), l'impegno di ANDREA (255 €,
05/12) e **le due rate di Helen da 1.983 €, che scadono il 15/01 e il
15/02 del 2027**. Il segnalatore conta tutto quello che c'è da pagare; la
lista mostra **l'anno scelto**, e il selettore era sul 2026.

**Due numeri che si contraddicono sullo schermo, senza una parola
accanto, sono un difetto** — e in questa stessa pagina era già successo:
le voci senza data venivano contate dal segnalino e nascoste dal filtro,
«il conto diceva 3 e l'elenco ne mostrava 2», e si decise di non
nasconderle. Qui vale uguale, con la differenza che una scadenza del 2027
non si può mostrare dentro il 2026 senza rompere la navigazione per mese.

Quindi **si dice**: un riquadro in cima alla lista nomina quante sono,
quanto valgono e quando scadono, con un tocco che porta sull'anno giusto.
`fuoriPeriodoPassivo` nasce dalla differenza fra le righe che passano il
filtro di stato e quelle che entrano nel periodo: **non è un secondo
conto**, è la stessa lista guardata due volte. Sulla lista dei già pagati
non compare — lì il periodo è una scelta di lettura, non un debito che
manca all'appello.

Prove in `prove/da-pagare-fuori-dal-periodo.test.jsx` (4), con la pagina
montata e il tasto premuto, **provate rosse**.

### Un buono Amazon non verificato non è un incasso (23/12/2026)

Il titolare: «avevo chiesto un posto dove si premeva pagato sugli ordini
al banco che riguardano Amazon. Un tasto che da "in attesa di verifica"
si trasformasse in pagato e **facesse risultare in cassa i soldi da quel
momento**».

**Erano due cose rotte insieme, e la seconda non la cercava nessuno.**

Il tasto esisteva dal 23/10, ma viveva **dentro la scheda di spedizione
in Logistica**: per un ordine già spedito, o che una spedizione non l'ha
mai avuta, quella scheda non c'è. Misurato: **7 vendite ferme per
1.289,30 €** — 4 già partite, 3 senza spedizione. *Un gesto che non ha
un posto dove si fa è un gesto che non esiste* (la famiglia del «POS
fisico» del 7/11 e di «Importa pacchetto» del 9/11).

**E quei soldi contavano già nei conti**, dalla data dell'ordine,
verificati o no: cioè l'opposto di quello che serve. Al banco il buono si
**dichiara** e basta — nessuno apre il conto Amazon mentre la cliente
aspetta — quindi fino alla verifica quei soldi non si sa se ci sono.

**Scelta dal titolare fra tre:** da oggi una vendita col buono non
verificata sta **fuori dai conti**, e ci entra premendo «Pagato» **con la
data di quel momento**. I ricavi di settembre non crescono
all'improvviso tre mesi dopo per una verifica fatta oggi: i soldi
compaiono il giorno in cui si sa che ci sono.

La regola sta in `src/pos/buono-amazon.js`, pura, e la leggono
`venditaIncassata` (una riga: un buono non verificato non è un incasso, e
da lì esce da **tutti** i punti che passano di là) e i due conti per
periodo, con `dataIncassoVendita`. Il giorno si chiede **a Roma** e non
si taglia la stringa: una verifica premuta alle 00:30 cadrebbe nel giorno
prima.

**Il tasto sta accanto alla pastiglia di Stripe**, in Vendite al banco:
sono la stessa domanda, «questi soldi ci sono?». Giallo «In attesa di
verifica → Pagato» finché aspetta, verde «✓ Pagato il …» dopo. Lì c'è
sempre, perché quella pagina elenca **tutte** le vendite del POS, spedite
o no. Chi lo preme è chi apre quella pagina — la decisione del 20/11 sul
tasto «Verificato» del magazzino — e **chi ha premuto resta scritto**.

**E quello che aspetta si dice**, in un riquadro in cima: dal momento in
cui un buono non verificato sta fuori dai conti è **invisibile per
definizione** — non compare in nessun totale. Il riquadro scrive quanti e
**quanto**, perché «ci sono dei buoni da verificare» non dice se vale
dieci euro o milletrecento. Si conta su tutte le vendite del banco e non
su quelle filtrate: un filtro per mese nasconderebbe proprio i vecchi,
che sono quelli da sbloccare.

**I PEZZI NON SONO I SOLDI, e la guardia l'ha preso.**
`pezziVendutiPerProdotto` — che alimenta «Calcolo consumi» e la stima del
consumo annuo — filtra con `venditaIncassata`, quindi quelle 7 vendite ne
sarebbero uscite: ma **la merce è uscita davvero**, il pacco è partito.
Lì il filtro ammette anche il buono che aspetta, e il giorno resta quello
dell'ordine, perché è allora che i pezzi hanno lasciato lo scaffale. Un
ordine del sito mai pagato invece resta fuori: lì non è uscito niente.

**Gli altri otto punti che tagliano `data_ordine` non si toccano**, ed è
una scelta: non passano da `venditaIncassata` e rispondono a un'altra
domanda — l'IVA per competenza, i punti e le provvigioni di una master,
i pezzi usciti dal magazzino.

Prove in `prove/buono-amazon-si-paga.test.jsx` (12), con la pagina
montata e il tasto premuto davvero — scrive **solo** le due chiavi della
verifica, su quella vendita, e solo se non è già verificata. **Provate
rosse**: ne cadono tre rimettendo il buco.

**Due cose imparate, e valgono oltre questo caso.** La guardia che
rilegge il sorgente ha trovato **un nono punto** che non avevo visto — un
conto che filtra con `venditaIncassata` e tagliava la data — e senza di
lei sarebbe rimasto a dire un numero diverso dagli altri due. E un
`replace` su una forma che esiste in più punti **ne tocca di troppo**:
ripristinando il buco della prova rossa ho riscritto anche il conto dei
punti della master, che quella forma ce l'ha identica. L'ha preso il
banco, non l'uso.

### La dichiarazione sulle abilitazioni professionali (31/12/2026)

Chiesta dal titolare, testo suo **alla lettera**: nel modulo di iscrizione,
**subito sotto** la casella «Regolamento» (che già dice «l'attestato non
costituisce abilitazione professionale», come il Punto 5 lett. a) — le due
frasi di prima restano dove sono), un riquadro con titolo e testo sempre
visibili e una **casella sua, mai spuntata**: «Ho letto e accetto la
dichiarazione sulle abilitazioni professionali». Sta prima della firma, che
la copre. Il testo vive in `src/iscrizione/clausola-abilitazioni.js`.

**Obbligatoria due volte**: la pagina non spedisce senza (messaggio «Per
iscriverti devi accettare la dichiarazione sulle abilitazioni
professionali.») e `modulo_salva` la rifiuta con `senza_abilitazioni`. Il
server salva **il suo** testo (`modulo_clausola_abilitazioni()`) in quattro
colonne di `iscritti` — `abilitazioni_accettata`, `_accettata_il` (ora del
server), `_versione`, `_testo` — e dentro `contratto_firmato.abilitazioni`,
da cui la stampa la copia firmata in PDF. Una prova confronta il testo della
migrazione con quello della pagina: **cambiando il testo si cambiano tutte e
due e si alza la versione**.

Le iscrizioni di prima hanno le colonne vuote e **restano esattamente
com'erano**: nessun riquadro nel Fascicolo e nessuna sezione nel PDF
(deciso dal titolare il 31/12/2026, «che restino così come erano»). Il
riquadro e la sezione compaiono solo quando la clausola è stata
accettata; mai «accettata» dove non lo è. Migrazione
`20261231100000_clausola_abilitazioni.sql`: **va applicata PRIMA di
pubblicare la pagina**, e `modulo-ricevuto` va ripubblicata per il PDF.
Prove in `prove/clausola-abilitazioni.test.jsx` (12).
### L'IVA di un trimestre chiuso non si apriva più l'anno dopo (31/12/2026)

Trovato guardando, l'ultimo giorno dell'anno, cosa sarebbe successo
all'app al cambio d'anno. Non l'aveva chiesto nessuno, e non era
teorico.

**`annoIva` ERA UNA CONST PRESA DA OGGI**, e la pagina si apriva sul
trimestre **in corso**: giusto a novembre, e dal 1° gennaio quattro
riquadri vuoti del 2027 con **nessuna strada per tornare al quarto
trimestre 2026** — che è quello che si sta per liquidare.

**Misurato prima di toccare niente**, e non è una cifra da pannello:

| quarto trimestre 2026 | |
|---|---|
| IVA a debito, vendite | 8.131,82 € (303 righe) |
| IVA a debito, quote dei corsi | 18.229,16 € (150) |
| IVA a credito, acquisti | 22.575,78 € (316) |
| **saldo da versare** | **3.785,20 €** |
| primo trimestre 2027 | **nessuna riga** |

**È L'UNICO ANNO DELL'APP SENZA IL SUO SELETTORE**, ed è il modo in cui
si è trovato: dei tredici punti che ricavano l'anno da oggi, **dodici
sono `useState`** — un valore di partenza con le sue frecce accanto — e
solo questo era una `const`. Un anno che non si può muovere, nella
pagina da cui si liquida l'IVA.

**L'anno adesso si sceglie**, con le stesse frecce del mese della Cassa
contanti: due selettori di periodo disegnati in due modi si leggono come
due cose diverse. Gli anni fra cui ci si muove sono quelli in cui c'è
qualcosa, **più quello del trimestre da liquidare** — a gennaio è l'anno
prima, e senza di lui la freccia non ci arriverebbe.

**E SI APRE SUL TRIMESTRE DA LIQUIDARE**, deciso dal titolare lo stesso
giorno, messo davanti alla scelta: «sì, sul trimestre da liquidare».
Prima si apriva su quello **in corso**, ed era il difetto sotto il
difetto — **un trimestre in corso non si liquida**: è metà di un conto, e
il numero grande che si leggeva entrando era quello che non serviva a
nessuno. `trimestreDaLiquidare` dà l'**ultimo trimestre chiuso**, anno
compreso, e la pagina ci si apre: a gennaio il quarto dell'anno prima, il
20 aprile il primo, non il secondo appena cominciato.

**Quello in corso resta a un tocco** — il suo riquadro è lì accanto e le
frecce portano all'anno di oggi — e **la riga diventa la via di
ritorno**: compare solo quando ci si è spostati altrove, perché una riga
che c'è sempre si impara a saltare.

**`daLiquidare` sta PRIMA dei due `useState` che lo leggono**, e una
guardia lo pretende: in questo file una const usata prima della sua riga
non dà un avviso, dà la pagina che non si apre — pagato il 28/10, il
19/11 e il 25/11.

**E LA PAGINA NON SCRIVE NESSUNA SCADENZA DI VERSAMENTO.** Stavo per
farle dire «si liquida entro il 16 febbraio», a memoria, e **per il
quarto trimestre non è così**: un trimestre chiuso è un fatto di
calendario, quando si versa è diritto tributario. Una data sbagliata
scritta dall'app è esattamente la cifra che nessuno mette in dubbio
perché l'ha scritta l'app — è la regola per cui la guida
dell'assistente non dice mai le cifre, e per cui qui il responsabile
resta il titolare col suo commercialista. **Una guardia lo impedisce**,
e rilegge il codice **senza i commenti**, perché la spiegazione qui
sopra cita proprio la frase che vieta (già pagato il 24/11/2026).

**Uno zero su un trimestre che deve ancora cominciare non è «niente da
liquidare»**: adesso dice «non è ancora cominciato». È la lezione del
trattino al posto dello zero del 03/12.

**Quello che invece il capodanno NON rompe**, controllato prima di
cercare altrove: la finestra dei dodici mesi della stima consumi passa
da `mesiAvanti`, che fa aritmetica a dodici mesi; il riporto della cassa
contanti confronta stringhe ISO (`"2026-12-31" < "2027-01-01"`) e le
frecce del mese passano dal costruttore `Date`. Tutti e tre attraversano
il 1° gennaio da sé. Il totale «dell'anno in corso» delle consulenze
andrà a zero domani, e **è giusto**: è dichiarato come tale, accanto al
totale di sempre.

Nessuna migrazione, nessun dato toccato: questa pagina legge e basta.
Prove in `prove/iva-trimestre-cambio-anno.test.jsx` (13): l'ultimo
trimestre chiuso e i suoi bordi (gennaio, il 31 dicembre, il 1° aprile,
una data che non si capisce), e la pagina **montata col 1° gennaio 2027
addosso** — si apre già sul quarto trimestre 2026 e quei 220 € di IVA si
leggono senza premere niente, le frecce che non vanno oltre l'anno in
corso, la riga di ritorno che compare solo spostandosi e riporta
indietro, e «non è ancora cominciato» che si legge passando all'anno in
corso. Più le tre **guardie sul sorgente**: l'anno resta uno stato, si
apre sul trimestre da liquidare (con `daLiquidare` dichiarato prima dei
suoi usi), e nessuna scadenza di versamento. **Provate rosse** tre volte
— togliendo la riga ne cadono 2, rimettendo la `const` dell'anno 3,
rimettendo l'apertura sul trimestre in corso **5**, guardia compresa.

**Due prove sono state riscritte**, col perché accanto: inchiodavano la
regola di mezz'ora prima — «il 1° gennaio si apre sul 2027 e offre la
riga per tornare indietro» — e dovevano cadere.

**Una cosa imparata scrivendole**, e serve a chi proverà un'altra pagina
con una data addosso: `vi.useFakeTimers()` nudo congela anche
`setTimeout`, cioè proprio quello con cui il banco aspetta che React
disegni — le quattro prove montate andavano in timeout per un motivo che
non c'entrava niente con la pagina. Si falsifica **solo `Date`**
(`toFake: ["Date"]`). È il modo di provare un cambio d'anno senza
scrivere una data a calendario dentro la prova, che in questo progetto
è già scaduta tre volte.

### L'allegato di una fattura ricevuta: un link scaduto da 24 ore (31/12/2026)

Il titolare, dalla scheda di una fattura ricevuta: «quando qui apro
l'allegato di Fatture in Cloud mi dà errore». Quello che si apriva:

```
<Error><Code>ExpiredToken</Code>
<Message>The provided token has expired.</Message></Error>
```

**NON ERA UN CASO: QUEL TASTO NON POTEVA RIUSCIRE.** Apriva
`payload_raw.attachment_url`, cioè l'indirizzo com'era **il giorno del
sync**. Misurato prima di toccare niente:

| | |
|---|---|
| fatture ricevute in archivio | **856** |
| con un `attachment_url` nel payload | **856** |
| firmati Amazon, con `X-Amz-Expires` | **856** |
| e quel valore è sempre | **86400**, ventiquattro ore |
| con un'anteprima (`attachment_preview_url`) | **0** |
| il cui allegato è un **XML** (la FatturaPA) | **856** |

Ventiquattr'ore dal sync, e il sync più recente era del 29/12: fuori dal
giorno in cui quella fattura è arrivata, il tasto rispondeva
`ExpiredToken` **su tutte e 856**. La edge function lo diceva già nel suo
commento — «l'URL non viene mai salvato in tabella, è temporaneo: si
richiede fresco ad ogni click» — e il payload lo aveva salvato lo stesso.

**E ANCHE FRESCO NON SAREBBE STATA LA FATTURA.** Tutti gli allegati sono
XML e nessuno ha un'anteprima: aperto nel browser è l'albero grezzo —
«Sembra che il file XML specificato non abbia un foglio di stile
associato», che è la seconda cosa che si leggeva in quella scheda. Quindi
la correzione non era «prendi l'indirizzo fresco»: era **mostrare la
fattura**, che `renderaFatturaElettronicaHtml` sa già rendere leggibile.

**ED ERA LA STESSA COSA SCRITTA TRE VOLTE.** «Vedi documento originale»
esisteva in altri due punti — la finestra che associa un documento a una
spesa, e «Nuova spesa» quando si importa da Fatture in Cloud — e **tutti
e due facevano la cosa giusta**: chiedere l'allegato fresco e renderlo
leggibile. La terza copia faceva un'altra cosa, ed è quella che si è
rotta. Adesso il gesto sta in un posto solo
(`src/spese/documento-fic.js`) e lo usano tutti e tre. È la famiglia del
19/11, del 28/11 e del 03/12: **il difetto sta nel collegamento.**

Quattro decisioni, e ognuna è un modo di sbagliare:

- **la finestra si apre DENTRO il gesto, vuota**, e si riempie dopo:
  aperta al ritorno dell'attesa, su iPhone la mangia il blocco dei popup
  (lezione dei documenti evento del 22/10, ripagata l'1/12 su «Apri copia
  firmata»). Qui l'attesa c'è per forza, perché l'allegato si chiede a
  Fatture in Cloud. E dentro c'è scritto «Chiedo la fattura…»: una scheda
  bianca per qualche secondo si legge come un guasto;
- **l'XML già letto si riusa.** La scheda lo scarica all'apertura per
  leggerne l'IBAN (19/12): il tasto apre **subito**, senza un secondo
  giro per lo stesso file;
- **il tasto c'è se il documento ha un `fic_id`**, non se nel payload era
  rimasto un indirizzo: è a Fatture in Cloud che si chiede. E non si
  chiama più «Apri l'allegato su Fatture in Cloud» — non porta là —, ma
  **«Vedi documento originale»**, come negli altri due punti;
- **un rifiuto si legge**, nella scheda e dentro la finestra, col motivo
  che la funzione ha scritto nel corpo e non con «non-2xx»
  (`dettaglioErroreFunzione`, la lezione dell'8/11).

**Un difetto trovato per strada, ed è di sicurezza.** `renderaFattura‑
ElettronicaHtml` fa l'escaping ovunque **tranne** nel ripiego di `euro()`:
`Number.isFinite(n) ? … : (v || "—")` scriveva nell'HTML, grezzo, un
valore che non è un numero — e quei valori arrivano dall'XML dello SdI,
cioè da fuori. Corretto, e `esc` è stata spostata **sopra** `euro`: in
questo file una const usata prima della sua riga è una trappola già
pagata tre volte (qui funzionava per closure, ma non si lascia così).

**E LA SERA STESSA IL TASTO HA DETTO UNA COSA VERA E ILLEGGIBILE.**
Premuto in produzione, il riquadro ha mostrato un muro di HTML:
`<!DOCTYPE html>…<title>Servizio temporaneamente non disponibile</title>…`.
Il motivo era giusto e importante — **Fatture in Cloud sospeso dalle
17.00 del 31/12 alle 13.00 dell'1/1/2027** per interventi di sicurezza —
e nessuno l'avrebbe letto. Succede perché una edge function che parla
con un servizio esterno riporta il corpo della risposta così com'è
(«Fatture in Cloud ha risposto 503: …»), e quel corpo, a servizio giù,
è la sua pagina di cortesia.

`testoLeggibile` (in `src/errore-funzione.js`, quindi **per ogni
fornitore** — Woo, Stripe, Resend — e non solo per questo tasto) tiene
il testo e butta i tag: il `<body>` se c'è, perché il titolo di una
pagina ripete quasi sempre la prima riga e **letto due volte sembra un
difetto**; quello che viene **prima** dell'HTML resta intatto, perché è
la frase nostra che dice chi ha risposto e con quale codice; oltre i 400
caratteri si accorcia, e una pagina fatta di solo script non diventa un
errore muto. Un messaggio normale torna **identico**, anche se contiene
un `<`: la pulizia scatta solo davanti a qualcosa che ha la forma di
HTML.

Nessuna migrazione, nessun dato toccato: questa è una lettura.
Prove in `prove/allegato-fic-non-scade.test.jsx` (17): il gesto e i suoi
bordi (l'XML riusato, il PDF che apre al suo indirizzo **senza opener**,
il popup bloccato, il rifiuto che si legge, la finestra aperta vuota con
`["", "_blank"]`), la scheda **montata e il tasto premuto davvero**, e le
**tre guardie sul sorgente** — nessuno apre un indirizzo preso dal
payload, i tre punti passano dal gesto scritto una volta sola, e l'XML
non finisce nell'HTML senza escaping. **Provate rosse** tutte e tre:
rimettendo il tasto di prima cadono **cinque** prove, guardia compresa. Le sei
prove di `testoLeggibile` stanno in `prove/errore-funzione.test.jsx`
(14), **provate rosse**: senza la pulizia ne cadono quattro.

## 5. Comandi

```bash
npm run dev                  # sviluppo locale
npm run build                # build di produzione
npm run preview              # anteprima della build
npm run lint                 # ESLint: solo errori veri, zero regole di stile
npm test                     # le prove in prove/ (Vitest + jsdom)
sh controlla-funzioni.sh     # tipi delle edge function (Deno), prima di pubblicarle
```

**Prima di ogni push: `npm run lint`, `npm test`, `npm run build`.** Tutti e tre
a zero. Prima di pubblicare una edge function, anche `sh controlla-funzioni.sh`.

**Un push non garantisce una pubblicazione (4/11/2026).** Il commit
`cd55723` («Gli sconti della fiera si copiano anche dalle master») era su
GitHub dalle 10:56, e alle 20:45 il sito serviva ancora `8937c43`, di
un'ora prima: il collegamento GitHub -> Vercel non ha preso quel commit,
e non ha lasciato nemmeno una build fallita. Il titolare cercava un tasto
che nel codice c'era e online no.

Come si riconosce, perche' da fuori sembra un difetto della pagina: si
confronta `git ls-remote origin main` con lo sha dell'ultima
pubblicazione in produzione, e nel dubbio si scarica il bundle servito e
ci si cerca dentro una frase nuova (qui bastava «referral personale delle
master»: assente). Un tasto che manca a video e c'e' nel sorgente e'
quasi sempre una delle due cose, e vanno escluse in quest'ordine: la
pubblicazione che non e' partita, e la scheda aperta da ore (il punto qui
sotto).

Quindi: **dopo un push che deve arrivare a qualcuno, si controlla che lo
sha pubblicato sia il proprio.** La ripartenza si fa dal pannello Vercel
(Redeploy) o con un commit nuovo, che fa ripartire il collegamento.

**Due trappole nel controllare che sia arrivata** (8/11/2026, pagate
tutte e due nello stesso giro):

- **il nome del file servito NON e' quello della build locale.** Vercel
  ricompila, e l'impronta nel nome cambia: in locale
  `index-30S72oR2.js`, online `index-cIYdUSso.js`, stesso commit.
  Aspettare che compaia il proprio nome e' aspettare per sempre. Si
  confronta lo **sha** (`git ls-remote origin main` contro quello della
  pubblicazione) e, per essere certi del contenuto, si cerca **dentro il
  file servito** una stringa che prima non c'era — i nomi delle
  proprieta' sopravvivono alla minificazione, quelli delle variabili no;
- **una pagina caricata a richiesta NON sta in `index-*.js`.** Quasi tutte
  le pagine passano da `pezzo()`, quindi vivono in un file loro
  (`PaginaContatti-CBimpW7U.js`): cercare una frase nuova dentro il bundle
  principale non la trova mai, e l'attesa non finisce piu'. Si legge il
  nome del pezzo **dentro** l'indice servito e si cerca li'. Costato
  mezz'ora il 10/11/2026, a guardare un controllo che non poteva riuscire;
- **interrogare il sito con una `curl` nuda, ripetuta, lo fa rispondere
  403 «Vercel Security Checkpoint»**, e sembra un guasto della
  pubblicazione. E' la protezione automatica che prende per robot un
  client senza intestazioni da browser — a maggior ragione se chiede
  ogni dieci secondi dallo stesso indirizzo. Con lo `User-Agent` di un
  telefono la stessa richiesta torna **200**: chi usa l'app non vede
  niente. Se serve davvero un'attesa, si guarda lo stato della
  pubblicazione dalle API di Vercel, non si martella il sito.

**Pubblicare pianta le schede rimaste aperte (22/10/2026).** L'app è divisa in
pezzi caricati a richiesta, e ognuno ha il nome col codice del contenuto
(`index-BxhQZihE.js`): a ogni pubblicazione quel codice cambia e il file di
prima **sparisce dal server** — verificato, un nome della build precedente
risponde 404. Una scheda aperta tiene il file d'avvio vecchio, chiede un pezzo
che non c'è più, e resta sulla scritta di attesa per sempre. È il caso peggiore
per l'app intera, perché `Accesso.jsx` carica `App.jsx` proprio così: un file
d'avvio vecchio non apre più niente. `src/pezzo.js` sostituisce `lazy` in tutti
e 16 i punti e trasforma il fallimento in una ricarica (una ogni 30 secondi, e
l'errore si rilancia sempre).

**Per la diagnosi:** davanti a «non funziona niente» in una pagina, prima di
cercare nel codice chiedere **da quanto la scheda è aperta** e far provare un
ricarico forzato. Montare la pagina in jsdom serve a escluderla, ma non vede
questo guasto: vive nel browser di chi guarda.

**ESLint (dal 18/10/2026).** Configurato stretto in `eslint.config.js`: nessuna
regola di stile — quelle le decide chi scrive — solo le poche che prendono i
guasti veri di questo progetto.

**Dal 19/10/2026 guarda anche `supabase/functions/**/*.js`.** Prima
`supabase/functions/**` era ignorato in blocco: per i `.ts` va bene, li
controlla `deno check`, ma i `.js` di `_shared/` non li guardava **nessuno dei
due**, perché `deno check` non segnala una funzione inesistente in un file
JavaScript. È costato un 500 in produzione: togliendo da `email.js` un blocco
se n'è andata anche `bloccoRecesso`, che gli stava attaccato, e la conferma di
ricezione ha smesso di partire. `no-undef` lo prende in un secondo.

**Dal 19/10/2026 passano tutte e 44.** Le quattro che restavano rosse erano
due cose diverse. `crea-accesso` e `venditori-login` avevano errori di tipo veri
ma innocui a runtime (un `.message` su quello che un `catch` consegna, che non è
per forza un `Error`; un `Uint8Array` che per i tipi potrebbe poggiare su
memoria condivisa e che le funzioni di crittografia non accettano): corretti e
ripubblicati, il comportamento non cambia di una virgola.

**Il 19/10/2026 sono state cancellate le tre funzioni `temp-`** rimaste
pubblicate da agosto (`temp-check-webhooks`, `temp-seed-codici-woo`,
`temp-test-bundle-webhook`): erano già svuotate — rispondevano solo `410` — e
non le nominava nessuno, né nel repo né altrove. Adesso **44 pubblicate = 44 nel
repository**, nessuna orfana da nessuna delle due parti: è una cosa che vale la
pena ricontrollare ogni tanto, perché una funzione dimenticata online è una
porta aperta di cui nessuno ricorda il perché.

`fic-sync` e `invia-notifica-push` invece **non avevano niente che non andasse**:
importano pacchetti npm che su Supabase risolve la pubblicazione e che in locale
Deno non trovava. Ora `controlla-funzioni.sh` gira dentro `.controllo-deno/`
(esclusa da git), con `nodeModulesDir: auto`, così Deno se li scarica da solo e
il suo `node_modules` **non si mescola a quello di Vite** — due gestori nella
stessa cartella è un guaio che si paga più tardi.

Perché valeva la pena: un comando che risponde «4 da sistemare» a ogni giro
smette di essere letto, e il giorno in cui quei quattro diventano cinque nessuno
se ne accorge. Al primo giro ha trovato un
`nonRisoltiPerEtichetta` che non è mai esistito (schermata bianca in attesa del
giorno in cui il magazzino fosse andato a posto) e due `opacity` scritte nello
stesso stile. Gli avvisi che restano sono quasi tutti `no-unused-vars`: si
guardano, non fermano niente.

**Le prove (dal 18/10/2026).** Stanno in `prove/`, 101 file e 839 controlli. Montano i
componenti **veri** in jsdom e li toccano — premono il tasto del regolamento,
scrivono un codice fiscale corto, cliccano «Emetti la fattura» e guardano cosa
parte. Questo progetto non si rompe in compilazione: si rompe al montaggio e al
clic. Nessuna prova parla col database: `prove/preparazione.js` sostituisce
`fetch` prima di ognuna.

Non aggiungere altri strumenti di iniziativa (formattatori, librerie di
componenti, framework di stili): su un file da 84.000 righe un riformattone
cancella la storia di `git blame`, che è l'unico modo per capire perché un
calcolo è scritto così.

**Il banco visivo (23/10/2026): quello che jsdom non vede.** Le prove in
`prove/` montano i componenti ma **non fanno il layout**: «la scheda
sborda a destra di 46 px» o «il padding in fondo Safari lo ignora» non
li prende nessuna di loro, e il 23/10 il titolare ha fatto da tester per
quattro pubblicazioni di fila. `prove/banco/` monta la **Modal vera** in
un browser vero (Chromium headless, iPhone da 390 px) e la misura:
larghezza della scheda, scorrimento orizzontale, spazio sotto l'ultima
riga, pagina sotto bloccata. Si lancia a mano,
`PLAYWRIGHT_DIR=<cartella> sh prove/banco/finestra.sh`, e Playwright
**non sta nel progetto**: vive in una cartella a parte (istruzioni in
testa allo script), così `package.json` resta a 6 dipendenze. Prima di
toccare Modal, overlay, dock o qualunque cosa che si vede solo sul
telefono: **lanciarlo prima, non dopo**. Sulla versione guasta ha
misurato 26 px di sbordo e 46 px di scorrimento laterale; su quella
corretta 20 px di margine per lato, zero orizzontale, 170 px in fondo.

**Le edge function invece un controllo ce l'hanno, dal 18/10/2026.**
`supabase functions deploy` impacchetta e basta: non guarda i tipi e non si
accorge di una variabile che non esiste. È così che è finita in produzione una
funzione con dentro `dataIso is not defined`, scoperta dal titolare premendo il
tasto per emettere una fattura vera. `sh controlla-funzioni.sh` passa
`deno check` su tutte (o su una sola, se la si nomina) e va lanciato **prima**
di `supabase functions deploy`. Deno sta in `~/.deno/bin/deno`.

## 6. Convenzioni

- Italiano ovunque: nomi di variabili, funzioni, commenti, tabelle e colonne.
- Tabelle e colonne in `snake_case`, al plurale (`iscritti`, `corsi_date`).
- Commenti discorsivi che spiegano *perché*, non *cosa*. Mantenere questo registro.
- Date in UTC nel database, formattazione `it-IT` e fuso `Europe/Rome` solo in UI.
- Importi: verificare caso per caso prima di toccare calcoli di acconti, saldi,
  commissioni o inventario.

## 7. Cosa non fare mai

- Migrazioni, `UPDATE` o `DELETE` sul database di produzione senza conferma esplicita.
- Modificare la logica di commissioni, acconti/saldi o inventario senza mostrare
  prima il diff e l'impatto sui dati storici.
- Mettere segreti in variabili `VITE_*`: finiscono nel bundle pubblico.
- Spostare la generazione dei PDF lato server: è client-side per scelta.
  **Due eccezioni, dichiarate, e per la stessa ragione:** il modulo di
  iscrizione firmato (`supabase/functions/_shared/modulo-pdf.ts`) e la
  copia firmata del contratto master
  (`supabase/functions/_shared/contratto-master-pdf.ts`). Quei due PDF
  devono partire *allegati* a una mail che manda il server; se li facesse
  il telefono basterebbe che la pagina si chiuda un istante prima e la
  copia uscirebbe senza allegato, cioè senza la cosa per cui esiste.
- Riformattare o "sistemare" file non toccati dal task in corso.
- Aggiungere dipendenze per problemi che il codice esistente già risolve.

## 8. Come lavoriamo

- Modifiche strutturali: proposta breve → conferma → esecuzione.
- Database: sempre migrazione versionata in `supabase/migrations/`, mai modifiche
  a mano dalla dashboard.
- Su denaro, permessi o dati personali: chiedere, non indovinare.

## 9. Glossario

| Termine | Significato |
|---|---|
| **Master** | Formatrice che tiene il corso; ha obiettivi e commissioni proprie. |
| **Edizione** | Istanza concreta di un corso: sede + data + master. |
| **Leva** | Gruppo/turno di allievi associato a un corso. |
| **Kit corso** | Insieme di prodotti a magazzino consegnato all'allievo. |
| **Punti** | Unità alternativa all'euro per gli obiettivi di vendita. |
| **Origine vendita** | POS (diretta) vs WooCommerce (shop online). |
| **Modella** | Persona su cui gli allievi esercitano durante il corso. |
