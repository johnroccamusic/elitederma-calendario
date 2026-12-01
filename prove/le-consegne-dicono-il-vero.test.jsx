// LE CONSEGNE DICONO SEMPRE IL VERO (01/12/2026)
//
// Il titolare: «vedi se i dati di consegna delle email sono aggiornati e
// costruisci un sistema infallibile che dice sempre il vero su mail
// consegnate e non».
//
// Non lo erano: 93 avvisi di Resend di quel giorno erano in un cassetto
// (`email_eventi_orfani`) e nessuno li applicava — fra cui 8 RIMBALZI,
// cioè otto indirizzi morti che sarebbero rientrati nella campagna dopo.
// E 150 righe del 24/11 erano ferme su «spedita» da sette giorni: la
// prima controllata a mano su Resend risultava consegnata.
//
// La difesa sta nel DATABASE e non in una edge function: quel cassetto
// non si svuotava perché ad applicarlo era `crm_campagna_segna_inviate`,
// che la chiama solo `crm-campagna-invia` — in produzione ancora la v2
// del 31/10. Un meccanismo che dice il vero non può dipendere da quale
// versione di una funzione è pubblicata.
import { describe, it, expect } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { ElencoCampagne } from "../src/crm/ComponiMail.jsx";
import { monta, attendi } from "./aiuto.js";
import { rispondiCon } from "./preparazione.js";

const SQL = fs.readFileSync(path.join(process.cwd(),
  "supabase/migrations/20261201170000_le_consegne_dicono_il_vero.sql"), "utf8");

describe("gli avvisi messi da parte si applicano da soli", () => {
  it("c'è un trigger sulla tabella dei destinatari, non solo la funzione dell'invio", () => {
    expect(SQL).toContain("create trigger email_orfani_al_resend_id");
    expect(SQL).toContain("after update on public.crm_campagne_destinatari");
  });

  it("l'avviso si marca PRIMA di applicarlo, o il trigger rientra all'infinito", () => {
    // è il guasto che mi ha preso al primo giro: «stack depth limit
    // exceeded». `crm_campagna_applica_evento` scrive sulla stessa
    // tabella, quindi riscatta il trigger.
    const f = SQL.slice(SQL.indexOf("create or replace function public.email_orfani_dopo_gli_id"));
    const corpo = f.slice(0, f.indexOf("$$;"));
    const marca = corpo.indexOf("update email_eventi_orfani set applicato_il");
    const applica = corpo.indexOf("perform public.crm_campagna_applica_evento");
    expect(marca).toBeGreaterThan(0);
    expect(marca).toBeLessThan(applica);
  });

  it("e c'è la guardia di rientranza", () => {
    expect(SQL).toContain("app.orfani_in_corso");
  });
});

describe("un indirizzo impossibile non fa cadere cento mail", () => {
  it("si scartano PRIMA di scegliere il lotto", () => {
    const f = SQL.slice(SQL.indexOf("create or replace function public.crm_campagna_prendi_lotto"));
    const corpo = f.slice(0, f.indexOf("$$;"));
    const scarto = corpo.indexOf("not public.email_spedibile(email)");
    const scelta = corpo.indexOf("with scelti as");
    expect(scarto).toBeGreaterThan(0);
    expect(scarto).toBeLessThan(scelta);
  });

  it("«spedibile» vuol dire ASCII e forma giusta, non «la casella esiste»", () => {
    expect(SQL).toMatch(/email_spedibile[\s\S]*\[\^\\x20-\\x7E\]/);
  });

  it("e il lotto rifiutato per uno non condanna gli altri novantanove", () => {
    expect(SQL).toContain("rimessa in coda: il lotto era caduto per un altro indirizzo");
  });
});

describe("«non lo sappiamo» è un esito, e si legge", () => {
  it("la vista lo conta a parte dalle consegnate", () => {
    expect(SQL).toContain("as non_lo_sappiamo");
    expect(SQL).toMatch(/stato = 'inviata'[\s\S]*interval '1 hour'/);
  });

  it("l'elenco delle campagne lo mostra, separato dalle consegnate", async () => {
    rispondiCon({
      "rest/v1/crm_campagne": () => [{
        id: "c1", nome: "Campagna del 24/11", oggetto: "ciao", stato: "in_invio",
        totale_destinatari: 5291, creata_il: "2026-11-24T11:48:00Z", corpo_html: "<p>x</p>",
      }],
      "rest/v1/v_email_consegne": () => [{
        campagna_id: "c1", destinatari: 5291, consegnate: 41, aperte: 0, non_arrivate: 9,
        mai_partite: 0, in_coda: 5091, in_viaggio: 0, non_lo_sappiamo: 150,
      }],
    });
    const p = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi();
    const t = p.testo();
    expect(t).toContain("41 consegnate");
    expect(t).toContain("9 non arrivate");
    expect(t).toContain("150 senza esito");
    // e NON le chiama spedite, che è quello che faceva prima
    expect(t).not.toContain("150 spedite");
    await p.smonta();
  });

  it("senza righe in sospeso non compare nessuna pastiglia: una riga che c'è sempre si impara a saltare", async () => {
    rispondiCon({
      "rest/v1/crm_campagne": () => [{
        id: "c2", nome: "Tutta consegnata", oggetto: "x", stato: "inviata",
        totale_destinatari: 10, creata_il: "2026-11-24T11:48:00Z", corpo_html: "<p>x</p>",
      }],
      "rest/v1/v_email_consegne": () => [{
        campagna_id: "c2", destinatari: 10, consegnate: 10, aperte: 0, non_arrivate: 0,
        mai_partite: 0, in_coda: 0, in_viaggio: 0, non_lo_sappiamo: 0,
      }],
    });
    const p = await monta(<ElencoCampagne onApri={() => {}} onChiudi={() => {}} />);
    await attendi();
    expect(p.testo()).toContain("10 consegnate");
    expect(p.testo()).not.toContain("senza esito");
    await p.smonta();
  });
});
