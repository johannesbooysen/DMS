/**
 * Ein ZIP ohne Bibliothek bauen -- fuer Tests, die dem Leser in
 * src/ingest/dateiart.ts gezielt kaputte oder luegende Archive vorlegen.
 */

import { deflateRawSync } from 'node:zlib'

/** Baut ein ZIP ohne Bibliothek: lokale Koepfe, Zentralverzeichnis, Endsatz. */
export interface Bauteil {
  name: string
  inhalt: Buffer
  verfahren?: number
  flags?: number
  /** Im Zentralverzeichnis behauptete entpackte Groesse, wenn sie luegen soll. */
  behauptet?: number
  /** Extrafeld nur im lokalen Kopf -- im Verzeichnis anders lang, wie bei vielen Packern. */
  lokalesExtra?: Buffer
}

export function zipBauen(dateien: Bauteil[], optionen: { kommentar?: string; anzahl?: number } = {}): Buffer {
  const teile: Buffer[] = []
  const zentral: Buffer[] = []
  let versatz = 0
  for (const d of dateien) {
    const verfahren = d.verfahren ?? 8
    const daten = verfahren === 8 ? deflateRawSync(d.inhalt) : d.inhalt
    const flags = d.flags ?? 0
    const name = Buffer.from(d.name, 'utf8')
    const extra = d.lokalesExtra ?? Buffer.alloc(0)
    // Mit Data Descriptor (Flag 0x8) stehen die Groessen im lokalen Kopf auf 0.
    const beschreiber = (flags & 0x8) !== 0
    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(0x04034b50, 0)
    lokal.writeUInt16LE(20, 4)
    lokal.writeUInt16LE(flags, 6)
    lokal.writeUInt16LE(verfahren, 8)
    lokal.writeUInt32LE(beschreiber ? 0 : daten.length, 18)
    lokal.writeUInt32LE(beschreiber ? 0 : d.inhalt.length, 22)
    lokal.writeUInt16LE(name.length, 26)
    lokal.writeUInt16LE(extra.length, 28)
    const z = Buffer.alloc(46)
    z.writeUInt32LE(0x02014b50, 0)
    z.writeUInt16LE(flags, 8)
    z.writeUInt16LE(verfahren, 10)
    z.writeUInt32LE(daten.length, 20)
    z.writeUInt32LE(d.behauptet ?? d.inhalt.length, 24)
    z.writeUInt16LE(name.length, 28)
    z.writeUInt32LE(versatz, 42)
    zentral.push(z, name)
    const nachsatz = beschreiber ? Buffer.alloc(16) : Buffer.alloc(0)
    teile.push(lokal, name, extra, daten, nachsatz)
    versatz += lokal.length + name.length + extra.length + daten.length + nachsatz.length
  }
  const verzeichnis = Buffer.concat(zentral)
  const kommentar = Buffer.from(optionen.kommentar ?? '', 'utf8')
  const ende = Buffer.alloc(22)
  ende.writeUInt32LE(0x06054b50, 0)
  ende.writeUInt16LE(optionen.anzahl ?? dateien.length, 8)
  ende.writeUInt16LE(optionen.anzahl ?? dateien.length, 10)
  ende.writeUInt32LE(verzeichnis.length, 12)
  ende.writeUInt32LE(versatz, 16)
  ende.writeUInt16LE(kommentar.length, 20)
  return Buffer.concat([...teile, verzeichnis, ende, kommentar])
}
