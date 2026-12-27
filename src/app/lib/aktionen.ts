'use server'

/**
 * Serveraktionen der Oberflaeche.
 *
 * Duenn gehalten: Formulardaten entgegennehmen, an die Fachschicht geben,
 * Ansicht auffrischen. Die Pruefung, ob ein Stempel gesetzt werden darf,
 * steht in postfach.ts -- nicht hier und schon gar nicht im Browser.
 */

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { StempelAbgelehnt, stempelSetzen } from '@/app/lib/postfach'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'
import { angabenNachtragen, aufbereitungErneut, NachtragAbgelehnt } from '@/belege/nachtragen'
import { betragLesen } from '@/extraktion/zahlen'
import { ablageWechseln, AblagewechselAbgelehnt } from '@/belege/ablage'
import { GueltigkeitAbgelehnt, gueltigkeitBeenden, MerkmalAbgelehnt, merkmalSetzen } from '@/belege/dauerakte'

export async function stempelnAktion(formular: FormData): Promise<void> {
  const aufgabeId = String(formular.get('aufgabeId') ?? '')
  const stempeltypId = String(formular.get('stempeltypId') ?? '')
  const kommentar = String(formular.get('kommentar') ?? '')
  const wiedervorlageAm = String(formular.get('wiedervorlageAm') ?? '')
  /*
   * Woher der Stempel kam, dorthin geht es zurueck. Vom Arbeitsplatz aus
   * heisst "zurueck": zur naechsten Aufgabe in der Liste, ohne Umweg ueber
   * das Postfach -- das ist der Sinn der geteilten Ansicht. Von der
   * einzelnen Aufgabenseite aus bleibt es beim Postfach.
   */
  const vomArbeitsplatz = formular.get('herkunft') === 'arbeitsplatz'
  // Die Lage kommt mit, wenn der Abdruck vorab platziert wurde; sonst
  // waehlt die Datenbank den Platz (Kontierungsmaske, Seite ohne Masse).
  const zahl = (name: string) => Number(formular.get(name) ?? 0)
  const lage =
    formular.get('x') === null
      ? null
      : { seite: zahl('seite'), x: zahl('x'), y: zahl('y'), breite: zahl('breite'), hoehe: zahl('hoehe') }

  try {
    await stempelSetzen(await angemeldeterBenutzer(), {
      aufgabeId,
      stempeltypId,
      kommentar,
      wiedervorlageAm: wiedervorlageAm === '' ? null : wiedervorlageAm,
      lage,
    })
  } catch (fehler) {
    if (fehler instanceof StempelAbgelehnt) {
      // Der Grund gehoert dem Anwender gezeigt, nicht verschluckt.
      const ziel = vomArbeitsplatz ? `/arbeitsplatz/${aufgabeId}` : `/aufgabe/${aufgabeId}`
      redirect(`${ziel}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }

  revalidatePath('/postfach')
  revalidatePath('/arbeitsplatz')
  redirect(vomArbeitsplatz ? '/arbeitsplatz' : '/postfach')
}

/**
 * Angaben nachtragen -- Objekt, Gruppe, Kreditor, Nummer, Datum, Betrag --
 * und zurueck zur Aufgabe. Hat die Aufgabe danach einen Traeger, der nicht
 * der Anmeldende ist, steht sie nicht mehr in seiner Liste; der Hinweis
 * sagt das, statt dass die Seite kommentarlos woanders landet.
 */
export async function angabenNachtragenAktion(formular: FormData): Promise<void> {
  const dokumentId = String(formular.get('dokumentId') ?? '')
  const aufgabeId = String(formular.get('aufgabeId') ?? '')
  const text = (name: string) => String(formular.get(name) ?? '')
  // Aus dem Posteingang kommt `zurueck`; sonst geht es zur Aufgabe.
  const zurueck = text('zurueck')
  const ziel = zurueck !== '' ? zurueck : `/arbeitsplatz/${aufgabeId}`
  // Betraege in deutscher Schreibweise; ein unlesbarer wird genannt, nicht
  // stillschweigend zu null.
  const betrag = (name: string, was: string): number | null => {
    const roh = text(name).trim()
    if (roh === '') return null
    const wert = betragLesen(roh)
    if (wert === null) {
      redirect(`${ziel}?fehler=${encodeURIComponent(`${was} ist nicht lesbar.`)}`)
    }
    return wert
  }
  const brutto = betrag('brutto', 'Der Bruttobetrag')
  const netto = betrag('netto', 'Der Nettobetrag')
  const steuer = betrag('steuer', 'Der Steuerbetrag')
  const skontoProzent = betrag('skontoProzent', 'Der Skontosatz')
  let ergebnis: { neuZugewiesen: number; pflichtfelderVollstaendig: boolean; gelernt: string[] }
  try {
    ergebnis = await angabenNachtragen(await angemeldeterBenutzer(), dokumentId, {
      belegart: text('belegart'),
      objektId: text('objektId'),
      ordnungsgruppeId: text('ordnungsgruppeId'),
      kreditorId: text('kreditorId'),
      kundePersonId: text('kundePersonId'),
      rechnungsnummer: text('rechnungsnummer'),
      rechnungsdatum: text('rechnungsdatum'),
      brutto,
      netto,
      steuer,
      leistungVon: text('leistungVon'),
      leistungBis: text('leistungBis'),
      ibanImBeleg: text('ibanImBeleg'),
      zahlungsziel: text('zahlungsziel'),
      skontoProzent,
      skontoBis: text('skontoBis'),
      titel: text('titel'),
      gueltigVon: text('gueltigVon'),
      gueltigBis: text('gueltigBis'),
      vertragspartnerKreditorId: text('vertragspartnerKreditorId'),
      bauteilId: text('bauteilId'),
    })
  } catch (fehler) {
    if (fehler instanceof NachtragAbgelehnt) {
      redirect(`${ziel}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath('/postfach')
  revalidatePath('/arbeitsplatz')
  revalidatePath('/posteingang')
  redirect(
    `${ziel}?hinweis=${encodeURIComponent(
      (ergebnis.neuZugewiesen > 0 ? 'Angaben übernommen — die Aufgabe hat jetzt ihren Bearbeiter.' : 'Angaben übernommen.') +
        (ergebnis.gelernt.length > 0 ? ` Gelernt für das nächste Mal: ${ergebnis.gelernt.join(', ')}.` : ''),
    )}`,
  )
}

/** Die Aufbereitung noch einmal -- Erkennung nach dem Eingang eingerichtet, Stammdatum dazugekommen. */
export async function aufbereitungErneutAktion(formular: FormData): Promise<void> {
  const dokumentId = String(formular.get('dokumentId') ?? '')
  const aufgabeId = String(formular.get('aufgabeId') ?? '')
  try {
    await aufbereitungErneut(await angemeldeterBenutzer(), dokumentId)
  } catch (fehler) {
    if (fehler instanceof NachtragAbgelehnt) {
      redirect(`/arbeitsplatz/${aufgabeId}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath('/postfach')
  revalidatePath('/arbeitsplatz')
  redirect(`/beleg/${dokumentId}`)
}

/**
 * Einen Beleg in eine andere Ablage legen (Migration 20261006150000).
 *
 * Zurueck zur Belegansicht -- mit dem Satz, wenn es nicht ging: Die Ablage
 * gibt es nicht, er liegt schon dort, oder dort darf der Angemeldete nicht
 * bearbeiten.
 */
export async function ablageWechselnAktion(formular: FormData): Promise<void> {
  const dokumentId = String(formular.get('dokumentId') ?? '')
  const ziel = `/beleg/${dokumentId}`
  let ergebnis: Awaited<ReturnType<typeof ablageWechseln>>
  try {
    ergebnis = await ablageWechseln(
      await angemeldeterBenutzer(),
      dokumentId,
      String(formular.get('ablageId') ?? ''),
      String(formular.get('grund') ?? ''),
    )
  } catch (fehler) {
    if (fehler instanceof AblagewechselAbgelehnt) {
      redirect(`${ziel}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath(ziel)
  const hinweis: Record<string, string> = {
    gewechselt: `In „${ergebnis.nach}“ gelegt — der Beleg läuft jetzt im Workflow dieser Ablage.`,
    unveraendert: `In „${ergebnis.nach}“ gelegt — derselbe Workflow gilt dort weiter.`,
    entschieden: `In „${ergebnis.nach}“ gelegt — der begonnene Workflow bleibt, weil der Beleg schon Stempel trägt.`,
    kein_lauf: `In „${ergebnis.nach}“ gelegt.`,
  }
  redirect(`${ziel}?hinweis=${encodeURIComponent(hinweis[ergebnis.ablauf] ?? '')}`)
}

/** Ein Belegmerkmal setzen oder nehmen -- von Hand, in der Belegansicht (ADR 0011). */
export async function merkmalSetzenAktion(formular: FormData): Promise<void> {
  const dokumentId = String(formular.get('dokumentId') ?? '')
  const merkmalId = String(formular.get('merkmalId') ?? '')
  const gesetzt = formular.get('gesetzt') === 'ja'
  const zurueck = eigenerPfad(String(formular.get('zurueck') ?? ''), `/beleg/${dokumentId}`)
  try {
    await merkmalSetzen(await angemeldeterBenutzer(), dokumentId, merkmalId, gesetzt)
  } catch (fehler) {
    if (fehler instanceof MerkmalAbgelehnt) {
      redirect(`${zurueck}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath(`/beleg/${dokumentId}`)
  redirect(zurueck)
}

/** Nur ein Pfad dieser Anwendung als Rueckweg -- kein Ziel aus dem Formular nach draussen. */
function eigenerPfad(roh: string, sonst: string): string {
  return roh.startsWith('/') && !roh.startsWith('//') ? roh : sonst
}

/** Das Ende der Gueltigkeit einer archivierten Dauerakte -- die eine Aenderung (ADR 0011). */
export async function gueltigkeitBeendenAktion(formular: FormData): Promise<void> {
  const dokumentId = String(formular.get('dokumentId') ?? '')
  const gueltigBis = String(formular.get('gueltigBis') ?? '')
  const ziel = `/beleg/${dokumentId}`
  try {
    await gueltigkeitBeenden(await angemeldeterBenutzer(), dokumentId, gueltigBis)
  } catch (fehler) {
    if (fehler instanceof GueltigkeitAbgelehnt) {
      redirect(`${ziel}?fehler=${encodeURIComponent(fehler.message)}`)
    }
    throw fehler
  }
  revalidatePath(ziel)
  redirect(`${ziel}?hinweis=${encodeURIComponent('Ende der Gültigkeit eingetragen — die Aufbewahrungsfrist läuft ab Jahresende.')}`)
}
