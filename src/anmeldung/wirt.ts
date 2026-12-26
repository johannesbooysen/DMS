/**
 * Anmeldung über das Token des Wirts (ADR 0012, Punkt 5).
 *
 * Ein Benutzer, den der Spiegel aus Remas angelegt hat, ist dort schon
 * angemeldet. Er soll das DMS von dort aus öffnen, ohne sich ein zweites Mal
 * anzumelden — und ohne dass das DMS ein zweites Passwort kennt. Der Wirt
 * übergibt sein Supabase-Zugriffstoken; das DMS prüft es und legt dann seine
 * **eigene** Sitzung an (ADR 0004). Das Token des Wirts öffnet die Tür, es
 * ist nie selbst die Sitzung: Es gilt bis zu seinem Ablauf, egal was im DMS
 * inzwischen geschehen ist, und genau das war der Grund gegen ein JWT im
 * Cookie.
 *
 * Geprüft wird, in dieser Reihenfolge, und keiner der Schritte darf fehlen:
 *
 *   1. **Wirt.** Das Token nennt sein Projekt (`iss`), die Anfrage ihre
 *      Herkunft (`Origin`). Beides zusammen wählt **eine** Anbindungszeile:
 *      aktiv, mit eingetragener Oberfläche, Aussteller und Herkunft passend.
 *      Zwei Häuser dürfen dasselbe Projekt nutzen; die Herkunft hält sie
 *      auseinander, und ohne Herkunft gibt es keine Anmeldung — sonst könnte
 *      eine fremde Seite dem Browser eines Besuchers ein fremdes Token
 *      unterschieben und ihn als jemand anderen anmelden (Login-CSRF).
 *   2. **Signatur, Ablauf, Zielgruppe** gegen den Schlüssel des Projekts —
 *      aus dem JWKS des Projekts oder, bei symmetrisch signierenden
 *      Projekten, aus dem Geheimnis hinter `jwt_variable`. Das macht `jose`,
 *      nicht dieser Code. Der Algorithmus ist je Weg fest.
 *   3. **Rolle.** Nur `authenticated`; ein anonymes Token hat einen `sub`
 *      und trotzdem keinen Menschen dahinter.
 *   4. **Benutzer.** Über `(sync_quelle, externe_id = sub)` im Haus **dieser**
 *      Anbindungszeile, nie in einem anderen Haus derselben Adresse. Es wird
 *      **kein** Benutzer angelegt.
 *
 * Keine Tokenteile und keine Kennungen in Fehlern und Protokoll — der
 * Hinweis ist eine Klasse, kein Zitat. Die Fehlercodes von jose sind
 * Konstanten ohne Anspruchswerte und dürfen in die Klasse einfließen.
 */

import {
  createRemoteJWKSet,
  decodeJwt,
  errors as joseFehler,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
} from 'jose'
import { alsAnmeldung } from '@/db'
import { adresseAbgelehnt, variableErlaubt } from '@/anbindung/zugang'
import { AnmeldungAbgelehnt } from './anbieter'

/** Eine Anbindungszeile, über deren Token man sich anmelden kann. */
export interface Wirt {
  anbindungId: string
  quelle: string
  adresse: string
  oberflaeche: string
  jwtVariable: string | null
}

export interface WirtIdentitaet {
  wirt: Wirt
  /** `sub` des Tokens — bei Supabase die `auth.users.id`, die der Spiegel als `externe_id` trägt. */
  externeId: string
}

/** Woher der Schlüssel zum Prüfen kommt. Austauschbar für Tests. */
export type Schluesselquelle = (wirt: Wirt) => Promise<Uint8Array | JWTVerifyGetKey>

/** Zeitversatz, den die Uhren zweier Server haben dürfen. */
const UHRENVERSATZ_S = 30

/** Supabase-Token liegen bei rund einem Kilobyte. Was ein Vielfaches davon ist, ist kein Token. */
export const TOKEN_HOECHSTLAENGE = 8192

export function ausstellerVon(adresse: string): string {
  return `${adresse}/auth/v1`
}

/*
 * Ein JWKS je Projekt, einmal je Prozess. `createRemoteJWKSet` holt die
 * Schlüssel beim ersten Mal, behält sie und lädt sie nach, wenn ein Token
 * eine unbekannte Schlüsselkennung nennt — der Wechsel der Schlüssel im
 * Wirt kostet also keine Konfiguration im DMS.
 */
const jwks = new Map<string, JWTVerifyGetKey>()

export const schluesselAusUmgebung: Schluesselquelle = async (wirt) => {
  // Noch einmal prüfen, obwohl Maske und Datenbank das schon getan haben:
  // Eine Datenbankzeile ist keine vertrauenswürdige Eingabe (zugang.ts). Der
  // Next-Server holt sonst ein JWKS von jedem Host, der in der Zeile steht.
  if (adresseAbgelehnt(wirt.adresse) !== null) {
    throw new AnmeldungAbgelehnt(
      'Die Anmeldung über die Hausverwaltung ist falsch eingerichtet.',
      'adresse_unzulaessig',
    )
  }
  if (wirt.jwtVariable !== null) {
    if (!variableErlaubt(wirt.jwtVariable)) {
      throw new AnmeldungAbgelehnt(
        'Die Anmeldung über die Hausverwaltung ist falsch eingerichtet.',
        'jwt_variable_unzulaessig',
      )
    }
    const geheimnis = process.env[wirt.jwtVariable]
    if (geheimnis === undefined || geheimnis === '') {
      throw new AnmeldungAbgelehnt(
        'Die Anmeldung über die Hausverwaltung ist auf diesem Server nicht eingerichtet.',
        'jwt_geheimnis_fehlt',
      )
    }
    return new TextEncoder().encode(geheimnis)
  }
  let quelle = jwks.get(wirt.adresse)
  if (quelle === undefined) {
    quelle = createRemoteJWKSet(new URL(`${ausstellerVon(wirt.adresse)}/.well-known/jwks.json`))
    jwks.set(wirt.adresse, quelle)
  }
  return quelle
}

/** Für Tests: die gemerkten Schlüsselsätze vergessen. */
export function schluesselVergessen(): void {
  jwks.clear()
}

/**
 * Schritt 1: Welche Anbindung hat dieses Token ausgestellt, und kommt die
 * Anmeldung aus ihrer Oberfläche?
 *
 * Liest den Aussteller **ungeprüft** aus dem Token — nur, um die Zeile zu
 * finden, gegen deren Schlüssel dann geprüft wird. Ein gefälschter `iss`
 * führt zu einer Zeile, deren Schlüssel die Signatur nicht trägt, und
 * scheitert in Schritt 2. Browser schicken `Origin` bei jedem Formular über
 * Seitengrenzen hinweg; fehlt er, ist es kein Browserformular aus dem Wirt.
 */
export function wirtZumToken(token: string, origin: string | null, wirte: readonly Wirt[]): Wirt {
  if (token === '' || token.length > TOKEN_HOECHSTLAENGE) {
    throw new AnmeldungAbgelehnt(
      'Die Hausverwaltung hat kein lesbares Token übergeben.',
      'token_unlesbar',
    )
  }
  let aussteller: string | undefined
  try {
    aussteller = decodeJwt(token).iss
  } catch {
    throw new AnmeldungAbgelehnt(
      'Die Hausverwaltung hat kein lesbares Token übergeben.',
      'token_unlesbar',
    )
  }
  const herkunft = origin?.toLowerCase() ?? null
  const passend = wirte.filter(
    (w) => ausstellerVon(w.adresse) === aussteller && herkunft !== null && w.oberflaeche.toLowerCase() === herkunft,
  )
  if (passend.length === 0) {
    throw new AnmeldungAbgelehnt(
      'Die Anmeldung kam nicht aus einer angebundenen Hausverwaltung.',
      'wirt_unbekannt',
    )
  }
  if (passend.length > 1) {
    // Zwei Zeilen mit derselben Adresse und derselben Oberfläche: Welche
    // gemeint ist, lässt sich nicht sagen -- also keine.
    throw new AnmeldungAbgelehnt(
      'Die Anmeldung über die Hausverwaltung ist mehrdeutig eingerichtet.',
      'wirt_mehrdeutig',
    )
  }
  return passend[0] as Wirt
}

function klasseVon(fehler: unknown): string {
  if (fehler instanceof AnmeldungAbgelehnt) return fehler.hinweis
  const code = (fehler as { code?: unknown }).code
  if (code === joseFehler.JWTExpired.code) return 'token_abgelaufen'
  if (
    code === joseFehler.JWKSTimeout.code ||
    code === joseFehler.JWKSNoMatchingKey.code ||
    !(fehler instanceof joseFehler.JOSEError)
  ) {
    // Netzfehler, Zeitueberschreitung, unbekannter Schluessel: Das ist ein
    // Betriebsproblem des DMS oder des Wirts, kein Fehler des Menschen.
    return 'schluessel_nicht_erreichbar'
  }
  return 'tokenpruefung_fehlgeschlagen'
}

/** Schritte 2 und 3: Signatur, Ablauf, Zielgruppe, Rolle. */
export async function tokenPruefen(
  token: string,
  wirt: Wirt,
  schluessel: Schluesselquelle = schluesselAusUmgebung,
): Promise<WirtIdentitaet> {
  const quelle = await schluessel(wirt)
  let anspruch: JWTPayload
  try {
    const optionen = {
      issuer: ausstellerVon(wirt.adresse),
      audience: 'authenticated',
      clockTolerance: UHRENVERSATZ_S,
      algorithms: quelle instanceof Uint8Array ? ['HS256'] : ['ES256', 'RS256'],
    }
    // Zwei Aufrufe statt einer Vereinigung: `jwtVerify` ist für Schlüssel
    // und für Schlüsselfunktion verschieden überladen.
    const ergebnis =
      quelle instanceof Uint8Array
        ? await jwtVerify(token, quelle, optionen)
        : await jwtVerify(token, quelle, optionen)
    anspruch = ergebnis.payload
  } catch (fehler) {
    // Die Meldung von jose nennt unter Umständen Anspruchswerte. Sie wird
    // deshalb weder durchgereicht noch protokolliert -- nur die Klasse.
    const klasse = klasseVon(fehler)
    throw new AnmeldungAbgelehnt(
      klasse === 'schluessel_nicht_erreichbar'
        ? 'Die Hausverwaltung ist gerade nicht erreichbar. Bitte später noch einmal versuchen.'
        : 'Das Token der Hausverwaltung ist nicht gültig oder abgelaufen. Bitte dort neu anmelden.',
      klasse,
    )
  }

  if (anspruch['role'] !== 'authenticated') {
    throw new AnmeldungAbgelehnt(
      'Das Token gehört zu keiner angemeldeten Person.',
      'rolle_falsch',
    )
  }
  const externeId = anspruch.sub
  if (typeof externeId !== 'string' || externeId === '') {
    throw new AnmeldungAbgelehnt(
      'Das Token trägt keine Benutzerkennung.',
      'sub_fehlt',
    )
  }
  return { wirt, externeId }
}

/* ---------------------------------------------------------------------------
 * Datenbank
 * ------------------------------------------------------------------------ */

export async function wirteLaden(): Promise<Wirt[]> {
  return alsAnmeldung(async (c) => {
    const { rows } = await c.query<{
      anbindung_id: string
      quelle: string
      adresse: string
      oberflaeche: string
      jwt_variable: string | null
    }>('select anbindung_id, quelle, adresse, oberflaeche, jwt_variable from dms.wirt_anmeldung_wirte()')
    return rows.map((z) => ({
      anbindungId: z.anbindung_id,
      quelle: z.quelle,
      adresse: z.adresse,
      oberflaeche: z.oberflaeche,
      jwtVariable: z.jwt_variable,
    }))
  })
}

/**
 * Schritt 4: der gespiegelte Benutzer zum geprüften Token, oder `null`.
 *
 * `null` heißt wie bei Entra: Die Anmeldung war gültig, aber im DMS gibt es
 * niemanden dazu -- der Spiegel hat ihn (noch) nicht angelegt, oder der
 * Einrichter der Anbindung darf keine Benutzer verwalten.
 */
export async function wirtIdentitaetAufloesen(identitaet: WirtIdentitaet): Promise<string | null> {
  return alsAnmeldung(async (c) => {
    const { rows } = await c.query<{ wirt_anmeldung_aufloesen: string | null }>(
      'select dms.wirt_anmeldung_aufloesen($1, $2)',
      [identitaet.wirt.anbindungId, identitaet.externeId],
    )
    return rows[0]?.wirt_anmeldung_aufloesen ?? null
  })
}
