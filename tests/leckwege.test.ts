/**
 * Leckwege an der Ablage vorbei (docs/bereiche-und-workflow.md, Vorschlag 1).
 *
 * Die Sichtpolicy auf `dokument` prueft seit den Ablagen Objekt **und**
 * Ablage. Die Nebentabellen taten das nicht: Layer (Notizen, Stempeltexte,
 * Schwaerzungen), Aufgaben, Ausgangsbuch, Fehlerkorb, Kreditorvorschlag,
 * Loeschliste und externe Einsicht filterten nur nach Mandant oder Objekt.
 * Wer eine Ablage nicht sehen durfte, sah ihre Belege nicht -- aber deren
 * Notizen, Aufgaben und Mailtexte. Die Layer ignorierten ausserdem die
 * DSGVO-Einschraenkung. Hier steht fuer jeden Weg: vorher sichtbar, nach
 * der Einschraenkung unsichtbar.
 *
 * Alle Tests laufen als `dms_app`; die Zusicherung ist die Policy, nicht
 * eine Abfrage der Anwendung.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { PoolClient } from 'pg'
import { belegEntfernen } from './hilfe/aufraeumen'
import { alsBenutzer, poolSchliessen, verbindungspool } from '../src/db'
import { ablagerechteLaden, ablagerechteSetzen } from '../src/stammdaten/ablagen'

const MANDANT = '10000000-0000-0000-0000-000000000001'
const ANNA = '20000000-0000-0000-0000-000000000001' // Objektbearbeitung, Objekt 42
const BERND = '20000000-0000-0000-0000-000000000002' // Buchhaltung, stammdaten_pflegen
const ADMIN = '20000000-0000-0000-0000-000000000006'
const OBJEKT_42 = '50000000-0000-0000-0000-000000000042'
const GRUPPE_BK = '40000000-0000-0000-0000-000000000001'
const ROLLE_OB = '90000000-0000-0000-0000-000000000001'
const ROLLE_BH = '90000000-0000-0000-0000-000000000002'
const ABLAGE_LR = '38000000-0000-0000-0000-000000000001'
const ABLAGE_SV = '38000000-0000-0000-0000-000000000002'
const DEFINITION_SEED = '65000000-0000-0000-0000-000000000001'
const STUFE_SACHLICH = '66000000-0000-0000-0000-000000000001'

const belege: string[] = []
const aufraeumen: Array<() => Promise<void>> = []
let person: string

async function alsEigentuemer<T>(aktion: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await verbindungspool().connect()
  try {
    return await aktion(c)
  } finally {
    c.release()
  }
}

/** Ein Beleg in den Lieferantenrechnungen, mit oder ohne Objekt. */
async function belegAnlegen(objektId: string | null = OBJEKT_42): Promise<string> {
  const id = await alsEigentuemer(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `insert into dokument (mandant_id, objekt_id, belegart, ordnungsgruppe_id, eingangskanal,
                             inhalt_hash, storage_praefix, ampel_gesamt, seitenzahl, erfasst_von,
                             ablage_id, ablage_quelle)
       values ($1, $2, 'rechnung', $3, 'upload', md5(random()::text), 'test/' || gen_random_uuid(),
               'gruen', 1, $4, $5, 'mensch')
       returning id`,
      [MANDANT, objektId, GRUPPE_BK, ANNA, ABLAGE_LR],
    )
    return rows[0]!.id
  })
  belege.push(id)
  return id
}

async function rechteVon(rolleId: string): Promise<string[]> {
  const alle = await ablagerechteLaden(ADMIN)
  return (alle.find((r) => r.rolleId === rolleId)?.eintraege ?? []).map((e) => `${e.aktion}|${e.ablageId ?? 'alle'}`)
}

/** Fuehrt `aktion` aus, waehrend die Rolle nur noch den Schriftverkehr sieht. */
async function nurSchriftverkehr<T>(rolleId: string, aktion: () => Promise<T>): Promise<T> {
  const vorher = await rechteVon(rolleId)
  await ablagerechteSetzen(ADMIN, rolleId, ['ansehen|' + ABLAGE_SV, 'bearbeiten|alle'])
  try {
    return await aktion()
  } finally {
    await ablagerechteSetzen(ADMIN, rolleId, vorher)
  }
}

async function zaehlt(wer: string, frage: string, werte: unknown[]): Promise<number> {
  return alsBenutzer(wer, async (c) => {
    const { rows } = await c.query<{ n: string }>(frage, werte)
    return Number(rows[0]?.n ?? 0)
  })
}

beforeAll(async () => {
  person = await alsEigentuemer(async (c) => {
    const { rows } = await c.query<{ id: string }>('select id from person where mandant_id = $1 limit 1', [MANDANT])
    return rows[0]!.id
  })
})

afterEach(async () => {
  for (const f of aufraeumen.splice(0).reverse()) await f()
  for (const id of belege.splice(0)) await belegEntfernen(id)
})

afterAll(poolSchliessen)

describe('Layer', () => {
  async function notiz(dokumentId: string): Promise<string> {
    return alsEigentuemer(async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `insert into dokument_layer (dokument_id, mandant_id, objekt_id, typ, seite, x, y, breite, hoehe,
                                     inhalt_text, sichtbarkeit, erstellt_von)
         select $1, mandant_id, objekt_id, 'notiz', 1, 10, 10, 100, 40, 'Erfundene Notiz', 'intern', $2
           from dokument where id = $1 returning id`,
        [dokumentId, ANNA],
      )
      return rows[0]!.id
    })
  }
  const sichtbar = (wer: string, layerId: string) =>
    zaehlt(wer, 'select count(*) n from dokument_layer where id = $1', [layerId])

  it('sind nur sichtbar, wer den Beleg sieht -- auch bei einem Beleg ohne Objekt', async () => {
    const mitObjekt = await notiz(await belegAnlegen())
    const ohneObjekt = await notiz(await belegAnlegen(null))
    expect(await sichtbar(ANNA, mitObjekt)).toBe(1)
    expect(await sichtbar(ANNA, ohneObjekt)).toBe(1)
    await nurSchriftverkehr(ROLLE_OB, async () => {
      expect(await sichtbar(ANNA, mitObjekt)).toBe(0)
      expect(await sichtbar(ANNA, ohneObjekt)).toBe(0)
    })
    expect(await sichtbar(ANNA, mitObjekt)).toBe(1)
  })

  it('verschwinden mit der Einschraenkung des Belegs -- fuer alle', async () => {
    const beleg = await belegAnlegen()
    const layer = await notiz(beleg)
    expect(await sichtbar(ANNA, layer)).toBe(1)
    expect(await sichtbar(BERND, layer)).toBe(1)
    await alsEigentuemer((c) => c.query('update dokument set eingeschraenkt = true where id = $1', [beleg]))
    expect(await sichtbar(ANNA, layer)).toBe(0)
    expect(await sichtbar(BERND, layer)).toBe(0)
  })

  it('lassen sich ohne Sicht auf den Beleg weder anlegen noch aendern', async () => {
    const beleg = await belegAnlegen()
    const layer = await notiz(beleg)
    await nurSchriftverkehr(ROLLE_OB, async () => {
      await expect(
        alsBenutzer(ANNA, (c) =>
          c.query(
            `insert into dokument_layer (dokument_id, mandant_id, objekt_id, typ, seite, x, y, breite, hoehe,
                                         inhalt_text, sichtbarkeit, erstellt_von)
             values ($1, $2, $3, 'notiz', 1, 10, 10, 100, 40, 'Fremde Notiz', 'intern', $4)`,
            [beleg, MANDANT, OBJEKT_42, ANNA],
          ),
        ),
      ).rejects.toThrow(/row-level security/)
      const geaendert = await alsBenutzer(ANNA, (c) =>
        c.query('update dokument_layer set inhalt_text = $2 where id = $1', [layer, 'geaendert']),
      )
      expect(geaendert.rowCount).toBe(0)
    })
  })
})

describe('Aufgaben', () => {
  async function aufgabeFuerAnna(dokumentId: string): Promise<string> {
    return alsEigentuemer(async (c) => {
      const { rows: l } = await c.query<{ id: string }>(
        `insert into dokument_lauf (dokument_id, definition_id, definition_version, aktuelle_stufe_id)
         select $1, id, version, $2 from prozessdefinition where id = $3 returning id`,
        [dokumentId, STUFE_SACHLICH, DEFINITION_SEED],
      )
      const { rows } = await c.query<{ id: string }>(
        `insert into aufgabe (lauf_id, stufe_id, zugewiesen_benutzer, status)
         values ($1, $2, $3, 'offen') returning id`,
        [l[0]!.id, STUFE_SACHLICH, ANNA],
      )
      return rows[0]!.id
    })
  }
  /** Zaehler und sichtbare Liste nebeneinander -- andere Testdateien legen
   *  parallel Aufgaben fuer Anna an, absolute Zahlen waeren Zufall. */
  const zaehlerUndListe = () =>
    alsBenutzer(ANNA, async (c) => {
      const { rows } = await c.query<{ offen: string }>('select offen from dms.aufgaben_zaehler()')
      const { rows: liste } = await c.query<{ id: string }>(
        `select id from aufgabe where zugewiesen_benutzer = dms.mein_benutzer() and status in ('offen','in_arbeit')`,
      )
      return { zaehler: Number(rows[0]?.offen ?? 0), liste: liste.map((z) => z.id) }
    })

  it('sind ohne Sicht auf den Beleg weder sichtbar noch gezaehlt, auch wenn sie mir zugewiesen sind', async () => {
    const aufgabe = await aufgabeFuerAnna(await belegAnlegen())
    const vorher = await zaehlerUndListe()
    expect(vorher.liste).toContain(aufgabe)
    expect(vorher.zaehler).toBe(vorher.liste.length)
    await nurSchriftverkehr(ROLLE_OB, async () => {
      const eingeschraenkt = await zaehlerUndListe()
      expect(eingeschraenkt.liste).not.toContain(aufgabe)
      // Der Zaehler zaehlt nie mehr, als die Liste zeigt.
      expect(eingeschraenkt.zaehler).toBe(eingeschraenkt.liste.length)
    })
  })
})

describe('Ausgangsbuch, Fehlerkorb, Kreditorvorschlag', () => {
  it('zeigen nichts zu einem Beleg, den ich nicht sehe', async () => {
    const beleg = await belegAnlegen()
    const ids = await alsEigentuemer(async (c) => {
      const a = await c.query<{ id: string }>(
        `insert into ausgang (mandant_id, dokument_id, anlass, empfaenger, betreff, text)
         values ($1, $2, 'test', 'niemand@erfunden.invalid', 'Erfundener Betreff', 'Erfundener Text') returning id`,
        [MANDANT, beleg],
      )
      const f = await c.query<{ id: string }>(
        `insert into verarbeitungsfehler (mandant_id, dokument_id, objekt_id, warteschlange, grund)
         values ($1, $2, $3, 'test', 'Erfundener Grund') returning id`,
        [MANDANT, beleg, OBJEKT_42],
      )
      const k = await c.query<{ id: string }>(
        `insert into kreditor_vorschlag (mandant_id, dokument_id, name) values ($1, $2, 'Erfundene GmbH') returning id`,
        [MANDANT, beleg],
      )
      return { ausgang: a.rows[0]!.id, fehler: f.rows[0]!.id, vorschlag: k.rows[0]!.id }
    })
    aufraeumen.push(() =>
      alsEigentuemer(async (c) => {
        await c.query('delete from kreditor_vorschlag where id = $1', [ids.vorschlag])
        await c.query('delete from verarbeitungsfehler where id = $1', [ids.fehler])
        await c.query('delete from ausgang where id = $1', [ids.ausgang])
      }),
    )
    const sicht = async () => ({
      ausgang: await zaehlt(ANNA, 'select count(*) n from ausgang where id = $1', [ids.ausgang]),
      fehler: await zaehlt(ANNA, 'select count(*) n from verarbeitungsfehler where id = $1', [ids.fehler]),
      vorschlag: await zaehlt(ANNA, 'select count(*) n from kreditor_vorschlag where id = $1', [ids.vorschlag]),
    })
    expect(await sicht()).toEqual({ ausgang: 1, fehler: 1, vorschlag: 1 })
    await nurSchriftverkehr(ROLLE_OB, async () => {
      expect(await sicht()).toEqual({ ausgang: 0, fehler: 0, vorschlag: 0 })
      // Ein fremder Fehlerkorb-Eintrag laesst sich auch nicht erledigen --
      // "verworfen" waere ein Storno des Belegs.
      const erledigt = await alsBenutzer(ANNA, (c) =>
        c.query(`update verarbeitungsfehler set erledigt_am = now(), erledigung = 'verworfen' where id = $1`, [
          ids.fehler,
        ]),
      )
      expect(erledigt.rowCount).toBe(0)
    })
    expect(await sicht()).toEqual({ ausgang: 1, fehler: 1, vorschlag: 1 })
  })
})

describe('Loeschliste und endgueltiges Loeschen', () => {
  it('kennen nur Belege aus Ablagen, die der Loeschende sieht', async () => {
    const beleg = await belegAnlegen()
    // Wirtschaftsjahr 2010: Die Frist ist laengst abgelaufen, der Beleg steht
    // nach dem Archivieren von selbst auf der Loeschliste.
    await alsEigentuemer((c) =>
      c.query(
        `insert into rechnung_fakten (dokument_id, rechnungsnummer, brutto, wirtschaftsjahr)
         values ($1, 'RE-LECK', 100, 2010)`,
        [beleg],
      ),
    )
    await alsBenutzer(ANNA, (c) => c.query('select dms.dokument_archivieren($1)', [beleg]))
    const faellig = () =>
      alsBenutzer(BERND, async (c) => {
        const { rows } = await c.query<{ dokument_id: string }>('select dokument_id from dms.loeschfaellig()')
        return rows.some((z) => z.dokument_id === beleg)
      })
    expect(await faellig()).toBe(true)
    await nurSchriftverkehr(ROLLE_BH, async () => {
      expect(await faellig()).toBe(false)
      const geloescht = await alsBenutzer(BERND, async (c) => {
        const { rows } = await c.query<{ g: boolean }>('select dms.dokument_endgueltig_loeschen($1) g', [beleg])
        return rows[0]!.g
      })
      expect(geloescht).toBe(false)
      expect(await zaehlt(ADMIN, 'select count(*) n from dokument where id = $1', [beleg])).toBe(1)
    })
    expect(await faellig()).toBe(true)
  })
})

describe('Externe Einsicht', () => {
  it('reicht keine Belege hinaus, die der Gewaehrende selbst nicht sieht', async () => {
    const beleg = await belegAnlegen()
    const gewaehrung = await alsEigentuemer(async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `insert into einsicht_gewaehrung (mandant_id, objekt_id, empfaenger_typ, person_id, umfang,
                                          gueltig_bis, token_hash, erstellt_von)
         values ($1, $2, 'beirat', $3, 'belegliste', current_date + 7, decode(md5(random()::text), 'hex'), $4) returning id`,
        [MANDANT, OBJEKT_42, person, ANNA],
      )
      return rows[0]!.id
    })
    aufraeumen.push(() => alsEigentuemer((c) => c.query('delete from einsicht_gewaehrung where id = $1', [gewaehrung])).then(() => undefined))
    const draussen = () =>
      alsEigentuemer(async (c) => {
        const { rows } = await c.query<{ dokument_id: string }>('select dokument_id from dms.einsicht_belege($1)', [
          gewaehrung,
        ])
        const { rows: einzeln } = await c.query<{ d: boolean }>('select dms.einsicht_darf_beleg($1, $2) d', [
          gewaehrung,
          beleg,
        ])
        return { liste: rows.some((z) => z.dokument_id === beleg), einzeln: einzeln[0]!.d }
      })
    expect(await draussen()).toEqual({ liste: true, einzeln: true })
    await nurSchriftverkehr(ROLLE_OB, async () => {
      expect(await draussen()).toEqual({ liste: false, einzeln: false })
    })
    expect(await draussen()).toEqual({ liste: true, einzeln: true })
  })
})
