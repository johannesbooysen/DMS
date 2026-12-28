/**
 * Was ist das fuer eine Datei? -- entschieden am Inhalt, nie am Namen oder
 * am Typ, den der Browser mitschickt.
 *
 * Anlass (27.12.2026): Ein ZIP mit fuenf Rechnungs-PDFs wurde in den
 * Posteingang gezogen. Das `accept` des Dateifelds ist nur ein Vorschlag
 * fuer den Dateidialog, beim Ziehen und Ablegen ignoriert der Browser es; die
 * Serveraktion nahm die Datei mit dem gemeldeten Typ, und der Worker stellte
 * den Beleg mit null Seiten still auf „laufend". Ein Beleg „Ohne
 * Bezeichnung" ohne Nummer, ohne Fakten, mit offener Aufgabe.
 *
 * Deshalb hier, an einer Stelle und ohne pdfjs (damit die Serveraktion es
 * laden darf): die Erkennung ueber die ersten Bytes, und fuer ein Archiv das
 * Entpacken -- jede Datei darin geht denselben Weg wie ein einzelner Upload
 * („eine Datei oder viele, derselbe Weg je Datei"). Der Worker prueft am
 * Ende dieselbe Erkennung noch einmal: Ordner- und Mailquelle kommen nicht
 * durch den Posteingang, und eine Datenbankzeile ist keine vertrauenswuerdige
 * Eingabe.
 *
 * ZIP ohne Paket: Der Leser kennt den Endsatz des Zentralverzeichnisses, die
 * Eintraege darin und den lokalen Kopf -- mehr braucht ein Archiv aus einem
 * Scanner, einem Mailprogramm oder dem Explorer nicht. Verschluesselt, ZIP64
 * und fremde Verfahren werden abgewiesen, nicht geraten.
 */

import { inflateRawSync } from 'node:zlib'

export type Dateiart = 'pdf' | 'xml_rechnung' | 'mail' | 'bild' | 'zip' | 'unbekannt'

export const DATEIART_NAMEN: Record<Dateiart, string> = {
  pdf: 'PDF',
  xml_rechnung: 'XML-Rechnung',
  mail: 'E-Mail',
  bild: 'Bild',
  zip: 'ZIP-Archiv',
  unbekannt: 'unbekannte Datei',
}

/** Der Mime-Typ, den der Eingang fuer eine erkannte Art festhaelt. */
export const DATEIART_MIME: Record<'pdf' | 'xml_rechnung' | 'mail', string> = {
  pdf: 'application/pdf',
  xml_rechnung: 'application/xml',
  mail: 'message/rfc822',
}

export class DateiAbgelehnt extends Error {}

/** Reine XRechnung: XML ohne PDF-Huelle. */
export function istXmlRechnung(inhalt: Buffer): boolean {
  if (inhalt.subarray(0, 4).toString('latin1') === '%PDF') return false
  const anfang = inhalt.subarray(0, 2048).toString('utf8')
  return anfang.includes('CrossIndustryInvoice') || /[:<]Invoice[\s>]/.test(anfang)
}

/** Eine E-Mail im rfc822-Format: Kopfzeilen am Anfang. */
export function istMail(inhalt: Buffer): boolean {
  const anfang = inhalt.subarray(0, 2048).toString('latin1')
  return /^(from|received|message-id|subject|to|date|mime-version):/im.test(anfang)
}

export function dateiartErkennen(inhalt: Buffer): Dateiart {
  const kopf = inhalt.subarray(0, 8)
  if (kopf.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf'
  if (kopf.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') return 'zip'
  if (kopf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'bild' // PNG
  if (kopf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'bild' // JPEG
  const tiff = kopf.subarray(0, 4).toString('latin1')
  if (tiff === 'II*\u0000' || tiff === 'MM\u0000*') return 'bild'
  if (istXmlRechnung(inhalt)) return 'xml_rechnung'
  if (istMail(inhalt)) return 'mail'
  return 'unbekannt'
}

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------

/** Mehr Dateien hat kein Posteingang an einem Tag; alles darueber ist ein Versehen oder ein Angriff. */
export const ZIP_HOECHSTENS_DATEIEN = 100
/** Je Datei entpackt. */
export const ZIP_HOECHSTENS_JE_DATEI = 100 * 1024 * 1024
/**
 * Alle Dateien zusammen entpackt -- gegen Archive, die klein sind und riesig
 * werden. Das Dreifache des Request-Limits (64 MB, next.config.ts): Deflate
 * schafft 1000:1, und alles Entpackte liegt waehrend der Aufnahme im Speicher.
 */
export const ZIP_HOECHSTENS_GESAMT = 200 * 1024 * 1024

export interface ArchivEintrag {
  /** Pfad im Archiv ohne fuehrendes `./` -- zwei `x.pdf` aus verschiedenen Ordnern bleiben unterscheidbar. */
  name: string
  inhalt: Buffer
}

const SIG_ENDE = 0x06054b50
const SIG_ZENTRAL = 0x02014b50
const SIG_LOKAL = 0x04034b50

/**
 * Entpackt ein ZIP-Archiv in seine Dateien. Ordner, Apple-Beiwerk
 * (`__MACOSX/`) und Punktdateien werden uebergangen. Wirft `DateiAbgelehnt`
 * mit Satz, wenn das Archiv nicht lesbar oder nicht erlaubt ist.
 */
export function zipEntpacken(inhalt: Buffer): ArchivEintrag[] {
  try {
    return zipLesen(inhalt)
  } catch (fehler) {
    // Die Zusicherung "ein kaputtes Archiv weist die Datei ab" soll nicht an
    // jeder kuenftigen Zeile des Lesers haengen: Was immer hier herausfaellt,
    // ist eine Abweisung, kein 500.
    if (fehler instanceof DateiAbgelehnt) throw fehler
    throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')
  }
}

function zipLesen(inhalt: Buffer): ArchivEintrag[] {
  // Endsatz des Zentralverzeichnisses: von hinten suchen, der Kommentar
  // dahinter ist hoechstens 65535 Bytes lang.
  const vonHinten = Math.max(0, inhalt.length - 22 - 65535)
  let ende = -1
  for (let i = inhalt.length - 22; i >= vonHinten; i--) {
    if (inhalt.readUInt32LE(i) === SIG_ENDE) {
      ende = i
      break
    }
  }
  if (ende < 0) throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')

  const anzahl = inhalt.readUInt16LE(ende + 10)
  const verzeichnisGroesse = inhalt.readUInt32LE(ende + 12)
  const verzeichnisStart = inhalt.readUInt32LE(ende + 16)
  if (anzahl === 0xffff || verzeichnisGroesse === 0xffffffff || verzeichnisStart === 0xffffffff) {
    throw new DateiAbgelehnt('ZIP64-Archive werden nicht gelesen -- bitte die Dateien einzeln ablegen.')
  }
  if (anzahl > ZIP_HOECHSTENS_DATEIEN) {
    throw new DateiAbgelehnt(`Das Archiv enthaelt ${anzahl} Dateien, hoechstens ${ZIP_HOECHSTENS_DATEIEN} werden aufgenommen.`)
  }
  if (verzeichnisStart + verzeichnisGroesse > inhalt.length) {
    throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')
  }

  /*
   * Zwei Durchgaenge: erst das ganze Verzeichnis lesen und jede Grenze
   * pruefen, dann entpacken. So wird fuer ein Archiv, das in der Summe zu
   * gross ist, kein einziges Byte aufgebaut.
   */
  interface Kopf {
    name: string
    basis: string
    verfahren: number
    gepackt: number
    entpackt: number
    lokalStart: number
  }
  const koepfe: Kopf[] = []
  let gesamt = 0
  let p = verzeichnisStart
  for (let n = 0; n < anzahl; n++) {
    if (p + 46 > inhalt.length || inhalt.readUInt32LE(p) !== SIG_ZENTRAL) {
      throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')
    }
    const flags = inhalt.readUInt16LE(p + 8)
    const verfahren = inhalt.readUInt16LE(p + 10)
    const gepackt = inhalt.readUInt32LE(p + 20)
    const entpackt = inhalt.readUInt32LE(p + 24)
    const nameLaenge = inhalt.readUInt16LE(p + 28)
    const extraLaenge = inhalt.readUInt16LE(p + 30)
    const kommentarLaenge = inhalt.readUInt16LE(p + 32)
    const lokalStart = inhalt.readUInt32LE(p + 42)
    // Ohne Flag 0x800 ist der Name CP437 (Windows-Explorer); latin1 trifft die
    // Umlaute nicht genau, ist aber lesbar -- der Name ist nur Anzeige.
    const name = inhalt
      .subarray(p + 46, p + 46 + nameLaenge)
      .toString((flags & 0x800) !== 0 ? 'utf8' : 'latin1')
      .replace(/^(\.\/)+/, '')
    p += 46 + nameLaenge + extraLaenge + kommentarLaenge

    const basis = name.split('/').pop() ?? name
    if (name.endsWith('/') || name.startsWith('__MACOSX/') || basis.startsWith('.')) continue

    if ((flags & 0x1) !== 0) throw new DateiAbgelehnt(`„${basis}“ im Archiv ist verschluesselt.`)
    if (verfahren !== 0 && verfahren !== 8) {
      throw new DateiAbgelehnt(`„${basis}“ im Archiv ist mit einem nicht unterstuetzten Verfahren gepackt.`)
    }
    if (entpackt > ZIP_HOECHSTENS_JE_DATEI) throw new DateiAbgelehnt(`„${basis}“ im Archiv ist groesser als erlaubt.`)
    gesamt += entpackt
    if (gesamt > ZIP_HOECHSTENS_GESAMT) throw new DateiAbgelehnt('Das Archiv ist entpackt groesser als erlaubt.')
    if (entpackt === 0) continue

    koepfe.push({ name, basis, verfahren, gepackt, entpackt, lokalStart })
  }

  const eintraege: ArchivEintrag[] = []
  for (const k of koepfe) {
    if (k.lokalStart + 30 > inhalt.length || inhalt.readUInt32LE(k.lokalStart) !== SIG_LOKAL) {
      throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')
    }
    // Im lokalen Kopf koennen Name und Extrafeld anders lang sein als im Verzeichnis.
    const datenStart =
      k.lokalStart + 30 + inhalt.readUInt16LE(k.lokalStart + 26) + inhalt.readUInt16LE(k.lokalStart + 28)
    if (datenStart + k.gepackt > inhalt.length) {
      throw new DateiAbgelehnt('Das ZIP-Archiv ist unvollstaendig oder beschaedigt.')
    }
    const roh = inhalt.subarray(datenStart, datenStart + k.gepackt)

    let daten: Buffer
    try {
      // Hoechstens so viel aufbauen, wie der Eintrag behauptet: Ein Eintrag,
      // der klein sagt und gross entpackt, scheitert hier, nicht erst am Vergleich.
      daten = k.verfahren === 0 ? Buffer.from(roh) : inflateRawSync(roh, { maxOutputLength: k.entpackt })
    } catch {
      throw new DateiAbgelehnt(`„${k.basis}“ im Archiv laesst sich nicht entpacken.`)
    }
    if (daten.length !== k.entpackt) throw new DateiAbgelehnt(`„${k.basis}“ im Archiv ist beschaedigt.`)

    eintraege.push({ name: k.name, inhalt: daten })
  }
  return eintraege
}

// ---------------------------------------------------------------------------
// Eingang aufteilen
// ---------------------------------------------------------------------------

export interface Eingangseinheit {
  name: string
  inhalt: Buffer
  art: 'pdf' | 'xml_rechnung' | 'mail'
  mime: string
}

export interface Aufteilung {
  einheiten: Eingangseinheit[]
  /** Saetze mit Dateinamen -- der Name stammt vom Hochladenden, nicht aus dem Beleg. */
  abgewiesen: string[]
}

function abweisungsgrund(art: Dateiart): string {
  switch (art) {
    case 'bild':
      return 'ist ein Bild -- Bilder werden noch nicht verarbeitet, bitte als PDF ablegen.'
    case 'zip':
      return 'ist ein Archiv in einem Archiv -- bitte entpacken und die Dateien einzeln ablegen.'
    default:
      return 'ist kein PDF, keine XML-Rechnung, keine E-Mail und kein ZIP-Archiv davon.'
  }
}

/**
 * Macht aus einer hochgeladenen Datei die Einheiten, die der Eingang
 * aufnimmt: eine Datei fuer sich, ein Archiv je enthaltener Datei. Was nicht
 * aufgenommen wird, steht mit Namen und Grund in `abgewiesen`; ein kaputtes
 * Archiv weist die ganze Datei ab.
 */
export function eingangAufteilen(name: string, inhalt: Buffer): Aufteilung {
  const art = dateiartErkennen(inhalt)
  if (art === 'pdf' || art === 'xml_rechnung' || art === 'mail') {
    return { einheiten: [{ name, inhalt, art, mime: DATEIART_MIME[art] }], abgewiesen: [] }
  }
  if (art !== 'zip') return { einheiten: [], abgewiesen: [`${name}: ${abweisungsgrund(art)}`] }

  let eintraege: ArchivEintrag[]
  try {
    eintraege = zipEntpacken(inhalt)
  } catch (fehler) {
    if (fehler instanceof DateiAbgelehnt) return { einheiten: [], abgewiesen: [`${name}: ${fehler.message}`] }
    throw fehler
  }
  if (eintraege.length === 0) return { einheiten: [], abgewiesen: [`${name}: Das Archiv enthaelt keine Datei.`] }

  const ergebnis: Aufteilung = { einheiten: [], abgewiesen: [] }
  for (const e of eintraege) {
    const innen = dateiartErkennen(e.inhalt)
    const voll = `${name}/${e.name}`
    if (innen === 'pdf' || innen === 'xml_rechnung' || innen === 'mail') {
      ergebnis.einheiten.push({ name: voll, inhalt: e.inhalt, art: innen, mime: DATEIART_MIME[innen] })
    } else {
      ergebnis.abgewiesen.push(`${voll}: ${abweisungsgrund(innen)}`)
    }
  }
  return ergebnis
}
