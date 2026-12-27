/**
 * Stempelrechte (ADR 0013): eine Tabelle, geschichtet, von der Datenbank
 * geprueft.
 *
 * Die Testnamen sind die Zusicherungen -- sie gehen in die
 * Verfahrensdokumentation ein. Jede Aenderung laeuft in einer Transaktion
 * mit Rollback; die Seed-Daten bleiben, wie sie sind.
 *
 * Seed: Anna (Objektbearbeitung, nur Objekt 42, hauptverantwortlich fuer
 * 42) traegt die Sachliche Pruefung von RE-2026-0001; Bernd (Buchhaltung,
 * mandantenweit); Eva (Geschaeftsleitung, mandantenweit, benutzer_verwalten);
 * Clara traegt eine Aufgabe in Objekt 43, hat aber keine Rolle; Doris ist
 * im fremden Haus.
 */

import type { PoolClient } from 'pg'
import { afterAll, describe, expect, it } from 'vitest'
import { alsBenutzer, poolSchliessen, verbindungspool } from '../src/db'

const MANDANT_NORD = '10000000-0000-0000-0000-000000000001'
const ANNA = '20000000-0000-0000-0000-000000000001'
const BERND = '20000000-0000-0000-0000-000000000002'
const CLARA = '20000000-0000-0000-0000-000000000003'
const DORIS = '20000000-0000-0000-0000-000000000004'
const EVA = '20000000-0000-0000-0000-000000000005'
const ADMIN = '20000000-0000-0000-0000-000000000006'
const OBJEKT_42 = '50000000-0000-0000-0000-000000000042'
const OBJEKT_43 = '50000000-0000-0000-0000-000000000043'
const ROLLE_OB = '90000000-0000-0000-0000-000000000001'
const ROLLE_BUCHHALTUNG = '90000000-0000-0000-0000-000000000002'
const ROLLE_GL = '90000000-0000-0000-0000-000000000003'
const LAUF_0001 = '75000000-0000-0000-0000-000000000001' // RE-2026-0001, Objekt 42
const LAUF_0002 = '75000000-0000-0000-0000-000000000002' // Objekt 43, Traegerin Clara
const STUFE_SACHLICH = '66000000-0000-0000-0000-000000000001'
const TYP_SACHLICH = '60000000-0000-0000-0000-000000000001'
const TYP_FREIGEGEBEN = '60000000-0000-0000-0000-000000000004'
const TYP_KLAERUNG = '60000000-0000-0000-0000-000000000002'

afterAll(poolSchliessen)

/** Eine Transaktion als Eigentuemer, am Ende zurueckgerollt. */
async function probe<T>(aktion: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await verbindungspool().connect()
  try {
    await c.query('begin')
    return await aktion(c)
  } finally {
    await c.query('rollback')
    c.release()
  }
}

/** Innerhalb einer Probe: die naechsten Anweisungen als dieser Benutzer unter RLS. */
async function als(c: PoolClient, benutzer: string): Promise<void> {
  await c.query('savepoint benutzer')
  await c.query('set local role dms_app')
  await c.query('select set_config($1, $2, true)', ['app.benutzer_id', benutzer])
}
async function zurueck(c: PoolClient): Promise<void> {
  await c.query('rollback to savepoint benutzer')
  await c.query('reset role')
}

/** Erwartet, dass die Anweisung scheitert -- und laesst die Transaktion danach weiterleben. */
async function scheitert(c: PoolClient, sql: string, werte: unknown[], muster: RegExp): Promise<void> {
  await c.query('savepoint erwartet')
  await expect(c.query(sql, werte)).rejects.toThrow(muster)
  await c.query('rollback to savepoint erwartet')
}

async function pruefung(
  c: PoolClient,
  lauf: string,
  stufe: string,
  typ: string,
  benutzer: string,
  zeitpunkt?: string,
): Promise<{ grund: string | null; grundlage: string | null }> {
  const { rows } = await c.query<{ grund: string | null; grundlage: string | null }>(
    zeitpunkt === undefined
      ? 'select * from dms.stempel_pruefung($1, $2, $3, $4)'
      : 'select * from dms.stempel_pruefung($1, $2, $3, $4, $5::timestamptz)',
    zeitpunkt === undefined ? [lauf, stufe, typ, benutzer] : [lauf, stufe, typ, benutzer, zeitpunkt],
  )
  return rows[0]
}

describe('Stempelrechte: die eine Prueffunktion', () => {
  it('erlaubt den Stempel, den eine geltende Zeile der eigenen Rolle fuer das Objekt oeffnet', async () => {
    await probe(async (c) => {
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).toEqual({ grund: null, grundlage: 'recht' })
    })
  })

  it('weist einen Stempel ab, den keine Zeile fuer diesen Benutzer oeffnet, mit Satz', async () => {
    await probe(async (c) => {
      const p = await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)
      expect(p.grundlage).toBeNull()
      expect(p.grund).toMatch(/kein Stempelrecht/)
    })
  })

  it('weist einen Stempel ab, der an der Stufe nicht zur Wahl steht', async () => {
    await probe(async (c) => {
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_FREIGEGEBEN, EVA)).grund).toMatch(/nicht zur Wahl/)
    })
  })

  it('verlangt das grobe Recht "stempeln" -- auch vom Traeger der Aufgabe', async () => {
    await probe(async (c) => {
      // Clara traegt die Sachliche Pruefung in Objekt 43 und hat keine Rolle.
      const p = await pruefung(c, LAUF_0002, STUFE_SACHLICH, TYP_SACHLICH, CLARA)
      expect(p.grund).toMatch(/„stempeln“/)
    })
  })

  it('kennt den Notfallzugriff ueber das grobe Recht: wer anderswo stempeln darf, darf es im Notfall auch hier', async () => {
    await probe(async (c) => {
      // Anna darf Sachlich richtig nur in 42. Im Notfall uebernimmt sie 43.
      expect((await pruefung(c, LAUF_0002, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).grund).not.toBeNull()
      await c.query(
        `insert into notfallzugriff (mandant_id, benutzer_id, objekt_id, grund, beginn, ende, angelegt_von)
         values ($1, $2, $3, 'Probe: Vertretung faellt aus', now() - interval '1 hour', now() + interval '1 day', $4)`,
        [MANDANT_NORD, ANNA, OBJEKT_43, EVA],
      )
      // Das grobe Recht traegt jetzt; die feine Zeile der Objektbearbeitung
      // gilt fuer Objekt 42 -- in 43 bleibt sie geschlossen, bis eine Zeile
      // ohne Objektbindung oder fuer 43 sie oeffnet.
      const p = await pruefung(c, LAUF_0002, STUFE_SACHLICH, TYP_SACHLICH, ANNA)
      expect(p.grund).not.toMatch(/„stempeln“/)
    })
  })
})

describe('Stempelrechte: Rueckfall auf den Traeger der Aufgabe', () => {
  /** Ein neuer Stempeltyp an der Sachlichen Pruefung, den keine Zeile nennt. */
  async function typOhneZeile(c: PoolClient): Promise<string> {
    const { rows } = await c.query<{ id: string }>(
      `insert into stempeltyp (mandant_id, name, kurzcode, entscheidung, farbe)
       values ($1, 'ZZ Probe', 'ZZP', 'klaerung', '#123456') returning id`,
      [MANDANT_NORD],
    )
    await c.query('insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id) values ($1, $2)', [
      STUFE_SACHLICH,
      rows[0].id,
    ])
    return rows[0].id
  }

  it('erlaubt dem Traeger der Aufgabe einen Stempeltyp, den keine Zeile nennt -- als Rueckfall', async () => {
    await probe(async (c) => {
      const typ = await typOhneZeile(c)
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, typ, ANNA)).toEqual({ grund: null, grundlage: 'rueckfall' })
    })
  })

  it('verwehrt den Rueckfall, wer die Aufgabe nicht traegt', async () => {
    await probe(async (c) => {
      const typ = await typOhneZeile(c)
      const p = await pruefung(c, LAUF_0001, STUFE_SACHLICH, typ, BERND)
      expect(p.grund).toMatch(/tragen die Aufgabe nicht/)
    })
  })

  it('beendet den Rueckfall mit der ersten Zeile, die den Stempeltyp nennt -- auch fuer den Traeger', async () => {
    await probe(async (c) => {
      const typ = await typOhneZeile(c)
      await c.query('insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [typ, ROLLE_BUCHHALTUNG])
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, typ, ANNA)).grund).toMatch(/kein Stempelrecht/)
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, typ, BERND)).toEqual({ grund: null, grundlage: 'recht' })
    })
  })
})

describe('Stempelrechte: Achsen und Funktionstraeger', () => {
  it('gilt mit Eingrenzung auf eine Ablage nur dort', async () => {
    await probe(async (c) => {
      // Buchhaltung bekommt Sachlich richtig -- aber nur in der Ablage Kundenrechnungen.
      const { rows } = await c.query<{ id: string }>(
        "select id from ablage where mandant_id = $1 and kurzcode = 'KR'",
        [MANDANT_NORD],
      )
      await c.query('insert into stempel_recht (stempeltyp_id, rolle_id, ablage_id) values ($1, $2, $3)', [
        TYP_SACHLICH,
        ROLLE_BUCHHALTUNG,
        rows[0].id,
      ])
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
      await c.query('insert into stempel_recht (stempeltyp_id, rolle_id, belegart) values ($1, $2, $3)', [
        TYP_SACHLICH,
        ROLLE_BUCHHALTUNG,
        'rechnung',
      ])
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).toEqual({ grund: null, grundlage: 'recht' })
    })
  })

  it('oeffnet fuer Objektzustaendige -- und schliesst, wenn die Zustaendigkeit endet', async () => {
    await probe(async (c) => {
      await c.query(
        "insert into stempel_recht (stempeltyp_id, traeger) values ($1, 'objektzustaendig')",
        [TYP_SACHLICH],
      )
      // Bernd ist nirgends zustaendig -- noch nicht.
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
      const { rows } = await c.query<{ id: string }>(
        `insert into objekt_zustaendigkeit (objekt_id, benutzer_id, art, gueltig_von)
         values ($1, $2, 'vertretung', current_date - 10) returning id`,
        [OBJEKT_42, BERND],
      )
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).toEqual({ grund: null, grundlage: 'recht' })
      // Nur Hauptverantwortliche: Bernd ist Vertretung.
      await c.query('update stempel_recht set gueltig_bis = now() where traeger = $1 and stempeltyp_id = $2', [
        'objektzustaendig',
        TYP_SACHLICH,
      ])
      await c.query(
        "insert into stempel_recht (stempeltyp_id, traeger, zustaendigkeit_art) values ($1, 'objektzustaendig', 'hauptverantwortlich')",
        [TYP_SACHLICH],
      )
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
      // Beide: wieder offen; Zustaendigkeit beendet: wieder zu.
      await c.query(
        "insert into stempel_recht (stempeltyp_id, traeger, zustaendigkeit_art) values ($1, 'objektzustaendig', 'vertretung')",
        [TYP_SACHLICH],
      )
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toBeNull()
      await c.query('update objekt_zustaendigkeit set gueltig_bis = current_date - 1 where id = $1', [rows[0].id])
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
    })
  })

  it('blendet mit dem Schalter am Objekt die Hauszeilen aus; es gelten nur noch Objektzeilen', async () => {
    await probe(async (c) => {
      await c.query('update objekt set stempelrechte_eigen = true where id = $1', [OBJEKT_42])
      // Annas Hauszeile gilt nicht mehr; sie traegt die Aufgabe -> Rueckfall.
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).toEqual({ grund: null, grundlage: 'rueckfall' })
      // Eine Objektzeile fuer die Buchhaltung beendet den Rueckfall im Objekt.
      await c.query('insert into stempel_recht (stempeltyp_id, rolle_id, objekt_id) values ($1, $2, $3)', [
        TYP_SACHLICH,
        ROLLE_BUCHHALTUNG,
        OBJEKT_42,
      ])
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).grund).toMatch(/kein Stempelrecht/)
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).toEqual({ grund: null, grundlage: 'recht' })
      // In Objekt 43 gilt das Haus weiter: Annas Zeile reicht dort ohnehin nicht (Zuweisung nur 42).
      expect((await pruefung(c, LAUF_0002, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
    })
  })

  it('zaehlt eine beendete Zeile nicht mehr -- wohl aber zu dem Zeitpunkt, zu dem sie galt', async () => {
    await probe(async (c) => {
      await c.query(
        "insert into stempel_recht (stempeltyp_id, rolle_id, gueltig_von) values ($1, $2, now() - interval '2 days')",
        [TYP_SACHLICH, ROLLE_BUCHHALTUNG],
      )
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toBeNull()
      await c.query(
        "update stempel_recht set gueltig_bis = now() - interval '1 hour' where stempeltyp_id = $1 and rolle_id = $2",
        [TYP_SACHLICH, ROLLE_BUCHHALTUNG],
      )
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
      const { rows } = await c.query<{ t: string }>("select (now() - interval '1 day')::text as t")
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND, rows[0].t)).grund).toBeNull()
    })
  })
})

describe('Stempelrechte: die Datenbank ist die Grenze', () => {
  it('weist ein Stempelereignis ohne Stempelrecht ab, auch bei direktem insert', async () => {
    await probe(async (c) => {
      await als(c, ANNA)
      await expect(
        c.query(
          `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung)
           values ($1, $2, $3, $4, 'freigabe')`,
          [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_FREIGEGEBEN],
        ),
      ).rejects.toThrow(/nicht zur Wahl|kein Stempelrecht/)
      await zurueck(c)
    })
  })

  it('weist ein Stempelereignis ab, wenn die Zeile dazu beendet ist', async () => {
    await probe(async (c) => {
      await c.query('update stempel_recht set gueltig_bis = now() where stempeltyp_id = $1 and rolle_id = $2', [
        TYP_SACHLICH,
        ROLLE_OB,
      ])
      await als(c, ANNA)
      await expect(
        c.query(
          `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung)
           values ($1, $2, $3, $4, 'freigabe')`,
          [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH],
        ),
      ).rejects.toThrow(/kein Stempelrecht/)
      await zurueck(c)
    })
  })

  it('laesst das Systemereignis verfallen ohne Stempelrecht durch', async () => {
    await probe(async (c) => {
      // Vorher ein Stempel von Anna, damit es etwas zu verfallen gibt.
      await als(c, ANNA)
      await c.query(
        `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung)
         values ($1, $2, $3, $4, 'freigabe')`,
        [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH],
      )
      await c.query('release savepoint benutzer')
      await c.query('reset role')
      await c.query('update stempel_recht set gueltig_bis = now() where stempeltyp_id = $1 and rolle_id = $2', [
        TYP_SACHLICH,
        ROLLE_OB,
      ])
      const { rowCount } = await c.query(
        `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung, kommentar)
         values ($1, $2, $3, $4, 'verfallen', 'Probe')`,
        [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH],
      )
      expect(rowCount).toBe(1)
    })
  })

  it('leitet die Traegerart aus rolle_id oder gruppe_id ab und weist Achsen aus einem fremden Haus ab', async () => {
    await probe(async (c) => {
      const { rows } = await c.query<{ traeger: string }>(
        'insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2) returning traeger',
        [TYP_FREIGEGEBEN, ROLLE_OB],
      )
      expect(rows[0].traeger).toBe('rolle')
      const { rows: fremd } = await c.query<{ id: string }>("select id from objekt where objektnummer = '99'")
      await scheitert(c, 'insert into stempel_recht (stempeltyp_id, rolle_id, objekt_id) values ($1, $2, $3)', [TYP_FREIGEGEBEN, ROLLE_OB, fremd[0].id], /nicht zum Haus/)
    })
  })

  it('aendert eine Zeile nie -- nur gueltig_bis darf einmal von null auf einen Zeitpunkt', async () => {
    await probe(async (c) => {
      const { rows } = await c.query<{ id: string }>(
        'insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2) returning id',
        [TYP_FREIGEGEBEN, ROLLE_OB],
      )
      const id = rows[0].id
      await scheitert(c, 'update stempel_recht set rolle_id = $2 where id = $1', [id, ROLLE_BUCHHALTUNG], /nicht geaendert/)
      await c.query('update stempel_recht set gueltig_bis = now() where id = $1', [id])
      await scheitert(c, "update stempel_recht set gueltig_bis = now() + interval '1 day' where id = $1", [id], /nicht mehr geaendert/)
    })
  })

  it('lehnt doppelte geltende Zeilen ab, erlaubt dieselbe Zeile aber nach dem Beenden erneut', async () => {
    await probe(async (c) => {
      await scheitert(c, 'insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [TYP_SACHLICH, ROLLE_OB], /stempel_recht_eindeutig/)
      await c.query('update stempel_recht set gueltig_bis = now() where stempeltyp_id = $1 and rolle_id = $2', [
        TYP_SACHLICH,
        ROLLE_OB,
      ])
      const { rowCount } = await c.query('insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [
        TYP_SACHLICH,
        ROLLE_OB,
      ])
      expect(rowCount).toBe(1)
    })
  })
})

describe('Stempelrechte: wer pflegt', () => {
  it('laesst nur anlegen, wer Benutzer verwalten darf', async () => {
    await probe(async (c) => {
      await als(c, ANNA)
      await expect(
        c.query('insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [TYP_FREIGEGEBEN, ROLLE_OB]),
      ).rejects.toThrow()
      await zurueck(c)
      await als(c, EVA)
      const { rowCount } = await c.query('insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2)', [
        TYP_FREIGEGEBEN,
        ROLLE_OB,
      ])
      expect(rowCount).toBe(1)
      await zurueck(c)
    })
  })

  it('laesst Objektzeilen nur fuer Objekte in Reichweite der eigenen Zuweisung anlegen', async () => {
    await probe(async (c) => {
      // Anna bekommt die Geschaeftsleitung -- aber nur fuer Objekt 42.
      await c.query(
        'insert into benutzer_rolle_objekt (benutzer_id, rolle_id, objekt_id, gueltig_von) values ($1, $2, $3, current_date)',
        [ANNA, ROLLE_GL, OBJEKT_42],
      )
      await als(c, ANNA)
      const { rowCount } = await c.query(
        'insert into stempel_recht (stempeltyp_id, rolle_id, objekt_id) values ($1, $2, $3)',
        [TYP_FREIGEGEBEN, ROLLE_OB, OBJEKT_42],
      )
      expect(rowCount).toBe(1)
      await expect(
        c.query('insert into stempel_recht (stempeltyp_id, rolle_id, objekt_id) values ($1, $2, $3)', [
          TYP_FREIGEGEBEN,
          ROLLE_OB,
          OBJEKT_43,
        ]),
      ).rejects.toThrow()
      await zurueck(c)
    })
  })

  it('loescht unter dms_app nichts -- ein delete trifft null Zeilen, die Zeile bleibt', async () => {
    await probe(async (c) => {
      await als(c, EVA)
      const { rowCount } = await c.query('delete from stempel_recht where stempeltyp_id = $1 and rolle_id = $2', [
        TYP_SACHLICH,
        ROLLE_OB,
      ])
      expect(rowCount).toBe(0)
      const { rows } = await c.query<{ n: number }>(
        'select count(*)::int as n from stempel_recht where stempeltyp_id = $1 and rolle_id = $2 and gueltig_bis is null',
        [TYP_SACHLICH, ROLLE_OB],
      )
      expect(rows[0].n).toBe(1)
      await zurueck(c)
    })
  })

  it('laesst den Schalter am Objekt nur setzen, wer Benutzer verwalten darf', async () => {
    await probe(async (c) => {
      await als(c, BERND) // Buchhaltung: stammdaten_pflegen, kein benutzer_verwalten
      await expect(c.query('update objekt set stempelrechte_eigen = true where id = $1', [OBJEKT_42])).rejects.toThrow(
        /Benutzer verwalten/,
      )
      await zurueck(c)
      await als(c, EVA)
      const { rowCount } = await c.query('update objekt set stempelrechte_eigen = true where id = $1', [OBJEKT_42])
      expect(rowCount).toBe(1)
      await zurueck(c)
    })
  })

  it('zeigt einem fremden Mandanten keine Zeile und keinen Lauf', async () => {
    const sichtbar = await alsBenutzer(DORIS, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        `select count(*)::int as n from stempel_recht sr
          join stempeltyp st on st.id = sr.stempeltyp_id where st.mandant_id = $1`,
        [MANDANT_NORD],
      )
      return rows[0].n
    })
    expect(sichtbar).toBe(0)
    await probe(async (c) => {
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, DORIS)).grund).toBe('Der Lauf ist nicht bekannt.')
    })
  })
})

describe('Stempelrechte: Knoepfe und Grenze sagen dasselbe', () => {
  it('bietet moegliche_stempel genau die Stempel an, fuer die darf_stempeln null liefert -- ueber alle offenen Aufgaben', async () => {
    const { rows: aufgaben } = await verbindungspool().query<{ lauf_id: string; stufe_id: string }>(
      `select distinct a.lauf_id, a.stufe_id
         from aufgabe a join dokument_lauf l on l.id = a.lauf_id join dokument d on d.id = l.dokument_id
        where a.status in ('offen','in_arbeit') and d.mandant_id = $1 and l.status in ('laufend','klaerung')`,
      [MANDANT_NORD],
    )
    expect(aufgaben.length).toBeGreaterThan(0)
    for (const wer of [ADMIN, ANNA, BERND, EVA]) {
      for (const a of aufgaben) {
        const [knoepfe, grenze] = await alsBenutzer(wer, async (c) => {
          const k = await c.query<{ stempeltyp_id: string }>('select stempeltyp_id from dms.moegliche_stempel($1, $2)', [
            a.lauf_id,
            a.stufe_id,
          ])
          const g = await c.query<{ id: string }>(
            `select st.id from prozessstufe_stempeltyp pst join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
              where pst.stufe_id = $2 and dms.darf_stempeln($1, $2, st.id, dms.mein_benutzer()) is null`,
            [a.lauf_id, a.stufe_id],
          )
          return [k.rows.map((r) => r.stempeltyp_id).sort(), g.rows.map((r) => r.id).sort()]
        })
        expect(knoepfe).toEqual(grenze)
      }
    }
  })
})

describe('Stempelrechte: der Editor zeigt, wer stempeln koennte', () => {
  it('nennt je Stufe und Stempeltyp die Personen, die eine Zeile oeffnet, und null Zeilen fuer den Rueckfall', async () => {
    const zeilen = await alsBenutzer(ADMIN, async (c) => {
      const { rows } = await c.query<{ stempeltyp_id: string; zeilen: number; personen: string[] }>(
        'select * from dms.stufe_stempler($1, $2, $3, null)',
        [STUFE_SACHLICH, OBJEKT_42, 'rechnung'],
      )
      return rows
    })
    const sachlich = zeilen.find((z) => z.stempeltyp_id === TYP_SACHLICH)
    expect(sachlich).toBeDefined()
    expect(sachlich!.zeilen).toBeGreaterThan(0)
    expect(sachlich!.personen).toContain('Anna Ahrens')
    expect(sachlich!.personen).not.toContain('Bernd Bruns')
    // Ohne Objekt zaehlt Annas Zuweisung (nur Objekt 42) nicht.
    const ohne = await alsBenutzer(ADMIN, async (c) => {
      const { rows } = await c.query<{ stempeltyp_id: string; personen: string[] }>(
        'select * from dms.stufe_stempler($1, null, $2, null)',
        [STUFE_SACHLICH, 'rechnung'],
      )
      return rows.find((z) => z.stempeltyp_id === TYP_SACHLICH)!.personen
    })
    expect(ohne).not.toContain('Anna Ahrens')
    await probe(async (c) => {
      const { rows: t } = await c.query<{ id: string }>(
        `insert into stempeltyp (mandant_id, name, kurzcode, entscheidung, farbe)
         values ($1, 'ZZ Probe', 'ZZP', 'klaerung', '#123456') returning id`,
        [MANDANT_NORD],
      )
      await c.query('insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id) values ($1, $2)', [STUFE_SACHLICH, t[0].id])
      await als(c, ADMIN)
      const { rows } = await c.query<{ stempeltyp_id: string; zeilen: number; personen: string[] }>(
        'select * from dms.stufe_stempler($1, $2, $3, null)',
        [STUFE_SACHLICH, OBJEKT_42, 'rechnung'],
      )
      const neu = rows.find((z) => z.stempeltyp_id === t[0].id)!
      expect(neu.zeilen).toBe(0)
      expect(neu.personen).toEqual([])
      await zurueck(c)
    })
  })

  it('liefert einem fremden Mandanten fuer die Stufe nichts', async () => {
    const zeilen = await alsBenutzer(DORIS, async (c) => {
      const { rows } = await c.query('select * from dms.stufe_stempler($1, $2, $3, null)', [STUFE_SACHLICH, OBJEKT_42, 'rechnung'])
      return rows.length
    })
    expect(zeilen).toBe(0)
  })
})

describe('Stempelrechte: Grenze gegen Umgehung (Review-Befunde)', () => {
  const EREIGNIS = `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung)
                    values ($1, $2, $3, $4, $5)`

  it('weist eine Entscheidung ab, die nicht die des Stempeltyps ist -- "Zur Klaerung" stempelt keine Freigabe', async () => {
    await probe(async (c) => {
      await als(c, BERND) // Buchhaltung darf an der Sachlichen Pruefung nur "Zur Klaerung"
      await scheitert(c, EREIGNIS, [LAUF_0001, STUFE_SACHLICH, BERND, TYP_KLAERUNG, 'freigabe'], /passt nicht zum Stempeltyp/)
      await zurueck(c)
    })
  })

  it('laesst keinen Menschen ein Systemereignis schreiben: verfallen, uebersprungen, ohne Stempeltyp', async () => {
    await probe(async (c) => {
      await als(c, ANNA)
      await scheitert(c, EREIGNIS, [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH, 'verfallen'], /nur das System/)
      await scheitert(c, EREIGNIS, [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH, 'uebersprungen'], /nur das System/)
      await scheitert(c, EREIGNIS, [LAUF_0001, STUFE_SACHLICH, ANNA, null, 'freigabe'], /nur das System/)
      await zurueck(c)
    })
  })

  it('setzt den Zeitpunkt selbst -- ein rueckdatierter Stempel trifft kein beendetes Recht', async () => {
    await probe(async (c) => {
      await c.query('update stempel_recht set gueltig_bis = now() where stempeltyp_id = $1 and rolle_id = $2', [TYP_SACHLICH, ROLLE_OB])
      await als(c, ANNA)
      await scheitert(
        c,
        `insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, stempeltyp_id, entscheidung, zeitpunkt)
         values ($1, $2, $3, $4, 'freigabe', now() - interval '2 seconds')`,
        [LAUF_0001, STUFE_SACHLICH, ANNA, TYP_SACHLICH],
        /kein Stempelrecht/,
      )
      await zurueck(c)
    })
  })

  it('schreibt die Geschichte nicht um: kein rueckdatierter Beginn, kein rueckdatiertes Ende aus einer Sitzung', async () => {
    await probe(async (c) => {
      await als(c, EVA)
      await scheitert(
        c,
        "insert into stempel_recht (stempeltyp_id, rolle_id, gueltig_von) values ($1, $2, '2020-01-01')",
        [TYP_FREIGEGEBEN, ROLLE_OB],
        /fruehestens jetzt/,
      )
      const { rows } = await c.query<{ id: string }>(
        'insert into stempel_recht (stempeltyp_id, rolle_id) values ($1, $2) returning id',
        [TYP_FREIGEGEBEN, ROLLE_OB],
      )
      await scheitert(c, "update stempel_recht set gueltig_bis = now() - interval '1 day' where id = $1", [rows[0].id], /endet fruehestens jetzt/)
      await zurueck(c)
    })
  })

  it('ist kein Orakel: aus einer fremden Sitzung gibt es weder Pruefung noch Rechte noch Traeger eines anderen Hauses', async () => {
    await alsBenutzer(DORIS, async (c) => {
      const p = await c.query<{ grund: string | null }>('select * from dms.stempel_pruefung($1, $2, $3, $4)', [
        LAUF_0001,
        STUFE_SACHLICH,
        TYP_SACHLICH,
        BERND,
      ])
      expect(p.rows[0].grund).toBe('Der Lauf ist nicht bekannt.')
      const d = await c.query<{ darf: boolean }>("select dms.darf_als($1, 'benutzer_verwalten') as darf", [ADMIN])
      expect(d.rows[0].darf).toBe(false)
      await expect(c.query('select dms.traegt_aufgabe($1, $2)', [LAUF_0001, ANNA])).rejects.toThrow(/permission denied/)
    })
  })

  it('laesst den Schalter am Objekt auch beim Anlegen nur setzen, wer Benutzer verwalten darf', async () => {
    await probe(async (c) => {
      await als(c, BERND) // stammdaten_pflegen, kein benutzer_verwalten
      await scheitert(
        c,
        `insert into objekt (mandant_id, objektnummer, bezeichnung, verwaltungsart, stempelrechte_eigen)
         values ($1, 'ZZ99', 'Probe', 'weg', true)`,
        [MANDANT_NORD],
        /Benutzer verwalten/,
      )
      await zurueck(c)
    })
  })

  it('wandert mit der Objektverantwortung: wechselt der Hauptverantwortliche, wechselt das Recht', async () => {
    await probe(async (c) => {
      await c.query('update stempel_recht set gueltig_bis = now() where stempeltyp_id = $1 and rolle_id = $2', [TYP_SACHLICH, ROLLE_OB])
      await c.query(
        "insert into stempel_recht (stempeltyp_id, traeger, zustaendigkeit_art) values ($1, 'objektzustaendig', 'hauptverantwortlich')",
        [TYP_SACHLICH],
      )
      // Anna ist hauptverantwortlich fuer 42: Recht.
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).toEqual({ grund: null, grundlage: 'recht' })
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).grund).toMatch(/kein Stempelrecht/)
      // Wechsel: Anna endet gestern, Bernd ab heute.
      await c.query(
        "update objekt_zustaendigkeit set gueltig_bis = current_date - 1 where objekt_id = $1 and benutzer_id = $2 and art = 'hauptverantwortlich'",
        [OBJEKT_42, ANNA],
      )
      await c.query(
        "insert into objekt_zustaendigkeit (objekt_id, benutzer_id, art, gueltig_von) values ($1, $2, 'hauptverantwortlich', current_date)",
        [OBJEKT_42, BERND],
      )
      expect((await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, ANNA)).grund).toMatch(/kein Stempelrecht/)
      expect(await pruefung(c, LAUF_0001, STUFE_SACHLICH, TYP_SACHLICH, BERND)).toEqual({ grund: null, grundlage: 'recht' })
    })
  })
})
