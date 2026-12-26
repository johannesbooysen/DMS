/**
 * Remas → DMS: die Zuordnung Feld für Feld, an **einer** Stelle (ADR 0012).
 *
 * Remas (`weghub-manager`) ist eine Lovable-Anwendung auf Supabase mit
 * deutschen Tabellennamen im Schema `public`. Hier steht, welche Tabellen
 * und Spalten das DMS dort erwartet (`FORM`) und wie eine Zeile zu einem
 * Datensatz der Schnittstelle wird. Die Funktionen sind rein — sie lesen
 * nichts und schreiben nichts — und werden gegen festgehaltene Zeilen
 * geprüft, nicht gegen die Datenbank von Remas.
 *
 * **Erst die Form prüfen, dann lesen.** `FORM` ist zugleich die Liste, die
 * der Adapter vor jedem Lauf gegen die Quelle hält: Fehlt eine Spalte,
 * bricht der Lauf laut ab, statt mit halben Zeilen weiterzumachen. Lovable
 * schreibt Schemata um; ein stiller Teilspiegel wäre schlimmer als keiner.
 *
 * **Datensparsamkeit.** Jede Spalte hier hat einen Abnehmer:
 *   objekte            Nummer, Name, Anschrift (Zuordnung im Text), Typ
 *                      (Verwaltungsart), Verantwortlicher (Zuständigkeit)
 *   einheiten          Nummer, Lage, Nutzung (Einheitstyp), MEA, Fläche
 *   personen           Name, E-Mail (Empfänger, Einsicht), Typ
 *   personen_einheiten Rolle, Zeitraum (Mietersicht)
 *   firmen             Name, USt-IdNr. (Kreditorabgleich), E-Mail
 *   profiles           Name, Kürzel (Schriftverkehr-Verteilung), E-Mail, aktiv
 *   tasks, projekte, versicherung_schaeden   Vorgänge: Titel, Status, Zeiten
 * Was Remas sonst führt — Telefon, Geburtsdatum, IBAN der Person, Bankdaten
 * des Objekts, Stundensätze — kommt nicht herüber.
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
} from '../quelle'

/** Was das DMS in Remas erwartet. Tabelle → Spalten. */
export const FORM = {
  objekte: ['id', 'tenant_id', 'objekt_nr', 'name', 'strasse', 'plz', 'ort', 'objekttyp', 'mitarbeiter_id', 'is_active'],
  einheiten: ['id', 'tenant_id', 'objekt_id', 'einheit_nr', 'lage', 'etage', 'nutzungsart', 'nutzungstyp', 'mea', 'flaeche_whg', 'flaeche_gew', 'is_active'],
  personen: ['id', 'tenant_id', 'display_name', 'email1', 'typ', 'is_active'],
  personen_einheiten: ['id', 'tenant_id', 'person_id', 'einheit_id', 'rolle', 'gueltig_von', 'gueltig_bis', 'is_active', 'created_at'],
  firmen: ['id', 'tenant_id', 'display_name', 'ust_idnr', 'email1', 'is_active'],
  profiles: ['id', 'tenant_id', 'user_id', 'vorname', 'nachname', 'kuerzel', 'email', 'is_active'],
  tasks: ['id', 'tenant_id', 'objekt_id', 'aufgabe', 'status', 'created_at', 'erledigt_am', 'is_active'],
  projekte: ['id', 'tenant_id', 'bezeichnung', 'status', 'start_datum', 'abgeschlossen_am', 'created_at', 'is_active'],
  projekt_objekte: ['id', 'tenant_id', 'projekt_id', 'objekt_id', 'ist_hauptobjekt', 'is_active'],
  versicherung_schaeden: ['id', 'tenant_id', 'objekt_id', 'kurzbeschreibung', 'schadennummer', 'status', 'schadendatum', 'created_at', 'is_active'],
} as const

export type RemasTabelle = keyof typeof FORM
export type Zeile = Record<string, unknown>

const text = (w: unknown): string | null => {
  if (w === null || w === undefined) return null
  const s = String(w).trim()
  return s === '' ? null : s
}
const zahl = (w: unknown): number | null => {
  if (w === null || w === undefined || w === '') return null
  const n = Number(w)
  return Number.isFinite(n) ? n : null
}
const aktiv = (w: unknown): boolean => w !== false
// Nur, was wie ein Datum aussieht: Ein unbrauchbarer Wert wuerde sonst in
// einer pg-Fehlermeldung mit dem Rohwert an der Anbindung stehen.
const datum = (w: unknown): string | null => {
  const s = text(w)?.slice(0, 10) ?? null
  return s !== null && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}
const zeitpunkt = (w: unknown): string | null => {
  const s = text(w)
  return s !== null && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s) ? s : null
}
const heute = (): string => new Date().toISOString().slice(0, 10)

export function objekt(r: Zeile): Quellobjekt {
  const typ = (text(r['objekttyp']) ?? '').toLowerCase()
  const verwaltungsart: Quellobjekt['verwaltungsart'] = typ.includes('miet')
    ? 'miet'
    : typ.includes('sonder') || typ === 'se'
      ? 'se'
      : 'weg'
  const anschrift = [text(r['strasse']), [text(r['plz']), text(r['ort'])].filter(Boolean).join(' ') || null]
    .filter(Boolean)
    .join(', ')
  return {
    externeId: String(r['id']),
    nummer: text(r['objekt_nr']) ?? String(r['id']),
    bezeichnung: text(r['name']) ?? text(r['objekt_nr']) ?? 'Ohne Bezeichnung',
    adresse: anschrift === '' ? null : anschrift,
    verwaltungsart,
    aktiv: aktiv(r['is_active']),
  }
}

export function einheit(r: Zeile): Quelleinheit {
  const nutzung = `${text(r['nutzungsart']) ?? ''} ${text(r['nutzungstyp']) ?? ''}`.toLowerCase()
  const typ: Quelleinheit['typ'] = /stellplatz|garage|carport|tg\b/.test(nutzung)
    ? 'stellplatz'
    : /gewerbe|laden|b[üu]ro|praxis|lager/.test(nutzung)
      ? 'gewerbe'
      : /wohn/.test(nutzung)
        ? 'wohnung'
        : 'sonstige'
  return {
    externeId: String(r['id']),
    objektExterneId: String(r['objekt_id']),
    nummer: text(r['einheit_nr']) ?? String(r['id']),
    lage: text(r['lage']) ?? text(r['etage']),
    typ,
    mea: zahl(r['mea']),
    wohnflaeche: zahl(r['flaeche_whg']) ?? zahl(r['flaeche_gew']),
  }
}

/** Die Rolle in Remas (`personen_einheiten.rolle`) als Bezugsart des DMS. */
export function bezugsart(rolle: unknown): Quellbezug['art'] {
  const r = (text(rolle) ?? '').toLowerCase()
  if (r.endsWith('eigentuemer') || r.endsWith('eigentümer')) return 'eigentuemer'
  if (r.endsWith('mieter')) return 'mieter'
  return 'sonstige'
}

/**
 * Die Art einer Person ergibt sich aus ihren Bezügen: Wer irgendwo
 * Eigentümer ist, ist Eigentümer; sonst Mieter; sonst sonstige. Remas kennt
 * nur `person`/`firma`, und eine Firma als Eigentümerin ist eine Eigentümerin.
 */
export function person(r: Zeile, arten: ReadonlyMap<string, Quellperson['art']>): Quellperson {
  return {
    externeId: String(r['id']),
    name: text(r['display_name']) ?? 'Ohne Namen',
    email: text(r['email1']),
    art: arten.get(String(r['id'])) ?? 'sonstige',
  }
}

export function personenarten(bezuege: readonly Zeile[]): Map<string, Quellperson['art']> {
  const arten = new Map<string, Quellperson['art']>()
  for (const b of bezuege) {
    if (b['is_active'] === false) continue
    const art = bezugsart(b['rolle'])
    const id = String(b['person_id'])
    const bisher = arten.get(id)
    if (art === 'eigentuemer' || (art === 'mieter' && bisher !== 'eigentuemer') || !bisher) {
      arten.set(id, art)
    }
  }
  return arten
}

/**
 * Ein Bezug braucht im DMS einen Beginn (`person_bezug.gueltig_von not null`).
 * Fehlt er in Remas, gilt der Tag, an dem Remas den Bezug angelegt hat —
 * "seit mindestens" ist belegbar, ein erfundenes Datum nicht. Fehlt auch
 * der, bleibt der Bezug aus (null).
 *
 * Ein in Remas **deaktivierter** Bezug ist ein beendeter: Sein Ende ist das
 * eingetragene `gueltig_bis`, sonst der heutige Tag. Deshalb liest die
 * Quelle die Bezuege **mit** den inaktiven — ein ausgezogener Mieter mit
 * echtem Auszugsdatum bekaeme sonst den Lauftag als Ende, und die
 * Mietersicht haengt genau an diesem Datum.
 */
export function bezug(r: Zeile): Quellbezug | null {
  const von = datum(r['gueltig_von']) ?? datum(r['created_at'])
  if (von === null) return null
  const bis = datum(r['gueltig_bis'])
  const beendet = r['is_active'] === false
  const ende = beendet ? (bis ?? heute()) : bis
  return {
    externeId: String(r['id']),
    personExterneId: String(r['person_id']),
    einheitExterneId: String(r['einheit_id']),
    art: bezugsart(r['rolle']),
    gueltigVon: von,
    gueltigBis: ende !== null && ende < von ? von : ende,
  }
}

export function firma(r: Zeile): Quellfirma {
  return {
    externeId: String(r['id']),
    name: text(r['display_name']) ?? 'Ohne Namen',
    ustId: text(r['ust_idnr']),
    email: text(r['email1']),
    aktiv: aktiv(r['is_active']),
  }
}

/** Ein Profil ohne E-Mail ist kein Benutzer des DMS (`benutzer.email not null`). */
export function benutzer(r: Zeile): Quellbenutzer | null {
  const email = text(r['email'])
  const userId = text(r['user_id'])
  if (email === null || userId === null) return null
  const name = `${text(r['vorname']) ?? ''} ${text(r['nachname']) ?? ''}`.trim()
  return {
    externeId: userId,
    name: name === '' ? email : name,
    email,
    kuerzel: text(r['kuerzel']),
    aktiv: aktiv(r['is_active']),
  }
}

/**
 * `objekte.mitarbeiter_id` zeigt auf `profiles.id`; der Benutzer im DMS trägt
 * `profiles.user_id`. Die Kennung der Zustaendigkeit ist **Objekt und
 * Person**: Wechselt die Verantwortliche, endet die alte Zeile beim
 * Verschwinden und die neue entsteht datiert — die Geschichte, auf der die
 * Sichtbarkeit beruht, bleibt. Eine Kennung nur aus dem Objekt haette die
 * Vorgaengerin ueberschrieben.
 */
export function zustaendigkeit(
  objektZeile: Zeile,
  profileNachId: ReadonlyMap<string, Zeile>,
): Quellzustaendigkeit | null {
  const mitarbeiter = text(objektZeile['mitarbeiter_id'])
  if (mitarbeiter === null) return null
  const profil = profileNachId.get(mitarbeiter)
  const userId = profil ? text(profil['user_id']) : null
  if (userId === null) return null
  return {
    externeId: `${String(objektZeile['id'])}:${userId}`,
    objektExterneId: String(objektZeile['id']),
    benutzerExterneId: userId,
  }
}

/** Was Remas deaktiviert (`is_active = false`), ist fuer das DMS abgeschlossen -- sonst bliebe es fuer immer offen. */
function vorgangsstatus(status: unknown, abgeschlossenAm: unknown, aktiv: unknown = true): Quellvorgang['status'] {
  if (aktiv === false) return 'abgeschlossen'
  if (text(abgeschlossenAm) !== null) return 'abgeschlossen'
  const s = (text(status) ?? '').toLowerCase()
  if (/abgeschlossen|erledigt|geschlossen|reguliert|storniert/.test(s)) return 'abgeschlossen'
  if (/warte|blockiert|pausiert|zurueckgestellt|zurückgestellt/.test(s)) return 'wartend'
  return 'offen'
}

export function aufgabe(r: Zeile): Quellvorgang {
  return {
    externeId: `task:${String(r['id'])}`,
    objektExterneId: String(r['objekt_id']),
    art: 'aufgabe',
    bezeichnung: text(r['aufgabe']) ?? 'Aufgabe',
    status: vorgangsstatus(r['status'], r['erledigt_am'], r['is_active']),
    eroeffnetAm: zeitpunkt(r['created_at']),
    abgeschlossenAm: zeitpunkt(r['erledigt_am']),
  }
}

/** Ein Projekt hängt über `projekt_objekte` an Objekten; genommen wird das Hauptobjekt, sonst das erste. */
export function projekt(r: Zeile, projektObjekte: readonly Zeile[]): Quellvorgang | null {
  const eigene = projektObjekte.filter(
    (po) => String(po['projekt_id']) === String(r['id']) && po['is_active'] !== false,
  )
  const haupt = eigene.find((po) => po['ist_hauptobjekt'] === true) ?? eigene[0]
  if (!haupt) return null
  return {
    externeId: `projekt:${String(r['id'])}`,
    objektExterneId: String(haupt['objekt_id']),
    art: 'projekt',
    bezeichnung: text(r['bezeichnung']) ?? 'Projekt',
    status: vorgangsstatus(r['status'], r['abgeschlossen_am'], r['is_active']),
    eroeffnetAm: zeitpunkt(r['start_datum']) ?? zeitpunkt(r['created_at']),
    abgeschlossenAm: zeitpunkt(r['abgeschlossen_am']),
  }
}

export function schaden(r: Zeile): Quellvorgang {
  const nummer = text(r['schadennummer'])
  return {
    externeId: `schaden:${String(r['id'])}`,
    objektExterneId: String(r['objekt_id']),
    art: 'schadensfall',
    bezeichnung: text(r['kurzbeschreibung']) ?? (nummer ? `Schaden ${nummer}` : 'Schaden'),
    status: vorgangsstatus(r['status'], null, r['is_active']),
    eroeffnetAm: zeitpunkt(r['schadendatum']) ?? zeitpunkt(r['created_at']),
    abgeschlossenAm: null,
  }
}
