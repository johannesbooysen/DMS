'use server'

/**
 * Serveraktionen des Baukastens.
 *
 * Wie bei den Stempeln: Das Formular reicht nur Daten weiter. Recht,
 * Gueltigkeit und Reihenfolge pruefen liegt in workflow/konfiguration.ts.
 */

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import {
  entwurfAktivieren,
  entwurfAnlegen,
  knotenEinfuegen,
  knotenEntfernen,
  knotenVerschieben,
  NichtErlaubt,
  NichtMoeglich,
  stufeVierAugenSetzen,
  entwurfFuerAblage,
} from '@/workflow/konfiguration'
import { stufeAendern, stufeAnlegen, stufeEntfernen, type Stufeneingabe } from '@/workflow/stufen'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'

/**
 * Wohin eine aendernde Aktion zurueckfuehrt: in die **Liste** des Editors.
 * Die Vorgabe der Seite ist der Baum (Lesegrafik); wer gerade bearbeitet,
 * soll nach jedem Klick seine Knoepfe und das Formular wiederfinden -- vom
 * Reviewer gefunden: Mit dem Baum als Ziel war der Editor nach jeder
 * Aenderung weg, und der Browsertest fand „Stufe hinzufuegen" nicht mehr.
 */
function editorZiel(definitionId: string, fehler?: string): string {
  const p = new URLSearchParams({ ansicht: 'liste' })
  if (fehler !== undefined) p.set('fehler', fehler)
  return `/konfiguration/${definitionId}?${p.toString()}`
}

/** Fuehrt eine Aktion aus und leitet mit lesbarem Grund zurueck, wenn sie scheitert. */
async function versuchen(definitionId: string, aktion: () => Promise<void>): Promise<never> {
  try {
    await aktion()
  } catch (fehler) {
    if (fehler instanceof NichtErlaubt || fehler instanceof NichtMoeglich) {
      redirect(editorZiel(definitionId, fehler.message))
    }
    throw fehler
  }
  revalidatePath(`/konfiguration/${definitionId}`)
  redirect(editorZiel(definitionId))
}

/** Ein eigener Ablauf fuer eine Ablage: Kopie des Hausstandards (Migration 20261009100000). */
export async function entwurfFuerAblageAktion(formular: FormData): Promise<void> {
  const ablageId = String(formular.get('ablageId') ?? '')
  const belegart = String(formular.get('belegart') ?? '')
  let neu = ''
  try {
    neu = await entwurfFuerAblage(await angemeldeterBenutzer(), ablageId, belegart)
  } catch (fehler) {
    if (fehler instanceof NichtErlaubt || fehler instanceof NichtMoeglich) {
      redirect(`/stammdaten/ablagen?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath('/konfiguration')
  // Ein neuer Entwurf wird angelegt, um bearbeitet zu werden: gleich in die Liste.
  redirect(editorZiel(neu))
}

export async function entwurfAnlegenAktion(formular: FormData): Promise<void> {
  const vorlage = String(formular.get('vorlageId') ?? '')
  let neu = ''
  try {
    neu = await entwurfAnlegen(await angemeldeterBenutzer(), vorlage)
  } catch (fehler) {
    if (fehler instanceof NichtErlaubt || fehler instanceof NichtMoeglich) {
      redirect(`/konfiguration?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath('/konfiguration')
  // Ein neuer Entwurf wird angelegt, um bearbeitet zu werden: gleich in die Liste.
  redirect(editorZiel(neu))
}

export async function bausteinEinfuegenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const elternId = String(formular.get('elternId') ?? '')
  const knotentyp = String(formular.get('knotentyp') ?? '') as
    | 'nacheinander'
    | 'gleichzeitig'
    | 'verzweigung'
    | 'stufe'
  const stufeId = String(formular.get('stufeId') ?? '')

  await versuchen(definitionId, async () => {
    await knotenEinfuegen(await angemeldeterBenutzer(), definitionId, {
      elternId,
      knotentyp,
      stufeId: stufeId === '' ? null : stufeId,
    })
  })
}

export async function bausteinVerschiebenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const knotenId = String(formular.get('knotenId') ?? '')
  const richtung = formular.get('richtung') === 'hoch' ? 'hoch' : 'runter'

  await versuchen(definitionId, async () => {
    await knotenVerschieben(await angemeldeterBenutzer(), definitionId, knotenId, richtung)
  })
}

export async function bausteinEntfernenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const knotenId = String(formular.get('knotenId') ?? '')

  await versuchen(definitionId, async () => {
    await knotenEntfernen(await angemeldeterBenutzer(), definitionId, knotenId)
  })
}

export async function aktivierenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  await versuchen(definitionId, async () => {
    await entwurfAktivieren(await angemeldeterBenutzer(), definitionId)
  })
}

export async function vierAugenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const stufeId = String(formular.get('stufeId') ?? '')
  const wert = formular.get('wert') === 'ja'
  await versuchen(definitionId, async () =>
    stufeVierAugenSetzen(await angemeldeterBenutzer(), definitionId, stufeId, wert),
  )
}

/** Liest das Stufenformular -- dieselben Felder beim Anlegen und beim Aendern. */
function stufeneingabe(formular: FormData): Stufeneingabe {
  const zahl = (name: string): number | null => {
    const roh = String(formular.get(name) ?? '').trim().replace(',', '.')
    return roh === '' ? null : Number(roh)
  }
  const stempel = formular.getAll('stempeltypId').map((s) => String(s))
  return {
    bezeichnung: String(formular.get('bezeichnung') ?? ''),
    stufentyp: String(formular.get('stufentyp') ?? ''),
    zustaendigkeitTyp: String(formular.get('zustaendigkeitTyp') ?? ''),
    zustaendigkeitRef: String(formular.get('zustaendigkeitRef') ?? '') || null,
    betragVon: zahl('betragVon'),
    betragBis: zahl('betragBis'),
    pflicht: formular.get('pflicht') === 'ja',
    slaStunden: zahl('slaStunden'),
    stempeltypIds: stempel,
    systemaktion:
      String(formular.get('stufentyp') ?? '') === 'systemaktion'
        ? {
            vorlage: String(formular.get('saVorlage') ?? ''),
            empfaenger: String(formular.get('saEmpfaenger') ?? ''),
            adresse: String(formular.get('saAdresse') ?? '') || null,
          }
        : null,
    eskalationNachStunden: zahl('eskalationNachStunden'),
    eskalationAn: String(formular.get('eskalationAn') ?? '') || null,
    eskalationAnRolle: String(formular.get('eskalationAnRolle') ?? '') || null,
    faelligAus: String(formular.get('faelligAus') ?? 'frist'),
  }
}

export async function stufeAnlegenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const elternId = String(formular.get('elternId') ?? '')
  await versuchen(definitionId, async () => {
    await stufeAnlegen(await angemeldeterBenutzer(), definitionId, stufeneingabe(formular), elternId === '' ? null : elternId)
  })
}

export async function stufeAendernAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const stufeId = String(formular.get('stufeId') ?? '')
  await versuchen(definitionId, async () => {
    await stufeAendern(await angemeldeterBenutzer(), definitionId, stufeId, stufeneingabe(formular))
  })
}

export async function stufeEntfernenAktion(formular: FormData): Promise<void> {
  const definitionId = String(formular.get('definitionId') ?? '')
  const stufeId = String(formular.get('stufeId') ?? '')
  await versuchen(definitionId, async () => {
    await stufeEntfernen(await angemeldeterBenutzer(), definitionId, stufeId)
  })
}
