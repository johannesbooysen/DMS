/**
 * Posteingang: der Weg über zwei Prozesse.
 *
 * Ein hochgeladener Beleg geht durch die Anwendung in die Warteschlange, von
 * dort in den **Worker** und über ihn zurück in die Anwendung. Das ist die
 * einzige Kette im System, die den Prozess wechselt — und die einzige, die
 * sich nur so prüfen lässt: Ein Unit-Test ruft `aufbereiten` direkt auf und
 * überspringt damit genau die Stelle, an der es hakt.
 *
 * **Ohne Extraktion.** Der Testlauf setzt `DMS_EXTRAKTION` nicht, also bleiben
 * Kreditor und Rechnungsnummer leer — der Beleg heißt in der Liste „Ohne
 * Kreditor". Das ist die Voreinstellung des Systems und keine Panne: Ohne
 * Bestellung wird nicht geraten. Gefunden wird der Beleg deshalb über seinen
 * **Seitentext**, und genau der ist auch das, was der Worker beigesteuert hat.
 */

import { expect, test } from '@playwright/test'
import { pdfBauen } from '../tests/hilfe/pdf-bauen'
import { zipBauen } from '../tests/hilfe/zip-bauen'
import { anmelden, BENUTZER, navigiere } from './anmeldung'

/** Ein Wort, das in keinem Seed-Beleg vorkommt. */
const KENNWORT = 'Dachrinnenreinigung'

/**
 * Der Worker holt seine Aufträge im Takt ab. Das dauert länger als die
 * dreißig Sekunden, die Playwright einem Test von Haus aus gibt.
 */
test.setTimeout(120_000)

/** Sucht so lange erneut, bis der Worker den Seitentext geschrieben hat. */
async function sucheBisTreffer(
  seite: import('@playwright/test').Page,
  wort: string,
): Promise<void> {
  await navigiere(seite, 'Belege')
  await seite.getByLabel('Suchbegriff').fill(wort)

  // Kein festes Warten: auf einem langsamen Rechner zu kurz, auf einem
  // schnellen Zeitverschwendung.
  await expect(async () => {
    await seite.getByRole('button', { name: 'Suchen' }).click()
    await expect(seite.getByText(new RegExp(wort)).first()).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 90_000 })
}

test('Ein hochgeladener Beleg wird vom Worker aufbereitet', async ({ page }) => {
  const pdf = await pdfBauen([
    {
      zeilen: [
        'Bedachungen Nord GmbH, Ziegelweg 7, 00000 Musterstadt',
        'Rechnung RE-2026-0777 vom 01.09.2026',
        `${KENNWORT} Objekt 42, Leistungszeitraum August 2026`,
        'Netto 420,17 EUR zuzueglich 19 Prozent Umsatzsteuer',
      ],
    },
  ])

  await anmelden(page, BENUTZER.anna)
  await navigiere(page, 'Posteingang')

  await test.step('Hochladen', async () => {
    await page.getByLabel('Datei').setInputFiles({
      name: 'RE-2026-0777.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    })
    await page.getByRole('button', { name: 'Aufnehmen' }).click()
  })

  await test.step('Die Belegansicht wartet selbst auf den Worker', async () => {
    /*
     * Kein reload() hier, und das ist der Punkt: Der erste echte Beleg
     * blieb beim Bedienen in "die Aufbereitung läuft" stehen, weil die
     * Seite die von vor dem Worker war. Solange keine Seiten da sind,
     * lädt sie sich selbst neu -- das Bild muss also von allein kommen.
     */
    await page.waitForURL('**/beleg/*')
    await expect(page.getByRole('img', { name: 'Seite 1' })).toBeVisible({ timeout: 90_000 })
  })

  await test.step('Der Seitentext taucht auf — er kommt aus dem Worker', async () => {
    await sucheBisTreffer(page, KENNWORT)
  })

  await test.step('Und die Seite hat eine Vorschau', async () => {
    /*
     * "Ohne Bezeichnung" und nicht mehr "Ohne Kreditor": Seit es eine
     * zweite Belegart gibt, bauen alle Listen ihren Titel ueber
     * `belegBezeichnung`. Ein Schriftstueck hat nie einen Kreditor -- der
     * alte Platzhalter haette dort etwas Falsches behauptet.
     *
     * Frisch hochgeladen ist hier noch nichts extrahiert, also greift der
     * Platzhalter.
     */
    await page.getByRole('link', { name: /Ohne Bezeichnung/ }).first().click()

    const bild = page.getByRole('img', { name: 'Seite 1' })
    await expect(bild).toBeVisible()
    await expect
      .poll(() => bild.evaluate((e) => (e as unknown as { naturalWidth: number }).naturalWidth), {
        timeout: 30_000,
      })
      .toBeGreaterThan(200)
  })
})

test('Dieselbe Datei zweimal ergibt einen roten zweiten Beleg', async ({ page }) => {
  const wort = 'Regenrohrsanierung'
  const pdf = await pdfBauen([
    {
      zeilen: [
        'Bedachungen Nord GmbH, Ziegelweg 7, 00000 Musterstadt',
        'Rechnung RE-2026-0778 vom 01.09.2026',
        `${wort} Objekt 42`,
      ],
    },
  ])

  await anmelden(page, BENUTZER.anna)

  for (const durchgang of [1, 2]) {
    await navigiere(page, 'Posteingang')
    await page.getByLabel('Datei').setInputFiles({
      name: `zweimal-${durchgang}.pdf`,
      mimeType: 'application/pdf',
      buffer: pdf,
    })
    await page.getByRole('button', { name: 'Aufnehmen' }).click()
  }

  await sucheBisTreffer(page, wort)

  /*
   * Dublette ist ein **harter** Rot-Fall (Konzept 14): Sie färbt nicht nur,
   * sie stoppt die Bearbeitung. Gelöscht wird nichts — beide Belege stehen
   * da, der zweite verkettet mit dem ersten, und seine Ampel ist rot.
   */
  await expect(async () => {
    await page.getByRole('button', { name: 'Suchen' }).click()
    expect(await page.getByLabel('Ampel rot').count()).toBeGreaterThan(0)
  }).toPass({ timeout: 90_000 })
})

test('Mehrere Dateien auf einmal werden je ein Beleg', async ({ page }) => {
  const worte = ['Fassadenanstrich', 'Treppenhausreinigung']
  const pdfs = await Promise.all(
    worte.map((wort, i) =>
      pdfBauen([
        {
          zeilen: [
            'Bedachungen Nord GmbH, Ziegelweg 7, 00000 Musterstadt',
            `Rechnung RE-2026-078${i} vom 02.09.2026`,
            `${wort} Objekt 42`,
          ],
        },
      ]),
    ),
  )

  await anmelden(page, BENUTZER.anna)
  await navigiere(page, 'Posteingang')

  // Ein Feld, zwei Dateien -- genau das, was ein Ablegen per Ziehen tut.
  await page.getByLabel('Dateien').setInputFiles(
    pdfs.map((buffer, i) => ({ name: `mehrere-${i}.pdf`, mimeType: 'application/pdf', buffer })),
  )
  await page.getByRole('button', { name: 'Aufnehmen' }).click()

  // Bei mehreren bleibt man im Posteingang -- mit der Zeile, was angekommen
  // ist, und beiden Belegen unter "Zuletzt aufgenommen".
  await expect(page.getByRole('status')).toHaveText(/2 Belege aufgenommen/)
  await expect(page.getByRole('heading', { name: 'Zuletzt aufgenommen' })).toBeVisible()
  // Mindestens zwei: Die Tests davor haben ebenfalls hochgeladen, und ohne
  // Extraktion heissen alle gleich.
  expect(await page.getByRole('link', { name: /Ohne Bezeichnung/ }).count()).toBeGreaterThanOrEqual(2)
  await expect(page.getByText(/wird aufbereitet|im Workflow/).first()).toBeVisible()
})

test('ein ZIP wird zu seinen Belegen, ein Bild wird mit Namen abgewiesen', async ({ page }) => {
  // Anlass: Ein ZIP mit fuenf Rechnungen wurde als **ein** Beleg mit null
  // Seiten aufgenommen. Jetzt entscheidet der Inhalt, nicht der Dateityp.
  const pdfs = await Promise.all(
    ['Dachrinne', 'Fallrohr'].map((wort, i) =>
      pdfBauen([
        {
          zeilen: [
            'Bedachungen Nord GmbH, Ziegelweg 7, 00000 Musterstadt',
            `Rechnung RE-2026-079${i} vom 03.09.2026`,
            `${wort} Objekt 42`,
          ],
        },
      ]),
    ),
  )
  const zip = zipBauen(pdfs.map((inhalt, i) => ({ name: `0${i + 1}_Rechnung.pdf`, inhalt })))

  await anmelden(page, BENUTZER.anna)
  await navigiere(page, 'Posteingang')

  await page.getByLabel('Dateien').setInputFiles([
    { name: 'rechnungen.zip', mimeType: 'application/zip', buffer: zip },
    // Ein JPEG, das sich als PDF ausgibt: Der Browsertyp sagt PDF, die Bytes sagen Bild.
    { name: 'foto.pdf', mimeType: 'application/pdf', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]) },
  ])
  await page.getByRole('button', { name: 'Aufnehmen' }).click()

  await expect(page.getByRole('status')).toHaveText(/2 Belege aufgenommen/)
  await expect(page.getByRole('alert')).toHaveText(/foto\.pdf: ist ein Bild/)
})
