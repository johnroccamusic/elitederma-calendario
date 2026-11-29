-- LA CONTABILITA' DELLA MASTER CONTA ANCHE LA MERCE (29/11/2026).
--
-- Il titolare: «la master Andrea Paura non e' riuscita a mettere pagato
-- nella scheda della contabilita' corso di un allievo», e poi: «sistema
-- la faccenda del totale inclusi i prodotti».
--
-- IL BUCO, misurato prima di toccare niente. Dal 25/11/2026 «quanto
-- questo allievo deve dare al corso» lo dice UNA funzione,
-- `daIncassareAlCorsoDi`: saldo + modelle + dermografo pagato col corso +
-- materiale prenotato. La decisione di quel giorno era del titolare, ed
-- era proprio questa: «la somma dovuta deve risultare nella contabilita'
-- della classe DOVE LA MASTER DEVE ESIGERE QUEI SOLDI, altrimenti si
-- rischia che non venga pagato il dermografo ma venga ugualmente
-- consegnato».
--
-- Le pagine dentro l'app sono state sistemate quel giorno. Questa, che e'
-- l'unica che la master ha davvero in mano, NO — perche' il conto lo fa
-- la stessa funzione, ma i campi del dermografo e del materiale da qui
-- non partivano. E' la trappola del 16/11/2026 scritta in jsonb: CHIAVE
-- ASSENTE = COLONNA NON CHIESTA. Non da' nessun errore — arriva
-- `undefined`, il conto lo legge come zero, e la pagina mostra con
-- sicurezza una cifra piu' bassa di quella vera.
--
-- Cosa costava, sulla classe che parte domani (PMU BASE ROMA del 30/11,
-- A.C.M. acceso, master ANDREA PAURA): GIUSEPPA PENNINO deve dare 390 di
-- saldo + 60 di modella + 650 di DERMOGRAFO «con il corso» + 60 di aghi
-- prenotati = 1.160 euro. La contabilita' della master diceva 450.
-- Settecentodieci euro che non si vedevano, e dentro c'e' una macchina
-- che il pacco porta in aula: esattamente il rischio che il titolare
-- aveva nominato il 25/11.
--
-- E C'ERA UN SECONDO EFFETTO, peggiore del numero sbagliato: a zero la
-- fascia di quella pagina NON SI PREME (chi la ha scritta ha deciso, ed
-- e' giusto, che segnare «incassato» una cifra che non esiste non vuol
-- dire niente). Quindi un allievo la cui unica cifra da incassare era il
-- dermografo o il materiale si presentava con «0,00», senza nessun tasto
-- e senza nessuna spiegazione: il tasto non e' che non funzionava, non
-- c'era, e la pagina non lo diceva.
--
-- QUELLO CHE QUESTA FUNZIONE CONTINUA A NON MANDARE, ed e' il patto di
-- questa pagina dal 17/09/2026: solo i campi che la pagina disegna. Qui
-- si aggiungono le dieci colonne che il conto e le due righe della
-- scheda leggono — e NON `dermografo_imponibile`, `dermografo_sconto` o
-- `dermografo_prezzo_listino`, che servono ai conti al netto e ai
-- margini: quelli restano all'ufficio.
--
-- Nessun dato toccato: questa funzione legge e basta.

create or replace function public.master_vista(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cd public.corsi_date%rowtype;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;

  select * into v_cd from public.corsi_date where token_master = p_token;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'corso_data', jsonb_build_object(
      'id', v_cd.id,
      'data_inizio', v_cd.data_inizio,
      'data_fine', v_cd.data_fine
    ),
    'corso', (select jsonb_build_object('nome', c.nome)
                from public.corsi c where c.id = v_cd.corso_id),
    'location', (select jsonb_build_object('nome', l.nome)
                   from public.location l where l.id = v_cd.location_id),
    'iscritti', coalesce((
      select jsonb_agg(riga order by riga->>'ts')
        from (
          select jsonb_build_object(
            'id', i.id,
            'ts', i.ts,
            'nome', i.nome,
            'cognome', i.cognome,
            'tutor', i.tutor,
            'telefono', i.telefono,
            'ricontattato', i.ricontattato,
            'note_ricontatto', i.note_ricontatto,
            'note', i.note,
            'incassato', i.incassato,
            'saldo_totale', i.saldo_totale,
            'saldo_metodo', i.saldo_metodo,
            'acconto_totale', i.acconto_totale,
            'acconto_pagato', i.acconto_pagato,
            'acconto_metodo', i.acconto_metodo,
            'acconto_interessi', i.acconto_interessi,
            'precorso_totale', i.precorso_totale,
            'precorso_pagato', i.precorso_pagato,
            'precorso_metodo', i.precorso_metodo,
            'precorso_interessi', i.precorso_interessi,
            'totale_pattuito', i.totale_pattuito,
            'quota_venditore', i.quota_venditore,
            'accordi_commerciali', i.accordi_commerciali,
            'pacchetto_kit', i.pacchetto_kit,
            'taglia_divisa', i.taglia_divisa,
            'richiede_modelle', i.richiede_modelle,
            'numero_modelle', i.numero_modelle,
            'prezzo_speciale_modelle', i.prezzo_speciale_modelle,
            -- la merce che si paga in aula: entra nel totale da incassare
            -- (`daIncassareAlCorsoDi`) e si legge voce per voce
            'dermografo', i.dermografo,
            'dermografo_scelta', i.dermografo_scelta,
            'dermografo_pagamento', i.dermografo_pagamento,
            'dermografo_totale', i.dermografo_totale,
            'dermografo_metodo', i.dermografo_metodo,
            'dermografo_consegna', i.dermografo_consegna,
            'dermografo_pagato', i.dermografo_pagato,
            'materiale_prenotato', i.materiale_prenotato,
            'materiale_metodo', i.materiale_metodo,
            'materiale_pagato', i.materiale_pagato,
            'file_iscrizione', i.file_iscrizione,
            'file_screen_acconto', i.file_screen_acconto,
            'file_screen_recap', i.file_screen_recap
          ) as riga
            from public.iscritti i
           where i.corso_data_id = v_cd.id
        ) righe
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.master_vista(text) is
  'Vista pubblica della classe per il link master: solo i campi mostrati dalla pagina, solo la classe del token. Dal 29/11/2026 porta anche dermografo e materiale prenotato, che entrano nel totale da incassare al corso; costi, imponibili e sconti restano fuori.';

-- ROLLBACK (torna alla forma del 05/09/2026: la contabilita' della master
-- smette di contare dermografo e materiale, quindi mostra di nuovo una
-- cifra piu' bassa del dovuto e la fascia torna inerte su chi deve solo
-- merce. Rimettere solo insieme al bundle di prima.)
--
-- Si rigenera eseguendo di nuovo la definizione che sta in
-- 20260905120000_link_master_con_token.sql.
