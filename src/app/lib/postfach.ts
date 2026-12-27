/**
 * Postfächer und Stempeln.
 *
 * Die drei Postfächer sind Sichten auf `aufgabe`, keine eigenen Ablagen
 * (Konzept 8.5). Was sie unterscheidet, ist der Filter — nicht der Ort, an
 * dem etwas liegt.
 *
 * Das Setzen eines Stempels wird hier serverseitig geprüft. Dass die
 * Oberfläche nur mögliche Schaltflächen zeigt, ist Bequemlichkeit; die
 * Entscheidung, ob ein Stempel gesetzt werden darf, fällt hier.
 */

import { alsBenutzer } from '@/db'
import { kontierungPruefen } from '@/kontierung/kontierung'
import { musterLernen } from '@/kontierung/vorschlag'
import { UebergabeNichtMoeglich, zahlungUebergeben } from '@/zahlung'
import { postablage } from '@/app/lib/zahlungsmittel'
import { ABLAGE } from '@/app/lib/belege'
import { type Stempelplatz, stempeln, vorigeMenschlicheStufe } from '@/workflow/engine'
import { gestaltungLesen, textZusammensetzen, type Gestaltung } from '@/layer/gestaltung'

export interface Postfachzeile {
  aufgabeId: string
  dokumentId: string
  laufId: string
  stufeId: string
  stufe: string
  stufentyp: string
  kreditor: string | null
  /** Kundenrechnung: der Kunde (Person). */
  kunde: string | null
  korrespondent: string | null
  betreff: string | null
  rechnungsnummer: string | null
  brutto: number | null
  objektnummer: string | null
  ordnungsgruppe: string | null
  ampel: string | null
  faelligAm: string | null
  uebernommenVon: string | null
  eingangAm: string
  seitenzahl: number | null
  /** Schriftverkehr: Thema mit GL-Information oder Signalwort (Migration 20261006170000). */
  wichtig: boolean
  /**
   * Die ersten Woerter der ersten Seite -- damit vier Belege "Ohne
   * Bezeichnung" auseinanderzuhalten sind. Nur ein Anriss, unter der RLS
   * wie der Beleg selbst.
   */
  textanfang: string | null
}

const ZEILEN_ABFRAGE = `
  select a.id as aufgabe_id, d.id as dokument_id, l.id as lauf_id,
         s.id as stufe_id, s.bezeichnung as stufe, s.stufentyp,
         k.name as kreditor, kp.name as kunde, f.rechnungsnummer, f.brutto,
         sv.korrespondent, sv.betreff,
         o.objektnummer, og.name as ordnungsgruppe, d.ampel_gesamt,
         a.faellig_am, a.uebernommen_von,
         d.eingang_am, d.seitenzahl, d.wichtig,
         (select left(regexp_replace(s1.text, '\\s+', ' ', 'g'), 70)
            from dokument_seite s1
           where s1.dokument_id = d.id and s1.seite = 1) as textanfang
    from aufgabe a
    join dokument_lauf l on l.id = a.lauf_id
    join dokument d on d.id = l.dokument_id
    join prozessstufe s on s.id = a.stufe_id
    left join rechnung_fakten f on f.dokument_id = d.id
    left join kreditor k on k.id = f.kreditor_id
    left join person kp on kp.id = f.kunde_person_id
    left join schriftverkehr_fakten sv on sv.dokument_id = d.id
    left join objekt o on o.id = d.objekt_id
    left join ordnungsgruppe og on og.id = d.ordnungsgruppe_id
   where a.status in ('offen','in_arbeit')
`

function zeile(z: Record<string, unknown>): Postfachzeile {
  const text = (wert: unknown): string | null => (wert == null ? null : String(wert))
  return {
    aufgabeId: String(z['aufgabe_id']),
    dokumentId: String(z['dokument_id']),
    laufId: String(z['lauf_id']),
    stufeId: String(z['stufe_id']),
    stufe: String(z['stufe']),
    stufentyp: String(z['stufentyp']),
    kreditor: text(z['kreditor']),
    kunde: text(z['kunde']),
    korrespondent: text(z['korrespondent']),
    betreff: text(z['betreff']),
    rechnungsnummer: text(z['rechnungsnummer']),
    brutto: z['brutto'] == null ? null : Number(z['brutto']),
    objektnummer: text(z['objektnummer']),
    ordnungsgruppe: text(z['ordnungsgruppe']),
    ampel: text(z['ampel_gesamt']),
    faelligAm: text(z['faellig_am']),
    uebernommenVon: text(z['uebernommen_von']),
    eingangAm: String(z['eingang_am']),
    seitenzahl: z['seitenzahl'] == null ? null : Number(z['seitenzahl']),
    wichtig: z['wichtig'] === true,
    textanfang: text(z['textanfang']),
  }
}

/** Persönliches Postfach: was mir zugewiesen ist. */
export async function persoenlichesPostfach(benutzerId: string): Promise<Postfachzeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query(
      `${ZEILEN_ABFRAGE} and a.zugewiesen_benutzer = dms.mein_benutzer()
        order by a.faellig_am nulls last, d.eingang_am`,
    )
    return rows.map(zeile)
  })
}

/**
 * Ohne Zustaendigkeit: Aufgaben, die niemanden haben -- weil der Beleg kein
 * Objekt hat (Scan ohne Text, keine Erkennung) und die Stufe die
 * Objektverantwortliche verlangt. Bis hierher standen sie in keinem
 * Postfach; der erste echte Scan beim Bedienen verschwand genau so. Sichtbar
 * fuer jeden, der den Beleg sieht (ohne Objekt: das ganze Haus), damit
 * jemand die Angaben nachtraegt (`belege/nachtragen.ts`).
 */
export async function ohneZustaendigkeit(benutzerId: string): Promise<Postfachzeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query(
      `${ZEILEN_ABFRAGE}
         and a.zugewiesen_benutzer is null
         and a.zugewiesen_gruppe is null
         and a.zugewiesen_rolle is null
        order by d.eingang_am`,
    )
    return rows.map(zeile)
  })
}

/**
 * Pool-Postfach: Aufgaben, die einer Gruppe oder einer Rolle gehören statt
 * einer Person — Spezialgebiet und Fachrolle. Wer eine übernimmt, sperrt sie
 * für eine Weile; bei Untätigkeit fällt sie zurück (Konzept 8.6).
 *
 * Die Rollenzuweisung wird gegen `benutzer_rolle_objekt` geprüft: Eine Rolle,
 * die jemand nur für Objekt 42 trägt, öffnet ihm nicht die Belege von
 * Objekt 43.
 */
export async function poolPostfach(benutzerId: string): Promise<Postfachzeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query(
      `${ZEILEN_ABFRAGE}
         and (
           a.zugewiesen_gruppe = any (dms.meine_gruppen())
           or exists (
             select 1 from benutzer_rolle_objekt bro
              where bro.rolle_id = a.zugewiesen_rolle
                and bro.benutzer_id = dms.mein_benutzer()
                and (bro.objekt_id = d.objekt_id or bro.objekt_id is null)
                and bro.gueltig_von <= current_date
                and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)
           )
         )
         and (a.sperre_bis is null or a.sperre_bis < now()
              or a.uebernommen_von = dms.mein_benutzer())
        order by a.faellig_am nulls last, d.eingang_am`,
    )
    return rows.map(zeile)
  })
}

export interface Klaerungszeile {
  klaerungId: string
  dokumentId: string
  grund: string
  kommentar: string
  wiedervorlageAm: string
  kreditor: string | null
  korrespondent: string | null
  betreff: string | null
  brutto: number | null
}

/** Klärungspostfach: persönlich, mit Wiedervorlage. */
export async function klaerungsPostfach(benutzerId: string): Promise<Klaerungszeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      `select kl.id, kl.dokument_id, kl.grund, kl.kommentar, kl.wiedervorlage_am,
              k.name as kreditor, f.brutto,
              sv.korrespondent, sv.betreff
         from klaerung kl
         join dokument d on d.id = kl.dokument_id
         left join rechnung_fakten f on f.dokument_id = d.id
         left join kreditor k on k.id = f.kreditor_id
         left join schriftverkehr_fakten sv on sv.dokument_id = d.id
        where kl.erledigt_am is null
          and kl.verantwortlich_benutzer = dms.mein_benutzer()
        order by kl.wiedervorlage_am`,
    )
    return rows.map((z) => ({
      klaerungId: String(z['id']),
      dokumentId: String(z['dokument_id']),
      grund: String(z['grund']),
      kommentar: String(z['kommentar']),
      wiedervorlageAm: String(z['wiedervorlage_am']),
      kreditor: z['kreditor'] == null ? null : String(z['kreditor']),
      korrespondent: z['korrespondent'] == null ? null : String(z['korrespondent']),
      betreff: z['betreff'] == null ? null : String(z['betreff']),
      brutto: z['brutto'] == null ? null : Number(z['brutto']),
    }))
  })
}

export interface Stempelknopf {
  stempeltypId: string
  name: string
  entscheidung: string
  farbe: string | null
  kommentarPflicht: boolean
  /** Aussehen des Stempeltyps -- fuer den Abdruck, bevor er gespeichert ist. */
  gestaltung: Gestaltung
  /** Der Text, wie ihn der Trigger setzen wird: heutiges Datum, Name des Handelnden. */
  vorschautext: string
  /**
   * Woher die Erlaubnis kommt (ADR 0013): 'recht' -- eine Zeile in
   * stempel_recht hat geoeffnet; 'rueckfall' -- keine Zeile nennt den
   * Stempeltyp, der Benutzer traegt die Aufgabe. Die Aufgabenseite sagt das.
   */
  grundlage: 'recht' | 'rueckfall'
}

/**
 * Warum an dieser Stufe kein Stempel moeglich ist -- je Stempeltyp der
 * Satz der Prueffunktion. Fuer die Aufgabenseite, wenn keine Knoepfe da
 * sind: Eine Vertretung ohne Recht sah bis hierher nur eine leere Flaeche.
 */
export interface Stempelhindernis {
  name: string
  grund: string
}

export async function stempelhindernisseLaden(
  benutzerId: string,
  laufId: string,
  stufeId: string,
): Promise<Stempelhindernis[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ name: string; grund: string | null }>(
      `select st.name, p.grund
         from prozessstufe_stempeltyp pst
         join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
         cross join lateral dms.stempel_pruefung($1, $2, st.id, dms.mein_benutzer()) p
        where pst.stufe_id = $2
        order by pst.sortierung, st.name`,
      [laufId, stufeId],
    )
    return rows.flatMap((r) => (r.grund === null ? [] : [{ name: r.name, grund: r.grund }]))
  })
}

const BETRAG = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const TAG = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' })
const UHR = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })

export async function aufgabeLaden(
  benutzerId: string,
  aufgabeId: string,
): Promise<{ zeile: Postfachzeile; stempel: Stempelknopf[] } | null> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      `${ZEILEN_ABFRAGE} and a.id = $1`,
      [aufgabeId],
    )
    const z = rows[0]
    if (z === undefined) return null
    const gefunden = zeile(z)

    const { rows: knoepfe } = await c.query<Record<string, unknown>>(
      'select * from dms.moegliche_stempel($1, $2)',
      [gefunden.laufId, gefunden.stufeId],
    )
    // Gestaltung und Name des Handelnden fuer den Abdruck vor dem Speichern:
    // derselbe Text, den der Trigger schreiben wird -- mit Datum und Uhrzeit
    // von jetzt, was beim Speichern um Sekunden abweichen kann.
    const [{ rows: typen }, { rows: ich }] = await Promise.all([
      c.query<{ id: string; gestaltung: unknown }>('select id, gestaltung from stempeltyp where id = any($1::uuid[])', [
        knoepfe.map((k) => String(k['stempeltyp_id'])),
      ]),
      c.query<{ name: string }>('select name from benutzer where id = dms.mein_benutzer()'),
    ])
    const jetzt = new Date()
    return {
      zeile: gefunden,
      stempel: knoepfe.map((k) => {
        const name = String(k['name'])
        const gestaltung = gestaltungLesen(typen.find((t) => t.id === String(k['stempeltyp_id']))?.gestaltung)
        return {
          stempeltypId: String(k['stempeltyp_id']),
          name,
          entscheidung: String(k['entscheidung']),
          farbe: k['farbe'] == null ? null : String(k['farbe']),
          kommentarPflicht: Boolean(k['kommentar_pflicht']),
          grundlage: k['grundlage'] === 'rueckfall' ? 'rueckfall' : 'recht',
          gestaltung,
          vorschautext: textZusammensetzen(gestaltung.felder, {
            text: name,
            mitarbeiter: ich[0]?.name ?? null,
            datum: TAG.format(jetzt),
            uhrzeit: UHR.format(jetzt),
            kommentar: null,
            objekt: gefunden.objektnummer === null ? null : `Objekt ${gefunden.objektnummer}`,
            betrag: gefunden.brutto === null ? null : `${BETRAG.format(gefunden.brutto)} EUR`,
            stufe: gefunden.stufe,
            // Die Nummer steht nicht in der Postfachzeile; im Abdruck vor dem
            // Speichern fehlt sie, der Trigger setzt sie beim Speichern.
            paginiernummer: null,
          }),
        }
      }),
    }
  })
}

export class StempelAbgelehnt extends Error {}

/**
 * Setzt einen Stempel — nach serverseitiger Prüfung.
 *
 * Geprüft wird gegen `dms.moegliche_stempel`, also gegen dieselbe Quelle, aus
 * der die Oberfläche ihre Schaltflächen bezieht. Ein untergeschobener
 * Stempeltyp scheitert hier, nicht erst an der Datenbank.
 */
export async function stempelSetzen(
  benutzerId: string,
  eingabe: {
    aufgabeId: string
    stempeltypId: string
    kommentar?: string | null
    wiedervorlageAm?: string | null
    /** Vom Menschen gewaehlte Lage des Abdrucks; ohne sie waehlt die Datenbank. */
    lage?: Stempelplatz | null
  },
): Promise<void> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ lauf_id: string; stufe_id: string; dokument_id: string }>(
      `select a.lauf_id, a.stufe_id, l.dokument_id
         from aufgabe a join dokument_lauf l on l.id = a.lauf_id
        where a.id = $1 and a.status in ('offen','in_arbeit')`,
      [eingabe.aufgabeId],
    )
    const aufgabe = rows[0]
    if (aufgabe === undefined) throw new StempelAbgelehnt('Aufgabe nicht offen')

    const { rows: erlaubt } = await c.query<{
      stempeltyp_id: string
      entscheidung: string
      kommentar_pflicht: boolean
    }>('select * from dms.moegliche_stempel($1, $2)', [aufgabe.lauf_id, aufgabe.stufe_id])

    const gewaehlt = erlaubt.find((e) => e.stempeltyp_id === eingabe.stempeltypId)
    if (gewaehlt === undefined) {
      // Den Grund sagt die Prueffunktion -- derselbe Satz, den der Trigger
      // werfen wuerde (ADR 0013). "Nicht moeglich" liess einen Vertreter
      // ohne Recht raten.
      const { rows: befund } = await c.query<{ grund: string | null }>(
        'select dms.darf_stempeln($1, $2, $3, dms.mein_benutzer()) as grund',
        [aufgabe.lauf_id, aufgabe.stufe_id, eingabe.stempeltypId],
      )
      throw new StempelAbgelehnt(befund[0]?.grund ?? 'Dieser Stempel ist an dieser Stufe nicht möglich')
    }

    // Die Lage vorab pruefen -- dieselbe Funktion, die der Trigger ruft. So
    // kommt der Grund als Satz zum Anwender statt als Datenbankfehler.
    if (eingabe.lage != null) {
      const l = eingabe.lage
      const { rows: befund } = await c.query<{ grund: string | null }>(
        'select dms.stempel_lage_pruefen($1, null, $2, $3, $4, $5, $6) as grund',
        [aufgabe.dokument_id, Math.round(l.seite), Math.round(l.x), Math.round(l.y), Math.round(l.breite), Math.round(l.hoehe)],
      )
      if (befund[0]?.grund != null) {
        throw new StempelAbgelehnt(`Der Stempel kann dort nicht stehen: ${befund[0].grund}`)
      }
    }

    // Eine Dauerakte wird erst abgelegt, wenn Titel und Objekt stehen (ADR
    // 0011): Nach "Abgelegt" ist die Faktentabelle fest, und eine Akte ohne
    // Namen oder Objekt bekaeme nie mehr einen -- nachtragNoetig steuert nur
    // die Anzeige, hier ist die Grenze.
    if (gewaehlt.entscheidung === 'freigabe') {
      const { rows: akte } = await c.query<{ belegart: string; objekt_id: string | null; titel: string | null }>(
        `select d.belegart, d.objekt_id, f.titel
           from dokument d left join dauerakte_fakten f on f.dokument_id = d.id
          where d.id = $1`,
        [aufgabe.dokument_id],
      )
      const z = akte[0]
      if (z?.belegart === 'dauerakte' && (z.titel === null || z.objekt_id === null)) {
        throw new StempelAbgelehnt('Eine Dauerakte wird erst abgelegt, wenn Titel und Objekt stehen.')
      }
    }

    // Der Summenzwang blockiert die Kontierungsstufe -- nicht die Ampel, die
    // Stufe (Konzept 6). Ein halb kontierter Beleg darf nicht weiter.
    if (gewaehlt.entscheidung === 'freigabe') {
      const { rows: stufen } = await c.query<{ stufentyp: string }>(
        'select stufentyp from prozessstufe where id = $1',
        [aufgabe.stufe_id],
      )
      if (stufen[0]?.stufentyp === 'kontierung') {
        const hindernis = await kontierungPruefen(c, aufgabe.dokument_id)
        if (hindernis !== null) throw new StempelAbgelehnt(hindernis)
        // Erst jetzt lernen -- nach dem Summenzwang, vor dem Stempel, in
        // derselben Transaktion. Ein Muster aus einer Kontierung, die nie
        // abgeschlossen wurde, waere gelernter Irrtum; scheitert der Stempel,
        // rollt das Lernen mit zurueck.
        await musterLernen(c, aufgabe.dokument_id)
      }

      // Die Zahlungsstufe ist keine Bestaetigung, sondern eine Handlung: Der
      // Stempel uebergibt tatsaechlich. Deshalb steht die Uebergabe vor dem
      // Stempel -- scheitert sie, wird auch nicht gestempelt, und die Aufgabe
      // bleibt offen (Konzept 12).
      if (stufen[0]?.stufentyp === 'zahlung') {
        try {
          const ergebnis = await zahlungUebergeben(c, { ablage: ABLAGE, post: postablage(c) }, {
            dokumentId: aufgabe.dokument_id,
            benutzerId,
          })
          if (ergebnis.status === 'gesperrt') {
            throw new StempelAbgelehnt(ergebnis.hindernis ?? 'Die Zahlung ist gesperrt.')
          }
        } catch (fehler) {
          // Ein nicht eingerichteter Weg ist ein Hindernis, kein Absturz.
          // Beim Bedienen kam hier ein Serverfehler heraus, nachdem der
          // Anwender die Schaltflaeche gedrueckt hatte -- ohne Begruendung
          // und ohne zu wissen, ob gezahlt wurde.
          if (fehler instanceof UebergabeNichtMoeglich) {
            throw new StempelAbgelehnt(fehler.message)
          }
          throw fehler
        }
      }
    }

    /*
     * Ein harter Befund haelt die Bearbeitung an (Konzept 14): IBAN passt
     * nicht zum Kreditor, Dublette. Er faerbt nicht nur -- solange er steht,
     * geht der Beleg nicht weiter. Ablehnen und zur Klaerung geben bleiben
     * moeglich, das sind die beiden Ausgaenge, die einen harten Befund
     * behandeln. Das Handbuch versprach das laengst; geprueft hat es bisher
     * nur die Zahlungssperre.
     */
    if (gewaehlt.entscheidung !== 'ablehnung' && gewaehlt.entscheidung !== 'klaerung') {
      const { rows: harte } = await c.query<{ hinweis: string }>(
        `select hinweis from plausibilitaet_befund
          where dokument_id = $1 and schwere = 'hart' order by erkannt_am limit 1`,
        [aufgabe.dokument_id],
      )
      if (harte[0] !== undefined) {
        throw new StempelAbgelehnt(
          `Ein harter Befund hält den Beleg an: ${harte[0].hinweis} Erst beheben oder ablehnen.`,
        )
      }
    }

    const kommentar = eingabe.kommentar?.trim() ?? ''
    if (gewaehlt.kommentar_pflicht && kommentar === '') {
      throw new StempelAbgelehnt('Für diesen Stempel ist ein Kommentar Pflicht')
    }

    if (gewaehlt.entscheidung === 'klaerung') {
      // Kommentar und Wiedervorlage sind Pflicht, sonst kein Eintritt
      // (Konzept 8.5). Die Prüfung steht hier und als Bedingung in der
      // Tabelle -- die Oberfläche darf nicht die einzige Hürde sein.
      if (kommentar === '') throw new StempelAbgelehnt('Klärung braucht einen Kommentar')
      if (!eingabe.wiedervorlageAm) {
        throw new StempelAbgelehnt('Klärung braucht ein Wiedervorlagedatum')
      }
      await c.query(
        `insert into klaerung (dokument_id, grund, kommentar, eroeffnet_von,
                               verantwortlich_benutzer, stufe_beim_eintritt,
                               wiedervorlage_am)
         values ($1, 'Rueckfrage', $2, dms.mein_benutzer(), dms.mein_benutzer(), $3, $4)`,
        [aufgabe.dokument_id, kommentar, aufgabe.stufe_id, eingabe.wiedervorlageAm],
      )
    }

    if (gewaehlt.entscheidung === 'rueckgabe') {
      // Eine Rueckgabe ohne Grund laesst die vorige Stufe raten, was sie
      // anders entscheiden soll. Und an der ersten Stufe gibt es nichts,
      // wohin sie geht -- dort bleiben Klaerung und Ablehnung.
      if (kommentar === '') {
        throw new StempelAbgelehnt('Eine Rückgabe braucht einen Kommentar: Was soll die vorige Stufe anders entscheiden?')
      }
      if ((await vorigeMenschlicheStufe(c, aufgabe.lauf_id, aufgabe.stufe_id)) === null) {
        throw new StempelAbgelehnt('An der ersten Stufe gibt es keine Rückgabe. Zur Klärung geben oder ablehnen.')
      }
    }

    await stempeln(c, {
      laufId: aufgabe.lauf_id,
      stufeId: aufgabe.stufe_id,
      benutzerId,
      stempeltypId: eingabe.stempeltypId,
      entscheidung: gewaehlt.entscheidung as 'freigabe' | 'ablehnung' | 'rueckgabe' | 'klaerung',
      kommentar: kommentar === '' ? null : kommentar,
      lage: eingabe.lage ?? null,
    })
  })
}

/*
 * Die Stufenuebersicht -- Amagnos Ordnerbaum mit Zaehlern, ohne Ordner.
 *
 * Wer aus Amagno kommt, kennt den Blick auf "01. Freigabe (7)", "02.
 * Sachliche Pruefung (12)". Diese Zahlen fehlten hier; die Postfaecher
 * zeigen nur, was mich selbst betrifft. Die Uebersicht zeigt, **wo alles
 * steht** -- und wo etwas liegen bleibt.
 *
 * **Gruppiert nach Bezeichnung, nicht nach Stufenkennung.** Eine Stufe
 * "Sachliche Pruefung" gibt es je Fassung des Ablaufs einmal; laufende
 * Belege haengen an verschiedenen Fassungen. Ein Mensch meint mit "in der
 * sachlichen Pruefung" alle zusammen.
 *
 * **Laeuft unter der RLS, nicht als security definer** -- dieselbe Regel wie
 * bei den Auswertungen: Eine Kennzahl wird geglaubt. Wer einen Beleg nicht
 * sehen darf, darf ihn auch nicht in einer Summe wiederfinden, und ein
 * Zaehler, der mehr zaehlt als die Liste darunter zeigt, schickt jemanden
 * suchen.
 */

export interface Stufenzaehler {
  belegart: string
  stufe: string
  stufentyp: string
  reihenfolge: number
  offen: number
  ueberfaellig: number
  /** Der aelteste Faelligkeitstermin -- was am laengsten liegt. */
  aeltesteFaelligkeit: string | null
}

export async function stufenuebersicht(benutzerId: string): Promise<Stufenzaehler[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<Record<string, unknown>>(
      `select p.belegart, s.bezeichnung as stufe, s.stufentyp,
              min(s.reihenfolge) as reihenfolge,
              count(*)::int as offen,
              count(*) filter (where a.faellig_am < now())::int as ueberfaellig,
              to_char(min(a.faellig_am), 'YYYY-MM-DD') as aelteste
         from aufgabe a
         join prozessstufe s on s.id = a.stufe_id
         join prozessdefinition p on p.id = s.definition_id
        where a.status in ('offen','in_arbeit')
        group by p.belegart, s.bezeichnung, s.stufentyp
        order by p.belegart, min(s.reihenfolge), s.bezeichnung`,
    )
    return rows.map((z) => ({
      belegart: String(z['belegart']),
      stufe: String(z['stufe']),
      stufentyp: String(z['stufentyp']),
      reihenfolge: Number(z['reihenfolge']),
      offen: Number(z['offen']),
      ueberfaellig: Number(z['ueberfaellig']),
      aeltesteFaelligkeit: z['aelteste'] == null ? null : String(z['aelteste']),
    }))
  })
}

/**
 * Die Belege in einer Stufe -- der Klick auf den "Ordner".
 *
 * Dieselbe Abfrage wie die Postfaecher, nur anders gefiltert: Es ist
 * dieselbe Arbeit. Deshalb steht hier keine zweite Zeilenform.
 */
export async function stufenpostfach(
  benutzerId: string,
  belegart: string,
  stufe: string,
): Promise<Postfachzeile[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query(
      `${ZEILEN_ABFRAGE}
          and d.belegart = $1 and s.bezeichnung = $2
        order by a.faellig_am nulls last, d.eingang_am`,
      [belegart, stufe],
    )
    return rows.map(zeile)
  })
}
