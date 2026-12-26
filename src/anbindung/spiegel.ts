/**
 * Der Spiegeldurchgang: eine Stammdatenquelle in die DMS-Tabellen schreiben
 * (ADR 0012).
 *
 * Läuft unter den Rechten des Einrichters der Anbindung, in **einer**
 * Transaktion mit dem Vermerk des Laufs. Quellenunabhängig: Was hereinkommt,
 * trägt schon die Werte des DMS; die Übersetzung ist Sache der Umsetzung je
 * Wirt.
 *
 * Drei Regeln, die jede Tabelle gleich behandelt:
 *
 *   * **Idempotent über (Mandant, Quelle, externe Kennung).** Eine Zeile
 *     wird gefunden und abgeglichen, nie ein zweites Mal angelegt. Ein
 *     zweiter Lauf über dieselben Daten ändert nichts — die Tests zählen das.
 *   * **Von Hand Angelegtes wird übernommen, nicht verdoppelt.** Ein Objekt
 *     mit derselben Nummer, eine Einheit mit derselben Nummer im Objekt, ein
 *     Benutzer mit derselben E-Mail: Der Spiegel bindet die bestehende Zeile
 *     an den Wirt (`sync_quelle`, `externe_id`), statt neben ihr eine zweite
 *     zu führen, an der kein Beleg hängt.
 *   * **Nie löschen.** Was der Wirt nicht mehr liefert, wird inaktiv
 *     (Objekt, Firma, Benutzer) oder bekommt ein Ende (Bezug,
 *     Zuständigkeit). Einheit, Person und Vorgang haben keinen solchen
 *     Zustand und bleiben, wie sie zuletzt waren. Der Beleg überlebt das
 *     Objekt.
 *
 * Was eine Policy nicht hergibt, scheitert laut: Ein `insert` ohne Recht
 * wirft; der Lauf wird dann als `abgebrochen` vermerkt. Nur das
 * Benutzerrecht wird vorher gefragt, weil es fehlen **darf** — ein Haus kann
 * Stammdaten spiegeln und die Benutzer von Hand führen.
 *
 * Ohne Messung keine Optimierung (CLAUDE.md): Der Abgleich macht je Zeile ein
 * bis drei kurze Statements. Bei fünfhundert Objekten und einigen tausend
 * Personen ist das ein Lauf von Sekunden; wer es schneller braucht, misst
 * zuerst.
 */

import type { PoolClient } from 'pg'
import {
  FormAbweichung,
  type Quellbezug,
  type Quellenname,
  type Stammdatenquelle,
} from './quelle'

export interface Zaehlwerk {
  neu: number
  geaendert: number
  /** Von Hand angelegte Zeile an den Wirt gebunden. */
  uebernommen: number
  inaktiv: number
  /** Nicht geschrieben, weil ein Bezug fehlt (Objekt, Einheit, Person, Benutzer unbekannt). */
  uebersprungen: number
}

export const TABELLEN = [
  'objekte',
  'einheiten',
  'personen',
  'firmen',
  'benutzer',
  'zustaendigkeiten',
  'bezuege',
  'vorgaenge',
] as const
export type Tabelle = (typeof TABELLEN)[number]
export type Zaehlwerte = Record<Tabelle, Zaehlwerk>

export interface Spiegelergebnis {
  zaehlwerte: Zaehlwerte
  /** Sätze ohne Personendaten: was ausgelassen wurde und warum. */
  befunde: string[]
}

export class SpiegelAbgelehnt extends Error {}

const KUERZEL = /^[A-Za-zÄÖÜäöüß]{2,5}$/

function leer(): Zaehlwerk {
  return { neu: 0, geaendert: 0, uebernommen: 0, inaktiv: 0, uebersprungen: 0 }
}

function leereZaehlwerte(): Zaehlwerte {
  return Object.fromEntries(TABELLEN.map((t) => [t, leer()])) as Zaehlwerte
}

type Ausgang = 'neu' | 'geaendert' | 'uebernommen' | 'gleich'

interface Abgleich {
  tabelle: string
  /** Hat die Tabelle eine `mandant_id`? Dann gehört sie in den Schlüssel. */
  mitMandant: boolean
  externeId: string
  /** Spalten, die bei jedem Lauf nachgezogen werden. */
  werte: Record<string, unknown>
  /** Casts je Spalte, wo pg den Typ nicht aus dem Wert lesen kann (`date`, `timestamptz`). */
  typen?: Record<string, string>
  /** Spalten, die nur beim Anlegen gesetzt werden. */
  beimAnlegen?: Record<string, unknown>
  /** Natürlicher Schlüssel, über den eine von Hand angelegte Zeile übernommen wird. */
  natuerlich?: Record<string, unknown>
}

/**
 * Eine Zeile mit der Quelle abgleichen.
 *
 * Reihenfolge: über den Spiegelschlüssel aktualisieren (nur wenn sich etwas
 * unterscheidet) → gibt es sie unverändert? → über den natürlichen Schlüssel
 * übernehmen → anlegen. Der Vergleich steht in SQL (`is distinct from`),
 * nicht in JavaScript: `numeric` kommt als Zeichenkette, `date` als
 * verschobenes Datum, und wer das von Hand vergleicht, vergleicht falsch.
 */
async function abgleichen(
  c: PoolClient,
  quelle: Quellenname,
  mandantId: string,
  a: Abgleich,
): Promise<{ id: string; ausgang: Ausgang }> {
  const spalten = Object.keys(a.werte)
  const werte = spalten.map((s) => a.werte[s])
  const cast = (s: string, n: number): string => `$${n}${a.typen?.[s] ? `::${a.typen[s]}` : ''}`

  // Schlüssel: $1 externe_id, $2 sync_quelle, $3 mandant
  const schluessel = a.mitMandant
    ? 'externe_id = $1 and sync_quelle = $2 and mandant_id = $3'
    : 'externe_id = $1 and sync_quelle = $2'
  const basis: unknown[] = a.mitMandant ? [a.externeId, quelle, mandantId] : [a.externeId, quelle]
  const ab = basis.length + 1

  const setzen = spalten.map((s, i) => `${s} = ${cast(s, ab + i)}`).join(', ')
  const links = spalten.join(', ')
  const rechts = spalten.map((s, i) => cast(s, ab + i)).join(', ')

  if (spalten.length > 0) {
    const geaendert = await c.query<{ id: string }>(
      `update ${a.tabelle} set ${setzen}, sync_stand = now()
        where ${schluessel} and (${links}) is distinct from (${rechts})
        returning id`,
      [...basis, ...werte],
    )
    if (geaendert.rows[0]) return { id: geaendert.rows[0].id, ausgang: 'geaendert' }
  }

  const gleich = await c.query<{ id: string }>(
    `select id from ${a.tabelle} where ${schluessel}`,
    basis,
  )
  if (gleich.rows[0]) return { id: gleich.rows[0].id, ausgang: 'gleich' }

  if (a.natuerlich) {
    const n = Object.keys(a.natuerlich)
    const nw = n.map((s) => a.natuerlich![s])
    const nab = ab + spalten.length
    const bedingung = n.map((s, i) => `${s} = $${nab + i}`).join(' and ')
    const uebernommen = await c.query<{ id: string }>(
      `update ${a.tabelle}
          set externe_id = $1, sync_quelle = $2, sync_stand = now()${spalten.length ? ', ' + setzen : ''}
        where ${bedingung} and sync_quelle is null
          ${a.mitMandant ? 'and mandant_id = $3' : ''}
        returning id`,
      [...basis, ...werte, ...nw],
    )
    if (uebernommen.rows[0]) return { id: uebernommen.rows[0].id, ausgang: 'uebernommen' }
  }

  const anlegen = { ...a.beimAnlegen, ...a.werte }
  const as = Object.keys(anlegen)
  const aw = as.map((s) => anlegen[s])
  const feste = a.mitMandant
    ? 'externe_id, sync_quelle, mandant_id, sync_stand'
    : 'externe_id, sync_quelle, sync_stand'
  const festeWerte = a.mitMandant ? '$1, $2, $3, now()' : '$1, $2, now()'
  const neu = await c.query<{ id: string }>(
    `insert into ${a.tabelle} (${feste}${as.length ? ', ' + as.join(', ') : ''})
     values (${festeWerte}${as.length ? ', ' + as.map((s, i) => cast(s, ab + i)).join(', ') : ''})
     returning id`,
    [...basis, ...aw],
  )
  return { id: neu.rows[0]!.id, ausgang: 'neu' }
}

function zaehlen(z: Zaehlwerk, ausgang: Ausgang): void {
  if (ausgang !== 'gleich') z[ausgang] += 1
}

/** Alle Zeilen einer Quelle in einer Tabelle: externe Kennung → Kennung. */
async function karte(
  c: PoolClient,
  tabelle: string,
  quelle: Quellenname,
  mandantId: string | null,
  zusatz = '',
): Promise<Map<string, { id: string; objektId: string | null }>> {
  const { rows } = await c.query<{ id: string; externe_id: string; objekt_id: string | null }>(
    `select id, externe_id, ${zusatz ? zusatz : 'null'} as objekt_id
       from ${tabelle}
      where sync_quelle = $1 ${mandantId ? 'and mandant_id = $2' : ''}`,
    mandantId ? [quelle, mandantId] : [quelle],
  )
  return new Map(rows.map((z) => [z.externe_id, { id: z.id, objektId: z.objekt_id }]))
}

export async function spiegeln(
  c: PoolClient,
  mandantId: string,
  quelle: Stammdatenquelle,
): Promise<Spiegelergebnis> {
  const abweichungen = await quelle.formPruefen()
  if (abweichungen.length > 0) throw new FormAbweichung(abweichungen)

  const rechte = await c.query<{
    s: boolean
    b: boolean
    mandantenweit: boolean
    traeger_id: string
    traeger_email: string
    traeger_externe_id: string | null
    traeger_quelle: string | null
  }>(
    `select dms.darf('stammdaten_pflegen') as s,
            dms.darf('benutzer_verwalten') as b,
            exists (select 1 from benutzer_rolle_objekt bro
                     where bro.benutzer_id = b.id and bro.objekt_id is null
                       and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)) as mandantenweit,
            b.id as traeger_id, b.email as traeger_email,
            b.externe_id as traeger_externe_id, b.sync_quelle as traeger_quelle
       from benutzer b where b.id = dms.mein_benutzer()`,
  )
  const traeger = rechte.rows[0]
  if (traeger?.s !== true) {
    throw new SpiegelAbgelehnt('Der Träger der Anbindung darf keine Stammdaten pflegen.')
  }
  // Einheit, Bezug, Zustaendigkeit und Vorgang haengen an der Objektsicht;
  // ein Traeger mit Rolle nur auf einzelne Objekte saehe ein frisch
  // gespiegeltes Objekt nicht, und der naechste insert scheiterte an der
  // Policy -- mit einer Meldung, die das nicht sagt.
  if (!traeger.mandantenweit) {
    throw new SpiegelAbgelehnt('Der Träger der Anbindung braucht eine mandantenweite Rolle (ohne Objekt).')
  }
  const darfBenutzer = traeger.b === true

  const q = quelle.name
  const z = leereZaehlwerte()
  const befunde: string[] = []

  // -- Objekte ---------------------------------------------------------------
  const objekteGesehen: string[] = []
  for await (const o of quelle.objekte()) {
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'objekt',
      mitMandant: true,
      externeId: o.externeId,
      werte: {
        objektnummer: o.nummer,
        bezeichnung: o.bezeichnung,
        adresse: o.adresse,
        verwaltungsart: o.verwaltungsart,
        aktiv: o.aktiv,
      },
      natuerlich: { objektnummer: o.nummer },
    })
    zaehlen(z.objekte, ausgang)
    objekteGesehen.push(o.externeId)
  }
  z.objekte.inaktiv = await verschwundene(c, befunde, 'objekte', objekteGesehen, {
    bestand: `select 1 from objekt where mandant_id = $1 and sync_quelle = $2`,
    beenden: `update objekt set aktiv = false, sync_stand = now()
      where mandant_id = $1 and sync_quelle = $2 and aktiv and not (externe_id = any($3::text[]))`,
    werte: [mandantId, q],
  })
  const objekte = await karte(c, 'objekt', q, mandantId)

  // -- Einheiten -------------------------------------------------------------
  const einheitenGesehen: string[] = []
  for await (const e of quelle.einheiten()) {
    const objekt = objekte.get(e.objektExterneId)
    if (!objekt) {
      z.einheiten.uebersprungen += 1
      continue
    }
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'einheit',
      mitMandant: false,
      externeId: e.externeId,
      werte: {
        objekt_id: objekt.id,
        einheitsnummer: e.nummer,
        lage: e.lage,
        typ: e.typ,
        mea: e.mea,
        wohnflaeche: e.wohnflaeche,
      },
      typen: { mea: 'numeric', wohnflaeche: 'numeric' },
      natuerlich: { objekt_id: objekt.id, einheitsnummer: e.nummer },
    })
    zaehlen(z.einheiten, ausgang)
    einheitenGesehen.push(e.externeId)
  }
  const einheiten = await karte(c, 'einheit', q, null, 'objekt_id')

  // -- Personen --------------------------------------------------------------
  const personenGesehen: string[] = []
  for await (const p of quelle.personen()) {
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'person',
      mitMandant: true,
      externeId: p.externeId,
      werte: { name: p.name, email: p.email, art: p.art },
    })
    zaehlen(z.personen, ausgang)
    personenGesehen.push(p.externeId)
  }
  const personen = await karte(c, 'person', q, mandantId)

  // -- Firmen → Kreditoren ---------------------------------------------------
  const firmenGesehen: string[] = []
  for await (const f of quelle.firmen()) {
    const ist = await c.query<{ status: string }>(
      `select status from kreditor where mandant_id = $1 and sync_quelle = $2 and externe_id = $3`,
      [mandantId, q, f.externeId],
    )
    // `gesperrt` ist eine Entscheidung des Hauses (Betrugsschutz) und wird
    // vom Wirt nicht aufgehoben. Nur zwischen aktiv und inaktiv folgt der
    // Spiegel der Quelle.
    const status =
      ist.rows[0]?.status === 'gesperrt' ? 'gesperrt' : f.aktiv ? 'aktiv' : 'inaktiv'
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'kreditor',
      mitMandant: true,
      externeId: f.externeId,
      werte: { name: f.name, ust_id: f.ustId, email: f.email, status },
    })
    zaehlen(z.firmen, ausgang)
    firmenGesehen.push(f.externeId)
  }
  z.firmen.inaktiv = await verschwundene(c, befunde, 'firmen', firmenGesehen, {
    bestand: `select 1 from kreditor where mandant_id = $1 and sync_quelle = $2`,
    beenden: `update kreditor set status = 'inaktiv', sync_stand = now()
      where mandant_id = $1 and sync_quelle = $2 and status = 'aktiv'
        and not (externe_id = any($3::text[]))`,
    werte: [mandantId, q],
  })

  // -- Benutzer --------------------------------------------------------------
  if (darfBenutzer) {
    const benutzerGesehen: string[] = []
    let kuerzelVerworfen = 0
    let traegerInaktivGemeldet = false
    for await (const b of quelle.benutzer()) {
      // Der Traeger fuehrt diesen Lauf. Meldet der Wirt ihn inaktiv, bleibt er
      // hier aktiv -- sonst saehe ab diesem Statement keine Policy mehr etwas,
      // die Transaktion rollte zurueck, und jeder weitere Takt scheiterte mit
      // einem Satz, der das nicht sagt. Das Haus entscheidet ueber ihn.
      const istTraeger =
        (traeger.traeger_quelle === q && traeger.traeger_externe_id === b.externeId) ||
        traeger.traeger_email.toLowerCase() === b.email.toLowerCase()
      if (istTraeger && !b.aktiv) traegerInaktivGemeldet = true
      let kuerzel = b.kuerzel !== null && KUERZEL.test(b.kuerzel) ? b.kuerzel : null
      if (kuerzel !== null) {
        // Das Kürzel ist je Mandant eindeutig. Trägt es schon jemand anderes,
        // bleibt es hier leer -- ein Kürzel ist Komfort, ein geplatzter Lauf nicht.
        const belegt = await c.query(
          `select 1 from benutzer
            where mandant_id = $1 and upper(kuerzel) = upper($2)
              and not (sync_quelle = $3 and externe_id = $4)
              and not (sync_quelle is null and email = $5)`,
          [mandantId, kuerzel, q, b.externeId, b.email],
        )
        if ((belegt.rowCount ?? 0) > 0) {
          kuerzel = null
          kuerzelVerworfen += 1
        }
      }
      const { ausgang } = await abgleichen(c, q, mandantId, {
        tabelle: 'benutzer',
        mitMandant: true,
        externeId: b.externeId,
        werte: { name: b.name, email: b.email, kuerzel, ...(istTraeger ? {} : { aktiv: b.aktiv }) },
        natuerlich: { email: b.email },
      })
      zaehlen(z.benutzer, ausgang)
      benutzerGesehen.push(b.externeId)
    }
    if (kuerzelVerworfen > 0) {
      befunde.push(`${kuerzelVerworfen} Kürzel nicht übernommen, weil im Haus schon vergeben.`)
    }
    if (traegerInaktivGemeldet) {
      befunde.push('Der Wirt meldet den Träger der Anbindung als inaktiv; er bleibt hier aktiv, bis das Haus entscheidet.')
    }
    // Den Träger selbst nie sperren: Er führt diesen Lauf gerade.
    z.benutzer.inaktiv = await verschwundene(c, befunde, 'benutzer', benutzerGesehen, {
      bestand: `select 1 from benutzer where mandant_id = $1 and sync_quelle = $2`,
      beenden: `update benutzer set aktiv = false, sync_stand = now()
        where mandant_id = $1 and sync_quelle = $2 and aktiv
          and not (externe_id = any($3::text[]))
          and id <> dms.mein_benutzer()`,
      werte: [mandantId, q],
    })
  } else {
    befunde.push(
      'Benutzer nicht gespiegelt: Der Träger der Anbindung darf keine Benutzer verwalten.',
    )
  }
  const benutzer = await karte(c, 'benutzer', q, mandantId)

  // -- Zuständigkeiten -------------------------------------------------------
  const zustaendigGesehen: string[] = []
  for await (const s of quelle.zustaendigkeiten()) {
    const objekt = objekte.get(s.objektExterneId)
    const person = benutzer.get(s.benutzerExterneId)
    if (!objekt || !person) {
      z.zustaendigkeiten.uebersprungen += 1
      continue
    }
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'objekt_zustaendigkeit',
      mitMandant: false,
      externeId: s.externeId,
      werte: { objekt_id: objekt.id, benutzer_id: person.id, gueltig_bis: null },
      typen: { gueltig_bis: 'date' },
      beimAnlegen: { art: 'hauptverantwortlich' },
    })
    zaehlen(z.zustaendigkeiten, ausgang)
    zustaendigGesehen.push(s.externeId)
  }
  z.zustaendigkeiten.inaktiv = await verschwundene(c, befunde, 'zustaendigkeiten', zustaendigGesehen, {
    bestand: `select 1 from objekt_zustaendigkeit zu join objekt o on o.id = zu.objekt_id
               where o.mandant_id = $1 and zu.sync_quelle = $2`,
    beenden: `update objekt_zustaendigkeit zu
        set gueltig_bis = greatest(zu.gueltig_von, current_date), sync_stand = now()
       from objekt o
      where o.id = zu.objekt_id and o.mandant_id = $1
        and zu.sync_quelle = $2 and zu.gueltig_bis is null
        and not (zu.externe_id = any($3::text[]))`,
    werte: [mandantId, q],
  })

  // -- Bezüge ----------------------------------------------------------------
  const bezuegeGesehen: string[] = []
  for await (const b of quelle.bezuege()) {
    const person = personen.get(b.personExterneId)
    const einheit = einheiten.get(b.einheitExterneId)
    if (!person || !einheit || einheit.objektId === null) {
      z.bezuege.uebersprungen += 1
      continue
    }
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'person_bezug',
      mitMandant: false,
      externeId: b.externeId,
      werte: {
        person_id: person.id,
        objekt_id: einheit.objektId,
        einheit_id: einheit.id,
        art: b.art,
        gueltig_von: b.gueltigVon,
        gueltig_bis: b.gueltigBis,
      },
      typen: { gueltig_von: 'date', gueltig_bis: 'date' },
    })
    zaehlen(z.bezuege, ausgang)
    bezuegeGesehen.push(b.externeId)
  }
  z.bezuege.inaktiv = await verschwundene(c, befunde, 'bezuege', bezuegeGesehen, {
    bestand: `select 1 from person_bezug pb join objekt o on o.id = pb.objekt_id
               where o.mandant_id = $1 and pb.sync_quelle = $2`,
    beenden: `update person_bezug pb
        set gueltig_bis = greatest(pb.gueltig_von, current_date), sync_stand = now()
       from objekt o
      where o.id = pb.objekt_id and o.mandant_id = $1
        and pb.sync_quelle = $2 and pb.gueltig_bis is null
        and not (pb.externe_id = any($3::text[]))`,
    werte: [mandantId, q],
  })

  // -- Vorgänge --------------------------------------------------------------
  for await (const v of quelle.vorgaenge()) {
    const objekt = objekte.get(v.objektExterneId)
    if (!objekt) {
      z.vorgaenge.uebersprungen += 1
      continue
    }
    const { ausgang } = await abgleichen(c, q, mandantId, {
      tabelle: 'vorgang',
      mitMandant: true,
      externeId: v.externeId,
      // Ohne Eroeffnungszeitpunkt aus der Quelle gilt der Zeitpunkt des
      // Anlegens (Vorgabe der Spalte) -- und bleibt dann stehen, sonst waere
      // jeder Lauf eine Aenderung.
      werte: {
        objekt_id: objekt.id,
        art: v.art,
        bezeichnung: v.bezeichnung,
        status: v.status,
        ...(v.eroeffnetAm === null ? {} : { eroeffnet_am: v.eroeffnetAm }),
        abgeschlossen_am: v.abgeschlossenAm,
      },
      typen: { eroeffnet_am: 'timestamptz', abgeschlossen_am: 'timestamptz' },
    })
    zaehlen(z.vorgaenge, ausgang)
  }

  const uebersprungen = TABELLEN.filter((t) => z[t].uebersprungen > 0)
  if (uebersprungen.length > 0) {
    befunde.push(
      `Übersprungen, weil ein Bezug im Spiegel fehlt: ${uebersprungen
        .map((t) => `${z[t].uebersprungen} ${t}`)
        .join(', ')}.`,
    )
  }

  return { zaehlwerte: z, befunde }
}

/**
 * Was die Quelle nicht mehr liefert, beenden -- **ausser** die Quelle hat
 * fuer diese Tabelle gar nichts geliefert, obwohl der Spiegel Zeilen hat.
 * Dann ist eher der Mandant im Wirt falsch, die RLS des Leseschluessels
 * geaendert oder ein Filter geplatzt, als dass ein Haus alle Objekte verloren
 * haette; der Bestand bleibt, und der Lauf sagt es als Befund. Ohne diese
 * Regel setzte eine leere Antwort in einem Lauf alle Objekte inaktiv und
 * alle Mietzeiten auf heute beendet -- ein falsches Datum in der Mietersicht,
 * bis es jemand merkt.
 */
async function verschwundene(
  c: PoolClient,
  befunde: string[],
  tabelle: Tabelle,
  gesehen: string[],
  sql: { bestand: string; beenden: string; werte: unknown[] },
): Promise<number> {
  if (gesehen.length === 0) {
    const bestand = await c.query(`select exists (${sql.bestand}) as da`, sql.werte)
    if ((bestand.rows[0] as { da: boolean } | undefined)?.da === true) {
      befunde.push(`${tabelle}: Die Quelle lieferte nichts; der Bestand bleibt unverändert.`)
      return 0
    }
  }
  const { rowCount } = await c.query(sql.beenden, [...sql.werte, gesehen])
  return rowCount ?? 0
}

/** Für die Umsetzungen: einen Bezug ohne Beginn kann das DMS nicht führen. */
export function bezugVollstaendig(b: Omit<Quellbezug, 'gueltigVon'> & { gueltigVon: string | null }): b is Quellbezug {
  return b.gueltigVon !== null
}
