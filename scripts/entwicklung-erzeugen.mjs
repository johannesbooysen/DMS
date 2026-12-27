/**
 * Erzeugt docs/entwicklung.svg: die Entwicklung des Repositories als Grafik.
 *
 * Kennzahlen, Commits je Monat und die Phasen der Entwicklung -- alles aus
 * Git und dem Repository abgeleitet, nichts behauptet. Nur die **Namen** der
 * Phasen stehen hier von Hand (PHASEN), mit ihrem Beginn; welche Commits in
 * eine Phase fallen und wie viele, rechnet das Skript. Eine neue Phase wird
 * hier eingetragen, sonst zaehlt alles Neue zur letzten.
 *
 * Laeuft ueber den pre-commit-Hook vor jedem Commit und stellt die Grafik mit
 * in den Commit: Sie zeigt damit immer den Stand des vorigen Commits -- den
 * laufenden kann sie nicht kennen. Deshalb steht sie NICHT in der strengen
 * Aktualitaetspruefung von docs:check (die wuerde bei jedem Commit anschlagen),
 * und deshalb traegt sie als Stand das Datum des letzten Commits, nicht das
 * heutige.
 *
 *   npm run docs:entwicklung          # docs/entwicklung.svg
 *   npm run docs:entwicklung -- --png # dazu docs/entwicklung.png (Playwright)
 */

import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WURZEL = fileURLToPath(new URL('..', import.meta.url))

/** Die Phasen, von Hand benannt. `ab` ist der erste Tag; die letzte ist offen. */
const PHASEN = [
  { ab: '2026-08-26', titel: 'Fundament und Kern', farbe: '#534AB7',
    kurz: 'Schema mit RLS, Eingang, Workflow als Blockbaum, Rollen, Viewer, Postfächer, Erkennung, Kontierung, Zahlung, Archiv, Einsicht' },
  { ab: '2026-09-01', titel: 'Revisionssicherheit und Betrieb', farbe: '#534AB7',
    kurz: 'Layer, Export, Objektsperre, Verfahrensdokumentation, Sicherung mit Probe, Löschen, Notfallzugriff, Presets, Docker, CI, erste Browsertests' },
  { ab: '2026-09-10', titel: 'Oberfläche und Bedienbarkeit', farbe: '#0F6E56',
    kurz: 'Arbeitsplatz, Belegansicht, Stempel platzieren und verschieben, Suche mit Rang, Belegweg, Stilsystem, Dunkelmodus, Systemaktionen, Eskalation' },
  { ab: '2026-10-06', titel: 'Ablagen und RealesOS', farbe: '#993C1D',
    kurz: 'Leichte Datenbank, Schema dms, mehrere Ablagen mit Rechten und eigenem Ablauf, Schriftverkehr-Verteilung, Kundenrechnung' },
  { ab: '2026-11-15', titel: 'Dauerakte, Anbindung, Bereiche', farbe: '#993C1D',
    kurz: 'Dauerakte als Belegart, Marktabgleich, Funktionsbeurteilung, Adapter für Remas und RealesOS, Anmeldung über das Token des Wirts, Leckwege und Engine' },
]

const LEGENDE = [
  { farbe: '#534AB7', text: 'Kern und Nachweis' },
  { farbe: '#0F6E56', text: 'Oberfläche' },
  { farbe: '#993C1D', text: 'Fachliche Breite und Anbindung' },
]

const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

function git(...args) {
  return execFileSync('git', args, { cwd: WURZEL, encoding: 'utf8' }).trim()
}

async function dateienUnter(verzeichnis, endung) {
  const gefunden = []
  async function absteigen(pfad) {
    let eintraege
    try {
      eintraege = await readdir(pfad, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of eintraege) {
      const voll = join(pfad, e.name)
      if (e.isDirectory()) await absteigen(voll)
      else if (e.name.endsWith(endung)) gefunden.push(voll)
    }
  }
  await absteigen(join(WURZEL, verzeichnis))
  return gefunden
}

const datumDe = (iso) => {
  const [j, m, t] = iso.split('-')
  return `${t}.${m}.${j}`
}
const tagMonat = (iso) => {
  const [, m, t] = iso.split('-')
  return `${Number(t)}. ${MONATE[Number(m) - 1]}`
}
const zahl = (n) => n.toLocaleString('de-DE')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Zeilenumbruch fuer SVG-Text: grob 6,6 px je Zeichen bei 12 px. */
function umbrechen(text, maxZeichen) {
  const zeilen = []
  let zeile = ''
  for (const wort of text.split(' ')) {
    const probe = zeile === '' ? wort : `${zeile} ${wort}`
    if (probe.length > maxZeichen && zeile !== '') {
      zeilen.push(zeile)
      zeile = wort
    } else zeile = probe
  }
  if (zeile !== '') zeilen.push(zeile)
  return zeilen
}

export async function entwicklungErmitteln() {
  const commitDaten = git('log', '--reverse', '--date=short', '--format=%ad').split('\n').filter(Boolean)
  const stand = commitDaten[commitDaten.length - 1]

  const jeMonat = new Map()
  for (const d of commitDaten) {
    const monat = d.slice(0, 7)
    jeMonat.set(monat, (jeMonat.get(monat) ?? 0) + 1)
  }

  const phasen = PHASEN.map((p) => ({ ...p, commits: 0, von: null, bis: null }))
  for (const d of commitDaten) {
    let ziel = phasen[0]
    for (const p of phasen) if (p.ab <= d) ziel = p
    ziel.commits += 1
    ziel.von = ziel.von ?? d
    ziel.bis = d
  }

  const migrationen = (await dateienUnter('supabase/migrations', '.sql'))
    .filter((f) => !f.includes('00000000000000_'))
  // Tabellen aus den Migrationen; Policies nicht: Ein Teil entsteht in do-Bloecken
  // dynamisch und waere aus dem Text nicht zu zaehlen -- lieber eine Zahl weniger
  // als eine falsche.
  let tabellen = 0
  for (const f of migrationen) {
    const q = await readFile(f, 'utf8')
    tabellen += [...q.matchAll(/^create table (?:if not exists )?(?:dms\.|app\.)?\w+/gim)].length
    tabellen -= [...q.matchAll(/^drop table (?:if exists )?(?:dms\.|app\.)?\w+/gim)].length
  }

  const quelltext = [
    ...(await dateienUnter('src', '.ts')),
    ...(await dateienUnter('src', '.tsx')),
  ]
  let zeilen = 0
  for (const f of quelltext) zeilen += (await readFile(f, 'utf8')).split('\n').length

  const regeltests = (await dateienUnter('tests', '.test.ts')).length
  const browsertests = (await dateienUnter('e2e', '.spec.ts')).length
  const adrs = (await dateienUnter('docs/adr', '.md')).filter((f) => /[\\/]\d{4}-/.test(f)).length

  return {
    stand,
    commits: commitDaten.length,
    jeMonat: [...jeMonat.entries()].sort(([a], [b]) => a.localeCompare(b)),
    phasen,
    migrationen: migrationen.length,
    tabellen,
    quelltextDateien: quelltext.length,
    zeilen,
    regeltests,
    browsertests,
    adrs,
  }
}

export function entwicklungZeichnen(e) {
  const B = 800
  const RAND = 40
  const INNEN = B - 2 * RAND
  const teile = []
  let y = RAND

  teile.push(`<text x="${RAND}" y="${y + 18}" class="h1">Entwicklung des DMS</text>`)
  teile.push(`<text x="${B - RAND}" y="${y + 18}" class="ts" text-anchor="end">Stand ${datumDe(e.stand)} · aus dem Repository erzeugt</text>`)
  y += 46

  // Kennzahlen: sechs Kacheln in einer Reihe.
  const kacheln = [
    ['Commits', zahl(e.commits), `seit ${datumDe(e.phasen[0].von ?? e.stand)}`],
    ['Migrationen', zahl(e.migrationen), `${zahl(e.tabellen)} Tabellen`],
    ['Quelltext', zahl(e.zeilen), `Zeilen in ${zahl(e.quelltextDateien)} Dateien`],
    ['Tests', zahl(e.regeltests + e.browsertests), `${e.regeltests} Regel, ${e.browsertests} Browser`],
    ['Entscheidungen', zahl(e.adrs), 'ADRs unter docs/adr'],
  ]
  const kb = (INNEN - 12 * (kacheln.length - 1)) / kacheln.length
  kacheln.forEach(([titel, wert, unter], i) => {
    const x = RAND + i * (kb + 12)
    teile.push(`<rect x="${x}" y="${y}" width="${kb}" height="78" rx="8" fill="#F2F2F0"/>`)
    teile.push(`<text x="${x + 12}" y="${y + 20}" class="ts">${esc(titel)}</text>`)
    teile.push(`<text x="${x + 12}" y="${y + 48}" class="wert">${esc(wert)}</text>`)
    teile.push(`<text x="${x + 12}" y="${y + 66}" class="tm">${esc(unter)}</text>`)
  })
  y += 78 + 28

  // Commits je Monat als Saeulen.
  teile.push(`<text x="${RAND}" y="${y + 4}" class="ts">Commits je Monat</text>`)
  y += 16
  const plotH = 140
  const max = Math.max(...e.jeMonat.map(([, n]) => n), 1)
  const schritt = max > 100 ? 50 : max > 40 ? 20 : 10
  const oben = Math.ceil(max / schritt) * schritt
  const achseX = RAND + 36
  const plotB = INNEN - 36
  for (let w = 0; w <= oben; w += schritt) {
    const gy = y + plotH - (w / oben) * plotH
    teile.push(`<line x1="${achseX}" y1="${gy}" x2="${RAND + INNEN}" y2="${gy}" stroke="${w === 0 ? '#C2C2C2' : '#E7E7E7'}" stroke-width="1"/>`)
    teile.push(`<text x="${achseX - 8}" y="${gy + 4}" class="tm" text-anchor="end">${w}</text>`)
  }
  const spalte = plotB / e.jeMonat.length
  const balken = Math.min(36, spalte * 0.5)
  e.jeMonat.forEach(([monat, n], i) => {
    const cx = achseX + spalte * i + spalte / 2
    const h = (n / oben) * plotH
    const by = y + plotH - h
    teile.push(`<path d="M${cx - balken / 2} ${y + plotH} V${by + 4} a4 4 0 0 1 4 -4 h${balken - 8} a4 4 0 0 1 4 4 V${y + plotH} Z" fill="#257DE0"/>`)
    teile.push(`<text x="${cx}" y="${by - 6}" class="ts" text-anchor="middle">${n}</text>`)
    const [j, m] = monat.split('-')
    teile.push(`<text x="${cx}" y="${y + plotH + 16}" class="tm" text-anchor="middle">${MONATE[Number(m) - 1]} ${j.slice(2)}</text>`)
  })
  y += plotH + 44

  // Phasen als senkrechte Zeitleiste.
  teile.push(`<text x="${RAND}" y="${y + 4}" class="ts">Phasen</text>`)
  y += 20
  const linieX = RAND + 8
  const textX = RAND + 30
  const phasenStart = y
  for (const p of e.phasen) {
    if (p.commits === 0) continue
    const zeitraum = p.von === p.bis
      ? `${tagMonat(p.von)} ${p.von.slice(0, 4)}`
      : `${tagMonat(p.von)} bis ${tagMonat(p.bis)} ${p.bis.slice(0, 4)}`
    teile.push(`<circle cx="${linieX}" cy="${y + 8}" r="5" fill="${p.farbe}"/>`)
    teile.push(`<text x="${textX}" y="${y + 6}" class="tm">${esc(zeitraum)} · ${p.commits} Commits</text>`)
    teile.push(`<text x="${textX}" y="${y + 26}" class="th">${esc(p.titel)}</text>`)
    let zy = y + 44
    for (const zeile of umbrechen(p.kurz, 105)) {
      teile.push(`<text x="${textX}" y="${zy}" class="ts">${esc(zeile)}</text>`)
      zy += 16
    }
    y = zy + 10
  }
  teile.unshift(`<line x1="${linieX}" y1="${phasenStart + 8}" x2="${linieX}" y2="${y - 18}" stroke="#C2C2C2" stroke-width="1"/>`)

  // Legende.
  let lx = RAND
  for (const l of LEGENDE) {
    teile.push(`<rect x="${lx}" y="${y}" width="10" height="10" rx="2" fill="${l.farbe}"/>`)
    teile.push(`<text x="${lx + 16}" y="${y + 9}" class="tm">${esc(l.text)}</text>`)
    lx += 16 + l.text.length * 6.4 + 24
  }
  y += 10 + RAND

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${Math.round(y)}" viewBox="0 0 ${B} ${Math.round(y)}" role="img" aria-labelledby="titel beschreibung">
<title id="titel">Entwicklung des DMS, Stand ${datumDe(e.stand)}</title>
<desc id="beschreibung">${e.commits} Commits seit ${datumDe(e.phasen[0].von ?? e.stand)}, ${e.migrationen} Migrationen, ${e.phasen.filter((p) => p.commits > 0).length} Phasen.</desc>
<style>
  text { font-family: "Segoe UI", -apple-system, "Helvetica Neue", Arial, sans-serif; fill: #1A1A1A; }
  .h1 { font-size: 20px; font-weight: 500; }
  .th { font-size: 14px; font-weight: 500; }
  .ts { font-size: 12px; fill: #5E5E5E; }
  .tm { font-size: 11px; fill: #878787; }
  .wert { font-size: 22px; font-weight: 500; }
</style>
<rect width="${B}" height="${Math.round(y)}" fill="#FFFFFF"/>
${teile.join('\n')}
</svg>
`
}

export async function entwicklungErzeugen() {
  return entwicklungZeichnen(await entwicklungErmitteln())
}

async function alsPng(svgPfad, pngPfad) {
  let chromium
  try {
    ;({ chromium } = await import('playwright'))
  } catch {
    console.error('PNG uebersprungen: Playwright ist nicht installiert.')
    return false
  }
  const browser = await chromium.launch()
  try {
    const seite = await browser.newPage({ deviceScaleFactor: 2 })
    await seite.goto(`file:///${svgPfad.split('\\').join('/')}`)
    const svg = seite.locator('svg')
    await svg.screenshot({ path: pngPfad })
  } finally {
    await browser.close()
  }
  return true
}

const direktAufgerufen = process.argv[1] !== undefined
  && fileURLToPath(import.meta.url) === (await import('node:path')).resolve(process.argv[1])

if (direktAufgerufen) {
  const svgPfad = join(WURZEL, 'docs', 'entwicklung.svg')
  await writeFile(svgPfad, await entwicklungErzeugen())
  console.log('docs/entwicklung.svg geschrieben')
  if (process.argv.includes('--png')) {
    if (await alsPng(svgPfad, join(WURZEL, 'docs', 'entwicklung.png'))) console.log('docs/entwicklung.png geschrieben')
  }
}
