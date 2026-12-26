/**
 * Erkennung fuer Dauerakten -- Regeln, kein Modell (ADR 0011).
 *
 * Eine Dauerakte hat keine Rechnungsfelder. Was sich aus dem Text lesen
 * laesst, sind drei Dinge: ein Titel (die erste Ueberschrift), ein Beginn
 * und ein Ende der Gueltigkeit ("gueltig ab", "Laufzeit bis",
 * "Vertragsbeginn"). Kein Modellaufruf fuer Urkunden ohne diese Woerter --
 * eine Teilungserklaerung von 1987 hat nichts, was ein Modell besser laese
 * als ein Mensch beim Ablegen.
 *
 * Was ein Mensch eingetragen hat, bleibt: Die Erkennung fuellt nur Leeres
 * (`coalesce` auf der vorhandenen Zeile), wie die Rechnungsextraktion.
 */

import type { PoolClient } from 'pg'
import type { Extraktionsbericht } from './index'
import { datumLesen } from './regeln'

const DATUM = String.raw`(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})|\d{4}-\d{2}-\d{2})`

/** Woerter, die eine Zeile als Titel ausweisen -- dieselben wie in der Belegarterkennung. */
const TITELWORT =
  /teilungserkl[äa]rung|gemeinschaftsordnung|hausordnung|verwaltervertrag|mietvertrag|versicherungsschein|police|wartungsvertrag|dienstleistungsvertrag|hausmeistervertrag|energieausweis|baugenehmigung|grundbuch|garantie|urkunde|vertrag|protokoll|bescheinigung/i

export interface Dauerakteerkennung {
  titel: string | null
  /** YYYY-MM-DD */
  gueltigVon: string | null
  gueltigBis: string | null
}

function bereinigt(zeile: string): string {
  return zeile.replace(/\s+/g, ' ').trim()
}

/** Die erste brauchbare Ueberschrift der ersten Seite. */
function titelLesen(ersteSeite: string): string | null {
  const zeilen = ersteSeite
    .split(/\r?\n/)
    .map(bereinigt)
    .filter((z) => z.length >= 4 && z.length <= 120 && /[A-Za-zÄÖÜäöüß]{3,}/.test(z))
  // Nur eine Zeile mit einem Urkundenwort im Kopf -- sonst nichts. Die erste
  // Zeile waere die Absenderfirma oder "Seite 1 von 4", und ein erfundener
  // Titel schaltete den Menschen aus: Mit Titel ist die Ampel gruen und das
  // Formular bleibt zu.
  const kopf = zeilen.slice(0, 12)
  return kopf.find((z) => TITELWORT.test(z)) ?? null
}

function datumNach(text: string, muster: RegExp): string | null {
  const m = muster.exec(text)
  return m?.[1] === undefined ? null : datumLesen(m[1])
}

export function dauerakteErkennen(seiten: ReadonlyArray<{ seite: number; text: string }>): Dauerakteerkennung {
  const geordnet = [...seiten].sort((a, b) => a.seite - b.seite)
  const text = geordnet.map((s) => s.text).join('\n')
  const titel = titelLesen(geordnet[0]?.text ?? '')
  const gueltigVon = datumNach(
    text,
    new RegExp(
      String.raw`(?:g[üu]ltig (?:ab|seit)|vertragsbeginn|mietbeginn|beginn (?:des|der) (?:miet|vertrags|versicherungs)\w*|versicherungsbeginn|laufzeit(?: vom| ab)|beginn:?)[\s\S]{0,40}?${DATUM}`,
      'i',
    ),
  )
  const gueltigBis = datumNach(
    text,
    new RegExp(
      String.raw`(?:g[üu]ltig bis|laufzeit bis|vertragsende|endet am|befristet bis|versicherungsende|ende (?:des|der) (?:miet|vertrags|versicherungs)\w*|ablauf(?:datum)?:?)[\s\S]{0,40}?${DATUM}`,
      'i',
    ),
  )
  return {
    titel,
    gueltigVon,
    // Ein Ende vor dem Beginn ist keins -- dann lieber offen lassen.
    gueltigBis: gueltigBis !== null && gueltigVon !== null && gueltigBis < gueltigVon ? null : gueltigBis,
  }
}

/**
 * Liest die Felder und schreibt sie in `dauerakte_fakten` -- ohne etwas zu
 * ueberschreiben, was schon dasteht. Ohne Titel entsteht keine Zeile: Der
 * Titel ist Pflicht, und ein erfundener waere schlimmer als ein fehlender;
 * dann traegt ihn der Mensch beim Ablegen nach.
 */
export async function dauerakteUebernehmen(
  c: PoolClient,
  dokumentId: string,
  seiten: ReadonlyArray<{ seite: number; text: string }>,
): Promise<Extraktionsbericht> {
  const e = dauerakteErkennen(seiten)
  const anzahl = [e.titel, e.gueltigVon, e.gueltigBis].filter((w) => w !== null).length

  if (e.titel !== null) {
    await c.query(
      `insert into dauerakte_fakten (dokument_id, titel, gueltig_von, gueltig_bis)
       values ($1, $2, $3::date, $4::date)
       on conflict (dokument_id) do update set
         gueltig_von = coalesce(dauerakte_fakten.gueltig_von, excluded.gueltig_von),
         gueltig_bis = coalesce(dauerakte_fakten.gueltig_bis, excluded.gueltig_bis)`,
      [dokumentId, e.titel, e.gueltigVon, e.gueltigBis],
    )
  } else if (e.gueltigVon !== null || e.gueltigBis !== null) {
    await c.query(
      `update dauerakte_fakten
          set gueltig_von = coalesce(gueltig_von, $2::date),
              gueltig_bis = coalesce(gueltig_bis, $3::date)
        where dokument_id = $1`,
      [dokumentId, e.gueltigVon, e.gueltigBis],
    )
  }

  // Die Ampel sagt, ob der Titel da ist -- mehr verlangt eine Dauerakte
  // von der Erkennung nicht. Gruen heisst "ablegbar", orange "Titel fehlt".
  const { rows } = await c.query<{ titel: string | null }>(
    'select titel from dauerakte_fakten where dokument_id = $1',
    [dokumentId],
  )
  const ampel: 'gruen' | 'orange' = (rows[0]?.titel ?? null) !== null ? 'gruen' : 'orange'
  await c.query('update dokument set ampel_extraktion = $2 where id = $1', [dokumentId, ampel])

  return { quelle: 'regel', anzahl, vertrauen: ampel === 'gruen' ? 0.9 : null, ampel }
}
