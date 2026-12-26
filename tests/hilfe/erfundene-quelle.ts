/**
 * Eine Stammdatenquelle aus dem Nichts — für die Tests des Spiegels.
 *
 * Der Spiegel wird gegen eine erfundene Quelle geprüft, nie gegen einen
 * echten Wirt (CLAUDE.md, Konnektor-Regeln). Die Daten sind synthetisch;
 * Namen und Adressen gibt es nicht.
 */

import type {
  Quellbenutzer,
  Quellbezug,
  Quelleinheit,
  Quellfirma,
  Quellobjekt,
  Quellperson,
  Quellvorgang,
  Quellzustaendigkeit,
  Stammdatenquelle,
} from '../../src/anbindung/quelle'

async function* aus<T>(liste: readonly T[]): AsyncIterable<T> {
  for (const x of liste) yield x
}

export class ErfundeneQuelle implements Stammdatenquelle {
  readonly name = 'remas' as const
  abweichungen: string[] = []
  objekteListe: Quellobjekt[] = []
  einheitenListe: Quelleinheit[] = []
  personenListe: Quellperson[] = []
  bezuegeListe: Quellbezug[] = []
  firmenListe: Quellfirma[] = []
  benutzerListe: Quellbenutzer[] = []
  zustaendigkeitenListe: Quellzustaendigkeit[] = []
  vorgaengeListe: Quellvorgang[] = []

  async formPruefen(): Promise<string[]> {
    return this.abweichungen
  }
  objekte() { return aus(this.objekteListe) }
  einheiten() { return aus(this.einheitenListe) }
  personen() { return aus(this.personenListe) }
  bezuege() { return aus(this.bezuegeListe) }
  firmen() { return aus(this.firmenListe) }
  benutzer() { return aus(this.benutzerListe) }
  zustaendigkeiten() { return aus(this.zustaendigkeitenListe) }
  vorgaenge() { return aus(this.vorgaengeListe) }
}

/** Ein kleines Haus: zwei Objekte, drei Einheiten, zwei Personen, eine Firma, zwei Benutzer. */
export function kleinesHaus(): ErfundeneQuelle {
  const q = new ErfundeneQuelle()
  q.objekteListe = [
    { externeId: 'erf-o1', nummer: 'ERF-1', bezeichnung: 'Erfundene Straße 1', adresse: 'Erfundene Straße 1, 00000 Nirgends', verwaltungsart: 'weg', aktiv: true },
    { externeId: 'erf-o2', nummer: 'ERF-2', bezeichnung: 'Erfundener Weg 2', adresse: null, verwaltungsart: 'miet', aktiv: true },
  ]
  q.einheitenListe = [
    { externeId: 'erf-e1', objektExterneId: 'erf-o1', nummer: 'WE 1', lage: 'EG links', typ: 'wohnung', mea: 250.5, wohnflaeche: 72.3 },
    { externeId: 'erf-e2', objektExterneId: 'erf-o1', nummer: 'WE 2', lage: null, typ: 'gewerbe', mea: 300, wohnflaeche: null },
    { externeId: 'erf-e3', objektExterneId: 'erf-o2', nummer: 'TG 7', lage: null, typ: 'stellplatz', mea: null, wohnflaeche: null },
  ]
  q.personenListe = [
    { externeId: 'erf-p1', name: 'Erfundene Eigentümerin', email: 'p1@erfunden.invalid', art: 'eigentuemer' },
    { externeId: 'erf-p2', name: 'Erfundener Mieter', email: null, art: 'mieter' },
  ]
  q.bezuegeListe = [
    { externeId: 'erf-b1', personExterneId: 'erf-p1', einheitExterneId: 'erf-e1', art: 'eigentuemer', gueltigVon: '2019-01-01', gueltigBis: null },
    { externeId: 'erf-b2', personExterneId: 'erf-p2', einheitExterneId: 'erf-e1', art: 'mieter', gueltigVon: '2024-03-01', gueltigBis: null },
  ]
  q.firmenListe = [
    { externeId: 'erf-f1', name: 'Erfundene Haustechnik GmbH', ustId: 'DE000000001', email: 'f1@erfunden.invalid', aktiv: true },
  ]
  q.benutzerListe = [
    { externeId: 'erf-u1', name: 'Erfundene Verwalterin', email: 'u1@erfunden.invalid', kuerzel: 'ERFQ', aktiv: true },
    { externeId: 'erf-u2', name: 'Erfundener Kollege', email: 'u2@erfunden.invalid', kuerzel: null, aktiv: true },
  ]
  q.zustaendigkeitenListe = [
    { externeId: 'erf-o1:erf-u1', objektExterneId: 'erf-o1', benutzerExterneId: 'erf-u1' },
  ]
  q.vorgaengeListe = [
    { externeId: 'task:erf-t1', objektExterneId: 'erf-o1', art: 'aufgabe', bezeichnung: 'Dach prüfen', status: 'offen', eroeffnetAm: '2026-12-01T09:00:00Z', abgeschlossenAm: null },
    { externeId: 'schaden:erf-s1', objektExterneId: 'erf-o2', art: 'schadensfall', bezeichnung: 'Wasserschaden Keller', status: 'wartend', eroeffnetAm: '2026-11-15T08:00:00Z', abgeschlossenAm: null },
  ]
  return q
}
