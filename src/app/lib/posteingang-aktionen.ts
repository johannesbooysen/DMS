'use server'

/**
 * Posteingang: hochladen, trennen, übernehmen.
 *
 * Der Upload ist die Tür, die bisher fehlte — `dokumentAufnehmen` gab es
 * schon, aber niemand rief es außerhalb eines Demoskripts auf.
 */

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { ABLAGE } from '@/app/lib/belege'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'
import { alsBenutzer } from '@/db'
import { dokumentAufnehmen } from '@/ingest/aufnehmen'
import { eingangAufteilen, type Eingangseinheit } from '@/ingest/dateiart'
import {
  StapelAbgelehnt,
  stapelAufnehmen,
  stapelUebernehmen,
  stapelVerwerfen,
  trennungAendern,
} from '@/stapel'

/** Der Mandant des Angemeldeten — kein Feld im Formular. */
async function meinMandant(benutzerId: string): Promise<string> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ m: string }>('select dms.mein_mandant() as m')
    return rows[0].m
  })
}

async function belegartDerAblage(benutzerId: string, ablageId: string): Promise<string> {
  return alsBenutzer(benutzerId, async (c) => {
    const { rows } = await c.query<{ belegarten: string[] }>('select belegarten from ablage where id = $1', [ablageId])
    const arten = rows[0]?.belegarten ?? []
    return arten.includes('rechnung') ? 'rechnung' : (arten[0] ?? 'rechnung')
  })
}

/**
 * Eine Datei oder mehrere -- derselbe Weg je Datei.
 *
 * Bei **einer** Datei geht es direkt zum Ergebnis (Beleg oder Stapel), wie
 * immer. Bei mehreren bleibt man im Posteingang mit einer Zeile, was
 * aufgenommen wurde: Zehn Belege auf einmal fuehren auf keinen einzelnen.
 * Jede Datei laeuft in ihrer eigenen Transaktion -- eine abgewiesene
 * (`StapelAbgelehnt`) haelt die anderen nicht auf, sie wird genannt.
 */
export async function postAufnehmenAktion(formular: FormData): Promise<void> {
  const benutzer = await angemeldeterBenutzer()
  const dateien = formular.getAll('datei').filter((d): d is File => d instanceof File && d.size > 0)
  const alsStapel = formular.get('stapel') === 'ja'
  // Die Ablage: leer heisst "aus der Belegart", sonst die Wahl des Menschen.
  const ablageRoh = String(formular.get('ablage') ?? '').trim()
  const ablageId = ablageRoh === '' ? null : ablageRoh

  if (dateien.length === 0) {
    redirect('/posteingang?fehler=' + encodeURIComponent('Keine Datei gewählt.'))
  }
  // Beim Stapel entstehen die Belege erst beim Uebernehmen, je Beleg mit
  // seiner Belegart; eine Ablage fuer den ganzen Stapel gibt es nicht. Lieber
  // sagen als still verwerfen.
  if (alsStapel && ablageId !== null) {
    redirect(
      '/posteingang?fehler=' +
        encodeURIComponent('Beim Stapelscan entscheidet die Belegart über die Ablage — Ablage auf „aus der Belegart“ lassen.'),
    )
  }

  const mandantId = await meinMandant(benutzer)
  // Die Belegart folgt der gewaehlten Ablage: Wer in "Dauerakten" ablegt,
  // laedt keine Rechnung hoch. Ohne Wahl bleibt es die Rechnung, und die
  // Erkennung berichtigt aus dem Inhalt (ADR 0011).
  const belegart = ablageId === null ? 'rechnung' : await belegartDerAblage(benutzer, ablageId)
  const ergebnisse: Array<{ art: 'stapel' | 'beleg'; id: string }> = []
  const abgewiesen: string[] = []

  /*
   * Erst die Dateiart, am Inhalt: Das `accept` des Feldes ist nur ein
   * Vorschlag fuer den Dateidialog, beim Ziehen ignoriert der Browser es.
   * Ein ZIP wird zu seinen Dateien -- jede geht denselben Weg wie ein
   * einzelner Upload; Bilder, Office-Dateien und Unbekanntes werden mit
   * Namen abgewiesen, bevor etwas in der Ablage liegt.
   */
  let einheitenZahl = 0
  for (const hochgeladen of dateien) {
    // Je hochgeladener Datei aufteilen und sofort aufnehmen -- ein Archiv
    // und seine Dateien liegen so nur waehrend ihrer eigenen Runde im Speicher.
    const aufteilung = eingangAufteilen(hochgeladen.name, Buffer.from(await hochgeladen.arrayBuffer()))
    abgewiesen.push(...aufteilung.abgewiesen)
    einheitenZahl += aufteilung.einheiten.length
    for (const datei of aufteilung.einheiten) {
      await einheitAufnehmen(datei)
    }
  }

  async function einheitAufnehmen(datei: Eingangseinheit): Promise<void> {
    const inhalt = datei.inhalt
    try {
      if (alsStapel) {
        if (datei.art !== 'pdf') {
          abgewiesen.push(`${datei.name}: Ein Stapelscan ist ein PDF.`)
          return
        }
        const id = await stapelAufnehmen(benutzer, ABLAGE, {
          mandantId,
          dateiname: datei.name,
          eingangskanal: 'scan',
          inhalt,
        })
        ergebnisse.push({ art: 'stapel', id })
        return
      }

      // Einzelner Beleg: direkt in den Lauf, ohne Zwischenschritt. Wer eine
      // Rechnung hochlaedt, soll nicht durch eine Trennungspruefung muessen.
      const auf = await alsBenutzer(benutzer, (c) =>
        dokumentAufnehmen(
          c,
          ABLAGE,
          {
            mandantId,
            belegart,
            ablageId,
            eingangskanal: 'upload',
            dateiname: datei.name,
            mime: datei.mime,
            inhalt,
          },
          benutzer,
        ),
      )
      ergebnisse.push({ art: 'beleg', id: auf.dokumentId })
    } catch (fehler) {
      if (fehler instanceof StapelAbgelehnt) {
        // Der Dateiname, nicht der Inhalt: Er stammt vom Hochladenden selbst.
        abgewiesen.push(`${datei.name}: ${fehler.message}`)
        return
      }
      throw fehler
    }
  }

  revalidatePath('/posteingang')

  // Eine Einheit, nichts abgewiesen: direkt zum Ergebnis. Ein ZIP mit fuenf
  // Belegen fuehrt dagegen auf keinen einzelnen, auch wenn es eine Datei war.
  const einziges = ergebnisse[0]
  if (einheitenZahl === 1 && abgewiesen.length === 0 && einziges !== undefined) {
    redirect(einziges.art === 'stapel' ? `/posteingang/${einziges.id}` : `/beleg/${einziges.id}`)
  }
  // Die Rueckmeldung steht in der Adresse; hundert Namen aus einem Archiv
  // sprengen den Location-Header. Die ersten fuenf, dann die Zahl.
  const abgewiesenText =
    abgewiesen.length <= 5
      ? abgewiesen.join('; ')
      : abgewiesen.slice(0, 5).join('; ') + `; und ${abgewiesen.length - 5} weitere`
  if (ergebnisse.length === 0) {
    redirect('/posteingang?fehler=' + encodeURIComponent(abgewiesenText || 'Nicht aufgenommen.'))
  }

  const stapel = ergebnisse.filter((e) => e.art === 'stapel').length
  const belege = ergebnisse.length - stapel
  const teile: string[] = []
  if (belege > 0) teile.push(`${belege} ${belege === 1 ? 'Beleg' : 'Belege'} aufgenommen`)
  if (stapel > 0) teile.push(`${stapel} ${stapel === 1 ? 'Stapel' : 'Stapel'} in der Aufbereitung`)
  const abfrage = new URLSearchParams()
  if (teile.length > 0) abfrage.set('hinweis', teile.join(', ') + '.')
  if (abgewiesen.length > 0) abfrage.set('fehler', 'Nicht aufgenommen — ' + abgewiesenText)
  redirect('/posteingang?' + abfrage.toString())
}

export async function trennungAendernAktion(formular: FormData): Promise<void> {
  const stapelId = String(formular.get('stapelId') ?? '')
  await trennungAendern(
    await angemeldeterBenutzer(),
    stapelId,
    Number(formular.get('seite') ?? 0),
    formular.get('trenner') === 'ja',
  )
  revalidatePath(`/posteingang/${stapelId}`)
  redirect(`/posteingang/${stapelId}`)
}

export async function stapelUebernehmenAktion(formular: FormData): Promise<void> {
  const stapelId = String(formular.get('stapelId') ?? '')
  try {
    await stapelUebernehmen(await angemeldeterBenutzer(), ABLAGE, stapelId)
  } catch (fehler) {
    if (fehler instanceof StapelAbgelehnt) {
      redirect(`/posteingang/${stapelId}?fehler=` + encodeURIComponent(fehler.message))
    }
    throw fehler
  }
  revalidatePath('/posteingang')
  redirect(`/posteingang/${stapelId}`)
}

export async function stapelVerwerfenAktion(formular: FormData): Promise<void> {
  const stapelId = String(formular.get('stapelId') ?? '')
  const grund = String(formular.get('grund') ?? '')
  try {
    await stapelVerwerfen(await angemeldeterBenutzer(), stapelId, grund)
  } catch (fehler) {
    if (fehler instanceof StapelAbgelehnt) {
      redirect(`/posteingang/${stapelId}?fehler=` + encodeURIComponent(fehler.message))
    }
    throw fehler
  }
  revalidatePath('/posteingang')
  redirect('/posteingang')
}
