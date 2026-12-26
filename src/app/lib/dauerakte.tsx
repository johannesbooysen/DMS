/**
 * Dauerakte in der Belegansicht -- statt der Rechnungsdaten (ADR 0011).
 *
 * Titel, Gueltigkeit, Vertragspartner, Bauteil, Vorgaenger und Nachfolger
 * als Tabelle; darunter die Belegmerkmale des Hauses als Haken fuer alle,
 * die in der Ablage bearbeiten duerfen. Serverseitig wie der Rest; der
 * Haken ist ein Formular je Merkmal.
 */

import Link from 'next/link'
import type { Belegmerkmalstand, Dauerakte } from '@/belege/dauerakte'
import { gueltigkeitBeendenAktion, merkmalSetzenAktion } from '@/app/lib/aktionen'
import { datum } from '@/app/lib/anzeige'

function tag(iso: string | null, leer: string): string {
  return iso === null ? leer : datum.format(new Date(iso))
}

export function DauerakteDaten({
  akte,
  kompakt = false,
  dokumentId,
  beendbar = false,
}: {
  akte: Dauerakte
  kompakt?: boolean
  dokumentId?: string
  /** Archiviert, ohne Ende, und der Betrachter darf bearbeiten: Das Ende laesst sich eintragen. */
  beendbar?: boolean
}) {
  const zeilen: Array<[string, React.ReactNode, string?]> = [
    ['Titel', akte.titel ?? <span className="rot">fehlt</span>, akte.titel === null ? 'Pflicht' : undefined],
    ['Gültig ab', tag(akte.gueltigVon, 'unbekannt')],
    ['Gültig bis', tag(akte.gueltigBis, 'bis auf Weiteres'), akte.gueltigBis === null ? 'Die Aufbewahrung beginnt mit dem Ende der Gültigkeit.' : undefined],
    ['Vertragspartner', akte.vertragspartner === null ? <span className="leise">—</span> : akte.vertragspartner.name],
    ['Bauteil', akte.bauteil === null ? <span className="leise">—</span> : akte.bauteil.bezeichnung],
  ]
  if (akte.vorgaenger !== null) {
    zeilen.push(['Ersetzt', <Link key="vorgaenger" href={`/beleg/${akte.vorgaenger.id}`}>{akte.vorgaenger.titel ?? 'Vorgänger'}</Link>])
  }
  if (akte.nachfolger !== null) {
    zeilen.push(['Ersetzt durch', <Link key="nachfolger" href={`/beleg/${akte.nachfolger.id}`}>{akte.nachfolger.titel ?? 'Nachfolger'}</Link>])
  }
  return (
    <section aria-labelledby="dauerakte-titel" className={kompakt ? 'klein' : undefined}>
      <h2 id="dauerakte-titel">Dauerakte</h2>
      <table style={{ width: '100%' }}>
        <tbody>
          {zeilen.map(([feld, wert, hinweis]) => (
            <tr key={feld}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {feld}
              </th>
              <td>{wert}</td>
              <td className="klein leise">{hinweis ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {beendbar && dokumentId !== undefined && akte.gueltigBis === null && akte.titel !== null && (
        <form action={gueltigkeitBeendenAktion} className="klein" style={{ marginTop: '0.5rem' }}>
          <input type="hidden" name="dokumentId" value={dokumentId} />
          <label>
            Ende der Gültigkeit eintragen{' '}
            <input type="date" name="gueltigBis" required />
          </label>{' '}
          <button type="submit">Eintragen</button>
          <p className="leise" style={{ margin: '0.25rem 0 0' }}>
            Die eine Änderung an einer archivierten Akte — einmal, nicht vor der Archivierung. Ab dann läuft die Aufbewahrung.
          </p>
        </form>
      )}
    </section>
  )
}

/**
 * Die Belegmerkmale als Haken. Jeder Haken ist ein eigenes Formular, das
 * den Gegenwert sendet -- kein Zustand im Browser, kein Sammel-Speichern.
 */
export function Belegmerkmale({
  dokumentId,
  merkmale,
  darf,
  zurueck,
}: {
  dokumentId: string
  merkmale: Belegmerkmalstand[]
  darf: boolean
  zurueck: string
}) {
  if (merkmale.length === 0) return null
  return (
    <section aria-labelledby="merkmale-titel">
      <h2 id="merkmale-titel">Merkmale</h2>
      <ul style={{ listStyle: 'none', padding: 0, display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        {merkmale.map((m) => (
          <li key={m.id}>
            {darf ? (
              <form action={merkmalSetzenAktion} style={{ display: 'inline' }}>
                <input type="hidden" name="dokumentId" value={dokumentId} />
                <input type="hidden" name="merkmalId" value={m.id} />
                <input type="hidden" name="gesetzt" value={m.gesetzt ? 'nein' : 'ja'} />
                <input type="hidden" name="zurueck" value={zurueck} />
                <button type="submit" className="knopf-link" aria-pressed={m.gesetzt}>
                  {m.gesetzt ? '☑' : '☐'} {m.name}
                </button>
              </form>
            ) : (
              <span className={m.gesetzt ? undefined : 'leise'}>
                {m.gesetzt ? '☑' : '☐'} {m.name}
              </span>
            )}
            {m.gesetzt && m.quelle !== null && m.quelle !== 'mensch' && (
              <span className="klein leise"> ({m.quelle === 'ki' ? 'erkannt' : 'Regel'})</span>
            )}
          </li>
        ))}
      </ul>
      <p className="klein leise" style={{ marginTop: 0 }}>
        „Dauerakte“ an einem Beleg anderer Art heißt: gehört zusätzlich in die Dauerakte des Objekts.
      </p>
    </section>
  )
}
