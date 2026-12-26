/**
 * Anmelden.
 *
 * Die Seite zeigt keine Eingabefelder — es gibt im DMS kein Passwort. Sie
 * zeigt eine Schaltfläche, die den Weg zum Identitätsanbieter beginnt, und
 * gegebenenfalls den Grund, warum der letzte Versuch nicht geklappt hat.
 */

import { redirect } from 'next/navigation'
import { ANBIETER_NUR_WIRT, anbietername } from '@/anmeldung'
import { anmeldungBeginnenAktion } from '@/app/lib/anmelde-aktionen'
import { sitzung } from '@/app/lib/sitzung'

export const dynamic = 'force-dynamic'

/**
 * Die Gründe im Klartext. Der Rückweg reicht nur einen Schlüssel weiter, nie
 * einen fertigen Text — sonst könnte jemand über die Adresszeile beliebige
 * Meldungen auf die Anmeldeseite schreiben und sie für einen Hinweis des
 * Systems ausgeben lassen.
 */
const GRUENDE: Record<string, string> = {
  unbekannt:
    'Die Anmeldung hat geklappt, aber zu diesem Konto gibt es im DMS keinen ' +
    'Zugang. Wenden Sie sich an die Verwaltung — ein Zugang wird dort ' +
    'eingerichtet, nicht durch die Anmeldung selbst.',
  gesperrt: 'Dieser Zugang ist gesperrt.',
  abgelaufen: 'Die Anmeldung hat zu lange gedauert. Bitte erneut versuchen.',
  abgelehnt: 'Die Anmeldung wurde abgebrochen oder abgelehnt.',
  abgemeldet: 'Sie sind abgemeldet.',
  wirt:
    'Die Anmeldung aus der Hausverwaltung war nicht gültig oder ist abgelaufen. ' +
    'Melden Sie sich dort neu an und öffnen Sie das DMS noch einmal von dort.',
  nur_wirt:
    'Dieses DMS wird aus der Hausverwaltung heraus geöffnet. Melden Sie sich ' +
    'dort an und wechseln Sie von dort ins DMS.',
}

export default async function Anmeldeseite({
  searchParams,
}: {
  searchParams: Promise<{ grund?: string; weiter?: string }>
}) {
  const { grund, weiter } = await searchParams

  // Wer schon angemeldet ist, hat auf dieser Seite nichts zu suchen -- außer
  // er kommt gerade von der Abmeldung.
  if (grund !== 'abgemeldet' && (await sitzung()) !== null) redirect('/postfach')

  const meldung = grund === undefined ? null : (GRUENDE[grund] ?? null)
  const nurWirt = anbietername() === ANBIETER_NUR_WIRT

  return (
    <main
      style={{
        fontFamily: 'system-ui, sans-serif',
        margin: '0 auto',
        maxWidth: '30rem',
        padding: '4rem 1.5rem',
      }}
    >
      <h1 style={{ fontSize: '1.375rem' }}>DMS Immobilienverwaltung</h1>

      {meldung !== null && (
        <p
          role="alert"
          style={{
            background:
              grund === 'abgemeldet' || grund === 'nur_wirt'
                ? 'var(--farbe-gruen-hell)'
                : 'var(--farbe-rot-hell)',
            color:
              grund === 'abgemeldet' || grund === 'nur_wirt'
                ? 'var(--farbe-gruen)'
                : 'var(--farbe-rot-text)',
            padding: '0.75rem',
          }}
        >
          {meldung}
        </p>
      )}

      {nurWirt ? (
        <p style={{ color: 'var(--farbe-text-leise)' }}>
          Die Anmeldung läuft über die Hausverwaltung. Öffnen Sie das DMS von dort;
          ein eigenes Passwort gibt es hier nicht.
        </p>
      ) : (
      <>
      <p style={{ color: 'var(--farbe-text-leise)' }}>
        Die Anmeldung läuft über Ihr Geschäftskonto. Das DMS kennt kein eigenes
        Passwort.
      </p>

      <form action={anmeldungBeginnenAktion}>
        <input type="hidden" name="weiter" value={weiter ?? '/postfach'} />
        <button
          type="submit"
          style={{
            background: 'var(--farbe-akzent)',
            border: 0,
            borderRadius: '0.25rem',
            color: 'var(--farbe-marke-text)',
            cursor: 'pointer',
            fontSize: '1rem',
            padding: '0.7rem 1.2rem',
          }}
        >
          Anmelden
        </button>
      </form>
      </>
      )}
    </main>
  )
}
