/**
 * Die Schnittstelle zum Hausverwaltungssystem (ADR 0012).
 *
 * Der Kern kennt **eine** Schnittstelle und kein System: Was ein Wirt
 * liefert, kommt als Folge gewöhnlicher Datensätze mit externer Kennung
 * herein, und der Spiegel ([spiegel.ts](./spiegel.ts)) schreibt sie in die
 * DMS-Tabellen. Je Wirt gibt es eine Umsetzung (`remas/`, später
 * `realesos/`); keine Tabelle eines Wirts kommt in einer Abfrage des Kerns
 * vor.
 *
 * Die Werte sind bereits die des DMS: `art`, `typ` und `status` tragen die
 * Werte der Check-Bedingungen in den Tabellen. Übersetzen ist Sache der
 * Umsetzung, nicht des Spiegels — sonst stünde je Wirt eine Verzweigung im
 * Kern.
 *
 * **Datensparsamkeit:** Jedes Feld hier hat einen Abnehmer im DMS. Die
 * Anschrift des Objekts braucht die Zuordnung im Text, der Bezug mit seinen
 * Zeiträumen die Mietersicht, die USt-IdNr. der Firma der Kreditorabgleich,
 * das Kürzel des Benutzers die Schriftverkehr-Verteilung. Was keinen hat,
 * steht nicht hier.
 */

export type Quellenname = 'remas' | 'realesos'

export interface Quellobjekt {
  externeId: string
  nummer: string
  bezeichnung: string
  adresse: string | null
  verwaltungsart: 'weg' | 'miet' | 'se'
  aktiv: boolean
}

export interface Quelleinheit {
  externeId: string
  objektExterneId: string
  nummer: string
  lage: string | null
  typ: 'wohnung' | 'gewerbe' | 'stellplatz' | 'sonstige'
  mea: number | null
  wohnflaeche: number | null
}

export interface Quellperson {
  externeId: string
  name: string
  email: string | null
  art: 'eigentuemer' | 'mieter' | 'beirat' | 'dienstleister' | 'sonstige'
}

/** Mietzeit oder Eigentum an einer Einheit — der `person_bezug` des DMS. */
export interface Quellbezug {
  externeId: string
  personExterneId: string
  einheitExterneId: string
  art: 'eigentuemer' | 'mieter' | 'beirat' | 'sonstige'
  /** ISO-Datum. Pflicht im DMS; die Umsetzung liefert einen belegbaren Wert oder lässt den Bezug aus. */
  gueltigVon: string
  gueltigBis: string | null
}

export interface Quellfirma {
  externeId: string
  name: string
  ustId: string | null
  email: string | null
  aktiv: boolean
}

export interface Quellbenutzer {
  externeId: string
  name: string
  email: string
  kuerzel: string | null
  aktiv: boolean
}

/** Wer ein Objekt hauptverantwortlich betreut. Je Objekt höchstens eine Person. */
export interface Quellzustaendigkeit {
  externeId: string
  objektExterneId: string
  benutzerExterneId: string
}

export interface Quellvorgang {
  externeId: string
  objektExterneId: string
  art: 'aufgabe' | 'projekt' | 'schadensfall'
  bezeichnung: string
  status: 'offen' | 'wartend' | 'abgeschlossen'
  /** ISO-Zeitpunkt oder null (dann: jetzt). */
  eroeffnetAm: string | null
  abgeschlossenAm: string | null
}

export interface Stammdatenquelle {
  readonly name: Quellenname

  /**
   * Erst die Form prüfen, dann lesen.
   *
   * Liefert die Abweichungen zwischen erwarteter und vorgefundener Form
   * (fehlende Tabelle, fehlende Spalte) als Sätze ohne Daten. Ist die Liste
   * nicht leer, schreibt der Spiegel **nichts** — ein stiller Teilspiegel
   * wäre schlimmer als keiner, und Lovable schreibt Schemata um.
   */
  formPruefen(): Promise<string[]>

  objekte(): AsyncIterable<Quellobjekt>
  einheiten(): AsyncIterable<Quelleinheit>
  personen(): AsyncIterable<Quellperson>
  bezuege(): AsyncIterable<Quellbezug>
  firmen(): AsyncIterable<Quellfirma>
  benutzer(): AsyncIterable<Quellbenutzer>
  zustaendigkeiten(): AsyncIterable<Quellzustaendigkeit>
  vorgaenge(): AsyncIterable<Quellvorgang>
}

/** Die Quelle sieht anders aus als erwartet. Nichts wurde geschrieben. */
export class FormAbweichung extends Error {
  constructor(public readonly abweichungen: string[]) {
    super(`Die Quelle hat eine andere Form als erwartet: ${abweichungen.join('; ')}`)
  }
}

/** Netz, Schlüssel, Adresse — die Quelle antwortet nicht. Nichts wurde geschrieben. */
export class QuelleNichtErreichbar extends Error {}
