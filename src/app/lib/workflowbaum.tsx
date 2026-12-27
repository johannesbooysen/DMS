/**
 * Der Workflow als Baum -- serverseitig gezeichnetes SVG.
 *
 * Lesegrafik neben der Liste, nicht ihr Ersatz: Die Liste bleibt die
 * Bedienung (Tastatur, Tablet, zeilenweiser Vergleich -- ADR 0002), der Baum
 * zeigt, was die Liste nur einrueckt: dass zwei Zweige gleichzeitig laufen,
 * dass eine Raute den Weg teilt. Die Lage rechnet `baumlayout.ts` ohne
 * Browser; hier wird nur gezeichnet.
 *
 * Kein Client-Code, keine Hexfarbe: Farben ueber die Token, damit der
 * Dunkelmodus traegt. Bedeutung nie nur ueber Farbe -- Systemaktionen sind
 * gestrichelt **und** heissen so, die Raute traegt ihre Bedingung als Wort.
 * Die Grafik ist ein Bild (`role="img"`) mit der Zusammenfassung in Saetzen;
 * der volle Wortlaut jedes Kastens steht in seinem <title>.
 *
 * Grosse Baeume werden in natuerlicher Groesse gezeichnet und im Rahmen
 * gescrollt -- lieber waagerecht scrollen als Schrift unter 10 Punkt.
 */

import type { Layout } from '@/workflow/baumlayout'

const SCHRIFT = { titel: 13, angaben: 11, stempel: 11, marke: 11, raute: 11 }

export function Workflowbaum({ layout, kennung }: { layout: Layout; kennung: string }) {
  // Eigene Marken-ID je Grafik: zwei Baeume auf einer Seite (spaeter der Belegweg) teilen sich sonst eine.
  const pfeil = `wf-pfeil-${kennung}`
  if (layout.kaesten.length === 0 && layout.rauten.length === 0) {
    return <p className="leise">{layout.zusammenfassung}</p>
  }
  return (
    <div style={{ overflow: 'auto', maxWidth: '100%' }}>
      <svg
        role="img"
        aria-label={layout.zusammenfassung}
        width={layout.breite}
        height={layout.hoehe}
        viewBox={`0 0 ${layout.breite} ${layout.hoehe}`}
        style={{ display: 'block', maxWidth: 'none', fontFamily: 'inherit' }}
      >
        <defs>
          <marker id={pfeil} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" style={{ fill: 'var(--farbe-linie-stark)' }} />
          </marker>
        </defs>

        {layout.linien.map((l, i) => (
          <line
            key={i}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            markerEnd={l.pfeil ? `url(#${pfeil})` : undefined}
            style={{ stroke: 'var(--farbe-linie-stark)', strokeWidth: 1.5 }}
          />
        ))}

        {layout.marken.map((m) => (
          <g key={m.id}>
            <rect
              x={m.cx - 46}
              y={m.cy - 10}
              width={92}
              height={20}
              rx={10}
              style={{ fill: 'var(--farbe-flaeche-leise)', stroke: 'var(--farbe-linie-stark)', strokeWidth: 1 }}
            />
            <text x={m.cx} y={m.cy + 4} textAnchor="middle" style={{ fill: 'var(--farbe-text-leise)', fontSize: SCHRIFT.marke }}>
              {m.text}
            </text>
          </g>
        ))}

        {layout.rauten.map((r) => (
          <g key={r.id}>
            <title>{`Wenn ${r.textVoll}`}</title>
            <polygon
              points={`${r.cx},${r.cy - r.hoehe / 2} ${r.cx + r.breite / 2},${r.cy} ${r.cx},${r.cy + r.hoehe / 2} ${r.cx - r.breite / 2},${r.cy}`}
              style={{ fill: 'var(--farbe-orange-hell)', stroke: 'var(--farbe-orange)', strokeWidth: 1.5 }}
            />
            <text x={r.cx} y={r.cy - 3} textAnchor="middle" style={{ fill: 'var(--farbe-orange-text)', fontSize: SCHRIFT.raute, fontWeight: 600 }}>
              wenn
            </text>
            <text x={r.cx} y={r.cy + 11} textAnchor="middle" style={{ fill: 'var(--farbe-orange-text)', fontSize: SCHRIFT.raute }}>
              {r.text}
            </text>
          </g>
        ))}

        {layout.beschriftungen.map((b, i) => (
          <text key={i} x={b.x} y={b.y} textAnchor={b.anker} style={{ fill: 'var(--farbe-text-leise)', fontSize: 11, fontStyle: 'italic' }}>
            {b.text}
          </text>
        ))}

        {layout.kaesten.map((k) => (
          <g key={k.id}>
            <title>
              {[
                [k.titelVoll, k.angabenVoll].filter(Boolean).join(' · '),
                ...k.stempel
                  .filter((z) => (z.hinweisVoll ?? null) !== null)
                  .map((z) => `${z.name}: ${z.hinweisVoll}`),
              ].join('\n')}
            </title>
            <rect
              x={k.x}
              y={k.y}
              width={k.breite}
              height={k.hoehe}
              rx={6}
              style={{
                fill: k.systemaktion ? 'var(--farbe-flaeche)' : 'var(--farbe-akzent-hell)',
                stroke: k.pflicht ? 'var(--farbe-akzent)' : 'var(--farbe-linie-stark)',
                strokeWidth: 1.5,
                strokeDasharray: k.systemaktion ? '5 3' : undefined,
              }}
            />
            <text x={k.x + 10} y={k.y + 18} style={{ fill: 'var(--farbe-text)', fontSize: SCHRIFT.titel, fontWeight: 600 }}>
              {k.titel}
            </text>
            <text x={k.x + 10} y={k.y + 34} style={{ fill: 'var(--farbe-text-leise)', fontSize: SCHRIFT.angaben }}>
              {k.angaben}
            </text>
            {k.stempel.map((z, i) => (
              <text key={i} x={k.x + 10} y={k.y + 48 + i * 15 + 4} style={{ fill: 'var(--farbe-text)', fontSize: SCHRIFT.stempel }}>
                {`▸ ${z.name}${z.aktionen === null ? '' : ` · ${z.aktionen} ${z.aktionen === 1 ? 'Aktion' : 'Aktionen'}`}${
                  (z.hinweis ?? null) === null ? '' : ` · ${z.hinweis}`
                }`}
              </text>
            ))}
            {k.weitere > 0 && (
              <text x={k.x + 10} y={k.y + 48 + k.stempel.length * 15 + 4} style={{ fill: 'var(--farbe-text-leise)', fontSize: SCHRIFT.stempel }}>
                {`+${k.weitere} weitere`}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}
