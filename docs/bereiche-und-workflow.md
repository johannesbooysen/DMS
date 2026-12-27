# Bereiche mit eigenen Rollen und Workflows: Untersuchung und Vorschläge

Stand: 27.12.2026. Bericht des Supervisor-Agenten mit `dms-architekt` (Architektur und Workflow) und `dsgvo-pruefer` (Privatdokumente) auf den Auftrag: „Es soll möglich sein, abgetrennte Bereiche zu erstellen mit jeweils Rollen und Rechten — ein Firmenbereich für Firmenbuchhaltung oder Privatdokumente, durch Rechte und Rollen abgesichert, mit individuellen Workflows je Bereich. Dafür brauchen wir eine starke Workflow-Architektur."

Nur ein Bericht: keine Datei im Code geändert, keine Migration, kein Commit. Die Agenten haben Migrationen, `src/` und `tests/` gelesen, nicht die Datenbank. **Fünf tragende Befunde wurden anschließend von Hand gegen Code und laufende Datenbank geprüft und bestätigt:** die Layer-Policy ohne Ablage- und Einschränkungsprüfung, die Aufgabenpolicy mit dem Zweig „zugewiesen, aber Beleg unsichtbar", die Rückgabe ohne eigene Behandlung in `stempeln`, die entfallene Stufe ohne `vorruecken` in `aufgabenAnlegen`, und `prozess_override` ohne einen einzigen Leser. Die zwei Engine-Fehler sind aus dem Code abgeleitet und noch nicht durch einen Test gezeigt.

**Stand der Umsetzung (27.12.2026):** Vorschlag 1 (Leckwege) ist umgesetzt in Migration `20261227100000_leckwege_ablage.sql` mit `tests/leckwege.test.ts` — bis auf `stapel` (hat keine Ablage, Vorschlag 5) und den Lernspeicher (bewusst mandantenweit, Vorschlag 5). Vorschlag 2 (Rückgabe, entfallene Stufe) ist umgesetzt in `src/workflow/engine.ts` mit Tests in `tests/engine.test.ts`; B-6 ist damit im Sinne der Empfehlung entschieden. Vorschläge 3 bis 8 und B-1 bis B-5, B-7 bis B-10 sind offen.

## Kurzfassung

- **Heute ist die Ablage kein dichter Bereich.** Zur bekannten Rückfallregel kommen mindestens acht Nebenwege, die die Ablage nicht prüfen. Der schwerste: Layer (Notizen, Stempeltexte, Schwärzungslagen) sind ohne Ablageprüfung lesbar, bei Belegen ohne Objekt sogar mandantenweit. **Sie ignorieren außerdem `dokument.eingeschraenkt`.** Das ist schon heute ein DSGVO-Befund, unabhängig von Bereichen.
- **Empfehlung zum Modell:** Der Bereich wird eine eigene Ebene zwischen Mandant und Ablage. Jeder Mandant hat einen Hausbereich, Rollen gehören einem Bereich, ein Recht „alle Ablagen" gilt nur innerhalb des Bereichs der Rolle. Die Trennung kommt dann aus der Zugehörigkeit, nicht aus einer Fahne, und das Modell bleibt additiv. Eine rechtlich eigene Gesellschaft wird ein eigener Mandant, kein Bereich.
- **Der Workflow-Kern trägt:** Blockbaum, Versionierung, Simulation, Prüfung vor dem Aktivieren, Systemaktion, Eskalation. Bereichstauglich ist er aber erst mit drei Änderungen: zwei Engine-Fehler beheben (Rückgabe, entfallene Stufe mitten in der Kette), eine Vererbung Ablage → Bereichsstandard, die nie in den Hausstandard durchfällt, und Konfigurationsrechte je Bereich.
- **Privatdokumente:** Für die Firmenbuchhaltung ist ein Bereich im selben Mandanten vertretbar, sobald die Muss-Punkte umgesetzt sind. Personalakten mit Gesundheitsdaten und private Unterlagen einzelner Personen gehören aus technischer Sicht in einen eigenen Mandanten oder ein eigenes System. Ob private Unterlagen überhaupt ins Firmensystem gehören, muss juristisch geklärt werden.
- **Bevor der erste Privatbeleg archiviert wird, muss eine Frist je Bereich stehen.** Heute bekommt jeder archivierte Beleg eine Compliance-Sperre bis `aufbewahrung_bis`, ohne Eintrag sind das 10 Jahre. Diese Sperre kann niemand zurücknehmen.

---

## 1. Bestandsaufnahme

```
Mandant                                   TRENNT hart (jede Policy: mandant_id = mein_mandant())
├── Benutzer (genau ein Mandant, Sitzung kennt einen)
├── Rolle                                  TEILT: mandantenweit, an keinen Bereich gebunden
│   ├── rolle_recht (aktion × belegart × ordnungsgruppe × ablage_id)
│   │     dms.darf(...)            kennt die Ablage NICHT
│   │     dms.darf_in_ablage(...)  nur ansehen/bearbeiten (ABLAGE_RECHTE)
│   ├── Verwaltungsrechte stammdaten_pflegen / benutzer_verwalten / prozess_konfigurieren
│   │     immer hausweit (darf_stammdaten/darf_benutzer/darf_prozess ohne Argument)
│   └── benutzer_rolle_objekt (objekt_id null = mandantenweit, datiert)
├── Gruppe, gruppe_mitglied                TEILT: mandantenweit
├── Stempeltyp, stempel_recht (→ Rolle | Gruppe)   TEILT: mandantenweit, ohne Ablage
├── Objekt (verwaltungsart weg|miet|se, kontenrahmen_id, zahlungsweg_id, eskalationsgrenze_brutto)
│   ├── objekt_zustaendigkeit → dms.meine_objekte()  (+ Notfallzugriff)
│   └── prozess_override      im Schema, von der Engine NIE gelesen (toter Bestand)
├── Ablage                                 TRENNT schwach: nur über die Sichtpolicy auf dokument
│   ├── dokument.ablage_id not null, ablage_quelle eingang|mensch
│   └── dms.meine_ablagen(): ohne jedes ansehen → ALLE Ablagen (Rückfall)
├── Belegart (fester check)                wählt Faktentabelle und Ablauf
├── Ordnungsgruppe                         verfeinert den Ablauf innerhalb der Ablage
├── Spezialgebiet                          öffnet die Sicht zusätzlich
├── Prozessdefinition (belegart × ordnungsgruppe × ablage_id, versioniert)
│   └── prozessknoten (Blockbaum) → prozessstufe (zuständigkeit, betrag_von/bis, vier_augen, eskalation)
│       ablaufWaehlen: Ablage vor Kategorie, sonst Hausstandard (ablage_id null)
└── ohne Ablagebezug geteilt: kreditor, kontenrahmen/konto, zahlungsweg, vorlage, eingangsquelle,
    aufbewahrungsfrist (je Belegart), paginierung (je Mandant/Jahr), zuordnungs_merkmal, kontierungs_muster
```

**Was wirklich dicht ist:**
- Die Sichtpolicy `dokument_lesen` (Migration 20261006150000) prüft Objekt **und** Ablage als unkorrelierte Unterabfrage.
- Alle Satelliten, die über `exists (… dokument …)` filtern, erben das.
- `dms.suchtreffer` liefert nur Kennungen, die äußere Abfrage läuft unter der RLS.
- Auswertungen laufen ohne security definer.
- Die Objektakte läuft unter den Rechten des Exportierenden.
- `dms.moegliche_stempel` liefert ohne Sicht auf den Beleg keinen Stempel.

**Nebenwege, die die Ablage nicht kennen** (beide Agenten unabhängig voneinander):

| Weg | Stelle | Folge |
|---|---|---|
| Layer (Notizen, Stempeltext, Schwärzung) | `20260901120000_layer.sql:119-142` | Kein Ablagefilter, kein `eingeschraenkt`. Ohne Objekt mandantenweit lesbar. **Bestätigt.** |
| Stapel / `stapel_seite.text` | `20260831240000_stapel.sql:200-206` | Volltext jeder gescannten Seite mandantenweit lesbar |
| Kreditor-Vorschlag | `20260930100000_kreditor_vorschlag.sql:43` | Name, IBAN und Beleg mandantenweit lesbar |
| Lernspeicher | `20260831210000_policies_initplan.sql:140, 326` | Merkmale und Kontierungsmuster aus Privatbelegen mandantenweit |
| Ausgangsbuch | `20260831250000_postausgang.sql:287` | Mailtexte aus Bereichsabläufen hausweit lesbar |
| Fehlerkorb | `20260901100000_fehlerkorb.sql:103-119` | Ohne Objekt hausweit. Mit „verworfen" lässt sich ein fremder Beleg **stornieren**. |
| Aufgaben / Zähler | `aufgabe_sicht` (`policies_initplan.sql:54`), `dms.aufgaben_zaehler` | Zugewiesene Aufgabe ohne Sicht auf den Beleg sichtbar und gezählt. **Bestätigt.** |
| Externe Einsicht | `20260831220000_einsicht.sql:229-242` | Wählt nach Objekt, ohne Ablage |
| Löschliste / Löschen | `20260903140000_loeschen.sql:296-417` | Kennung und Objektnummer fremder Ablagen. Löschen mit `stammdaten_pflegen` ohne Ablagerecht. |
| Eingangsquelle | ohne `ablage_id` | Ein Firmenpostfach landet zuerst im Hausbestand |
| Übernahmeprotokoll | `20260925100000_uebernahme.sql:66` | Dateinamen mandantenweit (gering) |

---

## 2. Modellfrage „Bereich"

| Kriterium | (a) erweiterte Ablage | (b) neue Ebene `bereich` | (c) zweiter Mandant |
|---|---|---|---|
| Dichtheit | Kennzeichen „abgeschlossen" kehrt die Rückfallregel um, also eine Fahne. Die Nebenwege bleiben offen. | Zugehörigkeit als Tatsache. `dokument_lesen` bleibt wörtlich, nur `meine_ablagen()` wird neu geschrieben. Die Nebenwege sind trotzdem einzeln zu schließen. | Sofort vollständig, alle Policies trennen schon |
| Rollen je Bereich | Zu fein: ein Firmenbereich hat mehrere Ablagen, Rollen müssten je Ablage gepflegt werden | `rolle.bereich_id`, „Buchhaltung A" ≠ „Buchhaltung B" | natürlich |
| Bereichsadmin ohne Hausadmin | Das Recht hat keinen Gegenstand, an dem es hängt | `darf_benutzer_in(bereich)` / `darf_prozess_in(bereich)`, Trigger gegen Ausweitung | natürlich, aber Benutzer doppelt |
| Auswertung, Suche | folgen der RLS | folgen der RLS | getrennt, keine gemeinsame Sicht |
| Postfächer | Lecks über `aufgabe_sicht` | folgen, wenn `aufgabe_sicht` an die Belegsicht gebunden wird | getrennt, Mandantenwechsel nötig |
| Einsicht, Mietersicht | offen | auf Hausbereich beschränken | getrennt |
| Verwalterwechsel / Objektakte | unverändert | unverändert, Firmenbelege gehen nicht mit | getrennt |
| Aufwand | klein | mittel bis groß: rund 30 Policies, 6–8 Funktionen | groß: Sitzung, Anmeldung, `mein_mandant()`, alle Stammdaten doppelt |
| Invarianten | verletzt „keine Fahne" | additiv, eine Sichtpolicy, keine Fahne, Lesen und Schreiben getrennt | eingehalten |

**Empfehlung: (b).** So funktioniert es, ohne gegen „additiv" zu verstoßen:
- Jeder Mandant hat genau einen Hausbereich (eindeutiger Index). Jede Ablage, jede Rolle und optional jedes Objekt gehört genau einem Bereich an.
- Ein Recht mit `ablage_id is null` gilt für **alle Ablagen des Bereichs der Rolle**.
- Die Rückfallregel von `meine_ablagen()` gilt nur im Hausbereich.
- Die Sicht ist die Vereinigung der Gewährungen. Es wird nie etwas entzogen.
- „Wer sieht Bereich X" ist eine einfache Abfrage.
- Die Datenmigration legt alles Bestehende in den Hausbereich. Dadurch ändert sich am Verhalten nichts.

(c) bleibt der Weg für rechtlich eigene Gesellschaften (eigene Verfahrensdoku, Nummernkreis, Sicherungsprobe), mit einem späteren Mandantenwechsel in der Sitzung. Der Bereichsmechanismus ist das nicht.

**Konzeptlücke:** `docs/konzept.md` kennt keine Ebene unter dem Mandanten. Belege ohne Objekt sind dort nicht der Regelfall („jedes Dokument gehört fachlich zu einem Objekt"). Das gehört in ein ADR.

---

## 3. Firmenbuchhaltung und Privatdokumente

### 3.1 Beleg ohne Objekt: was heute am Objekt hängt

| Hängt am Objekt | Stelle | Ohne Objekt |
|---|---|---|
| Kontenrahmen | `src/kontierung/kontierung.ts:158` | nicht kontierbar |
| Zahlungsweg | `src/zahlung/index.ts:60`, `src/app/lib/zahlung-daten.ts:60` | Zahlung gesperrt |
| Zuständigkeit | `objektverantwortlicher()` in engine.ts | Aufgabe ohne Träger, landet in „ohne Zuständigkeit" |
| Wirtschaftsjahr | `objekt.wirtschaftsjahr_beginn` | leer, Frist ab Eingangsjahr |
| Bedingung `objekt.verwaltungsart` | weg/miet/se | null, Sonst-Zweig |
| Eskalationsgrenze | `objekt.eskalationsgrenze_brutto` | **wird von keiner Engine gelesen**, also schon heute wirkungslos. **Bestätigt:** nur die Stammdatenpflege liest und schreibt die Spalte. |

**Empfehlung:** Der Buchhaltungsrahmen hängt am Bereich (`bereich.kontenrahmen_id`, `zahlungsweg_id`, `wirtschaftsjahr_beginn`, zuständige Rolle). Kontierung und Zahlung lösen über `coalesce(objekt…, bereich…)` auf, dazu kommt ein neuer Zuständigkeitstyp `bereich`. Das berührt vier Codepfade.
- Als Übergang ist ein Objekt „Eigenbetrieb" mit neuem Wert `verwaltungsart = 'eigen'` vertretbar, aber nur in einem eigenen Bereich. Das Pseudoobjekt erscheint sonst in Objektlisten, im Spiegel der Anbindung und in mandantenweiten Objektrechten.
- Privatdokumente brauchen keine Kontierung, sondern einen einstufigen Ablauf „Ablegen" wie bei der Dauerakte (ADR 0011). Diese Bauart hat schon getragen.

### 3.2 Aufbewahrung und Löschung

- `dms.aufbewahrung_bis` (`20261226100000_dauerakte.sql`) kennt nur `(mandant, belegart)`. Gerechnet wird ab Jahresende, ohne Eintrag gelten 10 Jahre.
- Die Engine archiviert jeden Beleg am Laufende. Danach greifen `archiv_unveraenderlich` und die **Compliance-Sperre**, die niemand zurücknimmt.
- Ein privates Schreiben wäre damit 6 bis 10 Jahre physisch unlöschbar, auch bei einem berechtigten Löschanspruch nach Art. 17. **Das trägt nicht und lässt sich nachträglich nicht korrigieren.**
- Nötig ist je Bereich (oder Ablage) eine Aufbewahrungsart `gobd | befristet | keine`:
  - Fristen mit der Rangfolge Ablage > Bereich > Belegart.
  - Bei `keine`: keine Compliance-Sperre (allenfalls Governance) und keine 10-Jahres-Vorgabe.
  - Ein Löschweg auch für **nicht archivierte** Belege. Heute setzt `dokument_endgueltig_loeschen` einen Archiveintrag voraus.
  - Für Personalakten ein Fristbeginn aus einem Ereignisdatum (Muster: `dauerakte_fakten.gueltig_bis`).
- Die Ausnahme in den Schutztriggern bleibt eine Tatsache (`loeschung_faellig`), keine Fahne.
- Einschränkung statt Löschung ist nur dort angemessen, wo eine Pflicht entgegensteht.

### 3.3 Datenschutz (dsgvo-pruefer, rechtliche Punkte mit „[juristisch prüfen]" gekennzeichnet)

**Drei Fallgruppen:**
- **a) Private Unterlagen einer Person.** Sobald Betreiber, Admins, Sicherung und KI-Dienst der Firma beteiligt sind, ist technisch von einer Verarbeitung durch die Firma auszugehen. Die Haushaltsausnahme greift dann eher nicht [juristisch prüfen]. Dazu kommen Dritte und Art.-9-Daten, und der Zweck des Systems deckt das nicht.
- **b) Personalunterlagen.** Beschäftigtendatenschutz, bei Gesundheitsdaten Art. 9 Abs. 2 lit. b. Eigene Fristen. Gegebenenfalls Mitbestimmung nach § 87 Abs. 1 Nr. 6 BetrVG [juristisch prüfen].
- **c) Firmen- und Gesellschafterbuchhaltung.** Überwiegend GoBD, geringer Personenbezug. Das ist der Fall, der trägt.

**Art.-30-Verzeichnis:** `scripts/verzeichnis-daten.mjs` ordnet Tabellen zu, keine Ablagen. Personalakten im selben Kern sind eine weitere Tätigkeit über dieselben Tabellen, und der Erzeuger kann das heute nicht abbilden. Nötig ist eine zweite Achse „Tätigkeit je vertraulicher Ablage/Bereich", die der Erzeuger auf Vollständigkeit prüft.

**Zweckbindung:**
- KI-Extraktion ist nur global schaltbar (`src/extraktion/einstellung.ts`). Heute ist nur das lokale ollama umgesetzt, Bedrock steht im Konzept, aber nicht im Code.
- Lernen (`merkmalLernen` in `src/belege/nachtragen.ts`, `musterLernen` in `src/app/lib/postfach.ts`) und Kreditor-Vorschläge laufen ohne Blick auf die Ablage.
- Nötig sind je Bereich die Schalter `lernen` und `extraktion keine|lokal|extern`. Für vertrauliche Bereiche gilt: kein Lernen, keine Vorschläge, höchstens lokale KI.

**Einsicht durch den Admin:** Wer `benutzer_verwalten` hat, kann sich `ansehen` auf jede Ablage geben und die Zuweisung **spurlos wieder löschen**, denn die Policy ist `for all` und es gibt kein Änderungsprotokoll. Nötig sind:
- ein append-only Protokoll jeder Rechte- und Ablageänderung, vom Trigger geschrieben; Zuweisungen werden beendet, nicht gelöscht,
- ein eigenes Verwaltungsrecht je Bereich.

**Zugriffsprotokoll:** Nur in vertraulichen Bereichen protokollieren: Belegansicht, Original, Export, ohne Inhalt, mit eigener kurzer Frist. Lesen darf nur der Datenschutz, nicht der Bereichsadmin. Das Haus verzichtet bewusst auf ein Protokoll jedes Aufrufs; bei Personal- und Gesundheitsdaten kippt diese Abwägung, auch wegen der Beurteilung nach Art. 33.

**Was das System zusichern kann:**
- **Nach den Muss-Punkten, belegt durch Tests:** Benutzer ohne ausdrückliches Recht sehen weder Belege noch Inhalte, Notizen, Treffer, Zähler oder Lernergebnisse. Jede Rechtevergabe ist protokolliert und lässt sich nicht verbergen. Nichts geht an externe KI oder in den mandantenweiten Lernspeicher.
- **Heute nicht:** dass die Ablage Personal- oder Privatunterlagen vor Kollegen schützt.
- **Nie, nur organisatorisch:** Schutz vor dem, der Rechte über den Bereich vergibt (das System kann es nur sichtbar machen). Schutz vor Betreiber, DB-Superuser, Inhabern der S3-Zugangsdaten und Personen mit Zugriff auf Sicherungen; die Sicherung ist laut Skripten unverschlüsselt. Dass eine Löschung sofort in allen Sicherungen wirkt.

---

## 4. Workflow-Architektur

**Was trägt:**
- Blockbaum `nacheinander/gleichzeitig/verzweigung/stufe`.
- Versionierung mit eingefrorener `definition_version` und atomarem `entwurfAktivieren`.
- Simulation, auch im Belegweg mit echtem Kontext, und `dms.prozessbaum_pruefen` vor dem Aktivieren.
- Systemaktion, einmalige Eskalation (auch an eine Rolle), Wartecontainer, Klärung, Fälligkeit aus dem Zahlungsziel, `laufNeuAufsetzen`.
- Vier-Augen und Betragsgrenzen an der Stufe. Weil der Ablauf an der Ablage hängt, geht „je Bereich" damit schon heute.
- Die Zuständigkeit `rolle` wird über `benutzer_rolle_objekt` aufgelöst (`postfach.ts`). **Eine Bereichsrolle trägt deshalb ohne Engineänderung.**

**Bedingungs-Weißliste** (`src/workflow/bedingung.ts`), genau 12 Felder: `brutto`, `netto`, `wirtschaftsjahr`, `belegart`, `ordnungsgruppe.kurzcode`, `spezialgebiet.name`, `objekt.objektnummer`, `objekt.verwaltungsart`, `kreditor.name`, `zahlungsart`, `hat_umlagefaehige_zeile`, `wichtig`. Es fehlen `ablage`, `bereich`, Fälligkeit/Skonto und das Ampelergebnis.

**Gefunden: echte Architekturprobleme**

1. **Eine Rückgabe schiebt den Beleg vorwärts.** `rueckgabe` ist eine erlaubte Entscheidung (`engine.ts:41`, `src/stammdaten/stempel.ts`). `stempeln()` behandelt aber nur `ablehnung` und `klaerung` gesondert (`engine.ts:592-622`). Alles andere erledigt die Aufgabe und ruft `vorruecken` auf. Kein Test und kein Seed nutzt die Rückgabe. **Bestätigt durch Lesen.**
2. **Eine entfallene Stufe mitten in der Kette hält den Lauf an.** `aufgabenAnlegen` (`engine.ts:270-318`) legt für eine Stufe außerhalb der Betragsgrenze eine Aufgabe `entfallen` an. Anders als bei der Systemaktion ruft sie danach nicht `vorruecken` auf. Bei Sachlich → GL ab 5.000 € → Kontierung und einem Betrag darunter bleibt der Lauf nach „Sachlich" ohne offene Aufgabe stehen. Die Simulation zeigt dagegen die richtige Kette. `tests/engine.test.ts` prüft nur eine Grenze an der letzten Stufe. **Bestätigt durch Lesen; der Test, der es zeigt, fehlt.**
3. **Die Vererbung fällt in den Hausstandard durch.** Hat eine Bereichsablage für eine Belegart keinen eigenen Ablauf, nimmt `ablaufWaehlen` den Hausstandard. Dessen Zuständige liegen außerhalb des Bereichs: Sie sehen über `aufgabe_sicht` die Aufgabe, aber nicht den Beleg, und die Aufgabe eskaliert ins Leere. Nötig ist Ablage → Bereichsstandard → Hausstandard, wobei der letzte Schritt nur im Hausbereich gilt.
4. **`prozess_konfigurieren` und `benutzer_verwalten` gibt es nur hausweit.** Einen Bereichskonfigurator gibt es nicht.
5. **Kein Ereignis außer dem Menschen schaltet weiter.** Es fehlen „nach Frist ohne Einspruch weiter" und ein externer Eingang, der eine Stufe abschließt (Zahlungseingang, Rückmeldung des Wirts). Zu klären ist dabei, wie ein nicht-menschlicher Abschluss nachgewiesen wird, ohne die Stempelkette zu verwässern.
6. **Keine Teilbäume:** `entwurfKopieren` kopiert den ganzen Baum. Einen Verweis auf eine andere Definition gibt es nicht.
7. **Toter Bestand:** `prozess_override` und `objekt.eskalationsgrenze_brutto` behaupten Funktionen, die es nicht gibt. **Bestätigt:** kein Leser in `src/` außerhalb der Stammdatenpflege.

**Nur Oberfläche:** Bereichsverwaltung, Rollen je Bereich anzeigen, Zuständigkeit „Bereichsrolle" im Editor (die Engine kann es). Der Editor liegt unter `src/app/konfiguration/[id]/page.tsx`.

**Stufentypen** sind eine feste Liste (zuordnung, sachlich, freigabe, rechnerisch, kontierung, zahlung, extern_pruefung, systemaktion). Das ist vertretbar, weil der Typ ein Verhalten im Code ist. Eine neue Verhaltensart braucht Code, und das gehört so in die Doku.

**Tests im Umfeld, grob gezählt:** engine 22, workflow 21, konfiguration 28, konfigurationsrechte 10, ausfuehrbarkeit 6, vier-augen 7, eskalation 5, nebenlauf 26, ablage 21, ablage-ablauf 9, vertretung 15, postfach 20 — etwa 190 Tests. Es fehlen Tests für: Rückgabe, entfallene Stufe mitten in der Kette mit Weiterlauf, Layer gegen Ablage und Einschränkung, Aufgabe zu einem unsichtbaren Beleg.

---

## 5. Vorschläge, gereiht

**Sofort, unabhängig von Bereichen**

1. **Leckwege schließen.** Layer-Policies an die Sicht von `dokument` binden, einschließlich `eingeschraenkt`; vorher gegen 1 Mio. Zeilen messen, die Alternative ist eine denormalisierte `ablage_id` am Layer. Dazu `aufgabe_sicht` ohne den Zweig „zugewiesen, aber Beleg unsichtbar", `ausgang`, `verarbeitungsfehler` (auch das Erledigen), `kreditor_vorschlag` und `stapel` über den Beleg bzw. die Ziel-Ablage filtern, und Ablageprüfung in `einsicht_belege`, `loeschfaellig` und `dokument_endgueltig_loeschen`. Umfang: eine Migration mit rund 12 Policies und 3 Funktionen, je Weg ein RLS-Test gegen `dms_app`. Risiko: Performance der Layer-Policy, deshalb messen. **Zuerst**, denn der Teil mit der Einschränkung ist schon heute ein DSGVO-Befund.
2. **Die zwei Engine-Fehler beheben.** Eine entfallene Stufe rückt vor wie eine Systemaktion. Die Rückgabe bekommt eine Semantik (siehe B-6) oder wird aus der Werteliste genommen. Erst die Tests, dann die Korrektur. Risiko: gering.

**Nötig für dichte Bereiche**

3. **Bereichsebene.** Tabelle `bereich` mit Hausbereich, `ablage.bereich_id`, `rolle.bereich_id`, `objekt.bereich_id` (nullable), `meine_ablagen()` neu, Konsistenztrigger, Datenmigration in den Hausbereich, Stammdatenseite „Bereiche". Risiko: mittel. Abhängigkeit: 1. Vorher ein ADR.
4. **Verwaltungsrechte je Bereich und Rechteprotokoll.** `darf_benutzer_in(bereich)` und `darf_prozess_in(bereich)`, Schreibpolicies der rund 18 Rechte- und Konfigurationstabellen, Trigger gegen Rechteausweitung, append-only Protokoll für `rolle_recht`, `benutzer_rolle_objekt` und `ablage`, Zuweisungen beenden statt löschen. Risiko: **hoch**, denn hier entstehen Rechteausweitungen; Pflichtprüfung durch code-reviewer und dsgvo-pruefer. Abhängigkeit: 3.
5. **Aufbewahrungsart je Bereich, Ablage an der Eingangsquelle, Schalter für Lernen und KI.** `aufbewahrungsfrist.bereich_id/ablage_id` mit Rangfolge, `gobd|befristet|keine` (ohne Compliance-Sperre bei `keine`), Löschweg für nicht archivierte Belege, `eingangsquelle.ablage_id`, Bereichsschalter `lernen` und `extraktion`. Risiko: gering. Abhängigkeit: 3. **Muss vor dem ersten Privatbeleg stehen.**

**Nötig für starke Workflows**

6. **Vererbung Ablage → Bereichsstandard → Hausstandard (nur Hausbereich).** `prozessdefinition.bereich_id`, `ablaufWaehlen` erweitern, `entwurfKopieren` vom Bereichsstandard, Zuständigkeitstyp `bereich`, `ablage` und `bereich` in die Weißliste, Buchhaltungsrahmen am Bereich (Kontierung und Zahlung über coalesce). Risiko: mittel. Abhängigkeit: 3.
7. **Ereignisse als Weiterschaltung.** Stufenoption „weiter nach Frist ohne Einspruch" und ein schmaler Eingang „externe Bestätigung" nach dem Muster der Systemaktion. Nachweis über einen eigenen Vermerk, nicht über die Stempelkette. Risiko: mittel. Abhängigkeit: 2.

**Nice to have**

8. **Teilbäume und toter Bestand.** Knotentyp `verweis` auf eine aktive Definition, beim Aktivieren eingefroren. Über `prozess_override` und `eskalationsgrenze_brutto` entscheiden: einbauen oder entfernen. Abhängigkeit: 6.

Reihenfolge: 1 und 2 parallel planbar, aber nacheinander umsetzen, danach 3, 4, 5, 6, 7, 8. Die Oberfläche folgt jeweils ihrem Schritt.

---

## 6. Offene Entscheidungen

- **B-1 Modell.** Bereich als eigene Ebene (b), rechtlich eigene Gesellschaft als eigener Mandant (c)? *Empfehlung:* ja, mit ADR vor der Umsetzung.
- **B-2 Sieht der Hausadmin in einen Bereich hinein?** *Empfehlung:* Nein. Er sieht, dass es den Bereich gibt und wer Mitglied ist, kann sich aber keine Bereichsrolle geben. Fällt der Bereichsadmin aus, hilft nur ein Eigentümerskript mit Protokoll (wie `npm run einrichten`). Will der Auftraggeber das anders, sind „Privatdokumente" gegenüber dem Admin nicht privat, und das ist so zu sagen.
- **B-3 Privat- und Personalunterlagen.** Im Firmenmandanten als Bereich, in einem eigenen Mandanten oder gar nicht? *Empfehlung:* Firmenbuchhaltung als Bereich. Personalakten mit Gesundheitsdaten und private Unterlagen einzelner Personen in einen eigenen Mandanten oder ein eigenes System, nach juristischer Klärung, ob Letztere überhaupt hineingehören.
- **B-4 Firmenbuchhaltung.** Buchhaltungsrahmen am Bereich oder Objekt „Eigenbetrieb"? *Empfehlung:* Rahmen am Bereich. Das Pseudoobjekt (`verwaltungsart = 'eigen'`) nur als befristeter Übergang innerhalb des Bereichs.
- **B-5 Notfallzugriff in Bereichen?** *Empfehlung:* Er erweitert weiter nur Objekte und öffnet nie eine Bereichsablage. So ist es heute schon, und ein Test soll das festschreiben.
- **B-6 Bedeutung der Rückgabe.** *Empfehlung:* zurück an die unmittelbar vorige menschliche Stufe, die Freigaben ab dort verfallen. Kein frei wählbares Ziel, denn der Stempel trägt die Entscheidung, nicht das Ziel. Alternative: `rueckgabe` streichen.
- **B-7 Kreditoren, Lernspeicher, Paginierung je Bereich.** *Empfehlung:* `kreditor.bereich_id` nullable (gemeinsam oder bereichseigen). `zuordnungs_merkmal`/`kontierungs_muster` je Bereich, ohne Lernen über die Grenze. Eigener Nummernkreis je Bereich als Option.
- **B-8 Zugriffsprotokoll in vertraulichen Bereichen.** *Empfehlung:* ja, ohne Inhalt, mit kurzer Frist, lesbar nur für den Datenschutz. Ob es mitbestimmungspflichtig ist, juristisch prüfen.
- **B-9 Sicherung.** Verschlüsselung, festgelegte Rotation und dokumentierte Nachwirkzeit von Löschungen? *Empfehlung:* ja, bevor vertrauliche Inhalte eingehen. Getrennte Eimer oder Schlüssel für vertrauliche Bereiche prüfen.
- **B-10 Toter Bestand** (`prozess_override`, `eskalationsgrenze_brutto`). *Empfehlung:* entfernen, solange niemand den Bedarf belegt. Eine Spalte, die nichts bewirkt, behauptet eine Funktion.

Vorgeschlagener Einstieg: Vorschlag 1 und 2 über den gewohnten Ablauf (Plan durch dms-architekt, Freigabe, Umsetzung, Tests, Review). Dafür ist kein ADR nötig, weil beides unabhängig von der Bereichsentscheidung ist.
