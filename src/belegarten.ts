/**
 * Die Belegarten -- an **einer** Stelle.
 *
 * Vor ADR 0011 stand die Werteliste an sechs Stellen im Quelltext (Ablagen,
 * Uebernahme, Nachtragen, drei Oberflaechen) und in der `check`-Bedingung an
 * `dokument.belegart`. Jede neue Belegart waren sechs Aenderungen, von denen
 * eine vergessen wird. Jetzt importiert der Rest von hier, und ein Test
 * prueft die Liste gegen die Datenbank (tests/belegarten.test.ts).
 *
 * Kein Import aus `db` oder `next`: Die Datei muss in Client-Komponenten
 * genauso laden wie im Worker.
 */

export const BELEGARTEN = [
  'rechnung',
  'gutschrift',
  'mahnung',
  'kundenrechnung',
  'schriftverkehr',
  'dauerakte',
  'sonstiges',
] as const

export type Belegart = (typeof BELEGARTEN)[number]

/** Wie die Belegart in der Oberflaeche heisst. */
export const BELEGART_NAMEN: Record<Belegart, string> = {
  rechnung: 'Rechnung',
  gutschrift: 'Gutschrift',
  mahnung: 'Mahnung',
  kundenrechnung: 'Kundenrechnung',
  schriftverkehr: 'Schriftverkehr',
  dauerakte: 'Dauerakte',
  sonstiges: 'Sonstiges',
}

export function istBelegart(wert: string): wert is Belegart {
  return (BELEGARTEN as readonly string[]).includes(wert)
}

export function belegartName(belegart: string): string {
  return istBelegart(belegart) ? BELEGART_NAMEN[belegart] : belegart
}

/**
 * Belegarten mit Rechnungsfakten -- die, fuer die `rechnung_fakten` gilt
 * und die Extraktion Rechnungsfelder sucht. Schriftverkehr, Dauerakte und
 * Sonstiges haben andere oder keine Fakten.
 */
export const BELEGARTEN_MIT_RECHNUNGSFAKTEN: readonly Belegart[] = ['rechnung', 'gutschrift', 'mahnung', 'kundenrechnung']
