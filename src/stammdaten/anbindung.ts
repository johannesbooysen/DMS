/**
 * Die Anbindung an das Hausverwaltungssystem pflegen (ADR 0012).
 *
 * Ein Stammdatum mit zwei Besonderheiten, die eine gewöhnliche Maske falsch
 * machen würden — dieselben wie bei der Eingangsquelle:
 *
 *   * **Kein Schlüsselfeld.** Eingetragen wird der *Name* einer
 *     Umgebungsvariablen; die Seite sagt nur, ob sie auf diesem Server
 *     gesetzt ist. Ein Datenbankauszug gibt damit keinen Zugang zum Wirt her.
 *   * **Ein Wirt je Mandant** (E-1). Der eindeutige Index in der Datenbank
 *     ist die Grenze; hier wird er in einen Satz übersetzt.
 */

import type { PoolClient } from 'pg'
import { alsBenutzer } from '@/db'
import { NichtErlaubt, NichtMoeglich, mussGewirktHaben, type Eingaben } from './index'
import { adresseAbgelehnt, oberflaecheAbgelehnt, variableErlaubt } from '@/anbindung/zugang'

const text = (w: string | null | undefined): string | null => {
  const s = String(w ?? '').trim()
  return s === '' ? null : s
}
const pflicht = (w: string | null | undefined, feld: string): string => {
  const s = text(w)
  if (s === null) throw new NichtMoeglich(`${feld} darf nicht leer sein.`)
  return s
}

async function schreiben<T>(benutzerId: string, aktion: (c: PoolClient) => Promise<T>): Promise<T> {
  try {
    return await alsBenutzer(benutzerId, aktion)
  } catch (fehler) {
    const meldung = fehler instanceof Error ? fehler.message : String(fehler)
    if (meldung.includes('row-level security')) throw new NichtErlaubt('Dafür fehlt das Recht.')
    if (meldung.includes('anbindung_ein_wirt_je_mandant')) {
      throw new NichtMoeglich(
        'Es gibt schon eine aktive Anbindung. Ein Haus hat genau einen Wirt (ADR 0012, E-1) — die bestehende zuerst abschalten.',
      )
    }
    if (meldung.includes('anbindung_ein_mandant_je_wirt')) {
      throw new NichtMoeglich('Dieser Mandant im Hausverwaltungssystem ist schon an ein anderes Haus angebunden.')
    }
    if (meldung.includes('nur ein, wer Benutzer verwalten darf')) {
      throw new NichtErlaubt('Die Anmeldung über den Wirt richtet nur ein, wer Benutzer verwalten darf.')
    }
    if (meldung.includes('dasselbe JWT-Geheimnis')) {
      throw new NichtMoeglich(
        'Ein anderes Haus nutzt dasselbe Projekt mit einem anderen JWT-Geheimnis. Das Geheimnis gehört zum Projekt; beide Anbindungen nennen dieselbe Variable.',
      )
    }
    if (meldung.includes('duplicate key')) throw new NichtMoeglich('Diesen Eintrag gibt es bereits.')
    throw fehler
  }
}

export const QUELLEN: Record<string, string> = {
  remas: 'Remas (WEG-Verwaltung)',
  realesos: 'RealesOS',
}

export interface Anbindungszeile {
  id: string
  quelle: string
  bezeichnung: string
  adresse: string
  schluesselVariable: string
  /** Ist die Variable auf diesem Server gesetzt? Geprüft wird nur das, nie der Wert. */
  schluesselVorhanden: boolean
  externerMandant: string
  taktSekunden: number
  /** Ursprung der Oberfläche des Wirts; null = keine Anmeldung über den Wirt. */
  oberflaeche: string | null
  /** Name der Variablen mit dem JWT-Geheimnis; null = Schlüssel aus dem JWKS. */
  jwtVariable: string | null
  jwtVorhanden: boolean
  aktiv: boolean
  zuletztGeprueft: Date | null
  zuletztErfolg: Date | null
  letzterFehler: string | null
  traeger: string | null
  traegerAktiv: boolean
}

export async function anbindungenLaden(benutzerId: string): Promise<Anbindungszeile[]> {
  const zeilen = await alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      `select a.id, a.quelle, a.bezeichnung, a.adresse, a.schluessel_variable, a.externer_mandant,
              a.takt_sekunden, a.oberflaeche, a.jwt_variable,
              a.aktiv, a.zuletzt_geprueft, a.zuletzt_erfolg, a.letzter_fehler,
              b.name as traeger, coalesce(b.aktiv, false) as traeger_aktiv
         from anbindung a
         left join benutzer b on b.id = a.angelegt_von
        order by a.aktiv desc, a.bezeichnung`,
    )
    return rows
  })
  return zeilen.map((z) => {
    const variable = String(z['schluessel_variable'])
    const jwtVariable = z['jwt_variable'] == null ? null : String(z['jwt_variable'])
    return {
      id: String(z['id']),
      quelle: String(z['quelle']),
      bezeichnung: String(z['bezeichnung']),
      adresse: String(z['adresse']),
      schluesselVariable: variable,
      // Nur fuer erlaubte Namen nachsehen -- sonst waere die Seite ein Orakel
      // dafuer, welche Variablen der Server kennt.
      schluesselVorhanden: variableErlaubt(variable) && (process.env[variable] ?? '') !== '',
      externerMandant: String(z['externer_mandant']),
      taktSekunden: Number(z['takt_sekunden']),
      oberflaeche: z['oberflaeche'] == null ? null : String(z['oberflaeche']),
      jwtVariable,
      jwtVorhanden:
        jwtVariable !== null && variableErlaubt(jwtVariable) && (process.env[jwtVariable] ?? '') !== '',
      aktiv: z['aktiv'] === true,
      zuletztGeprueft: z['zuletzt_geprueft'] == null ? null : new Date(String(z['zuletzt_geprueft'])),
      zuletztErfolg: z['zuletzt_erfolg'] == null ? null : new Date(String(z['zuletzt_erfolg'])),
      letzterFehler: z['letzter_fehler'] == null ? null : String(z['letzter_fehler']),
      traeger: z['traeger'] == null ? null : String(z['traeger']),
      traegerAktiv: z['traeger_aktiv'] === true,
    }
  })
}

export interface Laufzeile {
  id: string
  anbindungId: string
  begonnenAm: Date
  beendetAm: Date
  ausgang: 'getragen' | 'befunde' | 'abgebrochen'
  zaehlwerte: Record<string, { neu: number; geaendert: number; uebernommen: number; inaktiv: number; uebersprungen: number }>
  fehler: string | null
}

export async function laeufeLaden(benutzerId: string, grenze = 20): Promise<Laufzeile[]> {
  const zeilen = await alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      `select id, anbindung_id, begonnen_am, beendet_am, ausgang, zaehlwerte, fehler
         from anbindung_lauf
        order by beendet_am desc
        limit $1`,
      [grenze],
    )
    return rows
  })
  return zeilen.map((z) => ({
    id: String(z['id']),
    anbindungId: String(z['anbindung_id']),
    begonnenAm: new Date(String(z['begonnen_am'])),
    beendetAm: new Date(String(z['beendet_am'])),
    ausgang: String(z['ausgang']) as Laufzeile['ausgang'],
    zaehlwerte: (z['zaehlwerte'] ?? {}) as Laufzeile['zaehlwerte'],
    fehler: z['fehler'] == null ? null : String(z['fehler']),
  }))
}

export async function anbindungAnlegen(benutzerId: string, f: Eingaben): Promise<void> {
  const quelle = pflicht(f['quelle'], 'Die Quelle')
  if (!(quelle in QUELLEN)) throw new NichtMoeglich('Diese Quelle kennt das DMS nicht.')
  const bezeichnung = pflicht(f['bezeichnung'], 'Die Bezeichnung')
  const adresse = pflicht(f['adresse'], 'Die Adresse').replace(/\/+$/, '')
  const grund = adresseAbgelehnt(adresse)
  if (grund !== null) throw new NichtMoeglich(grund)
  const variable = pflicht(f['schluesselVariable'], 'Die Umgebungsvariable')
  if (!variableErlaubt(variable)) {
    throw new NichtMoeglich(
      'Der Name der Umgebungsvariablen beginnt mit DMS_ANBINDUNG_ und besteht aus Großbuchstaben, Ziffern und Unterstrich.',
    )
  }
  const externerMandant = pflicht(f['externerMandant'], 'Der Mandant im Wirt')
  const takt = Number(text(f['taktSekunden']) ?? '900')
  if (!Number.isFinite(takt) || takt < 60) {
    throw new NichtMoeglich('Der Takt muss mindestens 60 Sekunden betragen.')
  }

  await schreiben(benutzerId, async (c) => {
    await c.query(
      `insert into anbindung (mandant_id, quelle, bezeichnung, adresse, schluessel_variable,
                              externer_mandant, takt_sekunden, angelegt_von)
       values (dms.mein_mandant(), $1, $2, $3, $4, $5, $6, dms.mein_benutzer())`,
      [quelle, bezeichnung, adresse, variable, externerMandant, takt],
    )
  })
}

/**
 * Die Anmeldung über den Wirt einrichten oder abschalten.
 *
 * Zwei Felder, beide ohne Geheimnis: der Ursprung der Oberfläche, von dem
 * Anmeldungen kommen dürfen, und der Name der Variablen mit dem
 * JWT-Geheimnis (leer: Schlüssel aus dem JWKS des Projekts). Eine leere
 * Oberfläche schaltet die Anmeldung über den Wirt ab; der Spiegel läuft
 * weiter. Setzen darf das nur, wer Benutzer verwaltet -- der Trigger
 * `anbindung_anmeldung_schutz` prüft es; hier wird nur der Satz übersetzt.
 */
export async function anbindungAnmeldungSetzen(benutzerId: string, f: Eingaben): Promise<void> {
  const id = pflicht(f['id'], 'Die Anbindung')
  let oberflaeche = text(f['oberflaeche'])
  if (oberflaeche !== null) {
    const grund = oberflaecheAbgelehnt(oberflaeche)
    if (grund !== null) throw new NichtMoeglich(grund)
    // Gespeichert wird der Ursprung, wie der Browser ihn im Origin-Kopf
    // schickt: klein, ohne Standardport, ohne Schraegstrich.
    oberflaeche = new URL(oberflaeche).origin
  }
  const jwtVariable = text(f['jwtVariable'])
  if (jwtVariable !== null && !variableErlaubt(jwtVariable)) {
    throw new NichtMoeglich(
      'Der Name der Umgebungsvariablen beginnt mit DMS_ANBINDUNG_ und besteht aus Großbuchstaben, Ziffern und Unterstrich.',
    )
  }
  await schreiben(benutzerId, async (c) => {
    const { rowCount } = await c.query(
      'update anbindung set oberflaeche = $2, jwt_variable = $3 where id = $1',
      [id, oberflaeche, jwtVariable],
    )
    mussGewirktHaben(rowCount ?? 0)
  })
}

export async function anbindungUmschalten(benutzerId: string, f: Eingaben): Promise<void> {
  const id = pflicht(f['id'], 'Die Anbindung')
  await schreiben(benutzerId, async (c) => {
    const { rowCount } = await c.query(
      // Beim Einschalten den alten Fehler löschen: Er beschreibt einen Lauf,
      // den es nicht mehr gibt.
      `update anbindung
          set aktiv = not aktiv,
              letzter_fehler = case when aktiv then letzter_fehler else null end
        where id = $1`,
      [id],
    )
    mussGewirktHaben(rowCount ?? 0)
  })
}
