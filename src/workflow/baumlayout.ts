/**
 * Layout des Blockbaums fuer die Lesegrafik im Workflow-Editor.
 *
 * Rein und ohne Datenbank: Aus dem geladenen `Knoten`-Baum (baum.ts) werden
 * Kaesten, Rauten, Linien und Beschriftungen mit absoluten Koordinaten --
 * die Komponente (`src/app/lib/workflowbaum.tsx`) zeichnet nur noch. So laesst
 * sich pruefen, dass sich nichts ueberlappt und eine Gabel mittig ueber ihren
 * Zweigen steht, ohne einen Browser.
 *
 * Form (Plan Teil C, Option C2 "Fluss-Baum"): Ein *Nacheinander* ist eine
 * senkrechte Kette ohne eigenen Kasten, man liest von oben nach unten in der
 * Zeit. Ein *Gleichzeitig* ist eine Gabel: Marke oben, Zweige nebeneinander,
 * Zusammenfuehrung unten. Ein *Wenn/Sonst* ist eine Raute mit der Bedingung
 * und zwei beschrifteten Zweigen. Die Breite waechst also nur mit der
 * Parallelitaet, nicht mit der Laenge -- ein strenger Baum (jeder Behaelter
 * ein Kasten, Kinder als Faecher) haette eine Kette aus sechs Stufen zu
 * einem breiten Faecher gemacht, in dem die zeitliche Folge waagerecht
 * laeuft und die Ebenen senkrecht.
 *
 * Masse: Die Breite eines Nacheinander ist das **Maximum** seiner Teile,
 * die eines Gleichzeitig oder Wenn/Sonst die **Summe** seiner Zweige plus
 * Abstaende. Text wird ueber eine geschaetzte Zeichenbreite gekuerzt; der
 * volle Wortlaut steht im Titel des Kastens und in der Zusammenfassung.
 */

import type { Knoten, Stufe } from './baum'
import { FELDER, type Bedingung } from './bedingung'

export const KASTEN_B = 184
/** Kopf eines Stufenkastens: Bezeichnung und eine Zeile Angaben. */
export const KASTEN_KOPF = 44
/** Je Stempelzeile unter dem Kopf. */
export const STEMPELZEILE = 15
/** Hoechstens so viele Stempelzeilen, danach "+n weitere". */
export const STEMPELZEILEN_MAX = 4
export const ABSTAND_V = 26
export const ABSTAND_H = 20
export const RAUTE_B = 180
export const RAUTE_H = 52
/** Hoehe der Marke "gleichzeitig" ueber der Gabel. */
export const MARKE_H = 22
export const RAND = 12
/** Platz fuer das Wort "ja" bzw. "sonst" neben der Rautenspitze. */
export const ZWEIGWORT_B = 36

export interface Stempelzeile {
  name: string
  /** Zahl der Aktionen an diesem Stempel; bis Teil B des Plans immer null. */
  aktionen: number | null
  /**
   * Kurzes Wort hinter dem Namen -- im Editor: wer ihn fuer das Probeobjekt
   * setzen koennte ("2 Personen", "niemand", "Träger"); der volle Wortlaut
   * (die Namen) steht im <title> des Kastens.
   */
  hinweis?: string | null
  hinweisVoll?: string | null
}

export interface Stufenkasten {
  art: 'stufe'
  id: string
  x: number
  y: number
  breite: number
  hoehe: number
  titel: string
  /** Voller Wortlaut fuer <title> und Zusammenfassung. */
  titelVoll: string
  angaben: string
  angabenVoll: string
  stempel: Stempelzeile[]
  /** "+n weitere", wenn mehr Stempel als Zeilen. */
  weitere: number
  systemaktion: boolean
  pflicht: boolean
}

export interface Raute {
  art: 'raute'
  id: string
  /** Mittelpunkt. */
  cx: number
  cy: number
  breite: number
  hoehe: number
  text: string
  textVoll: string
}

export interface Marke {
  art: 'marke'
  id: string
  cx: number
  cy: number
  text: string
}

export interface Linie {
  x1: number
  y1: number
  x2: number
  y2: number
  /** Pfeilspitze am Ende. */
  pfeil: boolean
}

export interface Beschriftung {
  x: number
  y: number
  text: string
  /** 'start' = linksbuendig ab x, 'end' = rechtsbuendig bis x. */
  anker: 'start' | 'middle' | 'end'
}

export interface Layout {
  breite: number
  hoehe: number
  kaesten: Stufenkasten[]
  rauten: Raute[]
  marken: Marke[]
  linien: Linie[]
  beschriftungen: Beschriftung[]
  /** Saetze fuer aria-label: was der Baum zeigt, ohne Farbe. */
  zusammenfassung: string
  stufenZahl: number
}

export interface Layoutquelle {
  /** Zweite Zeile des Kastens: Zustaendigkeit, Betrag, Frist -- liefert der Aufrufer, weil er die Namen kennt. */
  angaben: (stufe: Stufe) => string
  stempel: (stufeId: string) => Stempelzeile[]
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Geschaetzte Zeichen je Pixel; Segoe/Arial bei 13 px rund 7 px je Zeichen. */
const ZEICHEN_PX = { titel: 6.8, angaben: 5.3, stempel: 5.3, raute: 5.3 }

export function kuerzen(text: string, maxPx: number, px: number): string {
  const max = Math.max(3, Math.floor(maxPx / px))
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

const OP_WORT: Record<string, string> = {
  '=': 'ist',
  '!=': 'ist nicht',
  '<': 'unter',
  '<=': 'höchstens',
  '>': 'über',
  '>=': 'mindestens',
  in: 'in',
  enthaelt: 'enthält',
}

/** Eine Bedingung in Worten -- fuer Raute und Zusammenfassung. */
export function bedingungBeschreiben(b: Bedingung | null): string {
  if (b === null) return 'ohne Bedingung'
  // Verschachtelte Verknuepfungen in Klammern: "A und (B oder C)" ist eindeutig, "A und B oder C" nicht.
  const teil = (t: Bedingung) => ('und' in t || 'oder' in t ? `(${bedingungBeschreiben(t)})` : bedingungBeschreiben(t))
  if ('und' in b) return b.und.map(teil).join(' und ')
  if ('oder' in b) return b.oder.map(teil).join(' oder ')
  if ('nicht' in b) return `nicht (${bedingungBeschreiben(b.nicht)})`
  const feld = FELDER[b.feld]
  const name = feld?.anzeige ?? b.feld
  if (feld?.typ === 'wahrheitswert') return b.wert === true || b.wert === 'true' ? name : `nicht ${name}`
  const wert = Array.isArray(b.wert) ? b.wert.join(', ') : String(b.wert)
  return `${name} ${OP_WORT[b.op] ?? b.op} ${wert}`
}

// ---------------------------------------------------------------------------
// Mass (von unten nach oben)
// ---------------------------------------------------------------------------

interface Mass {
  breite: number
  hoehe: number
}

function stufenhoehe(stempel: Stempelzeile[]): number {
  const zeilen = Math.min(stempel.length, STEMPELZEILEN_MAX) + (stempel.length > STEMPELZEILEN_MAX ? 1 : 0)
  return KASTEN_KOPF + zeilen * STEMPELZEILE + (zeilen > 0 ? 6 : 0)
}

function messen(knoten: Knoten, quelle: Layoutquelle): Mass {
  switch (knoten.knotentyp) {
    case 'stufe':
      return { breite: KASTEN_B, hoehe: stufenhoehe(knoten.stufe === null ? [] : quelle.stempel(knoten.stufe.id)) }
    case 'nacheinander': {
      const kinder = knoten.kinder.map((k) => messen(k, quelle))
      if (kinder.length === 0) return { breite: 0, hoehe: 0 }
      return {
        breite: Math.max(...kinder.map((m) => m.breite)),
        hoehe: kinder.reduce((s, m) => s + m.hoehe, 0) + ABSTAND_V * (kinder.length - 1),
      }
    }
    case 'gleichzeitig': {
      const kinder = knoten.kinder.map((k) => messen(k, quelle))
      const innen = kinder.reduce((s, m) => s + m.breite, 0) + ABSTAND_H * Math.max(0, kinder.length - 1)
      return {
        breite: Math.max(innen, KASTEN_B / 2),
        hoehe: MARKE_H + ABSTAND_V + Math.max(0, ...kinder.map((m) => m.hoehe)) + ABSTAND_V,
      }
    }
    case 'verzweigung': {
      const zweige = [0, 1].map((i) => zweigMass(knoten.kinder[i], quelle))
      const innen = zweige[0]!.breite + ABSTAND_H + zweige[1]!.breite
      // Die Woerter "ja"/"sonst" stehen neben den Rautenspitzen: ihr Platz
      // gehoert zum Mass der Verzweigung, nicht zu einem Sonderrand der Grafik.
      return {
        breite: Math.max(innen, RAUTE_B + 2 * ZWEIGWORT_B),
        hoehe: RAUTE_H + ABSTAND_V + Math.max(zweige[0]!.hoehe, zweige[1]!.hoehe) + ABSTAND_V,
      }
    }
  }
}

/**
 * Ein Zweig ist nie schmaler als ein Kasten -- auch ein fehlender oder
 * leerer. Sonst laege die Zweigmitte innerhalb der Raute, und der Arm liefe
 * in sie hinein statt aus ihrer Spitze heraus (vom Reviewer nachgerechnet:
 * (KASTEN_B + ABSTAND_H) / 2 muss groesser als RAUTE_B / 2 sein).
 */
function zweigMass(kind: Knoten | undefined, quelle: Layoutquelle): Mass {
  if (kind === undefined) return { breite: KASTEN_B, hoehe: 0 }
  const m = messen(kind, quelle)
  return { breite: Math.max(m.breite, KASTEN_B), hoehe: m.hoehe }
}

// ---------------------------------------------------------------------------
// Lage (von oben nach unten)
// ---------------------------------------------------------------------------

interface Anker {
  oben: { x: number; y: number }
  unten: { x: number; y: number }
}

class Sammler {
  kaesten: Stufenkasten[] = []
  rauten: Raute[] = []
  marken: Marke[] = []
  linien: Linie[] = []
  beschriftungen: Beschriftung[] = []
  stufenZahl = 0
  constructor(readonly quelle: Layoutquelle) {}

  linie(a: { x: number; y: number }, b: { x: number; y: number }, pfeil = false) {
    this.linien.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, pfeil })
  }
}

/** Legt den Knoten in den Streifen [x, x+breite) ab y; gibt seine Ankerpunkte zurueck. */
function legen(knoten: Knoten, x: number, y: number, breite: number, s: Sammler): Anker {
  const mitte = x + breite / 2
  switch (knoten.knotentyp) {
    case 'stufe': {
      const stufe = knoten.stufe
      const stempel = stufe === null ? [] : s.quelle.stempel(stufe.id)
      const hoehe = stufenhoehe(stempel)
      const kx = mitte - KASTEN_B / 2
      const titelVoll = stufe?.bezeichnung ?? '(leer)'
      // "Systemaktion" gehoert in den Text, bevor gekuerzt wird -- sonst laeuft
      // das nachtraeglich vorangestellte Wort aus dem Kasten.
      const angabenVoll =
        stufe === null ? '' : [stufe.stufentyp === 'systemaktion' && 'Systemaktion', s.quelle.angaben(stufe)].filter(Boolean).join(' · ')
      s.stufenZahl += 1
      s.kaesten.push({
        art: 'stufe',
        id: knoten.id,
        x: kx,
        y,
        breite: KASTEN_B,
        hoehe,
        titel: kuerzen(titelVoll, KASTEN_B - 20, ZEICHEN_PX.titel),
        titelVoll,
        angaben: kuerzen(angabenVoll, KASTEN_B - 20, ZEICHEN_PX.angaben),
        angabenVoll,
        stempel: stempel.slice(0, STEMPELZEILEN_MAX).map((z) => ({
          // 12 px fuer das Zeichen "▸ " davor, 70 fuer " · n Aktionen" oder
          // " · n Personen" dahinter.
          name: kuerzen(
            z.name,
            KASTEN_B - 32 - (z.aktionen !== null || (z.hinweis ?? null) !== null ? 70 : 0),
            ZEICHEN_PX.stempel,
          ),
          aktionen: z.aktionen,
          hinweis: z.hinweis ?? null,
          hinweisVoll: z.hinweisVoll ?? null,
        })),
        weitere: Math.max(0, stempel.length - STEMPELZEILEN_MAX),
        systemaktion: stufe?.stufentyp === 'systemaktion',
        pflicht: stufe?.pflicht ?? true,
      })
      return { oben: { x: mitte, y }, unten: { x: mitte, y: y + hoehe } }
    }
    case 'nacheinander': {
      if (knoten.kinder.length === 0) return { oben: { x: mitte, y }, unten: { x: mitte, y } }
      let cy = y
      let erster: Anker | null = null
      let voriger: Anker | null = null
      for (const kind of knoten.kinder) {
        const m = messen(kind, s.quelle)
        const anker = legen(kind, x, cy, breite, s)
        if (voriger !== null) s.linie(voriger.unten, anker.oben, true)
        erster ??= anker
        voriger = anker
        cy += m.hoehe + ABSTAND_V
      }
      return { oben: erster!.oben, unten: voriger!.unten }
    }
    case 'gleichzeitig': {
      const kinder = knoten.kinder.map((k) => ({ k, m: messen(k, s.quelle) }))
      const innen = kinder.reduce((a, { m }) => a + m.breite, 0) + ABSTAND_H * Math.max(0, kinder.length - 1)
      const maxH = Math.max(0, ...kinder.map(({ m }) => m.hoehe))
      const kopfY = y + MARKE_H
      const zweigY = kopfY + ABSTAND_V
      const fussY = zweigY + maxH + ABSTAND_V
      s.marken.push({ art: 'marke', id: knoten.id, cx: mitte, cy: y + MARKE_H / 2, text: 'gleichzeitig' })
      let cx = mitte - innen / 2
      const anker: Anker[] = []
      for (const { k, m } of kinder) {
        if (m.breite === 0) continue // leerer Behaelter: kein Zweig, keine Linie ins Leere
        anker.push(legen(k, cx, zweigY, m.breite, s))
        cx += m.breite + ABSTAND_H
      }
      if (anker.length === 0) {
        // Leerer Block: der Weg fuehrt gerade hindurch, die Kette reisst nicht.
        s.linie({ x: mitte, y: kopfY }, { x: mitte, y: fussY })
      } else {
        const links = Math.min(...anker.map((a) => a.oben.x))
        const rechts = Math.max(...anker.map((a) => a.oben.x))
        s.linie({ x: links, y: kopfY }, { x: rechts, y: kopfY })
        s.linie({ x: links, y: fussY }, { x: rechts, y: fussY })
        for (const a of anker) {
          s.linie({ x: a.oben.x, y: kopfY }, a.oben, true)
          s.linie(a.unten, { x: a.unten.x, y: fussY })
        }
      }
      return { oben: { x: mitte, y }, unten: { x: mitte, y: fussY } }
    }
    case 'verzweigung': {
      const zweige = [0, 1].map((i) => ({ k: knoten.kinder[i], m: zweigMass(knoten.kinder[i], s.quelle) }))
      const innen = zweige[0]!.m.breite + ABSTAND_H + zweige[1]!.m.breite
      const maxH = Math.max(zweige[0]!.m.hoehe, zweige[1]!.m.hoehe)
      const zweigY = y + RAUTE_H + ABSTAND_V
      const fussY = zweigY + maxH + ABSTAND_V
      const textVoll = bedingungBeschreiben(knoten.bedingung)
      s.rauten.push({
        art: 'raute',
        id: knoten.id,
        cx: mitte,
        cy: y + RAUTE_H / 2,
        breite: RAUTE_B,
        hoehe: RAUTE_H,
        // Die Bedingungszeile liegt 11 px unter der Mitte, wo die Raute nur noch
        // rund 100 px breit ist.
        text: kuerzen(textVoll, RAUTE_B - 80, ZEICHEN_PX.raute),
        textVoll,
      })
      let cx = mitte - innen / 2
      const wortJeZweig = ['ja', 'sonst'] as const
      const enden: Array<{ x: number; y: number }> = []
      zweige.forEach(({ k, m }, i) => {
        const zweigMitte = cx + m.breite / 2
        const start = { x: mitte + (i === 0 ? -RAUTE_B / 2 : RAUTE_B / 2), y: y + RAUTE_H / 2 }
        const ecke = { x: zweigMitte, y: start.y }
        s.linie(start, ecke)
        s.beschriftungen.push({
          x: i === 0 ? start.x - 6 : start.x + 6,
          y: start.y - 6,
          text: wortJeZweig[i],
          anker: i === 0 ? 'end' : 'start',
        })
        if (k !== undefined && m.hoehe > 0) {
          const a = legen(k, cx, zweigY, m.breite, s)
          s.linie(ecke, a.oben, true)
          s.linie(a.unten, { x: a.unten.x, y: fussY })
          enden.push({ x: a.unten.x, y: fussY })
        } else {
          // Leerer Zweig: der Weg fuehrt an der Raute vorbei geradeaus weiter.
          s.linie(ecke, { x: zweigMitte, y: fussY })
          enden.push({ x: zweigMitte, y: fussY })
        }
        cx += m.breite + ABSTAND_H
      })
      s.linie({ x: Math.min(...enden.map((e) => e.x)), y: fussY }, { x: Math.max(...enden.map((e) => e.x)), y: fussY })
      return { oben: { x: mitte, y }, unten: { x: mitte, y: fussY } }
    }
  }
}

// ---------------------------------------------------------------------------
// Zusammenfassung in Worten
// ---------------------------------------------------------------------------

function inWorten(knoten: Knoten): string {
  switch (knoten.knotentyp) {
    case 'stufe':
      return knoten.stufe?.bezeichnung ?? '(leer)'
    case 'nacheinander':
      return knoten.kinder.map(inWorten).filter((t) => t !== '').join('; danach ')
    case 'gleichzeitig':
      return `gleichzeitig: ${knoten.kinder.map(inWorten).filter((t) => t !== '').join(' und ')}`
    case 'verzweigung': {
      const ja = knoten.kinder[0] === undefined ? 'nichts' : inWorten(knoten.kinder[0]) || 'nichts'
      const sonst = knoten.kinder[1] === undefined ? 'nichts' : inWorten(knoten.kinder[1]) || 'nichts'
      return `wenn ${bedingungBeschreiben(knoten.bedingung)}, dann ${ja}, sonst ${sonst}`
    }
  }
}

// ---------------------------------------------------------------------------
// Einstieg
// ---------------------------------------------------------------------------

export function baumLayout(wurzel: Knoten | null, quelle: Layoutquelle): Layout {
  const s = new Sammler(quelle)
  if (wurzel === null) {
    return { breite: 0, hoehe: 0, kaesten: [], rauten: [], marken: [], linien: [], beschriftungen: [], zusammenfassung: 'Kein Workflow hinterlegt.', stufenZahl: 0 }
  }
  const m = messen(wurzel, quelle)
  legen(wurzel, RAND, RAND, m.breite, s)
  const breite = m.breite + 2 * RAND
  const hoehe = m.hoehe + 2 * RAND
  const worte = inWorten(wurzel)
  return {
    breite,
    hoehe,
    kaesten: s.kaesten,
    rauten: s.rauten,
    marken: s.marken,
    linien: s.linien,
    beschriftungen: s.beschriftungen,
    stufenZahl: s.stufenZahl,
    zusammenfassung:
      s.stufenZahl === 0
        ? 'Workflow ohne Stufen.'
        : `Workflow mit ${s.stufenZahl} ${s.stufenZahl === 1 ? 'Stufe' : 'Stufen'}. Zuerst ${worte}.`,
  }
}
