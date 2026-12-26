/**
 * Anbindung an Hausverwaltungssysteme: der Durchgang im Worker (ADR 0012).
 *
 * Läuft wie die Eingangsquellen: Was fällig ist, sagt eine
 * `security definer`-Funktion (der Worker hat keinen Benutzer); gearbeitet
 * wird dann **unter dem Einrichter** der Anbindung — so bleiben alle
 * Schreibpolicies wirksam, und ein gesperrter Einrichter hält die Anbindung
 * sichtbar an. Spiegel und Laufvermerk stehen in einer Transaktion: Ein
 * halber Spiegel mit dem Vermerk „getragen" wäre eine Lüge, ein ganzer ohne
 * Vermerk eine Lücke.
 *
 * Fehler kommen **nicht ins Log** — eine Meldung aus der Quelle kann eine
 * Adresse oder eine Kennung enthalten. Sie stehen an der Anbindung und im
 * Laufprotokoll, wo sie jemand sieht, der sie beheben kann.
 */

import { alsAnmeldung, alsBenutzer } from '@/db'
import { mussGewirktHaben } from '@/stammdaten'
import { FormAbweichung, QuelleNichtErreichbar, type Quellenname, type Stammdatenquelle } from './quelle'
import { RemasQuelle } from './remas/quelle'
import { SpiegelAbgelehnt, spiegeln, type Spiegelergebnis } from './spiegel'
import { adresseAbgelehnt, variableErlaubt } from './zugang'

export { FormAbweichung, QuelleNichtErreichbar } from './quelle'
export type { Stammdatenquelle } from './quelle'
export { spiegeln, type Spiegelergebnis, type Zaehlwerte } from './spiegel'

export interface FaelligeAnbindung {
  anbindungId: string
  mandantId: string
  quelle: Quellenname
  adresse: string
  schluesselVariable: string
  externerMandant: string
  traegerId: string
  traegerAktiv: boolean
}

export type Quellenfabrik = (a: FaelligeAnbindung) => Stammdatenquelle

/**
 * Die Umsetzung zur Quelle — mit dem Schlüssel aus der Umgebung.
 *
 * Der Name der Variablen steht an der Anbindung, ihr Wert nur auf dem
 * Rechner, auf dem der Worker läuft. Fehlt er, scheitert der Lauf mit genau
 * diesem Satz, und die Seite zeigt ihn vorher schon.
 */
export function quelleFuer(a: FaelligeAnbindung): Stammdatenquelle {
  // Noch einmal pruefen, was das Anlegen schon geprueft hat: Die Zeile kommt
  // aus der Datenbank, und die ist keine vertrauenswuerdige Eingabe.
  if (!variableErlaubt(a.schluesselVariable)) {
    throw new QuelleNichtErreichbar('Die Umgebungsvariable der Anbindung trägt nicht das Präfix DMS_ANBINDUNG_.')
  }
  const grund = adresseAbgelehnt(a.adresse)
  if (grund !== null) throw new QuelleNichtErreichbar(grund)
  const schluessel = process.env[a.schluesselVariable]
  if (schluessel === undefined || schluessel === '') {
    throw new QuelleNichtErreichbar(
      `Die Umgebungsvariable „${a.schluesselVariable}" ist auf diesem Rechner nicht gesetzt.`,
    )
  }
  switch (a.quelle) {
    case 'remas':
      return new RemasQuelle({ adresse: a.adresse, schluessel, mandant: a.externerMandant })
    case 'realesos':
      throw new QuelleNichtErreichbar('Der RealesOS-Adapter ist noch nicht gebaut (ADR 0012, E-8).')
  }
}

/** Woran es lag — ohne Daten aus der Quelle. */
function fehlerklasse(fehler: unknown): string {
  if (fehler instanceof FormAbweichung) return fehler.message
  if (fehler instanceof QuelleNichtErreichbar) return fehler.message
  if (fehler instanceof SpiegelAbgelehnt) return fehler.message
  if (fehler instanceof Error) {
    if (fehler.message.includes('row-level security')) {
      return 'Dafür fehlt dem Träger das Recht (Zeilenrechte).'
    }
    if (fehler.message.includes('invalid input syntax')) {
      return 'Ein Wert aus der Quelle passt nicht in sein Feld (Datum, Zahl oder Kennung).'
    }
    if (fehler.message.includes('duplicate key')) {
      return 'Ein Datensatz kollidiert mit einem bestehenden (Schlüssel schon vergeben).'
    }
    // Nur die erste Zeile der Meldung, nie `detail` (dort steht der
    // Schluesselwert, bei einem Benutzer eine E-Mail-Adresse) -- und ohne
    // alles, was pg in Anfuehrungszeichen zitiert: das sind Werte.
    return `Unerwarteter Fehler: ${fehler.message.split('\n')[0]!.replace(/"[^"]*"/g, '…').slice(0, 300)}`
  }
  return 'Unerwarteter Fehler.'
}

export interface Durchgangsergebnis {
  anbindungen: number
  getragen: number
  befunde: number
  gescheitert: number
}

/**
 * Ein Durchgang über alle fälligen Anbindungen.
 *
 * `fabrik` ist für Tests da — damit sie eine Quelle einsetzen können, die
 * kein Netz braucht.
 */
export async function anbindungDurchgang(
  fabrik: Quellenfabrik = quelleFuer,
  grenze = 20,
): Promise<Durchgangsergebnis> {
  const faellig = await alsAnmeldung(async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      'select * from dms.anbindungen_faellig($1)',
      [grenze],
    )
    return rows.map(
      (z): FaelligeAnbindung => ({
        anbindungId: String(z['anbindung_id']),
        mandantId: String(z['mandant_id']),
        quelle: String(z['quelle']) as Quellenname,
        adresse: String(z['adresse']),
        schluesselVariable: String(z['schluessel_variable']),
        externerMandant: String(z['externer_mandant']),
        traegerId: String(z['traeger_id']),
        traegerAktiv: z['traeger_aktiv'] === true,
      }),
    )
  })

  const ergebnis: Durchgangsergebnis = { anbindungen: faellig.length, getragen: 0, befunde: 0, gescheitert: 0 }

  for (const a of faellig) {
    if (!a.traegerAktiv) {
      await stillstand(a.anbindungId, 'Der Träger ist gesperrt — die Anbindung steht still.')
      ergebnis.gescheitert += 1
      continue
    }

    const begonnen = new Date()
    let quelle: Stammdatenquelle
    try {
      quelle = fabrik(a)
    } catch (fehler) {
      await abgebrochen(a, begonnen, fehlerklasse(fehler))
      ergebnis.gescheitert += 1
      continue
    }

    try {
      const e = await alsBenutzer(a.traegerId, async (c) => {
        const e: Spiegelergebnis = await spiegeln(c, a.mandantId, quelle)
        await c.query('select dms.anbindung_lauf_vermerken($1, $2, $3, $4::jsonb, $5)', [
          a.anbindungId,
          begonnen,
          e.befunde.length > 0 ? 'befunde' : 'getragen',
          JSON.stringify(e.zaehlwerte),
          e.befunde.length > 0 ? e.befunde.join(' ') : null,
        ])
        return e
      })
      if (e.befunde.length > 0) ergebnis.befunde += 1
      else ergebnis.getragen += 1
    } catch (fehler) {
      await abgebrochen(a, begonnen, fehlerklasse(fehler))
      ergebnis.gescheitert += 1
    }
  }

  return ergebnis
}

async function abgebrochen(a: FaelligeAnbindung, begonnen: Date, grund: string): Promise<void> {
  try {
    await alsBenutzer(a.traegerId, (c) =>
      c.query('select dms.anbindung_lauf_vermerken($1, $2, $3, $4::jsonb, $5)', [
        a.anbindungId,
        begonnen,
        'abgebrochen',
        '{}',
        grund,
      ]),
    )
  } catch {
    // Auch der Vermerk scheitert (etwa: Träger ohne Mandant) -- dann wenigstens
    // "nachgesehen" und der Grund an der Anbindung.
    await stillstand(a.anbindungId, grund)
  }
}

async function stillstand(anbindungId: string, grund: string): Promise<void> {
  await alsAnmeldung((c) =>
    c.query('select dms.anbindung_stillstand_vermerken($1, $2)', [anbindungId, grund]),
  )
}

/**
 * „Jetzt spiegeln": nicht hier und jetzt, sondern beim nächsten Takt des
 * Workers. Ein Spiegellauf spricht ein fremdes System an und kann Minuten
 * dauern — das gehört nicht in einen Request. Der Knopf setzt die Anbindung
 * nur auf fällig.
 */
export async function anbindungJetzt(benutzerId: string, anbindungId: string): Promise<void> {
  await alsBenutzer(benutzerId, async (c) => {
    const { rowCount } = await c.query(
      `update anbindung set zuletzt_geprueft = null where id = $1 and aktiv`,
      [anbindungId],
    )
    mussGewirktHaben(rowCount ?? 0)
  })
}
