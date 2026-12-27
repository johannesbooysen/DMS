/**
 * Eine Aufgabe bearbeiten.
 *
 * Das ist der Bildschirm aus Konzept 8.7: Beleg links, zwei oder drei
 * Schaltflaechen darunter. Keine Stempelgalerie, kein Zielfeld, keine
 * Moeglichkeit, den Beleg an die falsche Station zu schicken -- wohin er
 * geht, leitet die Engine ab.
 */

import { notFound } from 'next/navigation'
import { stempelnAktion } from '@/app/lib/aktionen'
import { Belegbetrachter } from '@/app/lib/belegbetrachter'
import { Stempelsitzung, Stempelwahl } from '@/app/lib/stempelsitzung'
import { platzierungLaden } from '@/layer'
import { befundeLaden } from '@/app/lib/belege'
import { kontierungsmaskeLaden } from '@/app/lib/kontierung-daten'
import { Kontierung } from '@/app/lib/kontierungsmaske'
import { aufgabeLaden, stempelhindernisseLaden } from '@/app/lib/postfach'
import { zahlungsansichtLaden } from '@/app/lib/zahlung-daten'
import { Zahlung } from '@/app/lib/zahlungsansicht'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'
import { Ampel, Befunde, belegBezeichnung, datum, euro, Seitenrahmen, Wichtig } from '@/app/lib/darstellung'

export const dynamic = 'force-dynamic'

export default async function Aufgabenansicht({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ fehler?: string }>
}) {
  const { id } = await params
  const { fehler } = await searchParams

  const geladen = await aufgabeLaden(await angemeldeterBenutzer(), id)
  if (geladen === null) return notFound()
  const { zeile, stempel } = geladen
  const befunde = await befundeLaden(await angemeldeterBenutzer(), zeile.dokumentId)
  const platzierung = await platzierungLaden(await angemeldeterBenutzer(), zeile.dokumentId)

  // Die Maske erscheint nur an der Kontierungsstufe. Anderswo waere sie kein
  // Angebot, sondern eine Ablenkung -- wer freigibt, kontiert nicht.
  const maske =
    zeile.stufentyp === 'kontierung'
      ? await kontierungsmaskeLaden(await angemeldeterBenutzer(), zeile.dokumentId)
      : null

  // Dasselbe fuer die Zahlungsstufe: Der Stempel dort weist Geld an, also
  // steht vorher auf dem Bildschirm, was passieren wird.
  const zahlung =
    zeile.stufentyp === 'zahlung'
      ? await zahlungsansichtLaden(await angemeldeterBenutzer(), zeile.dokumentId)
      : null

  /*
   * An der Kontierungsstufe wandert der abschliessende Stempel in die Maske,
   * direkt unter die Summe -- Eingabe und Stempel in einem Blick. Rechts
   * neben dem Beleg bleiben nur die Ausweichwege (Klaerung, Rueckgabe).
   * Zweimal derselbe Knopf waere eine Frage mehr ("welchen?"), nicht ein
   * Weg weniger.
   */
  const abschluss =
    maske === null ? null : (stempel.find((s) => s.entscheidung === 'freigabe') ?? null)
  const rechts = abschluss === null ? stempel : stempel.filter((s) => s !== abschluss)

  const brauchtKlaerungsfelder = rechts.some((s) => s.entscheidung === 'klaerung')
  const brauchtKommentar = rechts.some((s) => s.kommentarPflicht)

  // Keine Knoepfe: sagen, warum (ADR 0013). Die Vertretung bekommt die
  // Aufgabe, nicht das Recht -- bis hierher sah sie nur eine leere Flaeche.
  const hindernisse =
    stempel.length === 0 ? await stempelhindernisseLaden(await angemeldeterBenutzer(), zeile.laufId, zeile.stufeId) : []
  const rueckfall = rechts.some((s) => s.grundlage === 'rueckfall')

  return (
    <Seitenrahmen titel={zeile.stufe}>
      {fehler !== undefined && (
        <p role="alert" className="meldung-fehler">
          {fehler}
        </p>
      )}

      <p className="leise">
        <Ampel wert={zeile.ampel} /> <Wichtig wert={zeile.wichtig} />{' '}
        {[
          // Ueber den gemeinsamen Helfer -- die fuenfte Anzeigestelle. Ein
          // Schriftstueck hat weder Kreditor noch Rechnungsnummer, und
          // "Ohne Kreditor" waere hier die letzte Auskunft vor dem Stempeln.
          belegBezeichnung(zeile),
          zeile.objektnummer !== null && `Objekt ${zeile.objektnummer}`,
          zeile.ordnungsgruppe,
          zeile.brutto !== null && euro.format(zeile.brutto),
          zeile.faelligAm !== null && `fällig ${datum.format(new Date(zeile.faelligAm))}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        {' · '}
        {/* Die vier Saetze mit Grund stehen am Beleg, nicht hier: Wer
            entscheidet, braucht den Beleg -- wer sich wundert, warum er
            ihn bekommen hat, braucht die Erklaerung. */}
        <a href={`/beleg/${zeile.dokumentId}#warum`}>Warum bei mir?</a>
      </p>

      <Befunde befunde={befunde} />

      {maske !== null && (
        <Kontierung
          maske={maske}
          dokumentId={zeile.dokumentId}
          aufgabeId={zeile.aufgabeId}
          abschluss={abschluss}
        />
      )}

      {zahlung !== null && <Zahlung ansicht={zahlung} />}

      {/*
        **Der Beleg bekommt den Platz, die Entscheidung den Rest.**

        Vorher stand hier eine Miniatur von 240 Pixeln neben einer fast
        leeren Fläche -- auf dem Bildschirm, auf dem entschieden wird, ob
        eine Rechnung sachlich richtig ist. Wer sie nicht lesen kann, klickt
        entweder blind oder wechselt jedes Mal in die Belegansicht und
        zurück.

        `flexWrap` statt fester Spalten: Auf einem schmalen Bildschirm
        rutscht die Entscheidung unter den Beleg, statt beide zu quetschen.
      */}
      <Stempelsitzung platzierung={platzierung}>
      <div
        style={{
          alignItems: 'flex-start',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1.5rem',
        }}
      >
        <div style={{ flex: '3 1 24rem', minWidth: 0 }}>
          {/* Der Beleg mit allen Seiten und allen bisherigen Stempeln -- wer
              rechnerisch prueft, sieht "Sachlich richtig" auf dem Beleg. Der
              gewaehlte Stempel liegt als Abdruck darueber, bis er gespeichert ist. */}
          <Belegbetrachter benutzer={await angemeldeterBenutzer()} dokumentId={zeile.dokumentId} seitenzahl={0} platzierbar />
        </div>

        <div style={{ flex: '2 1 20rem', minWidth: 0 }}>
          {rechts.length === 0 ? (
            <div className="leise">
              <p>
                {abschluss === null
                  ? 'An dieser Stufe stehen Ihnen keine Stempel zu. Die Aufgabe bleibt offen.'
                  : 'Der Stempel steht oben bei der Kontierung.'}
              </p>
              {hindernisse.length > 0 && (
                <ul className="klein">
                  {hindernisse.map((h) => (
                    <li key={h.name}>
                      <strong>{h.name}</strong>: {h.grund}
                    </li>
                  ))}
                </ul>
              )}
              {hindernisse.length > 0 && zeile.faelligAm !== null && (
                <p className="klein">
                  Die Aufgabe ist fällig am {datum.format(new Date(zeile.faelligAm))}; danach eskaliert sie nach der Regel der Stufe.
                </p>
              )}
            </div>
          ) : (
            <form action={stempelnAktion}>
              <input type="hidden" name="aufgabeId" value={zeile.aufgabeId} />
              {rueckfall && (
                <p className="klein leise">
                  Sie dürfen hier stempeln, weil Sie die Aufgabe tragen — für diese Stufe ist kein Stempelrecht bestimmt.
                </p>
              )}

              {(brauchtKommentar || brauchtKlaerungsfelder) && (
                <p>
                  <label htmlFor="kommentar" style={{ display: 'block' }}>
                    Kommentar
                  </label>
                  <textarea id="kommentar" name="kommentar" rows={3} style={{ width: '100%' }} />
                </p>
              )}

              {brauchtKlaerungsfelder && (
                <p>
                  <label htmlFor="wiedervorlageAm" style={{ display: 'block' }}>
                    Wiedervorlage (nur bei Klärung, dann Pflicht)
                  </label>
                  <input id="wiedervorlageAm" name="wiedervorlageAm" type="date" />
                </p>
              )}

              {/* Waehlen, auf dem Beleg platzieren, Speichern -- die Knoepfe
                  entscheiden nicht mehr selbst (stempelsitzung.tsx). */}
              <Stempelwahl stempel={rechts} />
            </form>
          )}
        </div>
      </div>
      </Stempelsitzung>
    </Seitenrahmen>
  )
}
