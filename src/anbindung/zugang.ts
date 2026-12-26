/**
 * Was eine Anbindung als Ziel und als Schlüsselquelle nennen darf.
 *
 * Vom Reviewer gefunden: Wer in irgendeinem Mandanten Stammdaten pflegt,
 * hätte eine Anbindung mit `adresse = https://angreifer.example` und
 * `schluessel_variable = DATABASE_URL` anlegen können — und der Worker hätte
 * beim nächsten Takt den Wert dieser Variablen als Bearer dorthin geschickt.
 * Jedes Geheimnis des Workers, an jede Adresse, aus jedem Mandanten.
 *
 * Deshalb zwei Grenzen, beide serverseitig und an **zwei** Stellen geprüft —
 * beim Anlegen und noch einmal im Worker vor dem Lesen, weil eine
 * Datenbankzeile keine vertrauenswürdige Eingabe ist:
 *
 *   * Die Umgebungsvariable trägt das Präfix `DMS_ANBINDUNG_`. Was den
 *     Worker sonst konfiguriert (`DATABASE_URL`, `SMTP_URL`, S3-Zugänge,
 *     Passwörter der Eingangsquellen), ist damit unerreichbar.
 *   * Die Adresse ist ein Supabase-Projekt (`https://<projekt>.supabase.co`),
 *     oder ein Wirt aus `DMS_ANBINDUNG_HOSTS` (Komma-Liste von Hostnamen,
 *     für selbst gehostete Instanzen). Nie „alles".
 */

const VARIABLE = /^DMS_ANBINDUNG_[A-Z0-9_]+$/

export function variableErlaubt(name: string): boolean {
  return VARIABLE.test(name)
}

export function erlaubteHosts(): string[] {
  return (process.env['DMS_ANBINDUNG_HOSTS'] ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => h !== '')
}

/** Gibt den Grund zurück, wenn die Adresse nicht in Frage kommt; sonst null. */
export function adresseAbgelehnt(adresse: string): string | null {
  let url: URL
  try {
    url = new URL(adresse)
  } catch {
    return 'Die Adresse ist keine gültige URL.'
  }
  if (url.protocol !== 'https:') {
    return 'Die Adresse muss mit https:// beginnen — ein Leseschlüssel geht nicht unverschlüsselt über die Leitung.'
  }
  if (url.username !== '' || url.password !== '') {
    return 'Die Adresse darf keine Zugangsdaten enthalten.'
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    return 'Die Adresse ist nur der Ursprung des Projekts, ohne Pfad.'
  }
  const host = url.hostname.toLowerCase()
  if (/^[a-z0-9-]+\.supabase\.co$/.test(host)) return null
  if (erlaubteHosts().includes(host)) return null
  return 'Die Adresse muss ein Supabase-Projekt sein (https://<projekt>.supabase.co) oder in DMS_ANBINDUNG_HOSTS stehen.'
}

/**
 * Der Ursprung der Oberfläche des Wirts, von dem Anmeldungen kommen dürfen.
 *
 * Nur ein Ursprung (Schema, Host, Port), kein Pfad: Verglichen wird mit dem
 * `Origin`-Kopf des Browsers, und der hat keinen Pfad. Hier gilt keine
 * Host-Grenze wie bei der Adresse -- die Oberfläche eines Lovable-Wirts
 * liegt auf einer eigenen Domäne, und von hier aus wird nichts dorthin
 * geschickt; die Prüfung ist eingehend.
 */
export function oberflaecheAbgelehnt(oberflaeche: string): string | null {
  let url: URL
  try {
    url = new URL(oberflaeche)
  } catch {
    return 'Die Adresse der Oberfläche ist keine gültige URL.'
  }
  if (url.protocol !== 'https:') return 'Die Oberfläche des Wirts muss über https:// erreichbar sein.'
  if (url.username !== '' || url.password !== '') return 'Die Adresse der Oberfläche darf keine Zugangsdaten enthalten.'
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    return 'Die Adresse der Oberfläche ist nur der Ursprung (https://host), ohne Pfad.'
  }
  return null
}
