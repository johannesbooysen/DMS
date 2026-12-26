/**
 * Dauerakte -- die Fakten eines Dokuments, das liegt (ADR 0011).
 *
 * Titel, Gueltigkeit, Vertragspartner, Bauteil, Vorgaenger und Nachfolger
 * ueber `dokument_beziehung` (`ersetzt`, dieselbe Kette wie bei Storno und
 * Neuerfassung). Dazu die Belegmerkmale des Hauses mit dem Stand am Beleg:
 * "Dauerakte" an einer Rechnung heisst "gehoert zusaetzlich in die Akte".
 *
 * Alles unter der RLS des Fragenden; die Faktentabelle erbt die Sicht vom
 * Dokument (Objekt und Ablage).
 */

import type { PoolClient } from 'pg'
import { alsBenutzer } from '../db'

export interface Dauerakte {
  titel: string | null
  /** YYYY-MM-DD oder null = unbekannt / bis auf Weiteres. */
  gueltigVon: string | null
  gueltigBis: string | null
  vertragspartner: { id: string; name: string } | null
  bauteil: { id: string; bezeichnung: string } | null
  /** Die Akte, die diese ersetzt hat (aelter). */
  vorgaenger: { id: string; titel: string | null } | null
  /** Die Akte, die diese ersetzt (juenger) -- mit ihr endete die Gueltigkeit. */
  nachfolger: { id: string; titel: string | null } | null
}

export interface Belegmerkmalstand {
  id: string
  name: string
  gesetzt: boolean
  quelle: 'ki' | 'regel' | 'mensch' | null
}

export async function dauerakteLaden(benutzerId: string, dokumentId: string): Promise<Dauerakte | null> {
  return alsBenutzer(benutzerId, (c) => dauerakteAuf(c, dokumentId))
}

/** null, wenn der Beleg keine Dauerakte ist. Eine Dauerakte ohne Fakten liefert leere Felder. */
export async function dauerakteAuf(c: PoolClient, dokumentId: string): Promise<Dauerakte | null> {
  const { rows } = await c.query<Record<string, string | null>>(
    `select d.belegart,
            f.titel,
            to_char(f.gueltig_von, 'YYYY-MM-DD') as gueltig_von,
            to_char(f.gueltig_bis, 'YYYY-MM-DD') as gueltig_bis,
            k.id as vertragspartner_id, k.name as vertragspartner,
            b.id as bauteil_id, b.bezeichnung as bauteil,
            -- Storno und Neuerfassung schreiben (neu, alt, 'ersetzt'):
            -- von_dokument ist der Nachfolger, zu_dokument der Vorgaenger.
            (select bz.zu_dokument from dokument_beziehung bz
              where bz.von_dokument = d.id and bz.art = 'ersetzt' limit 1) as vorgaenger_id,
            (select fv.titel from dokument_beziehung bz left join dauerakte_fakten fv on fv.dokument_id = bz.zu_dokument
              where bz.von_dokument = d.id and bz.art = 'ersetzt' limit 1) as vorgaenger_titel,
            (select bz.von_dokument from dokument_beziehung bz
              where bz.zu_dokument = d.id and bz.art = 'ersetzt' limit 1) as nachfolger_id,
            (select fn.titel from dokument_beziehung bz left join dauerakte_fakten fn on fn.dokument_id = bz.von_dokument
              where bz.zu_dokument = d.id and bz.art = 'ersetzt' limit 1) as nachfolger_titel
       from dokument d
       left join dauerakte_fakten f on f.dokument_id = d.id
       left join kreditor k on k.id = f.vertragspartner_kreditor_id
       left join bauteil b on b.id = f.bauteil_id
      where d.id = $1`,
    [dokumentId],
  )
  const z = rows[0]
  if (z === undefined || z['belegart'] !== 'dauerakte') return null
  return {
    titel: z['titel'],
    gueltigVon: z['gueltig_von'],
    gueltigBis: z['gueltig_bis'],
    vertragspartner: z['vertragspartner_id'] === null ? null : { id: z['vertragspartner_id'], name: z['vertragspartner'] ?? '' },
    bauteil: z['bauteil_id'] === null ? null : { id: z['bauteil_id'], bezeichnung: z['bauteil'] ?? '' },
    vorgaenger: z['vorgaenger_id'] === null ? null : { id: z['vorgaenger_id'], titel: z['vorgaenger_titel'] },
    nachfolger: z['nachfolger_id'] === null ? null : { id: z['nachfolger_id'], titel: z['nachfolger_titel'] },
  }
}

/** Die aktiven Belegmerkmale des Hauses, mit dem Stand an diesem Beleg. */
export async function belegmerkmaleLaden(benutzerId: string, dokumentId: string): Promise<Belegmerkmalstand[]> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ id: string; name: string; quelle: Belegmerkmalstand['quelle'] }>(
      `select m.id, m.name, dm.quelle
         from belegmerkmal m
         left join dokument_merkmal dm on dm.belegmerkmal_id = m.id and dm.dokument_id = $1
        where m.aktiv
        order by m.name`,
      [dokumentId],
    )
    return rows.map((r) => ({ id: r.id, name: r.name, gesetzt: r.quelle !== null, quelle: r.quelle }))
  })
}

/** Darf der Fragende den Beleg in seiner Ablage bearbeiten? null = er sieht ihn nicht. */
async function darfBearbeiten(c: PoolClient, dokumentId: string): Promise<boolean | null> {
  const { rows } = await c.query<{ darf: boolean }>(
    `select dms.darf_in_ablage('bearbeiten', d.ablage_id, d.objekt_id, d.belegart, d.ordnungsgruppe_id) as darf
       from dokument d where d.id = $1`,
    [dokumentId],
  )
  return rows[0] === undefined ? null : rows[0].darf === true
}

/** Darf der Fragende an diesem Beleg Merkmale setzen und die Gueltigkeit beenden? */
export async function darfMerkmaleSetzen(benutzerId: string, dokumentId: string): Promise<boolean> {
  return alsBenutzer(benutzerId, async (c) => (await darfBearbeiten(c, dokumentId)) === true)
}

export class MerkmalAbgelehnt extends Error {}
export class GueltigkeitAbgelehnt extends Error {}

/**
 * Das Ende der Gueltigkeit eintragen -- die eine Aenderung an einer
 * archivierten Akte (ADR 0011). Nur von null auf ein Datum; der Trigger
 * prueft Recht und Datum noch einmal und ist die Grenze. Gezaehlt wird die
 * Wirkung: Eine Policy weist nicht ab, sie laesst die Zeile verschwinden.
 */
export async function gueltigkeitBeenden(benutzerId: string, dokumentId: string, gueltigBis: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gueltigBis)) throw new GueltigkeitAbgelehnt('Das Ende der Gültigkeit ist kein Datum.')
  await alsBenutzer(benutzerId, async (c) => {
    const darf = await darfBearbeiten(c, dokumentId)
    if (darf === null) throw new GueltigkeitAbgelehnt('Diesen Beleg gibt es nicht.')
    if (!darf) throw new GueltigkeitAbgelehnt('Das Ende der Gültigkeit setzt, wer den Beleg in seiner Ablage bearbeiten darf.')
    let geaendert: number | null
    try {
      ;({ rowCount: geaendert } = await c.query(
        'update dauerakte_fakten set gueltig_bis = $2::date where dokument_id = $1 and gueltig_bis is null',
        [dokumentId, gueltigBis],
      ))
    } catch (fehler) {
      throw new GueltigkeitAbgelehnt(fehler instanceof Error ? fehler.message : 'Das Ende der Gültigkeit wurde abgewiesen.')
    }
    if (geaendert === 0) throw new GueltigkeitAbgelehnt('Die Akte hat schon ein Ende der Gültigkeit oder noch keinen Titel.')
  })
}

/**
 * Setzt oder nimmt ein Belegmerkmal -- von Hand, also mit `quelle = 'mensch'`.
 *
 * Erlaubt, wer in der Ablage des Belegs `bearbeiten` darf (dieselbe Grenze
 * wie beim Ablagewechsel). Die Archivtrigger lassen es zu: Ein Merkmal
 * aendert keinen Beleginhalt, nur die Zugehoerigkeit zur Akte.
 */
export async function merkmalSetzen(
  benutzerId: string,
  dokumentId: string,
  belegmerkmalId: string,
  gesetzt: boolean,
): Promise<void> {
  await alsBenutzer(benutzerId, async (c) => {
    const darf = await darfBearbeiten(c, dokumentId)
    if (darf === null) throw new MerkmalAbgelehnt('Diesen Beleg gibt es nicht.')
    if (!darf) throw new MerkmalAbgelehnt('Merkmale setzt, wer den Beleg in seiner Ablage bearbeiten darf.')

    if (gesetzt) {
      const { rowCount } = await c.query(
        `insert into dokument_merkmal (dokument_id, belegmerkmal_id, quelle)
         select $1, m.id, 'mensch' from belegmerkmal m where m.id = $2 and m.aktiv
         on conflict (dokument_id, belegmerkmal_id) do update set quelle = 'mensch'`,
        [dokumentId, belegmerkmalId],
      )
      if (rowCount === 0) throw new MerkmalAbgelehnt('Dieses Merkmal gibt es nicht.')
    } else {
      await c.query('delete from dokument_merkmal where dokument_id = $1 and belegmerkmal_id = $2', [
        dokumentId,
        belegmerkmalId,
      ])
    }
  })
}
