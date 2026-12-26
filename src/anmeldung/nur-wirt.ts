/**
 * Ein Haus, das sich nur über die Hausverwaltung anmeldet.
 *
 * Ohne Entra-Registrierung und ohne Entwicklungsanmeldung bricht `anbieter()`
 * ab -- mit Absicht (ADR 0004): kein stiller Rückfall. Ein Haus, dessen
 * Benutzer alle über das Token des Wirts hereinkommen (ADR 0012), braucht
 * aber gar keinen eigenen Anbieter. Dafür steht dieser: Er meldet niemanden
 * an. Der Knopf „Anmelden" führt auf die Anmeldeseite zurück mit dem
 * Hinweis, das DMS aus der Hausverwaltung zu öffnen; die Abmeldung beendet
 * die DMS-Sitzung, mehr gibt es nicht zu beenden.
 *
 * Gewählt wird er ausdrücklich über `DMS_ANMELDUNG=wirt`, nie durch das
 * Fehlen von etwas anderem.
 */

import {
  AnmeldungAbgelehnt,
  type Anmeldebeginn,
  type Identitaet,
  type Identitaetsanbieter,
} from './anbieter'

export const ANBIETER_NUR_WIRT = 'wirt'

export class NurWirtAnbieter implements Identitaetsanbieter {
  readonly name = ANBIETER_NUR_WIRT

  async beginnen(_rueckkehrUrl: string, _zurueckNach: string): Promise<Anmeldebeginn> {
    return {
      ziel: '/anmeldung?grund=nur_wirt',
      zustand: { state: '', nonce: '', pkceVerifier: '', zurueckNach: '/' },
    }
  }

  async abschliessen(): Promise<Identitaet> {
    throw new AnmeldungAbgelehnt(
      'Die Anmeldung erfolgt über die Hausverwaltung.',
      'nur_wirt',
    )
  }
}
