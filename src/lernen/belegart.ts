/**
 * Belegart aus dem Inhalt erkennen.
 *
 * Bis hierher kam die Belegart vom Eingangsweg: Ein Upload war eine
 * Rechnung, eine Eingangsquelle trug ihre Belegart als Stammdatum. Ein
 * Angebot oder eine Mahnung lief damit als Rechnung durch die sachliche
 * Pruefung -- und fiel erst auf, wenn jemand nach der Rechnungsnummer
 * suchte, die es nicht gibt.
 *
 * Dieselbe Bauart wie bei Objekt und Kategorie (`zuordnung.ts`,
 * `kategorie.ts`): deterministische Woerter, gewichtet, und eine Ampel.
 * Kein Modell -- die Belegart steht auf dem Papier, meist in der ersten
 * Zeile, und ein Modell wuerde raten, wo Lesen genuegt.
 *
 * Die Reihenfolge ist die eigentliche Aussage:
 *
 *   1. **Mahnung und Gutschrift schlagen Rechnung.** Beide nennen die
 *      Rechnung, auf die sie sich beziehen -- das Wort "Rechnung" allein
 *      macht daraus keine.
 *   2. **Rechnung schlaegt Schriftverkehr**, sobald eine Rechnungsnummer
 *      oder ein Rechnungsdatum da ist: Ein Schreiben hat keine.
 *   3. **Schriftverkehr** braucht ein starkes Merkmal (Angebot,
 *      Kostenvoranschlag, Auftragsbestaetigung, Lieferschein,
 *      Maengelanzeige, Kuendigung). "Sehr geehrte Damen und Herren" steht
 *      auf jeder zweiten Rechnung und zaehlt deshalb kaum.
 *
 * **Gruen wird nur, was eindeutig ist**: ein klarer Sieger mit Abstand.
 * Alles andere ist ein Hinweis, der am Beleg steht, aber nichts umstellt.
 * Und der Kopf des Belegs zaehlt doppelt: Was oben steht, ist der Titel.
 */

export type ErkennbareBelegart = 'rechnung' | 'gutschrift' | 'mahnung' | 'schriftverkehr' | 'dauerakte'

export interface Belegartvorschlag {
  belegart: ErkennbareBelegart | null
  sicherheit: 'gruen' | 'orange' | 'rot'
  /** Fuer Anzeige und Protokoll: "erkannt am Inhalt: „Mahnung“, „Mahngebühr“". */
  begruendung: string
  /** Punkte je Belegart -- fuer Tests und die Anzeige der Unsicherheit. */
  punkte: Record<ErkennbareBelegart, number>
}

interface Merkmal {
  muster: RegExp
  gewicht: number
  /** Wie das Merkmal in der Begruendung heisst. */
  name: string
}

const MERKMALE: Record<ErkennbareBelegart, Merkmal[]> = {
  mahnung: [
    { muster: /\bmahnung\b/i, gewicht: 3, name: 'Mahnung' },
    { muster: /zahlungserinnerung/i, gewicht: 3, name: 'Zahlungserinnerung' },
    { muster: /mahngeb[üu]hr/i, gewicht: 2, name: 'Mahngebühr' },
    { muster: /verzugszins/i, gewicht: 2, name: 'Verzugszinsen' },
    { muster: /inkasso/i, gewicht: 2, name: 'Inkasso' },
    { muster: /[üu]berf[äa]llig/i, gewicht: 1, name: 'überfällig' },
    { muster: /noch nicht (bei uns )?eingegangen|kein(en)? zahlungseingang/i, gewicht: 1, name: 'kein Zahlungseingang' },
  ],
  gutschrift: [
    { muster: /\bgutschrift\b/i, gewicht: 3, name: 'Gutschrift' },
    { muster: /gutschrifts?(nummer|-?nr|betrag)/i, gewicht: 2, name: 'Gutschriftsnummer' },
    { muster: /stornorechnung|rechnungskorrektur/i, gewicht: 3, name: 'Rechnungskorrektur' },
    { muster: /credit note/i, gewicht: 3, name: 'Credit Note' },
  ],
  rechnung: [
    { muster: /\brechnung\b/i, gewicht: 1, name: 'Rechnung' },
    { muster: /rechnungs\s?(nummer|-?nr)/i, gewicht: 2, name: 'Rechnungsnummer' },
    { muster: /rechnungsdatum/i, gewicht: 2, name: 'Rechnungsdatum' },
    { muster: /\binvoice\b/i, gewicht: 2, name: 'Invoice' },
    { muster: /zahlbar (bis|innerhalb|sofort)|zahlungsziel|f[äa]llig am/i, gewicht: 1, name: 'Zahlungsziel' },
    { muster: /ust-?id|umsatzsteuer|mwst|netto|brutto/i, gewicht: 1, name: 'Steuerangaben' },
  ],
  schriftverkehr: [
    { muster: /\bangebot(s|-)?(nummer|nr\.?|\b)/i, gewicht: 3, name: 'Angebot' },
    { muster: /kostenvoranschlag/i, gewicht: 3, name: 'Kostenvoranschlag' },
    { muster: /auftragsbest[äa]tigung/i, gewicht: 3, name: 'Auftragsbestätigung' },
    { muster: /lieferschein/i, gewicht: 3, name: 'Lieferschein' },
    { muster: /m[äa]ngelanzeige|m[äa]ngelr[üu]ge|schadensmeldung/i, gewicht: 3, name: 'Mängelanzeige' },
    { muster: /k[üu]ndigung/i, gewicht: 2, name: 'Kündigung' },
    { muster: /\bprotokoll\b|einladung zur/i, gewicht: 2, name: 'Protokoll oder Einladung' },
    { muster: /sehr geehrte|mit freundlichen gr[üu]ßen/i, gewicht: 1, name: 'Anschreiben' },
  ],
  // Eine Dauerakte liegt, sie wird nicht bearbeitet (ADR 0011): Urkunden und
  // Vertraege mit starken, seltenen Woertern. Ein Versicherungsschein nennt
  // seine Police und ist keine Rechnung -- eine Versicherungsrechnung nennt
  // sie auch, hat aber eine Rechnungsnummer, und die entscheidet.
  dauerakte: [
    { muster: /teilungserkl[äa]rung/i, gewicht: 3, name: 'Teilungserklärung' },
    { muster: /gemeinschaftsordnung|hausordnung/i, gewicht: 3, name: 'Gemeinschafts- oder Hausordnung' },
    { muster: /verwaltervertrag|verwalterbestellung/i, gewicht: 3, name: 'Verwaltervertrag' },
    { muster: /\bmietvertrag\b|wohnraummietvertrag|gewerbemietvertrag/i, gewicht: 3, name: 'Mietvertrag' },
    { muster: /versicherungsschein|versicherungspolice|\bpolice\b/i, gewicht: 3, name: 'Versicherungsschein' },
    { muster: /wartungsvertrag|hausmeistervertrag|dienstleistungsvertrag|werkvertrag/i, gewicht: 3, name: 'Wartungs- oder Dienstleistungsvertrag' },
    { muster: /energieausweis/i, gewicht: 3, name: 'Energieausweis' },
    { muster: /baugenehmigung|abgeschlossenheitsbescheinigung/i, gewicht: 3, name: 'Baugenehmigung' },
    { muster: /grundbuch(auszug|blatt)/i, gewicht: 3, name: 'Grundbuchauszug' },
    { muster: /garantieurkunde|gew[äa]hrleistungsurkunde|garantiezertifikat/i, gewicht: 3, name: 'Garantieurkunde' },
    { muster: /vertragslaufzeit|laufzeit (des|dieses) vertrag|vertragsbeginn|g[üu]ltig ab/i, gewicht: 1, name: 'Laufzeit' },
  ],
}

/** Wie viele Zeichen vom Anfang der ersten Seite als Kopf gelten -- dort steht der Titel. */
const KOPFLAENGE = 400

import { belegartName } from '../belegarten'
export { belegartName }

export function belegartErkennen(seiten: ReadonlyArray<{ seite: number; text: string }>): Belegartvorschlag {
  // Die ersten beiden Seiten genuegen: Der Titel steht vorn, und ein
  // zwanzigseitiges Protokoll nennt irgendwo auch eine Rechnung.
  const text = [...seiten]
    .sort((a, b) => a.seite - b.seite)
    .slice(0, 2)
    .map((s) => s.text)
    .join('\n')
  const kopf = text.slice(0, KOPFLAENGE)

  const punkte: Record<ErkennbareBelegart, number> = { rechnung: 0, gutschrift: 0, mahnung: 0, schriftverkehr: 0, dauerakte: 0 }
  const treffer: Record<ErkennbareBelegart, string[]> = { rechnung: [], gutschrift: [], mahnung: [], schriftverkehr: [], dauerakte: [] }

  for (const art of Object.keys(MERKMALE) as ErkennbareBelegart[]) {
    for (const m of MERKMALE[art]) {
      if (!m.muster.test(text)) continue
      punkte[art] += m.gewicht * (m.muster.test(kopf) ? 2 : 1)
      treffer[art].push(m.name)
    }
  }

  // Mahnung und Gutschrift beziehen sich auf eine Rechnung und nennen sie.
  // Steht eins von beiden klar da, zaehlt "Rechnung" nicht dagegen.
  const rangfolge: ErkennbareBelegart[] = ['mahnung', 'gutschrift', 'rechnung', 'dauerakte', 'schriftverkehr']
  const geordnet = rangfolge
    .map((art) => ({ art, p: punkte[art] }))
    .sort((a, b) => b.p - a.p || rangfolge.indexOf(a.art) - rangfolge.indexOf(b.art))
  const sieger = geordnet[0]!
  const zweiter = geordnet[1]!

  const gewinnt = (art: ErkennbareBelegart, mindestens: number) => punkte[art] >= mindestens
  let belegart: ErkennbareBelegart | null = null
  if (gewinnt('mahnung', 3)) belegart = 'mahnung'
  else if (gewinnt('gutschrift', 3)) belegart = 'gutschrift'
  // Rechnung schlaegt Dauerakte, sobald eine Rechnungsnummer da ist; sonst
  // schlaegt die Dauerakte bei starkem Merkmal -- und vor dem Schriftverkehr,
  // denn ein Vertrag ist auch ein Anschreiben, aber kein Schreiben (ADR 0011).
  else if (
    gewinnt('rechnung', 3) &&
    punkte.rechnung >= punkte.schriftverkehr &&
    (treffer.rechnung.includes('Rechnungsnummer') || punkte.rechnung >= punkte.dauerakte)
  )
    belegart = 'rechnung'
  else if (gewinnt('dauerakte', 3)) belegart = 'dauerakte'
  else if (gewinnt('schriftverkehr', 3)) belegart = 'schriftverkehr'
  else if (sieger.p >= 2) belegart = sieger.art

  if (belegart === null) {
    return { belegart: null, sicherheit: 'rot', begruendung: 'kein Merkmal einer Belegart im Text', punkte }
  }

  const konkurrent = geordnet.find((g) => g.art !== belegart) ?? zweiter
  const eindeutig =
    punkte[belegart] >= 3 &&
    (punkte[belegart] - konkurrent.p >= 2 ||
      // Mahnung und Gutschrift nennen die Rechnung; deren Punkte sind kein Widerspruch.
      ((belegart === 'mahnung' || belegart === 'gutschrift') && konkurrent.art === 'rechnung' && punkte[belegart] >= 4) ||
      // Eine Rechnung mit Rechnungsnummer, die eine Police oder einen Vertrag nennt, ist eine Rechnung.
      (belegart === 'rechnung' && konkurrent.art === 'dauerakte' && treffer.rechnung.includes('Rechnungsnummer')))
  const woerter = treffer[belegart].map((n) => `„${n}“`).join(', ')
  return {
    belegart,
    sicherheit: eindeutig ? 'gruen' : 'orange',
    begruendung: eindeutig
      ? `erkannt am Inhalt: ${woerter}`
      : `unsicher erkannt: ${woerter} — aber auch ${belegartName(konkurrent.art)} möglich`,
    punkte,
  }
}
