/**
 * Tests der Workflow-Engine.
 *
 * Geprüft wird, was das Konzept an Verhalten zusichert: der Beleg wandert
 * ohne Zielangabe weiter, ein paralleler Block wartet auf beide Zweige, eine
 * Verzweigung wählt, eine Betragsgrenze lässt eine Stufe entfallen, und vor
 * der Zahlung fehlt kein Pflichtstempel.
 *
 * Jeder Test baut seinen Ablauf im Rollback selbst auf — so steht die
 * geprüfte Struktur im Test und nicht verstreut im Seed.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { VERBINDUNGSOPTIONEN } from '../src/db'
import { Client } from 'pg'
import {
  fehlendePflichtstempel,
  kontextLaden,
  laufStarten,
  stempeln,
} from '../src/workflow/engine'
import { baumLaden, simulieren } from '../src/workflow/baum'

const MANDANT = '10000000-0000-0000-0000-000000000001'
const ANNA = '20000000-0000-0000-0000-000000000001'
const EVA = '20000000-0000-0000-0000-000000000005'
const ADMIN = '20000000-0000-0000-0000-000000000006'
const ROLLE_OBJEKTBEARBEITUNG = '90000000-0000-0000-0000-000000000001'
const ROLLE_ADMINISTRATION = '90000000-0000-0000-0000-000000000004'
const OBJEKT_42 = '50000000-0000-0000-0000-000000000042'
const KREDITOR = '55000000-0000-0000-0000-000000000001'
const D1 = '70000000-0000-0000-0000-000000000001'
const DEFINITION_SEED = '65000000-0000-0000-0000-000000000001'

let client: Client

beforeAll(async () => {
  client = new Client(VERBINDUNGSOPTIONEN)
  await client.connect()
})

afterAll(async () => {
  await client.end()
})

async function alsAnna<T>(aktion: (c: Client) => Promise<T>): Promise<T> {
  await client.query('begin')
  try {
    await client.query('set local role dms_app')
    await client.query('select set_config($1, $2, true)', ['app.benutzer_id', ANNA])
    return await aktion(client)
  } finally {
    await client.query('rollback')
  }
}

/** Legt einen Beleg ohne Lauf an. */
async function belegAnlegen(c: Client, brutto: number | null): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `insert into dokument (mandant_id, objekt_id, belegart, eingangskanal,
                           inhalt_hash, storage_praefix)
     values ($1, $2, 'rechnung', 'mail', md5(random()::text), 'test/' || gen_random_uuid())
     returning id`,
    [MANDANT, OBJEKT_42],
  )
  const id = rows[0].id
  if (brutto !== null) {
    await c.query(
      `insert into rechnung_fakten (dokument_id, kreditor_id, rechnungsnummer,
                                    rechnungsdatum, netto, steuer, brutto)
       values ($1, $2, 'RE-TEST', current_date, $3, 0, $3)`,
      [id, KREDITOR, brutto],
    )
  }
  return id
}

/** Legt eine eigene Definition mit Stufen an und gibt deren Kennungen zurück. */
/**
 * Fuehrt `aktion` kurz als Eva aus.
 *
 * Prozessdefinitionen, Stufen und Knoten anzulegen verlangt seit
 * 20260909100000 das Recht `prozess_konfigurieren` -- Anna hat es nicht,
 * und das ist richtig so: Wer den Ablauf aendert, aendert, wer entscheiden
 * darf. Vorher lief das Anlegen hier durch eine Policy, die nichts pruefte.
 *
 * Der Wechsel gilt nur bis zum Ende der Transaktion (`set_config` mit
 * `true`) und wird danach zurueckgenommen -- die Tests selbst arbeiten
 * weiter als Anna, denn das ist die Fachlichkeit, die sie pruefen.
 */
async function konfigurierend<T>(c: Client, aktion: () => Promise<T>): Promise<T> {
  await c.query('select set_config($1, $2, true)', ['app.benutzer_id', EVA])
  try {
    return await aktion()
  } finally {
    await c.query('select set_config($1, $2, true)', ['app.benutzer_id', ANNA])
  }
}

async function definitionAnlegen(
  c: Client,
  stufen: Array<{
    bezeichnung: string
    betragVon?: number | null
    pflicht?: boolean
    typ?: string
    systemaktion?: unknown
  }>,
): Promise<{ definitionId: string; stufenIds: string[] }> {
  return konfigurierend(c, async () => {
  const { rows: d } = await c.query<{ id: string }>(
    // Die naechste freie Fassung, nicht eine feste: Andere Testdateien lassen
    // abgeloeste Fassungen stehen (append-only Ereignisse), und eine feste 99
    // kollidierte nach genug Laeufen mit einer davon.
    `insert into prozessdefinition (mandant_id, belegart, version, status, aktiv_ab)
     values ($1, 'rechnung',
             (select coalesce(max(version), 0) + 1 from prozessdefinition
               where mandant_id = $1 and belegart = 'rechnung'),
             'entwurf', now()) returning id`,
    [MANDANT],
  )
  const definitionId = d[0].id

  const stufenIds: string[] = []
  for (const [i, s] of stufen.entries()) {
    const { rows } = await c.query<{ id: string }>(
      `insert into prozessstufe (definition_id, reihenfolge, stufentyp, bezeichnung,
                                 zustaendigkeit_typ, betrag_von, pflicht, systemaktion)
       values ($1, $2, $3, $4, $7, $5, $6, $8)
       returning id`,
      [definitionId, i + 1, s.typ ?? 'sachlich', s.bezeichnung, s.betragVon ?? null,
       s.pflicht ?? true, s.typ === 'systemaktion' ? 'system' : 'objektverantwortlich',
       s.systemaktion === undefined ? null : JSON.stringify(s.systemaktion)],
    )
    stufenIds.push(rows[0].id)
    // Jede menschliche Stufe bietet je Entscheidung einen eigenen Probe-
    // Stempeltyp an: Seit ADR 0013 verlangt die Datenbank an jedem
    // menschlichen Ereignis einen Typ, der an der Stufe zur Wahl steht, und
    // ein Stempelrecht dafuer. Objektbearbeitung (Anna, Objekt 42) und
    // Administration bekommen es -- die Tests pruefen die Engine, nicht die
    // Rechte (dafuer gibt es stempelrechte.test.ts).
    if (s.typ !== 'systemaktion') {
      for (const entscheidung of ['freigabe', 'ablehnung', 'klaerung', 'rueckgabe']) {
        const { rows: t } = await c.query<{ id: string }>(
          `insert into stempeltyp (mandant_id, name, kurzcode, entscheidung, farbe)
           values ($1, $2, $3, $4, '#336699') returning id`,
          [MANDANT, `Probe ${entscheidung} ${i + 1}`, `P${i + 1}${entscheidung.slice(0, 2)}${Math.random().toString(36).slice(2, 6)}`, entscheidung],
        )
        await c.query('insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id) values ($1, $2)', [rows[0].id, t[0].id])
        for (const rolle of [ROLLE_OBJEKTBEARBEITUNG, ROLLE_ADMINISTRATION]) {
          await c.query('insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [t[0].id, rolle])
        }
      }
    }
  }
  return { definitionId, stufenIds }
  })
}

/**
 * Setzt den Status einer Definition -- ebenfalls Konfiguration.
 *
 * Stand vorher als blankes `update` in den Tests und lief als Anna. Seit
 * 20260909100000 hat sie das Recht nicht mehr, und ein `update` ohne Recht
 * meldet **Erfolg mit null Zeilen** -- die Definition blieb im Entwurf, die
 * Engine nahm die des Seeds, und der Test scheiterte drei Schritte spaeter
 * mit "Stufe gehoert nicht zu diesem Ablauf". Genau die Falle, gegen die es
 * `mussGewirktHaben` gibt.
 */
async function statusSetzen(c: Client, definitionId: string, status: string): Promise<void> {
  await konfigurierend(c, async () => {
    const ergebnis = await c.query('update prozessdefinition set status = $2 where id = $1', [
      definitionId,
      status,
    ])
    if (ergebnis.rowCount === 0) {
      throw new Error(`Status nicht gesetzt -- ${definitionId} war nicht aenderbar.`)
    }
  })
}

async function knotenAnlegen(
  c: Client,
  definitionId: string,
  elternId: string | null,
  reihenfolge: number,
  knotentyp: string,
  stufeId?: string,
  bedingung?: unknown,
): Promise<string> {
  return konfigurierend(c, async () => {
    const { rows } = await c.query<{ id: string }>(
      `insert into prozessknoten (definition_id, eltern_id, reihenfolge, knotentyp,
                                  stufe_id, bedingung)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [definitionId, elternId, reihenfolge, knotentyp, stufeId ?? null,
       bedingung === undefined ? null : JSON.stringify(bedingung)],
    )
    return rows[0].id
  })
}

async function offeneAufgaben(c: Client, laufId: string): Promise<string[]> {
  const { rows } = await c.query<{ bezeichnung: string }>(
    `select s.bezeichnung from aufgabe a join prozessstufe s on s.id = a.stufe_id
      where a.lauf_id = $1 and a.status = 'offen' order by s.reihenfolge`,
    [laufId],
  )
  return rows.map((r) => r.bezeichnung)
}

describe('Kontext', () => {
  it('liest die Werte des Belegs fuer Bedingungen zusammen', async () => {
    const kontext = await alsAnna((c) => kontextLaden(c as never, D1))
    expect(kontext['brutto']).toBe(1240)
    expect(kontext['belegart']).toBe('rechnung')
    expect(kontext['ordnungsgruppe.kurzcode']).toBe('BK')
    expect(kontext['kreditor.name']).toBe('Musterreinigung GmbH')
  })
})

describe('Lauf', () => {
  it('startet mit der ersten Stufe und weist sie dem Objektverantwortlichen zu', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const { rows } = await c.query<{ zugewiesen_benutzer: string; bezeichnung: string }>(
        `select a.zugewiesen_benutzer, s.bezeichnung
           from aufgabe a join prozessstufe s on s.id = a.stufe_id
          where a.lauf_id = $1`,
        [lauf?.laufId],
      )
      return rows
    })
    expect(ergebnis).toHaveLength(1)
    expect(ergebnis[0].bezeichnung).toBe('Sachliche Pruefung')
    expect(ergebnis[0].zugewiesen_benutzer).toBe(ANNA)
  })

  it('ruecktdurch die Kette, ohne dass der Stempel ein Ziel nennt', async () => {
    const verlauf = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const laufId = lauf!.laufId
      const schritte: string[][] = [await offeneAufgaben(c, laufId)]

      // Fuenf Stufen: sachlich, rechnerisch, Freigabe, Kontierung, Zahlung --
      // durch alle stempelt der Admin, der jedes Stempelrecht des Hauses hat
      // (ADR 0013: Anna duerfte an der Buchhaltungsstufe nicht).
      await c.query('select set_config($1, $2, true)', ['app.benutzer_id', ADMIN])
      for (let i = 0; i < 6; i++) {
        const offen = await c.query<{ stufe_id: string }>(
          `select stufe_id from aufgabe where lauf_id = $1 and status = 'offen' limit 1`,
          [laufId],
        )
        if (offen.rows.length === 0) break
        await stempeln(c as never, {
          laufId,
          stufeId: offen.rows[0].stufe_id,
          benutzerId: ADMIN,
          entscheidung: 'freigabe',
        })
        schritte.push(await offeneAufgaben(c, laufId))
      }

      const { rows: status } = await c.query<{ status: string }>(
        'select status from dokument_lauf where id = $1',
        [laufId],
      )
      return { schritte, status: status[0].status }
    })

    expect(verlauf.schritte[0]).toEqual(['Sachliche Pruefung'])
    expect(verlauf.schritte[1]).toEqual(['Rechnerische Pruefung'])
    expect(verlauf.schritte[2]).toEqual(['Freigabe Geschaeftsleitung'])
    expect(verlauf.schritte[3]).toEqual(['Kontierung'])
    expect(verlauf.schritte[4]).toEqual(['Zahlungsuebergabe'])
    expect(verlauf.schritte[5]).toEqual([])
    expect(verlauf.status).toBe('abgeschlossen')
  })

  it('schreibt zu jedem Schritt ein Stempelereignis', async () => {
    const anzahl = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const offen = await c.query<{ stufe_id: string }>(
        `select stufe_id from aufgabe where lauf_id = $1`,
        [lauf!.laufId],
      )
      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: offen.rows[0].stufe_id,
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })
      const { rowCount } = await c.query('select 1 from stempel_ereignis where lauf_id = $1', [
        lauf!.laufId,
      ])
      return rowCount
    })
    expect(anzahl).toBe(1)
  })

  it('beendet den Lauf bei Ablehnung und setzt den Beleg auf abgelehnt', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const offen = await c.query<{ stufe_id: string }>(
        `select stufe_id from aufgabe where lauf_id = $1`,
        [lauf!.laufId],
      )
      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: offen.rows[0].stufe_id,
        benutzerId: ANNA,
        entscheidung: 'ablehnung',
        kommentar: 'Leistung nicht erbracht',
      })
      const { rows } = await c.query<{ lauf: string; beleg: string }>(
        `select l.status as lauf, d.status as beleg
           from dokument_lauf l join dokument d on d.id = l.dokument_id
          where l.id = $1`,
        [lauf!.laufId],
      )
      return rows[0]
    })
    expect(ergebnis.lauf).toBe('abgeschlossen')
    expect(ergebnis.beleg).toBe('abgelehnt')
  })

  it('haelt bei Klaerung an, ohne die Aufgabe zu schliessen', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const offen = await c.query<{ stufe_id: string }>(
        `select stufe_id from aufgabe where lauf_id = $1`,
        [lauf!.laufId],
      )
      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: offen.rows[0].stufe_id,
        benutzerId: ANNA,
        entscheidung: 'klaerung',
        kommentar: 'Rueckfrage beim Lieferanten',
      })
      const { rows } = await c.query<{ status: string; offene: string }>(
        `select l.status,
                (select count(*) from aufgabe a
                  where a.lauf_id = l.id and a.status = 'offen') as offene
           from dokument_lauf l where l.id = $1`,
        [lauf!.laufId],
      )
      return rows[0]
    })
    expect(ergebnis.status).toBe('klaerung')
    expect(Number(ergebnis.offene)).toBe(1)
  })

  it('kommt aus der Klaerung wieder heraus -- mit dem naechsten Stempel', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const offen = await c.query<{ stufe_id: string }>('select stufe_id from aufgabe where lauf_id = $1', [lauf!.laufId])
      const stufe = offen.rows[0]!.stufe_id
      await stempeln(c as never, { laufId: lauf!.laufId, stufeId: stufe, benutzerId: ANNA, entscheidung: 'klaerung', kommentar: 'Rueckfrage' })
      await c.query(
        `insert into klaerung (dokument_id, grund, kommentar, eroeffnet_von, verantwortlich_benutzer, stufe_beim_eintritt, wiedervorlage_am)
         values ($1, 'Rueckfrage', 'Rueckfrage', $2, $2, $3, current_date + 3)`,
        [beleg, ANNA, stufe],
      )
      await stempeln(c as never, { laufId: lauf!.laufId, stufeId: stufe, benutzerId: ANNA, entscheidung: 'freigabe', kommentar: 'Lieferant hat bestaetigt' })
      const { rows } = await c.query<{ status: string; offene_klaerungen: string; ergebnis: string | null }>(
        `select l.status,
                (select count(*) from klaerung k where k.dokument_id = l.dokument_id and k.erledigt_am is null) as offene_klaerungen,
                (select k.ergebnis from klaerung k where k.dokument_id = l.dokument_id limit 1) as ergebnis
           from dokument_lauf l where l.id = $1`,
        [lauf!.laufId],
      )
      return rows[0]!
    })
    expect(ergebnis.status).toBe('laufend')
    expect(Number(ergebnis.offene_klaerungen)).toBe(0)
    expect(ergebnis.ergebnis).toBe('Lieferant hat bestaetigt')
  })
})

describe('Betragsgrenze', () => {
  it('laesst eine Stufe entfallen, statt sie stillschweigend zu ueberspringen', async () => {
    const aufgaben = await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Freigabe GL', betragVon: 5000 },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      await knotenAnlegen(c, definitionId, wurzel, 0, 'stufe', stufenIds[0])
      await knotenAnlegen(c, definitionId, wurzel, 1, 'stufe', stufenIds[1])
      await statusSetzen(c, definitionId, 'aktiv')
      await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

      const beleg = await belegAnlegen(c, 1200)
      const lauf = await laufStarten(c as never, beleg)
      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: stufenIds[0],
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })

      const { rows } = await c.query<{ bezeichnung: string; status: string }>(
        `select s.bezeichnung, a.status from aufgabe a
           join prozessstufe s on s.id = a.stufe_id
          where a.lauf_id = $1 order by s.reihenfolge`,
        [lauf!.laufId],
      )
      return rows
    })

    expect(aufgaben).toEqual([
      { bezeichnung: 'Sachlich', status: 'erledigt' },
      // Sichtbar entfallen, nicht unsichtbar uebersprungen.
      { bezeichnung: 'Freigabe GL', status: 'entfallen' },
    ])
  })
})

describe('Paralleler Block', () => {
  it('oeffnet beide Stufen gleichzeitig und wartet auf die zweite', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Rechnerisch' },
        { bezeichnung: 'Freigabe' },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      const parallel = await knotenAnlegen(c, definitionId, wurzel, 0, 'gleichzeitig')
      await knotenAnlegen(c, definitionId, parallel, 0, 'stufe', stufenIds[0])
      await knotenAnlegen(c, definitionId, parallel, 1, 'stufe', stufenIds[1])
      await knotenAnlegen(c, definitionId, wurzel, 1, 'stufe', stufenIds[2])
      await statusSetzen(c, definitionId, 'aktiv')
      await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      const zuBeginn = await offeneAufgaben(c, lauf!.laufId)

      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: stufenIds[0],
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })
      const nachEinem = await offeneAufgaben(c, lauf!.laufId)

      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: stufenIds[1],
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })
      const nachBeiden = await offeneAufgaben(c, lauf!.laufId)

      return { zuBeginn, nachEinem, nachBeiden }
    })

    expect(ergebnis.zuBeginn).toEqual(['Sachlich', 'Rechnerisch'])
    // Der Block ist noch nicht durch -- die Freigabe darf nicht aufgehen.
    expect(ergebnis.nachEinem).toEqual(['Rechnerisch'])
    expect(ergebnis.nachBeiden).toEqual(['Freigabe'])
  })
})

describe('Verzweigung', () => {
  async function laufMitVerzweigung(c: Client, brutto: number) {
    const { definitionId, stufenIds } = await definitionAnlegen(c, [
      { bezeichnung: 'Sachlich' },
      { bezeichnung: 'Freigabe GL' },
      { bezeichnung: 'Freigabe Objekt' },
    ])
    const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
    await knotenAnlegen(c, definitionId, wurzel, 0, 'stufe', stufenIds[0])
    const zweig = await knotenAnlegen(c, definitionId, wurzel, 1, 'verzweigung', undefined, {
      feld: 'brutto',
      op: '>',
      wert: 5000,
    })
    await knotenAnlegen(c, definitionId, zweig, 0, 'stufe', stufenIds[1])
    await knotenAnlegen(c, definitionId, zweig, 1, 'stufe', stufenIds[2])
    await statusSetzen(c, definitionId, 'aktiv')
    await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

    const beleg = await belegAnlegen(c, brutto)
    const lauf = await laufStarten(c as never, beleg)
    await stempeln(c as never, {
      laufId: lauf!.laufId,
      stufeId: stufenIds[0],
      benutzerId: ANNA,
      entscheidung: 'freigabe',
    })
    return offeneAufgaben(c, lauf!.laufId)
  }

  it('nimmt den Dann-Zweig, wenn die Bedingung zutrifft', async () => {
    expect(await alsAnna((c) => laufMitVerzweigung(c, 6000))).toEqual(['Freigabe GL'])
  })

  it('nimmt den Sonst-Zweig, wenn sie nicht zutrifft', async () => {
    expect(await alsAnna((c) => laufMitVerzweigung(c, 900))).toEqual(['Freigabe Objekt'])
  })
})

describe('Systemaktion', () => {
  const TECHNIK = { vorlage: 'technikmeldung', empfaenger: 'adresse', adresse: 'technik@example.invalid' }

  /** Kette: sachlich -> Systemaktion -> rechnerisch, verkettet, aktiv. */
  async function kette(c: Client, aktion: unknown) {
    const { definitionId, stufenIds } = await definitionAnlegen(c, [
      { bezeichnung: 'Sachlich' },
      { bezeichnung: 'Meldung an die Technik', typ: 'systemaktion', systemaktion: aktion },
      { bezeichnung: 'Rechnerisch', typ: 'rechnerisch' },
    ])
    const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
    for (const [i, id] of stufenIds.entries()) await knotenAnlegen(c, definitionId, wurzel, i, 'stufe', id)
    await statusSetzen(c, definitionId, 'aktiv')
    return { definitionId, stufenIds }
  }

  it('fuehrt die Aktion beim Erreichen aus und rueckt selbst weiter', async () => {
    await alsAnna(async (c) => {
      const { stufenIds } = await kette(c, TECHNIK)
      const beleg = await belegAnlegen(c, 500)
      const lauf = (await laufStarten(c as never, beleg))!
      expect(await offeneAufgaben(c, lauf.laufId)).toEqual(['Sachlich'])

      const ergebnis = await stempeln(c as never, {
        laufId: lauf.laufId,
        stufeId: stufenIds[0]!,
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })
      // Die Systemaktion ist durch, ohne dass jemand sie stempelte; offen ist die dritte.
      expect(ergebnis.neueAufgaben).toHaveLength(1)
      expect(await offeneAufgaben(c, lauf.laufId)).toEqual(['Rechnerisch'])

      const { rows } = await c.query<{ anlass: string; empfaenger: string; betreff: string }>(
        'select anlass, empfaenger, betreff from ausgang where dokument_id = $1',
        [beleg],
      )
      expect(rows).toHaveLength(1)
      expect(rows[0]!.empfaenger).toBe('technik@example.invalid')
      expect(rows[0]!.anlass).toMatch(/Meldung an die Technik/)
      expect(rows[0]!.betreff).toMatch(/RE-TEST/)

      // Kein Ereignis in der Stempelkette fuer die Maschine.
      const { rows: ereignisse } = await c.query<{ n: string }>(
        'select count(*)::text as n from stempel_ereignis where lauf_id = $1',
        [lauf.laufId],
      )
      expect(Number(ereignisse[0]!.n)).toBe(1)
    })
  })

  it('haelt den Lauf nicht an, wenn kein Empfaenger auffindbar ist -- meldet in den Fehlerkorb', async () => {
    await alsAnna(async (c) => {
      const { stufenIds } = await kette(c, { vorlage: 'technikmeldung', empfaenger: 'objektverantwortlich' })
      const beleg = await belegAnlegen(c, 500)
      // Ohne Objekt gibt es keine Objektverantwortliche.
      await c.query('update dokument set objekt_id = null where id = $1', [beleg])
      const lauf = (await laufStarten(c as never, beleg))!
      // Ohne Objekt reicht Annas Zuweisung (nur Objekt 42) nicht -- der Admin
      // stempelt, der mandantenweit darf.
      await c.query('select set_config($1, $2, true)', ['app.benutzer_id', ADMIN])
      await stempeln(c as never, { laufId: lauf.laufId, stufeId: stufenIds[0]!, benutzerId: ADMIN, entscheidung: 'freigabe' })
      await c.query('select set_config($1, $2, true)', ['app.benutzer_id', ANNA])

      expect(await offeneAufgaben(c, lauf.laufId)).toEqual(['Rechnerisch'])
      const { rows } = await c.query<{ n: string }>('select count(*)::text as n from ausgang where dokument_id = $1', [beleg])
      expect(Number(rows[0]!.n)).toBe(0)
      const { rows: fehler } = await c.query<{ grund: string }>(
        'select grund from verarbeitungsfehler where dokument_id = $1 and erledigt_am is null',
        [beleg],
      )
      expect(fehler).toHaveLength(1)
      expect(fehler[0]!.grund).toMatch(/kein Objektverantwortlicher/)
    })
  })

  it('schreibt an den Kreditor des Belegs, wenn er eine Adresse hat', async () => {
    await alsAnna(async (c) => {
      const { stufenIds } = await kette(c, { vorlage: 'abtretung', empfaenger: 'kreditor' })
      // Die Adresse ist Stammdatum -- gesetzt von jemandem, der es darf.
      await konfigurierend(c, () => c.query('update kreditor set email = $2 where id = $1', [KREDITOR, 'firma@example.invalid']))
      const beleg = await belegAnlegen(c, 500)
      const lauf = (await laufStarten(c as never, beleg))!
      await stempeln(c as never, { laufId: lauf.laufId, stufeId: stufenIds[0]!, benutzerId: ANNA, entscheidung: 'freigabe' })
      const { rows } = await c.query<{ empfaenger: string; text: string }>('select empfaenger, text from ausgang where dokument_id = $1', [beleg])
      expect(rows).toHaveLength(1)
      expect(rows[0]!.empfaenger).toBe('firma@example.invalid')
    })
  })

  it('schliesst den Lauf, wenn die Systemaktion die letzte Stufe ist', async () => {
    await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Meldung', typ: 'systemaktion', systemaktion: TECHNIK },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      for (const [i, id] of stufenIds.entries()) await knotenAnlegen(c, definitionId, wurzel, i, 'stufe', id)
      await statusSetzen(c, definitionId, 'aktiv')
      const beleg = await belegAnlegen(c, 500)
      const lauf = (await laufStarten(c as never, beleg))!
      const ergebnis = await stempeln(c as never, { laufId: lauf.laufId, stufeId: stufenIds[0]!, benutzerId: ANNA, entscheidung: 'freigabe' })
      expect(ergebnis.laufAbgeschlossen).toBe(true)
      const { rows } = await c.query<{ status: string }>('select status from dokument_lauf where id = $1', [lauf.laufId])
      expect(rows[0]!.status).toBe('abgeschlossen')
    })
  })
})

describe('Sperre vor der Zahlung', () => {
  it('meldet die Pflichtstufen, die noch keinen Stempel haben', async () => {
    const fehlend = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      return fehlendePflichtstempel(c as never, lauf!.laufId)
    })
    expect(fehlend).toEqual([
      'Sachliche Pruefung',
      'Rechnerische Pruefung',
      'Freigabe Geschaeftsleitung',
      'Kontierung',
      'Zahlungsuebergabe',
    ])
  })

  it('gibt frei, wenn jede Pflichtstufe erledigt ist', async () => {
    const fehlend = await alsAnna(async (c) => {
      const beleg = await belegAnlegen(c, 1000)
      const lauf = await laufStarten(c as never, beleg)
      // Durch den Seed-Workflow stempelt der Admin (siehe oben).
      await c.query('select set_config($1, $2, true)', ['app.benutzer_id', ADMIN])
      for (let i = 0; i < 6; i++) {
        const offen = await c.query<{ stufe_id: string }>(
          `select stufe_id from aufgabe where lauf_id = $1 and status = 'offen' limit 1`,
          [lauf!.laufId],
        )
        if (offen.rows.length === 0) break
        await stempeln(c as never, {
          laufId: lauf!.laufId,
          stufeId: offen.rows[0].stufe_id,
          benutzerId: ADMIN,
          entscheidung: 'freigabe',
        })
      }
      return fehlendePflichtstempel(c as never, lauf!.laufId)
    })
    expect(fehlend).toEqual([])
  })
})

describe('Simulation', () => {
  it('zeigt die Kette, die sich fuer einen gedachten Beleg ergibt', async () => {
    const schritte = await alsAnna(async (c) => {
      const wurzel = await baumLaden(c as never, DEFINITION_SEED)
      return simulieren(wurzel!, { brutto: 3000, belegart: 'rechnung' })
    })
    expect(schritte.map((s) => s.stufen.map((st) => st.bezeichnung))).toEqual([
      ['Sachliche Pruefung'],
      ['Rechnerische Pruefung'],
      ['Freigabe Geschaeftsleitung'],
      ['Kontierung'],
      ['Zahlungsuebergabe'],
    ])
  })

  it('laesst eine Stufe aus, deren Betragsgrenze nicht greift', async () => {
    const schritte = await alsAnna(async (c) => {
      // Konfiguration, also als Eva -- und mit Zeilenzaehlung: Ein `update`
      // ohne Recht meldet Erfolg mit null Zeilen, und der Test waere dann
      // gruen fuer den falschen Grund.
      await konfigurierend(c, async () => {
        const e = await c.query(
          `update prozessstufe set betrag_von = 5000 where definition_id = $1
            and bezeichnung = 'Freigabe Geschaeftsleitung'`,
          [DEFINITION_SEED],
        )
        if (e.rowCount === 0) throw new Error('Betragsgrenze nicht gesetzt.')
      })
      const wurzel = await baumLaden(c as never, DEFINITION_SEED)
      return simulieren(wurzel!, { brutto: 1200 })
    })
    // Die Freigabe faellt weg, Kontierung und Zahlung bleiben: Eine
    // Betragsgrenze laesst genau ihre Stufe aus, nicht den Rest der Kette.
    expect(schritte.flatMap((s) => s.stufen.map((st) => st.bezeichnung))).toEqual([
      'Sachliche Pruefung',
      'Rechnerische Pruefung',
      'Kontierung',
      'Zahlungsuebergabe',
    ])
  })

  it('veraendert dabei nichts', async () => {
    const vorher = await alsAnna(async (c) => {
      const { rowCount } = await c.query('select 1 from aufgabe')
      return rowCount
    })
    await alsAnna(async (c) => {
      const wurzel = await baumLaden(c as never, DEFINITION_SEED)
      simulieren(wurzel!, { brutto: 9999 })
    })
    const nachher = await alsAnna(async (c) => {
      const { rowCount } = await c.query('select 1 from aufgabe')
      return rowCount
    })
    expect(nachher).toBe(vorher)
  })
})

/**
 * Die Kategorie benennt ihren Ablauf.
 *
 * `ordnungsgruppe.prozessdefinition_id` steht seit dem Kernschema und wurde
 * nie gelesen -- die Auswahl lief allein ueber Belegart und Kategorie, mit
 * der hoechsten Fassung als Stichentscheid. Das ist die einfachste denkbare
 * Steuerung: ein Auswahlfeld je Kategorie statt eines Filters, den niemand
 * als Ganzes lesen kann (docs/analyse-amagno-bestand.md).
 *
 * Damit der Test etwas beweist, stehen **zwei** aktive Definitionen
 * bereit. Die alte Regel wuerde die hoehere Fassung nehmen; die Kategorie
 * zeigt auf die niedrigere. Wer gewinnt, sagt, welche Regel greift.
 */
describe('Auswahl des Ablaufs', () => {
  const BETRIEBSKOSTEN = '40000000-0000-0000-0000-000000000001'

  /** Beleg mit Kategorie -- sonst gibt es nichts zu waehlen. */
  async function belegMitKategorie(c: Client): Promise<string> {
    const beleg = await belegAnlegen(c, 1000)
    await c.query('update dokument set ordnungsgruppe_id = $2 where id = $1', [
      beleg,
      BETRIEBSKOSTEN,
    ])
    return beleg
  }

  /** Eine aktive Definition mit einer Stufe und einem Blockbaum. */
  async function ablaufBereit(
    c: Client,
    bezeichnung: string,
    version: number,
  ): Promise<string> {
    const { definitionId, stufenIds } = await definitionAnlegen(c, [{ bezeichnung }])
    await konfigurierend(c, async () => {
      // `version` ist ein Abstand ueber der hoechsten bestehenden Fassung,
      // keine feste Nummer -- siehe definitionAnlegen.
      await c.query(
        `update prozessdefinition
            set version = (select coalesce(max(version), 0) from prozessdefinition
                            where mandant_id = $3 and belegart = 'rechnung' and id <> $1) + $2
          where id = $1`,
        [definitionId, version, MANDANT],
      )
    })
    const wurzel = await knotenAnlegen(c, definitionId, null, 1, 'nacheinander')
    await knotenAnlegen(c, definitionId, wurzel, 1, 'stufe', stufenIds[0])
    await statusSetzen(c, definitionId, 'aktiv')
    return definitionId
  }

  it('folgt der Kategorie, nicht der hoechsten Fassung', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const genannt = await ablaufBereit(c, 'Von der Kategorie benannt', 98)
      await ablaufBereit(c, 'Nur die hoechste Fassung', 99)

      await konfigurierend(c, async () => {
        const { rowCount } = await c.query(
          'update ordnungsgruppe set prozessdefinition_id = $2 where id = $1',
          [BETRIEBSKOSTEN, genannt],
        )
        // Eine Policy weist nicht ab, sie laesst die Zeile verschwinden.
        if (rowCount === 0) throw new Error('Kategorie war nicht aenderbar.')
      })

      const beleg = await belegMitKategorie(c)
      const lauf = await laufStarten(c as never, beleg)
      const { rows } = await c.query<{ definition_id: string }>(
        'select definition_id from dokument_lauf where id = $1',
        [lauf!.laufId],
      )
      return { gewaehlt: rows[0].definition_id, genannt }
    })

    expect(ergebnis.gewaehlt).toBe(ergebnis.genannt)
  })

  it('faellt ohne Angabe auf die bisherige Regel zurueck', async () => {
    const ergebnis = await alsAnna(async (c) => {
      await ablaufBereit(c, 'Aeltere Fassung', 98)
      const hoechste = await ablaufBereit(c, 'Hoechste Fassung', 99)

      const beleg = await belegMitKategorie(c)
      const lauf = await laufStarten(c as never, beleg)
      const { rows } = await c.query<{ definition_id: string }>(
        'select definition_id from dokument_lauf where id = $1',
        [lauf!.laufId],
      )
      return { gewaehlt: rows[0].definition_id, hoechste }
    })

    expect(ergebnis.gewaehlt).toBe(ergebnis.hoechste)
  })
})

/*
 * Zwei Fehler, die der Supervisor-Bericht (docs/bereiche-und-workflow.md)
 * aus dem Code gelesen hat -- hier als Tests, die sie zeigen.
 */
describe('Entfallene Stufe mitten in der Kette', () => {
  it('rueckt nach einer entfallenen Stufe weiter, statt den Lauf anzuhalten', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Freigabe GL', betragVon: 5000 },
        { bezeichnung: 'Kontierung' },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      for (const [i, s] of stufenIds.entries()) await knotenAnlegen(c, definitionId, wurzel, i, 'stufe', s)
      await statusSetzen(c, definitionId, 'aktiv')
      await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

      const beleg = await belegAnlegen(c, 1200)
      const lauf = await laufStarten(c as never, beleg)
      await stempeln(c as never, {
        laufId: lauf!.laufId,
        stufeId: stufenIds[0],
        benutzerId: ANNA,
        entscheidung: 'freigabe',
      })

      const { rows } = await c.query<{ bezeichnung: string; status: string }>(
        `select s.bezeichnung, a.status from aufgabe a
           join prozessstufe s on s.id = a.stufe_id
          where a.lauf_id = $1 order by s.reihenfolge`,
        [lauf!.laufId],
      )
      const { rows: l } = await c.query<{ status: string; aktuelle_stufe_id: string | null }>(
        'select status, aktuelle_stufe_id from dokument_lauf where id = $1',
        [lauf!.laufId],
      )
      return { aufgaben: rows, lauf: l[0], kontierung: stufenIds[2] }
    })

    // Vorher blieb der Lauf nach "Sachlich" ohne offene Aufgabe stehen: Die
    // entfallene Stufe wurde vermerkt, aber niemand rueckte weiter -- anders
    // als bei der Systemaktion. Die Simulation zeigte die richtige Kette.
    expect(ergebnis.aufgaben).toEqual([
      { bezeichnung: 'Sachlich', status: 'erledigt' },
      { bezeichnung: 'Freigabe GL', status: 'entfallen' },
      { bezeichnung: 'Kontierung', status: 'offen' },
    ])
    expect(ergebnis.lauf).toEqual({ status: 'laufend', aktuelle_stufe_id: ergebnis.kontierung })
  })
})

describe('Rueckgabe', () => {
  async function dreiStufen(c: Client): Promise<{ laufId: string; stufenIds: string[] }> {
    const { definitionId, stufenIds } = await definitionAnlegen(c, [
      { bezeichnung: 'Sachlich' },
      { bezeichnung: 'Rechnerisch' },
      { bezeichnung: 'Kontierung' },
    ])
    const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
    for (const [i, s] of stufenIds.entries()) await knotenAnlegen(c, definitionId, wurzel, i, 'stufe', s)
    await statusSetzen(c, definitionId, 'aktiv')
    await statusSetzen(c, DEFINITION_SEED, 'abgeloest')
    const beleg = await belegAnlegen(c, 1200)
    const lauf = await laufStarten(c as never, beleg)
    return { laufId: lauf!.laufId, stufenIds }
  }

  it('geht an die vorige menschliche Stufe zurueck, und alles danach beginnt neu', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const { laufId, stufenIds } = await dreiStufen(c)
      const stempel = (stufeId: string, entscheidung: 'freigabe' | 'rueckgabe') =>
        stempeln(c as never, { laufId, stufeId, benutzerId: ANNA, entscheidung, kommentar: 'Betrag unklar' })

      await stempel(stufenIds[0], 'freigabe')
      expect(await offeneAufgaben(c, laufId)).toEqual(['Rechnerisch'])

      await stempel(stufenIds[1], 'rueckgabe')
      const nachRueckgabe = await offeneAufgaben(c, laufId)
      const { rows: lauf } = await c.query<{ status: string; aktuelle_stufe_id: string }>(
        'select status, aktuelle_stufe_id from dokument_lauf where id = $1',
        [laufId],
      )
      const { rows: rechnerisch } = await c.query<{ status: string }>(
        'select status from aufgabe where lauf_id = $1 and stufe_id = $2 order by erstellt_am',
        [laufId, stufenIds[1]],
      )

      // Der Weg zurueck nach vorn: Sachlich entscheidet noch einmal, dann
      // oeffnet sich Rechnerisch wieder -- als neue Aufgabe.
      await stempel(stufenIds[0], 'freigabe')
      const wiederOffen = await offeneAufgaben(c, laufId)
      await stempel(stufenIds[1], 'freigabe')
      const danach = await offeneAufgaben(c, laufId)

      const { rows: kette } = await c.query<{ entscheidung: string }>(
        'select entscheidung from stempel_ereignis where lauf_id = $1 order by folge',
        [laufId],
      )
      return {
        nachRueckgabe,
        lauf: lauf[0],
        sachlich: stufenIds[0],
        rechnerisch: rechnerisch.map((z) => z.status),
        wiederOffen,
        danach,
        kette: kette.map((z) => z.entscheidung),
      }
    })

    expect(ergebnis.nachRueckgabe).toEqual(['Sachlich'])
    expect(ergebnis.lauf).toEqual({ status: 'laufend', aktuelle_stufe_id: ergebnis.sachlich })
    // Die zurueckgegebene Aufgabe ist entfallen, nicht erledigt -- erledigt
    // haette sie die Stufe als durchlaufen gezaehlt.
    expect(ergebnis.rechnerisch[0]).toBe('entfallen')
    expect(ergebnis.wiederOffen).toEqual(['Rechnerisch'])
    expect(ergebnis.danach).toEqual(['Kontierung'])
    // Die Kette haelt die Rueckgabe fest wie jede andere Entscheidung.
    expect(ergebnis.kette).toEqual(['freigabe', 'rueckgabe', 'freigabe', 'freigabe'])
  })

  it('wird an der ersten Stufe abgewiesen -- es gibt nichts, wohin sie zurueckgeht', async () => {
    await expect(
      alsAnna(async (c) => {
        const { laufId, stufenIds } = await dreiStufen(c)
        await stempeln(c as never, { laufId, stufeId: stufenIds[0], benutzerId: ANNA, entscheidung: 'rueckgabe', kommentar: 'Zurueck' })
      }),
    ).rejects.toThrow(/vorige Stufe/)
  })
})

describe('Entfallene Stufe im parallelen Block', () => {
  it('schliesst den Lauf nicht, bevor das Geschwister entschieden hat', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Freigabe GL', betragVon: 5000 },
        { bezeichnung: 'Technik' },
        { bezeichnung: 'Kontierung' },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      await knotenAnlegen(c, definitionId, wurzel, 0, 'stufe', stufenIds[0])
      const parallel = await knotenAnlegen(c, definitionId, wurzel, 1, 'gleichzeitig')
      await knotenAnlegen(c, definitionId, parallel, 0, 'stufe', stufenIds[1])
      await knotenAnlegen(c, definitionId, parallel, 1, 'stufe', stufenIds[2])
      await knotenAnlegen(c, definitionId, wurzel, 2, 'stufe', stufenIds[3])
      await statusSetzen(c, definitionId, 'aktiv')
      await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

      const beleg = await belegAnlegen(c, 1200)
      const lauf = await laufStarten(c as never, beleg)
      const laufId = lauf!.laufId
      await stempeln(c as never, { laufId, stufeId: stufenIds[0], benutzerId: ANNA, entscheidung: 'freigabe' })

      const nachSachlich = await offeneAufgaben(c, laufId)
      const { rows: stand } = await c.query<{ status: string }>(
        'select status from dokument_lauf where id = $1',
        [laufId],
      )
      const { rows: archiv } = await c.query<{ n: string }>(
        'select count(*) as n from archiv_eintrag where dokument_id = $1',
        [beleg],
      )
      const pflichtNachSachlich = await fehlendePflichtstempel(c as never, laufId)

      await stempeln(c as never, { laufId, stufeId: stufenIds[2], benutzerId: ANNA, entscheidung: 'freigabe' })
      const nachTechnik = await offeneAufgaben(c, laufId)
      return { nachSachlich, status: stand[0]?.status, archiviert: Number(archiv[0]?.n), pflichtNachSachlich, nachTechnik }
    })

    // Die GL entfaellt (1.200 EUR unter 5.000), aber die Technik muss noch
    // entscheiden -- der Beleg ist weder fertig noch archiviert.
    expect(ergebnis.nachSachlich).toEqual(['Technik'])
    expect(ergebnis.status).toBe('laufend')
    expect(ergebnis.archiviert).toBe(0)
    // Die entfallene GL ist keine fehlende Pflichtstufe -- sie gilt nicht.
    expect(ergebnis.pflichtNachSachlich).toEqual(['Technik', 'Kontierung'])
    expect(ergebnis.nachTechnik).toEqual(['Kontierung'])
  })
})

describe('Rueckgabe aus einem parallelen Zweig', () => {
  it('geht vor den Block zurueck, und beide Zweige werden neu gefragt', async () => {
    const ergebnis = await alsAnna(async (c) => {
      const { definitionId, stufenIds } = await definitionAnlegen(c, [
        { bezeichnung: 'Sachlich' },
        { bezeichnung: 'Rechnerisch' },
        { bezeichnung: 'Technik' },
        { bezeichnung: 'Kontierung' },
      ])
      const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
      await knotenAnlegen(c, definitionId, wurzel, 0, 'stufe', stufenIds[0])
      const parallel = await knotenAnlegen(c, definitionId, wurzel, 1, 'gleichzeitig')
      await knotenAnlegen(c, definitionId, parallel, 0, 'stufe', stufenIds[1])
      await knotenAnlegen(c, definitionId, parallel, 1, 'stufe', stufenIds[2])
      await knotenAnlegen(c, definitionId, wurzel, 2, 'stufe', stufenIds[3])
      await statusSetzen(c, definitionId, 'aktiv')
      await statusSetzen(c, DEFINITION_SEED, 'abgeloest')

      const beleg = await belegAnlegen(c, 1200)
      const lauf = await laufStarten(c as never, beleg)
      const laufId = lauf!.laufId
      const stempel = (stufeId: string, entscheidung: 'freigabe' | 'rueckgabe') =>
        stempeln(c as never, { laufId, stufeId, benutzerId: ANNA, entscheidung, kommentar: 'Bitte noch einmal' })

      await stempel(stufenIds[0], 'freigabe')
      await stempel(stufenIds[1], 'freigabe') // Rechnerisch ist durch
      await stempel(stufenIds[2], 'rueckgabe') // die Technik gibt zurueck
      const nachRueckgabe = await offeneAufgaben(c, laufId)
      const pflichtNachRueckgabe = await fehlendePflichtstempel(c as never, laufId)

      await stempel(stufenIds[0], 'freigabe')
      const nachErneut = await offeneAufgaben(c, laufId)
      const pflichtNachErneut = await fehlendePflichtstempel(c as never, laufId)

      await stempel(stufenIds[1], 'freigabe')
      const nachEinem = await offeneAufgaben(c, laufId)
      await stempel(stufenIds[2], 'freigabe')
      const nachBeiden = await offeneAufgaben(c, laufId)
      return { nachRueckgabe, pflichtNachRueckgabe, nachErneut, pflichtNachErneut, nachEinem, nachBeiden }
    })

    // Nicht zum Geschwister "Rechnerisch" -- von dort fuehrte der Weg am
    // Block vorbei, und die Technik wuerde nie wieder gefragt.
    expect(ergebnis.nachRueckgabe).toEqual(['Sachlich'])
    // Die Technik hat zurueckgegeben, nicht entschieden: Sie fehlt weiter.
    // Rechnerisch hat entschieden und zaehlt als durch -- bis Sachlich erneut
    // freigibt und der Block beide Zweige neu oeffnet; dann fehlt es wieder.
    expect(ergebnis.pflichtNachRueckgabe).toEqual(['Sachlich', 'Technik', 'Kontierung'])
    expect(ergebnis.nachErneut).toEqual(['Rechnerisch', 'Technik'])
    expect(ergebnis.pflichtNachErneut).toEqual(['Rechnerisch', 'Technik', 'Kontierung'])
    expect(ergebnis.nachEinem).toEqual(['Technik'])
    expect(ergebnis.nachBeiden).toEqual(['Kontierung'])
  })

  it('verlangt einen Kommentar -- auch an der Engine, nicht nur in der Oberflaeche', async () => {
    await expect(
      alsAnna(async (c) => {
        const { definitionId, stufenIds } = await definitionAnlegen(c, [
          { bezeichnung: 'Sachlich' },
          { bezeichnung: 'Rechnerisch' },
        ])
        const wurzel = await knotenAnlegen(c, definitionId, null, 0, 'nacheinander')
        for (const [i, s] of stufenIds.entries()) await knotenAnlegen(c, definitionId, wurzel, i, 'stufe', s)
        await statusSetzen(c, definitionId, 'aktiv')
        await statusSetzen(c, DEFINITION_SEED, 'abgeloest')
        const beleg = await belegAnlegen(c, 1200)
        const lauf = await laufStarten(c as never, beleg)
        await stempeln(c as never, { laufId: lauf!.laufId, stufeId: stufenIds[0], benutzerId: ANNA, entscheidung: 'freigabe' })
        await stempeln(c as never, { laufId: lauf!.laufId, stufeId: stufenIds[1], benutzerId: ANNA, entscheidung: 'rueckgabe', kommentar: '  ' })
      }),
    ).rejects.toThrow(/Kommentar/)
  })
})
