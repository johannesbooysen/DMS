/**
 * Anbindung an das Hausverwaltungssystem (ADR 0012).
 *
 * Dieselbe Frage wie bei den Eingangsquellen, und dieselbe Antwort: **Läuft
 * das noch?** Eine Anbindung, die seit drei Tagen nicht gespiegelt hat,
 * zeigt veraltete Objekte, und niemand merkt es an den Belegen. Deshalb
 * stehen „zuletzt nachgesehen", „zuletzt gespiegelt" und der letzte Lauf mit
 * seinen Zählwerten nebeneinander.
 *
 * Kein Schlüsselfeld, nur der Name der Umgebungsvariablen — und ob sie auf
 * diesem Server gesetzt ist. Ein Wirt je Mandant: Die zweite aktive
 * Anbindung weist die Datenbank ab, die Seite sagt es in einem Satz.
 */

import { anbindungenLaden, laeufeLaden, QUELLEN } from '@/stammdaten/anbindung'
import { rechtelage } from '@/stammdaten'
import {
  anbindungAnlegenAktion,
  anbindungAnmeldungAktion,
  anbindungJetztAktion,
  anbindungUmschaltenAktion,
} from '@/app/lib/stammdaten-aktionen'
import { angemeldeterBenutzer } from '@/app/lib/sitzung'
import { seit, Seitenrahmen } from '@/app/lib/darstellung'
import { Anlegen, Auswahl, Eingabe, Fehler, Handlung, knopf, Marke, NurLesend } from '@/app/lib/stammdaten-teile'

export const dynamic = 'force-dynamic'

const HIER = '/stammdaten/anbindung'

const zelle = {
  borderBottom: '1px solid var(--farbe-linie)',
  padding: '0.45rem 0.5rem',
  verticalAlign: 'top',
} as const

const TABELLEN: Record<string, string> = {
  objekte: 'Objekte',
  einheiten: 'Einheiten',
  personen: 'Personen',
  firmen: 'Firmen',
  benutzer: 'Benutzer',
  zustaendigkeiten: 'Zuständigkeiten',
  bezuege: 'Bezüge',
  vorgaenge: 'Vorgänge',
}

const AUSGANG: Record<string, { text: string; farbe: string }> = {
  getragen: { text: 'getragen', farbe: 'var(--farbe-gruen)' },
  befunde: { text: 'mit Befunden', farbe: 'var(--farbe-orange)' },
  abgebrochen: { text: 'abgebrochen', farbe: 'var(--farbe-rot)' },
}

export default async function Anbindung({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string }>
}) {
  const benutzer = await angemeldeterBenutzer()
  const { fehler } = await searchParams

  const [anbindungen, laeufe, darf] = await Promise.all([
    anbindungenLaden(benutzer),
    laeufeLaden(benutzer),
    rechtelage(benutzer),
  ])
  const hatAktive = anbindungen.some((a) => a.aktiv)

  return (
    <Seitenrahmen titel="Anbindung an die Hausverwaltung">
      <Fehler text={fehler} />

      <p className="leise">
        Objekte, Einheiten, Personen, Firmen, Benutzer und Vorgänge kommen aus dem
        Hausverwaltungssystem und werden hier gespiegelt — nur gelesen, nie zurückgeschrieben.
        Was dort wegfällt, wird hier inaktiv; gelöscht wird nichts, weil Belege daran hängen.
      </p>

      {anbindungen.length === 0 ? (
        <p>Es ist keine Anbindung eingerichtet. Stammdaten werden von Hand gepflegt.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th style={zelle}>Anbindung</th>
              <th style={zelle}>Nachgesehen</th>
              <th style={zelle}>Zuletzt gespiegelt</th>
              <th style={zelle}>Stand</th>
              <th style={zelle} />
            </tr>
          </thead>
          <tbody>
            {anbindungen.map((a) => (
              <tr key={a.id}>
                <td style={zelle}>
                  <strong>{a.bezeichnung}</strong>
                  <div className="leise winzig">
                    {QUELLEN[a.quelle] ?? a.quelle} · alle {Math.round(a.taktSekunden / 60) || 1} min
                    {a.traeger != null && <> · getragen von {a.traeger}</>}
                  </div>
                  <div className="leise winzig">
                    <code>{a.adresse}</code> · Mandant <code>{a.externerMandant}</code>
                  </div>
                  <div style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>
                    <code>{a.schluesselVariable}</code>{' '}
                    {a.schluesselVorhanden ? (
                      <Marke text="gesetzt" farbe="var(--farbe-gruen)" />
                    ) : (
                      <Marke text="fehlt auf diesem Server" farbe="var(--farbe-rot)" />
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', marginTop: '0.35rem' }}>
                    Anmeldung über den Wirt:{' '}
                    {a.oberflaeche === null ? (
                      <span className="leise">nicht eingerichtet</span>
                    ) : (
                      <>
                        aus <code>{a.oberflaeche}</code> ·{' '}
                        {a.jwtVariable === null ? (
                          <span className="leise">Schlüssel aus dem JWKS des Projekts</span>
                        ) : (
                          <>
                            <code>{a.jwtVariable}</code>{' '}
                            {a.jwtVorhanden ? (
                              <Marke text="gesetzt" farbe="var(--farbe-gruen)" />
                            ) : (
                              <Marke text="fehlt auf diesem Server" farbe="var(--farbe-rot)" />
                            )}
                          </>
                        )}
                      </>
                    )}
                  </div>
                  {darf.benutzer && a.aktiv && (
                    <form action={anbindungAnmeldungAktion} className="filterzeile" style={{ marginTop: '0.35rem' }}>
                      <input type="hidden" name="zurueck" value={HIER} />
                      <input type="hidden" name="id" value={a.id} />
                      <Eingabe
                        name="oberflaeche"
                        label="Oberfläche des Wirts (https://…)"
                        breite="18rem"
                        wert={a.oberflaeche ?? ''}
                      />
                      <Eingabe
                        name="jwtVariable"
                        label="JWT-Geheimnis (DMS_ANBINDUNG_…, leer = JWKS)"
                        breite="16rem"
                        wert={a.jwtVariable ?? ''}
                      />
                      <button type="submit" style={knopf}>
                        Anmeldung speichern
                      </button>
                    </form>
                  )}
                </td>
                <td className="klein">
                  {a.zuletztGeprueft === null ? 'noch nie' : seit(a.zuletztGeprueft)}
                </td>
                <td className="klein">{a.zuletztErfolg === null ? '—' : seit(a.zuletztErfolg)}</td>
                <td style={zelle}>
                  {!a.aktiv ? (
                    <span className="leise">abgeschaltet</span>
                  ) : !a.traegerAktiv ? (
                    <span className="rot">Träger gesperrt — die Anbindung steht still</span>
                  ) : a.letzterFehler !== null ? (
                    <span className="rot">{a.letzterFehler}</span>
                  ) : a.zuletztErfolg === null ? (
                    <span className="leise">wartet auf den ersten Lauf</span>
                  ) : (
                    <span className="gruen">läuft</span>
                  )}
                </td>
                <td style={zelle}>
                  {darf.stammdaten ? (
                    <>
                      <Handlung aktion={anbindungUmschaltenAktion} zurueck={HIER} felder={{ id: a.id }}>
                        {a.aktiv ? 'abschalten' : 'einschalten'}
                      </Handlung>
                      {a.aktiv && (
                        <Handlung aktion={anbindungJetztAktion} zurueck={HIER} felder={{ id: a.id }}>
                          jetzt spiegeln
                        </Handlung>
                      )}
                    </>
                  ) : (
                    <NurLesend was="die Anbindung" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {laeufe.length > 0 && (
        <>
          <h2 style={{ fontSize: '1.05rem', margin: '2rem 0 0.25rem' }}>Letzte Läufe</h2>
          <table>
            <thead>
              <tr>
                <th style={zelle}>Beendet</th>
                <th style={zelle}>Dauer</th>
                <th style={zelle}>Ausgang</th>
                <th style={zelle}>Zählwerte</th>
              </tr>
            </thead>
            <tbody>
              {laeufe.map((l) => {
                const ausgang = AUSGANG[l.ausgang] ?? { text: l.ausgang, farbe: 'var(--farbe-text-leise)' }
                const dauer = Math.max(0, Math.round((l.beendetAm.getTime() - l.begonnenAm.getTime()) / 1000))
                const zeilen = Object.entries(l.zaehlwerte).filter(
                  ([, z]) => z.neu + z.geaendert + z.uebernommen + z.inaktiv + z.uebersprungen > 0,
                )
                return (
                  <tr key={l.id}>
                    <td className="klein">{seit(l.beendetAm)}</td>
                    <td className="klein">{dauer} s</td>
                    <td style={zelle}>
                      <Marke text={ausgang.text} farbe={ausgang.farbe} />
                      {l.fehler !== null && <div className="winzig" style={{ marginTop: '0.2rem' }}>{l.fehler}</div>}
                    </td>
                    <td style={zelle} className="winzig">
                      {zeilen.length === 0 ? (
                        <span className="leise">keine Änderung</span>
                      ) : (
                        zeilen.map(([t, z]) => (
                          <div key={t}>
                            {TABELLEN[t] ?? t}: {z.neu} neu, {z.geaendert} geändert
                            {z.uebernommen > 0 && <>, {z.uebernommen} übernommen</>}
                            {z.inaktiv > 0 && <>, {z.inaktiv} beendet</>}
                            {z.uebersprungen > 0 && <>, {z.uebersprungen} übersprungen</>}
                          </div>
                        ))
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}

      {darf.stammdaten && !hatAktive && (
        <>
          <h2 style={{ fontSize: '1.05rem', margin: '2rem 0 0.25rem' }}>Anbindung einrichten</h2>
          <Anlegen aktion={anbindungAnlegenAktion} zurueck={HIER} beschriftung="Anbindung einrichten">
            <Auswahl
              name="quelle"
              label="System"
              breite="14rem"
              optionen={Object.entries(QUELLEN).map(([wert, text]) => ({ wert, text }))}
            />
            <Eingabe name="bezeichnung" label="Bezeichnung" breite="14rem" pflicht />
            <Eingabe name="adresse" label="Adresse (https://….supabase.co)" breite="22rem" pflicht />
            <Eingabe name="externerMandant" label="Mandant im System" breite="20rem" pflicht />
            <Eingabe name="schluesselVariable" label="Umgebungsvariable (DMS_ANBINDUNG_…)" breite="16rem" pflicht />
            <Eingabe name="taktSekunden" label="Takt (s)" breite="6rem" wert="900" />
          </Anlegen>
          <p className="leise winzig">
            <strong>Hier gibt es kein Schlüsselfeld, und das ist Absicht.</strong> Eingetragen wird
            der <em>Name</em> einer Umgebungsvariablen; der Leseschlüssel selbst liegt auf dem
            Rechner, auf dem der Worker läuft. Ein Datenbankauszug gibt damit keinen Zugang zum
            Hausverwaltungssystem her. Der Schlüssel soll nur lesen dürfen — das DMS schreibt
            nie zurück, und ein Schlüssel, der es könnte, wäre ein Risiko ohne Nutzen. Der Name
            beginnt mit <code>DMS_ANBINDUNG_</code>, und die Adresse ist ein Supabase-Projekt:
            So kann eine Anbindung kein anderes Geheimnis des Servers an eine fremde Adresse
            schicken.
          </p>
        </>
      )}

      {darf.stammdaten && hatAktive && (
        <p className="leise winzig" style={{ marginTop: '1.5rem' }}>
          Ein Haus hat genau einen Wirt. Eine zweite Anbindung lässt sich erst einrichten, wenn
          die bestehende abgeschaltet ist.
        </p>
      )}

      <p className="leise winzig" style={{ marginTop: '1.5rem' }}>
        <strong>Anmeldung über den Wirt.</strong> Mit eingetragener Oberfläche öffnen gespiegelte
        Benutzer das DMS aus der Hausverwaltung heraus, ohne zweite Anmeldung: Die Hausverwaltung
        übergibt ihr Zugriffstoken an <code>/api/anmeldung/wirt</code>, das DMS prüft es gegen den
        Schlüssel des Projekts und legt seine eigene Sitzung an. Angenommen wird nur, was aus
        der eingetragenen Oberfläche kommt. Ein Benutzer entsteht dabei nie — der Spiegel hat
        ihn angelegt oder nicht, und Rechte vergibt das DMS. Das JWT-Geheimnis braucht nur ein
        Projekt, das seine Token noch symmetrisch signiert; sonst bleibt das Feld leer. Einrichten
        darf das nur, wer <em>Benutzer verwalten</em> darf: Wer bestimmt, mit welchem Token man
        hereinkommt, bestimmt, wer hereinkommt.
      </p>

      <p style={{ color: 'var(--farbe-text-leise)', fontSize: '0.8rem', marginTop: '1.5rem' }}>
        Die Anbindung arbeitet unter den Rechten dessen, der sie einrichtet. Sie braucht
        das Recht <em>Stammdaten pflegen</em>; Benutzer werden nur gespiegelt, wenn der Einrichter auch Benutzer
        verwalten darf — sonst bleiben sie von Hand gepflegt, und der Lauf sagt das als Befund.
        Gespiegelte Benutzer haben keine Rolle; Rechte vergibt das DMS.
      </p>
    </Seitenrahmen>
  )
}
