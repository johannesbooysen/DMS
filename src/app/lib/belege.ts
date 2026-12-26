/**
 * Datenzugriff des Viewers.
 *
 * Jede Abfrage läuft über `alsBenutzer` und damit unter der RLS. Ein Beleg,
 * den der Benutzer nicht sehen darf, ist hier nicht „verboten", sondern
 * schlicht nicht vorhanden — der Unterschied ist wichtig: Eine
 * Fehlermeldung „kein Zugriff" verrät bereits, dass es den Beleg gibt.
 */

import { DateisystemAblage, type Ablage } from '@/ablage'
import { s3AusUmgebung } from '@/ablage-s3'
import { alsBenutzer } from '@/db'

/**
 * Die Ablage der Anwendung.
 *
 * S3, sobald `DMS_S3_EIMER` gesetzt ist, sonst ein Verzeichnis. Kein
 * stiller Rueckfall in die andere Richtung: Wer den Eimer setzt und die
 * Zugangsdaten vergisst, bekommt einen Fehler statt einer Ablage, die
 * klaglos ins Dateisystem schreibt.
 */
export const ABLAGE: Ablage =
  s3AusUmgebung() ?? new DateisystemAblage(process.env['DMS_ABLAGE'] ?? '.ablage')

export interface Belegkopf {
  id: string
  belegart: string
  seitenzahl: number | null
  eingangAm: string
  ampel: string | null
  objektId: string | null
  objektnummer: string | null
  ordnungsgruppe: string | null
  kreditor: string | null
  /** Kundenrechnung: der Kunde (Person). */
  kunde: string | null
  korrespondent: string | null
  betreff: string | null
  /** Dauerakte: der Titel (ADR 0011). */
  titel: string | null
  brutto: number | null
  rechnungsnummer: string | null
  paginiernummer: string | null
  ablageId: string | null
  ablage: string | null
  /** 'eingang' (aus der Belegart) oder 'mensch' (gewaehlt). */
  ablageQuelle: string | null
  /** Schriftverkehr: wichtig (Migration 20261006170000). */
  wichtig: boolean
}

export async function belegkopfLaden(
  benutzerId: string,
  dokumentId: string,
): Promise<Belegkopf | null> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, string | number | null>>(
      `select d.id, d.belegart, d.seitenzahl, d.eingang_am, d.ampel_gesamt, d.paginiernummer,
              d.ablage_id, ab.name as ablage, d.ablage_quelle, d.wichtig,
              d.objekt_id, o.objektnummer, og.name as ordnungsgruppe,
              k.name as kreditor, kp.name as kunde, f.brutto, f.rechnungsnummer,
              sv.korrespondent, sv.betreff, da.titel
         from dokument d
         left join objekt o on o.id = d.objekt_id
         left join ablage ab on ab.id = d.ablage_id
         left join ordnungsgruppe og on og.id = d.ordnungsgruppe_id
         left join rechnung_fakten f on f.dokument_id = d.id
         left join kreditor k on k.id = f.kreditor_id
         left join person kp on kp.id = f.kunde_person_id
         left join schriftverkehr_fakten sv on sv.dokument_id = d.id
         left join dauerakte_fakten da on da.dokument_id = d.id
        where d.id = $1`,
      [dokumentId],
    )
    const z = rows[0]
    if (z === undefined) return null
    return {
      id: String(z['id']),
      belegart: String(z['belegart']),
      objektId: z['objekt_id'] == null ? null : String(z['objekt_id']),
      seitenzahl: z['seitenzahl'] === null ? null : Number(z['seitenzahl']),
      eingangAm: String(z['eingang_am']),
      ampel: z['ampel_gesamt'] === null ? null : String(z['ampel_gesamt']),
      objektnummer: z['objektnummer'] === null ? null : String(z['objektnummer']),
      ordnungsgruppe: z['ordnungsgruppe'] === null ? null : String(z['ordnungsgruppe']),
      kreditor: z['kreditor'] === null ? null : String(z['kreditor']),
      kunde: z['kunde'] == null ? null : String(z['kunde']),
      korrespondent: z['korrespondent'] == null ? null : String(z['korrespondent']),
      betreff: z['betreff'] == null ? null : String(z['betreff']),
      titel: z['titel'] == null ? null : String(z['titel']),
      brutto: z['brutto'] === null ? null : Number(z['brutto']),
      rechnungsnummer: z['rechnungsnummer'] === null ? null : String(z['rechnungsnummer']),
      paginiernummer: z['paginiernummer'] == null ? null : String(z['paginiernummer']),
      ablageId: z['ablage_id'] == null ? null : String(z['ablage_id']),
      ablage: z['ablage'] == null ? null : String(z['ablage']),
      ablageQuelle: z['ablage_quelle'] == null ? null : String(z['ablage_quelle']),
      wichtig: (z['wichtig'] as unknown) === true,
    }
  })
}

/**
 * Der Ablageschlüssel einer vorgerenderten Seite.
 *
 * Der Viewer liefert ein fertiges Bild aus — gerendert wurde beim Eingang.
 * Genau darin liegt das Geschwindigkeitsversprechen des Konzepts (§1).
 */
export async function seitenbildSchluessel(
  benutzerId: string,
  dokumentId: string,
  seite: number,
  groesse: 'lesen' | 'miniatur',
): Promise<string | null> {
  return alsBenutzer(benutzerId, async (c) => {
    const muster = groesse === 'miniatur' ? '%-miniatur.webp' : '%-lesen.webp'
    const { rows } = await c.query<{ storage_key: string }>(
      `select storage_key from dokument_datei
        where dokument_id = $1 and variante = 'ansicht_webp'
          and seite = $2 and storage_key like $3
        limit 1`,
      [dokumentId, seite, muster],
    )
    return rows[0]?.storage_key ?? null
  })
}

export async function originalSchluessel(
  benutzerId: string,
  dokumentId: string,
): Promise<{
  schluessel: string
  groesse: number
  mime: string
  fassung: string | null
} | null> {
  return alsBenutzer(benutzerId, async (c) => {
    /*
     * Die archivierte Fassung kommt gleich mit -- linker Join, damit ein
     * nicht archivierter Beleg trotzdem seine Datei bekommt.
     *
     * Sie steht hier und nicht beim Aufrufer, weil sie sonst irgendwann
     * jemand vergisst: Object Lock verhindert das Ueberschreiben nicht, es
     * bewahrt nur die alte Fassung daneben auf. Ohne Kennung liefert der
     * Speicher die aktuelle -- im Normalfall dieselbe, und genau im einen
     * Fall, auf den es ankommt, die falsche.
     */
    const { rows } = await c.query<{
      storage_key: string
      groesse: string
      mime: string
      fassung: string | null
    }>(
      `select f.storage_key, f.groesse, f.mime, a.storage_fassung as fassung
         from dokument_datei f
         left join archiv_eintrag a on a.dokument_id = f.dokument_id
        where f.dokument_id = $1 and f.variante = 'original' limit 1`,
      [dokumentId],
    )
    const z = rows[0]
    if (z === undefined) return null
    return {
      schluessel: z.storage_key,
      groesse: Number(z.groesse),
      mime: z.mime,
      fassung: z.fassung,
    }
  })
}

/** Volltext einer Seite — Grundlage der Trefferhervorhebung ohne Nachladen. */
export type Aufbereitungsstand = 'laeuft' | 'gescheitert' | 'fertig'

/**
 * Wo die Aufbereitung eines Belegs steht -- fuer die Anzeige, solange keine
 * Seiten da sind. Drei Antworten, weil drei verschiedene Handgriffe folgen:
 * warten (die Seite laedt sich neu), in den Fehlerkorb gehen, oder nichts
 * (ein Beleg ohne Seiten, etwa ein Bild statt eines PDFs).
 *
 * "Gescheitert" heisst: ein offener Eintrag im Fehlerkorb. Der Status allein
 * sagt das nicht -- ein Beleg, dessen Erkennung fehlt, ist trotzdem
 * `laufend`.
 */
export async function aufbereitungsstand(benutzerId: string, dokumentId: string): Promise<Aufbereitungsstand> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ status: string; offen: boolean }>(
      `select d.status,
              exists (select 1 from verarbeitungsfehler f
                       where f.dokument_id = d.id and f.erledigt_am is null) as offen
         from dokument d where d.id = $1`,
      [dokumentId],
    )
    const d = rows[0]
    if (d === undefined) return 'fertig'
    if (d.offen) return 'gescheitert'
    return d.status === 'in_aufbereitung' ? 'laeuft' : 'fertig'
  })
}

export async function seitentextLaden(
  benutzerId: string,
  dokumentId: string,
): Promise<Array<{ seite: number; text: string; breite: number; hoehe: number }>> {
  return alsBenutzer(benutzerId, async (c) => {
    // Breite und Hoehe braucht die Layerschicht: Sie rechnet PDF-Punkte in
    // Prozent um, damit die Kaesten beim Skalieren des Bildes mitwandern.
    const { rows } = await c.query<{
      seite: number
      text: string | null
      breite: number | null
      hoehe: number | null
    }>(
      `select seite, text, breite, hoehe from dokument_seite
        where dokument_id = $1 order by seite`,
      [dokumentId],
    )
    return rows.map((r) => ({
      seite: r.seite,
      text: r.text ?? '',
      breite: Number(r.breite ?? 0),
      hoehe: Number(r.hoehe ?? 0),
    }))
  })
}

export interface Befundzeile {
  pruefung: string
  schwere: string
  hinweis: string
}

/**
 * Die Plausibilitätsbefunde eines Belegs.
 *
 * Eine rote Ampel ohne Begründung ist ein Rätsel, kein Hinweis — der
 * Bearbeiter würde selbst suchen, was auffällig ist, und das kostet mehr
 * Zeit, als die Prüfung spart.
 */
export async function befundeLaden(
  benutzerId: string,
  dokumentId: string,
): Promise<Befundzeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Befundzeile>(
      `select pruefung, schwere, hinweis from plausibilitaet_befund
        where dokument_id = $1
        order by case schwere when 'hart' then 0 when 'orange' then 1 else 2 end, pruefung`,
      [dokumentId],
    )
    return rows
  })
}
