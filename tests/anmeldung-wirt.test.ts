/**
 * Anmeldung über das Token des Wirts (ADR 0012, Punkt 5).
 *
 * Geprüft wird die Grenze, nicht die Bibliothek: `jose` prüft Signatur,
 * Ablauf, Aussteller und Zielgruppe — hier steht, dass wir ihr die
 * **richtigen** Erwartungen mitgeben, dass ein Token aus einem fremden
 * Projekt, von einer fremden Seite oder ohne Menschen dahinter nicht
 * hereinkommt, und dass am Ende nur ein Benutzer gefunden wird, den der
 * Spiegel angelegt hat — im Haus **der** Anbindung, die die Prüfung getragen
 * hat. Kein Test spricht ein echtes Supabase-Projekt an: Die Schlüssel
 * entstehen im Test, das JWKS ist eine Liste im Speicher.
 *
 * Das Szenario aus dem Review steht unter „Zwei Häuser, ein Projekt": Haus B
 * darf mit seinem eigenen Geheimnis nie ein Token für einen Benutzer von
 * Haus A bauen.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK, type CryptoKey } from 'jose'
import { NextRequest } from 'next/server'
import { alsBenutzer, poolSchliessen, verbindungspool } from '../src/db'
import { anbieter, anbieterZuruecksetzen, anbietername, AnmeldungAbgelehnt } from '../src/anmeldung'
import { sitzungAnlegen, sitzungAufloesen, SITZUNG_COOKIE } from '../src/anmeldung/sitzung'
import {
  ausstellerVon,
  schluesselAusUmgebung,
  schluesselVergessen,
  TOKEN_HOECHSTLAENGE,
  tokenPruefen,
  wirteLaden,
  wirtIdentitaetAufloesen,
  wirtZumToken,
  type Wirt,
} from '../src/anmeldung/wirt'
import { POST } from '../src/app/api/anmeldung/wirt/route'
import { oberflaecheAbgelehnt } from '../src/anbindung/zugang'
import { anbindungAnlegen, anbindungAnmeldungSetzen } from '../src/stammdaten/anbindung'
import { NichtErlaubt, NichtMoeglich } from '../src/stammdaten'

const MANDANT = '10000000-0000-0000-0000-000000000001'
const MANDANT_2 = '10000000-0000-0000-0000-000000000002'
const ANNA = '20000000-0000-0000-0000-000000000001'
const BERND = '20000000-0000-0000-0000-000000000002'
const DORIS = '20000000-0000-0000-0000-000000000004'
const ADMIN = '20000000-0000-0000-0000-000000000006'

const ADRESSE = 'https://erfunden.supabase.co'
const OBERFLAECHE = 'https://remas.erfunden.invalid'
const BEZEICHNUNG = 'Erfundene Anmeldung'
const VARIABLE = 'DMS_ANBINDUNG_ERFUNDEN'
const JWT_VARIABLE = 'DMS_ANBINDUNG_ERFUNDEN_JWT'
const JWT_VARIABLE_B = 'DMS_ANBINDUNG_ERFUNDEN_B_JWT'

process.env['DMS_SITZUNGS_GEHEIMNIS'] ??= 'geheimnis-nur-fuer-tests-mindestens-32-zeichen'

async function inDerDatenbank<T>(frage: string, werte: unknown[] = []): Promise<T[]> {
  const c = await verbindungspool().connect()
  try {
    const { rows } = await c.query(frage, werte)
    return rows as T[]
  } finally {
    c.release()
  }
}

/* ---------------------------------------------------------------------------
 * Ein erfundenes Supabase-Projekt: Schlüsselpaar, JWKS, Tokenfabrik
 * ------------------------------------------------------------------------ */

let privat: CryptoKey
let fremd: CryptoKey
let jwks: { keys: JWK[] }
let wirt: Wirt
let wirtHs: Wirt

/** Schlüsselquelle für Tests: das JWKS aus dem Speicher statt aus dem Netz. */
const schluesselImTest = async (w: Wirt) =>
  w.jwtVariable === null ? createLocalJWKSet(jwks) : schluesselAusUmgebung(w)

interface Tokenwahl {
  sub?: string
  iss?: string
  aud?: string
  role?: string
  abgelaufen?: boolean
  nochNichtGueltig?: boolean
  schluessel?: CryptoKey
}

async function token(w: Tokenwahl = {}): Promise<string> {
  const jetzt = Math.floor(Date.now() / 1000)
  const t = new SignJWT({ role: w.role ?? 'authenticated', aal: 'aal1' })
    .setProtectedHeader({ alg: 'ES256', kid: 'erfunden-1' })
    .setIssuer(w.iss ?? ausstellerVon(ADRESSE))
    .setAudience(w.aud ?? 'authenticated')
    .setIssuedAt(w.abgelaufen === true ? jetzt - 7200 : jetzt)
    .setExpirationTime(w.abgelaufen === true ? jetzt - 3600 : jetzt + 3600)
  if (w.nochNichtGueltig === true) t.setNotBefore(jetzt + 600)
  if (w.sub !== undefined) t.setSubject(w.sub)
  return t.sign(w.schluessel ?? privat)
}

async function tokenHs(geheimnis: string, sub = 'user-anna', iss = ausstellerVon(ADRESSE)): Promise<string> {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(iss)
    .setAudience('authenticated')
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(geheimnis))
}

/** Ein Token mit `alg: none` -- kein Schlüssel, nur Behauptung. */
function tokenOhneSignatur(sub: string): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const jetzt = Math.floor(Date.now() / 1000)
  return `${b64({ alg: 'none' })}.${b64({
    iss: ausstellerVon(ADRESSE),
    aud: 'authenticated',
    sub,
    role: 'authenticated',
    iat: jetzt,
    exp: jetzt + 3600,
  })}.`
}

async function hinweisVon(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (fehler) {
    if (fehler instanceof AnmeldungAbgelehnt) return fehler.hinweis
    throw fehler
  }
  throw new Error('kein Fehler')
}

function hinweisSync(f: () => unknown): string {
  try {
    f()
  } catch (fehler) {
    if (fehler instanceof AnmeldungAbgelehnt) return fehler.hinweis
    throw fehler
  }
  throw new Error('kein Fehler')
}

async function anbindungId(mandant = MANDANT, bezeichnung = BEZEICHNUNG): Promise<string> {
  const [z] = await inDerDatenbank<{ id: string }>(
    'select id from anbindung where mandant_id = $1 and bezeichnung = $2',
    [mandant, bezeichnung],
  )
  if (z === undefined) throw new Error('Anbindung fehlt')
  return z.id
}

/** Haus B am selben Projekt, mit eigener Oberfläche -- als Eigentümer angelegt. */
async function hausB(oberflaeche: string, jwtVariable: string | null): Promise<string> {
  const [z] = await inDerDatenbank<{ id: string }>(
    `insert into anbindung (mandant_id, quelle, bezeichnung, adresse, schluessel_variable, externer_mandant,
                            oberflaeche, jwt_variable, angelegt_von)
     values ($1, 'remas', 'Erfunden B', $2, $3, 't-b', $4, $5, $6) returning id`,
    [MANDANT_2, ADRESSE, VARIABLE, oberflaeche, jwtVariable, DORIS],
  )
  return z!.id
}

/** Ein Formular, wie der Wirt es schickt. */
function formular(felder: Record<string, string>, origin: string | null = OBERFLAECHE, cookie?: string): NextRequest {
  const kopf: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' }
  if (origin !== null) kopf['origin'] = origin
  if (cookie !== undefined) kopf['cookie'] = `${SITZUNG_COOKIE}=${cookie}`
  return new NextRequest('http://dms.invalid/api/anmeldung/wirt', {
    method: 'POST',
    headers: kopf,
    body: new URLSearchParams(felder).toString(),
  })
}

function cookieAus(antwort: Response): string | null {
  const gesetzt = antwort.headers.get('set-cookie') ?? ''
  const treffer = new RegExp(`${SITZUNG_COOKIE}=([^;]*)`).exec(gesetzt)
  return treffer === null || treffer[1] === '' ? null : (treffer[1] as string)
}

beforeAll(async () => {
  const paar = await generateKeyPair('ES256', { extractable: true })
  privat = paar.privateKey
  fremd = (await generateKeyPair('ES256', { extractable: true })).privateKey
  const oeffentlich = await exportJWK(paar.publicKey)
  jwks = { keys: [{ ...oeffentlich, kid: 'erfunden-1', alg: 'ES256', use: 'sig' }] }

  // Bernd (Stammdaten) richtet die Anbindung ein; die Anmeldung darüber
  // erlaubt der Admin (Benutzer verwalten).
  await anbindungAnlegen(BERND, {
    quelle: 'remas',
    bezeichnung: BEZEICHNUNG,
    adresse: ADRESSE,
    externerMandant: 't-erfunden',
    schluesselVariable: VARIABLE,
    taktSekunden: '900',
  })
  const id = await anbindungId()
  await anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: OBERFLAECHE, jwtVariable: '' })
  wirt = { anbindungId: id, quelle: 'remas', adresse: ADRESSE, oberflaeche: OBERFLAECHE, jwtVariable: null }
  wirtHs = { ...wirt, jwtVariable: JWT_VARIABLE }

  // Anna ist "gespiegelt": Der Spiegel hätte sync_quelle und externe_id
  // gesetzt; hier steht es direkt, weil nur die Anmeldung geprüft wird.
  await inDerDatenbank(
    `update benutzer set sync_quelle = 'remas', externe_id = 'user-anna', sync_stand = now() where id = $1`,
    [ANNA],
  )
})

afterEach(async () => {
  delete process.env[JWT_VARIABLE]
  delete process.env[JWT_VARIABLE_B]
  await inDerDatenbank('delete from sitzung where benutzer_id in ($1, $2)', [ANNA, DORIS])
  await inDerDatenbank('update benutzer set aktiv = true where id = $1', [ANNA])
  await inDerDatenbank(`delete from anbindung where mandant_id = $1 and bezeichnung like 'Erfunden%'`, [MANDANT_2])
  await inDerDatenbank(
    `update benutzer set sync_quelle = null, externe_id = null, sync_stand = null where id = $1`,
    [DORIS],
  )
  await inDerDatenbank(`update anbindung set oberflaeche = $2, jwt_variable = null, aktiv = true where id = $1`, [
    wirt.anbindungId,
    OBERFLAECHE,
  ])
  schluesselVergessen()
})

afterAll(async () => {
  await inDerDatenbank(`delete from anbindung where bezeichnung like 'Erfunden%'`)
  await inDerDatenbank(
    `update benutzer set sync_quelle = null, externe_id = null, sync_stand = null, letzte_anmeldung = null
      where id in ($1, $2)`,
    [ANNA, DORIS],
  )
  await inDerDatenbank(`delete from anmelde_ereignis where anbieter in ('remas', 'wirt')`)
  await poolSchliessen()
})

/* ------------------------------------------------------------------------ */

describe('Oberflaeche des Wirts', () => {
  it('ist ein https-Ursprung ohne Pfad', () => {
    expect(oberflaecheAbgelehnt('https://remas.example')).toBeNull()
    expect(oberflaecheAbgelehnt('https://remas.example:8443')).toBeNull()
    expect(oberflaecheAbgelehnt('http://remas.example')).not.toBeNull()
    expect(oberflaecheAbgelehnt('https://remas.example/app')).not.toBeNull()
    expect(oberflaecheAbgelehnt('https://remas.example/?x=1')).not.toBeNull()
    expect(oberflaecheAbgelehnt('https://a:b@remas.example')).not.toBeNull()
    expect(oberflaecheAbgelehnt('remas.example')).not.toBeNull()
  })

  it('wird gespeichert, wie der Browser den Origin schickt', async () => {
    const id = wirt.anbindungId
    await anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: 'https://REMAS.Erfunden.invalid:443/', jwtVariable: '' })
    const [z] = await inDerDatenbank<{ oberflaeche: string }>('select oberflaeche from anbindung where id = $1', [id])
    expect(z?.oberflaeche).toBe(OBERFLAECHE)
  })

  it('wird beim Eintragen geprueft, und das JWT-Geheimnis traegt das Praefix', async () => {
    const id = wirt.anbindungId
    await expect(
      anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: 'http://remas.example', jwtVariable: '' }),
    ).rejects.toBeInstanceOf(NichtMoeglich)
    await expect(
      anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: OBERFLAECHE, jwtVariable: 'DATABASE_URL' }),
    ).rejects.toBeInstanceOf(NichtMoeglich)
    // Die Datenbank haelt das Praefix auch ohne den Code fest.
    await expect(
      inDerDatenbank(`update anbindung set jwt_variable = 'DATABASE_URL' where id = $1`, [id]),
    ).rejects.toThrow(/anbindung_variablen_praefix/)
    const [z] = await inDerDatenbank<{ oberflaeche: string }>('select oberflaeche from anbindung where id = $1', [id])
    expect(z?.oberflaeche).toBe(OBERFLAECHE)
  })

  it('setzt nur, wer Benutzer verwalten darf -- Stammdaten pflegen reicht nicht', async () => {
    const id = wirt.anbindungId
    // Bernd darf Stammdaten pflegen und hat die Anbindung angelegt; wer
    // hereinkommt, bestimmt er damit nicht.
    await expect(
      anbindungAnmeldungSetzen(BERND, { id, oberflaeche: 'https://angreifer.invalid', jwtVariable: '' }),
    ).rejects.toBeInstanceOf(NichtErlaubt)
    await expect(
      anbindungAnmeldungSetzen(ANNA, { id, oberflaeche: 'https://angreifer.invalid', jwtVariable: '' }),
    ).rejects.toBeInstanceOf(NichtErlaubt)
    const [z] = await inDerDatenbank<{ oberflaeche: string }>('select oberflaeche from anbindung where id = $1', [id])
    expect(z?.oberflaeche).toBe(OBERFLAECHE)
  })
})

describe('Wirte, ueber die man sich anmelden kann', () => {
  it('nennt die aktive Anbindung mit Oberflaeche, ohne Geheimnis', async () => {
    const wirte = await wirteLaden()
    expect(wirte).toContainEqual(wirt)
    for (const w of wirte) {
      expect(Object.keys(w).sort()).toEqual(['adresse', 'anbindungId', 'jwtVariable', 'oberflaeche', 'quelle'])
    }
  })

  it('laesst eine Anbindung ohne Oberflaeche aus', async () => {
    const id = wirt.anbindungId
    await anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: '', jwtVariable: '' })
    expect((await wirteLaden()).some((w) => w.anbindungId === id)).toBe(false)
  })
})

describe('Schritt 1: Aussteller und Herkunft', () => {
  it('findet den Wirt an Aussteller und Herkunft, Herkunft ohne Gross/Klein', async () => {
    const t = await token({ sub: 'user-anna' })
    expect(wirtZumToken(t, OBERFLAECHE, [wirt])).toBe(wirt)
    expect(wirtZumToken(t, OBERFLAECHE.toUpperCase(), [wirt])).toBe(wirt)
  })

  it('weist fremden Aussteller, fremde oder fehlende Herkunft und Unlesbares ab', async () => {
    const t = await token({ sub: 'user-anna' })
    const fremdes = await token({ sub: 'x', iss: 'https://fremd.supabase.co/auth/v1' })
    expect(hinweisSync(() => wirtZumToken(fremdes, OBERFLAECHE, [wirt]))).toBe('wirt_unbekannt')
    expect(hinweisSync(() => wirtZumToken(t, null, [wirt]))).toBe('wirt_unbekannt')
    expect(hinweisSync(() => wirtZumToken(t, 'https://angreifer.invalid', [wirt]))).toBe('wirt_unbekannt')
    expect(hinweisSync(() => wirtZumToken(t, `${OBERFLAECHE}.angreifer.invalid`, [wirt]))).toBe('wirt_unbekannt')
    expect(hinweisSync(() => wirtZumToken('kein.token', OBERFLAECHE, [wirt]))).toBe('token_unlesbar')
    expect(hinweisSync(() => wirtZumToken('', OBERFLAECHE, [wirt]))).toBe('token_unlesbar')
    expect(hinweisSync(() => wirtZumToken('a'.repeat(TOKEN_HOECHSTLAENGE + 1), OBERFLAECHE, [wirt]))).toBe(
      'token_unlesbar',
    )
  })

  it('weist zwei Zeilen mit derselben Adresse und Oberflaeche als mehrdeutig ab', async () => {
    const t = await token({ sub: 'user-anna' })
    const zwilling = { ...wirt, anbindungId: '00000000-0000-0000-0000-00000000dead' }
    expect(hinweisSync(() => wirtZumToken(t, OBERFLAECHE, [wirt, zwilling]))).toBe('wirt_mehrdeutig')
  })
})

describe('Schritte 2 und 3: Token', () => {
  it('nimmt ein gueltiges Token des Projekts an', async () => {
    const i = await tokenPruefen(await token({ sub: 'user-anna' }), wirt, schluesselImTest)
    expect(i).toEqual({ wirt, externeId: 'user-anna' })
  })

  it('weist fremde Signatur, falsche Zielgruppe, fremden Aussteller und noch nicht Gueltiges ab', async () => {
    const faelle = [
      token({ sub: 'user-anna', schluessel: fremd }),
      token({ sub: 'user-anna', aud: 'anon' }),
      token({ sub: 'user-anna', iss: 'https://fremd.supabase.co/auth/v1' }),
      token({ sub: 'user-anna', nochNichtGueltig: true }),
    ]
    for (const t of faelle) {
      expect(await hinweisVon(tokenPruefen(await t, wirt, schluesselImTest))).toBe('tokenpruefung_fehlgeschlagen')
    }
  })

  it('nennt Ablauf und unbekannten Schluessel als eigene Klassen', async () => {
    expect(await hinweisVon(tokenPruefen(await token({ sub: 'user-anna', abgelaufen: true }), wirt, schluesselImTest))).toBe(
      'token_abgelaufen',
    )
    // Ein Token mit einer Schluesselkennung, die das JWKS nicht kennt: Das
    // ist ein Schluesselwechsel oder ein Betriebsproblem, kein Benutzerfehler.
    const anderes = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'unbekannt' })
      .setIssuer(ausstellerVon(ADRESSE))
      .setAudience('authenticated')
      .setSubject('user-anna')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(fremd)
    expect(await hinweisVon(tokenPruefen(anderes, wirt, schluesselImTest))).toBe('schluessel_nicht_erreichbar')
  })

  it('weist ein unsigniertes Token (alg none) ab', async () => {
    expect(await hinweisVon(tokenPruefen(tokenOhneSignatur('user-anna'), wirt, schluesselImTest))).toBe(
      'tokenpruefung_fehlgeschlagen',
    )
  })

  it('weist ein anonymes Token und eines ohne Kennung ab', async () => {
    expect(await hinweisVon(tokenPruefen(await token({ sub: 'x', role: 'anon' }), wirt, schluesselImTest))).toBe(
      'rolle_falsch',
    )
    expect(await hinweisVon(tokenPruefen(await token({}), wirt, schluesselImTest))).toBe('sub_fehlt')
  })

  it('prueft symmetrisch signierte Token gegen das Geheimnis aus der Umgebung', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    const i = await tokenPruefen(await tokenHs(process.env[JWT_VARIABLE]), wirtHs, schluesselImTest)
    expect(i.externeId).toBe('user-anna')
    expect(await hinweisVon(tokenPruefen(await tokenHs('falsch'), wirtHs, schluesselImTest))).toBe(
      'tokenpruefung_fehlgeschlagen',
    )
    // Ein mit dem Geheimnis signiertes Token zaehlt nicht fuer einen Wirt,
    // der ueber das JWKS prueft -- der Algorithmus ist je Weg festgelegt.
    expect(await hinweisVon(tokenPruefen(await tokenHs(process.env[JWT_VARIABLE]), wirt, schluesselImTest))).toBe(
      'tokenpruefung_fehlgeschlagen',
    )
  })

  it('verlangt das Geheimnis und prueft Variablenname und Adresse noch einmal', async () => {
    expect(await hinweisVon(tokenPruefen(await tokenHs('x'), wirtHs, schluesselImTest))).toBe('jwt_geheimnis_fehlt')
    expect(
      await hinweisVon(tokenPruefen(await tokenHs('x'), { ...wirt, jwtVariable: 'DATABASE_URL' }, schluesselImTest)),
    ).toBe('jwt_variable_unzulaessig')
    // Eine Adresse, die am Code vorbei in die Zeile kam: Der Anmeldeweg
    // holt von dort kein JWKS.
    expect(
      await hinweisVon(tokenPruefen(await tokenHs('x'), { ...wirt, adresse: 'https://angreifer.invalid' })),
    ).toBe('adresse_unzulaessig')
  })
})

describe('Schritt 4: Benutzer', () => {
  it('findet den gespiegelten Benutzer und vermerkt die Anmeldung', async () => {
    const vorher = await inDerDatenbank<{ letzte_anmeldung: Date | null }>(
      'select letzte_anmeldung from benutzer where id = $1',
      [ANNA],
    )
    expect(await wirtIdentitaetAufloesen({ wirt, externeId: 'user-anna' })).toBe(ANNA)
    const nachher = await inDerDatenbank<{ letzte_anmeldung: Date | null }>(
      'select letzte_anmeldung from benutzer where id = $1',
      [ANNA],
    )
    expect(nachher[0]?.letzte_anmeldung).not.toBeNull()
    expect(nachher[0]?.letzte_anmeldung).not.toEqual(vorher[0]?.letzte_anmeldung)
  })

  it('legt keinen Benutzer an: unbekannte Kennung heisst niemand', async () => {
    const vorher = await inDerDatenbank<{ n: string }>('select count(*) n from benutzer')
    expect(await wirtIdentitaetAufloesen({ wirt, externeId: 'user-unbekannt' })).toBeNull()
    const nachher = await inDerDatenbank<{ n: string }>('select count(*) n from benutzer')
    expect(nachher[0]?.n).toBe(vorher[0]?.n)
  })

  it('sucht nur im Haus der Anbindung, die die Pruefung getragen hat', async () => {
    // Doris im zweiten Haus traegt dieselbe Kennung. Ueber die Zeile von
    // Haus A wird Anna gefunden, nie Doris -- auch wenn Haus B eine eigene
    // Anbindung an dasselbe Projekt hat.
    await inDerDatenbank(`update benutzer set sync_quelle = 'remas', externe_id = 'user-anna' where id = $1`, [DORIS])
    const b = await hausB('https://b.erfunden.invalid', null)
    expect(await wirtIdentitaetAufloesen({ wirt, externeId: 'user-anna' })).toBe(ANNA)
    expect(await wirtIdentitaetAufloesen({ wirt: { ...wirt, anbindungId: b }, externeId: 'user-anna' })).toBe(DORIS)
    // Eine Kennung, die nur in Haus A gespiegelt ist, findet ueber B niemanden.
    await inDerDatenbank(`update benutzer set sync_quelle = null, externe_id = null where id = $1`, [DORIS])
    expect(await wirtIdentitaetAufloesen({ wirt: { ...wirt, anbindungId: b }, externeId: 'user-anna' })).toBeNull()
  })

  it('findet niemanden, wenn die Anbindung abgeschaltet oder ohne Oberflaeche ist', async () => {
    const id = wirt.anbindungId
    await anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: '', jwtVariable: '' })
    expect(await wirtIdentitaetAufloesen({ wirt, externeId: 'user-anna' })).toBeNull()
    await anbindungAnmeldungSetzen(ADMIN, { id, oberflaeche: OBERFLAECHE, jwtVariable: '' })
    await inDerDatenbank('update anbindung set aktiv = false where id = $1', [id])
    expect(await wirtIdentitaetAufloesen({ wirt, externeId: 'user-anna' })).toBeNull()
  })
})

describe('Zwei Haeuser, ein Projekt', () => {
  it('traegt je Projekt ein JWT-Geheimnis: Haus B kann kein eigenes waehlen', async () => {
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    await expect(hausB('https://b.erfunden.invalid', JWT_VARIABLE_B)).rejects.toThrow(/dasselbe JWT-Geheimnis/)
    await expect(hausB('https://b.erfunden.invalid', null)).rejects.toThrow(/dasselbe JWT-Geheimnis/)
    // Dieselbe Variable geht -- das Geheimnis gehoert zum Projekt.
    await expect(hausB('https://b.erfunden.invalid', JWT_VARIABLE)).resolves.toBeTruthy()
  })

  it('laesst Haus B mit eigenem Geheimnis kein Token fuer Haus A bauen', async () => {
    // Der Angriff aus dem Review, Schritt fuer Schritt: B richtet eine eigene
    // Oberflaeche ein, signiert ein Token mit A-Aussteller und A-Kennung und
    // schickt es von seiner Seite. Die Herkunft fuehrt zu B's Zeile, die
    // Benutzersuche bleibt in B -- Anna wird nie gefunden, und das in jeder
    // Reihenfolge der Zeilen.
    process.env[JWT_VARIABLE_B] = 'geheimnis-von-haus-b'
    const b = await hausB('https://b.erfunden.invalid', null)
    const zeileB: Wirt = {
      anbindungId: b,
      quelle: 'remas',
      adresse: ADRESSE,
      oberflaeche: 'https://b.erfunden.invalid',
      jwtVariable: JWT_VARIABLE_B,
    }
    const gefaelscht = await tokenHs(process.env[JWT_VARIABLE_B], 'user-anna')

    for (const wirte of [
      [wirt, zeileB],
      [zeileB, wirt],
    ]) {
      // Von B's Seite: B's Zeile, und dort gibt es Anna nicht.
      const gewaehlt = wirtZumToken(gefaelscht, 'https://b.erfunden.invalid', wirte)
      expect(gewaehlt.anbindungId).toBe(b)
      const identitaet = await tokenPruefen(gefaelscht, gewaehlt, schluesselImTest)
      expect(await wirtIdentitaetAufloesen(identitaet)).toBeNull()
      // Von A's Seite: A's Zeile, und A prueft ueber das JWKS -- B's Signatur traegt nicht.
      const a = wirtZumToken(gefaelscht, OBERFLAECHE, wirte)
      expect(a.anbindungId).toBe(wirt.anbindungId)
      expect(await hinweisVon(tokenPruefen(gefaelscht, a, schluesselImTest))).toBe('tokenpruefung_fehlgeschlagen')
    }
  })
})

describe('Die Route', () => {
  it('meldet mit einem gueltigen Formular an, setzt das Cookie und leitet weiter', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    const t = await tokenHs(process.env[JWT_VARIABLE])

    const antwort = await POST(formular({ token: t, weiter: '/belege?vorgang=task:4711' }))
    expect(antwort.status).toBe(303)
    expect(new URL(antwort.headers.get('location') as string).pathname + new URL(antwort.headers.get('location') as string).search).toBe(
      '/belege?vorgang=task:4711',
    )
    const gesetzt = antwort.headers.get('set-cookie') ?? ''
    expect(gesetzt).toMatch(/HttpOnly/i)
    expect(gesetzt).toMatch(/SameSite=lax/i)
    const cookie = cookieAus(antwort)
    expect(cookie).not.toBeNull()
    expect(await sitzungAufloesen(cookie as string)).toEqual({ benutzerId: ANNA, mandantId: MANDANT })
  })

  it('weist ein Formular ohne oder mit fremder Herkunft ab, ohne Cookie', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    const t = await tokenHs(process.env[JWT_VARIABLE])
    for (const origin of [null, 'https://angreifer.invalid']) {
      const antwort = await POST(formular({ token: t, weiter: '/postfach' }, origin))
      expect(antwort.status).toBe(303)
      expect(antwort.headers.get('location')).toContain('/anmeldung?grund=wirt')
      expect(cookieAus(antwort)).toBeNull()
    }
    const [e] = await inDerDatenbank<{ hinweis: string }>(
      `select hinweis from anmelde_ereignis where anbieter = 'wirt' order by zeitpunkt desc limit 1`,
    )
    expect(e?.hinweis).toBe('wirt_unbekannt')
  })

  it('leitet nie nach draussen, auch wenn der Wirt es verlangt', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    const t = await tokenHs(process.env[JWT_VARIABLE])
    const antwort = await POST(formular({ token: t, weiter: '//angreifer.invalid/x' }))
    expect(new URL(antwort.headers.get('location') as string).host).toBe('dms.invalid')
    expect(new URL(antwort.headers.get('location') as string).pathname).toBe('/postfach')
  })

  it('nimmt nur Formulare an und sagt "gesperrt" fuer einen gesperrten Benutzer', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    const t = await tokenHs(process.env[JWT_VARIABLE])

    const json = new NextRequest('http://dms.invalid/api/anmeldung/wirt', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: OBERFLAECHE, authorization: `Bearer ${t}` },
      body: JSON.stringify({ token: t }),
    })
    expect((await POST(json)).headers.get('location')).toContain('grund=wirt')

    await inDerDatenbank('update benutzer set aktiv = false where id = $1', [ANNA])
    const gesperrt = await POST(formular({ token: t, weiter: '/postfach' }))
    expect(gesperrt.headers.get('location')).toContain('grund=gesperrt')
    expect(cookieAus(gesperrt)).toBeNull()
  })

  it('beendet eine schon laufende Sitzung im selben Browser', async () => {
    process.env[JWT_VARIABLE] = 'ein-erfundenes-jwt-geheimnis-mit-genug-laenge'
    await anbindungAnmeldungSetzen(ADMIN, { id: wirt.anbindungId, oberflaeche: OBERFLAECHE, jwtVariable: JWT_VARIABLE })
    const alt = (await sitzungAnlegen(DORIS, 'entwicklung')) as string
    expect(await sitzungAufloesen(alt)).not.toBeNull()

    const antwort = await POST(formular({ token: await tokenHs(process.env[JWT_VARIABLE]), weiter: '/postfach' }, OBERFLAECHE, alt))
    expect(cookieAus(antwort)).not.toBeNull()
    expect(await sitzungAufloesen(alt)).toBeNull()
  })
})

describe('Der ganze Weg ohne Route', () => {
  it('endet in einer gewoehnlichen DMS-Sitzung unter dem Namen des Wirts', async () => {
    const wirte = await wirteLaden()
    const t = await token({ sub: 'user-anna' })
    const gewaehlt = wirtZumToken(t, OBERFLAECHE, wirte)
    const identitaet = await tokenPruefen(t, gewaehlt, schluesselImTest)
    const benutzerId = await wirtIdentitaetAufloesen(identitaet)
    expect(benutzerId).toBe(ANNA)

    const sitzung = await sitzungAnlegen(benutzerId as string, gewaehlt.quelle)
    expect(sitzung).not.toBeNull()
    const [z] = await inDerDatenbank<{ anbieter: string }>('select anbieter from sitzung where benutzer_id = $1', [ANNA])
    expect(z?.anbieter).toBe('remas')
  })

  it('kann als einziger Anmeldeweg eines Hauses gewaehlt werden -- ausdruecklich, nie als Rueckfall', async () => {
    const vorher: Record<string, string | undefined> = {}
    for (const k of ['ENTRA_TENANT_ID', 'ENTRA_CLIENT_ID', 'ENTRA_CLIENT_SECRET', 'DMS_ANMELDUNG']) {
      vorher[k] = process.env[k]
      delete process.env[k]
    }
    anbieterZuruecksetzen()
    try {
      expect(() => anbieter()).toThrow(/DMS_ANMELDUNG=wirt/)
      process.env['DMS_ANMELDUNG'] = 'wirt'
      anbieterZuruecksetzen()
      expect(anbieter().name).toBe('wirt')
      expect(anbietername()).toBe('wirt')
      const beginn = await anbieter().beginnen('https://dms.invalid/api/anmeldung/rueckkehr', '/postfach')
      expect(beginn.ziel).toBe('/anmeldung?grund=nur_wirt')
      expect(anbieter().abmeldeziel).toBeUndefined()
    } finally {
      for (const [k, v] of Object.entries(vorher)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
      anbieterZuruecksetzen()
    }
  })

  it('bleibt fuer einen anderen Mandanten unsichtbar', async () => {
    // Doris sieht die Anbindung des ersten Hauses nicht -- die Policy auf
    // `anbindung` ist der Mandantenfilter, der Anmeldeweg laeuft darunter.
    const sichtbar = await alsBenutzer(DORIS, async (c) => {
      const { rows } = await c.query('select id from anbindung where bezeichnung = $1', [BEZEICHNUNG])
      return rows.length
    })
    expect(sichtbar).toBe(0)
  })
})
