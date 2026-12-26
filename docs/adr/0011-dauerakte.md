# ADR 0011: Dauerakte als Belegart mit Ablegestufe, nicht als Merkmal und nicht als Modul

**Status:** angenommen, 26.12.2026 (vorgeschlagen 15.11.2026)

Umgesetzt mit Migration 20261226100000. Eine Abweichung: Die
Pflichtfeld-Tabelle bleibt den Rechnungsfeldern vorbehalten
(`pflichtfeld.feldname` nennt Extraktionsfelder, ein Titel ist keines);
„Titel und Objekt sind Pflicht" steht im Code (`nachtragNoetig`). Die
Erkennung der Objektsperre ohne Frist nimmt die Vorgabefrist ab Jahresende
der **Archivierung**, nicht des Eingangs.

Zwei Dinge aus dem Review, die ueber das ADR hinausgehen: Das Ende der
Gueltigkeit setzt nach der Archivierung nur, wer in der Ablage
**bearbeiten** darf, und nie vor dem Tag der Archivierung — sonst
bestimmte ein Leser per Datum den Loeschzeitpunkt. Und
`einschraenkung.loeschbar_ab` ist ebenfalls nullable: Ein Loeschanspruch an
einem Mietvertrag ohne Ende wird eingetragen und wartet. **Offen:** Eine
eingeschraenkte Akte ist fuer alle unsichtbar, also kann dort niemand das
Ende eintragen — der Anspruch wartet, bis es einen Weg ueber die
Loeschverwaltung gibt.

## Kontext

Beim Bedienen gefragt: „Bislang haben wir nur die Möglichkeit, eine Ablage
*Eingangsrechnungen* zu hinterlegen. Die Anwendung soll auch andere Ablagen
bieten, zum Beispiel *Schriftverkehr* oder *Dauer-Akten*."

Der erste Teil ist seit Migration 20261006150000 beantwortet: Ablagen sind
ein Stammdatum mit Rechten und Ablauf je Ablage, und die Testdaten tragen
drei (Lieferantenrechnungen, Kundenrechnungen, Schriftverkehr). Dass die
Vorschau nur eine zeigte, lag an der Entwicklungsdatenbank, die drei
Migrationen zurückhing — seit heute zieht `npm run db:leicht` sie nach.

Der zweite Teil ist offen, und er ist fachlich etwas anderes als eine
weitere Ablage. Ein Beleg **wird bearbeitet**: Er kommt herein, durchläuft
Stufen, wird entschieden, dann archiviert. Eine Dauerakte **liegt**:
Teilungserklärung, Gemeinschaftsordnung, Verwaltervertrag, Mietvertrag,
Versicherungsschein, Wartungsvertrag, Energieausweis, Baugenehmigung,
Grundbuchauszug, Garantieurkunde. Niemand prüft sie sachlich oder
kontiert sie; sie gilt, bis sie ersetzt wird, und ihre Aufbewahrung
beginnt erst dann.

Was das heutige System damit macht, wenn man es nicht anfasst:

- **Kein Lauf, aber auch kein Ende.** Ein Beleg, dessen Belegart keinen
  aktiven Ablauf hat (heute `sonstiges`), bekommt in `laufStarten` keinen
  Lauf, der Worker setzt ihn nach der Aufbereitung auf `laufend`, und dort
  bleibt er: ohne Aufgabe, ohne Stempel, ohne Archiveintrag, veränderbar.
  Die Ablagenseite zeigt dafür in Orange „kein Ablauf".
- **Falsche Frist.** `dms.aufbewahrung_bis` rechnet ab Jahresende des
  Eingangs plus Jahre der Belegart. Für eine Teilungserklärung von 1987,
  die 2027 eingescannt wird und 2060 noch gilt, ist jede Zahl daraus
  falsch.
- **Falsche Pflichtfelder und Erkennung.** Die Extraktion sucht
  Rechnungsnummer, Kreditor und Brutto; die Belegarterkennung kennt
  Rechnung, Gutschrift, Mahnung und Schriftverkehr. Ein Verwaltervertrag
  wird Schriftverkehr, wenn ein starkes Wort fällt, sonst Rechnung mit
  roter Ampel.
- **Das Konzept hat den Platz vorgesehen und nie gefüllt.** §4 nennt
  `belegmerkmal` als „frei erweiterbar (umlagefähig, Dauerakte,
  § 35a-relevant …)", §9 „Ablage in Objektakte und ggf. Dauerakte". Die
  Tabellen `belegmerkmal` und `dokument_merkmal` stehen seit der ersten
  Migration im Schema — **ohne Seed, ohne Policy-Test und ohne einen
  einzigen Aufruf im Code**. Das ist totes Schema, und es ist zugleich ein
  Hinweis, was das Konzept unter „Dauerakte" verstand: ein Kennzeichen an
  einem Beleg, nicht einen eigenen Dokumenttyp.

Außerdem: Die Werteliste der Belegarten steht heute an **sechs** Stellen im
Quelltext (`BELEGARTEN` in `src/stammdaten/ablagen.ts`, eine Kopie in
`src/belege/nachtragen.ts`, drei Oberflächen, die Übernahme) und in drei
Migrationen. Jede neue Belegart ist sechs Änderungen, von denen eine
vergessen wird.

## Optionen

### A — Dauerakte als Belegmerkmal (der Wortlaut des Konzepts)

Ein Haken „Dauerakte" an einem beliebigen Beleg, gespeichert in
`dokument_merkmal`. Die Rechnung der neuen Heizung bekommt ihn, der
Versicherungsschein auch.

Trägt für die Rechnung: Sie läuft wie jede Rechnung, wird archiviert, und
der Haken sagt beim Verwalterwechsel „die gehört auch in die Dauerakte".
Trägt **nicht** für den Versicherungsschein: Ein Merkmal ändert weder
Ablauf noch Frist noch Pflichtfelder. Der Schein liefe als Rechnung durch
die sachliche Prüfung oder bliebe als `sonstiges` für immer `laufend`. Das
Merkmal beantwortet „gehört dieser Beleg *auch* in die Akte", nicht „was
ist dieses Dokument".

### B — Dauerakte als Belegart mit eigener Ablage und einstufigem Ablauf

Eine siebte Belegart `dauerakte`, eine Ablage „Dauerakten" je Haus, eine
Faktentabelle `dauerakte_fakten` neben `rechnung_fakten` und
`schriftverkehr_fakten`, und ein Hausstandard-Ablauf mit **einer** Stufe
*Ablegen*, deren Stempel *Abgelegt* den Lauf beendet. Die Engine archiviert
dann wie nach jeder letzten Freigabe (`engine.ts`, „Der Lauf ist durch,
also ist der Beleg fertig"). Kein neuer Codepfad in der Engine, kein
Sonderfall „Belegart ohne Lauf": Der Ablauf ist Konfiguration im Seed, wie
bei Schriftverkehr und Kundenrechnung.

Warum ein Mensch stempelt statt die Aufbereitung direkt zu archivieren:
Eine Dauerakte ohne richtiges Objekt ist für immer verloren, und die
Erkennung kann eine Teilungserklärung keinem Objekt zuordnen — sie nennt
Flurstücke, keine Objektnummern. Die Ablegestufe ist der Moment, in dem
jemand Objekt, Einheit, Kategorie und Gültigkeit setzt (Formular *Angaben
nachtragen*, das es schon gibt) und das mit einem Klick bestätigt. Danach
ist der Beleg fest. Ein Haus, dem das zu viel ist, kann die Stufe später an
eine Systemaktion geben; das ist dann eine Konfigurationsänderung, keine
Codeänderung.

### C — Eigenes Modul „Akten" neben dem Dokumentenkern

Eigene Tabelle, eigene Seiten, eigenes Rechtemodell. Verworfen aus dem
ersten Satz der Leitentscheidungen (§3): ein Posteingang, ein Rechtemodell,
ein Audit-Log. Alles, was der Kern kann — Ablagenrechte, Objektsicht,
Einschränkung, Hash-Kette, Objektsperre, Objektakte, Löschen nach Frist —
müsste ein zweites Mal gebaut werden, und beim Verwalterwechsel kämen zwei
Exporte heraus.

## Entscheidung

**B, und A als Ergänzung für das, wofür A taugt.**

Die Dauerakte ist eine **Belegart** (`dauerakte`) in einer eigenen
**Ablage** („Dauerakten", Kurzcode `DA`, nie Standard), mit **eigener
Faktentabelle** und einem **einstufigen Hausstandard-Ablauf**. Das
Belegmerkmal „Dauerakte" bleibt dem vorbehalten, was das Konzept meinte:
ein Beleg anderer Art, der zusätzlich in die Akte gehört (die Rechnung der
Heizung, das Abnahmeprotokoll). Beim Export der Objektakte landen beide in
demselben Verzeichnis `dauerakte/`.

### Datenmodell

```
dauerakte_fakten   dokument_id PK → dokument,
                   titel          text not null,     -- "Teilungserklärung vom 12.03.1987"
                   gueltig_von    date,              -- null = unbekannt
                   gueltig_bis    date,              -- null = gilt bis auf Weiteres
                   vertragspartner_kreditor_id uuid, -- Versicherer, Wartungsfirma; null bei Urkunden
                   bauteil_id     uuid → bauteil     -- Garantieurkunde der Heizung
```

Objekt, Einheit und Person stehen schon am Dokument (`objekt_id`,
`einheit_id`, `betrifft_person_id`); die Kategorie ist die
**Ordnungsgruppe** (Vertrag, Versicherung, Baurecht, Technik, Eigentum)
mit ihren Schlüsselwörtern — kein zweites Kategoriesystem. Der Vorgänger
hängt über `dokument_beziehung` mit `art = 'ersetzt'`, dieselbe Kette wie
bei Storno und Neuerfassung. `bauteil.dokument_id` gibt es bereits; die
Dauerakte ist das Dokument eines Bauteils, nicht umgekehrt.

Beide Policies wie bei jeder Satellitentabelle: Lesen über die Sicht auf
`dokument`, Schreiben über `bearbeiten` in der Ablage. Der Schutztrigger
`dms.archiv_satellit_schutz` nimmt die neue Tabelle auf, mit **einer**
Ausnahme: `gueltig_bis` darf **einmal** von `null` auf ein Datum, nachdem
der Beleg archiviert ist — denn genau das passiert, wenn der Nachfolger
kommt. Der Trigger prüft die Tatsache (war `null`, Beleg hat einen
Nachfolger oder der Setzende darf `bearbeiten`), keine Fahne.

### Frist und Sperre

`dms.aufbewahrung_bis` bekommt einen Zweig für `dauerakte`: Die Frist
rechnet ab Jahresende von `gueltig_bis`, nicht des Eingangs. Ist
`gueltig_bis` `null`, ist **auch die Frist `null`** — „bis auf Weiteres"
ist eine ehrliche Antwort, ein erfundenes Datum nicht. `dms.loeschfaellig`
und `dms.loeschkandidaten` vergleichen mit `<` und finden eine offene Frist
damit nie; `archiv_eintrag.aufbewahrung_bis` wird dafür nullable, und
`dms.archiv_eintrag_schutz` erlaubt das Setzen von `null` auf ein Datum,
wenn `dauerakte_fakten.gueltig_bis` gesetzt wurde — ausgelöst vom Trigger
auf der Faktentabelle, nie von der Anwendung.

Die Objektsperre braucht ein Datum. Eine Dauerakte wird für die
**Vorgabefrist ab Archivierung** gesperrt (zehn Jahre, aus
`aufbewahrungsfrist` der Belegart) und beim Setzen von `gueltig_bis`
**verlängert**, nie verkürzt — S3 lässt eine Compliance-Sperre genau in
diese Richtung ändern, und das ist auch fachlich die einzige, die
vorkommt. Der Durchgang, der heute offene Sperren setzt, bekommt einen
zweiten Fall „verlängern", mit demselben Vermerk.

### Ablauf

Hausstandard `Dauerakte ablegen`, Version 1, eine Stufe:

| Stufe | Zuständigkeit | Stempel | Entscheidung |
|---|---|---|---|
| Ablegen | Objektverantwortliche; ohne Objekt: ohne Träger, sichtbar für das Haus (`ohneZustaendigkeit`) | Abgelegt (Kurzcode `ABGEL`) | freigabe |

Der Stempel *Abgelegt* trägt wie jeder Freigabestempel den
`freigabe_hash`; für eine Dauerakte sind Kreditor, Rechnungsnummer, Datum
und Brutto darin `null`, das Objekt nicht. Weil der Stempel die letzte
Stufe ist, archiviert die Engine unmittelbar danach, und
`dms.archiv_unveraenderlich` friert das Objekt ein. Eine in das falsche
Objekt abgelegte Akte wird also wie eine falsch archivierte Rechnung
berichtigt: Storno und Neuerfassung, verkettet über `ersetzt`. Das ist
gewollt — ein Objektwechsel, der still durchginge, nähme die Akte aus
einer Objektakte heraus und steckte sie in eine andere, und beim
Verwalterwechsel fehlte sie dann dort, wo sie zehn Jahre lag. Vor dem
Stempel ist alles frei; Klärung und Ablehnung bleiben möglich (Ablehnung
= „das ist keine Dauerakte", der Beleg geht über *Angaben nachtragen* in
eine andere Belegart; ohne Stempelereignis wechselt der Lauf mit).

Die Stufe hat **keine Fälligkeit** und **keine Eskalation**: Eine
Dauerakte verliert kein Skonto. Sie steht im Postfach, bis jemand sie
ablegt, und in der Sammelmail als Zahl.

### Pflichtfelder, Erkennung, Extraktion

Pflichtfelder der Belegart im Seed: `titel`, `objekt`, `ordnungsgruppe`.
Keine Rechnungsfelder; `brauchtRechnungsdaten` im Posteingang kennt
`dauerakte` nicht, und die Plausibilitätsprüfung läuft ohne Kreditor- und
Vorsteuerregeln — wie heute bei Schriftverkehr und Kundenrechnung.

Die Belegarterkennung (`src/lernen/belegart.ts`) bekommt `dauerakte` mit
starken Merkmalen (Teilungserklärung, Gemeinschaftsordnung,
Verwaltervertrag, Mietvertrag, Versicherungsschein, Police,
Wartungsvertrag, Energieausweis, Baugenehmigung, Grundbuchauszug,
Garantieurkunde). Rangfolge: **Dauerakte schlägt Schriftverkehr** bei
starkem Merkmal, **Rechnung schlägt Dauerakte**, sobald eine
Rechnungsnummer da ist — eine Versicherungsrechnung nennt die Police und
ist trotzdem eine Rechnung. Nur Grün stellt um, und was ein Mensch in die
Ablage „Dauerakten" gelegt hat, bleibt dort (Ablage begrenzt Belegart,
Migration 20261009100000).

Die Extraktion liest für `dauerakte` nur `titel` (erste Überschrift),
`gueltig_von`, `gueltig_bis` (Regeln: „gültig ab", „Laufzeit bis",
„Vertragsbeginn") und den Vertragspartner über den bestehenden
Kreditorvorschlag. Kein Modellaufruf für Urkunden ohne diese Wörter.

### Oberfläche

Keine neue Seite. Die Belegsuche filtert über Ablage und Belegart, die
Belegansicht zeigt statt der Rechnungsfelder Titel, Gültigkeit,
Vertragspartner, Bauteil und den Vorgänger/Nachfolger; *Angaben
nachtragen* bekommt diese Felder für `dauerakte`. Die Objektakte-Seite
und der Export legen ein Verzeichnis `dauerakte/` an, das die Belegart
`dauerakte` **und** die Belege mit dem Merkmal enthält — mit Manifestzeile,
welche von beiden es ist.

Belegmerkmale werden damit erstmals bedient: Seed mit „Dauerakte" und
„umlagefähig" (letzteres heute über die Kontierungszeile denormalisiert,
das bleibt), beide Policies, ein Haken in der Belegansicht für alle mit
`bearbeiten` in der Ablage. Der Haken schreibt `dokument_merkmal` mit
`quelle = 'mensch'`; die Archivtrigger lassen ihn zu, denn er ändert
keinen Beleginhalt, nur die Zugehörigkeit zur Akte — wie der Ablagewechsel.

### Mietersicht und externe Einsicht

**Nicht in diesem Schritt.** Die Mietersicht wird aus umlagefähiger
Kontierungszeile und Mietzeit gerechnet (§7); eine Dauerakte hat keine
Kontierung und erscheint dort nie. Ob Mieter ihren eigenen Mietvertrag
oder die Hausordnung sehen sollen, ist eine Frage an das Haus, nicht an
das Datenmodell — und sie darf nicht nebenbei mit einem `or belegart =
'dauerakte'` in einer Policy beantwortet werden. Die externe Einsicht
(Token) umfasst Dauerakten eines Objekts nur, wenn der Umfang sie nennt;
der Umfang ist heute Ordnungsgruppe und Zeitraum, das trägt.

## Konsequenzen

**Vorher aufräumen:** Die Belegart-Werteliste wird **eine** Konstante
(`BELEGARTEN` in `src/stammdaten/ablagen.ts`, der Rest importiert sie), und
ein Test prüft sie gegen die `check`-Bedingung an `dokument.belegart`. Ohne
das ist die siebte Belegart die, bei der eine der sechs Stellen fehlt.

**Eine Migration**, in dieser Reihenfolge: Belegart in die Werteliste;
`dauerakte_fakten` mit beiden Policies und Schutztrigger; Ablage `DA` je
Mandant (Rückfüllung wie bei `KR`); Stempeltyp `ABGEL`; Hausstandard mit
einer Stufe (Rückfüllung wie bei Kundenrechnung, vorhandene Kurzcodes
wiederverwenden); `aufbewahrung_bis` nullable und die beiden
Trigger-Ausnahmen; Pflichtfelder; Belegmerkmale im Seed. Die neue Tabelle
wird in `scripts/verzeichnis-daten.mjs` einer Verarbeitungstätigkeit
zugeordnet (Vertragspartner und `betrifft_person_id` sind Personenbezug),
sonst bricht `npm run docs:check`.

**Code:** Konstante zusammenziehen; Erkennung; Regeln für Gültigkeit;
Nachtragsformular und Belegansicht; Objektakte; der Sperrdurchgang mit
„verlängern"; `brauchtRechnungsdaten` unverändert. Keine Änderung an
Engine, Policies auf `dokument`, Postfächern oder Arbeitsplatz — das ist
die Probe darauf, dass der generische Kern trägt, zum dritten Mal nach
Schriftverkehr und Kundenrechnung.

**Tests, deren Namen die Zusicherung sind:**

- Eine Dauerakte ohne Ende hat keine Aufbewahrungsfrist und steht nie in
  `loeschfaellig`.
- Der Nachfolger setzt `gueltig_bis` des Vorgängers und damit dessen Frist;
  ein zweites Setzen wird abgewiesen.
- *Abgelegt* archiviert; danach ist die Faktentabelle fest bis auf
  `gueltig_bis`.
- Nach *Abgelegt* ist das Objekt fest; ein `update` darauf wird vom
  Archivtrigger abgewiesen, die Berichtigung geht über Storno und
  Neuerfassung.
- Ein fremder Mandant sieht keine `dauerakte_fakten`; ein Mieter sieht
  keine Dauerakte.
- Die Belegart-Konstante entspricht der `check`-Bedingung.
- Die Erkennung macht aus einer Versicherungsrechnung keine Dauerakte und
  aus einem Versicherungsschein keinen Schriftverkehr.
- Die Objektsperre einer Dauerakte wird verlängert, nie verkürzt (gegen
  MinIO; ohne MinIO gemeldet, nicht übersprungen).

**Was teurer wird:** `archiv_eintrag.aufbewahrung_bis` nullable zu machen
berührt `sicherung:pruefen`, `inbetriebnahme`, die Verfahrensdokumentation
und die Auswertung „älteste offene Belege" — jede Stelle, die heute ein
Datum voraussetzt, muss `null` als „bis auf Weiteres" lesen. Das ist der
Preis dafür, kein Datum zu erfinden, und er ist einmalig.

**Was offen bleibt:** Ob eine Ablegestufe je an eine Systemaktion geht
(dann ohne Objektprüfung durch einen Menschen); ob Mieter Dauerakten
sehen; ob die Übernahme aus Amagno Dauerakten als solche erkennt (die
`uebernahme.json` kann die Belegart je Zeile vorgeben — das reicht für den
Anfang). Keine davon muss vor dem ersten Schritt entschieden sein.

**Aufwand:** eine Migration, rund zehn Quelldateien, zwei Testdateien,
Handbuch und CLAUDE.md. Vergleichbar mit der Kundenrechnung
(Commit 61d7e1b), die denselben Weg ging.
