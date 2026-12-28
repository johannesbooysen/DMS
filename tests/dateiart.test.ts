/**
 * Dateiart am Inhalt, ZIP-Entpacken und die Aufteilung eines Uploads.
 *
 * Anlass: Ein ZIP mit fuenf Rechnungs-PDFs im Posteingang (27.12.2026) --
 * aufgenommen als ein Beleg mit null Seiten. Diese Tests sichern, dass eine
 * Datei nach ihren Bytes beurteilt wird, nicht nach Namen oder Browsertyp.
 */

import { describe, expect, it } from 'vitest'
import {
  DateiAbgelehnt,
  dateiartErkennen,
  eingangAufteilen,
  ZIP_HOECHSTENS_DATEIEN,
  ZIP_HOECHSTENS_GESAMT,
  ZIP_HOECHSTENS_JE_DATEI,
  zipEntpacken,
} from '../src/ingest/dateiart'
import { pdfBauen, rechnungsvorlage } from './hilfe/pdf-bauen'
import { zipBauen } from './hilfe/zip-bauen'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)])
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)])
const MAIL = Buffer.from('From: a@example.test\r\nSubject: Rechnung\r\nMessage-Id: <1@example.test>\r\n\r\nText')
const XRECHNUNG = Buffer.from('<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="urn:x"></rsm:CrossIndustryInvoice>')
const DOCX_ARTIG = Buffer.from('Dies ist keine Belegdatei, nur Text.')

describe('Dateiart am Inhalt', () => {
  it('erkennt PDF, Bild, Mail, XML-Rechnung und ZIP an den ersten Bytes', async () => {
    const pdf = await pdfBauen(rechnungsvorlage())
    expect(dateiartErkennen(pdf)).toBe('pdf')
    expect(dateiartErkennen(PNG)).toBe('bild')
    expect(dateiartErkennen(JPEG)).toBe('bild')
    expect(dateiartErkennen(MAIL)).toBe('mail')
    expect(dateiartErkennen(XRECHNUNG)).toBe('xml_rechnung')
    expect(dateiartErkennen(zipBauen([{ name: 'a.txt', inhalt: DOCX_ARTIG }]))).toBe('zip')
    expect(dateiartErkennen(DOCX_ARTIG)).toBe('unbekannt')
  })

  it('laesst sich vom Dateinamen nicht taeuschen -- entschieden wird am Inhalt', () => {
    // Der Name kommt gar nicht erst an die Erkennung; ein "rechnung.pdf" mit
    // ZIP-Inhalt ist ein ZIP.
    expect(dateiartErkennen(zipBauen([{ name: 'x', inhalt: DOCX_ARTIG }]))).toBe('zip')
  })
})

describe('ZIP entpacken', () => {
  it('liefert jede Datei mit Pfad und entpacktem Inhalt, auch ungepackt gespeicherte', () => {
    const a = Buffer.from('Inhalt A, mehrfach, mehrfach, mehrfach, mehrfach')
    const b = Buffer.from('Inhalt B')
    const eintraege = zipEntpacken(zipBauen([
      { name: 'ordner/01_a.pdf', inhalt: a },
      { name: './02_b.pdf', inhalt: b, verfahren: 0 },
    ]))
    // Der Pfad bleibt: Zwei x.pdf aus verschiedenen Ordnern muessen sich in
    // der Rueckmeldung unterscheiden lassen. Ein fuehrendes ./ faellt weg.
    expect(eintraege.map((e) => e.name)).toEqual(['ordner/01_a.pdf', '02_b.pdf'])
    expect(eintraege[0].inhalt.equals(a)).toBe(true)
    expect(eintraege[1].inhalt.equals(b)).toBe(true)
  })

  it('uebergeht Ordner, Apple-Beiwerk und Punktdateien', () => {
    const eintraege = zipEntpacken(zipBauen([
      { name: 'ordner/', inhalt: Buffer.alloc(0) },
      { name: '__MACOSX/._a.pdf', inhalt: Buffer.from('x') },
      { name: '.DS_Store', inhalt: Buffer.from('y') },
      { name: 'a.pdf', inhalt: Buffer.from('echt') },
    ]))
    expect(eintraege.map((e) => e.name)).toEqual(['a.pdf'])
  })

  it('liest ein Archiv mit Kommentar hinter dem Endsatz', () => {
    const zip = zipBauen([{ name: 'a.pdf', inhalt: Buffer.from('echt') }], { kommentar: 'Erstellt vom Scanner' })
    expect(zipEntpacken(zip)).toHaveLength(1)
  })

  it('weist verschluesselte Eintraege ab, mit Namen', () => {
    const zip = zipBauen([{ name: 'geheim.pdf', inhalt: Buffer.from('x'), flags: 0x1 }])
    expect(() => zipEntpacken(zip)).toThrow(DateiAbgelehnt)
    expect(() => zipEntpacken(zip)).toThrow(/geheim\.pdf.*verschluesselt/)
  })

  it('weist ein abgeschnittenes Archiv ab, statt zu raten', () => {
    const zip = zipBauen([{ name: 'a.pdf', inhalt: Buffer.from('echt') }])
    expect(() => zipEntpacken(zip.subarray(0, zip.length - 10))).toThrow(DateiAbgelehnt)
    expect(() => zipEntpacken(Buffer.from('PK\u0003\u0004 kaputt'))).toThrow(DateiAbgelehnt)
  })

  it('weist ein Archiv mit zu vielen Dateien ab, bevor es eine entpackt', () => {
    const zip = zipBauen(
      Array.from({ length: ZIP_HOECHSTENS_DATEIEN + 1 }, (_, i) => ({ name: `${i}.pdf`, inhalt: Buffer.from('x') })),
    )
    expect(() => zipEntpacken(zip)).toThrow(/hoechstens/)
  })

  it('liest Archive mit Data Descriptor -- die Groessen kommen aus dem Verzeichnis', () => {
    const inhalt = Buffer.from('Inhalt mit Data Descriptor, wie ihn Streaming-Packer schreiben')
    const eintraege = zipEntpacken(zipBauen([{ name: 'a.pdf', inhalt, flags: 0x8 }]))
    expect(eintraege).toHaveLength(1)
    expect(eintraege[0].inhalt.equals(inhalt)).toBe(true)
  })

  it('rechnet den Datenanfang aus dem lokalen Kopf, nicht aus dem Verzeichnis', () => {
    const inhalt = Buffer.from('Extrafeld nur lokal, wie bei vielen Packern')
    const eintraege = zipEntpacken(zipBauen([{ name: 'a.pdf', inhalt, lokalesExtra: Buffer.alloc(28, 1) }]))
    expect(eintraege[0].inhalt.equals(inhalt)).toBe(true)
  })

  it('nimmt Namen ohne UTF-8-Flag als latin1 statt als Ersatzzeichen', () => {
    // Namen von Hand als CP437/latin1-Byte setzen: 'M' 0xFC 'ller.pdf' -- zehn Bytes wie der Platzhalter.
    const roh = Buffer.from([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x2e, 0x70, 0x64, 0x66])
    const zip2 = zipBauen([{ name: 'XXXXXXXXXX', inhalt: Buffer.from('x') }])
    let i = -1
    while ((i = zip2.indexOf('XXXXXXXXXX', i + 1)) >= 0) roh.copy(zip2, i)
    expect(zipEntpacken(zip2)[0].name).toBe('Müller.pdf')
  })

  it('weist eine Zip-Bombe ab, die klein behauptet und gross entpackt -- ohne sie aufzubauen', () => {
    const gross = Buffer.alloc(2 * 1024 * 1024, 0)
    const zip = zipBauen([{ name: 'bombe.pdf', inhalt: gross, behauptet: 100 }])
    expect(() => zipEntpacken(zip)).toThrow(DateiAbgelehnt)
  })

  it('weist zu grosse Eintraege und zu grosse Summen vor dem Entpacken ab', () => {
    const klein = Buffer.from('x')
    expect(() => zipEntpacken(zipBauen([{ name: 'a.pdf', inhalt: klein, behauptet: ZIP_HOECHSTENS_JE_DATEI + 1 }])))
      .toThrow(/groesser als erlaubt/)
    // Drei Eintraege, jeder unter der Einzelgrenze, zusammen darueber.
    const drittel = Math.floor(ZIP_HOECHSTENS_GESAMT / 3) + 1
    expect(drittel).toBeLessThan(ZIP_HOECHSTENS_JE_DATEI)
    expect(() => zipEntpacken(zipBauen([
      { name: 'a.pdf', inhalt: klein, behauptet: drittel },
      { name: 'b.pdf', inhalt: klein, behauptet: drittel },
      { name: 'c.pdf', inhalt: klein, behauptet: drittel },
    ]))).toThrow(/entpackt groesser als erlaubt/)
  })

  it('weist ZIP64 und fremde Packverfahren mit eigenem Satz ab', () => {
    const klein = Buffer.from('x')
    expect(() => zipEntpacken(zipBauen([{ name: 'a.pdf', inhalt: klein }], { anzahl: 0xffff }))).toThrow(/ZIP64/)
    expect(() => zipEntpacken(zipBauen([{ name: 'a.pdf', inhalt: klein, verfahren: 12 }]))).toThrow(/Verfahren/)
  })

  it('gibt bei jedem Abschneiden und jedem Zufallsmuell eine Abweisung, nie etwas anderes', () => {
    const zip = zipBauen([
      { name: 'a.pdf', inhalt: Buffer.from('Inhalt A, lang genug zum Packen, lang genug') },
      { name: 'b.pdf', inhalt: Buffer.from('Inhalt B') },
    ])
    // An jeder Stelle abgeschnitten: Verzeichnis ganz und Daten fehlen, Verzeichnis halb, Endsatz halb.
    for (let n = 1; n < zip.length; n += 7) {
      let ergebnis: unknown = null
      try {
        zipEntpacken(zip.subarray(0, zip.length - n))
      } catch (e) {
        ergebnis = e
      }
      if (ergebnis !== null) expect(ergebnis).toBeInstanceOf(DateiAbgelehnt)
    }
    // Fester Zufall: wiederholbar, kein Flackern.
    let saat = 12345
    const zufall = (): number => (saat = (saat * 1103515245 + 12345) & 0x7fffffff) % 256
    for (let runde = 0; runde < 200; runde++) {
      const laenge = zufall() * 8
      const puffer = Buffer.alloc(laenge + 4)
      puffer.write('PK\u0003\u0004', 0, 'latin1')
      for (let i = 4; i < puffer.length; i++) puffer[i] = zufall()
      let fehler: unknown = null
      try {
        zipEntpacken(puffer)
      } catch (e) {
        fehler = e
      }
      expect(fehler).toBeInstanceOf(DateiAbgelehnt)
    }
  })

  it('weist einen Eintrag ab, dessen Inhalt nicht zur angegebenen Groesse passt', () => {
    const zip = zipBauen([{ name: 'a.pdf', inhalt: Buffer.from('echt') }])
    // Entpackte Groesse im Zentralverzeichnis verfaelschen.
    const z = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
    zip.writeUInt32LE(99, z + 24)
    expect(() => zipEntpacken(zip)).toThrow(DateiAbgelehnt)
  })
})

describe('Eingang aufteilen', () => {
  it('nimmt ein PDF als eine Einheit mit festem Mime-Typ', async () => {
    const pdf = await pdfBauen(rechnungsvorlage())
    const t = eingangAufteilen('scan.bin', pdf)
    expect(t.abgewiesen).toEqual([])
    expect(t.einheiten).toHaveLength(1)
    expect(t.einheiten[0]).toMatchObject({ name: 'scan.bin', art: 'pdf', mime: 'application/pdf' })
  })

  it('macht aus einem ZIP mit fuenf PDFs fuenf Einheiten mit Archiv- und Dateinamen', async () => {
    const pdf = await pdfBauen(rechnungsvorlage())
    const zip = zipBauen(Array.from({ length: 5 }, (_, i) => ({ name: `0${i + 1}_Rechnung.pdf`, inhalt: pdf })))
    const t = eingangAufteilen('rechnungen.zip', zip)
    expect(t.abgewiesen).toEqual([])
    expect(t.einheiten.map((e) => e.name)).toEqual([
      'rechnungen.zip/01_Rechnung.pdf', 'rechnungen.zip/02_Rechnung.pdf', 'rechnungen.zip/03_Rechnung.pdf',
      'rechnungen.zip/04_Rechnung.pdf', 'rechnungen.zip/05_Rechnung.pdf',
    ])
    expect(t.einheiten.every((e) => e.art === 'pdf' && e.inhalt.equals(pdf))).toBe(true)
  })

  it('traegt einen Pfad mit ../ nur als Anzeigetext weiter', () => {
    const eintraege = zipEntpacken(zipBauen([{ name: '../../x.pdf', inhalt: Buffer.from('x') }]))
    expect(eintraege[0].name).toBe('../../x.pdf')
  })

  it('weist Bilder und Unbekanntes mit Dateinamen und Grund ab -- auch aus dem Archiv heraus', async () => {
    const pdf = await pdfBauen(rechnungsvorlage())
    expect(eingangAufteilen('foto.jpg', JPEG)).toEqual({
      einheiten: [],
      abgewiesen: [expect.stringMatching(/^foto\.jpg: ist ein Bild/)],
    })
    expect(eingangAufteilen('brief.docx', DOCX_ARTIG).abgewiesen[0]).toMatch(/^brief\.docx: ist kein PDF/)
    const t = eingangAufteilen('mix.zip', zipBauen([
      { name: 'a.pdf', inhalt: pdf },
      { name: 'b.png', inhalt: PNG },
      { name: 'innen.zip', inhalt: zipBauen([{ name: 'c.pdf', inhalt: pdf }]) },
    ]))
    expect(t.einheiten.map((e) => e.name)).toEqual(['mix.zip/a.pdf'])
    expect(t.abgewiesen).toEqual([
      expect.stringMatching(/^mix\.zip\/b\.png: ist ein Bild/),
      expect.stringMatching(/^mix\.zip\/innen\.zip: ist ein Archiv in einem Archiv/),
    ])
  })

  it('weist ein kaputtes oder leeres Archiv als Ganzes ab', () => {
    expect(eingangAufteilen('kaputt.zip', Buffer.from('PK\u0003\u0004 kaputt')).abgewiesen).toEqual([
      expect.stringMatching(/^kaputt\.zip: Das ZIP-Archiv ist unvollstaendig/),
    ])
    expect(eingangAufteilen('leer.zip', zipBauen([{ name: 'ordner/', inhalt: Buffer.alloc(0) }])).abgewiesen).toEqual([
      'leer.zip: Das Archiv enthaelt keine Datei.',
    ])
  })

  it('nimmt Mail und XML-Rechnung als Einheiten', () => {
    expect(eingangAufteilen('m.eml', MAIL).einheiten[0]).toMatchObject({ art: 'mail', mime: 'message/rfc822' })
    expect(eingangAufteilen('x.xml', XRECHNUNG).einheiten[0]).toMatchObject({ art: 'xml_rechnung', mime: 'application/xml' })
  })
})
