/**
 * Angaben von Hand nachtragen -- die manuelle Zuordnung (Konzept 13: "rot:
 * Bearbeitung gestoppt, manuelle Zuordnung erzwungen").
 *
 * Ein Beleg, dem die Extraktion nichts abgewinnen konnte -- ein Scan ohne
 * Textebene, ein Foto, ein Beleg ohne eingerichtete Erkennung --, kommt
 * ohne Objekt und ohne Kreditor an. Ohne Objekt gibt es keine
 * Objektverantwortliche, die Aufgabe hat niemanden, und der Beleg stand bis
 * hierher in keinem Postfach: nur in der Suche, als "Ohne Bezeichnung".
 * Genau so ist der erste echte Scan beim Bedienen verschwunden.
 *
 * Jetzt: Wer den Beleg sehen darf, traegt Objekt, Gruppe, Kreditor und die
 * Rechnungsdaten nach. Danach laeuft die Pruefung noch einmal, und die
 * offenen Aufgaben ohne Traeger bekommen ihren Traeger -- ueber dieselbe
 * Aufloesung, die die Engine beim Anlegen nimmt.
 *
 * Welche Felder ein Haus unbedingt haben will, sagt das Stammdatum
 * `pflichtfeld` (Konzept 14). Sind nach dem Nachtragen alle da, wird die
 * Extraktions-Ampel gruen: Ein Mensch hat mehr Gewicht als ein Modell, und
 * eine Ampel, die rot bleibt, nachdem jemand alles eingetragen hat, sagt
 * nichts mehr.
 *
 * Nur fuer Belege, die noch nicht archiviert sind; danach ist der Beleg fest
 * (Konzept 19), und die Trigger sagen das deutlicher als jede Meldung hier.
 */

import type { PoolClient } from 'pg'
import { alsBenutzer } from '../db'
import { BELEGARTEN_MIT_RECHNUNGSFAKTEN, istBelegart } from '../belegarten'
import type { Feldname } from '../extraktion/typen'
import { plausibilitaetPruefen } from '../pruefung/plausibilitaet'
import { aufbereitungEinreihen } from '../queue'
import { merkmaleImText } from '../lernen/merkmale'
import { merkmalLernen } from '../lernen/zuordnung'
import { aufgabenNeuZuweisen, belegartWechseln, laufNeuAufsetzen } from '../workflow/engine'
import { schriftverkehrVerteilen } from '../schriftverkehr/verteilung'

export class NachtragAbgelehnt extends Error {}

const MERKMALSNAME: Record<string, string> = {
  kundennummer: 'Kundennummer',
  vertragsnummer: 'Vertragsnummer',
  zaehlernummer: 'Zählernummer',
  objektnummer: 'Objektnummer',
}

export interface Nachtrag {
  /** Belegart von Hand -- stellt den Lauf um, solange keine Entscheidung darin liegt. */
  belegart?: string | null
  objektId?: string | null
  ordnungsgruppeId?: string | null
  kreditorId?: string | null
  /** Kundenrechnung: der Kunde, eine Person aus den Stammdaten (Migration 20261009100000). */
  kundePersonId?: string | null
  rechnungsnummer?: string | null
  /** YYYY-MM-DD */
  rechnungsdatum?: string | null
  brutto?: number | null
  netto?: number | null
  steuer?: number | null
  leistungVon?: string | null
  leistungBis?: string | null
  ibanImBeleg?: string | null
  zahlungsziel?: string | null
  skontoProzent?: number | null
  skontoBis?: string | null
  /** Dauerakte (ADR 0011): Titel, Gueltigkeit, Vertragspartner, Bauteil. */
  titel?: string | null
  gueltigVon?: string | null
  gueltigBis?: string | null
  vertragspartnerKreditorId?: string | null
  bauteilId?: string | null
}

export interface Nachtragsauswahl {
  objekte: Array<{ id: string; objektnummer: string; bezeichnung: string }>
  gruppen: Array<{ id: string; name: string }>
  kreditoren: Array<{ id: string; name: string }>
  /** Fuer Kundenrechnungen: Mieter und Eigentuemer des Hauses. */
  personen: Array<{ id: string; name: string; art: string }>
  /** Fuer Dauerakten: die Bauteile der sichtbaren Objekte (Garantieurkunde der Heizung). */
  bauteile: Array<{ id: string; bezeichnung: string; objektnummer: string }>
}

/** Die Listen fuer das Formular -- alles unter der RLS, also nur das eigene Haus. */
export async function nachtragsauswahl(benutzerId: string): Promise<Nachtragsauswahl> {
  return alsBenutzer(benutzerId, async (c) => ({
    objekte: (
      await c.query<{ id: string; objektnummer: string; bezeichnung: string }>(
        'select id, objektnummer, bezeichnung from objekt order by objektnummer',
      )
    ).rows,
    gruppen: (
      await c.query<{ id: string; name: string }>(
        'select id, name from ordnungsgruppe where aktiv order by sortierung, name',
      )
    ).rows,
    kreditoren: (
      await c.query<{ id: string; name: string }>(
        "select id, name from kreditor where status = 'aktiv' order by name",
      )
    ).rows,
    personen: (
      await c.query<{ id: string; name: string; art: string }>(
        'select id, name, art from person order by name',
      )
    ).rows,
    bauteile: (
      await c.query<{ id: string; bezeichnung: string; objektnummer: string }>(
        `select b.id, b.bezeichnung, o.objektnummer
           from bauteil b join objekt o on o.id = b.objekt_id
          where b.aktiv order by o.objektnummer, b.bezeichnung`,
      )
    ).rows,
  }))
}

/** Ob am Beleg das fehlt, was ein Mensch nachtragen muesste. */
export function nachtragNoetig(zeile: {
  objektnummer: string | null
  kreditor: string | null
  belegart?: string | null
  kunde?: string | null
  /** Dauerakte: der Titel aus dauerakte_fakten. */
  titel?: string | null
}): boolean {
  if (zeile.belegart === 'schriftverkehr') return zeile.objektnummer === null
  // Eine Dauerakte braucht Objekt und Titel -- sonst liegt sie nirgends und heisst nichts (ADR 0011).
  if (zeile.belegart === 'dauerakte') return zeile.objektnummer === null || (zeile.titel ?? null) === null
  // Eine Kundenrechnung hat keinen Kreditor; ihr fehlt der Kunde.
  if (zeile.belegart === 'kundenrechnung') return zeile.objektnummer === null || (zeile.kunde ?? null) === null
  return zeile.objektnummer === null || zeile.kreditor === null
}

/**
 * Welche Pflichtfelder am Beleg noch fehlen -- fuer die Kennzeichnung im
 * Formular. Leer heisst: alles da (oder nichts verlangt).
 */
export async function fehlendePflichtfelder(benutzerId: string, dokumentId: string): Promise<Feldname[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ belegart: string }>('select belegart from dokument where id = $1', [
      dokumentId,
    ])
    const belegart = rows[0]?.belegart
    if (belegart === undefined) return []
    const pflicht = await pflichtfelderLadenAuf(c, belegart)
    return fehlendeVon(c, dokumentId, pflicht)
  })
}

async function pflichtfelderLadenAuf(c: PoolClient, belegart: string): Promise<Feldname[]> {
  const { rows } = await c.query<{ feldname: Feldname }>(
    'select feldname from pflichtfeld where belegart = $1 order by feldname',
    [belegart],
  )
  return rows.map((r) => r.feldname)
}

/** Je Pflichtfeld: ist es am Beleg gefuellt? Ein Verbund, eine Antwort. */
async function fehlendeVon(c: PoolClient, dokumentId: string, pflicht: readonly Feldname[]): Promise<Feldname[]> {
  if (pflicht.length === 0) return []
  const { rows } = await c.query<Record<Feldname, boolean>>(
    `select f.kreditor_id is not null       as kreditor_name,
            k.ust_id is not null            as kreditor_ust_id,
            f.rechnungsnummer is not null   as rechnungsnummer,
            f.rechnungsdatum is not null    as rechnungsdatum,
            f.leistung_von is not null      as leistung_von,
            f.leistung_bis is not null      as leistung_bis,
            f.netto is not null             as netto,
            f.steuer is not null            as steuer,
            f.brutto is not null            as brutto,
            f.iban_im_beleg is not null     as iban_im_beleg,
            f.zahlungsziel is not null      as zahlungsziel,
            f.skonto_prozent is not null    as skonto_prozent,
            f.skonto_bis is not null        as skonto_bis
       from rechnung_fakten f
       left join kreditor k on k.id = f.kreditor_id
      where f.dokument_id = $1`,
    [dokumentId],
  )
  const stand = rows[0]
  if (stand === undefined) return [...pflicht]
  return pflicht.filter((name) => stand[name] !== true)
}

async function vorhanden(c: PoolClient, tabelle: 'objekt' | 'ordnungsgruppe' | 'kreditor' | 'person' | 'bauteil', id: string): Promise<boolean> {
  // Tabellenname aus einer festen Liste, nicht aus der Eingabe. Unter der
  // RLS: Eine Kennung aus einem fremden Haus gibt es hier nicht.
  const { rows } = await c.query<{ id: string }>(`select id from ${tabelle} where id = $1`, [id])
  return rows[0] !== undefined
}

const leer = (w: string | null | undefined): string | null => {
  const t = (w ?? '').trim()
  return t === '' ? null : t
}

const DATUM = /^\d{4}-\d{2}-\d{2}$/

function datumPruefen(wert: string | null, name: string): string | null {
  if (wert !== null && !DATUM.test(wert)) {
    throw new NachtragAbgelehnt(`${name} hat nicht die Form JJJJ-MM-TT.`)
  }
  return wert
}

function zahlPruefen(wert: number | null | undefined, name: string): number | null {
  const z = wert ?? null
  if (z !== null && (!Number.isFinite(z) || z < 0)) {
    throw new NachtragAbgelehnt(`${name} muss eine Zahl ab 0 sein.`)
  }
  return z
}

export async function angabenNachtragen(
  benutzerId: string,
  dokumentId: string,
  n: Nachtrag,
): Promise<{ neuZugewiesen: number; pflichtfelderVollstaendig: boolean; gelernt: string[] }> {
  const objektId = leer(n.objektId)
  const ordnungsgruppeId = leer(n.ordnungsgruppeId)
  const kreditorId = leer(n.kreditorId)
  const rechnungsnummer = leer(n.rechnungsnummer)
  const rechnungsdatum = datumPruefen(leer(n.rechnungsdatum), 'Das Rechnungsdatum')
  const leistungVon = datumPruefen(leer(n.leistungVon), 'Der Leistungsbeginn')
  const leistungBis = datumPruefen(leer(n.leistungBis), 'Das Leistungsende')
  const zahlungsziel = datumPruefen(leer(n.zahlungsziel), 'Das Zahlungsziel')
  const skontoBis = datumPruefen(leer(n.skontoBis), 'Das Skontodatum')
  const brutto = zahlPruefen(n.brutto, 'Der Bruttobetrag')
  const netto = zahlPruefen(n.netto, 'Der Nettobetrag')
  const steuer = zahlPruefen(n.steuer, 'Der Steuerbetrag')
  const skontoProzent = zahlPruefen(n.skontoProzent, 'Der Skontosatz')
  const ibanImBeleg = leer(n.ibanImBeleg)?.replace(/\s+/g, '').toUpperCase() ?? null
  const titel = leer(n.titel)
  const gueltigVon = datumPruefen(leer(n.gueltigVon), 'Der Beginn der Gültigkeit')
  const gueltigBis = datumPruefen(leer(n.gueltigBis), 'Das Ende der Gültigkeit')
  if (titel !== null && titel.length > 200) throw new NachtragAbgelehnt('Der Titel ist zu lang.')
  if (gueltigVon !== null && gueltigBis !== null && gueltigBis < gueltigVon) {
    throw new NachtragAbgelehnt('Das Ende der Gültigkeit liegt vor ihrem Beginn.')
  }

  if (rechnungsnummer !== null && rechnungsnummer.length > 80) {
    throw new NachtragAbgelehnt('Die Rechnungsnummer ist zu lang.')
  }
  if (ibanImBeleg !== null && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(ibanImBeleg)) {
    throw new NachtragAbgelehnt('Die IBAN ist nicht lesbar.')
  }

  return alsBenutzer(benutzerId, async (c) => {
    const { rows: belege } = await c.query<{ status: string; belegart: string; mandant_id: string }>(
      'select status, belegart, mandant_id from dokument where id = $1',
      [dokumentId],
    )
    const beleg = belege[0]
    if (beleg === undefined) throw new NachtragAbgelehnt('Diesen Beleg gibt es nicht.')
    if (beleg.status === 'archiviert' || beleg.status === 'storniert') {
      throw new NachtragAbgelehnt('Der Beleg ist archiviert -- Änderungen nur über Storno und Neuerfassung.')
    }
    if (objektId !== null && !(await vorhanden(c, 'objekt', objektId))) {
      throw new NachtragAbgelehnt('Das gewählte Objekt gibt es nicht.')
    }
    const kundePersonId = leer(n.kundePersonId)
    if (kundePersonId !== null && !(await vorhanden(c, 'person', kundePersonId))) {
      throw new NachtragAbgelehnt('Diesen Kunden gibt es nicht.')
    }
    if (ordnungsgruppeId !== null && !(await vorhanden(c, 'ordnungsgruppe', ordnungsgruppeId))) {
      throw new NachtragAbgelehnt('Die gewählte Ordnungsgruppe gibt es nicht.')
    }
    const vertragspartnerId = leer(n.vertragspartnerKreditorId)
    if (vertragspartnerId !== null && !(await vorhanden(c, 'kreditor', vertragspartnerId))) {
      throw new NachtragAbgelehnt('Den gewählten Vertragspartner gibt es nicht.')
    }
    const bauteilId = leer(n.bauteilId)
    if (bauteilId !== null && !(await vorhanden(c, 'bauteil', bauteilId))) {
      throw new NachtragAbgelehnt('Das gewählte Bauteil gibt es nicht.')
    }
    if (kreditorId !== null && !(await vorhanden(c, 'kreditor', kreditorId))) {
      throw new NachtragAbgelehnt('Den gewählten Kreditor gibt es nicht.')
    }

    const belegartNeu = leer(n.belegart)
    if (belegartNeu !== null && belegartNeu !== beleg.belegart) {
      if (!istBelegart(belegartNeu)) {
        throw new NachtragAbgelehnt('Diese Belegart gibt es nicht.')
      }
      const ausgang = await belegartWechseln(c, dokumentId, belegartNeu, 'mensch', 'von Hand gewählt')
      if (ausgang === 'entschieden') {
        throw new NachtragAbgelehnt('Die Belegart lässt sich nur ändern, solange der Beleg keinen Stempel trägt.')
      }
      if (ausgang === 'kein_ablauf') {
        throw new NachtragAbgelehnt('Für diese Belegart gibt es keinen aktiven Workflow — erst unter Workflows anlegen.')
      }
      beleg.belegart = belegartNeu
    }

    // Ein von Hand gesetztes Thema ist eines: Die Verteilregeln des
    // Schriftverkehrs stellen es nicht mehr um (kategorie_quelle = mensch).
    const { rowCount } = await c.query(
      `update dokument
          set objekt_id = coalesce($2, objekt_id),
              ordnungsgruppe_id = coalesce($3, ordnungsgruppe_id),
              kategorie_quelle = case when $3::uuid is null then kategorie_quelle else 'mensch' end
        where id = $1`,
      [dokumentId, objektId, ordnungsgruppeId],
    )
    if (rowCount === 0) throw new NachtragAbgelehnt('Der Beleg lässt sich nicht ändern.')

    /*
     * Schriftverkehr: Thema und Objekt bestimmen Empfaenger und Wichtigkeit
     * (Migration 20261006170000). Was ein Mensch eintraegt, wird sofort
     * verteilt -- und der Lauf neu aufgesetzt, solange keine Entscheidung
     * darin liegt; sonst wartete die GL-Stufe bis zum naechsten Workerlauf,
     * den es fuer diesen Beleg nicht mehr gibt.
     */
    if (beleg.belegart === 'schriftverkehr' && (objektId !== null || ordnungsgruppeId !== null)) {
      const verteilung = await schriftverkehrVerteilen(c, dokumentId)
      if (verteilung.geaendert) await laufNeuAufsetzen(c, dokumentId)
    }

    /*
     * Wer ein Objekt von Hand setzt, bestaetigt eine Zuordnung -- und das
     * System lernt daraus, was der Beleg an beschrifteten Nummern traegt
     * (Kundennummer, Vertragsnummer, Zaehlernummer). Der naechste Beleg
     * desselben Versorgers mit derselben Nummer wird gruen zugeordnet, ohne
     * dass jemand ein Merkmal pflegt (Konzept 15). Der Grund steht am
     * Beleg, mit dem, was gelernt wurde.
     */
    const gelernt: string[] = []
    if (objektId !== null) {
      const { rows: texte } = await c.query<{ text: string | null; kreditor_id: string | null }>(
        `select (select string_agg(s.text, ' ' order by s.seite) from dokument_seite s where s.dokument_id = d.id) as text,
                f.kreditor_id
           from dokument d left join rechnung_fakten f on f.dokument_id = d.id
          where d.id = $1`,
        [dokumentId],
      )
      const funde = merkmaleImText(texte[0]?.text ?? '')
      for (const fund of funde) {
        await merkmalLernen(c, {
          mandantId: beleg.mandant_id,
          kreditorId: kreditorId ?? texte[0]?.kreditor_id ?? null,
          merkmalstyp: fund.typ,
          wert: fund.wert,
          objektId,
        })
        gelernt.push(`${MERKMALSNAME[fund.typ] ?? fund.typ} ${fund.wert}`)
      }
      await c.query('update dokument set objekt_begruendung = $2 where id = $1', [
        dokumentId,
        gelernt.length === 0 ? 'von Hand zugeordnet' : `von Hand zugeordnet; gelernt: ${gelernt.join(', ')}`,
      ])
    }

    /*
     * Dauerakte (ADR 0011): Titel, Gueltigkeit, Vertragspartner, Bauteil.
     * Was ein Mensch eintraegt, gilt; Leeres laesst den Stand stehen. Ohne
     * Titel entsteht keine Zeile -- er ist Pflicht, und die Zeile ohne ihn
     * waere eine Akte ohne Namen. Nach der Archivierung weist der Trigger
     * alles ab ausser dem einmaligen Ende der Gueltigkeit.
     */
    if (beleg.belegart === 'dauerakte') {
      if (titel !== null) {
        await c.query(
          `insert into dauerakte_fakten (dokument_id, titel, gueltig_von, gueltig_bis, vertragspartner_kreditor_id, bauteil_id)
           values ($1, $2, $3::date, $4::date, $5, $6)
           on conflict (dokument_id) do update set
             titel                       = excluded.titel,
             gueltig_von                 = coalesce(excluded.gueltig_von, dauerakte_fakten.gueltig_von),
             gueltig_bis                 = coalesce(excluded.gueltig_bis, dauerakte_fakten.gueltig_bis),
             vertragspartner_kreditor_id = coalesce(excluded.vertragspartner_kreditor_id, dauerakte_fakten.vertragspartner_kreditor_id),
             bauteil_id                  = coalesce(excluded.bauteil_id, dauerakte_fakten.bauteil_id)`,
          [dokumentId, titel, gueltigVon, gueltigBis, vertragspartnerId, bauteilId],
        )
      } else if (gueltigVon !== null || gueltigBis !== null || vertragspartnerId !== null || bauteilId !== null) {
        const { rowCount: geaendert } = await c.query(
          `update dauerakte_fakten
              set gueltig_von                 = coalesce($2::date, gueltig_von),
                  gueltig_bis                 = coalesce($3::date, gueltig_bis),
                  vertragspartner_kreditor_id = coalesce($4, vertragspartner_kreditor_id),
                  bauteil_id                  = coalesce($5, bauteil_id)
            where dokument_id = $1`,
          [dokumentId, gueltigVon, gueltigBis, vertragspartnerId, bauteilId],
        )
        if (geaendert === 0) throw new NachtragAbgelehnt('Erst der Titel -- ohne ihn hat die Akte keine Zeile, an der Gültigkeit oder Bauteil hängen.')
      }
      const { rows: akte } = await c.query<{ titel: string | null }>(
        'select titel from dauerakte_fakten where dokument_id = $1',
        [dokumentId],
      )
      if ((akte[0]?.titel ?? null) !== null) {
        await c.query(`update dokument set ampel_extraktion = 'gruen' where id = $1`, [dokumentId])
      }
    }

    let pflichtfelderVollstaendig = true
    if ((BELEGARTEN_MIT_RECHNUNGSFAKTEN as readonly string[]).includes(beleg.belegart)) {
      // Was ein Mensch eintraegt, gilt -- anders als bei der Extraktion, die
      // Vorhandenes nie ueberschreibt. Leere Felder lassen den Stand stehen.
      const jahr = rechnungsdatum === null ? null : Number(rechnungsdatum.slice(0, 4))
      await c.query(
        `insert into rechnung_fakten (dokument_id, kreditor_id, rechnungsnummer, rechnungsdatum, brutto,
                                      wirtschaftsjahr, netto, steuer, leistung_von, leistung_bis,
                                      iban_im_beleg, zahlungsziel, skonto_prozent, skonto_bis, kunde_person_id)
         values ($1, $2, $3, $4::date, $5, $6, $7, $8, $9::date, $10::date, $11, $12::date, $13, $14::date, $15)
         on conflict (dokument_id) do update set
           kreditor_id     = coalesce(excluded.kreditor_id, rechnung_fakten.kreditor_id),
           kunde_person_id = coalesce(excluded.kunde_person_id, rechnung_fakten.kunde_person_id),
           rechnungsnummer = coalesce(excluded.rechnungsnummer, rechnung_fakten.rechnungsnummer),
           rechnungsdatum  = coalesce(excluded.rechnungsdatum, rechnung_fakten.rechnungsdatum),
           brutto          = coalesce(excluded.brutto, rechnung_fakten.brutto),
           wirtschaftsjahr = coalesce(excluded.wirtschaftsjahr, rechnung_fakten.wirtschaftsjahr),
           netto           = coalesce(excluded.netto, rechnung_fakten.netto),
           steuer          = coalesce(excluded.steuer, rechnung_fakten.steuer),
           leistung_von    = coalesce(excluded.leistung_von, rechnung_fakten.leistung_von),
           leistung_bis    = coalesce(excluded.leistung_bis, rechnung_fakten.leistung_bis),
           iban_im_beleg   = coalesce(excluded.iban_im_beleg, rechnung_fakten.iban_im_beleg),
           zahlungsziel    = coalesce(excluded.zahlungsziel, rechnung_fakten.zahlungsziel),
           skonto_prozent  = coalesce(excluded.skonto_prozent, rechnung_fakten.skonto_prozent),
           skonto_bis      = coalesce(excluded.skonto_bis, rechnung_fakten.skonto_bis)`,
        [
          dokumentId, kreditorId, rechnungsnummer, rechnungsdatum, brutto, jahr,
          netto, steuer, leistungVon, leistungBis, ibanImBeleg, zahlungsziel, skontoProzent, skontoBis,
          kundePersonId,
        ],
      )

      // Sind die Pflichtfelder des Hauses jetzt alle da, ist die
      // Extraktions-Ampel gruen -- der Mensch hat sie bestaetigt.
      const pflicht = await pflichtfelderLadenAuf(c, beleg.belegart)
      const fehlt = await fehlendeVon(c, dokumentId, pflicht)
      pflichtfelderVollstaendig = fehlt.length === 0
      if (pflichtfelderVollstaendig) {
        await c.query(`update dokument set ampel_extraktion = 'gruen' where id = $1`, [dokumentId])
      }
    }

    // Die Pruefung gegen den neuen Stand, dann die Aufgaben an ihre Traeger.
    await plausibilitaetPruefen(c, dokumentId)
    const neuZugewiesen = await aufgabenNeuZuweisen(c, dokumentId)
    return { neuZugewiesen, pflichtfelderVollstaendig, gelernt }
  })
}

/**
 * Die Aufbereitung fuer einen Beleg noch einmal einreihen -- Texterkennung,
 * Extraktion, Zuordnung, wie beim Eingang. Fuer den Fall, dass die
 * Erkennung erst nach dem Eingang eingerichtet wurde (DMS_EXTRAKTION) oder
 * ein Stammdatum dazukam, das die Zuordnung braucht.
 *
 * Derselbe Auftrag wie beim Eingang und wie beim Wiederholen aus dem
 * Fehlerkorb; die Aufbereitung raeumt ihre Derivate selbst weg. Was ein
 * Mensch schon eingetragen hat, bleibt -- die Extraktion ueberschreibt nie.
 * Der Status geht auf `in_aufbereitung`, damit die Belegansicht wartet und
 * sich selbst neu laedt.
 */
export async function aufbereitungErneut(benutzerId: string, dokumentId: string): Promise<void> {
  await alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ mandant_id: string; status: string }>(
      'select mandant_id, status from dokument where id = $1',
      [dokumentId],
    )
    const beleg = rows[0]
    if (beleg === undefined) throw new NachtragAbgelehnt('Diesen Beleg gibt es nicht.')
    if (beleg.status === 'archiviert' || beleg.status === 'storniert') {
      throw new NachtragAbgelehnt('Ein archivierter Beleg wird nicht noch einmal aufbereitet.')
    }
    if (beleg.status === 'in_aufbereitung') {
      throw new NachtragAbgelehnt('Die Aufbereitung läuft bereits.')
    }
    await c.query(`update dokument set status = 'in_aufbereitung' where id = $1`, [dokumentId])
    await aufbereitungEinreihen({ dokumentId, mandantId: beleg.mandant_id, benutzerId }, c)
  })
}
