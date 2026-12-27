/**
 * Layout des Blockbaums fuer die Lesegrafik -- rein, ohne Datenbank.
 *
 * Die Baeume werden hier gebaut, wie `baumLaden` sie liefern wuerde; die
 * Zusicherungen gelten der Geometrie: nichts ueberlappt, eine Gabel steht
 * mittig ueber ihren Zweigen, die Reihenfolge der Kinder ist die Reihenfolge
 * im Bild, und die Breite waechst mit der Parallelitaet, nicht mit der Laenge.
 */

import { describe, expect, it } from 'vitest'
import type { Knoten, Knotentyp, Stufe } from '../src/workflow/baum'
import {
  ABSTAND_H,
  baumLayout,
  bedingungBeschreiben,
  KASTEN_B,
  RAUTE_B,
  type Layout,
  type Layoutquelle,
} from '../src/workflow/baumlayout'

let zaehler = 0

function stufe(bezeichnung: string, teil: Partial<Stufe> = {}): Knoten {
  const id = `s${++zaehler}`
  const s: Stufe = {
    id,
    bezeichnung,
    stufentyp: 'freigabe',
    pflicht: true,
    betragVon: null,
    betragBis: null,
    zustaendigkeitTyp: 'objektverantwortlich',
    zustaendigkeitRef: null,
    slaStunden: 48,
    vierAugenPflicht: false,
    systemaktion: null,
    eskalationNachStunden: null,
    eskalationAn: null,
    eskalationAnRolle: null,
    faelligAus: 'frist',
    ...teil,
  }
  return { id: `k${id}`, knotentyp: 'stufe', reihenfolge: 0, bedingung: null, stufe: s, kinder: [], eltern: null }
}

function block(knotentyp: Exclude<Knotentyp, 'stufe'>, kinder: Knoten[], bedingung: Knoten['bedingung'] = null): Knoten {
  const k: Knoten = { id: `b${++zaehler}`, knotentyp, reihenfolge: 0, bedingung, stufe: null, kinder, eltern: null }
  kinder.forEach((kind, i) => {
    kind.eltern = k
    kind.reihenfolge = i
  })
  return k
}

const QUELLE: Layoutquelle = {
  angaben: (s) => `${s.zustaendigkeitTyp} · ${s.pflicht ? 'Pflicht' : 'freiwillig'}`,
  stempel: (id) => (id === 'sVIELE' ? ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, aktionen: null })) : [{ name: 'Freigegeben', aktionen: null }]),
}

interface Rechteck { name: string; x: number; y: number; breite: number; hoehe: number }

/** Alles, was Flaeche hat: Kaesten, Rauten (als umschliessendes Rechteck) und Marken. */
function rechtecke(l: Layout): Rechteck[] {
  return [
    ...l.kaesten.map((k) => ({ name: k.titelVoll, x: k.x, y: k.y, breite: k.breite, hoehe: k.hoehe })),
    ...l.rauten.map((r) => ({ name: `Raute ${r.textVoll}`, x: r.cx - r.breite / 2, y: r.cy - r.hoehe / 2, breite: r.breite, hoehe: r.hoehe })),
    ...l.marken.map((m) => ({ name: `Marke ${m.text}`, x: m.cx - 46, y: m.cy - 10, breite: 92, hoehe: 20 })),
  ]
}

function ueberlappen(a: Rechteck, b: Rechteck): boolean {
  return a.x < b.x + b.breite && b.x < a.x + a.breite && a.y < b.y + b.hoehe && b.y < a.y + a.hoehe
}

function kasten(layout: Layout, titel: string) {
  const k = layout.kaesten.find((k) => k.titelVoll === titel)
  if (k === undefined) throw new Error(`Kasten ${titel} fehlt`)
  return k
}

describe('Layout des Blockbaums', () => {
  it('ein leeres Gleichzeitig reisst die Kette nicht -- der Weg fuehrt hindurch', () => {
    const l = baumLayout(block('nacheinander', [stufe('Vor'), block('gleichzeitig', []), stufe('Nach')]), QUELLE)
    expect(l.kaesten).toHaveLength(2)
    expect(l.marken).toHaveLength(1)
    // Senkrechte durch den leeren Block, von seinem Kopf bis zu seinem Fuss.
    const marke = l.marken[0]!
    const durchgang = l.linien.find((li) => li.x1 === marke.cx && li.x2 === marke.cx && li.y1 > marke.cy && li.y2 - li.y1 > 40)
    expect(durchgang).toBeDefined()
  })

  it('ein leerer Baum ergibt eine leere Grafik ohne Fehler', () => {
    const leer = baumLayout(null, QUELLE)
    expect(leer.kaesten).toHaveLength(0)
    expect(leer.zusammenfassung).toBe('Kein Workflow hinterlegt.')
    const ohneStufen = baumLayout(block('nacheinander', []), QUELLE)
    expect(ohneStufen.stufenZahl).toBe(0)
    expect(ohneStufen.breite).toBeGreaterThan(0)
  })

  it('die Teile eines Nacheinander stehen in ihrer Reihenfolge von oben nach unten', () => {
    const l = baumLayout(block('nacheinander', [stufe('Sachlich'), stufe('Rechnerisch'), stufe('Kontierung')]), QUELLE)
    const [a, b, c] = ['Sachlich', 'Rechnerisch', 'Kontierung'].map((t) => kasten(l, t))
    expect(a!.y + a!.hoehe).toBeLessThan(b!.y)
    expect(b!.y + b!.hoehe).toBeLessThan(c!.y)
    expect(a!.x).toBe(b!.x)
    // Verbindungen mit Pfeil zwischen aufeinanderfolgenden Stufen.
    expect(l.linien.filter((x) => x.pfeil)).toHaveLength(2)
  })

  it('die Breite eines Nacheinander ist die seines breitesten Teils', () => {
    const kette = baumLayout(block('nacheinander', [stufe('A'), stufe('B'), stufe('C'), stufe('D')]), QUELLE)
    const einzeln = baumLayout(stufe('A'), QUELLE)
    expect(kette.breite).toBe(einzeln.breite)
  })

  it('die Zweige eines Gleichzeitig stehen in ihrer Reihenfolge von links nach rechts', () => {
    const l = baumLayout(block('gleichzeitig', [stufe('Technik'), stufe('Kaufmann'), stufe('GL')]), QUELLE)
    const [a, b, c] = ['Technik', 'Kaufmann', 'GL'].map((t) => kasten(l, t))
    expect(a!.x + a!.breite).toBeLessThanOrEqual(b!.x)
    expect(b!.x + b!.breite).toBeLessThanOrEqual(c!.x)
    expect(a!.y).toBe(b!.y)
    expect(l.marken.map((m) => m.text)).toEqual(['gleichzeitig'])
  })

  it('die Breite eines Gleichzeitig ist die Summe seiner Zweige plus Abstaende', () => {
    const drei = baumLayout(block('gleichzeitig', [stufe('A'), stufe('B'), stufe('C')]), QUELLE)
    const eins = baumLayout(stufe('A'), QUELLE)
    expect(drei.breite - eins.breite).toBe(2 * KASTEN_B + 2 * ABSTAND_H)
  })

  it('eine Gabel steht waagerecht mittig ueber ihren Zweigen', () => {
    const l = baumLayout(block('nacheinander', [stufe('Vorher'), block('gleichzeitig', [stufe('Links'), stufe('Rechts')]), stufe('Nachher')]), QUELLE)
    const links = kasten(l, 'Links')
    const rechts = kasten(l, 'Rechts')
    const vorher = kasten(l, 'Vorher')
    const mitteZweige = (links.x + rechts.x + rechts.breite) / 2
    const mitteVorher = vorher.x + vorher.breite / 2
    expect(Math.abs(mitteZweige - mitteVorher)).toBeLessThan(0.5)
    expect(l.marken[0]!.cx).toBeCloseTo(mitteVorher, 5)
  })

  it('keine zwei Kaesten ueberlappen sich', () => {
    const baum = block('nacheinander', [
      stufe('Eingang'),
      block('verzweigung', [block('gleichzeitig', [stufe('GL'), block('nacheinander', [stufe('Kenntnis'), stufe('Antwort')])]), stufe('Kenntnis einfach')], { feld: 'wichtig', op: '=', wert: true }),
      block('gleichzeitig', [stufe('A'), stufe('B'), stufe('C')]),
      stufe('Erledigt'),
    ])
    const l = baumLayout(baum, QUELLE)
    expect(l.kaesten).toHaveLength(9)
    const alle = rechtecke(l)
    expect(alle.length).toBe(9 + 1 + 2)
    for (const a of alle) for (const b of alle) if (a !== b) expect(ueberlappen(a, b), `${a.name} / ${b.name}`).toBe(false)
  })

  it('ein Wenn/Sonst beschriftet seine Zweige mit ja und sonst und zeigt die Bedingung', () => {
    const l = baumLayout(block('verzweigung', [stufe('GL informieren'), stufe('Weiter')], { feld: 'brutto', op: '>', wert: 5000 }), QUELLE)
    expect(l.rauten).toHaveLength(1)
    expect(l.rauten[0]!.textVoll).toBe('Rechnungsbetrag brutto über 5000')
    expect(l.beschriftungen.map((b) => b.text).sort()).toEqual(['ja', 'sonst'])
    const ja = kasten(l, 'GL informieren')
    const sonst = kasten(l, 'Weiter')
    expect(ja.x).toBeLessThan(sonst.x)
    // Ohne Sonst-Zweig fuehrt der Weg geradeaus weiter, ohne Kasten und ohne Fehler.
    const halb = baumLayout(block('verzweigung', [stufe('Nur ja')], { feld: 'wichtig', op: '=', wert: true }), QUELLE)
    expect(halb.kaesten).toHaveLength(1)
    expect(halb.zusammenfassung).toContain('sonst nichts')
    // Die Arme beginnen an den Rautenspitzen und laufen nach aussen -- nie zurueck unter die Raute.
    const raute = halb.rauten[0]!
    const linkerArm = halb.linien.find((li) => li.y1 === raute.cy && li.x1 === raute.cx - RAUTE_B / 2)
    const rechterArm = halb.linien.find((li) => li.y1 === raute.cy && li.x1 === raute.cx + RAUTE_B / 2)
    expect(linkerArm?.x2).toBeLessThan(raute.cx - RAUTE_B / 2)
    expect(rechterArm?.x2).toBeGreaterThan(raute.cx + RAUTE_B / 2)
    // Ein leerer Behaelter als Zweig heisst in Worten "nichts", nicht "".
    const leer = baumLayout(block('verzweigung', [block('nacheinander', []), stufe('Sonst')], { feld: 'wichtig', op: '=', wert: true }), QUELLE)
    expect(leer.zusammenfassung).toContain('dann nichts, sonst Sonst')
  })

  it('die viewBox umschliesst alle Kaesten und Linien', () => {
    const l = baumLayout(block('nacheinander', [block('gleichzeitig', [stufe('A'), stufe('B')]), block('verzweigung', [stufe('C'), stufe('D')], { feld: 'wichtig', op: '=', wert: true })]), QUELLE)
    for (const k of rechtecke(l)) {
      expect(k.x, k.name).toBeGreaterThanOrEqual(0)
      expect(k.y, k.name).toBeGreaterThanOrEqual(0)
      expect(k.x + k.breite, k.name).toBeLessThanOrEqual(l.breite)
      expect(k.y + k.hoehe, k.name).toBeLessThanOrEqual(l.hoehe)
    }
    for (const b of l.beschriftungen) {
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x).toBeLessThanOrEqual(l.breite)
    }
    for (const li of l.linien) for (const [x, y] of [[li.x1, li.y1], [li.x2, li.y2]] as const) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(l.breite)
      expect(y).toBeLessThanOrEqual(l.hoehe)
    }
  })

  it('ein langer Name wird mit Ellipse gekuerzt, der volle Text steht im Titel', () => {
    const lang = 'Freigabe durch die Geschaeftsleitung bei Betraegen ueber fuenftausend Euro'
    const l = baumLayout(stufe(lang), QUELLE)
    const k = l.kaesten[0]!
    expect(k.titel.endsWith('…')).toBe(true)
    expect(k.titel.length).toBeLessThan(lang.length)
    expect(k.titelVoll).toBe(lang)
  })

  it('ein Hinweis hinter dem Stempel (wer ihn setzen koennte) bekommt Platz, der Name wird dafuer gekuerzt', () => {
    const name = 'Zur Zahlung uebergeben mit sehr langem Namen'
    const ohne = baumLayout(stufe('A'), { ...QUELLE, stempel: () => [{ name, aktionen: null }] })
    const mit = baumLayout(stufe('A'), {
      ...QUELLE,
      stempel: () => [{ name, aktionen: null, hinweis: '2 Personen', hinweisVoll: 'Anna Ahrens, Bernd Bruns' }],
    })
    const zo = ohne.kaesten[0]!.stempel[0]!
    const zm = mit.kaesten[0]!.stempel[0]!
    expect(zm.hinweis).toBe('2 Personen')
    expect(zm.hinweisVoll).toBe('Anna Ahrens, Bernd Bruns')
    expect(zm.name.length).toBeLessThan(zo.name.length)
    expect(zo.hinweis).toBeNull()
  })

  it('mehr als vier Stempel werden zu vier Zeilen und einem "+n weitere"', () => {
    const k = stufe('Viele', { id: 'sVIELE' })
    const l = baumLayout(k, QUELLE)
    expect(l.kaesten[0]!.stempel).toHaveLength(4)
    expect(l.kaesten[0]!.weitere).toBe(2)
  })

  it('der Workflow Schriftverkehr mit GL-Zweig passt in 1280 Pixel Breite', () => {
    // Nachgebaut nach dem Seed (Verzweigung wichtig = true, darin ein
    // Gleichzeitig mit Kenntnisnahme und Kenntnisstufe der GL).
    const baum = block('nacheinander', [
      block('verzweigung', [block('gleichzeitig', [stufe('Zur Kenntnis genommen'), stufe('Kenntnis GL')]), stufe('Zur Kenntnis genommen')], { feld: 'wichtig', op: '=', wert: true }),
      stufe('Erledigt'),
    ])
    const l = baumLayout(baum, QUELLE)
    // Die Spalte des Editors ist bei 1280 px rund 720 px breit.
    expect(l.breite).toBeLessThanOrEqual(720)
    expect(l.zusammenfassung).toBe(
      'Workflow mit 4 Stufen. Zuerst wenn Wichtig (Geschäftsleitung informieren), dann gleichzeitig: Zur Kenntnis genommen und Kenntnis GL, sonst Zur Kenntnis genommen; danach Erledigt.',
    )
  })

  it('eine Bedingung wird in Worten beschrieben', () => {
    expect(bedingungBeschreiben({ und: [{ feld: 'brutto', op: '>=', wert: 1000 }, { feld: 'belegart', op: 'in', wert: ['rechnung', 'gutschrift'] }] })).toBe(
      'Rechnungsbetrag brutto mindestens 1000 und Belegart in rechnung, gutschrift',
    )
    expect(bedingungBeschreiben({ nicht: { feld: 'wichtig', op: '=', wert: true } })).toBe('nicht (Wichtig (Geschäftsleitung informieren))')
    expect(bedingungBeschreiben({ und: [{ feld: 'wichtig', op: '=', wert: true }, { oder: [{ feld: 'brutto', op: '>', wert: 1 }, { feld: 'netto', op: '>', wert: 1 }] }] })).toBe(
      'Wichtig (Geschäftsleitung informieren) und (Rechnungsbetrag brutto über 1 oder Rechnungsbetrag netto über 1)',
    )
    expect(bedingungBeschreiben({ feld: 'wichtig', op: '=', wert: false })).toBe('nicht Wichtig (Geschäftsleitung informieren)')
    expect(bedingungBeschreiben(null)).toBe('ohne Bedingung')
  })
})
