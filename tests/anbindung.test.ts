/**
 * Der Spiegeldurchgang der Anbindung (ADR 0012, Migration 20261226120000).
 *
 * Geprueft gegen eine **erfundene** Quelle, nie gegen einen echten Wirt.
 *
 * Zusicherungen:
 *   - Ein Lauf legt an, ein zweiter ueber dieselben Daten aendert nichts
 *     (idempotent ueber Mandant, Quelle, externe Kennung).
 *   - Eine Aenderung in der Quelle wird nachgezogen; was die Quelle nicht mehr
 *     liefert, wird inaktiv oder bekommt ein Ende -- nichts wird geloescht.
 *   - Ein von Hand angelegtes Objekt mit derselben Nummer wird an den Wirt
 *     gebunden, nicht verdoppelt.
 *   - Fehlt ein Bezug (Einheit zu unbekanntem Objekt), wird die Zeile
 *     uebersprungen und gezaehlt; der Lauf laeuft weiter.
 *   - Weicht die Form der Quelle ab, wird **nichts** geschrieben.
 *   - Ohne `stammdaten_pflegen` wird abgelehnt; ohne `benutzer_verwalten`
 *     werden Stammdaten gespiegelt, Benutzer nicht -- mit Befund.
 *   - Ein gesperrter Kreditor bleibt gesperrt, auch wenn der Wirt ihn aktiv nennt.
 *   - Ein fremder Mandant sieht nichts vom Spiegel und nichts von der Anbindung.
 *   - Je Mandant genau eine aktive Anbindung (E-1); anlegen nur mit Recht,
 *     nur mit Variablenpraefix DMS_ANBINDUNG_ und nur auf ein Supabase-Projekt
 *     (sonst schickte der Worker jedes Geheimnis an jede Adresse).
 *   - Liefert die Quelle fuer eine Tabelle nichts, bleibt der Bestand stehen.
 *   - Meldet der Wirt den Traeger inaktiv, bleibt er aktiv (Befund).
 *   - Ein Zustaendigkeitswechsel beendet die alte Zeile und legt eine neue an.
 *   - `anbindungen_faellig` liefert unter einer Benutzersitzung nichts;
 *     `anbindung_stillstand_vermerken` schreibt nicht fuer fremde Mandanten.
 *   - Das Laufprotokoll ist append-only; der Durchgang vermerkt Ausgang und
 *     Zaehlwerte, ein Abbruch landet mit Grund an der Anbindung.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PoolClient } from 'pg'
import { alsAnmeldung, alsBenutzer, poolSchliessen, verbindungspool } from '../src/db'
import { anbindungDurchgang, quelleFuer } from '../src/anbindung'
import { FormAbweichung } from '../src/anbindung/quelle'
import { SpiegelAbgelehnt, spiegeln } from '../src/anbindung/spiegel'
import { variableErlaubt } from '../src/anbindung/zugang'
import { anbindungAnlegen, anbindungenLaden, laeufeLaden } from '../src/stammdaten/anbindung'
import { NichtErlaubt, NichtMoeglich } from '../src/stammdaten'
import { ErfundeneQuelle, kleinesHaus } from './hilfe/erfundene-quelle'

const MANDANT = '10000000-0000-0000-0000-000000000001'
const ANNA = '20000000-0000-0000-0000-000000000001'
const BERND = '20000000-0000-0000-0000-000000000002'
const DORIS = '20000000-0000-0000-0000-000000000004'
const ADMIN = '20000000-0000-0000-0000-000000000006'

const VARIABLE = 'DMS_ANBINDUNG_ERFUNDEN'
const EINGABEN = {
  quelle: 'remas',
  bezeichnung: 'Erfundene Anbindung',
  adresse: 'https://erfunden.supabase.co',
  schluesselVariable: VARIABLE,
  externerMandant: 'erf-tenant',
}

async function alsEigentuemer<T>(aktion: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await verbindungspool().connect()
  try {
    return await aktion(c)
  } finally {
    c.release()
  }
}

/** Alles weg, was ein Lauf der erfundenen Quelle hinterlassen hat. */
async function aufraeumen(): Promise<void> {
  await alsEigentuemer(async (c) => {
    await c.query('alter table anbindung_lauf disable trigger anbindung_lauf_unveraenderlich')
    await c.query(
      `delete from anbindung_lauf where anbindung_id in (select id from anbindung where bezeichnung like 'Erfundene%')`,
    )
    await c.query('alter table anbindung_lauf enable trigger anbindung_lauf_unveraenderlich')
    await c.query(`delete from anbindung where bezeichnung like 'Erfundene%'`)
    for (const t of ['person_bezug', 'objekt_zustaendigkeit', 'vorgang', 'einheit', 'person', 'kreditor']) {
      await c.query(`delete from ${t} where sync_quelle = 'remas'`)
    }
    // Ein Seed-Benutzer kann ueber seine E-Mail an den Wirt gebunden worden
    // sein: Bindung loesen, nicht loeschen.
    await c.query(`delete from benutzer where sync_quelle = 'remas' and email like '%@erfunden.invalid'`)
    await c.query(`update benutzer set sync_quelle = null, externe_id = null, sync_stand = null where sync_quelle = 'remas'`)
    await c.query(`delete from objekt where sync_quelle = 'remas' or objektnummer like 'ERF-%'`)
  })
  delete process.env[VARIABLE]
}

async function spiegelAls(benutzer: string, quelle: ErfundeneQuelle) {
  return alsBenutzer(benutzer, (c) => spiegeln(c, MANDANT, quelle))
}

async function zaehle(sql: string, werte: unknown[] = []): Promise<number> {
  return alsEigentuemer(async (c) => Number((await c.query<{ n: string }>(sql, werte)).rows[0]!.n))
}

async function erfundeneAnbindung(): Promise<string> {
  await anbindungAnlegen(ADMIN, EINGABEN)
  const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.bezeichnung === EINGABEN.bezeichnung)
  return a!.id
}

beforeEach(aufraeumen)
afterEach(aufraeumen)
afterAll(poolSchliessen)

describe('Spiegel: anlegen und idempotent', () => {
  it('legt beim ersten Lauf an und aendert beim zweiten nichts', async () => {
    const erster = await spiegelAls(ADMIN, kleinesHaus())
    expect(erster.zaehlwerte.objekte.neu).toBe(2)
    expect(erster.zaehlwerte.einheiten.neu).toBe(3)
    expect(erster.zaehlwerte.personen.neu).toBe(2)
    expect(erster.zaehlwerte.bezuege.neu).toBe(2)
    expect(erster.zaehlwerte.firmen.neu).toBe(1)
    expect(erster.zaehlwerte.benutzer.neu).toBe(2)
    expect(erster.zaehlwerte.zustaendigkeiten.neu).toBe(1)
    expect(erster.zaehlwerte.vorgaenge.neu).toBe(2)
    expect(erster.befunde).toEqual([])

    const zweiter = await spiegelAls(ADMIN, kleinesHaus())
    for (const z of Object.values(zweiter.zaehlwerte)) {
      expect(z).toEqual({ neu: 0, geaendert: 0, uebernommen: 0, inaktiv: 0, uebersprungen: 0 })
    }
    expect(await zaehle(`select count(*) n from objekt where sync_quelle = 'remas'`)).toBe(2)
  })

  it('zieht eine Aenderung nach und setzt Verschwundenes inaktiv statt zu loeschen', async () => {
    await spiegelAls(ADMIN, kleinesHaus())

    const q = kleinesHaus()
    q.objekteListe[0]!.bezeichnung = 'Erfundene Straße 1 (umbenannt)'
    q.objekteListe.pop() // ERF-2 faellt weg
    q.einheitenListe = q.einheitenListe.filter((e) => e.objektExterneId !== 'erf-o2')
    q.vorgaengeListe = q.vorgaengeListe.filter((v) => v.objektExterneId !== 'erf-o2')
    q.bezuegeListe.pop() // der Mieter ist ausgezogen
    q.firmenListe[0]!.aktiv = false // die Firma ist im Wirt deaktiviert

    const e = await spiegelAls(ADMIN, q)
    expect(e.zaehlwerte.objekte.geaendert).toBe(1)
    expect(e.zaehlwerte.objekte.inaktiv).toBe(1)
    expect(e.zaehlwerte.bezuege.inaktiv).toBe(1)
    expect(e.zaehlwerte.firmen.geaendert).toBe(1)

    const stand = await alsEigentuemer(async (c) => ({
      objekte: (
        await c.query(
          `select objektnummer, bezeichnung, aktiv from objekt where sync_quelle = 'remas' order by objektnummer`,
        )
      ).rows,
      bezug: (
        await c.query(`select to_char(gueltig_bis, 'YYYY-MM-DD') bis from person_bezug where externe_id = 'erf-b2'`)
      ).rows[0],
      firma: (await c.query(`select status from kreditor where externe_id = 'erf-f1'`)).rows[0],
    }))
    expect(stand.objekte).toHaveLength(2)
    expect(stand.objekte[0]).toMatchObject({
      objektnummer: 'ERF-1',
      bezeichnung: 'Erfundene Straße 1 (umbenannt)',
      aktiv: true,
    })
    expect(stand.objekte[1]).toMatchObject({ objektnummer: 'ERF-2', aktiv: false })
    expect(stand.bezug).toMatchObject({ bis: new Date().toISOString().slice(0, 10) })
    expect(stand.firma).toMatchObject({ status: 'inaktiv' })
  })

  it('bindet ein von Hand angelegtes Objekt mit derselben Nummer an den Wirt, statt es zu verdoppeln', async () => {
    await alsBenutzer(ADMIN, (c) =>
      c.query(
        `insert into objekt (mandant_id, objektnummer, bezeichnung, verwaltungsart) values ($1, 'ERF-1', 'Von Hand', 'weg')`,
        [MANDANT],
      ),
    )
    const e = await spiegelAls(ADMIN, kleinesHaus())
    expect(e.zaehlwerte.objekte.uebernommen).toBe(1)
    expect(e.zaehlwerte.objekte.neu).toBe(1)
    expect(await zaehle(`select count(*) n from objekt where objektnummer = 'ERF-1'`)).toBe(1)
    const o = await alsEigentuemer(
      async (c) =>
        (await c.query(`select externe_id, sync_quelle, bezeichnung from objekt where objektnummer = 'ERF-1'`)).rows[0],
    )
    expect(o).toMatchObject({ externe_id: 'erf-o1', sync_quelle: 'remas', bezeichnung: 'Erfundene Straße 1' })
  })

  it('ueberspringt, was auf einen unbekannten Bezug zeigt, und laeuft weiter', async () => {
    const q = kleinesHaus()
    q.einheitenListe.push({
      externeId: 'erf-e9',
      objektExterneId: 'erf-o-gibt-es-nicht',
      nummer: 'X',
      lage: null,
      typ: 'sonstige',
      mea: null,
      wohnflaeche: null,
    })
    const e = await spiegelAls(ADMIN, q)
    expect(e.zaehlwerte.einheiten.neu).toBe(3)
    expect(e.zaehlwerte.einheiten.uebersprungen).toBe(1)
    expect(e.befunde.join(' ')).toContain('1 einheiten')
  })

  it('laesst den Bestand stehen, wenn die Quelle fuer eine Tabelle nichts liefert', async () => {
    await spiegelAls(ADMIN, kleinesHaus())
    const leer = new ErfundeneQuelle()
    const e = await spiegelAls(ADMIN, leer)
    for (const z of Object.values(e.zaehlwerte)) expect(z.inaktiv).toBe(0)
    expect(e.befunde.some((b) => b.startsWith('objekte: Die Quelle lieferte nichts'))).toBe(true)
    expect(await zaehle(`select count(*) n from objekt where sync_quelle = 'remas' and aktiv`)).toBe(2)
    expect(await zaehle(`select count(*) n from person_bezug where sync_quelle = 'remas' and gueltig_bis is null`)).toBe(2)
  })

  it('beendet bei einem Zustaendigkeitswechsel die alte Zeile und legt eine neue an', async () => {
    await spiegelAls(ADMIN, kleinesHaus())
    const q = kleinesHaus()
    q.zustaendigkeitenListe = [{ externeId: 'erf-o1:erf-u2', objektExterneId: 'erf-o1', benutzerExterneId: 'erf-u2' }]
    const e = await spiegelAls(ADMIN, q)
    expect(e.zaehlwerte.zustaendigkeiten).toMatchObject({ neu: 1, inaktiv: 1 })
    const zeilen = await alsEigentuemer(
      async (c) =>
        (
          await c.query(
            `select zu.externe_id, zu.gueltig_bis is null as offen
               from objekt_zustaendigkeit zu join objekt o on o.id = zu.objekt_id
              where o.objektnummer = 'ERF-1' and zu.sync_quelle = 'remas' order by zu.externe_id`,
          )
        ).rows,
    )
    expect(zeilen).toEqual([
      { externe_id: 'erf-o1:erf-u1', offen: false },
      { externe_id: 'erf-o1:erf-u2', offen: true },
    ])
  })

  it('laesst einen gesperrten Kreditor gesperrt, auch wenn der Wirt ihn aktiv nennt', async () => {
    await spiegelAls(ADMIN, kleinesHaus())
    await alsEigentuemer((c) => c.query(`update kreditor set status = 'gesperrt' where externe_id = 'erf-f1'`))
    await spiegelAls(ADMIN, kleinesHaus())
    const k = await alsEigentuemer(
      async (c) => (await c.query(`select status from kreditor where externe_id = 'erf-f1'`)).rows[0],
    )
    expect(k).toMatchObject({ status: 'gesperrt' })
  })
})

describe('Spiegel: Form und Rechte', () => {
  it('schreibt nichts, wenn die Form der Quelle abweicht', async () => {
    const q = kleinesHaus()
    q.abweichungen = ['einheiten: column einheiten.mea does not exist']
    await expect(spiegelAls(ADMIN, q)).rejects.toBeInstanceOf(FormAbweichung)
    expect(await zaehle(`select count(*) n from objekt where sync_quelle = 'remas'`)).toBe(0)
  })

  it('lehnt einen Traeger ohne stammdaten_pflegen ab', async () => {
    await expect(spiegelAls(ANNA, kleinesHaus())).rejects.toBeInstanceOf(SpiegelAbgelehnt)
    expect(await zaehle(`select count(*) n from objekt where sync_quelle = 'remas'`)).toBe(0)
  })

  it('spiegelt ohne benutzer_verwalten die Stammdaten, aber keine Benutzer -- mit Befund', async () => {
    const e = await spiegelAls(BERND, kleinesHaus())
    expect(e.zaehlwerte.objekte.neu).toBe(2)
    expect(e.zaehlwerte.benutzer.neu).toBe(0)
    // Ohne Benutzer gibt es auch keine Zustaendigkeit: sie zeigt auf einen.
    expect(e.zaehlwerte.zustaendigkeiten.uebersprungen).toBe(1)
    expect(e.befunde.some((b) => b.includes('Benutzer nicht gespiegelt'))).toBe(true)
    expect(await zaehle(`select count(*) n from benutzer where sync_quelle = 'remas'`)).toBe(0)
  })

  it('haelt den Traeger aktiv, auch wenn der Wirt ihn inaktiv meldet -- mit Befund', async () => {
    const admin = await alsEigentuemer(
      async (c) => (await c.query<{ email: string }>('select email from benutzer where id = $1', [ADMIN])).rows[0]!,
    )
    const q = kleinesHaus()
    q.benutzerListe.push({ externeId: 'erf-admin', name: 'Admin im Wirt', email: admin.email, kuerzel: null, aktiv: false })
    const e = await spiegelAls(ADMIN, q)
    expect(e.befunde.some((b) => b.includes('Träger der Anbindung als inaktiv'))).toBe(true)
    const stand = await alsEigentuemer(
      async (c) => (await c.query('select aktiv, externe_id from benutzer where id = $1', [ADMIN])).rows[0],
    )
    expect(stand).toMatchObject({ aktiv: true, externe_id: 'erf-admin' })
    // Und der naechste Lauf unter demselben Traeger traegt weiterhin.
    expect((await spiegelAls(ADMIN, q)).zaehlwerte.objekte.neu).toBe(0)
  })

  it('gibt einem gespiegelten Benutzer keine Rolle', async () => {
    await spiegelAls(ADMIN, kleinesHaus())
    expect(
      await zaehle(
        `select count(*) n from benutzer_rolle_objekt bro join benutzer b on b.id = bro.benutzer_id where b.sync_quelle = 'remas'`,
      ),
    ).toBe(0)
  })
})

describe('Mandantentrennung', () => {
  it('zeigt einem fremden Mandanten nichts vom Spiegel', async () => {
    await spiegelAls(ADMIN, kleinesHaus())
    const zaehlen = (c: PoolClient, tabelle: string) =>
      c
        .query<{ n: string }>(`select count(*) n from ${tabelle} where sync_quelle = 'remas'`)
        .then((r) => Number(r.rows[0]!.n))
    const fremd = await alsBenutzer(DORIS, async (c) => ({
      objekte: await zaehlen(c, 'objekt'),
      personen: await zaehlen(c, 'person'),
      vorgaenge: await zaehlen(c, 'vorgang'),
      benutzer: await zaehlen(c, 'benutzer'),
      einheiten: await zaehlen(c, 'einheit'),
    }))
    expect(fremd).toEqual({ objekte: 0, personen: 0, vorgaenge: 0, benutzer: 0, einheiten: 0 })
    expect(await alsBenutzer(ADMIN, (c) => zaehlen(c, 'objekt'))).toBe(2)
  })

  it('zeigt einem fremden Mandanten weder Anbindung noch Laeufe', async () => {
    await erfundeneAnbindung()
    expect((await anbindungenLaden(DORIS)).filter((a) => a.bezeichnung.startsWith('Erfundene'))).toHaveLength(0)
    expect((await anbindungenLaden(ADMIN)).filter((a) => a.bezeichnung.startsWith('Erfundene'))).toHaveLength(1)
    expect(await laeufeLaden(DORIS)).toHaveLength(0)
  })
})

describe('Anbindung als Stammdatum', () => {
  it('erlaubt je Mandant genau eine aktive Anbindung (E-1)', async () => {
    await anbindungAnlegen(ADMIN, EINGABEN)
    await expect(anbindungAnlegen(ADMIN, { ...EINGABEN, bezeichnung: 'Erfundene Zweite' })).rejects.toBeInstanceOf(
      NichtMoeglich,
    )
  })

  it('legt nur an, wer Stammdaten pflegt', async () => {
    await expect(anbindungAnlegen(ANNA, EINGABEN)).rejects.toBeInstanceOf(NichtErlaubt)
  })

  it('nimmt nur Variablen mit Praefix DMS_ANBINDUNG_ und nur Supabase-Adressen -- kein Geheimnis an fremde Adressen', async () => {
    for (const schluesselVariable of ['DATABASE_URL', 'SMTP_URL', 'klein', 'DMS_S3_SCHLUESSEL']) {
      await expect(anbindungAnlegen(ADMIN, { ...EINGABEN, schluesselVariable })).rejects.toBeInstanceOf(NichtMoeglich)
    }
    for (const adresse of [
      'http://erfunden.supabase.co',
      'https://angreifer.invalid',
      'https://erfunden.supabase.co.angreifer.invalid',
      'https://erfunden.supabase.co/rest/v1',
      'https://nutzer:pass@erfunden.supabase.co',
    ]) {
      await expect(anbindungAnlegen(ADMIN, { ...EINGABEN, adresse })).rejects.toBeInstanceOf(NichtMoeglich)
    }
    expect(await zaehle(`select count(*) n from anbindung where bezeichnung like 'Erfundene%'`)).toBe(0)
  })

  it('verraet fuer fremde Variablennamen nicht, ob sie gesetzt sind', async () => {
    await erfundeneAnbindung()
    // Seit Migration 20261226130000 haelt die Datenbank das Praefix selbst
    // fest -- ein fremder Name kommt auch am Code vorbei nicht hinein.
    await expect(
      alsEigentuemer((c) =>
        c.query(`update anbindung set schluessel_variable = 'DATABASE_URL' where bezeichnung = $1`, [EINGABEN.bezeichnung]),
      ),
    ).rejects.toThrow(/anbindung_variablen_praefix/)
    // Und der Code prueft trotzdem noch einmal: Eine Zeile mit erlaubtem,
    // aber nicht gesetztem Namen sagt "fehlt", nie etwas ueber andere Variablen.
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.bezeichnung === EINGABEN.bezeichnung)
    expect(a!.schluesselVorhanden).toBe(false)
    expect(variableErlaubt('DATABASE_URL')).toBe(false)
  })

  it('sagt, ob die Umgebungsvariable gesetzt ist -- nie ihren Wert', async () => {
    await erfundeneAnbindung()
    let [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.bezeichnung === EINGABEN.bezeichnung)
    expect(a!.schluesselVorhanden).toBe(false)
    process.env[VARIABLE] = 'geheim'
    ;[a] = (await anbindungenLaden(ADMIN)).filter((x) => x.bezeichnung === EINGABEN.bezeichnung)
    expect(a!.schluesselVorhanden).toBe(true)
    expect(JSON.stringify(a)).not.toContain('geheim')
  })
})

describe('Durchgang und Laufprotokoll', () => {
  it('spiegelt die faellige Anbindung und vermerkt den Lauf mit Zaehlwerten', async () => {
    const id = await erfundeneAnbindung()
    const e = await anbindungDurchgang(() => kleinesHaus())
    expect(e).toMatchObject({ anbindungen: 1, getragen: 1, befunde: 0, gescheitert: 0 })

    const laeufe = (await laeufeLaden(ADMIN)).filter((l) => l.anbindungId === id)
    expect(laeufe).toHaveLength(1)
    expect(laeufe[0]!.ausgang).toBe('getragen')
    expect(laeufe[0]!.zaehlwerte.objekte).toMatchObject({ neu: 2 })
    expect(laeufe[0]!.fehler).toBeNull()

    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.zuletztErfolg).not.toBeNull()
    expect(a!.letzterFehler).toBeNull()

    // Nicht mehr faellig: ein zweiter Durchgang findet nichts.
    expect((await anbindungDurchgang(() => kleinesHaus())).anbindungen).toBe(0)
  })

  it('vermerkt einen Abbruch mit Grund an der Anbindung und schreibt nichts', async () => {
    const id = await erfundeneAnbindung()
    const e = await anbindungDurchgang(() => {
      const q = kleinesHaus()
      q.abweichungen = ['objekte: Tabelle fehlt']
      return q
    })
    expect(e).toMatchObject({ anbindungen: 1, gescheitert: 1 })
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.letzterFehler).toContain('andere Form')
    expect(a!.zuletztErfolg).toBeNull()
    const [lauf] = (await laeufeLaden(ADMIN)).filter((l) => l.anbindungId === id)
    expect(lauf!.ausgang).toBe('abgebrochen')
    expect(await zaehle(`select count(*) n from objekt where sync_quelle = 'remas'`)).toBe(0)
  })

  it('haelt an, wenn die Umgebungsvariable fehlt -- der Satz nennt den Namen, nie einen Wert', async () => {
    const id = await erfundeneAnbindung()
    const e = await anbindungDurchgang()
    expect(e.gescheitert).toBe(1)
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.letzterFehler).toContain(VARIABLE)
  })

  it('prueft die Grenze im Worker noch einmal -- eine an der Maske vorbei geaenderte Zeile liest nichts', async () => {
    const id = await erfundeneAnbindung()
    process.env[VARIABLE] = 'geheim'
    await alsEigentuemer((c) =>
      c.query(`update anbindung set adresse = 'https://angreifer.invalid' where id = $1`, [id]),
    )
    // Echte Fabrik (quelleFuer): Die Anbindung ist faellig, der Lauf bricht
    // vor dem ersten Lesen ab, der Grund steht an der Anbindung.
    const e = await anbindungDurchgang()
    expect(e).toMatchObject({ anbindungen: 1, gescheitert: 1 })
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.letzterFehler).toContain('Supabase-Projekt')
    expect(a!.letzterFehler).not.toContain('geheim')

    const grund = { anbindungId: id, mandantId: MANDANT, quelle: 'remas' as const, externerMandant: 'x', traegerId: ADMIN, traegerAktiv: true }
    expect(() => quelleFuer({ ...grund, adresse: 'https://erfunden.supabase.co', schluesselVariable: 'DATABASE_URL' })).toThrow(/DMS_ANBINDUNG_/)
    expect(() => quelleFuer({ ...grund, adresse: 'https://erfunden.supabase.co', schluesselVariable: VARIABLE })).not.toThrow()
  })

  it('liefert faellige Anbindungen nur ohne Benutzer -- eine Sitzung sieht keine fremden Adressen', async () => {
    await erfundeneAnbindung()
    const ohne = await alsAnmeldung(async (c) => (await c.query('select * from dms.anbindungen_faellig(20)')).rowCount)
    const mit = await alsBenutzer(ADMIN, async (c) => (await c.query('select * from dms.anbindungen_faellig(20)')).rowCount)
    expect(ohne).toBeGreaterThanOrEqual(1)
    expect(mit).toBe(0)
  })

  it('laesst einen Stillstand nicht aus einem fremden Mandanten vermerken', async () => {
    const id = await erfundeneAnbindung()
    const fremd = await alsBenutzer(DORIS, async (c) =>
      (await c.query<{ ok: boolean }>('select dms.anbindung_stillstand_vermerken($1, $2) as ok', [id, 'Fremder Text'])).rows[0]!.ok,
    )
    expect(fremd).toBe(false)
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.letzterFehler).toBeNull()
    expect(a!.zuletztGeprueft).toBeNull()
  })

  it('schreibt Befunde eines getragenen Laufs in den Lauf, nicht rot an die Anbindung', async () => {
    const id = await erfundeneAnbindung()
    await anbindungDurchgang(() => {
      const q = kleinesHaus()
      q.einheitenListe.push({ externeId: 'erf-e9', objektExterneId: 'nirgends', nummer: 'X', lage: null, typ: 'sonstige', mea: null, wohnflaeche: null })
      return q
    })
    const [a] = (await anbindungenLaden(ADMIN)).filter((x) => x.id === id)
    expect(a!.letzterFehler).toBeNull()
    const [lauf] = (await laeufeLaden(ADMIN)).filter((l) => l.anbindungId === id)
    expect(lauf!.ausgang).toBe('befunde')
    expect(lauf!.fehler).toContain('1 einheiten')
  })

  it('ist append-only: ein Lauf laesst sich weder aendern noch loeschen', async () => {
    await erfundeneAnbindung()
    await anbindungDurchgang(() => kleinesHaus())
    await alsEigentuemer(async (c) => {
      await expect(c.query(`update anbindung_lauf set ausgang = 'getragen' where ausgang <> 'x'`)).rejects.toThrow(
        /append-only/,
      )
      await expect(c.query(`delete from anbindung_lauf`)).rejects.toThrow(/append-only/)
    })
  })

  it('laesst einen Lauf nur fuer eine Anbindung des eigenen Mandanten vermerken', async () => {
    const id = await erfundeneAnbindung()
    await expect(
      alsBenutzer(DORIS, (c) =>
        c.query(`select dms.anbindung_lauf_vermerken($1, now(), 'getragen', '{}'::jsonb, null)`, [id]),
      ),
    ).rejects.toThrow(/eigenen Mandanten/)
  })
})
