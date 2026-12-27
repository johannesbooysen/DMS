/**
 * Stempelrechte -- die Matrix aus Konzept 5.3 (ADR 0013).
 *
 * Zeilen sind die Stempeltypen, Spalten die Traeger: jede Rolle, jede
 * Gruppe, die Objektzustaendigen und das Spezialgebiet. Ein Haekchen ist
 * eine geltende Zeile in `stempel_recht`; steht eine Eingrenzung daran
 * (Ablage, Belegart, Ordnungsgruppe), gilt sie nur dort. Angelegt wird
 * unten in einem Formular, beendet an der Zeile -- geloescht nie.
 *
 * Mit `?objekt=` zeigt die Seite die Regeln **eines Objekts**: seine
 * eigenen Zeilen, darunter die Hauszeilen, die dort mitgelten -- oder, mit
 * dem Schalter "eigene Stempelrechte", ausdruecklich nicht mehr.
 *
 * Eigene Seite aus demselben Grund wie Benutzer und Rollen: ein anderes
 * Recht (`benutzer_verwalten`). Der Stempel-Designer verlangt
 * `prozess_konfigurieren` -- wie ein Stempel aussieht, ist Workflow; wer ihn
 * setzt, ist Rechtevergabe.
 */

import Link from 'next/link'
import { BELEGARTEN, BELEGART_NAMEN } from '@/belegarten'
import { darfStempelrechte, matrixLaden, TRAEGER_NAMEN, type Matrix, type Stempelrechtzeile } from '@/stammdaten/stempelrechte'
import { objektStempelrechteAktion, stempelrechtAnlegenAktion, stempelrechtBeendenAktion } from '@/app/lib/stammdaten-aktionen'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'
import { Seitenrahmen } from '@/app/lib/darstellung'
import { Anlegen, Auswahl, Fehler, Handlung, kopfzelle, NurLesend, nurFuerVorleser, tabelle, zelle } from '@/app/lib/stammdaten-teile'

export const dynamic = 'force-dynamic'

const HIER = '/stammdaten/stempelrechte'

interface Spalte {
  schluessel: string
  titel: string
  passt(z: Stempelrechtzeile): boolean
}

function spalten(m: Matrix): Spalte[] {
  return [
    ...m.rollen.map((r) => ({
      schluessel: `rolle:${r.id}`,
      titel: r.name,
      passt: (z: Stempelrechtzeile) => z.traeger === 'rolle' && z.rolleId === r.id,
    })),
    ...m.gruppen.map((g) => ({
      schluessel: `gruppe:${g.id}`,
      titel: `Gruppe ${g.name}`,
      passt: (z: Stempelrechtzeile) => z.traeger === 'gruppe' && z.gruppeId === g.id,
    })),
    {
      schluessel: 'objektzustaendig',
      titel: TRAEGER_NAMEN.objektzustaendig,
      passt: (z: Stempelrechtzeile) => z.traeger === 'objektzustaendig',
    },
    {
      schluessel: 'spezialgebiet',
      titel: TRAEGER_NAMEN.spezialgebiet,
      passt: (z: Stempelrechtzeile) => z.traeger === 'spezialgebiet',
    },
  ]
}

function Zelle({ zeilen, darf, zurueck }: { zeilen: Stempelrechtzeile[]; darf: boolean; zurueck: string }) {
  if (zeilen.length === 0) return <td style={{ ...zelle, textAlign: 'center' }} className="leise">–</td>
  return (
    <td style={zelle}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {zeilen.map((z) => (
          <li key={z.id} style={{ display: 'flex', gap: '0.4rem', alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span aria-hidden="true">✓</span>
            <span className="klein">{z.eingrenzung.length === 0 ? 'überall' : z.eingrenzung.join(', ')}</span>
            {darf && (
              <Handlung aktion={stempelrechtBeendenAktion} zurueck={zurueck} felder={{ id: z.id }} farbe="var(--farbe-rot)">
                beenden
              </Handlung>
            )}
          </li>
        ))}
      </ul>
    </td>
  )
}

export default async function Stempelrechte({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string; objekt?: string }>
}) {
  const benutzer = await angemeldeterBenutzer()
  const { fehler, objekt } = await searchParams
  const objektId = objekt === undefined || objekt === '' ? null : objekt
  const [darf, m] = await Promise.all([darfStempelrechte(benutzer), matrixLaden(benutzer, objektId)])
  const sp = spalten(m)
  const gewaehlt = objektId === null ? null : (m.objekte.find((o) => o.id === objektId) ?? null)
  const zurueck = objektId === null ? HIER : `${HIER}?objekt=${encodeURIComponent(objektId)}`

  const traegerOptionen = [
    ...m.rollen.map((r) => ({ wert: `rolle:${r.id}`, text: `Rolle ${r.name}` })),
    ...m.gruppen.map((g) => ({ wert: `gruppe:${g.id}`, text: `Gruppe ${g.name}` })),
    { wert: 'objektzustaendig', text: 'Objektzuständige (Hauptverantwortliche und Vertretung)' },
    { wert: 'objektzustaendig:hauptverantwortlich', text: 'Objektzuständige — nur Hauptverantwortliche' },
    { wert: 'objektzustaendig:vertretung', text: 'Objektzuständige — nur Vertretung' },
    { wert: 'spezialgebiet', text: 'Spezialgebiet des Belegs' },
  ]

  return (
    <Seitenrahmen titel="Stempelrechte">
      <Fehler text={fehler} />
      {!darf && <NurLesend was="die Stempelrechte" />}

      <p className="einleitung">
        Wer welchen Stempel setzen darf. Eine Zeile öffnet, keine schließt — Rechte sind additiv.
        Ohne Eingrenzung gilt ein Recht in jeder Ablage, Belegart und Ordnungsgruppe; mit Eingrenzung nur dort.
        Nennt <strong>keine</strong> Zeile einen Stempeltyp, darf ihn setzen, wer die Aufgabe trägt.
        Dazu kommt immer das grobe Recht „stempeln“ der Rolle (<Link href="/stammdaten/benutzer">Benutzer und Rollen</Link>).
        Wie ein Stempel aussieht, steht unter <Link href="/stammdaten/stempel">Stempel gestalten</Link>.
      </p>

      <form method="get" action={HIER} className="filterzeile" style={{ marginBottom: '1rem' }}>
        <Auswahl
          name="objekt"
          label="Regeln für"
          leer="das Haus (Hausstandard)"
          wert={objektId}
          breite="22rem"
          optionen={m.objekte.map((o) => ({
            wert: o.id,
            text: `Objekt ${o.objektnummer} — ${o.bezeichnung}${o.stempelrechteEigen ? ' (eigene Stempelrechte)' : ''}`,
          }))}
        />
        <button type="submit">Anzeigen</button>
      </form>

      {gewaehlt !== null && (
        <section
          aria-labelledby="objekt-titel"
          style={{
            background: 'var(--farbe-flaeche-leise)',
            border: '1px solid var(--farbe-linie)',
            borderRadius: '0.3rem',
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
          }}
        >
          <h2 id="objekt-titel" style={{ marginTop: 0 }}>
            Objekt {gewaehlt.objektnummer} — {gewaehlt.bezeichnung}
          </h2>
          {gewaehlt.stempelrechteEigen ? (
            <div style={{ margin: '1em 0' }}>
              <strong>Eigene Stempelrechte.</strong> Für Belege dieses Objekts gelten nur die Zeilen unten; der
              Hausstandard gilt hier nicht. Ein Stempeltyp ohne Zeile fällt auf den Träger der Aufgabe zurück.
              {darf && (
                <>
                  {' '}
                  <Handlung aktion={objektStempelrechteAktion} zurueck={zurueck} felder={{ objektId: gewaehlt.id, eigen: 'nein' }}>
                    Hausstandard wieder gelten lassen
                  </Handlung>
                </>
              )}
            </div>
          ) : (
            <div style={{ margin: '1em 0' }}>
              Objektzeilen <strong>ergänzen</strong> den Hausstandard ({m.hauszeilen.length} Hauszeilen gelten hier mit).
              {darf && (
                <>
                  {' '}
                  <Handlung aktion={objektStempelrechteAktion} zurueck={zurueck} felder={{ objektId: gewaehlt.id, eigen: 'ja' }}>
                    Nur eigene Stempelrechte gelten lassen
                  </Handlung>{' '}
                  <span className="klein leise">
                    — danach gilt für jeden Stempeltyp ohne eigene Zeile der Rückfall auf den Träger der Aufgabe.
                  </span>
                </>
              )}
            </div>
          )}
        </section>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table style={tabelle}>
          <caption style={nurFuerVorleser}>
            {gewaehlt === null ? 'Stempelrechte des Hauses' : `Stempelrechte für Objekt ${gewaehlt.objektnummer}`}
          </caption>
          <thead>
            <tr>
              <th style={kopfzelle}>Stempel</th>
              {sp.map((s) => (
                <th key={s.schluessel} style={kopfzelle}>
                  {s.titel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.stempeltypen.map((t) => {
              const eigene = m.zeilen.filter((z) => z.stempeltypId === t.id)
              const haus = m.hauszeilen.filter((z) => z.stempeltypId === t.id)
              const rueckfall = eigene.length === 0 && (gewaehlt?.stempelrechteEigen === true || haus.length === 0)
              return (
                <tr key={t.id}>
                  <th scope="row" style={{ ...zelle, textAlign: 'left', whiteSpace: 'nowrap' }}>
                    <span
                      aria-hidden="true"
                      style={{ background: t.farbe, borderRadius: '2px', display: 'inline-block', height: '0.7rem', marginRight: '0.4rem', width: '0.7rem' }}
                    />
                    {t.name}
                    {rueckfall && (
                      <>
                        <br />
                        <span className="klein leise">Rückfall: Träger der Aufgabe</span>
                      </>
                    )}
                  </th>
                  {sp.map((s) => (
                    <Zelle key={s.schluessel} zeilen={eigene.filter(s.passt)} darf={darf} zurueck={zurueck} />
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {gewaehlt !== null && !gewaehlt.stempelrechteEigen && m.hauszeilen.length > 0 && (
        <details style={{ marginTop: '0.75rem' }}>
          <summary className="klein">Hauszeilen, die für dieses Objekt mitgelten ({m.hauszeilen.length})</summary>
          <ul className="klein">
            {m.hauszeilen.map((z) => {
              const typ = m.stempeltypen.find((t) => t.id === z.stempeltypId)
              const spalte = sp.find((s) => s.passt(z))
              return (
                <li key={z.id}>
                  {typ?.name ?? '?'} — {spalte?.titel ?? TRAEGER_NAMEN[z.traeger]}
                  {z.eingrenzung.length > 0 ? ` (${z.eingrenzung.join(', ')})` : ''}
                </li>
              )
            })}
          </ul>
        </details>
      )}

      {darf && (
        <p className="klein leise">
          Eine Zeile öffnet den Stempel für ihren Träger — und beendet für diesen Stempeltyp den Rückfall auf den Träger der
          Aufgabe, auch wenn sie auf eine Ablage, Belegart oder Ordnungsgruppe eingegrenzt ist. Wird die letzte Zeile eines
          Stempeltyps beendet, gilt der Rückfall wieder.
        </p>
      )}
      {darf && (
        <Anlegen aktion={stempelrechtAnlegenAktion} zurueck={zurueck} beschriftung="Stempelrecht anlegen">
          {objektId !== null && <input type="hidden" name="objektId" value={objektId} />}
          <Auswahl name="stempeltypId" label="Stempel" optionen={m.stempeltypen.map((t) => ({ wert: t.id, text: t.name }))} breite="14rem" />
          <Auswahl name="traeger" label="Träger" optionen={traegerOptionen} breite="22rem" />
          <Auswahl name="ablageId" label="Nur in Ablage" leer="alle" optionen={m.ablagen.map((a) => ({ wert: a.id, text: a.name }))} breite="12rem" />
          <Auswahl name="belegart" label="Nur bei Belegart" leer="alle" optionen={BELEGARTEN.map((b) => ({ wert: b, text: BELEGART_NAMEN[b] }))} breite="11rem" />
          <Auswahl name="ordnungsgruppeId" label="Nur in Ordnungsgruppe" leer="alle" optionen={m.ordnungsgruppen.map((o) => ({ wert: o.id, text: o.name }))} breite="12rem" />
        </Anlegen>
      )}

      <p className="klein leise" style={{ marginTop: '1rem' }}>
        Beendete Zeilen bleiben erhalten: Für jeden gesetzten Stempel lässt sich nachweisen, welches Recht damals galt.
      </p>
    </Seitenrahmen>
  )
}
