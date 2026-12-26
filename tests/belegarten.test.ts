/**
 * Die Belegart-Werteliste steht an einer Stelle -- und die ist dieselbe
 * wie die `check`-Bedingung an `dokument.belegart` (ADR 0011).
 *
 * Vorher stand die Liste an sechs Stellen im Quelltext. Die siebte Belegart
 * waere die gewesen, bei der eine davon fehlt: ein Formular ohne die Option,
 * eine Uebernahme, die sie abweist, eine Suche, die sie nicht filtert. Jetzt
 * importieren alle `BELEGARTEN`, und dieser Test haelt die Konstante an der
 * Datenbank fest -- in beide Richtungen.
 */

import { afterAll, describe, expect, it } from 'vitest'
import { poolSchliessen, verbindungspool } from '../src/db'
import { BELEGARTEN, BELEGART_NAMEN, BELEGARTEN_MIT_RECHNUNGSFAKTEN, istBelegart } from '../src/belegarten'

afterAll(poolSchliessen)

describe('Die Belegart-Konstante', () => {
  it('entspricht der check-Bedingung an dokument.belegart', async () => {
    const c = await verbindungspool().connect()
    try {
      const { rows } = await c.query<{ def: string }>(
        "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'dokument_belegart_check'",
      )
      const def = rows[0]?.def ?? ''
      const inDb = [...def.matchAll(/'([a-z]+)'::text/g)].map((m) => m[1]!).sort()
      expect(inDb).toEqual([...BELEGARTEN].sort())
    } finally {
      c.release()
    }
  })

  it('hat fuer jede Belegart einen Namen und kennt keine fremde', () => {
    for (const b of BELEGARTEN) expect(BELEGART_NAMEN[b]).toBeTruthy()
    expect(istBelegart('dauerakte')).toBe(true)
    expect(istBelegart('vertrag')).toBe(false)
  })

  it('zaehlt Dauerakte und Schriftverkehr nicht zu den Belegarten mit Rechnungsfakten', () => {
    expect(BELEGARTEN_MIT_RECHNUNGSFAKTEN).not.toContain('dauerakte')
    expect(BELEGARTEN_MIT_RECHNUNGSFAKTEN).not.toContain('schriftverkehr')
    expect(BELEGARTEN_MIT_RECHNUNGSFAKTEN).toContain('rechnung')
  })
})
