/**
 * Erzeugt docs/ablagestruktur.svg: die Ablagen eines Hauses als Grafik.
 *
 * Gelesen wird aus der Datenbank (DATABASE_URL, sonst die oertliche auf
 * 15322), als Eigentuemer und ohne Sitzung -- es ist eine Bestandsaufnahme
 * der Konfiguration, kein Belegzugriff: je Mandant die Ablagen mit ihren
 * Belegarten, der aktive Ablauf je Belegart (Ablage vor Hausstandard, wie
 * `ablaufWaehlen`), die Zahl der Belege und die Rollen, deren Sicht auf
 * Ablagen eingeschraenkt ist. Belegdaten stehen nicht darin, nur Zaehlwerte.
 *
 * Nicht im Commit-Hook: Das Skript braucht eine laufende Datenbank, und die
 * Grafik beschreibt Stammdaten, nicht das Repository. Neu erzeugen, wenn
 * sich Ablagen oder Ablaeufe aendern:
 *
 *   npm run docs:ablagen           # docs/ablagestruktur.svg
 *   npm run docs:ablagen -- --png  # dazu docs/ablagestruktur.png (Playwright)
 */

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const WURZEL = fileURLToPath(new URL('..', import.meta.url))
const VERBINDUNG = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@127.0.0.1:15322/postgres'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const BELEGART_NAME = {
  rechnung: 'Rechnung', gutschrift: 'Gutschrift', mahnung: 'Mahnung', kundenrechnung: 'Kundenrechnung',
  schriftverkehr: 'Schriftverkehr', sonstiges: 'Sonstiges', dauerakte: 'Dauerakte',
}
const belegartName = (b) => BELEGART_NAME[b] ?? b

export async function ablagestrukturErmitteln() {
  const c = new pg.Client({ connectionString: VERBINDUNG, options: '-c search_path=dms,public' })
  await c.connect()
  try {
    const { rows: mandanten } = await c.query('select id, name from mandant order by name')
    const ergebnis = []
    for (const m of mandanten) {
      const { rows: ablagen } = await c.query(
        `select a.id, a.name, a.kurzcode, a.belegarten, a.ist_standard, a.aktiv,
                (select count(*)::int from dokument d where d.ablage_id = a.id) as belege
           from ablage a where a.mandant_id = $1 and a.aktiv
          order by a.sortierung, a.name`,
        [m.id],
      )
      const { rows: ablaeufe } = await c.query(
        `select p.ablage_id, p.belegart,
                (select count(*)::int from prozessstufe s where s.definition_id = p.id) as stufen,
                (select s.bezeichnung from prozessstufe s where s.definition_id = p.id order by s.reihenfolge desc limit 1) as letzte
           from prozessdefinition p where p.mandant_id = $1 and p.status = 'aktiv'`,
        [m.id],
      )
      const { rows: rollen } = await c.query(
        `select r.name,
                bool_or(rr.aktion = 'ansehen' and rr.ablage_id is null) as alle_sehen,
                array_remove(array_agg(distinct a.kurzcode) filter (where rr.aktion = 'ansehen' and rr.ablage_id is not null), null) as nur
           from rolle r
           left join rolle_recht rr on rr.rolle_id = r.id and rr.aktion in ('ansehen')
           left join ablage a on a.id = rr.ablage_id
          where r.mandant_id = $1 and r.aktiv
          group by r.id, r.name order by r.name`,
        [m.id],
      )
      const ablaufFuer = (ablageId, belegart) =>
        ablaeufe.find((p) => p.ablage_id === ablageId && p.belegart === belegart)
        ?? ablaeufe.find((p) => p.ablage_id === null && p.belegart === belegart)
        ?? null
      ergebnis.push({
        name: m.name,
        ablagen: ablagen.map((a) => ({
          ...a,
          ablaeufe: a.belegarten.map((b) => ({ belegart: b, ablauf: ablaufFuer(a.id, b) })),
        })),
        rollen: rollen.map((r) => ({
          name: r.name,
          sicht: r.alle_sehen ? 'alle' : r.nur.length > 0 ? r.nur.join(', ') : 'alle (Rueckfall)',
          eigen: ablaeufe.some((p) => p.ablage_id !== null),
        })),
        eigeneAblaeufe: ablaeufe.filter((p) => p.ablage_id !== null).length,
      })
    }
    return ergebnis
  } finally {
    await c.end()
  }
}

/** Zeilenumbruch, grob 6,6 px je Zeichen bei 12 px. */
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

export function ablagestrukturZeichnen(mandanten) {
  const B = 800
  const RAND = 40
  const teile = []
  let y = RAND

  teile.push(`<text x="${RAND}" y="${y + 18}" class="h1">Ablagestruktur</text>`)
  teile.push(`<text x="${B - RAND}" y="${y + 18}" class="ts" text-anchor="end">aus der Datenbank erzeugt · Zaehlwerte, keine Belegdaten</text>`)
  y += 46

  for (const m of mandanten) {
    const containerOben = y
    const innenX = RAND + 20
    const innenB = B - 2 * RAND - 40
    const spalten = 2
    const kb = (innenB - 12 * (spalten - 1)) / spalten
    const kh = 96
    let ky = y + 58
    m.ablagen.forEach((a, i) => {
      const x = innenX + (i % spalten) * (kb + 12)
      if (i > 0 && i % spalten === 0) ky += kh + 12
      const liegt = a.belegarten.every((b) => b === 'dauerakte')
      const fill = liegt ? '#FAECE7' : '#E1F5EE'
      const rand = liegt ? '#993C1D' : '#0F6E56'
      const titel = liegt ? '#4A1B0C' : '#04342C'
      const sub = liegt ? '#993C1D' : '#0F6E56'
      teile.push(`<rect x="${x}" y="${ky}" width="${kb}" height="${kh}" rx="12" fill="${fill}" stroke="${rand}" stroke-width="0.5"/>`)
      teile.push(`<text x="${x + 12}" y="${ky + 22}" class="th" fill="${titel}">${esc(a.name)}${a.ist_standard ? ' · Standard' : ''}</text>`)
      teile.push(`<text x="${x + 12}" y="${ky + 42}" class="ts" fill="${sub}">${esc(a.belegarten.map(belegartName).join(', '))}</text>`)
      const laufText = a.ablaeufe
        .map(({ belegart, ablauf }) => ablauf === null
          ? `${belegartName(belegart)}: kein Workflow`
          : `${belegartName(belegart)}: ${ablauf.stufen} ${ablauf.stufen === 1 ? 'Stufe' : 'Stufen'} bis ${ablauf.letzte}`)
        .join(' · ')
      const zeilen = umbrechen(laufText, Math.floor((kb - 24) / 6.6))
      teile.push(`<text x="${x + 12}" y="${ky + 60}" class="tm" fill="${sub}">${esc(zeilen[0] ?? '')}</text>`)
      if (zeilen.length > 1) teile.push(`<text x="${x + 12}" y="${ky + 74}" class="tm" fill="${sub}">${esc(zeilen[1])}${zeilen.length > 2 ? ' …' : ''}</text>`)
      teile.push(`<text x="${x + kb - 12}" y="${ky + 88}" class="tm" fill="${sub}" text-anchor="end">${a.belege} ${a.belege === 1 ? 'Beleg' : 'Belege'}</text>`)
    })
    const kachelnUnten = ky + kh
    let ry = kachelnUnten + 24
    teile.push(`<text x="${innenX}" y="${ry}" class="ts">Sicht je Rolle (ansehen): ${m.rollen.length === 0 ? 'keine Rollen angelegt' : esc(m.rollen.map((r) => `${r.name} → ${r.sicht}`).join(' · '))}</text>`)
    ry += 18
    teile.push(`<text x="${innenX}" y="${ry}" class="ts">Eigene Workflows je Ablage: ${m.eigeneAblaeufe === 0 ? 'keine, alle Belegarten laufen im Hausstandard' : m.eigeneAblaeufe}</text>`)
    const containerUnten = ry + 20
    teile.unshift(`<rect x="${RAND}" y="${containerOben}" width="${B - 2 * RAND}" height="${containerUnten - containerOben}" rx="16" fill="#F7F7F5" stroke="#B3B3B3" stroke-width="0.5"/>`)
    teile.push(`<text x="${innenX}" y="${containerOben + 26}" class="th">${esc(m.name)}</text>`)
    teile.push(`<text x="${innenX}" y="${containerOben + 44}" class="ts">${m.ablagen.length} Ablagen · wer einen Beleg sieht, entscheiden Objekt und Ablage gemeinsam</text>`)
    y = containerUnten + 24
  }

  // Legende und die drei Regeln, die an der Ablage haengen.
  teile.push(`<rect x="${RAND}" y="${y}" width="10" height="10" rx="2" fill="#E1F5EE" stroke="#0F6E56" stroke-width="0.5"/>`)
  teile.push(`<text x="${RAND + 16}" y="${y + 9}" class="tm">Belege laufen durch Pruefstufen</text>`)
  teile.push(`<rect x="${RAND + 230}" y="${y}" width="10" height="10" rx="2" fill="#FAECE7" stroke="#993C1D" stroke-width="0.5"/>`)
  teile.push(`<text x="${RAND + 246}" y="${y + 9}" class="tm">Akte wird abgelegt und ist fest</text>`)
  y += 30
  for (const zeile of [
    'Ein Beleg hat genau eine Ablage: aus der Belegart beim Eingang (Trigger dms.ablage_fuer) oder von Hand gewaehlt.',
    'Rechte je Ablage sind Zeilen in rolle_recht (ansehen, bearbeiten); ohne ansehen-Zeile sieht eine Rolle alle Ablagen.',
    'Der Workflow haengt an Ablage und Belegart, Ablage vor Kategorie; Nebentabellen fragen den Beleg (Migration 20261227100000).',
  ]) {
    teile.push(`<text x="${RAND}" y="${y}" class="ts">${esc(zeile)}</text>`)
    y += 17
  }
  y += RAND - 17

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${B}" height="${Math.round(y)}" viewBox="0 0 ${B} ${Math.round(y)}" role="img" aria-labelledby="titel beschreibung">
<title id="titel">Ablagestruktur des DMS</title>
<desc id="beschreibung">${mandanten.map((m) => `${m.name}: ${m.ablagen.map((a) => a.name).join(', ')}`).join('; ')}.</desc>
<style>
  text { font-family: "Segoe UI", -apple-system, "Helvetica Neue", Arial, sans-serif; fill: #1A1A1A; }
  .h1 { font-size: 20px; font-weight: 500; }
  .th { font-size: 14px; font-weight: 500; }
  .ts { font-size: 12px; fill: #5E5E5E; }
  .tm { font-size: 11px; fill: #878787; }
</style>
<rect width="${B}" height="${Math.round(y)}" fill="#FFFFFF"/>
${teile.join('\n')}
</svg>
`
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
    await seite.locator('svg').screenshot({ path: pngPfad })
  } finally {
    await browser.close()
  }
  return true
}

const direktAufgerufen = process.argv[1] !== undefined
  && fileURLToPath(import.meta.url) === (await import('node:path')).resolve(process.argv[1])

if (direktAufgerufen) {
  const svgPfad = join(WURZEL, 'docs', 'ablagestruktur.svg')
  await writeFile(svgPfad, ablagestrukturZeichnen(await ablagestrukturErmitteln()))
  console.log('docs/ablagestruktur.svg geschrieben')
  if (process.argv.includes('--png')) {
    if (await alsPng(svgPfad, join(WURZEL, 'docs', 'ablagestruktur.png'))) console.log('docs/ablagestruktur.png geschrieben')
  }
}
