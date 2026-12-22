import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// LE SPESE SI LEGGONO TUTTE, NON LE PRIME MILLE (22/12/2026).
//
// `spese` era caricata con un select secco. PostgREST serve mille righe e
// tace: a 1.164 spese ne restavano fuori 164, per 75.821,16 €. Non dava
// nessun errore — mancavano e basta, da prima nota, IVA, bilanci di classe,
// analisi costi e Scadenzario passivo.
//
// Come si e' visto: lo Scadenzario rigenerava le occorrenze dei canoni
// ricorrenti la cui spesa stava fra le righe tagliate (Zannelli e MADDL di
// agosto). La spesa che le chiude esiste ed e' pagata, ma al browser non
// arrivava, quindi l'app ricreava la voce. Stefano le leggeva come
// pagamenti vecchi gia' fatti e non riusciva a eliminarli: giustamente,
// perche' non c'era niente da eliminare.
//
// Questa prova NON monta nessuna pagina, ed e' voluto: il difetto non sta
// in un componente — ognuno mostrava fedelmente le righe che gli
// arrivavano. Sta nel caricamento, e li' arrivano solo le guardie che
// rileggono il codice. E' la stessa famiglia del 19/11, del 28/11 e del
// 03/12.
const sorgente = fs.readFileSync(path.join(process.cwd(), "src/App.jsx"), "utf8");

function rigaDelCaricatore(tabella) {
  const riga = sorgente.split("\n").find((r) => r.trim().startsWith(`${tabella}: async () =>`));
  expect(riga, `non trovo il caricatore di "${tabella}" in src/App.jsx`).toBeTruthy();
  return riga;
}

describe("le spese si leggono tutte", () => {
  it("il caricatore passa da leggiTutte", () => {
    const riga = rigaDelCaricatore("spese");
    expect(riga, "spese torna a un select secco: oltre mille righe PostgREST tronca in silenzio").toContain("leggiTutte(");
  });

  it("e l'ordinamento è stabile, perché leggiTutte pagina con range()", () => {
    const riga = rigaDelCaricatore("spese");
    // senza un criterio unico in coda due righe pari escono in ordine
    // diverso a due letture diverse: la stessa spesa compare in due pagine
    // e un'altra in nessuna
    expect(riga.lastIndexOf('.order("id")'), "manca .order(\"id\") in coda all'ordinamento delle spese")
      .toBeGreaterThan(riga.indexOf('.order("data_documento"'));
  });

  it("le altre tabelle che superano le mille righe lo fanno già", () => {
    // non e' un elenco di tutte le tabelle: sono quelle che oggi stanno
    // sopra quota mille, e che quindi il troncamento riguarda davvero
    for (const tabella of ["iscritti", "corsi_date", "fatture_ricevute_fic", "documento_fornitore"]) {
      expect(rigaDelCaricatore(tabella), `${tabella} non passa da leggiTutte`).toContain("leggiTutte(");
    }
  });
});
