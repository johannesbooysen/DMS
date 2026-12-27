/**
 * Stufen als Liste -- der Normalfall des Baukastens (Konzept 8.8).
 *
 * Der Baukasten konnte Behaelter einfuegen, verschieben und entfernen --
 * aber keine **Stufe** anlegen und keine aendern. Ein neuer Ablauf war damit
 * in der Oberflaeche nicht zu bauen, nur zu kopieren. Was im abzuloesenden
 * System die Steuerung schwer macht, ist genau diese Stelle: wer darf, mit
 * welchem Stempel, ab welchem Betrag. Hier ist es eine Zeile je Stufe.
 *
 * Dieselben Regeln wie fuer jeden Baustein: nur im Entwurf, nur mit dem
 * Recht `prozess_konfigurieren`, nur von dem, der den Entwurf haelt.
 */

import type { PoolClient } from 'pg'
import { alsBenutzer } from '@/db'
import { entwurfPruefen, NichtMoeglich, rechtPruefen } from './konfiguration'
import { systemaktionPruefen, SystemaktionUngueltig, type Systemaktion } from './systemaktion'

export const STUFENTYPEN = [
  'zuordnung',
  'sachlich',
  'rechnerisch',
  'freigabe',
  'kontierung',
  'zahlung',
  'extern_pruefung',
  'systemaktion',
] as const
export type Stufentyp = (typeof STUFENTYPEN)[number]

export const STUFENTYP_NAMEN: Record<Stufentyp, string> = {
  zuordnung: 'Zuordnung',
  sachlich: 'Sachliche Prüfung',
  rechnerisch: 'Rechnerische Prüfung',
  freigabe: 'Freigabe',
  kontierung: 'Kontierung',
  zahlung: 'Zahlung',
  extern_pruefung: 'Externe Prüfung',
  systemaktion: 'Systemaktion',
}

export const ZUSTAENDIGKEITEN = [
  'objektverantwortlich',
  'ermittelt',
  'rolle',
  'gruppe',
  'spezialgebiet',
  'extern',
  'system',
] as const
export type Zustaendigkeit = (typeof ZUSTAENDIGKEITEN)[number]

export const ZUSTAENDIGKEIT_NAMEN: Record<Zustaendigkeit, string> = {
  objektverantwortlich: 'Objektverantwortliche',
  ermittelt: 'Ermittelter Empfänger (Person › Absender › Thema › Objekt)',
  rolle: 'Rolle',
  gruppe: 'Gruppe',
  spezialgebiet: 'Spezialgebiet',
  extern: 'Extern',
  system: 'System',
}

/** Was eine Stufe ausmacht -- die Zeile im Listeneditor. */
export interface Stufeneingabe {
  bezeichnung: string
  stufentyp: string
  zustaendigkeitTyp: string
  zustaendigkeitRef: string | null
  betragVon: number | null
  betragBis: number | null
  pflicht: boolean
  slaStunden: number | null
  stempeltypIds: string[]
  /** Nur bei stufentyp = systemaktion: die Eingabe aus dem Formular. */
  systemaktion: { vorlage: string; empfaenger: string; adresse: string | null } | null
  /** Eskalation: nach so vielen Stunden ueber der Frist an diese Person oder Rolle -- Stunden plus eines von beiden. */
  eskalationNachStunden: number | null
  eskalationAn: string | null
  eskalationAnRolle: string | null
  /** Faelligkeit: nach der Frist oder am Zahlungsziel der Rechnung (Migration 20261009100000). */
  faelligAus?: string | null
}

export interface Auswahl {
  rollen: Array<{ id: string; name: string }>
  gruppen: Array<{ id: string; name: string }>
  spezialgebiete: Array<{ id: string; name: string }>
  stempeltypen: Array<{ id: string; name: string; entscheidung: string }>
  /** Vorlagen des Postausgangs, fuer Systemaktionen -- id ist der Schluessel. */
  vorlagen: Array<{ id: string; name: string }>
  /** Aktive Benutzer des Hauses, als Ziel einer Eskalation. */
  benutzer: Array<{ id: string; name: string }>
}

/** Die Listen fuer das Stufenformular -- alles, was der Mandant hat. */
export async function auswahlLaden(benutzerId: string): Promise<Auswahl> {
  return alsBenutzer(benutzerId, async (c) => {
    const liste = async (sql: string) => (await c.query<{ id: string; name: string }>(sql)).rows
    return {
      rollen: await liste('select id, name from rolle where aktiv order by name'),
      gruppen: await liste('select id, name from gruppe where aktiv order by name'),
      spezialgebiete: await liste('select id, name from spezialgebiet where aktiv order by name'),
      stempeltypen: (
        await c.query<{ id: string; name: string; entscheidung: string }>(
          'select id, name, entscheidung from stempeltyp where aktiv order by entscheidung, name',
        )
      ).rows,
      vorlagen: await liste('select schluessel as id, name from vorlage where aktiv order by name'),
      benutzer: await liste('select id, name from benutzer where aktiv order by name'),
    }
  })
}

const REF_TABELLE: Partial<Record<Zustaendigkeit, string>> = {
  rolle: 'rolle',
  gruppe: 'gruppe',
  spezialgebiet: 'spezialgebiet',
}

/**
 * Prueft eine Stufeneingabe -- fachlich und gegen die Stammdaten des
 * Mandanten.
 *
 * Die Verweise (Rolle, Gruppe, Spezialgebiet, Stempeltypen) werden **unter
 * der RLS** nachgeschlagen: Ein Fremdschluessel prueft nur, dass es die
 * Zeile gibt, nicht, dass sie zum eigenen Haus gehoert. Eine Kennung aus
 * einem anderen Mandanten faende die Fremdschluesselpruefung -- die Policy
 * findet sie nicht, und dann ist sie hier ungueltig.
 */
type GepruefteStufe = Omit<Stufeneingabe, 'systemaktion'> & { systemaktion: Systemaktion | null }

async function stufeneingabePruefen(c: PoolClient, e: Stufeneingabe): Promise<GepruefteStufe> {
  const bezeichnung = e.bezeichnung.trim()
  if (bezeichnung === '' || bezeichnung.length > 80) {
    throw new NichtMoeglich('Eine Stufe braucht eine Bezeichnung (bis 80 Zeichen).')
  }
  if (!(STUFENTYPEN as readonly string[]).includes(e.stufentyp)) {
    throw new NichtMoeglich(`Unbekannter Stufentyp: ${e.stufentyp}`)
  }
  if (!(ZUSTAENDIGKEITEN as readonly string[]).includes(e.zustaendigkeitTyp)) {
    throw new NichtMoeglich(`Unbekannte Zuständigkeit: ${e.zustaendigkeitTyp}`)
  }
  /*
   * Eine Systemaktion hat keinen Menschen als Zustaendigen und braucht ihre
   * Aktion; alles andere hat keine. Die Vorlage wird unter der RLS
   * nachgeschlagen -- ein Schluessel aus einem fremden Haus ist hier keiner.
   */
  let systemaktion: Systemaktion | null = null
  if (e.stufentyp === 'systemaktion') {
    if (e.systemaktion === null) throw new NichtMoeglich('Eine Systemaktion braucht Vorlage und Empfänger.')
    try {
      systemaktion = systemaktionPruefen(e.systemaktion)
    } catch (fehler) {
      if (fehler instanceof SystemaktionUngueltig) throw new NichtMoeglich(fehler.message)
      throw fehler
    }
    const { rows } = await c.query<{ n: string }>(
      'select count(*) as n from vorlage where schluessel = $1 and aktiv',
      [systemaktion.vorlage],
    )
    if (Number(rows[0]?.n) !== 1) throw new NichtMoeglich('Die gewählte Vorlage gibt es nicht.')
  }
  const typ = (systemaktion !== null ? 'system' : e.zustaendigkeitTyp) as Zustaendigkeit
  const tabelle = REF_TABELLE[typ]
  let ref: string | null = null
  if (tabelle !== undefined) {
    if (e.zustaendigkeitRef === null || e.zustaendigkeitRef === '') {
      throw new NichtMoeglich(`Zuständigkeit „${ZUSTAENDIGKEIT_NAMEN[typ]}“ braucht eine Auswahl.`)
    }
    // Tabellenname aus einer festen Liste, nicht aus der Eingabe.
    const { rows } = await c.query<{ id: string }>(`select id from ${tabelle} where id = $1 and aktiv`, [
      e.zustaendigkeitRef,
    ])
    if (rows[0] === undefined) throw new NichtMoeglich('Die gewählte Zuständigkeit gibt es nicht.')
    ref = rows[0].id
  }
  const betrag = (wert: number | null, name: string): number | null => {
    if (wert === null) return null
    if (!Number.isFinite(wert) || wert < 0) throw new NichtMoeglich(`${name} muss eine Zahl ab 0 sein.`)
    return Math.round(wert * 100) / 100
  }
  const betragVon = betrag(e.betragVon, 'Betrag ab')
  const betragBis = betrag(e.betragBis, 'Betrag bis')
  if (betragVon !== null && betragBis !== null && betragBis < betragVon) {
    throw new NichtMoeglich('„Betrag bis“ liegt unter „Betrag ab“.')
  }
  if (e.slaStunden !== null && (!Number.isInteger(e.slaStunden) || e.slaStunden <= 0)) {
    throw new NichtMoeglich('Die Frist ist eine ganze Zahl von Stunden.')
  }
  /*
   * Eskalation: Spanne und Ziel gehoeren zusammen -- das Ziel ist eine
   * Person oder eine Rolle (Migration 20261006170000: "an die
   * Geschaeftsleitung" ist eine Rolle, und eine Person im Urlaub waere genau
   * die falsche Adresse). Beides wird unter der RLS nachgeschlagen -- eine
   * Kennung aus einem fremden Haus ist keine.
   */
  let eskalationNachStunden: number | null = null
  let eskalationAn: string | null = null
  let eskalationAnRolle: string | null = null
  const anRoh = e.eskalationAn === '' ? null : e.eskalationAn
  const rolleRoh = e.eskalationAnRolle === '' ? null : e.eskalationAnRolle
  if (e.eskalationNachStunden !== null || anRoh !== null || rolleRoh !== null) {
    if (e.eskalationNachStunden === null || (anRoh === null && rolleRoh === null)) {
      throw new NichtMoeglich('Eskalation braucht beides: Stunden über der Frist und eine Person oder Rolle.')
    }
    if (anRoh !== null && rolleRoh !== null) {
      throw new NichtMoeglich('Eskalation an eine Person oder an eine Rolle — nicht beides.')
    }
    if (!Number.isInteger(e.eskalationNachStunden) || e.eskalationNachStunden <= 0) {
      throw new NichtMoeglich('Die Eskalation ist eine ganze Zahl von Stunden.')
    }
    if (anRoh !== null) {
      const { rows } = await c.query<{ id: string }>('select id from benutzer where id = $1 and aktiv', [anRoh])
      if (rows[0] === undefined) throw new NichtMoeglich('Die Person für die Eskalation gibt es nicht.')
      eskalationAn = rows[0].id
    } else {
      const { rows } = await c.query<{ id: string }>('select id from rolle where id = $1 and aktiv', [rolleRoh])
      if (rows[0] === undefined) throw new NichtMoeglich('Die Rolle für die Eskalation gibt es nicht.')
      eskalationAnRolle = rows[0].id
    }
    eskalationNachStunden = e.eskalationNachStunden
  }
  const stempel = [...new Set(e.stempeltypIds.filter((s) => s !== ''))]
  if (stempel.length > 0) {
    const { rows } = await c.query<{ n: string }>(
      'select count(*) as n from stempeltyp where id = any($1::uuid[]) and aktiv',
      [stempel],
    )
    if (Number(rows[0]?.n) !== stempel.length) {
      throw new NichtMoeglich('Mindestens ein gewählter Stempel gehört nicht zu diesem Haus oder ist inaktiv.')
    }
  }
  const faelligAus = e.faelligAus === 'zahlungsziel' ? 'zahlungsziel' : 'frist'
  return {
    bezeichnung,
    stufentyp: e.stufentyp,
    zustaendigkeitTyp: typ,
    zustaendigkeitRef: ref,
    faelligAus,
    betragVon,
    betragBis,
    pflicht: e.pflicht,
    slaStunden: e.slaStunden,
    stempeltypIds: stempel,
    systemaktion,
    eskalationNachStunden,
    eskalationAn,
    eskalationAnRolle,
  }
}

async function stempelSetzen(c: PoolClient, stufeId: string, stempeltypIds: string[]): Promise<void> {
  await c.query('delete from prozessstufe_stempeltyp where stufe_id = $1', [stufeId])
  for (const [i, id] of stempeltypIds.entries()) {
    await c.query(
      'insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values ($1, $2, $3)',
      [stufeId, id, i],
    )
  }
}

/**
 * Legt eine Stufe an und haengt sie als Blatt in den Baum -- unter den
 * gewaehlten Behaelter, sonst ans Ende der Wurzel.
 */
export async function stufeAnlegen(
  benutzerId: string,
  definitionId: string,
  eingabe: Stufeneingabe,
  elternId: string | null = null,
): Promise<string> {
  return alsBenutzer(benutzerId, async (c) => {
    await rechtPruefen(c)
    await entwurfPruefen(c, definitionId)
    const e = await stufeneingabePruefen(c, eingabe)

    const { rows: eltern } = await c.query<{ id: string; knotentyp: string }>(
      elternId === null
        ? 'select id, knotentyp from prozessknoten where definition_id = $1 and eltern_id is null'
        : 'select id, knotentyp from prozessknoten where definition_id = $1 and id = $2',
      elternId === null ? [definitionId] : [definitionId, elternId],
    )
    const behaelter = eltern[0]
    if (behaelter === undefined) throw new NichtMoeglich('Der Behälter gehört nicht zu diesem Entwurf.')
    if (behaelter.knotentyp === 'stufe') throw new NichtMoeglich('Unter eine Stufe lässt sich nichts hängen.')

    const { rows: stufe } = await c.query<{ id: string }>(
      `insert into prozessstufe (definition_id, reihenfolge, stufentyp, bezeichnung, pflicht,
                                 betrag_von, betrag_bis, zustaendigkeit_typ, zustaendigkeit_ref, sla_stunden,
                                 systemaktion, eskalation_nach_stunden, eskalation_an, eskalation_an_rolle,
                                 faellig_aus)
       values ($1, (select coalesce(max(reihenfolge), 0) + 1 from prozessstufe where definition_id = $1),
               $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       returning id`,
      [
        definitionId,
        e.stufentyp,
        e.bezeichnung,
        e.pflicht,
        e.betragVon,
        e.betragBis,
        e.zustaendigkeitTyp,
        e.zustaendigkeitRef,
        e.slaStunden,
        e.systemaktion === null ? null : JSON.stringify(e.systemaktion),
        e.eskalationNachStunden,
        e.eskalationAn,
        e.eskalationAnRolle,
        e.faelligAus,
      ],
    )
    const stufeId = stufe[0]?.id
    if (stufeId === undefined) throw new NichtMoeglich('Die Stufe wurde nicht angelegt.')
    await stempelSetzen(c, stufeId, e.stempeltypIds)

    await c.query(
      `insert into prozessknoten (definition_id, eltern_id, reihenfolge, knotentyp, stufe_id)
       values ($1, $2, (select coalesce(max(reihenfolge) + 1, 0) from prozessknoten where eltern_id = $2),
               'stufe', $3)`,
      [definitionId, behaelter.id, stufeId],
    )
    return stufeId
  })
}

/** Aendert eine Stufe des Entwurfs -- alle Felder, die Stempel als Ganzes. */
export async function stufeAendern(
  benutzerId: string,
  definitionId: string,
  stufeId: string,
  eingabe: Stufeneingabe,
): Promise<void> {
  return alsBenutzer(benutzerId, async (c) => {
    await rechtPruefen(c)
    await entwurfPruefen(c, definitionId)
    const e = await stufeneingabePruefen(c, eingabe)
    const { rowCount } = await c.query(
      `update prozessstufe
          set stufentyp = $3, bezeichnung = $4, pflicht = $5, betrag_von = $6, betrag_bis = $7,
              zustaendigkeit_typ = $8, zustaendigkeit_ref = $9, sla_stunden = $10, systemaktion = $11,
              eskalation_nach_stunden = $12, eskalation_an = $13, eskalation_an_rolle = $14,
              faellig_aus = $15
        where id = $1 and definition_id = $2`,
      [
        stufeId,
        definitionId,
        e.stufentyp,
        e.bezeichnung,
        e.pflicht,
        e.betragVon,
        e.betragBis,
        e.zustaendigkeitTyp,
        e.zustaendigkeitRef,
        e.slaStunden,
        e.systemaktion === null ? null : JSON.stringify(e.systemaktion),
        e.eskalationNachStunden,
        e.eskalationAn,
        e.eskalationAnRolle,
        e.faelligAus,
      ],
    )
    if (rowCount === 0) throw new NichtMoeglich('Stufe nicht gefunden')
    await stempelSetzen(c, stufeId, e.stempeltypIds)
  })
}

/** Entfernt eine Stufe samt Blatt im Baum und Stempelzuordnung (Kaskade). */
export async function stufeEntfernen(benutzerId: string, definitionId: string, stufeId: string): Promise<void> {
  return alsBenutzer(benutzerId, async (c) => {
    await rechtPruefen(c)
    await entwurfPruefen(c, definitionId)
    const { rowCount } = await c.query('delete from prozessstufe where id = $1 and definition_id = $2', [
      stufeId,
      definitionId,
    ])
    if (rowCount === 0) throw new NichtMoeglich('Stufe nicht gefunden')
  })
}

/** Die Stempel je Stufe einer Fassung -- fuer die Anzeige und das Formular. */
export async function stempelJeStufe(
  benutzerId: string,
  definitionId: string,
): Promise<Map<string, Array<{ id: string; name: string }>>> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ stufe_id: string; id: string; name: string }>(
      `select pst.stufe_id, t.id, t.name
         from prozessstufe_stempeltyp pst
         join prozessstufe s on s.id = pst.stufe_id
         join stempeltyp t on t.id = pst.stempeltyp_id
        where s.definition_id = $1
        order by pst.stufe_id, pst.sortierung`,
      [definitionId],
    )
    const karte = new Map<string, Array<{ id: string; name: string }>>()
    for (const z of rows) {
      const liste = karte.get(z.stufe_id) ?? []
      liste.push({ id: z.id, name: z.name })
      karte.set(z.stufe_id, liste)
    }
    return karte
  })
}

/** Die Namen hinter den Zustaendigkeitsverweisen -- damit die Zeile „Rolle Buchhaltung“ sagt, nicht eine Kennung. */
export async function zustaendigkeitsnamen(benutzerId: string): Promise<Map<string, string>> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ id: string; name: string }>(
      'select id, name from rolle union all select id, name from gruppe union all select id, name from spezialgebiet union all select id, name from benutzer',
    )
    return new Map(rows.map((z) => [z.id, z.name]))
  })
}

/**
 * Wer an jeder Stufe fuer ein gedachtes Objekt stempeln duerfte (ADR 0013,
 * Punkt 8). Je Stufe und Stempeltyp: wie viele Zeilen den Typ nennen (null
 * Zeilen = Rueckfall auf den Traeger) und welche Personen eine Zeile
 * oeffnet. Reine Leseanzeige aus `dms.stufe_stempler`; die Grenze bleibt
 * die Prueffunktion beim Stempeln.
 */
export interface Stempler {
  zeilen: number
  personen: string[]
  /** Zeilen mit Traeger Spezialgebiet: Das Spezialgebiet steht am Beleg, die Simulation kennt keinen. */
  amBeleg: number
}

export async function stemplerJeStufe(
  benutzerId: string,
  definitionId: string,
  objektId: string | null,
  belegart: string,
  ablageId: string | null,
): Promise<Map<string, Map<string, Stempler>>> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ stufe_id: string; stempeltyp_id: string; zeilen: number; personen: string[]; am_beleg: number }>(
      `select s.id as stufe_id, w.stempeltyp_id, w.zeilen, w.personen, w.am_beleg
         from prozessstufe s
         cross join lateral dms.stufe_stempler(s.id, $2, $3, $4) w
        where s.definition_id = $1`,
      [definitionId, objektId, belegart, ablageId],
    )
    const karte = new Map<string, Map<string, Stempler>>()
    for (const z of rows) {
      const je = karte.get(z.stufe_id) ?? new Map<string, Stempler>()
      je.set(z.stempeltyp_id, { zeilen: Number(z.zeilen), personen: z.personen ?? [], amBeleg: Number(z.am_beleg) })
      karte.set(z.stufe_id, je)
    }
    return karte
  })
}

/** Die Objekte des Hauses fuer die Auswahl des Probeobjekts. */
export async function probeobjekte(benutzerId: string): Promise<Array<{ id: string; objektnummer: string; bezeichnung: string }>> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ id: string; objektnummer: string; bezeichnung: string }>(
      'select id, objektnummer, bezeichnung from objekt where aktiv order by objektnummer',
    )
    return rows
  })
}

/** Das Wort hinter dem Stempel im Baum: wer ihn fuer das Probeobjekt setzen koennte. */
export function stemplerWort(s: Stempler | undefined): { kurz: string; voll: string } | null {
  if (s === undefined) return null
  if (s.zeilen === 0) return { kurz: 'Träger', voll: 'kein Stempelrecht bestimmt — Rückfall auf den Träger der Aufgabe' }
  const n = s.personen.length
  const beleg = s.amBeleg > 0 ? ' — dazu, wer für das Spezialgebiet des Belegs zuständig ist' : ''
  if (n === 0 && s.amBeleg === 0) return { kurz: 'niemand', voll: 'niemand hat ein passendes Stempelrecht' }
  if (n === 0) return { kurz: 'je Spezialgebiet', voll: 'hängt am Spezialgebiet des Belegs' }
  return { kurz: `${n} ${n === 1 ? 'Person' : 'Personen'}${s.amBeleg > 0 ? ' +' : ''}`, voll: s.personen.join(', ') + beleg }
}
