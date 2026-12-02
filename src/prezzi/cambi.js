// I CAMBI DEL GIORNO, PRESI DA SOLI. 02/12/2026.
//
// Il titolare: «i cambi rilevi ogni giorno quelli aggiornati».
//
// LA FONTE È LA BCE. I cambi di riferimento della Banca Centrale Europea
// sono quelli che una fattura in euro usa per legge, sono pubblici e non
// costano niente; `api.frankfurter.dev` li serve in JSON con la CORS
// aperta, quindi li chiede il BROWSER e non serve nessuna edge function
// da pubblicare — cioè questa cosa funziona dal momento in cui la pagina
// è online, senza aspettare un deploy.
//
// LA DATA DEL CAMBIO NON È «OGGI», ed è il punto da non sbagliare: la
// BCE pubblica nei giorni lavorativi, verso le 16. Di domenica il cambio
// più recente è quello di venerdì, e scrivere «oggi» su quel numero
// sarebbe una data falsa su un foglio che va a un fornitore. Quindi la
// data che si tiene è QUELLA CHE DICE LA FONTE, e il PDF la stampa.

export const INDIRIZZO_CAMBI = "https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,CNY";
export const FONTE_BCE = "BCE";
export const FONTE_MANO = "a mano";

/**
 * I cambi di oggi, o `null` se non si sono potuti leggere.
 *
 * NON LANCIA MAI e non scrive niente: un listino non deve fermarsi
 * perché un sito di cambi è giù. Chi chiama tiene quelli di prima e dice
 * di quando sono — un cambio vecchio dichiarato è molto meglio di un
 * cambio nuovo inventato.
 *
 * E si controlla che siano NUMERI POSITIVI: una risposta storta che
 * arrivasse come zero diventerebbe un prezzo di zero dollari, cioè
 * «ve lo regaliamo».
 */
export async function leggiCambiDelGiorno(fetchDaUsare = fetch) {
  try {
    const risposta = await fetchDaUsare(INDIRIZZO_CAMBI, { headers: { Accept: "application/json" } });
    if (!risposta?.ok) return null;
    const corpo = await risposta.json();
    const usd = Number(corpo?.rates?.USD);
    const cny = Number(corpo?.rates?.CNY);
    if (!(usd > 0) || !(cny > 0)) return null;
    return {
      usd, cny,
      // la data della FONTE, non quella di oggi
      data: dataItaliana(corpo?.date),
      fonte: FONTE_BCE,
      letto_il: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// «2026-12-02» come lo si legge qui: 02/12/2026. Una data che non si
// capisce si lascia com'è invece di inventarne una.
export function dataItaliana(iso) {
  const t = String(iso || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const [a, m, g] = t.split("-");
  return `${g}/${m}/${a}`;
}

/**
 * I cambi appena letti dicono qualcosa di nuovo?
 *
 * Si riscrive solo se cambia davvero qualcosa: salvare lo stesso numero
 * ogni volta che qualcuno apre la pagina riempie l'impostazione di
 * scritture identiche e fa sembrare «aggiornato oggi» un cambio che non
 * si muove da venerdì.
 */
export function cambiDiversi(vecchi, nuovi) {
  if (!nuovi) return false;
  const v = vecchi || {};
  return Number(v.usd) !== Number(nuovi.usd)
    || Number(v.cny) !== Number(nuovi.cny)
    || (v.data || null) !== (nuovi.data || null);
}

// UN CAMBIO SI SCRIVE CON QUATTRO DECIMALI, non con due: la BCE li dà
// così, e 7,23 al posto di 7,2306 su un listino di duecento prodotti è
// una differenza che si vede nel totale.
export function scriviCambio(valore) {
  if (!(Number(valore) > 0)) return "-";
  return Number(valore).toFixed(4).replace(".", ",");
}

/** Come si legge, in una riga, da dove viene un cambio e di quando è. */
export function frasesuiCambi(cambi) {
  const c = cambi || {};
  if (!(Number(c.usd) > 0) && !(Number(c.cny) > 0)) return null;
  const fonte = c.fonte === FONTE_BCE ? "cambio di riferimento BCE" : "cambio scritto a mano";
  return c.data ? `${fonte} del ${c.data}` : fonte;
}
