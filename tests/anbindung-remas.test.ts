/**
 * Die Zuordnung Remas → DMS (src/anbindung/remas/zuordnung.ts), geprueft
 * gegen festgehaltene Zeilen -- einen Schnappschuss der Form von Remas --
 * und nicht gegen dessen Datenbank. Dazu die Remas-Quelle gegen ein
 * erfundenes `fetch`: Formpruefung, Mandantenfilter, seitenweise lesen.
 *
 * Keine Datenbank, keine echten Personendaten.
 */

import { describe, expect, it } from 'vitest'
import * as zu from '../src/anbindung/remas/zuordnung'
import { FORM } from '../src/anbindung/remas/zuordnung'
import { RemasQuelle } from '../src/anbindung/remas/quelle'
import { QuelleNichtErreichbar } from '../src/anbindung/quelle'

describe('Zuordnung Remas → DMS', () => {
  it('bildet ein Objekt mit Anschrift und Verwaltungsart ab', () => {
    const o = zu.objekt({
      id: 'o1',
      tenant_id: 't',
      objekt_nr: '4711',
      name: 'WEG Erfundene Str. 1',
      strasse: 'Erfundene Str. 1',
      plz: '00000',
      ort: 'Nirgends',
      objekttyp: 'WEG',
      mitarbeiter_id: 'p1',
      is_active: true,
    })
    expect(o).toEqual({
      externeId: 'o1',
      nummer: '4711',
      bezeichnung: 'WEG Erfundene Str. 1',
      adresse: 'Erfundene Str. 1, 00000 Nirgends',
      verwaltungsart: 'weg',
      aktiv: true,
    })
    expect(zu.objekt({ id: 'o2', objekttyp: 'Mietverwaltung', is_active: false }).verwaltungsart).toBe('miet')
    expect(zu.objekt({ id: 'o3', objekttyp: 'Sondereigentum' }).verwaltungsart).toBe('se')
    expect(zu.objekt({ id: 'o4' })).toMatchObject({
      nummer: 'o4',
      bezeichnung: 'Ohne Bezeichnung',
      adresse: null,
      aktiv: true,
    })
  })

  it('liest den Einheitstyp aus der Nutzung und nimmt Gewerbeflaeche, wenn keine Wohnflaeche da ist', () => {
    expect(
      zu.einheit({ id: 'e1', objekt_id: 'o1', einheit_nr: 'WE 1', nutzungsart: 'Wohnen', mea: '250.5', flaeche_whg: '72.3' }),
    ).toMatchObject({ typ: 'wohnung', mea: 250.5, wohnflaeche: 72.3, lage: null })
    expect(zu.einheit({ id: 'e2', objekt_id: 'o1', einheit_nr: 'G 1', nutzungstyp: 'Laden', flaeche_gew: 120 })).toMatchObject({
      typ: 'gewerbe',
      wohnflaeche: 120,
    })
    expect(zu.einheit({ id: 'e3', objekt_id: 'o1', einheit_nr: 'TG 7', nutzungsart: 'Tiefgaragenstellplatz' })).toMatchObject({
      typ: 'stellplatz',
    })
    expect(zu.einheit({ id: 'e4', objekt_id: 'o1', einheit_nr: 'K', etage: 'UG' })).toMatchObject({ typ: 'sonstige', lage: 'UG' })
  })

  it('leitet die Art der Person aus ihren Bezuegen ab: Eigentum schlaegt Miete schlaegt sonstiges', () => {
    const bezuege = [
      { person_id: 'p1', rolle: 'haupteigentuemer', is_active: true },
      { person_id: 'p1', rolle: 'mieter', is_active: true },
      { person_id: 'p2', rolle: 'hauptmieter', is_active: true },
      { person_id: 'p3', rolle: 'eigentuemer', is_active: false }, // inaktiv zaehlt nicht
    ]
    const arten = zu.personenarten(bezuege)
    expect(arten.get('p1')).toBe('eigentuemer')
    expect(arten.get('p2')).toBe('mieter')
    expect(arten.get('p3')).toBeUndefined()
    expect(zu.person({ id: 'p3', display_name: 'Erfundene Firma GmbH', typ: 'firma' }, arten)).toMatchObject({
      art: 'sonstige',
      email: null,
    })
  })

  it('braucht fuer einen Bezug einen Beginn -- notfalls den Tag, an dem Remas ihn anlegte', () => {
    expect(
      zu.bezug({ id: 'b1', person_id: 'p1', einheit_id: 'e1', rolle: 'mieter', gueltig_von: '2024-03-01', gueltig_bis: null }),
    ).toEqual({
      externeId: 'b1',
      personExterneId: 'p1',
      einheitExterneId: 'e1',
      art: 'mieter',
      gueltigVon: '2024-03-01',
      gueltigBis: null,
    })
    expect(
      zu.bezug({ id: 'b2', person_id: 'p1', einheit_id: 'e1', rolle: 'eigentuemer', created_at: '2021-06-15T10:00:00+00:00' }),
    ).toMatchObject({ art: 'eigentuemer', gueltigVon: '2021-06-15' })
    expect(zu.bezug({ id: 'b3', person_id: 'p1', einheit_id: 'e1', rolle: 'mieter' })).toBeNull()
    // Deaktiviert in Remas: beendet, mit dem Ende aus Remas -- sonst heute.
    expect(
      zu.bezug({ id: 'b4', person_id: 'p1', einheit_id: 'e1', rolle: 'mieter', gueltig_von: '2020-01-01', gueltig_bis: '2025-06-30', is_active: false }),
    ).toMatchObject({ gueltigBis: '2025-06-30' })
    expect(
      zu.bezug({ id: 'b5', person_id: 'p1', einheit_id: 'e1', rolle: 'mieter', gueltig_von: '2020-01-01', is_active: false }),
    ).toMatchObject({ gueltigBis: new Date().toISOString().slice(0, 10) })
    // Ein unbrauchbares Datum ist keins -- es landet nie in einer pg-Meldung.
    expect(zu.bezug({ id: 'b6', person_id: 'p1', einheit_id: 'e1', rolle: 'mieter', gueltig_von: 'gestern' })).toBeNull()
  })

  it('laesst ein Profil ohne E-Mail oder ohne Konto aus und nimmt sonst user_id als Kennung', () => {
    expect(
      zu.benutzer({
        id: 'pr1',
        user_id: 'u1',
        vorname: 'Erfundene',
        nachname: 'Verwalterin',
        kuerzel: 'EV',
        email: 'ev@erfunden.invalid',
        is_active: true,
      }),
    ).toEqual({ externeId: 'u1', name: 'Erfundene Verwalterin', email: 'ev@erfunden.invalid', kuerzel: 'EV', aktiv: true })
    expect(zu.benutzer({ id: 'pr2', user_id: 'u2', email: null })).toBeNull()
    expect(zu.benutzer({ id: 'pr3', user_id: null, email: 'x@erfunden.invalid' })).toBeNull()
  })

  it('loest die Zustaendigkeit ueber profiles.id → user_id auf', () => {
    const profile = new Map([['pr1', { id: 'pr1', user_id: 'u1' }]])
    expect(zu.zustaendigkeit({ id: 'o1', mitarbeiter_id: 'pr1' }, profile)).toEqual({
      externeId: 'o1:u1',
      objektExterneId: 'o1',
      benutzerExterneId: 'u1',
    })
    expect(zu.zustaendigkeit({ id: 'o1', mitarbeiter_id: 'pr-unbekannt' }, profile)).toBeNull()
    expect(zu.zustaendigkeit({ id: 'o1', mitarbeiter_id: null }, profile)).toBeNull()
  })

  it('macht aus Aufgabe, Projekt und Schaden Vorgaenge mit eindeutiger Kennung je Art', () => {
    expect(
      zu.aufgabe({
        id: 't1',
        objekt_id: 'o1',
        aufgabe: 'Dach pruefen',
        status: 'offen',
        created_at: '2026-12-01T09:00:00+00:00',
        erledigt_am: null,
      }),
    ).toMatchObject({ externeId: 'task:t1', art: 'aufgabe', status: 'offen', eroeffnetAm: '2026-12-01T09:00:00+00:00' })
    expect(
      zu.aufgabe({ id: 't2', objekt_id: 'o1', aufgabe: 'x', status: 'in Arbeit', erledigt_am: '2026-12-20T09:00:00+00:00' })
        .status,
    ).toBe('abgeschlossen')
    expect(zu.aufgabe({ id: 't3', objekt_id: 'o1', aufgabe: 'x', status: 'wartet auf Angebot' }).status).toBe('wartend')

    const po = [
      { projekt_id: 'pj1', objekt_id: 'o2', ist_hauptobjekt: false, is_active: true },
      { projekt_id: 'pj1', objekt_id: 'o1', ist_hauptobjekt: true, is_active: true },
    ]
    expect(zu.projekt({ id: 'pj1', bezeichnung: 'Fassade', status: 'laufend', start_datum: '2026-05-01' }, po)).toMatchObject({
      externeId: 'projekt:pj1',
      objektExterneId: 'o1',
      art: 'projekt',
      eroeffnetAm: '2026-05-01',
    })
    expect(zu.projekt({ id: 'pj2', bezeichnung: 'Ohne Objekt' }, po)).toBeNull()

    expect(
      zu.schaden({
        id: 's1',
        objekt_id: 'o2',
        kurzbeschreibung: null,
        schadennummer: '2026-07',
        status: 'gemeldet',
        schadendatum: '2026-11-15',
      }),
    ).toMatchObject({
      externeId: 'schaden:s1',
      art: 'schadensfall',
      bezeichnung: 'Schaden 2026-07',
      status: 'offen',
      eroeffnetAm: '2026-11-15',
    })
    expect(zu.schaden({ id: 's2', objekt_id: 'o2', status: 'reguliert' }).status).toBe('abgeschlossen')
    // Was Remas deaktiviert, ist abgeschlossen -- sonst bliebe es fuer immer offen.
    expect(zu.aufgabe({ id: 't4', objekt_id: 'o1', aufgabe: 'x', status: 'offen', is_active: false }).status).toBe('abgeschlossen')
  })
})

type Zeilen = Record<string, Array<Record<string, unknown>>>

/** Ein erfundenes PostgREST: antwortet aus Tabellen im Speicher. */
function erfundenesRemas(tabellen: Zeilen, fehlendeSpalte?: string) {
  const aufrufe: string[] = []
  const holen = (async (eingabe: string | URL | Request) => {
    const url = new URL(String(eingabe))
    aufrufe.push(url.pathname + url.search)
    const tabelle = url.pathname.split('/').pop()!
    const zeilen = tabellen[tabelle]
    if (!zeilen) return new Response('{"message":"relation does not exist"}', { status: 404 })
    const select = (url.searchParams.get('select') ?? '').split(',')
    if (fehlendeSpalte && select.includes(fehlendeSpalte)) {
      return new Response(JSON.stringify({ message: `column ${tabelle}.${fehlendeSpalte} does not exist` }), {
        status: 400,
      })
    }
    let treffer = zeilen
    const tenant = url.searchParams.get('tenant_id')
    if (tenant) treffer = treffer.filter((z) => `eq.${String(z['tenant_id'])}` === tenant)
    if (url.searchParams.get('is_active') === 'eq.true') treffer = treffer.filter((z) => z['is_active'] !== false)
    const limit = Number(url.searchParams.get('limit') ?? '1000')
    const offset = Number(url.searchParams.get('offset') ?? '0')
    return new Response(JSON.stringify(treffer.slice(offset, offset + limit)), { status: 200 })
  }) as typeof fetch
  return { holen, aufrufe }
}

function leereTabellen(): Zeilen {
  return Object.fromEntries(Object.keys(FORM).map((t) => [t, []]))
}

describe('RemasQuelle ueber die Supabase-Schnittstelle', () => {
  it('meldet fehlende Tabellen und Spalten als Abweichung, ohne Daten', async () => {
    const tabellen = leereTabellen()
    delete tabellen['projekt_objekte']
    const { holen } = erfundenesRemas(tabellen, 'mea')
    const q = new RemasQuelle({ adresse: 'https://erfunden.invalid', schluessel: 'k', mandant: 't1', holen })
    const abw = await q.formPruefen()
    expect(abw).toContain('projekt_objekte: Tabelle fehlt')
    expect(abw.some((a) => a.startsWith('einheiten: column einheiten.mea does not exist'))).toBe(true)
    expect(abw).toHaveLength(2)
  })

  it('filtert immer auf den Mandanten und liest seitenweise', async () => {
    const tabellen = leereTabellen()
    tabellen['objekte'] = [
      { id: 'o1', tenant_id: 't1', objekt_nr: '1', name: 'Eins', is_active: true },
      { id: 'o2', tenant_id: 't1', objekt_nr: '2', name: 'Zwei', is_active: true },
      { id: 'o3', tenant_id: 't1', objekt_nr: '3', name: 'Drei', is_active: true },
      { id: 'ox', tenant_id: 't2', objekt_nr: '9', name: 'Fremd', is_active: true },
    ]
    const { holen, aufrufe } = erfundenesRemas(tabellen)
    const q = new RemasQuelle({
      adresse: 'https://erfunden.invalid/',
      schluessel: 'k',
      mandant: 't1',
      holen,
      seitengroesse: 2,
    })
    const objekte: string[] = []
    for await (const o of q.objekte()) objekte.push(o.externeId)
    expect(objekte).toEqual(['o1', 'o2', 'o3'])
    expect(aufrufe).toHaveLength(2)
    expect(aufrufe.every((a) => a.includes('tenant_id=eq.t1'))).toBe(true)
    expect(aufrufe[0]).toContain('/rest/v1/objekte?')
  })

  it('nennt einen abgewiesenen Schluessel beim Namen, nicht die Adresse', async () => {
    const holen = (async () => new Response('', { status: 401 })) as typeof fetch
    const q = new RemasQuelle({ adresse: 'https://erfunden.invalid', schluessel: 'k', mandant: 't1', holen })
    await expect(q.formPruefen()).rejects.toBeInstanceOf(QuelleNichtErreichbar)
    await expect(q.formPruefen()).rejects.toThrow(/Schlüssel/)
    await expect(q.formPruefen()).rejects.not.toThrow(/erfunden\.invalid/)
  })

  it('liefert Benutzer, Zustaendigkeiten und Vorgaenge zusammenhaengend', async () => {
    const tabellen = leereTabellen()
    tabellen['profiles'] = [
      {
        id: 'pr1',
        tenant_id: 't1',
        user_id: 'u1',
        vorname: 'A',
        nachname: 'B',
        kuerzel: 'AB',
        email: 'ab@erfunden.invalid',
        is_active: true,
      },
    ]
    tabellen['objekte'] = [{ id: 'o1', tenant_id: 't1', objekt_nr: '1', name: 'Eins', mitarbeiter_id: 'pr1', is_active: true }]
    tabellen['tasks'] = [{ id: 't1', tenant_id: 't1', objekt_id: 'o1', aufgabe: 'x', status: 'offen', is_active: true }]
    tabellen['projekte'] = [{ id: 'pj1', tenant_id: 't1', bezeichnung: 'P', status: 'offen', is_active: true }]
    tabellen['projekt_objekte'] = [
      { id: 'po1', tenant_id: 't1', projekt_id: 'pj1', objekt_id: 'o1', ist_hauptobjekt: true, is_active: true },
    ]
    tabellen['versicherung_schaeden'] = [
      { id: 's1', tenant_id: 't1', objekt_id: 'o1', kurzbeschreibung: 'S', status: 'offen', is_active: true },
    ]
    const { holen } = erfundenesRemas(tabellen)
    const q = new RemasQuelle({ adresse: 'https://erfunden.invalid', schluessel: 'k', mandant: 't1', holen })
    const benutzer = []
    for await (const b of q.benutzer()) benutzer.push(b)
    expect(benutzer).toEqual([{ externeId: 'u1', name: 'A B', email: 'ab@erfunden.invalid', kuerzel: 'AB', aktiv: true }])
    const zust = []
    for await (const z of q.zustaendigkeiten()) zust.push(z)
    expect(zust).toEqual([{ externeId: 'o1:u1', objektExterneId: 'o1', benutzerExterneId: 'u1' }])
    const vorgaenge = []
    for await (const v of q.vorgaenge()) vorgaenge.push(v.externeId)
    expect(vorgaenge).toEqual(['task:t1', 'projekt:pj1', 'schaden:s1'])
  })
})
