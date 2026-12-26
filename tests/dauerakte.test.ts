/**
 * Dauerakte -- eine Belegart, die liegt (ADR 0011, Migration 20261226100000).
 *
 * Zusicherungen, deren Namen die Tests tragen:
 *   - Eine Dauerakte ohne Ende hat keine Aufbewahrungsfrist und steht nie
 *     in loeschfaellig.
 *   - Das Ende der Gueltigkeit setzt die Frist; ein zweites Setzen wird
 *     abgewiesen.
 *   - "Abgelegt" archiviert; danach ist die Faktentabelle fest bis auf
 *     gueltig_bis, und das Objekt ist fest.
 *   - Ein fremder Mandant sieht keine dauerakte_fakten; ein Mieter sieht
 *     keine Dauerakte.
 *   - Die Erkennung macht aus einer Versicherungsrechnung keine Dauerakte
 *     und aus einem Versicherungsschein keinen Schriftverkehr.
 *   - Die Objektsperre einer Dauerakte wird verlaengert, nie verkuerzt --
 *     in der Datenbank immer, gegen MinIO, wenn einer da ist (gemeldet,
 *     nicht uebersprungen).
 */

import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { belegEntfernen } from './hilfe/aufraeumen'
import { alsBenutzer, poolSchliessen, verbindungspool } from '../src/db'
import { archivstandLaden, einschraenken } from '../src/archiv'
import { objektsperrenSetzen } from '../src/archiv/objektsperre'
import { S3Ablage } from '../src/ablage-s3'
import { belegBezeichnung } from '../src/app/lib/anzeige'
import { dauerakteLaden, GueltigkeitAbgelehnt, gueltigkeitBeenden, merkmalSetzen, MerkmalAbgelehnt } from '../src/belege/dauerakte'
import { StempelAbgelehnt, stempelSetzen } from '../src/app/lib/postfach'
import { angabenNachtragen, nachtragNoetig, NachtragAbgelehnt } from '../src/belege/nachtragen'
import { dauerakteErkennen, dauerakteUebernehmen } from '../src/extraktion/dauerakte'
import { belegartErkennen } from '../src/lernen/belegart'
import { laufStarten, stempeln } from '../src/workflow/engine'

const MANDANT = '10000000-0000-0000-0000-000000000001'
const ANNA = '20000000-0000-0000-0000-000000000001' // Objektbearbeitung, Objekt 42
const BERND = '20000000-0000-0000-0000-000000000002' // Buchhaltung, mandantenweit: sieht alles, darf nicht bearbeiten
const DORIS = '20000000-0000-0000-0000-000000000004' // anderer Mandant
const ADMIN = '20000000-0000-0000-0000-000000000006'
const OBJEKT_42 = '50000000-0000-0000-0000-000000000042'
const ABLAGE_DA = '38000000-0000-0000-0000-000000000004'
const DEF_DAUERAKTE = '65000000-0000-0000-0000-000000000006'
const STUFE_ABLEGEN = '66000000-0000-0000-0000-000000000051'
const STEMPEL_ABGEL = '60000000-0000-0000-0000-000000000014'
const MERKMAL_DAUERAKTE = '39000000-0000-0000-0000-000000000001'
const PERSON_MEIKE = '85000000-0000-0000-0000-000000000001'

const belege: string[] = []

async function direkt<T>(frage: string, werte: unknown[] = []): Promise<T[]> {
  const c = await verbindungspool().connect()
  try {
    const { rows } = await c.query(frage, werte)
    return rows as T[]
  } finally {
    c.release()
  }
}

/** Eine Dauerakte in der Ablage "Dauerakten", mit Lauf und Originaldatei. */
async function dauerakte(titel: string | null = 'Teilungserklaerung vom 12.03.1987', gueltigBis: string | null = null) {
  const schluessel = `test/${randomUUID()}/original.pdf`
  const id = await alsBenutzer(ANNA, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `insert into dokument (mandant_id, objekt_id, belegart, eingangskanal, inhalt_hash, storage_praefix,
                             ampel_gesamt, seitenzahl, erfasst_von, status, ablage_id, ablage_quelle)
       values ($1, $2, 'dauerakte', 'upload', md5(random()::text), 'test/' || gen_random_uuid(), 'gruen', 1, $3,
               'laufend', $4, 'mensch')
       returning id`,
      [MANDANT, OBJEKT_42, ANNA, ABLAGE_DA],
    )
    const id = rows[0]!.id
    if (titel !== null) {
      await c.query('insert into dauerakte_fakten (dokument_id, titel, gueltig_von, gueltig_bis) values ($1, $2, $3::date, $4::date)', [
        id,
        titel,
        '1987-03-12',
        gueltigBis,
      ])
    }
    await c.query(
      `insert into dokument_datei (dokument_id, variante, storage_key, mime, groesse)
       values ($1, 'original', $2, 'application/pdf', 12)`,
      [id, schluessel],
    )
    const lauf = await laufStarten(c, id)
    if (lauf === null) throw new Error('kein Lauf')
    return id
  })
  belege.push(id)
  return { id, schluessel }
}

async function offeneAufgabe(dokumentId: string) {
  const [z] = await direkt<{ lauf_id: string; stufe_id: string; definition_id: string; zustaendigkeit: string | null }>(
    `select a.lauf_id, a.stufe_id, l.definition_id, a.zugewiesen_benutzer as zustaendigkeit
       from aufgabe a join dokument_lauf l on l.id = a.lauf_id
      where l.dokument_id = $1 and a.status = 'offen'`,
    [dokumentId],
  )
  return z ?? null
}

/** Anna stempelt "Abgelegt" -- der eine Stempel des einstufigen Ablaufs. */
async function ablegen(dokumentId: string) {
  const aufgabe = await offeneAufgabe(dokumentId)
  if (aufgabe === null) throw new Error('keine offene Aufgabe')
  return alsBenutzer(ANNA, (c) =>
    stempeln(c, {
      laufId: aufgabe.lauf_id,
      stufeId: aufgabe.stufe_id,
      benutzerId: ANNA,
      stempeltypId: STEMPEL_ABGEL,
      entscheidung: 'freigabe',
    }),
  )
}

afterEach(async () => {
  for (const id of belege.splice(0)) await belegEntfernen(id)
})

afterAll(poolSchliessen)

describe('Der Ablauf', () => {
  it('nimmt den einstufigen Hausstandard und legt die Aufgabe beim Objektverantwortlichen ab', async () => {
    const { id } = await dauerakte()
    const aufgabe = await offeneAufgabe(id)
    expect(aufgabe?.definition_id).toBe(DEF_DAUERAKTE)
    expect(aufgabe?.stufe_id).toBe(STUFE_ABLEGEN)
    // Keine Faelligkeit: Eine Dauerakte verliert kein Skonto.
    const [a] = await direkt<{ faellig_am: Date | null }>(
      'select a.faellig_am from aufgabe a join dokument_lauf l on l.id = a.lauf_id where l.dokument_id = $1',
      [id],
    )
    expect(a?.faellig_am).toBeNull()
  })

  it('"Abgelegt" archiviert -- ohne Ende der Gueltigkeit ohne Frist', async () => {
    const { id } = await dauerakte()
    const ergebnis = await ablegen(id)
    expect(ergebnis.laufAbgeschlossen).toBe(true)

    const stand = await alsBenutzer(ANNA, (c) => archivstandLaden(c, id))
    expect(stand?.archiviertAm).not.toBeNull()
    // "bis auf Weiteres" ist eine ehrliche Antwort, ein erfundenes Datum nicht.
    expect(stand?.aufbewahrungBis).toBeNull()
    expect(stand?.aufbewahrungsgrund).toMatch(/bis auf Weiteres/)
  })

  it('eine Dauerakte ohne Ende steht nie in loeschfaellig', async () => {
    const { id } = await dauerakte()
    await ablegen(id)
    const faellig = await direkt<{ dokument_id: string }>(
      "select dokument_id from dms.loeschfaellig('2099-12-31'::date, 100000)",
    )
    expect(faellig.some((z) => z.dokument_id === id)).toBe(false)
  })

  it('mit Ende der Gueltigkeit rechnet die Frist ab dessen Jahresende, nicht ab dem Eingang', async () => {
    const { id } = await dauerakte('Verwaltervertrag 2019', '2024-06-30')
    await ablegen(id)
    const stand = await alsBenutzer(ANNA, (c) => archivstandLaden(c, id))
    expect(stand?.aufbewahrungBis).toBe('2034-12-31')
  })
})

describe('Abgelegt ohne Titel', () => {
  it('wird abgewiesen -- nach dem Stempel bekaeme die Akte nie mehr einen Namen', async () => {
    const { id } = await dauerakte(null)
    const [a] = await direkt<{ id: string }>(
      'select a.id from aufgabe a join dokument_lauf l on l.id = a.lauf_id where l.dokument_id = $1 and a.status = $2',
      [id, 'offen'],
    )
    await expect(stempelSetzen(ANNA, { aufgabeId: a!.id, stempeltypId: STEMPEL_ABGEL })).rejects.toThrow(StempelAbgelehnt)
    expect((await alsBenutzer(ANNA, (c) => archivstandLaden(c, id)))?.archiviertAm ?? null).toBeNull()
    // Mit Titel geht es -- derselbe Weg, den die Oberflaeche nimmt.
    await angabenNachtragen(ANNA, id, { titel: 'Gemeinschaftsordnung' })
    await stempelSetzen(ANNA, { aufgabeId: a!.id, stempeltypId: STEMPEL_ABGEL })
    expect((await alsBenutzer(ANNA, (c) => archivstandLaden(c, id)))?.archiviertAm).not.toBeNull()
  })
})

describe('Nach der Archivierung', () => {
  it('setzt das Ende der Gueltigkeit die Frist -- einmal; ein zweites Setzen wird abgewiesen', async () => {
    const { id } = await dauerakte()
    await ablegen(id)

    // Der Nachfolger kommt: Die Akte endet. Das ist die eine erlaubte Aenderung.
    await alsBenutzer(ANNA, (c) =>
      c.query("update dauerakte_fakten set gueltig_bis = '2030-01-15' where dokument_id = $1", [id]),
    )
    const stand = await alsBenutzer(ANNA, (c) => archivstandLaden(c, id))
    expect(stand?.aufbewahrungBis).toBe('2040-12-31')

    // Ein zweites Mal gibt es nicht -- weder an den Fakten noch am Archiveintrag.
    await expect(
      alsBenutzer(ANNA, (c) => c.query("update dauerakte_fakten set gueltig_bis = '2031-01-15' where dokument_id = $1", [id])),
    ).rejects.toThrow(/archiviert und damit fest/)
    await expect(
      direkt("update archiv_eintrag set aufbewahrung_bis = '2050-12-31' where dokument_id = $1", [id]),
    ).rejects.toThrow(/Aufbewahrungsfrist steht fest/)
  })

  it('wer nur sieht, setzt kein Ende der Gueltigkeit -- und rueckdatiert wird nicht', async () => {
    const { id } = await dauerakte()
    await ablegen(id)
    // Bernd sieht die Akte (Buchhaltung, mandantenweit), seine Rolle hat aber
    // kein "bearbeiten". Saehe er die Zeile nicht, verschwaende das update
    // still; er sieht sie, also weist der Trigger ab.
    expect((await dauerakteLaden(BERND, id))?.titel).toBe('Teilungserklaerung vom 12.03.1987')
    await expect(
      alsBenutzer(BERND, (c) => c.query("update dauerakte_fakten set gueltig_bis = '2030-01-15' where dokument_id = $1", [id])),
    ).rejects.toThrow(/bearbeiten darf/)
    await expect(gueltigkeitBeenden(BERND, id, '2030-01-15')).rejects.toThrow(GueltigkeitAbgelehnt)
    // Anna darf -- aber nicht in die Vergangenheit: Das waere eine abgelaufene
    // Frist und damit sofortige Loeschbarkeit per Leserecht am Datum.
    await expect(gueltigkeitBeenden(ANNA, id, '1990-01-01')).rejects.toThrow(GueltigkeitAbgelehnt)
    expect((await alsBenutzer(ANNA, (c) => archivstandLaden(c, id)))?.aufbewahrungBis).toBeNull()
    // Der Weg ueber die Anwendung: einmal, und nur einmal.
    await gueltigkeitBeenden(ANNA, id, '2030-01-15')
    expect((await alsBenutzer(ANNA, (c) => archivstandLaden(c, id)))?.aufbewahrungBis).toBe('2040-12-31')
    await expect(gueltigkeitBeenden(ANNA, id, '2031-01-15')).rejects.toThrow(GueltigkeitAbgelehnt)
  })

  it('ein Loeschanspruch an einer Dauerakte ohne Ende wird eingetragen und wartet auf das Ende der Gueltigkeit', async () => {
    const { id } = await dauerakte('Mietvertrag Meier, Whg. 3')
    await ablegen(id)
    // Vorher brach das an loeschbar_ab not null -- genau am Mietvertrag, dem
    // Beleg, an dem ein Anspruch nach Art. 17 DSGVO kommt.
    const bis = await alsBenutzer(ANNA, (c) => einschraenken(c, id, 'Loeschantrag der betroffenen Person'))
    expect(bis).toBeNull()
    const [e] = await direkt<{ loeschbar_ab: string | null }>(
      "select to_char(loeschbar_ab, 'YYYY-MM-DD') as loeschbar_ab from einschraenkung where dokument_id = $1",
      [id],
    )
    expect(e?.loeschbar_ab).toBeNull()
    const kandidaten = await direkt<{ dokument_id: string }>('select dokument_id from dms.loeschkandidaten($1::date)', ['2099-12-31'])
    expect(kandidaten.some((z) => z.dokument_id === id)).toBe(false)

    // Eingeschraenkt heisst: fuer alle unsichtbar -- auch fuer Anna. Das Ende
    // der Gueltigkeit laesst sich an dieser Akte deshalb heute nicht mehr
    // eintragen; der Anspruch wartet. Ein Weg dafuer steht im ADR als offen.
    await expect(gueltigkeitBeenden(ANNA, id, '2030-06-30')).rejects.toThrow(GueltigkeitAbgelehnt)
  })

  it('ist die Faktentabelle sonst fest und das Objekt auch', async () => {
    const { id } = await dauerakte()
    await ablegen(id)
    await expect(
      alsBenutzer(ANNA, (c) => c.query("update dauerakte_fakten set titel = 'anders' where dokument_id = $1", [id])),
    ).rejects.toThrow(/archiviert und damit fest/)
    await expect(
      alsBenutzer(ANNA, (c) =>
        c.query('update dokument set objekt_id = null where id = $1', [id]),
      ),
    ).rejects.toThrow()
    // Die Berichtigung geht ueber Storno und Neuerfassung -- und die Kette "ersetzt" zeigt es.
    const { id: neu } = await dauerakte('Teilungserklaerung vom 12.03.1987, berichtigt')
    await alsBenutzer(ANNA, (c) =>
      c.query("insert into dokument_beziehung (von_dokument, zu_dokument, art) values ($1, $2, 'ersetzt')", [neu, id]),
    )
    const alt = await dauerakteLaden(ANNA, id)
    expect(alt?.nachfolger?.id).toBe(neu)
    const nachfolger = await dauerakteLaden(ANNA, neu)
    expect(nachfolger?.vorgaenger?.id).toBe(id)
  })
})

describe('Sichtbarkeit', () => {
  it('ein fremder Mandant sieht keine dauerakte_fakten', async () => {
    const { id } = await dauerakte()
    const fremd = await alsBenutzer(DORIS, (c) =>
      c.query('select titel from dauerakte_fakten where dokument_id = $1', [id]),
    )
    expect(fremd.rowCount).toBe(0)
    expect(await dauerakteLaden(DORIS, id)).toBeNull()
    const eigen = await dauerakteLaden(ANNA, id)
    expect(eigen?.titel).toBe('Teilungserklaerung vom 12.03.1987')
  })

  it('ein Mieter sieht keine Dauerakte', async () => {
    const { id } = await dauerakte()
    await ablegen(id)
    const sicht = await direkt<{ dokument_id: string }>('select dokument_id from dms.belege_fuer_mieter($1, $2)', [
      PERSON_MEIKE,
      OBJEKT_42,
    ])
    expect(sicht.some((z) => z.dokument_id === id)).toBe(false)
  })
})

describe('Die Erkennung', () => {
  const seite = (text: string) => [{ seite: 1, text }]

  it('macht aus einer Versicherungsrechnung keine Dauerakte', () => {
    const v = belegartErkennen(
      seite('Gebaeudeversicherung AG\nRechnung zum Versicherungsschein Nr. 4711\nRechnungsnummer RE-2026-77\nRechnungsdatum 01.02.2026\nBetrag 1.200,00 EUR'),
    )
    expect(v.belegart).toBe('rechnung')
  })

  it('macht aus einem Versicherungsschein keinen Schriftverkehr', () => {
    const v = belegartErkennen(
      seite('Gebaeudeversicherung AG\nVersicherungsschein\nPolice Nr. 4711\nVersicherungsbeginn 01.01.2026\nLaufzeit bis 31.12.2030\nVersicherungssumme 2.500.000 EUR'),
    )
    expect(v.belegart).toBe('dauerakte')
    expect(v.sicherheit).toBe('gruen')
  })

  it('erkennt eine Teilungserklaerung und einen Verwaltervertrag', () => {
    expect(belegartErkennen(seite('Teilungserklaerung\nUrkundenrolle Nr. 123/1987\nGemeinschaftsordnung')).belegart).toBe('dauerakte')
    expect(belegartErkennen(seite('Verwaltervertrag\nzwischen der WEG Musterstrasse 1 und der Hausverwaltung\nVertragsbeginn 01.01.2026\nLaufzeit 3 Jahre')).belegart).toBe('dauerakte')
  })

  it('liest Titel und Gueltigkeit mit Regeln -- und schreibt nur, was leer ist', async () => {
    const e = dauerakteErkennen(seite('Gebaeudeversicherung AG\nVersicherungsschein Nr. 4711\nVersicherungsbeginn 01.01.2026\nLaufzeit bis 31.12.2030'))
    expect(e.titel).toMatch(/Versicherungsschein/)
    expect(e.gueltigVon).toBe('2026-01-01')
    expect(e.gueltigBis).toBe('2030-12-31')

    const { id } = await dauerakte(null)
    const bericht = await alsBenutzer(ANNA, (c) =>
      dauerakteUebernehmen(c, id, seite('Gebaeudeversicherung AG\nVersicherungsschein Nr. 4711\nVersicherungsbeginn 01.01.2026\nLaufzeit bis 31.12.2030')),
    )
    expect(bericht.quelle).toBe('regel')
    expect(bericht.ampel).toBe('gruen')
    const akte = await dauerakteLaden(ANNA, id)
    expect(akte?.gueltigBis).toBe('2030-12-31')

    // Ohne Urkundenwort gibt es keinen Titel -- die erste Zeile waere die
    // Absenderfirma, und ein erfundener Titel schaltete den Menschen aus.
    const ohne = dauerakteErkennen(seite('Gebaeudeversicherung AG\nSeite 1 von 4\nSehr geehrte Damen und Herren'))
    expect(ohne.titel).toBeNull()
    const { id: namenlos } = await dauerakte(null)
    const leer = await alsBenutzer(ANNA, (c) => dauerakteUebernehmen(c, namenlos, seite('Gebaeudeversicherung AG\nSeite 1 von 4')))
    expect(leer.ampel).toBe('orange')
    expect(await dauerakteLaden(ANNA, namenlos)).toMatchObject({ titel: null })

    // Ein zweiter Lauf ueberschreibt nichts, was dasteht.
    await alsBenutzer(ANNA, (c) => dauerakteUebernehmen(c, id, seite('Versicherungsschein\nLaufzeit bis 31.12.2099')))
    expect((await dauerakteLaden(ANNA, id))?.gueltigBis).toBe('2030-12-31')
  })
})

describe('Nachtragen von Hand', () => {
  it('braucht Objekt und Titel -- und der Titel kommt aus dem Formular', async () => {
    const { id } = await dauerakte(null)
    expect(nachtragNoetig({ objektnummer: '42', kreditor: null, belegart: 'dauerakte', titel: null })).toBe(true)
    expect(nachtragNoetig({ objektnummer: '42', kreditor: null, belegart: 'dauerakte', titel: 'x' })).toBe(false)

    await expect(angabenNachtragen(ANNA, id, { gueltigBis: '2030-01-01' })).rejects.toThrow(NachtragAbgelehnt)
    await angabenNachtragen(ANNA, id, { titel: 'Energieausweis 2026', gueltigVon: '2026-03-01', gueltigBis: '2036-02-28' })
    const akte = await dauerakteLaden(ANNA, id)
    expect(akte?.titel).toBe('Energieausweis 2026')
    expect(akte?.gueltigBis).toBe('2036-02-28')
    expect(belegBezeichnung({ titel: akte?.titel })).toBe('Energieausweis 2026')
  })

  it('weist ein Ende vor dem Beginn ab', async () => {
    const { id } = await dauerakte(null)
    await expect(
      angabenNachtragen(ANNA, id, { titel: 'Mietvertrag', gueltigVon: '2026-03-01', gueltigBis: '2026-02-01' }),
    ).rejects.toThrow(/vor ihrem Beginn/)
  })
})

describe('Das Belegmerkmal "Dauerakte"', () => {
  it('heisst an einer Rechnung: gehoert zusaetzlich in die Akte -- gesetzt von Hand, und nur mit Recht', async () => {
    const rechnung = await alsBenutzer(ANNA, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `insert into dokument (mandant_id, objekt_id, belegart, eingangskanal, inhalt_hash, storage_praefix, ampel_gesamt, erfasst_von)
         values ($1, $2, 'rechnung', 'upload', md5(random()::text), 'test/' || gen_random_uuid(), 'gruen', $3) returning id`,
        [MANDANT, OBJEKT_42, ANNA],
      )
      return rows[0]!.id
    })
    belege.push(rechnung)

    await merkmalSetzen(ANNA, rechnung, MERKMAL_DAUERAKTE, true)
    const [m] = await direkt<{ quelle: string }>('select quelle from dokument_merkmal where dokument_id = $1', [rechnung])
    expect(m?.quelle).toBe('mensch')

    // Doris (anderer Mandant) sieht den Beleg nicht und kann nichts setzen.
    await expect(merkmalSetzen(DORIS, rechnung, MERKMAL_DAUERAKTE, false)).rejects.toThrow(MerkmalAbgelehnt)

    await merkmalSetzen(ADMIN, rechnung, MERKMAL_DAUERAKTE, false)
    expect(await direkt('select 1 from dokument_merkmal where dokument_id = $1', [rechnung])).toHaveLength(0)
  })
})

describe('Die Objektsperre', () => {
  it('bekommt ohne Frist die Vorgabefrist ab Archivierung und wird spaeter verlaengert, nie verkuerzt', async () => {
    const { id } = await dauerakte()
    await ablegen(id)

    const offen = await direkt<{ dokument_id: string; jahr: string }>(
      "select dokument_id, to_char(aufbewahrung_bis, 'YYYY') as jahr from dms.objektsperre_offen(500)",
    )
    const eintrag = offen.find((z) => z.dokument_id === id)
    // Die Frist am Eintrag ist null -- gesperrt wird trotzdem, fuer zehn Jahre ab Jahresende.
    expect(eintrag).toBeDefined()
    const jahr = new Date().getFullYear()
    expect(Number(eintrag!.jahr)).toBe(jahr + 10)

    await direkt('select dms.objektsperre_vermerken($1, $2::date, $3)', [id, `${jahr + 10}-12-31`, 'v1'])
    expect((await direkt<{ dokument_id: string }>('select dokument_id from dms.objektsperre_zu_verlaengern(500)')).some((z) => z.dokument_id === id)).toBe(false)

    // Das Ende der Gueltigkeit liegt weit nach der Sperre: Jetzt steht die Akte zum Verlaengern an.
    await alsBenutzer(ANNA, (c) => c.query(`update dauerakte_fakten set gueltig_bis = '${jahr + 5}-06-30' where dokument_id = $1`, [id]))
    const zu = await direkt<{ dokument_id: string; storage_fassung: string }>(
      'select dokument_id, storage_fassung from dms.objektsperre_zu_verlaengern(500)',
    )
    expect(zu.find((z) => z.dokument_id === id)?.storage_fassung).toBe('v1')

    const [v] = await direkt<{ objektsperre_verlaengern: boolean }>('select dms.objektsperre_verlaengern($1, $2::date)', [id, `${jahr + 15}-12-31`])
    expect(v?.objektsperre_verlaengern).toBe(true)
    expect((await alsBenutzer(ANNA, (c) => archivstandLaden(c, id)))?.objectLockBis).toBe(`${jahr + 15}-12-31`)

    // Verkuerzen gibt es nicht -- weder ueber die Funktion noch am Trigger vorbei.
    const [k] = await direkt<{ objektsperre_verlaengern: boolean }>('select dms.objektsperre_verlaengern($1, $2::date)', [id, `${jahr + 12}-12-31`])
    expect(k?.objektsperre_verlaengern).toBe(false)
    await expect(
      direkt(`update archiv_eintrag set storage_object_lock_bis = '${jahr + 12}-12-31' where dokument_id = $1`, [id]),
    ).rejects.toThrow(/nur verlaengern/)
  })

  describe('gegen den Speicher', () => {
    const ENDPUNKT = process.env['DMS_S3_ENDPUNKT'] ?? 'http://127.0.0.1:9000'
    const SCHLUESSEL = process.env['DMS_S3_SCHLUESSEL'] ?? 'dmsminio'
    const GEHEIMNIS = process.env['DMS_S3_GEHEIMNIS'] ?? 'dmsminio123'
    let gemeldet = false

    function oertlich(adresse: string): boolean {
      try {
        const h = new URL(adresse).hostname
        return h === 'localhost' || h === '127.0.0.1' || h === '::1'
      } catch {
        return false
      }
    }

    async function ablageHolen(): Promise<S3Ablage | null> {
      if (!oertlich(ENDPUNKT)) return null
      const klient = new S3Client({
        region: 'us-east-1',
        endpoint: ENDPUNKT,
        forcePathStyle: true,
        credentials: { accessKeyId: SCHLUESSEL, secretAccessKey: GEHEIMNIS },
      })
      const eimer = `dms-dauerakte-${randomUUID().slice(0, 8)}`
      try {
        await klient.send(new CreateBucketCommand({ Bucket: eimer, ObjectLockEnabledForBucket: true }))
        return new S3Ablage({ eimer, endpunkt: ENDPUNKT, zugriffsschluessel: SCHLUESSEL, geheimnis: GEHEIMNIS })
      } catch {
        return null
      }
    }

    afterAll(() => {
      if (gemeldet) {
        process.stdout.write(`\n  Hinweis: MinIO unter ${ENDPUNKT} nicht erreichbar -- das Verlaengern der Objektsperre wurde nur in der Datenbank geprueft.\n`)
      }
    })

    it(
      'verlaengert die Sperre der archivierten Fassung im Speicher',
      async () => {
        const s3 = await ablageHolen()
        if (s3 === null) {
          gemeldet = true
          return
        }
        const { id, schluessel } = await dauerakte()
        const original = Buffer.from('%PDF-1.4 Teilungserklaerung')
        await s3.schreiben(schluessel, original)
        await ablegen(id)

        const erst = await objektsperrenSetzen(s3)
        expect(erst.gesperrt).toBeGreaterThanOrEqual(1)
        const jahr = new Date().getFullYear()
        const stand1 = await alsBenutzer(ANNA, (c) => archivstandLaden(c, id))
        expect(stand1?.objectLockBis).toBe(`${jahr + 10}-12-31`)

        // Jemand schiebt eine andere Datei unter -- verlaengert wird trotzdem die archivierte Fassung.
        await s3.schreiben(schluessel, Buffer.from('%PDF-1.4 untergeschoben'))
        await alsBenutzer(ANNA, (c) => c.query(`update dauerakte_fakten set gueltig_bis = '${jahr + 5}-06-30' where dokument_id = $1`, [id]))

        const zweit = await objektsperrenSetzen(s3)
        expect(zweit.verlaengert).toBeGreaterThanOrEqual(1)
        expect(zweit.gescheitert).toBe(0)
        const stand2 = await alsBenutzer(ANNA, (c) => archivstandLaden(c, id))
        expect(stand2?.objectLockBis).toBe(`${jahr + 15}-12-31`)

        const [z] = await direkt<{ storage_fassung: string }>('select storage_fassung from archiv_eintrag where dokument_id = $1', [id])
        const sperre = await s3.sperrstand(schluessel, z?.storage_fassung)
        expect(sperre).not.toBeNull()
        expect((await s3.lesen(schluessel, z?.storage_fassung)).equals(original)).toBe(true)
      },
      60_000,
    )
  })
})
