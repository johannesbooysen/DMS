/**
 * Stempelrechte -- die Fachschicht der Matrix (ADR 0013).
 *
 * Eine Tabelle, geschichtet: Hauszeilen (ohne Objekt) und Objektzeilen; je
 * Zeile ein Traeger (Rolle, Gruppe, Objektzustaendige, Spezialgebiet) und
 * optionale Achsen (Ablage, Belegart, Ordnungsgruppe). Zeilen werden nie
 * geloescht, nur beendet -- "durfte er im Maerz" bleibt beantwortbar.
 *
 * Kein Recht wird hier geprueft: Anlegen und Beenden laufen unter den
 * Policies (`benutzer_verwalten`, Objektzeilen in Reichweite der eigenen
 * Zuweisung); die Wirkung wird gezaehlt (`mussGewirktHaben`). Den Schalter
 * am Objekt prueft ein Trigger.
 */

import { alsBenutzer } from '../db'
import { BELEGART_NAMEN, istBelegart } from '../belegarten'
import { NichtErlaubt, NichtMoeglich, type Eingaben } from './index'

export const TRAEGERARTEN = ['rolle', 'gruppe', 'objektzustaendig', 'spezialgebiet'] as const
export type Traegerart = (typeof TRAEGERARTEN)[number]

export const TRAEGER_NAMEN: Record<Traegerart, string> = {
  rolle: 'Rolle',
  gruppe: 'Gruppe',
  objektzustaendig: 'Objektzuständige',
  spezialgebiet: 'Spezialgebiet',
}

export interface Stempelrechtzeile {
  id: string
  stempeltypId: string
  traeger: Traegerart
  rolleId: string | null
  gruppeId: string | null
  /** Nur bei objektzustaendig: hauptverantwortlich | vertretung | null = beide. */
  zustaendigkeitArt: string | null
  ablageId: string | null
  belegart: string | null
  ordnungsgruppeId: string | null
  objektId: string | null
  gueltigVon: string
  /** Die Verfeinerung in Worten -- leer heisst: ueberall. */
  eingrenzung: string[]
}

export interface Matrix {
  stempeltypen: Array<{ id: string; name: string; entscheidung: string; farbe: string }>
  rollen: Array<{ id: string; name: string }>
  gruppen: Array<{ id: string; name: string }>
  ablagen: Array<{ id: string; name: string; kurzcode: string }>
  ordnungsgruppen: Array<{ id: string; name: string }>
  objekte: Array<{ id: string; objektnummer: string; bezeichnung: string; stempelrechteEigen: boolean }>
  /** Geltende Zeilen: Hauszeilen -- oder die des gewaehlten Objekts. */
  zeilen: Stempelrechtzeile[]
  /** Hauszeilen, die fuer das gewaehlte Objekt gelten (ohne Schalter) -- zum Vergleich. */
  hauszeilen: Stempelrechtzeile[]
}

function mussGewirktHaben(zeilen: number | null, was: string): void {
  if (zeilen === 0) {
    throw new NichtErlaubt(
      `Die Änderung hat nichts bewirkt — ${was} ist für Sie nicht möglich. ` +
        'Stempelrechte vergibt, wer Benutzer verwalten darf; Objektregeln nur für Objekte in Reichweite der eigenen Zuweisung.',
    )
  }
}

export async function darfStempelrechte(benutzerId: string): Promise<boolean> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ darf: boolean }>(`select dms.darf('benutzer_verwalten') as darf`)
    return rows[0]?.darf === true
  })
}

interface Namen {
  rollen: Map<string, string>
  gruppen: Map<string, string>
  ablagen: Map<string, string>
  ordnungsgruppen: Map<string, string>
}

function eingrenzung(z: Record<string, unknown>, n: Namen): string[] {
  const teile: string[] = []
  if (z['ablage_id'] != null) teile.push(`Ablage ${n.ablagen.get(String(z['ablage_id'])) ?? '?'}`)
  if (z['belegart'] != null) {
    const b = String(z['belegart'])
    teile.push(istBelegart(b) ? BELEGART_NAMEN[b] : b)
  }
  if (z['ordnungsgruppe_id'] != null) teile.push(`Ordnungsgruppe ${n.ordnungsgruppen.get(String(z['ordnungsgruppe_id'])) ?? '?'}`)
  if (z['zustaendigkeit_art'] === 'hauptverantwortlich') teile.push('nur Hauptverantwortliche')
  if (z['zustaendigkeit_art'] === 'vertretung') teile.push('nur Vertretung')
  return teile
}

function zeile(z: Record<string, unknown>, n: Namen): Stempelrechtzeile {
  const traeger = String(z['traeger'])
  return {
    id: String(z['id']),
    stempeltypId: String(z['stempeltyp_id']),
    traeger: (TRAEGERARTEN as readonly string[]).includes(traeger) ? (traeger as Traegerart) : 'rolle',
    rolleId: z['rolle_id'] == null ? null : String(z['rolle_id']),
    gruppeId: z['gruppe_id'] == null ? null : String(z['gruppe_id']),
    zustaendigkeitArt: z['zustaendigkeit_art'] == null ? null : String(z['zustaendigkeit_art']),
    ablageId: z['ablage_id'] == null ? null : String(z['ablage_id']),
    belegart: z['belegart'] == null ? null : String(z['belegart']),
    ordnungsgruppeId: z['ordnungsgruppe_id'] == null ? null : String(z['ordnungsgruppe_id']),
    objektId: z['objekt_id'] == null ? null : String(z['objekt_id']),
    gueltigVon: String(z['gueltig_von']),
    eingrenzung: eingrenzung(z, n),
  }
}

export async function matrixLaden(benutzerId: string, objektId: string | null): Promise<Matrix> {
  return alsBenutzer(benutzerId, async (c) => {
    const [typen, rollen, gruppen, ablagen, og, objekte] = await Promise.all([
      c.query<{ id: string; name: string; entscheidung: string; farbe: string | null }>(
        `select id, name, entscheidung, farbe from stempeltyp
          where aktiv and entscheidung not in ('eingang', 'systemaktion')
          order by entscheidung, name`,
      ),
      c.query<{ id: string; name: string }>('select id, name from rolle where aktiv order by name'),
      c.query<{ id: string; name: string }>('select id, name from gruppe where aktiv order by name'),
      c.query<{ id: string; name: string; kurzcode: string }>('select id, name, kurzcode from ablage where aktiv order by name'),
      c.query<{ id: string; name: string }>('select id, name from ordnungsgruppe where aktiv order by sortierung, name'),
      c.query<{ id: string; objektnummer: string; bezeichnung: string; stempelrechte_eigen: boolean }>(
        'select id, objektnummer, bezeichnung, stempelrechte_eigen from objekt where aktiv order by objektnummer',
      ),
    ])
    const namen: Namen = {
      rollen: new Map(rollen.rows.map((r) => [r.id, r.name])),
      gruppen: new Map(gruppen.rows.map((g) => [g.id, g.name])),
      ablagen: new Map(ablagen.rows.map((a) => [a.id, a.kurzcode])),
      ordnungsgruppen: new Map(og.rows.map((o) => [o.id, o.name])),
    }
    const { rows } = await c.query<Record<string, unknown>>(
      `select sr.* from stempel_recht sr
        where sr.gueltig_bis is null
          and (sr.objekt_id is not distinct from $1 or ($1::uuid is not null and sr.objekt_id is null))
        order by sr.gueltig_von`,
      [objektId],
    )
    const alle = rows.map((z) => zeile(z, namen))
    return {
      stempeltypen: typen.rows.map((t) => ({ ...t, farbe: t.farbe ?? '#3B4A80' })),
      rollen: rollen.rows,
      gruppen: gruppen.rows,
      ablagen: ablagen.rows,
      ordnungsgruppen: og.rows,
      objekte: objekte.rows.map((o) => ({
        id: o.id,
        objektnummer: o.objektnummer,
        bezeichnung: o.bezeichnung,
        stempelrechteEigen: o.stempelrechte_eigen,
      })),
      zeilen: objektId === null ? alle : alle.filter((z) => z.objektId === objektId),
      hauszeilen: objektId === null ? [] : alle.filter((z) => z.objektId === null),
    }
  })
}

function leerZuNull(wert: string | null | undefined): string | null {
  const w = (wert ?? '').trim()
  return w === '' ? null : w
}

/**
 * Eine Zeile anlegen. Der Traeger kommt als ein Feld `traeger` in der Form
 * `rolle:<id>`, `gruppe:<id>`, `objektzustaendig[:hauptverantwortlich|vertretung]`
 * oder `spezialgebiet` -- ein Auswahlfeld, nicht vier.
 */
export async function stempelrechtAnlegen(benutzerId: string, f: Eingaben): Promise<void> {
  const stempeltypId = leerZuNull(f['stempeltypId'])
  const traegerRoh = leerZuNull(f['traeger'])
  if (stempeltypId === null || traegerRoh === null) throw new NichtMoeglich('Stempeltyp und Träger sind Pflicht.')
  const [art, ref] = traegerRoh.split(':', 2)
  if (!(TRAEGERARTEN as readonly string[]).includes(art)) throw new NichtMoeglich('Unbekannter Träger.')
  if ((art === 'rolle' || art === 'gruppe') && (ref === undefined || ref === '')) {
    throw new NichtMoeglich('Rolle oder Gruppe fehlt.')
  }
  const belegart = leerZuNull(f['belegart'])
  if (belegart !== null && !istBelegart(belegart)) throw new NichtMoeglich('Unbekannte Belegart.')

  await alsBenutzer(benutzerId, async (c) => {
    try {
      const e = await c.query(
        `insert into stempel_recht (stempeltyp_id, traeger, rolle_id, gruppe_id, zustaendigkeit_art,
                                    ablage_id, belegart, ordnungsgruppe_id, objekt_id, angelegt_von)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, dms.mein_benutzer())`,
        [
          stempeltypId,
          art,
          art === 'rolle' ? ref : null,
          art === 'gruppe' ? ref : null,
          art === 'objektzustaendig' ? (leerZuNull(ref) ?? null) : null,
          leerZuNull(f['ablageId']),
          belegart,
          leerZuNull(f['ordnungsgruppeId']),
          leerZuNull(f['objektId']),
        ],
      )
      mussGewirktHaben(e.rowCount, 'das Anlegen')
    } catch (fehler) {
      if (fehler instanceof NichtErlaubt) throw fehler
      const code = (fehler as { code?: string }).code
      if (code === '23505') throw new NichtMoeglich('Dieses Stempelrecht gibt es schon.')
      if (code === '22P02') throw new NichtMoeglich('Eine der Angaben ist keine gültige Kennung.')
      if (code === '42501') {
        throw new NichtErlaubt('Stempelrechte vergibt, wer Benutzer verwalten darf; Objektregeln nur in Reichweite der eigenen Zuweisung.')
      }
      if (code === 'P0001') throw new NichtMoeglich((fehler as Error).message)
      throw fehler
    }
  })
}

/** Eine Zeile beenden -- nie loeschen (Trigger und Policy lassen nichts anderes zu). */
export async function stempelrechtBeenden(benutzerId: string, f: Eingaben): Promise<void> {
  const id = leerZuNull(f['id'])
  if (id === null) throw new NichtMoeglich('Keine Zeile gewählt.')
  await alsBenutzer(benutzerId, async (c) => {
    const e = await c.query(
      'update stempel_recht set gueltig_bis = now() where id = $1 and gueltig_bis is null',
      [id],
    )
    mussGewirktHaben(e.rowCount, 'das Beenden')
  })
}

/** Der Schalter am Objekt: eigene Stempelrechte statt Hausstandard. */
export async function objektStempelrechteSetzen(benutzerId: string, f: Eingaben): Promise<void> {
  const objektId = leerZuNull(f['objektId'])
  if (objektId === null) throw new NichtMoeglich('Kein Objekt gewählt.')
  const eigen = f['eigen'] === 'ja'
  await alsBenutzer(benutzerId, async (c) => {
    try {
      const e = await c.query('update objekt set stempelrechte_eigen = $2 where id = $1', [objektId, eigen])
      mussGewirktHaben(e.rowCount, 'das Umschalten')
    } catch (fehler) {
      if (fehler instanceof NichtErlaubt) throw fehler
      if ((fehler as { code?: string }).code === 'P0001') throw new NichtErlaubt((fehler as Error).message)
      throw fehler
    }
  })
}
