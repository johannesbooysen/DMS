'use client'

/**
 * Die Ablagezone des Posteingangs: Dateien waehlen oder hierher ziehen.
 *
 * Eine Client-Komponente, weil ein Ablegen per Ziehen nur im Browser
 * stattfindet: `dragover` muss abgefangen werden (sonst oeffnet der Browser
 * die PDF selbst), und die abgelegten Dateien gehoeren in das Dateifeld des
 * **serverseitigen** Formulars -- das Formular und seine Aktion bleiben, wie
 * sie sind. Nach dem Ablegen wird abgeschickt: Wer eine Datei auf den
 * Posteingang zieht, will sie aufnehmen, nicht noch einen Knopf suchen.
 * Wer den Weg ueber "Datei waehlen" geht, drueckt selbst auf Aufnehmen.
 *
 * **Die ganze Seite nimmt an, nicht nur der Kasten.** Der erste Entwurf
 * hoerte nur auf dem gestrichelten Kasten; wer die Datei zwei Zentimeter
 * daneben losliess, bekam die PDF im Browser geoeffnet und den Posteingang
 * verlassen. Beim Bedienen gewuenscht: "ein Drag-and-drop-Feld nachziehen".
 * Jetzt haengen die Ereignisse am Fenster, solange die Zone eingebaut ist:
 * Sobald eine Datei ueber die Seite gezogen wird, leuchtet die Zone auf und
 * sagt "Loslassen", und ein Ablegen irgendwo auf der Seite landet im Feld.
 * Ein Zaehler ueber dragenter/dragleave, weil das Fenster beim Wechsel
 * zwischen Elementen ein leave vor dem naechsten enter meldet. Nur Dateien
 * zaehlen (`types` enthaelt "Files") -- markierter Text, der ueber die Seite
 * gezogen wird, ist kein Eingang.
 *
 * Kein `DragEvent`, kein `FileList`, kein `window`: `tsconfig` setzt `lib`
 * ohne `DOM`, und das ist ein Riegel (siehe `stempelbewegen.tsx`). Die
 * Ereignisse werden strukturell gelesen -- genau die Felder, die hier
 * gebraucht werden -- und das Fenster ist `globalThis` mit genau den zwei
 * Methoden, die gebraucht werden.
 */

import { useEffect, useRef, useState } from 'react'

interface Dateiliste {
  length: number
  item(i: number): { name: string } | null
}

interface Ziehen {
  preventDefault(): void
  dataTransfer: { files: Dateiliste; types?: readonly string[]; dropEffect?: string } | null
}

interface Dateifeld {
  files: Dateiliste | null
  form: { requestSubmit(): void } | null
}

interface Fenster {
  addEventListener(typ: string, h: (e: unknown) => void): void
  removeEventListener(typ: string, h: (e: unknown) => void): void
}

function namen(liste: Dateiliste | null): string[] {
  if (liste === null) return []
  const n: string[] = []
  for (let i = 0; i < liste.length; i += 1) {
    const d = liste.item(i)
    if (d !== null) n.push(d.name)
  }
  return n
}

function mitDateien(z: Ziehen): boolean {
  const typen = z.dataTransfer?.types
  if (typen === undefined) return z.dataTransfer !== null
  for (const t of typen) if (t === 'Files') return true
  return false
}

export function Ablagezone({ accept }: { accept: string }) {
  const feld = useRef<Dateifeld | null>(null)
  const tiefe = useRef(0)
  const [aktiv, setAktiv] = useState(false)
  const [gewaehlt, setGewaehlt] = useState<string[]>([])

  useEffect(() => {
    const fenster = globalThis as unknown as Fenster

    const betreten = (e: unknown): void => {
      const z = e as Ziehen
      if (!mitDateien(z)) return
      z.preventDefault()
      tiefe.current += 1
      setAktiv(true)
    }
    const darueber = (e: unknown): void => {
      const z = e as Ziehen
      if (!mitDateien(z)) return
      // Ohne preventDefault oeffnet der Browser die Datei selbst.
      z.preventDefault()
      if (z.dataTransfer !== null) z.dataTransfer.dropEffect = 'copy'
    }
    const verlassen = (e: unknown): void => {
      if (!mitDateien(e as Ziehen)) return
      tiefe.current = Math.max(0, tiefe.current - 1)
      if (tiefe.current === 0) setAktiv(false)
    }
    const ablegen = (e: unknown): void => {
      const z = e as Ziehen
      if (!mitDateien(z)) return
      z.preventDefault()
      tiefe.current = 0
      setAktiv(false)
      const dateien = z.dataTransfer?.files ?? null
      if (dateien === null || dateien.length === 0 || feld.current === null) return
      feld.current.files = dateien
      setGewaehlt(namen(dateien))
      feld.current.form?.requestSubmit()
    }

    fenster.addEventListener('dragenter', betreten)
    fenster.addEventListener('dragover', darueber)
    fenster.addEventListener('dragleave', verlassen)
    fenster.addEventListener('drop', ablegen)
    return () => {
      fenster.removeEventListener('dragenter', betreten)
      fenster.removeEventListener('dragover', darueber)
      fenster.removeEventListener('dragleave', verlassen)
      fenster.removeEventListener('drop', ablegen)
    }
  }, [])

  return (
    <div className={aktiv ? 'ablagezone ablagezone--aktiv' : 'ablagezone'}>
      <svg
        className="ablagezone-zeichen"
        viewBox="0 0 24 24"
        width="32"
        height="32"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 16V5" />
        <path d="m7.5 9.5 4.5-4.5 4.5 4.5" />
        <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </svg>
      <p className="ablagezone-titel">
        {aktiv ? 'Loslassen zum Aufnehmen' : 'Dateien hierher ziehen'}
      </p>
      <p className="ablagezone-hinweis klein leise">
        {gewaehlt.length === 0
          ? 'Irgendwo auf diese Seite — PDF, XML-Rechnungen, E-Mails oder ein ZIP davon werden sofort aufgenommen. Ablage und Stapelscan vorher wählen.'
          : `${gewaehlt.length} ${gewaehlt.length === 1 ? 'Datei' : 'Dateien'}: ${gewaehlt.join(', ')}`}
      </p>
      <label className="feld ablagezone-feld">
        Dateien
        <input
          type="file"
          name="datei"
          accept={accept}
          multiple
          required
          ref={(el) => {
            feld.current = el as unknown as Dateifeld | null
          }}
          onChange={() => setGewaehlt(namen(feld.current?.files ?? null))}
        />
      </label>
    </div>
  )
}
