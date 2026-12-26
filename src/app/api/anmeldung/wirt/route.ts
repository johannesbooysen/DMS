/**
 * Anmeldung aus der Hausverwaltung heraus (ADR 0012, Punkt 5).
 *
 * Der Wirt schickt den Browser mit einem Formular hierher: `token` ist sein
 * Supabase-Zugriffstoken, `weiter` der Pfad im DMS, der geöffnet werden
 * soll (`/beleg/<id>`, `/belege?vorgang=…`). Ein Formular, kein Link: Ein
 * Token in der Adresszeile stünde in jedem Serverlog und in der
 * Browserchronik. **Nur** ein Formular -- ein Bearer-Weg per `fetch` bräuchte
 * CORS mit Anmeldedaten und würde die Herkunftsprüfung an einer Stelle
 * umbauen, die niemand im Blick hat.
 *
 * Die vier Prüfschritte stehen in `@/anmeldung/wirt`; hier ist nur die
 * Reihenfolge und das, was Next.js daran hängt (Cookie, Umleitung). Was
 * scheitert, landet mit einer Klasse im Anmeldeprotokoll und schickt auf die
 * Anmeldeseite -- ohne Tokenteile, ohne Kennungen.
 *
 * Am Ende steht dieselbe Sitzung wie nach Entra. Eine schon laufende
 * DMS-Sitzung im selben Browser wird vorher beendet -- sonst bliebe sie
 * serverseitig offen, ohne dass ein Cookie noch auf sie zeigt. Das Token des
 * Wirts wird nicht aufbewahrt.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { AnmeldungAbgelehnt } from '@/anmeldung'
import {
  anmeldungProtokollieren,
  sitzungAnlegen,
  sitzungBeenden,
  SITZUNG_COOKIE,
  SITZUNG_DAUER_MIN,
} from '@/anmeldung/sitzung'
import { tokenPruefen, wirteLaden, wirtIdentitaetAufloesen, wirtZumToken } from '@/anmeldung/wirt'
import { zielPruefen } from '@/anmeldung/ziel'

/** Unter welchem Namen die Anmeldung im Protokoll steht, solange der Wirt noch nicht feststeht. */
const ANBIETER_UNBESTIMMT = 'wirt'

function zurAnmeldung(anfrage: NextRequest, grund: string): NextResponse {
  // 303: Nach einem POST soll der Browser das Ziel mit GET holen.
  return NextResponse.redirect(new URL(`/anmeldung?grund=${grund}`, anfrage.url), 303)
}

async function eingaben(anfrage: NextRequest): Promise<{ token: string; weiter: string }> {
  const art = anfrage.headers.get('content-type') ?? ''
  if (!art.startsWith('application/x-www-form-urlencoded') && !art.startsWith('multipart/form-data')) {
    return { token: '', weiter: '' }
  }
  const formular = await anfrage.formData()
  return {
    token: String(formular.get('token') ?? ''),
    weiter: String(formular.get('weiter') ?? ''),
  }
}

export async function POST(anfrage: NextRequest): Promise<NextResponse> {
  const { token, weiter } = await eingaben(anfrage)
  if (token === '') {
    await anmeldungProtokollieren('abgelehnt', ANBIETER_UNBESTIMMT, 'token_fehlt')
    return zurAnmeldung(anfrage, 'wirt')
  }

  const wirte = await wirteLaden()
  if (wirte.length === 0) {
    await anmeldungProtokollieren('abgelehnt', ANBIETER_UNBESTIMMT, 'kein_wirt_eingerichtet')
    return zurAnmeldung(anfrage, 'wirt')
  }

  let identitaet
  let anbieter = ANBIETER_UNBESTIMMT
  try {
    const wirt = wirtZumToken(token, anfrage.headers.get('origin'), wirte)
    anbieter = wirt.quelle
    identitaet = await tokenPruefen(token, wirt)
  } catch (fehler) {
    const hinweis = fehler instanceof AnmeldungAbgelehnt ? fehler.hinweis : 'unbekannter_fehler'
    await anmeldungProtokollieren('abgelehnt', anbieter, hinweis)
    return zurAnmeldung(anfrage, 'wirt')
  }

  const benutzerId = await wirtIdentitaetAufloesen(identitaet)
  if (benutzerId === null) {
    await anmeldungProtokollieren('unbekannt', anbieter, 'kein_benutzer_zur_identitaet')
    return zurAnmeldung(anfrage, 'unbekannt')
  }

  const alt = anfrage.cookies.get(SITZUNG_COOKIE)?.value
  if (alt !== undefined && alt !== '') await sitzungBeenden(alt)

  const sitzung = await sitzungAnlegen(benutzerId, anbieter)
  if (sitzung === null) {
    await anmeldungProtokollieren('gesperrt', anbieter, 'benutzer_nicht_aktiv')
    const antwort = zurAnmeldung(anfrage, 'gesperrt')
    antwort.cookies.delete(SITZUNG_COOKIE)
    return antwort
  }

  const antwort = NextResponse.redirect(new URL(zielPruefen(weiter), anfrage.url), 303)
  antwort.cookies.set(SITZUNG_COOKIE, sitzung, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SITZUNG_DAUER_MIN * 60,
  })
  return antwort
}
