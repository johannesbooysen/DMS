/**
 * Remas als Stammdatenquelle — gelesen über die Supabase-Schnittstelle
 * (PostgREST), nur lesend, je Mandant mit eigenem Schlüssel (ADR 0012).
 *
 * Kein zusätzliches Paket: Die REST-Schnittstelle ist `GET
 * /rest/v1/<tabelle>?select=…`, und `fetch` hat Node. Der Schlüssel kommt
 * aus der Umgebung ([index.ts](../index.ts)), nie aus der Datenbank, und
 * gehört ein Leseschlüssel zu sein — mit einem Service-Schlüssel sähe der
 * Adapter alle Mandanten des Wirts, deshalb filtert er **immer** auf
 * `tenant_id` des angebundenen Mandanten, auch wenn der Schlüssel schon
 * eingrenzt.
 *
 * **Erst die Form prüfen.** `formPruefen` fragt jede Tabelle aus `FORM` mit
 * `limit=0` ab; PostgREST antwortet mit 400 und dem Spaltennamen, wenn eine
 * Spalte fehlt, mit 404, wenn die Tabelle fehlt. Die Antwort enthält keine
 * Daten, nur Namen von Spalten — sie darf in den Befund.
 *
 * Gelesen wird seitenweise (`limit`/`offset`, nach `id` sortiert), damit
 * ein Haus mit fünftausend Personen nicht in einer Antwort kommt.
 */

import {
  QuelleNichtErreichbar,
  type Quellbenutzer,
  type Quellbezug,
  type Quelleinheit,
  type Quellfirma,
  type Quellobjekt,
  type Quellperson,
  type Quellvorgang,
  type Quellzustaendigkeit,
  type Stammdatenquelle,
} from '../quelle'
import * as zu from './zuordnung'
import { FORM, type RemasTabelle, type Zeile } from './zuordnung'

export interface RemasZugang {
  /** Adresse des Supabase-Projekts, z. B. https://xyz.supabase.co */
  adresse: string
  /** Leseschlüssel (apikey + Bearer). */
  schluessel: string
  /** `tenant_id` des Mandanten im Wirt. */
  mandant: string
  /** Für Tests: ein eigenes `fetch`. */
  holen?: typeof fetch
  seitengroesse?: number
}

export class RemasQuelle implements Stammdatenquelle {
  readonly name = 'remas' as const
  private readonly holen: typeof fetch
  private readonly seite: number
  private profile: Map<string, Zeile> | null = null
  private bezugszeilen: Zeile[] | null = null

  constructor(private readonly zugang: RemasZugang) {
    this.holen = zugang.holen ?? fetch
    this.seite = zugang.seitengroesse ?? 1000
  }

  private adresse(tabelle: string, abfrage: string): string {
    const basis = this.zugang.adresse.replace(/\/+$/, '')
    return `${basis}/rest/v1/${tabelle}?${abfrage}`
  }

  private async antwort(url: string): Promise<Response> {
    let antwort: Response
    try {
      antwort = await this.holen(url, {
        headers: {
          apikey: this.zugang.schluessel,
          Authorization: `Bearer ${this.zugang.schluessel}`,
          Accept: 'application/json',
        },
      })
    } catch {
      // Keine Adresse in der Meldung: Sie steht an der Anbindung, wo sie hingehört.
      throw new QuelleNichtErreichbar('Die Quelle antwortet nicht (Netz oder Adresse).')
    }
    if (antwort.status === 401 || antwort.status === 403) {
      throw new QuelleNichtErreichbar('Die Quelle weist den Schlüssel ab.')
    }
    return antwort
  }

  async formPruefen(): Promise<string[]> {
    const abweichungen: string[] = []
    for (const tabelle of Object.keys(FORM) as RemasTabelle[]) {
      const spalten = FORM[tabelle].join(',')
      const antwort = await this.antwort(this.adresse(tabelle, `select=${spalten}&limit=0`))
      if (antwort.ok) continue
      if (antwort.status === 404) {
        abweichungen.push(`${tabelle}: Tabelle fehlt`)
        continue
      }
      // PostgREST: {"message":"column einheiten.mea does not exist", ...}
      // Nur der Spaltenname, keine Daten -- darf in den Befund.
      let meldung = `Antwort ${antwort.status}`
      try {
        const k = (await antwort.json()) as { message?: unknown }
        if (typeof k.message === 'string') meldung = k.message.slice(0, 160)
      } catch {
        // keine JSON-Antwort: der Statuscode genügt
      }
      abweichungen.push(`${tabelle}: ${meldung}`)
    }
    return abweichungen
  }

  private async *zeilen(tabelle: RemasTabelle, nurAktive: boolean): AsyncIterable<Zeile> {
    const spalten = FORM[tabelle].join(',')
    const filter = `tenant_id=eq.${encodeURIComponent(this.zugang.mandant)}${nurAktive ? '&is_active=eq.true' : ''}`
    for (let offset = 0; ; offset += this.seite) {
      const antwort = await this.antwort(
        this.adresse(tabelle, `select=${spalten}&${filter}&order=id&limit=${this.seite}&offset=${offset}`),
      )
      if (!antwort.ok) {
        throw new QuelleNichtErreichbar(`Die Quelle antwortet auf ${tabelle} mit Status ${antwort.status}.`)
      }
      let seite: Zeile[]
      try {
        seite = (await antwort.json()) as Zeile[]
      } catch {
        // Kein Ausschnitt der Antwort in der Meldung: Node zitiert ihn sonst.
        throw new QuelleNichtErreichbar(`Die Quelle antwortet auf ${tabelle} nicht mit lesbarem JSON.`)
      }
      if (!Array.isArray(seite)) {
        throw new QuelleNichtErreichbar(`Die Quelle antwortet auf ${tabelle} nicht mit einer Liste.`)
      }
      for (const z of seite) yield z
      if (seite.length < this.seite) return
    }
  }

  private async alle(tabelle: RemasTabelle, nurAktive: boolean): Promise<Zeile[]> {
    const liste: Zeile[] = []
    for await (const z of this.zeilen(tabelle, nurAktive)) liste.push(z)
    return liste
  }

  private async profileLaden(): Promise<Map<string, Zeile>> {
    if (this.profile === null) {
      this.profile = new Map((await this.alle('profiles', false)).map((p) => [String(p['id']), p]))
    }
    return this.profile
  }

  private async bezuegeLaden(): Promise<Zeile[]> {
    // Mit den inaktiven: Ein deaktivierter Bezug ist ein beendeter, und sein
    // Ende steht in Remas (zuordnung.bezug).
    if (this.bezugszeilen === null) this.bezugszeilen = await this.alle('personen_einheiten', false)
    return this.bezugszeilen
  }

  // Objekte, Firmen und Profile kommen **mit** ihren inaktiven, damit das DMS
  // "inaktiv" zeigt statt "verschwunden"; alles andere nur aktiv -- was dort
  // wegfällt, bekommt im Spiegel ein Ende.
  async *objekte(): AsyncIterable<Quellobjekt> {
    for await (const z of this.zeilen('objekte', false)) yield zu.objekt(z)
  }

  async *einheiten(): AsyncIterable<Quelleinheit> {
    for await (const z of this.zeilen('einheiten', true)) yield zu.einheit(z)
  }

  async *personen(): AsyncIterable<Quellperson> {
    const arten = zu.personenarten(await this.bezuegeLaden())
    for await (const z of this.zeilen('personen', true)) yield zu.person(z, arten)
  }

  async *bezuege(): AsyncIterable<Quellbezug> {
    for (const z of await this.bezuegeLaden()) {
      const b = zu.bezug(z)
      if (b !== null) yield b
    }
  }

  async *firmen(): AsyncIterable<Quellfirma> {
    for await (const z of this.zeilen('firmen', false)) yield zu.firma(z)
  }

  async *benutzer(): AsyncIterable<Quellbenutzer> {
    for (const z of (await this.profileLaden()).values()) {
      const b = zu.benutzer(z)
      if (b !== null) yield b
    }
  }

  async *zustaendigkeiten(): AsyncIterable<Quellzustaendigkeit> {
    const profile = await this.profileLaden()
    for await (const z of this.zeilen('objekte', true)) {
      const s = zu.zustaendigkeit(z, profile)
      if (s !== null) yield s
    }
  }

  // Vorgaenge mit den inaktiven: Was Remas deaktiviert, wird hier
  // abgeschlossen statt fuer immer offen zu bleiben.
  async *vorgaenge(): AsyncIterable<Quellvorgang> {
    for await (const z of this.zeilen('tasks', false)) yield zu.aufgabe(z)
    const projektObjekte = await this.alle('projekt_objekte', true)
    for await (const z of this.zeilen('projekte', false)) {
      const p = zu.projekt(z, projektObjekte)
      if (p !== null) yield p
    }
    for await (const z of this.zeilen('versicherung_schaeden', false)) yield zu.schaden(z)
  }
}
