# Handbuch

Für Menschen. Was das System ist, wie man es zum Laufen bringt, wie die
Begriffe zusammenhängen und was bei den üblichen Stolpersteinen zu tun ist.

Die drei anderen Dokumente: [konzept.md](konzept.md) begründet die
Architektur, [stand.md](stand.md) listet maschinell auf, was vorhanden ist,
[adr/](adr/) hält einzelne Entscheidungen fest.

> **Pflege:** Dieses Handbuch wird von Hand geschrieben. `npm run docs:check`
> prüft nur, ob die Befehle noch stimmen — ob ein Absatz noch wahr ist, kann
> kein Skript wissen. Wer etwas ändert, das hier beschrieben ist, ändert es
> hier mit.

---

## Was das System ist

Ein Dokumentenmanagementsystem für die Immobilienverwaltung, als Ersatz für
Amagno. Eine Rechnung kommt herein — per Mail, Scan, Upload oder FTP —, wird
aufbereitet, einem Objekt zugeordnet, geprüft, kontiert, freigegeben, gezahlt
und revisionssicher archiviert. Zusätzlich bekommen Eigentümer, Beiräte und
Mieter befristete, gefilterte Einsicht in die Belege, die sie betreffen.

Zwei Dinge unterscheiden es vom Bestand:

**Der Workflow ist konfigurierbar, nicht programmiert.** Eine neue Prüfstufe,
ein neuer Stempel, eine neue Ordnungsgruppe, ein neuer Zahlungsweg — alles
Stammdaten. Im Bestand ist jeder Stempel fest mit seinem Ziel verdrahtet; wer
eine Stufe einschiebt, muss dreißig Stempel umhängen.

**Aufbereitet wird beim Eingang, nicht beim Öffnen.** Das ist der Grund,
warum die Anzeige schnell ist: Wenn ein Beleg geöffnet wird, liegt das Bild
längst fertig da.

---

## Einrichtung

In den Testdaten gibt es den Benutzer **Admin** mit der Rolle *Administration*:
alle Rechte, alle Stempel. Wer die Vorschau einrichten will, meldet sich als
Admin an; Anna, Bernd, Clara und Eva haben die Rechte ihrer Rolle, Clara gar
keine. Im Betrieb entsteht diese Rolle über das Preset der Ersteinrichtung.

Vorausgesetzt sind Node.js (ab Version 22) und Docker Desktop. Die
ausführliche Installationsanleitung samt Windows-Eigenheiten steht in der
[CLAUDE.md](../CLAUDE.md).

```bash
npm install
```

```bash
npm run db:start
```

Der erste Start lädt rund 3 GB Container-Images. Am Ende erscheinen die
Zugänge; wichtig sind zwei: die Datenbank auf Port 15322 und die Weboberfläche
*Studio* auf Port 15323, in der sich Tabellen und Daten ansehen lassen.

```bash
npm run db:reset
```

Baut die Datenbank neu auf: alle Migrationen, danach die Seed-Daten. Das ist
der Befehl nach jedem `git pull`, der eine neue Migration mitbringt.

```bash
npm test
```

Muss grün sein, bevor irgendetwas anderes beurteilt wird. Die Tests sprechen
eine echte Datenbank an, `db:start` muss also laufen.

### Anmeldung einrichten

Die Anwendung startet **nicht** ohne eingerichtete Anmeldung. Das ist Absicht
— ein System, das im Zweifel jeden hereinlässt, wäre schlimmer als eines, das
nicht startet.

Für den Betrieb braucht es eine App-Registrierung in Microsoft Entra. Die
kann nur jemand mit Adminrechten im Microsoft-Mandanten anlegen. Nötig sind
dort: eine Umleitungs-URI vom Typ *Web* auf
`https://ihre-adresse/api/anmeldung/rueckkehr`, eine Abmelde-URL auf
`https://ihre-adresse/anmeldung` (damit die Abmeldung auch bei Microsoft
ankommt und der Browser zurückfindet) und ein Clientgeheimnis.

```
ENTRA_TENANT_ID=…            # Verzeichnis-ID (Mandant)
ENTRA_CLIENT_ID=…            # Anwendungs-ID (Client)
ENTRA_CLIENT_SECRET=…        # Clientgeheimnis
DMS_BASIS_URL=https://…      # ohne Schrägstrich am Ende
DMS_SITZUNGS_GEHEIMNIS=…     # mindestens 32 Zeichen
```

Das Sitzungsgeheimnis erzeugen:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

**Solange es keine App-Registrierung gibt**, läuft die Entwicklungsanmeldung:
eine Liste der angelegten Benutzer, aus der man einen auswählt. Sie prüft
nichts.

```
DMS_ANMELDUNG=entwicklung
DMS_SITZUNGS_GEHEIMNIS=…
```

Sie greift nur, wenn **beide** Bedingungen erfüllt sind: die Variable ist
gesetzt **und** `NODE_ENV` steht nicht auf `production`. Steht eine echte
Anmeldung bereit, gewinnt immer diese — auch wenn die Variable gesetzt bleibt.

**Anmeldung aus der Hausverwaltung.** Ist eine Anbindung mit Oberfläche
eingerichtet (siehe *Anbindung an die Hausverwaltung*), kommen gespiegelte
Benutzer mit dem Token ihres Hausverwaltungssystems herein, ohne zweite
Anmeldung. Das läuft **neben** Entra. Ein Haus, dessen Benutzer alle aus der
Hausverwaltung kommen, braucht gar keine App-Registrierung:

```
DMS_ANMELDUNG=wirt
DMS_SITZUNGS_GEHEIMNIS=…
```

Dann zeigt die Anmeldeseite keinen Knopf, sondern den Hinweis, das DMS aus der
Hausverwaltung zu öffnen. Das ist eine ausdrückliche Wahl, kein Rückfall: Ohne
eine der drei Einstellungen startet die Anwendung weiterhin nicht.

---

## Tägliche Arbeit

```bash
npm run dev
```

Startet die Anwendung und den Worker nebeneinander. Wer nur an der Pipeline
arbeitet, nimmt `npm run dev:worker`; wer nur an der Oberfläche arbeitet,
`npm run dev:web`.

Eine einzelne Testdatei:

```bash
npm test -- tests/rls.test.ts
```

Ein einzelner Test nach Name:

```bash
npm test -- -t "Mandant"
```

---

## Der Arbeitsplatz

Der Ort, an dem der Tag beginnt: **links die Aufgaben, in der Mitte der
Beleg, rechts die Entscheidung** — nebeneinander, ohne Seitenwechsel. Wer
die Anwendung ohne Pfad aufruft, landet hier, bei der ersten offenen
Aufgabe.

- **Links** stehen die persönlichen Aufgaben und darunter der Pool — dieselben
  Postfächer wie unter *Postfächer*, nur angeordnet zum Arbeiten. Der
  geöffnete Eintrag ist markiert. Mit **↓** und **↑** (oder `j` und `k`)
  wechseln Sie zur nächsten und vorigen Aufgabe; die Liste bleibt stehen.
- **In der Mitte** liegt der Beleg mit allen Seiten und allen Stempeln, die
  schon darauf stehen. Vergrößern und verkleinern mit **−** und **+**,
  *Seitenbreite* stellt zurück. Wer einen Stempel verschieben, eine Notiz
  setzen oder den Beleg ausgeben will, geht über den Verweis oben rechts in
  die Belegansicht — am Arbeitsplatz wird entschieden, nicht gestaltet.
- **Rechts** steht, worum es geht (Objekt, Gruppe, Betrag, Fälligkeit), die
  Prüfhinweise, an der Kontierungsstufe die Kontierungsmaske, an der
  Zahlungsstufe die Zahlungsansicht — und darunter die Stempel als
  Entscheidung. Kein Zielfeld: Wohin der Beleg geht, leitet der Workflow ab.

Nach einem Stempel öffnet sich die **nächste** Aufgabe, nicht das Postfach.
Ist nichts mehr offen, sagt die Seite das.

Die einzelne Aufgabenseite bleibt bestehen; sie zeigt dasselbe, nur nicht
nebeneinander.

### Die Belegansicht

Dieselbe Dreiteilung, anderer Inhalt — der Ort, an dem man einen Beleg
**ansieht**, statt über ihn zu entscheiden:

- **Links** die Seiten als Miniaturen. Ein Klick springt zur Seite; mit
  **→** und **←** (oder Bild ab/auf) blättert man.
- **In der Mitte** der Beleg mit allen Seiten, Stempeln, Notizen und
  Schwärzungen. Der eigene, noch nicht festgelegte Stempel lässt sich hier
  verschieben und in der Größe ändern; Notizen stehen unter der Seite und
  lassen sich ausblenden.
- **Rechts** Objekt, Gruppe, Betrag, Eingang, der Archivstand, die
  Prüfhinweise, *Warum hier* (Objekt, Kategorie, Workflow, Stufe mit Grund),
  offene Gewährleistungen, Wartecontainer — und drei Werkzeuge: **Im Beleg
  suchen**, **Notizen und Schwärzungen** anlegen, **Ausgabe** (Original-PDF
  und die drei Varianten mit Layern).

**Im Beleg suchen** durchsucht den Text, den die Aufbereitung aus dem PDF
gewonnen hat. Gefunden wird je Seite: Die Treffer stehen rechts mit einem
Auszug, die Seite trägt eine Marke, die Miniatur links die Trefferzahl.
Markiert wird die Seite, nicht die Stelle im Bild — das System speichert
je Seite nur, wo Text steht, nicht welches Wort in welcher Zeile. Der
Auszug sagt, wonach man auf der Seite sucht.

---

### Die Rechnungsdaten

Unter den Prüfhinweisen stehen die erkannten Felder als Tabelle: Feld,
Wert, Herkunft. Die Herkunft sagt, woher der Wert kommt — *erkannt (92 %)*
aus dem Modell mit seinem Vertrauen, *ZUGFeRD / XRechnung* aus dem XML,
*geändert*, wenn jemand den erkannten Wert überschrieben hat, *eingetragen*,
wenn es keine Erkennung dazu gibt. Ein Pflichtfeld ohne Wert steht rot als
*fehlt*, und die Liste der fehlenden Pflichtfelder steht über der Tabelle.
Felder ohne Wert, die keine Pflicht sind, liegen zusammengeklappt darunter.

Dieselbe Tabelle steht am Arbeitsplatz über den Prüfhinweisen: Wer sachlich
prüft, sieht, was das System gelesen hat und wie sicher — und prüft die
Rechnung gegen etwas, nicht gegen nichts.

### Der Belegweg

Unter den Prüfhinweisen zeigt die Belegansicht den ganzen Weg des Belegs
als Grafik: links der Eingang, rechts das Archiv, dazwischen jede Stufe des
Workflows in der Reihenfolge, die für diesen Beleg gilt — mit seinem Betrag
und seiner Kategorie, also dieselbe Kette wie in der Simulation des
Workflow-Editors, nur mit echten Daten. Gleichzeitige Stufen stehen
übereinander in einer Klammer.

Jede Stufe sagt, was mit ihr ist: *erledigt* (grün, mit Stempel, Name und
Zeit), *jetzt hier* (blau, mit dem, bei dem die Aufgabe liegt, und der
Fälligkeit), *in Klärung*, *abgelehnt*, *ausstehend* (gestrichelt) oder
*entfallen* (wenn der Workflow gewechselt hat). Das Wort steht immer dabei;
die Farbe allein trägt nichts.

„Als Liste" darunter zählt jeden Stempel in Folge auf, mit Kommentar. Ein
Stempel an einer Stufe, die in der heutigen Kette nicht mehr vorkommt,
steht dort trotzdem — die Grafik verschluckt kein Ereignis.

---

## Die Begriffe

Die Fachbegriffe sind durchgängig deutsch und heißen im Code genauso wie im
Gespräch. Wer sie kennt, kann Tabellennamen lesen.

| Begriff | Bedeutung |
|---|---|
| **Mandant** | Verwaltungsunternehmen. Trennt alle Daten voneinander; nichts wird über diese Grenze hinweg sichtbar oder gelernt. |
| **Objekt** | Liegenschaft. Eine WEG, ein Mietobjekt, ein Sondereigentum. Trägt die Zuständigkeit. |
| **Einheit** | Wohnung, Gewerbefläche, Stellplatz innerhalb eines Objekts. |
| **Ablage** | Wo ein Beleg liegt und wer ihn sieht: *Lieferantenrechnungen*, *Schriftverkehr* … Erweiterbar unter *Konfiguration → Ablagen*; Rechte lassen sich je Ablage vergeben. |
| **Ordnungsgruppe** | Betriebskosten, Legal, Versicherungsschäden, Technik … Steuert nicht die Ablage, sondern die Zuständigkeit und den Workflow. |
| **Spezialgebiet** | Im Bestand „Fachgebiet". Lenkt einen Beleg an einen Spezialisten, ohne ihm das ganze Objekt zu öffnen. |
| **Workflow** | Früher *Ablauf*. Die Definition, welche Stufen ein Beleg durchläuft — je Ablage und Belegart, als Fassung versioniert; ein Beleg, der gestartet ist, behält seine Fassung. Konfiguriert unter *Workflows*. Die eine Ausnahme von der Regel oben: In Datenbank, Code und Testnamen heißt sie weiter `prozessdefinition` beziehungsweise Ablauf — die Testnamen gehen in die freigegebene Verfahrensdokumentation ein, und ein neues Wort hätte eine neue Freigabe verlangt. |
| **Lauf** | Der Weg eines einzelnen Belegs durch die Stufen seines Workflows. Kennt seine eingefrorene Fassung. |
| **Blockbaum** | Der Workflow als geschachtelte Bausteine: nacheinander, gleichzeitig, Verzweigung, Stufe. Bausteine rasten ineinander, statt frei verbunden zu werden. |
| **Bedingung** | Regel an einer Verzweigung, aufgebaut aus einer festen Feldliste. Kein Freitext, kein Skript. |
| **Stufe** | Eine Station im Lauf: sachliche Prüfung, Kontierung, Freigabe … |
| **Aufgabe** | Was in einem Postfach erscheint. Alle drei Postfächer sind nur Sichten darauf. |
| **Stempel** | Eine getroffene Entscheidung, festgehalten als Ereignis. Sagt *nicht*, wohin der Beleg als Nächstes geht. |
| **Klärung** | Beleg wird geparkt, mit Pflichtkommentar und Wiedervorlagedatum. Die Stempel bleiben gültig. Beendet wird sie durch den nächsten Stempel an derselben Stufe; der Kommentar dazu ist das Ergebnis. |
| **Rückgabe** | Zurück an die vorige Stufe, mit Pflichtkommentar: „Bitte noch einmal entscheiden.“ Die vorige Aufgabe öffnet sich wieder bei derselben Person, mit frischer Frist; alles, was danach offen war, entfällt und entsteht nach der erneuten Entscheidung neu. Aus einem parallelen Zweig geht es vor den Block zurück, nicht zum Nachbarzweig — danach werden beide Zweige neu gefragt. An der ersten Stufe gibt es keine Rückgabe — dort bleiben Klärung und Ablehnung. |
| **Kontierung** | Aufteilung des Betrags auf Konten, zeilenweise, mit Umlagefähigkeit je Zeile. |
| **Ampel** | Zwei Werte: wie sicher wurde gelesen (Extraktion), und wie plausibel ist das Ergebnis. Der schlechtere gewinnt. |
| **Rolle** | Bündel von Rechten, einem Benutzer je Objekt oder mandantenweit zugewiesen. Mehrere Rollen ergänzen sich; eine Rolle entzieht nie ein Recht. |
| **Kreditor** | Lieferant, Dienstleister, Rechnungssteller. |
| **Vertretung** | Zeitweises Umlenken neuer Aufgaben an eine andere Person. Überträgt keine Rechte. |
| **Vorgang** | Klammer um mehrere Belege: ein Schadensfall, ein Rechtsstreit, ein Mieterwechsel. |

---

## Wie die Rechnungsdaten ins System kommen

Drei Wege, in dieser Reihenfolge.

**Strukturierte Rechnung.** ZUGFeRD und XRechnung tragen ihre Daten als XML
mit — im PDF eingebettet oder als reine XML-Datei. Daraus wird direkt gelesen:
Kreditor, Rechnungsnummer, Datum, Beträge, IBAN, Leistungszeitraum. Hier gibt
es nichts zu raten, die Ampel steht auf Grün. Kein Modell, keine Kosten, keine
Daten außer Haus.

**Lokales Modell.** Für gewöhnliche PDFs, wenn eingeschaltet. Es läuft auf
eigener Hardware und bekommt nur den Text, den die Aufbereitung ohnehin schon
gelesen hat. Einschalten über die Umgebungsvariable `DMS_EXTRAKTION=ollama`.

**Gar nichts.** Die Voreinstellung. Ohne eingeschaltetes Modell und ohne
eingebettetes XML wird nicht geraten: Der Beleg läuft weiter, die Ampel steht
auf Rot, und die Felder werden von Hand erfasst.

Zwei Regeln, die im Zweifel gelten:

**Ein fehlendes Feld ist besser als ein geratenes.** Was nicht sicher erkannt
wurde, bleibt leer und landet in der manuellen Erfassung — nicht in einer
stillen Fehlbuchung.

**Was ein Mensch bestätigt hat, wird nicht überschrieben.** Eine spätere
Erkennung füllt nur, was leer ist.

Die Ampel für die Extraktion ist das **Minimum** über die Pflichtfelder
Kreditor, Rechnungsnummer, Datum und Bruttobetrag — nicht der Durchschnitt.
Ein unsicher gelesener Betrag wird nicht dadurch besser, dass der
Lieferantenname eindeutig war.

---

## Texterkennung

Vor allem anderen muss Text da sein. Suche, Erkennung der Rechnungsdaten und
die selbsttätige Zuordnung arbeiten alle auf dem Seitentext — ein Beleg ohne
Text ist für das System ein Bild.

Die meisten PDFs bringen ihren Text mit. Ein **Scan** nicht: Er besteht aus
Pixeln. Das System stellt das selbst fest (im Schnitt weniger als 40 Zeichen
je Seite) und schickt ihn dann durch die Texterkennung.

**Eingeschaltet wird sie über `DMS_OCR`**, und zwar auf dem Rechner, auf
dem der *Worker* läuft — nicht auf dem der Anwendung. Zwei Erkennungen
stehen zur Wahl:

- **`ocrmypdf`** — der Weg auf dem Server. Es liegt im Docker-Image;
  außerhalb davon braucht es Python mit ocrmypdf, Tesseract mit deutschem
  Sprachpaket und Ghostscript. Ergebnis ist ein PDF/A.
- **`tesseractjs`** — derselbe Tesseract, aber als WebAssembly im Worker,
  **ohne Installation**. Beim ersten Lauf holt er die deutschen Sprachdaten
  (etwa 7 MB) aus dem Netz und behält sie unter `.tesseract/`; danach läuft
  er ohne Netz. Gedacht für Entwicklungsrechner und kleine Installationen
  ohne ocrmypdf. Ergebnis ist ein PDF mit unsichtbarer Textebene — kein
  PDF/A, aber dieselbe Textebene an derselben Stelle, und Suche, Zuordnung
  und Extraktion sehen keinen Unterschied. Rund eine Sekunde je Seite.

| Variable | Vorgabe | Wofür |
|---|---|---|
| `DMS_OCR` | `keine` | `ocrmypdf` oder `tesseractjs` schaltet ein |
| `DMS_OCR_SPRACHE` | `deu` | Mehrere mit `+`, etwa `deu+eng` |
| `DMS_OCR_ZEITLIMIT_S` | `300` | Abbruch je Beleg |
| `DMS_OCR_PROGRAMM` | `ocrmypdf` | Nur ocrmypdf: falls es nicht im Pfad liegt |
| `DMS_OCR_SPRACHDATEN` | `.tesseract` | Nur tesseractjs: wo die Sprachdaten liegen |
| `DMS_OCR_SPRACHQUELLE` | tessdata.projectnaptha.com | Nur tesseractjs: woher fehlende Sprachdaten kommen |

`npm run vorschau` schaltet `tesseractjs` von selbst ein, wenn `DMS_OCR`
nicht gesetzt ist — eine Vorschau, in der ein Scan ohne Text im Fehlerkorb
landet, beantwortet die Frage nicht, für die es sie gibt.

## Pflichtfelder

Welche Angaben an jeder Rechnung erfasst sein müssen, legt jedes Haus selbst
fest: *Stammdaten* → *Pflichtfelder*. Zur Wahl stehen Kreditor, USt-IdNr.,
Rechnungsnummer, Rechnungsdatum, Leistungszeitraum, Netto, Steuer, Brutto,
IBAN, Zahlungsziel und Skonto. Voreingestellt sind Kreditor, Rechnungsnummer,
Rechnungsdatum und Brutto.

Zwei Wirkungen: Die **Ampel der Erkennung** rechnet über genau diese Felder.
Fehlt eines oder ist es unsicher gelesen, steht der Beleg auf Rot und wartet
auf einen Menschen. Und beim **Nachtragen von Hand** sind die Pflichtfelder
gekennzeichnet, mit dem Satz, welche noch offen sind; sind alle da, wird die
Ampel grün. Ändern darf die Liste, wer Stammdaten pflegen darf.

Die Pflichtangaben nach § 14 UStG für den Vorsteuerabzug werden davon
unabhängig immer geprüft — sie sind Gesetz, kein Stammdatum.

## Warum werden die Daten nicht automatisch ausgelesen?

Weil die Erkennung der Rechnungsdaten ohne Bestellung nicht rät: Die Vorgabe
ist *keine* (`DMS_EXTRAKTION`). Eingeschaltet wird sie auf dem Rechner des
Workers — `ollama` für ein lokales Modell (Vorgabe `qwen2.5:7b-instruct`,
Adresse `DMS_OLLAMA`), im Betrieb später der Dienst aus dem Konzept. Ohne
Erkennung kommt jeder Beleg ohne Objekt und Kreditor an und steht unter
*Postfächer* → „Ohne Zuständigkeit"; das Formular dort sagt dann auch, dass
keine Erkennung eingerichtet ist.

Ist die Erkennung erst nach dem Eingang eingeschaltet worden, holt
**Erkennung erneut ausführen** im Formular *Angaben nachtragen* alles nach —
Texterkennung, Rechnungsdaten und Zuordnung, wie beim Eingang. Was ein
Mensch schon eingetragen hat, bleibt stehen.

`npm run vorschau` schaltet `ollama` von selbst ein, wenn Ollama auf dem
Rechner antwortet.

**Wie lange das dauert:** Ohne Grafikkarte rechnet das Modell auf der CPU,
und ein sechsseitiger Scan braucht dann zwei bis drei Minuten. Die
Belegansicht wartet solange und lädt sich selbst neu; der Beleg ist nicht
hängengeblieben. Nach zehn Minuten (`DMS_EXTRAKTION_ZEITLIMIT_S`) bricht
das System ab und lässt die Felder leer — dann von Hand.

Das Kontextfenster des Modells ist auf 8192 Token gestellt
(`DMS_OLLAMA_KONTEXT`). Mit Ollamas Vorgabe von 4096 wurde bei einem langen
Scan der **Anfang** des Textes abgeschnitten, also genau die erste Seite mit
Rechnungsnummer und Betrag; das Modell fand dann nur den Absender aus der
Fußzeile.

Direkt nach dem Aufnehmen zeigt die Belegansicht „die Aufbereitung läuft"
und lädt sich alle paar Sekunden selbst neu, bis die Seiten da sind — bei
einem Scan mit Texterkennung dauert das einige Sekunden je Seite. Ist die
Aufbereitung gescheitert, steht dort stattdessen der Verweis in den
Fehlerkorb.

**Ohne eingerichtete Erkennung geht kein Scan verloren — er wird sichtbar.**
Der Beleg landet im [Fehlerkorb](#fehlerkorb) mit dem Grund, dass keine
Erkennung eingerichtet ist. Von dort führen die üblichen Wege weiter, in der
Regel *von Hand*.

Das ist der eigentliche Gewinn. Vorher lief so ein Beleg einfach durch: Status
*laufend*, Seiten ohne Text, keine Suche, keine erkannten Felder — und niemand
erfuhr davon. Wer den Worker startet, sieht jetzt außerdem gleich in der ersten
Zeile, ob Erkennung da ist.

**Das Original wird nicht angetastet.** Die erkannte Fassung liegt als
*PDF/A-Derivat* daneben; angezeigt und archiviert wird weiter die Datei, die
hereinkam. Nebenbei entsteht damit das PDF/A aus der Aufbewahrung — allerdings
nur für Belege, die durch die Erkennung gingen.

**Begradigt und gedreht wird nicht**, so verlockend es bei schiefen Scans
wäre: Beides änderte die Seitengeometrie, und die Vorschaubilder entstehen aus
dem Original. Vorschau und PDF lägen dann nicht mehr übereinander.

Kommen viele Scans herein, während keine Erkennung eingerichtet ist, füllt
sich der Fehlerkorb mit einem Eintrag je Beleg. Nach dem Einrichten reiht
**Alle wiederholen** im Fehlerkorb sie in einem Zug neu ein. Verwerfen gibt
es bewusst nicht als Sammelaktion: Das braucht je Beleg eine Begründung.

---

## Wie Belege sich selbst zuordnen

Im Bestand pflegt jemand die Zuordnungsregeln von Hand. Hier entstehen sie aus
bestätigten Zuordnungen: Kundennummern, Zählernummern und Vertragsnummern muss
niemand eintragen — das System merkt sie sich, wenn ein Mensch einmal bestätigt
hat, wohin ein Beleg gehört.

**Deterministische Merkmale schlagen alles.** Steht eine bekannte Kundennummer
im Beleg, ist die Zuordnung eindeutig — auch wenn derselbe Lieferant für
zwanzig Objekte tätig ist. Der Lieferant allein sagt nichts, die Kundennummer
alles.

**Die Anschrift des Objekts zählt wie eine Kundennummer.** Ist nichts
gelernt, sucht das System Straße und Hausnummer der Objekte im Beleg.
Genau ein Treffer ist grün, zwei sind rot — eine Sammelrechnung über zwei
Häuser gehört angesehen.

**Der erste Beleg braucht einen Menschen, der zweite nicht mehr.** Ordnet
jemand einen Beleg von Hand einem Objekt zu (im Posteingang über „Zuordnen
…", am Arbeitsplatz über „Angaben nachtragen"), merkt sich das System die
beschrifteten Nummern aus dem Beleg — Kundennummer, Vertragsnummer,
Zählernummer — für dieses Objekt und diesen Kreditor. Der Hinweis nach dem
Zuordnen sagt, was gelernt wurde, und der Grund steht am Beleg unter *Warum
hier*. Der nächste Beleg desselben Versorgers mit derselben Nummer ist grün.

**Mehrere Kandidaten sind schlechter als keiner.** Deuten die Merkmale eines
Belegs auf zwei Objekte, wird das **rot**, nicht orange. Ein Beleg, der zu zwei
Objekten passt, gehört angesehen.

**Korrigieren heißt umlernen.** Ordnet jemand einen Beleg anders zu, wird die
alte Regel deaktiviert und eine neue geschrieben — nicht überschrieben. Die
alte erklärt später, warum ein Beleg damals anders zugeordnet wurde. Ein
Nachlauf bewertet danach die noch offenen Belege neu; abgeschlossene bleiben
unberührt.

**Nichts wird über die Mandantengrenze gelernt.** Auch nicht „anonymisiert".

Gesucht wird nach Nummern ab vier Zeichen und nach IBANs. Kürzere Folgen — eine
Hausnummer, ein Steuersatz — würden zufällig treffen, und ein falsch
zugeordneter Beleg kostet mehr Zeit, als die Zuordnung spart.

> Noch nicht gebaut: die Ähnlichkeitssuche über Positionstexte, damit die
> Hausmeisterrechnung wieder in Reinigung, Gartenpflege und Winterdienst
> zerfällt. Die Tabelle dafür steht; sie arbeitet vorerst über den exakten
> Text. Laut Konzept darf Ähnlichkeit ohnehin nie besser als orange ausfallen.


---

## Belegart aus dem Inhalt

Die Belegart kam bisher allein vom Eingangsweg: Ein Upload war eine
Rechnung, eine Eingangsquelle trägt ihre Belegart als Stammdatum. Ein Angebot
oder eine Mahnung lief damit als Rechnung durch die sachliche Prüfung.

Jetzt liest der Worker die Belegart aus dem Text — mit Wörtern, nicht mit
einem Modell: „Mahnung", „Zahlungserinnerung", „Mahngebühr" machen eine
Mahnung; „Gutschrift" eine Gutschrift; „Rechnungsnummer" und „Rechnungsdatum"
eine Rechnung; „Angebot", „Kostenvoranschlag", „Auftragsbestätigung",
„Lieferschein", „Mängelanzeige" oder „Kündigung" Schriftverkehr;
„Teilungserklärung", „Verwaltervertrag", „Mietvertrag",
„Versicherungsschein", „Energieausweis", „Baugenehmigung" oder
„Garantieurkunde" eine Dauerakte. Was im Kopf des Belegs steht, zählt
doppelt. Eine Mahnung nennt ihre Rechnung — das Wort „Rechnung" allein
macht daraus keine. Und eine Versicherungs*rechnung* nennt ihren Schein:
Steht eine Rechnungsnummer da, ist es eine Rechnung, keine Dauerakte.

**Umgestellt wird nur, was eindeutig ist.** Ein klarer Sieger mit Abstand
ist grün, und nur dann wechselt der Beleg die Belegart und mit ihr den
Workflow: Die alten Aufgaben entfallen, die neuen entstehen wie beim Eingang.
Das geht nur, solange niemand gestempelt hat — ein Stempel ist eine
Entscheidung über diesen Beleg in diesem Workflow. Und nur, wenn es für die
erkannte Belegart einen aktiven Workflow gibt; sonst bleibt der Beleg, was
der Eingang sagte, und trägt den Hinweis. Unsicheres steht nur als Hinweis
am Beleg.

Unter *Warum hier* steht die Belegart mit ihrer Herkunft: vom Eingangsweg,
aus dem Inhalt (mit den erkannten Wörtern) oder von Hand. Von Hand setzt
man sie im Formular *Angaben nachtragen*; was ein Mensch gewählt hat, stellt
die Erkennung nicht mehr um. Ein Bestandsbeleg aus der Übernahme behält die
Belegart aus der CSV.

Die Testdaten haben Workflows für Rechnung, Schriftverkehr, Mahnung,
Gutschrift, Kundenrechnung und Dauerakte. Ein Haus, das eine Belegart nicht bearbeitet, legt dafür keinen
Workflow an — dann bleibt ein solcher Beleg sichtbar im Workflow der Belegart, die
der Eingang gesetzt hat.

---

## Wie die Erkennung besser und schneller wird

Zwei Leser lesen jeden Beleg, und je Feld gewinnt der sicherere:

- **Regeln** lesen in Millisekunden, was ein festes Muster hat: IBAN (mit
  Prüfziffer), USt-IdNr., E-Mail, Rechnungsnummer, Rechnungsdatum,
  Fälligkeit („Fälligkeitsdatum", „zahlbar bis", „innerhalb von 14 Tagen"),
  Leistungszeitraum, Skonto, Gesamtbetrag. Auch mit zweistelligem Jahr
  („30.08.26") und über eine Tabellenzeile hinweg. Sie laufen immer, auch
  ohne Modell; ein Beleg kommt nie leer an.
- **Das Modell** ergänzt, was Regeln nicht sicher greifen: den Namen des
  Rechnungsstellers, Beträge in Tabellen, Zeiträume in Prosa.

In den Rechnungsdaten steht bei jedem Feld, wer es gelesen hat und wie
sicher. Was auf dem Beleg nicht steht, findet keiner von beiden — eine
E-Mail-Adresse etwa fehlt auf vielen Rechnungen.

**Schneller wird es so:**

| Maßnahme | Wirkung |
|---|---|
| Regeln zuerst | Fälligkeit, IBAN, USt-IdNr., E-Mail und Nummer stehen sofort, das Modell läuft daneben |
| Modell bleibt geladen (`keep_alive` 30 Minuten) | spart je Beleg das Laden, rund zwanzig Sekunden |
| Antwortlänge begrenzt | ein Modell, das ins Erzählen kommt, schreibt nicht minutenlang |
| Kleineres Modell (`DMS_OLLAMA_MODELL=qwen2.5:3b-instruct`) | etwa doppelt so schnell, liest schlechter — die Regeln fangen das Wichtigste |
| Grafikkarte mit 8 GB Speicher | fünf- bis zehnmal schneller als die CPU; das ist der eigentliche Hebel |
| ZUGFeRD oder XRechnung vom Lieferanten anfordern | kein Modell nötig, alle Felder mit Vertrauen 1 |

## Neue Kreditoren aus Belegen

Kommt eine Rechnung von einem Dienstleister, den es als Kreditor noch nicht
gibt, legt das System ihn **nicht** an — es schlägt ihn vor. Der Vorschlag
trägt, was die Erkennung gelesen hat: Name, USt-IdNr., IBAN. Er steht am
Arbeitsplatz zum Beleg als Karte „Neuer Kreditor vorgeschlagen“ und unter
*Stammdaten* → „Vorgeschlagene Kreditoren“ für alle offenen.

Im *Posteingang* steht der Vorschlag außerdem gleich in der Zeile des
Belegs unter „Zuletzt aufgenommen" als Marke „Neu: …" mit dem Knopf
„Anlegen …". Er öffnet eine Seitenmaske am rechten Rand mit derselben Karte;
die Liste bleibt darunter stehen, und nach dem Anlegen zeigt die Zeile den
Kreditor.

Genauso steht ein Beleg **ohne Objekt** in der Zeile mit der Marke „ohne
Objekt" und dem Knopf „Zuordnen …": Die Seitenmaske nimmt Objekt und
Ordnungsgruppe entgegen, und das System lernt dabei die Nummern aus dem
Beleg für das nächste Mal.

Drei Handlungen, alle nur mit dem Recht, Stammdaten zu pflegen:

- **Als Kreditor anlegen und zuordnen.** Die Felder lassen sich vorher
  berichtigen, eine E-Mail für Systemaktionen kommt dazu. Der Kreditor
  entsteht, die IBAN als Bankverbindung im Stand *neu* — bestätigt wird sie
  gesondert, das ist der Betrugsschutz. Alle offenen Belege desselben
  Rechnungsstellers werden mit zugeordnet, ihre Prüfung läuft neu, ihre
  Aufgaben bekommen ihren Bearbeiter.
- **Zuordnen** einem vorhandenen Kreditor, wenn nur der Name im Beleg
  abweicht.
- **Verwerfen**, wenn der Beleg keinen Kreditor braucht.

Beim nächsten Beleg dieses Absenders greift die Zuordnung dann von selbst
über Name oder USt-IdNr.

---

## Die Ampel

Zwei Werte, weil zwei verschiedene Fragen dahinterstehen.

**Extraktion** — wie sicher wurde gelesen? Bei einer strukturierten Rechnung
ist das per Definition sicher. Bei einem Modell ist es dessen eigene
Einschätzung, gedeckelt.

**Plausibilität** — ergibt das Gelesene fachlich Sinn? Ein Beleg kann perfekt
gelesen und trotzdem falsch sein.

**Die Gesamtampel ist der schlechtere der beiden.** Grün nur, wenn beide grün
sind.

### Was geprüft wird

| Prüfung | Wirkung |
|---|---|
| Bankverbindung gehört zum Kreditor | **hält an** |
| Dublette: Kreditor + Rechnungsnummer + Betrag | **hält an** |
| Netto + Steuer ergibt den Rechnungsbetrag | orange |
| Pflichtangaben nach § 14 UStG vollständig | orange |
| Kreditor zugeordnet | orange |
| Betrag innerhalb der Vertragstoleranz | orange |

Die ersten beiden **färben nicht nur, sie halten an**: Der Lauf geht in
Klärung, es sind keine Stempel mehr möglich, und der Beleg erscheint im
Klärungspostfach. Bei beiden wäre der Schaden groß und die Korrektur teuer —
eine gefälschte Bankverbindung sieht man dem Beleg nicht an, und eine doppelt
gezahlte Rechnung holt man sich mühsam zurück.


### Mahnungen

Eine Mahnung läuft nicht wie ein gewöhnlicher Beleg durch. Sie ist keine
Forderung, die man bezahlt, sondern eine Aussage über eine andere Forderung.
Deshalb sucht das System die Ursprungsrechnung — über Kreditor und
Rechnungsnummer, **nicht** über den Betrag, denn eine Mahnung trägt
Mahngebühren — und wertet deren Zustand aus:

| Zustand der Rechnung | Reaktion |
|---|---|
| abgeschlossen und archiviert | **hält an** — Doppelzahlungsgefahr |
| noch im Lauf | orange, mit Stufe und Liegezeit |
| in Klärung | orange, nennt den Verantwortlichen |
| nicht auffindbar | orange — der Beleg fehlt im System |

In allen Fällen, in denen eine Rechnung gefunden wird, werden beide
verkettet — auch wenn der Befund harmlos ist. Sie gehören in dieselbe Akte.

Der letzte Fall ist der übersehene: Eine Mahnung ohne auffindbare Rechnung ist
oft der einzige Hinweis darauf, dass ein Beleg nie angekommen ist. Das fällt
sonst erst auf, wenn die Frist längst abgelaufen ist.

Dass eine Mahnung **nie separat bezahlt** wird, ist eine Sperre, kein
Hinweis: Die Zahlungssperre weist eine Mahnung als Erstes ab, vor Freigaben,
Pflichtstufen und Summenzwang. Bezahlt wird die Rechnung, auf die sie sich
bezieht.

### Warum die Hinweise im Klartext stehen

Jeder Befund trägt einen Satz, der sagt, was zu tun ist. Eine rote Ampel ohne
Begründung wäre ein Rätsel: Der Bearbeiter würde selbst suchen, was auffällig
ist, und das kostet mehr Zeit, als die Prüfung spart. Die Hinweise stehen am
Beleg und an der Aufgabe.

Wird ein Befund behoben — etwa der Kreditor zugeordnet — verschwindet er beim
nächsten Prüflauf, und die Ampel färbt sich zurück.

> Noch nicht geprüft: ob das Wirtschaftsjahr offen ist und ob die
> Budgetgrenze eingehalten wird. Beides braucht Daten, die es noch nicht gibt
> — einen Jahresabschluss und das verbrauchte Budget aus der Kontierung.


---

## Anmelden und abmelden

Die Anmeldung läuft über das Geschäftskonto bei Microsoft — oder, bei einem
angebundenen Hausverwaltungssystem, über die dortige Anmeldung: Wer in Remas
angemeldet ist, öffnet das DMS von dort aus. **Das DMS kennt kein eigenes
Passwort** — es gibt nichts zurückzusetzen und nichts zu verwalten. Wer im
Unternehmen gesperrt wird, ist damit auch im DMS gesperrt, ohne dass jemand
daran denken muss.

*Abmelden* steht oben rechts auf jeder Seite. Es beendet die Sitzung
tatsächlich, nicht nur im Browser: Der Eintrag in der Datenbank wird
geschlossen, ein mitgeschnittenes Cookie nützt danach nichts mehr.

Danach geht es weiter zur Abmeldung bei Microsoft, damit auch die dortige
Sitzung endet — auf einem gemeinsam genutzten Rechner ist das der Unterschied.
Dafür muss die Adresse `<DMS_BASIS_URL>/anmeldung` in der App-Registrierung
als **Abmelde-URL** (Front-channel logout, *post_logout_redirect_uri*)
eingetragen sein; sonst bleibt der Browser auf einer Microsoft-Seite stehen,
abgemeldet ist man trotzdem.

> Noch nicht da: Dieser Weg folgt dem OpenID-Connect-Standard, ist aber noch
> nicht gegen ein echtes Entra ID geprüft — das geht erst mit der
> App-Registrierung des Hauses.

### Eine Sitzung endet auch von selbst

| Grund | Wann |
|---|---|
| Untätigkeit | nach 8 Stunden ohne Aufruf |
| Ablauf | 12 Stunden nach der Anmeldung, unabhängig von der Nutzung |
| Sperrung | sofort, sobald der Benutzer auf inaktiv gesetzt wird |
| Widerruf | wenn jemand alle Sitzungen eines Benutzers beendet |

Der dritte Punkt ist der Grund für die ganze Bauart: Die Sitzung steht in der
Datenbank und wird bei **jedem** Aufruf nachgeschlagen. Ein selbsttragendes
Token im Cookie wäre schneller, würde aber bis zum Ablauf weitergelten — ein
gesperrter Mitarbeiter arbeitete bis zu zwölf Stunden weiter.

### „Zu diesem Konto gibt es keinen Zugang"

Diese Meldung heißt: Die Anmeldung bei Microsoft hat geklappt, aber im DMS
ist kein Benutzer angelegt.

**Das ist kein Fehler, sondern die Regel.** Wer im DMS arbeiten darf,
entscheidet die Verwaltung — nicht Microsoft. Andernfalls hätte jeder im
Unternehmen mit dem ersten Anmeldeversuch Zugriff auf Rechnungen, und die
Rechtevergabe liefe der Anmeldung hinterher.

Ein neuer Kollege wird also erst angelegt, dann meldet er sich an. Beim ersten
Mal wird sein Microsoft-Konto über die E-Mail-Adresse mit dem Benutzer
verknüpft; danach gilt die Verknüpfung, nicht mehr die Adresse. Ein
Namenswechsel kostet deshalb keinen Zugang.

Benutzer werden unter *Benutzer und Rollen* angelegt, gesperrt und mit
Rollen versehen — siehe [Benutzer anlegen heißt nicht: Zugang
geben](#benutzer-anlegen-heißt-nicht-zugang-geben).

---

## Ablagen

Wie in Amagno hat das System mehrere **Ablagen**. Eine Ablage sagt, *wo*
ein Beleg liegt und *wer ihn sieht*; die Belegart sagt, *was* er ist und
welchen Workflow er nimmt. Ausgeliefert werden zwei: **Lieferantenrechnungen**
(Rechnung, Gutschrift, Mahnung) und **Schriftverkehr** (Schriftverkehr,
Sonstiges). Weitere legen Sie unter *Konfiguration → Ablagen* an — mit Name,
Kurzcode und den Belegarten, deren Belege beim Eingang von selbst in ihr
landen. Eine Ablage ist der **Standard** und nimmt alles auf, was sonst
keine findet. Eine Ablage wird nie gelöscht, nur deaktiviert.

### Jede Ablage hat ihren Workflow

Der Workflow eines Belegs hängt an **Ablage und Belegart**. Lieferantenrechnungen
behalten getrennte Workflows für Rechnung, Gutschrift und Mahnung; eine neue
Ablage wie *Kundenrechnungen* bekommt eigene. Hat eine Ablage für eine
Belegart keinen eigenen Workflow, gilt der **Hausstandard** der Belegart.
Die Ablage geht vor: Eine Kategorie, die einen Workflow benennt, verfeinert
nur innerhalb der Ablage; in einem Workflow einer fremden Ablage landet ein
Beleg nie.

Unter *Konfiguration → Ablagen* steht je Ablage und Belegart, welcher
Workflow gilt — eigener Workflow, Entwurf oder Hausstandard — mit dem Weg in
den Editor. Eine **neue Ablage** bringt je Belegart einen Entwurf als Kopie
des Hausstandards mit, sofort bearbeitbar; bis er unter *Workflows* aktiviert
ist, gilt der Standard. Wer eine Ablage anlegt, aber keine Workflows
konfigurieren darf, bekommt die Ablage ohne Entwürfe; *eigenen Workflow
anlegen* steht dann dem offen, der das Recht hat.

Wird ein Beleg in eine andere Ablage gelegt, folgt sein Lauf dem Workflow der
neuen Ablage — solange er noch keinen Stempel trägt. Trägt er einen, bleibt
der begonnene Weg, und die Belegansicht sagt das.

### Wie ein Beleg in seine Ablage kommt

Beim Hochladen steht die Ablage auf *aus der Belegart*: Der Beleg landet
dort, wo seine Belegart hingehört, und wenn die Erkennung die Belegart
berichtigt (aus der Rechnung wird ein Schreiben), wandert er mit. Wer beim
Hochladen eine Ablage **wählt**, legt sie fest — dann stellt die Erkennung
nichts mehr um. Dasselbe gilt für *Ablage wechseln* in der Belegansicht:
Das geht jederzeit, auch nach der Archivierung (die Ablage ist ein
Ablagemerkmal, kein Teil des Belegs), braucht eine Begründung und
hinterlässt eine Spur. In eine Ablage legen darf, wer dort *bearbeiten*
darf.

### Kundenrechnungen

Die Ablage **Kundenrechnungen** nimmt Rechnungen des Hauses an Mieter und
Eigentümer auf — Belegart *Kundenrechnung*, ausgehend. Der **Kunde** ist
eine Person aus den Stammdaten (Mieter, Eigentümer), kein Kreditor; das
Formular *Angaben nachtragen* bietet die Personen des Hauses an. Die
Rechnungsdaten sind dieselben wie bei einer Eingangsrechnung, nur steht
statt Kreditor der Kunde, und die Vorsteuer-Pflichtangaben werden nicht
geprüft — das Haus ist selbst der Rechnungssteller.

Der Hausstandard-Workflow hat vier Stufen: **Sachlich geprüft**
(Objektverantwortliche), **Versandfreigabe** (Buchhaltung), **Versendet**
(Stempel durch den Bearbeiter — Versand per Post oder aus dem Mailprogramm)
und **Zahlungseingang**. Die letzte Stufe ist **fällig am Zahlungsziel**
der Rechnung, nicht nach einer Frist ab Anlage; wird das Zahlungsziel erst
später eingetragen, zieht das System die Fälligkeit nach. Dort stempelt die
Buchhaltung **Bezahlt** — oder **Gemahnt**: Das ist eine Klärung mit
Kommentar und Wiedervorlage; die Rechnung wartet an derselben Stufe, und der
nächste Stempel ist wieder *Bezahlt* oder *Gemahnt*. Keine Kontierung als
Aufwand, keine Zahlungsübergabe, keine automatische Mahnmail und kein
Bankabgleich — beides wären eigene Schritte.

Weil ein Mensch die Rechnung in *Kundenrechnungen* legt, macht die
Erkennung aus ihr keine Lieferantenrechnung, auch wenn eine Rechnungsnummer
im Text steht: **Die Ablage begrenzt die Belegart.** Ändern darf sie nur ein
Mensch.

### Dauerakten

Die Ablage **Dauerakten** nimmt auf, was liegt statt zu laufen:
Teilungserklärung, Gemeinschaftsordnung, Verwaltervertrag, Mietverträge,
Versicherungsscheine, Wartungsverträge, Energieausweis, Baugenehmigung,
Garantieurkunden — Belegart *Dauerakte*. Niemand prüft sie sachlich oder
kontiert sie. Der Hausstandard hat **eine Stufe**: *Ablegen*, beim
Objektverantwortlichen, ohne Frist und ohne Eskalation. Der Stempel
**Abgelegt** archiviert die Akte sofort; sie ist danach fest. *Zur Klärung*
und *Abgelehnt* bleiben möglich — abgelehnt heißt „das ist keine
Dauerakte". Ein Mensch stempelt, weil die Erkennung eine Teilungserklärung
keinem Objekt zuordnen kann und eine falsch abgelegte Akte für immer
verloren wäre.

Statt Rechnungsdaten trägt eine Dauerakte **Titel** (Pflicht — der Name,
unter dem sie gefunden wird), **gültig ab**, **gültig bis**,
**Vertragspartner** (ein Kreditor, etwa der Versicherer) und **Bauteil**
(die Garantieurkunde der Heizung gehört zur Heizung). Objekt und Kategorie
sind dieselben wie bei jedem Beleg. Titel und Gültigkeit liest das System
aus dem Text, wenn sie dort beschriftet stehen („Versicherungsbeginn",
„Laufzeit bis"); der Rest kommt über *Angaben nachtragen*. Wer eine Datei
im Posteingang in die Ablage *Dauerakten* legt, lädt eine Dauerakte hoch —
die Belegart folgt der Ablage.

**Die Aufbewahrung beginnt mit dem Ende der Gültigkeit, nicht mit dem
Eingang.** Solange *gültig bis* leer ist, gilt die Akte bis auf Weiteres
und hat **keine** Frist — die Belegansicht zeigt „bis auf Weiteres", und
die Akte erscheint nie unter den löschfälligen Belegen. Kommt der
Nachfolger (die neue Police, der neue Vertrag), trägt man am Vorgänger das
Ende der Gültigkeit ein — in der Belegansicht unter *Dauerakte*, die
**eine** Änderung, die an einer archivierten Akte möglich ist, und sie geht
nur einmal. Das darf, wer den Beleg in seiner Ablage bearbeiten darf, und
das Datum liegt nie vor dem Tag der Archivierung: Ein älteres Ende trägt
man vor dem Ablegen ein. Ist die Akte bereits eingeschränkt (Löschanspruch),
sieht sie niemand mehr, und der Anspruch wartet. Ab dann rechnet die Frist wie
immer: zehn Jahre ab Jahresende, oder was für die Belegart hinterlegt ist.
Der Nachfolger wird über *Storno und Neuerfassung* verkettet; die
Belegansicht zeigt *Ersetzt* und *Ersetzt durch*. Die Objektsperre im
Speicher wird für zehn Jahre ab Archivierung gesetzt und beim Ende der
Gültigkeit **verlängert**, nie verkürzt.

**Das Merkmal „Dauerakte" ist etwas anderes als die Belegart.** Es steht
unter *Merkmale* in jeder Belegansicht und heißt an einer Rechnung oder
einem Protokoll: Dieser Beleg gehört *zusätzlich* in die Dauerakte des
Objekts — die Rechnung der neuen Heizung, das Abnahmeprotokoll. Beim
Verwalterwechsel landen beide im Ordner `dauerakte/` der Objektakte, das
Manifest sagt, was Belegart und was Merkmal war. Setzen darf das Merkmal,
wer den Beleg in seiner Ablage bearbeiten darf. Das zweite Merkmal der
Testdaten, *umlagefähig*, ist vorbereitet und wirkt noch nirgends.

Mieter sehen keine Dauerakten — auch nicht den eigenen Mietvertrag; ob und
welche sie sehen sollen, ist eine Frage an das Haus, die offen bleibt.

### Rechte je Ablage

Zwei Rechte gelten je Ablage, einstellbar unter *Konfiguration → Ablagen
→ Rechte je Ablage*: **ansehen** und **bearbeiten**. Dort steht je Rolle
eine Tabelle: ein Haken bei *alle Ablagen* gilt überall, Haken bei
einzelnen Ablagen begrenzen das Recht auf diese. Wer eine Ablage nicht
ansehen darf, sieht ihre Belege nirgends — nicht in der Suche, nicht im
Postfach, nicht in einer Summe —, auch wenn er für das Objekt zuständig
ist. Wer in einer Ablage nicht bearbeiten darf, kann keinen Beleg dorthin
legen. Alle übrigen Rechte einer Rolle (kontieren, stempeln, exportieren,
Verwaltung) gelten unabhängig von der Ablage; welcher **Stempel** in welcher
Ablage gesetzt werden darf, grenzt man dagegen unter
[Stempelrechte](#stempelrechte) ein. Einer Rolle, die ansehen
darf, lässt sich das Sichtrecht hier nur einschränken, nicht ganz nehmen —
Sicht entzieht man, indem man die Rolle entzieht.

Wer über keine Rolle ein Sichtrecht hat (keine Rolle, oder nur eine ohne
*ansehen*) und seine Belege allein über die Objektzuständigkeit sieht,
sieht weiter alle Ablagen: Die Ablage schränkt ein, was Rollen öffnen; sie
nimmt niemandem, was er heute hat.

Die Ablagen pflegt, wer *Stammdaten pflegen* darf; die Rechte je Ablage
vergibt, wer *Benutzer verwalten* darf — dasselbe Recht wie für jedes
andere Rollenrecht, weil es dasselbe ist.

---

## Schriftverkehr: wer bekommt es, und was ist wichtig

Ein Schreiben soll beim richtigen Mitarbeiter landen, und bei wichtigen
Sachen soll die Geschäftsleitung davon erfahren. Beides stellt das Haus
ein, nichts davon steht im Programm fest.

### Wer das Schreiben bekommt

Die Kenntnisnahme geht an den **ermittelten Empfänger**, in dieser
Reihenfolge:

1. **Eine im Schreiben genannte Person** — der volle Name oder das Kürzel
   („z. Hd. AA“). Kürzel vergeben Sie unter *Konfiguration → Benutzer*,
   zwei bis fünf Buchstaben, je Haus eindeutig.
2. **Der Absender** — unter *Konfiguration → Schriftverkehr* kann ein
   Absender („Amtsgericht“, „Rechtsanwälte“) fest an eine Person oder
   Gruppe gehen. Geprüft wird der Korrespondent, sonst der Kopf der ersten
   Seite.
3. **Das Thema** — der Spezialist des Spezialgebiets, das an der
   Ordnungsgruppe hängt (wie bisher).
4. **Das Objekt** — wer für das Objekt verantwortlich ist (wie bisher).

Im Workflow heißt diese Zuständigkeit *Ermittelter Empfänger*. Unter *Warum
hier* in der Belegansicht steht, welche Regel gegriffen hat.

### Was wichtig ist

Ein Schreiben ist **wichtig**, wenn

- sein **Thema** die Geschäftsleitung informiert (Haken unter
  *Konfiguration → Schriftverkehr → Themen*; ausgeliefert: *Rechtssache*),
  oder
- ein **Signalwort** im Text steht (*Klage*, *Mahnbescheid*, *Kündigung*,
  *Rechtsanwalt* — erweiterbar). Ein Signalwort kann zugleich das Thema
  setzen, etwa *Klage → Rechtssache*; ein von Hand gesetztes Thema stellt
  es nicht um. Geprüft wird das ganze Wort: „Klagenfurt“ ist keine Klage.

Wichtige Schreiben tragen die rote Marke **Wichtig** im Postfach, in der
Suche und am Beleg.

### Was dann passiert

Der Workflow *Schriftverkehr* hat eine Verzweigung **Wenn wichtig**: Dann
laufen zwei Aufgaben **gleichzeitig** — die Kenntnisnahme beim ermittelten
Empfänger mit kürzerer Frist (24 statt 48 Stunden) und eine eigene
Kenntnisnahme der **Geschäftsleitung**. Das Schreiben ist erst erledigt,
wenn beide gestempelt haben; beides steht im Belegweg. Keine Mail: Die
Aufgabe steht im Postfach, die Zahl wird rot, die Sammelmail nennt sie.

Bleibt eine Kenntnisnahme über ihre Frist hinaus liegen, **eskaliert** sie
an die Rolle Geschäftsleitung (48 Stunden nach der Frist, bei wichtigen
Schreiben 24). Die Aufgabe wandert dann zur Rolle; wer sie vorher hatte,
steht im Protokoll. Alle Fristen sind Einstellungen an den Stufen des
Workflows, keine Konstanten.

Die Regeln gelten nur für Schriftverkehr. Eine Rechnung hat ihren eigenen
Weg über Betragsgrenzen und Freigabestufen.

---

## Posteingang

### Welche Dateien hereinkommen

Der Posteingang nimmt **PDF**, **XML-Rechnungen** (XRechnung ohne
PDF-Hülle), **E-Mails** als `.eml` — und ein **ZIP-Archiv** mit solchen
Dateien. Das Archiv wird beim Aufnehmen entpackt, und jede Datei darin geht
denselben Weg wie ein einzelner Upload: eigener Beleg, eigener Hash, eigene
Dublettenprüfung. Fünf Rechnungen in einem ZIP sind danach fünf Belege, und
der Posteingang sagt „5 Belege aufgenommen". Ordner im Archiv, Apple-Beiwerk
und Punktdateien werden übergangen; ein Archiv im Archiv wird nicht
entpackt, sondern mit Namen genannt.

**Entschieden wird am Inhalt, nicht am Namen.** Eine Datei, die
`rechnung.pdf` heißt und ein Bild ist, ist ein Bild. Bilder (JPEG, PNG,
TIFF), Office-Dateien und alles Unbekannte werden **abgewiesen, mit
Dateinamen und Grund** — bevor etwas in der Ablage liegt. Ein fotografierter
Beleg kommt als PDF herein, etwa über die Scan-App des Telefons; eine
Bildverarbeitung gibt es noch nicht. Was abgewiesen wurde, hält die übrigen
Dateien nicht auf.

Der Anlass dieser Regel war ein ZIP, das als **ein** Beleg aufgenommen
wurde: null Seiten, keine Nummer, keine Felder, aber eine offene Aufgabe im
Postfach. Deshalb gibt es ein zweites Netz im Worker: Kommt über einen
überwachten Ordner oder ein Postfach doch eine Datei an, die kein PDF, keine
XML-Rechnung und keine E-Mail ist, bleibt der Beleg in *Aufbereitung* und
steht im [Fehlerkorb](#fehlerkorb) mit der erkannten Art. Dort wird er
**verworfen** (Storno) oder die richtige Datei kommt neu herein. Ein Beleg
ohne Seiten läuft nie still in den Workflow.

### Eingangsstempel und Paginiernummer

Sobald die Aufbereitung eines Belegs abgeschlossen ist (Seiten gerendert,
Text gelesen), bekommt er zwei Dinge, ohne dass jemand etwas tut:

- einen **Eingangsstempel** auf der ersten Seite — *Posteingang*, die
  Paginiernummer, wer den Beleg hereingebracht hat und das Datum. Er ist ein
  gewöhnlicher Stempeltyp (*Posteingang*, Entscheidung „Eingang") und lässt
  sich unter *Konfiguration → Stempel* gestalten oder deaktivieren; er hängt
  an keiner Stufe und ist keine Entscheidung, deshalb steht er nicht in der
  Stempelkette und lässt sich nicht verschieben.
- eine **Paginiernummer**: fortlaufend, lückenlos, je Haus und Jahr, danach
  unveränderlich. Präfix, Jahr im Nummernkreis, Stellen und an/aus stellen
  Sie unter *Konfiguration → Paginierung* ein; der Zählerstand selbst lässt
  sich nicht stellen. Die Nummer steht in der Trefferliste, im Kopf des
  Belegs und findet ihn in der Suche.

Bestandsübernahmen aus Amagno bekommen weder Stempel noch Nummer: Ein Beleg
von damals ist nicht heute eingegangen. Belege, die vor dieser Fassung
hereinkamen, bleiben ohne — nachträglich nummeriert wird nicht.

Unter *Posteingang* kommen Belege ins System. Zwei Wege, und welcher es ist,
entscheidet ein Mensch — nicht eine Erkennung:

**Einzelner Beleg.** Datei wählen, aufnehmen, fertig. Der Beleg geht sofort in
den Workflow. Oder die Datei aus dem Explorer auf die Seite ziehen — irgendwohin,
nicht nur auf die gestrichelte Fläche; die leuchtet auf, sobald eine Datei
über der Seite ist — dann wird sie sofort aufgenommen, ohne Knopf. Ablage und
*Stapelscan* deshalb vorher wählen.

**Mehrere auf einmal.** Mehrere Dateien wählen oder ziehen: Jede wird ein
eigener Beleg (mit Häkchen *Stapelscan*: ein eigener Stapel). Bei einer Datei
landet man beim Beleg; bei mehreren bleibt man im Posteingang mit der Zeile,
was angekommen ist.

**Ein Beleg ohne erkannte Angaben verschwindet nicht.** Ein Scan ohne
Textebene, ein Foto, ein Beleg ohne eingerichtete Erkennung kommt ohne Objekt
und ohne Kreditor an. Ohne Objekt gibt es keine Objektverantwortliche, also
hat seine Aufgabe zunächst niemanden. Solche Belege stehen unter *Postfächer*
im Abschnitt **Ohne Zuständigkeit** und am Arbeitsplatz in der gleichnamigen
Gruppe, sichtbar für alle im Haus. Am Arbeitsplatz steht dann vor der
Entscheidung das Formular **Angaben nachtragen**: Objekt, Ordnungsgruppe,
Kreditor, Rechnungsnummer, Datum, Betrag. Was erkannt wurde, bleibt; was
eingetragen wird, gilt. Danach hat die Aufgabe ihren Bearbeiter, und der
Beleg erscheint dort, wo er hingehört.

**Zuletzt aufgenommen** zeigt, was Sie selbst über den Posteingang
hereingebracht haben und was davon noch etwas von Ihnen braucht: *wird
aufbereitet* (der Worker liest und rendert), ohne Objekt, ohne Kreditor,
*abgelehnt* (Dublette). Ein Upload verschwindet damit nicht in einer
Warteschlange — die Frage „ist er angekommen?" steht hier beantwortet, nicht
in der Belegsuche. Sobald ein Beleg Objekt und Kreditor hat und bei seinem
Bearbeiter liegt, verlässt er die Tabelle; darüber bleibt ein Satz mit Link,
welche Belege im Workflow sind. Die Liste zeigt nur die eigenen Uploads; was
Kollegen hereinbringen, steht unter *Belege*.

**Stapelscan.** Aus dem Scanner kommt eine Datei mit zwanzig Belegen. Sie wird
zuerst gelesen, gerendert und getrennt — und erst nach Ihrer Bestätigung
entstehen daraus Dokumente.

### Warum der Umweg

Bis zur Übernahme ist **nichts geschrieben**, was zurückgenommen werden
müsste. Würde die Scandatei erst ein Beleg und danach zerlegt, hätte sie einen
Prüfwert über zwanzig Belege, Seiten in der Belegtabelle und womöglich schon
einen laufenden Workflow. Beim Zerlegen müsste all das rückgängig gemacht
werden — und der Prüfwert des ersten Belegs wäre nie der Prüfwert der Datei,
die tatsächlich eingegangen ist.

Deshalb ist ein Stapel **kein Beleg**. Erst beim Übernehmen bekommt jeder
Beleg seine eigene PDF-Datei und seinen eigenen Prüfwert.

### Trennung und Korrektur

Erkannt wird ein **Trennblatt**: eine fast leere Seite, auf der „Trennblatt",
„Trennseite" oder „Separator" steht. Das Wort mitten in einer langen Rechnung
zählt nicht — eine Druckereirechnung kann Trennblätter als Position führen.

Die Korrekturansicht zeigt alle Seiten als Miniaturen, nach Beleg gruppiert.
An jeder Seite steht *hier trennen* beziehungsweise *Trennung aufheben*; jede
Änderung nummeriert die Belege neu. **Diese Ansicht ist kein Zugeständnis an
eine schwache Erkennung, sondern Teil des Entwurfs** — keine automatische
Trennung ist fehlerfrei, und ein falsch getrennter Stapel erzeugt zwanzig
falsche Belege auf einmal.

Was von Hand geändert wurde, ist als solches vermerkt. Der Unterschied ist die
Grundlage für die Frage, wie gut die Erkennung tatsächlich ist.

### Zwischen Hochladen und Prüfen

Ein Stapel steht kurz auf *Aufbereitung*: Seiten lesen und rendern übernimmt
der Worker, nicht die Weboberfläche. Bei dreißig Seiten wäre das nichts für
einen Klick, der auf eine Antwort wartet. Die Prüfansicht sagt es und bittet
um erneutes Laden.

**Barcode-Trennblätter** werden auch ohne Klarschrift erkannt: Trägt eine
fast leere Seite einen Barcode (Code 128, QR und die üblichen anderen), gilt
sie als Trennblatt, und die Korrekturansicht nennt den gelesenen Inhalt.
Druckt das Haus seine Blätter mit festem Text, sagt `DMS_TRENNBARCODE` (ein
Muster, etwa `^TRENN`), welcher Barcode zählt — dann ist eine Seite, die nur
ein Paketetikett trägt, kein Trennblatt.

---

## Belege, die von selbst hereinkommen

Upload und Scan beginnen bei einem Menschen. Zwei weitere Wege laufen ohne
Zutun, im Worker: ein **überwachter Ordner** und ein **Mailpostfach**. Was sie
finden, geht durch denselben Eingang wie ein Upload — dieselbe
Dublettenprüfung, dieselbe Aufbereitung, dieselbe Warteschlange. Eine Quelle
liefert Dateien, sonst nichts.

Unter *Eingangsquellen* steht, was eingerichtet ist und ob es läuft.

### Was eine Quelle mitbringt

Jede Quelle kann Objekt, Ordnungsgruppe und Belegart vorbelegen. Ein Ordner je
Objekt oder ein Postfach nur für Handwerkerrechnungen erspart damit die
Zuordnung von Hand.

Der **Takt** steht an der Quelle: Ein Ordner darf häufiger abgefragt werden
als ein Postfach — der eine kostet einen Verzeichniseintrag, das andere eine
Anmeldung.

### Überwachter Ordner

Der Weg, über den in der Praxis ein Netzwerkscanner oder ein FTP-Server
ablegt. Aufgenommen werden PDF, XML, `.eml` und ZIP-Archive davon; alles
andere bleibt liegen. Auch hier entscheidet der Inhalt: Eine `.pdf`, die ein
Bild ist, wird nicht aufgenommen, und die Quelle zeigt das als letzten Fehler
(nur die Art, nie der Dateiname). Dasselbe gilt für Anhänge im Postfach.

**Eine Datei, die noch geschrieben wird, wird nicht angefasst.** Ein Scanner
öffnet sie und füllt sie über Sekunden; wer sofort liest, bekommt ein halbes
PDF — und das System meldete einen kaputten Beleg, der in Ordnung war. Erst
nach zehn Sekunden ohne Änderung gilt eine Datei als fertig (einstellbar).

**Verschoben wird nach dem Aufnehmen, nie davor** — sonst ist die Datei weg,
wenn die Aufnahme scheitert. Ohne eingestellten Zielordner bleibt sie ganz
liegen; ein Programm, das ungefragt in fremden Ordnern aufräumt, macht mehr
kaputt als es hilft. Dass sie trotzdem nicht zweimal hereinkommt, trägt die
Merkliste.

### Mailpostfach

Abgeholt wird über IMAP. **Jeder Rechnungsanhang wird ein eigener Beleg** —
eine Mail mit drei Rechnungen ergibt drei. Signaturbilder und Briefköpfe
werden übergangen, sonst entstünde aus jeder Kanzleimail ein Dutzend Belege
aus Grafiken.

**Eine Mail ohne verwertbaren Anhang wird selbst zum Beleg**, als
Schriftverkehr. Sie zu überspringen wäre der schlechteste Ausgang: Der
Absender hat geschrieben, im DMS stünde nichts, und niemand erführe davon.
Betreff, Absender und Text sind durchsuchbar; eine Seitenvorschau gibt es
nicht.

**Nichts wird gelöscht und nichts verschoben.** Die Merkliste trägt, dass
keine Nachricht zweimal hereinkommt. Wer möchte, lässt gelesene Nachrichten
als gelesen markieren — mehr nicht.

### Das Passwort steht nicht in der Datenbank

In der Quelle steht der **Name** einer Umgebungsvariablen, nicht das Passwort.
Das Geheimnis liegt auf dem Rechner, auf dem der Worker läuft. Ein
Datenbankauszug gibt damit keinen Postfachzugang her, und wer eine Quelle
einrichtet, sieht nie ein Passwort, das er weiterreichen könnte.

### Wer die Quelle trägt

Eine Quelle arbeitet unter den Rechten dessen, der sie eingerichtet hat. Das
ist zurechenbar — am Beleg steht ein Name, den man fragen kann — und es
begrenzt von selbst: Eine Quelle kann nichts anlegen, was ihr Einrichter nicht
auch von Hand anlegen könnte.

Scheidet die Person aus und wird ihr Zugang gesperrt, **steht die Quelle
still**. Das ist gewollt: Sie steht dann sichtbar still, statt unter dem Namen
eines Ausgeschiedenen weiterzulaufen.

### Wenn etwas nicht mehr läuft

Niemand sieht zu. Deshalb stehen unter *Eingangsquellen* zwei Zeitpunkte
nebeneinander: *nachgesehen* und *zuletzt etwas bekommen*. Der Unterschied ist
die Auskunft — eine Quelle, die läuft und nichts findet, ist etwas anderes als
eine, die gar nicht mehr läuft.

Ein Fehler steht an der Quelle, nicht im Log: Ein falscher Pfad, ein
abgelaufenes Passwort. Und er hält die anderen Quellen nicht auf.

Eingerichtet wird unter *Eingangsquellen* (Ordner oder Postfach, mit
Vorbelegung von Objekt, Gruppe und Belegart).

> Noch nicht da: Der IMAP-Teil ist **nicht gegen einen echten Mailserver
> geprüft**; getestet ist alles danach: was aus einer Nachricht wird, die
> Merkliste, der Durchgang, die Fehlerbehandlung.



---

## Fehlerkorb

Die Aufbereitung — lesen, rendern, Text gewinnen, Felder erkennen — läuft im
Hintergrund und kann scheitern. Dreimal versucht es das System von selbst,
dann gibt es auf. Was dann?

**Zuerst: Der Beleg ist nicht verloren.** Sein Workflow startet beim *Eingang*,
nicht nach der Aufbereitung. Die Aufgabe liegt also im Postfach, und jemand
kann sie bearbeiten. Was fehlt, sind Vorschau, Seitentext und erkannte Felder.
Der Beleg ist unvollständig, nicht weg.

Genau deshalb gibt es die Seite *Fehlerkorb*: Ohne sie öffnete jemand einen
leeren Beleg und wüsste nicht, warum er leer ist.

### Zwei Listen

**Aufgegeben** — die Warteschlange hat aufgehört und den Grund hinterlassen.
Dort steht, was schiefging (`ocrmypdf: exit 2`), aus welcher Warteschlange es
kam und wie oft versucht wurde.

**Hängt** — seit mehr als einer halben Stunde in Aufbereitung, ohne dass
überhaupt etwas gemeldet wurde. Der häufigste Grund ist ein Worker, der
zwischendurch beendet wurde: Dann gibt es keinen Auftrag mehr, der scheitern
könnte, und ohne diese zweite Liste bliebe der Beleg für immer liegen.

Die zweite Liste fragt nicht die Warteschlange, sondern den Zustand. Sie ist
deshalb auch dann richtig, wenn an der Warteschlange etwas kaputt ist.

### Die drei Ausgänge

| Ausgang | Wann | Was passiert |
|---|---|---|
| **wiederholen** | Die Ursache war vorübergehend — Platte voll, Dienst weg | Zurück in die Warteschlange |
| **von Hand** | Die Aufbereitung wird nicht mehr versucht | Der Beleg wird `laufend` und bekommt Eingangsstempel und Paginiernummer, die Felder werden von Hand erfasst |
| **verwerfen** | Die Datei ist nicht zu gebrauchen | **Storno** mit Begründung — kein Löschen |

„Von Hand" ist keine Notlösung, sondern die Regel des Konzepts: Fällt die
Erkennung aus, läuft der Workflow trotzdem und jemand tippt die Daten ein. Für
einen **Stapel** gibt es diesen Ausgang nicht — vor der Übernahme ist er noch
kein Beleg, an dem sich arbeiten ließe.

**Verworfen heißt storniert, nicht gelöscht.** Der Beleg hat existiert, das
bleibt sichtbar, und der Grund steht am Beleg. Kommt die Datei später lesbar
herein, ist das ein neues Dokument.

Ein „erledigt"-Haken, der nur den Eintrag wegnimmt, ist bewusst nicht dabei:
Er hätte den Korb geleert und das Problem stehen lassen.

Liegt etwas im Korb, steht die Zahl **rot neben „Fehlerkorb"** in der
Navigation — offene Einträge und Hänger zusammen, den ganzen Tag, auf jeder
Seite. Keine Mail: Der Korb füllt sich stoßweise (ein Scanner, eine fehlende
Erkennung), und zwanzig Mails an einem Vormittag wären genau die
Benachrichtigung, die jeder wegfiltert.

---

## Hell und dunkel

Die Oberfläche folgt der Einstellung des Betriebssystems: Wer sein System
dunkel eingestellt hat, sieht das DMS dunkel. Ein eigener Schalter fehlt
bewusst — eine Einstellung, die sich an zwei Stellen ändern lässt, ist an
einer davon immer falsch. Die Belegseiten selbst bleiben weiß: Ein Beleg ist
ein Blatt Papier, auch nachts.

---

## Belege finden

Unter *Belege* steht die Suche. Sie ist der Weg zu jedem Beleg, der
**nicht** gerade als Aufgabe im Postfach liegt — also zu allen abgeschlossenen
und archivierten.

Die Seite hat drei Spalten: **links** die Filter und die Treffer, **in der
Mitte** der gewählte Beleg mit allen Seiten und Stempeln, **rechts** sein
Stand im Workflow. Unter den Filtern steht die **Ablage**, sobald es mehr als
eine gibt; die Liste kennt nur die Ablagen, die Sie sehen dürfen. Ein Klick auf einen Treffer zeigt ihn, die Liste bleibt
stehen; mit **↓** und **↑** (oder j/k) geht es zum nächsten und vorigen
Treffer. Ohne Wahl ist der erste Treffer offen. *Belegansicht öffnen* über
dem Beleg führt in die volle Ansicht mit Angaben, Notizen und Ausgabe.

### Der Stand rechts

Die rechte Spalte ist der Belegweg von oben nach unten: Eingang, jede Stufe
des Workflows, Archiv. Jede Stufe trägt ihr Zustandswort — *erledigt* mit
Stempel, Name und Zeit, *jetzt hier* mit dem, bei dem die Aufgabe liegt,
und dem Fälligkeitstag, *ausstehend*, *in Klärung*, *abgelehnt*,
*entfallen*. Stufen, die gleichzeitig laufen, stehen eingerückt
untereinander.

Wer an der offenen Stufe **stempeln darf**, sieht dort *Stempeln →*, und
die Stufe ist ein Link: Ein Klick führt direkt in die Bearbeitung des
Belegs, mit Beleg, Befunden und Stempelknöpfen. Ob jemand stempeln darf,
entscheidet dieselbe Regel wie im Postfach — die
[Stempelrechte](#stempelrechte) für diesen Beleg. Ein Administrator mit allen Stempelrechten kommt
so von jedem Treffer aus in jede offene Stufe, auch wenn die Aufgabe bei
jemand anderem liegt; eine Objektbearbeiterin sieht die Stufe, aber nicht
den Weg hinein, wenn der Stempel nicht ihrer ist.

Der gewählte Beleg steht mit in der Adresse (`beleg=`) — ein Verweis auf
eine Suche mit offenem Beleg lässt sich weitergeben, und wer ihn nicht sehen
darf, sieht rechts nur den Hinweis, dass es ihn nicht gibt.

### Schnellsuche

Oben auf **jeder** Seite steht ein Suchfeld. Tippen, Enter — und Sie stehen
in der Belegsuche mit den Treffern links und dem ersten Treffer rechts. Die
Taste **/** springt von überall in dieses Feld, solange Sie nicht gerade in
einem anderen Feld schreiben.

Was Sie eingeben, wird als das gelesen, was es ist:

| Eingabe | Was gefunden wird |
|---|---|
| `RG-2026-4711` oder `4711` | Rechnungsnummer, ganz oder als Teil |
| `park` | Kreditor, Korrespondent oder Betreff, als Teil des Namens |
| `3.226,03` | Brutto- oder Nettobetrag, genau |
| `DE02 1203 0000 0000 2020 51` | IBAN im Beleg, vollständig, mit oder ohne Leerzeichen |
| `42` | Objektnummer |
| `Dachrinne` | Wort im Belegtext |

Ein Begriff trifft überall zugleich: *4711* findet die Rechnung mit dieser
Nummer **und** das Schreiben, in dessen Text sie steht. Die Reihenfolge
ist deshalb kein Zufall: Zuerst der Beleg, dessen Nummer genau passt, dann
Nummern, die so beginnen, dann Namenstreffer, dann der Betrag, zuletzt
Textfunde — und innerhalb jeder Gruppe das Neueste zuerst. Wer eine
Rechnungsnummer tippt, sieht diese Rechnung oben, nicht das jüngste
Schreiben, das sie zufällig erwähnt.

**Ohne Filter** zeigt sie das Neueste aus Ihren Objekten. **Sobald ein Filter
gesetzt ist**, wird gesucht: nach Objekt, Ordnungsgruppe, Belegart, Ampel,
Eingangszeitraum und Suchbegriff. Der Unterschied ist nicht nur die Anzeige — es
sind zwei verschiedene Abfragen, und die zweite ist die teurere. Wer nach
„alle roten Ampeln" fragt, will alle, nicht die neuesten je Objekt.

Ordnungsgruppe und Spezialgebiet erscheinen als farbige Marken. Die Farbe
kommt aus den Stammdaten — eine neue Ordnungsgruppe bringt ihre Marke mit,
ohne dass jemand die Oberfläche anfasst.

### Wörter im Belegtext

Ein Suchbegriff, der weder Nummer noch Betrag ist, wird zusätzlich im
Seitentext gesucht, mit deutscher Stammformreduktion:
*Dachrinnenreinigungen* findet *Dachrinnenreinigung*. Das Suchfeld versteht,
was Menschen von Suchfeldern erwarten:

| Eingabe | Bedeutung |
|---|---|
| `dachrinne hof` | beide Wörter |
| `"Hof Nordseite"` | genau diese Wortfolge |
| `dachrinne -hof` | *dachrinne*, aber nicht *hof* |

Unsinnige Eingaben führen nicht zu einem Fehler, sondern zu keinem Treffer.

Zu jedem Volltexttreffer steht die **Seite** und ein Auszug mit der Fundstelle;
rechts trägt diese Seite die Marke *Treffer*.

> Die Auszeichnung im Auszug wird als Text angezeigt, nicht als Formatierung:
> Der Auszug stammt aus einem Belegtext, und der ist keine vertrauenswürdige
> Quelle.

### Was Sie sehen und was nicht

Die Liste zeigt ausschließlich, was Sie ohnehin sehen dürfen — **auch die
Trefferzahl**. Sonst verriete allein die Zahl, dass da etwas ist.

- Belege Ihrer Objekte: über die Objektzuständigkeit oder eine Rolle mit dem
  Recht *ansehen*.
- Belege eines Spezialgebiets: über die Spezialgebietszuständigkeit. Diese
  öffnen den einzelnen Beleg, **nicht** die Akte des Objekts — der Feed zeigt
  sie deshalb nicht, die Suche schon.
- Eingeschränkte Belege: in keiner Sicht, für niemanden.

---

## Kontieren

Steht ein Beleg an einer Kontierungsstufe, erscheint die Kontierung auf dem
Aufgabenbildschirm — unter den Prüfhinweisen, über dem Beleg.

> **Der mitgelieferte Workflow** führt eine Rechnung über fünf Stufen:
> sachliche Prüfung (Objektverantwortliche), rechnerische Prüfung
> (Buchhaltung), Freigabe (Geschäftsleitung), Kontierung (Buchhaltung),
> Zahlungsübergabe (Buchhaltung). Die letzten beiden fehlten anfangs — der
> Workflow endete vor der Kontierung, und damit waren *beide* Masken im
> Betrieb unerreichbar, obwohl sie fertig sind. Aufgefallen ist es erst, als
> ein Test die Zahlungsansicht öffnen wollte und sie nicht fand.

Eine Rechnung zerfällt in Zeilen: **Konto, Steuersatz, Betrag**. Der Betrag
ist der **Bruttobetrag**, so wie er auf dem Beleg steht; netto rechnet das
System. Eine Rechnung, die auf ein einziges Konto geht, braucht kein
Abtippen — die Schaltfläche **Rest übernehmen** legt eine Zeile über genau
den noch offenen Betrag an. Das ist kein Komfort: Abtippen ist die Stelle,
an der Zahlendreher entstehen.

Zur Auswahl stehen nur die Konten des **Kontenrahmens, der am Objekt hängt**.
Ein Konto eines anderen Rahmens lässt sich nicht wählen, auch nicht über den
Umweg eines Formulars.

**Umlagefähigkeit und Umlageschlüssel gehören zur Zeile, nicht zum Beleg.**
Beide kommen als Vorschlag aus dem Konto und lassen sich überschreiben: der
Umlageschlüssel beim Anlegen der Zeile, die Umlagefähigkeit danach durch
Klick auf den Eintrag in der Spalte *Umlage*. Steht dort *ohne Schlüssel*,
ist die Zeile zwar umlagefähig, aber noch nicht verteilbar — dann Zeile
entfernen und mit Schlüssel neu anlegen.

### Der Summenzwang

**Die Summe der Zeilen muss den Rechnungsbetrag ergeben.** Solange sie das
nicht tut, zeigt die Tabelle *Offen* in Rot, und die Stufe lässt sich nicht
freigeben — der Stempel wird mit Begründung abgewiesen. Das ist eine harte
Sperre, keine Ampelfarbe.

Was weiterhin geht: **zur Klärung geben**. Wer nicht kontieren kann, weil
etwas unklar ist, muss den Beleg abgeben können; bereits gesetzte Stempel
bleiben gültig, die Stufe wird gemerkt.

Geprüft wird über die Kontierung, **nicht** über die Zahlungszeilen. Sonst
würde der Eigenanteil bei einer Selbstbeteiligung die Prüfung verletzen,
obwohl die Kontierung stimmt.

Der Vorschlag aus dem Lernspeicher steht über der Maske, sobald es für
Kreditor und Objekt ein Muster gibt — mit Sicherheit (grün oder orange) und
einem Knopf, der ihn übernimmt und gleich stempelt. Er wird nie still
angewendet.

### § 35a EStG

An jeder Kontierungszeile lässt sich unter *§ 35a erfassen* eintragen, ob es
eine **haushaltsnahe Dienstleistung** oder eine **Handwerkerleistung** ist,
mit Lohnanteil, Fahrt- und Maschinenkosten, Materialanteil und ob unbar
gezahlt wurde. An der Zeile und nicht am Beleg, weil ein Beleg gemischt sein
kann: Material auf ein Konto, Arbeit auf ein anderes. Die Anteile dürfen
zusammen den Betrag der Zeile nicht übersteigen; nach der Archivierung sind
sie fest wie die Zeile selbst.

Steuerlich zählt nur der Lohn- und Fahrtanteil, nie das Material — und nur,
was unbar gezahlt wurde. Was hier erfasst ist, steht der Abrechnung zur
Verfügung; eine eigene Auswertung dafür gibt es noch nicht.

---

## Zahlen

**Der Zahlungsweg ist ein Stammdatum am Objekt, keine Entscheidung im Beleg.**
Der Workflow ist überall derselbe — geprüft, freigegeben, übergeben,
archiviert —, nur das Ziel unterscheidet sich. Ein dritter Weg wird in den
Einstellungen angelegt und am Objekt hinterlegt; im Code ändert sich nichts.

Der Stempel an der Bankübergabe ist deshalb **keine Bestätigung, sondern eine
Handlung**: Er weist Geld an. Vorher steht auf dem Bildschirm, was passieren
wird — Weg, Empfänger, Betrag, Fälligkeit. Die IBAN wird auf die letzten vier
Stellen gekürzt; zum Wiedererkennen genügt das.

**Lastschrift ist kein Weg**, sondern eine Eigenschaft des Kreditors oder des
Vertrags: Es wird nichts übergeben, nur die Fälligkeit vermerkt. Was auf dem
Beleg steht, gilt vor dem Vertrag — eine einmalige Rechnung eines Lieferanten
mit Lastschriftvertrag kann trotzdem zu überweisen sein.

Bei **Selbstbeteiligung** bleibt der Beleg einer und die Zahlung wird zweimal
ausgelöst: `voll` im regulären Durchlauf, `eigenanteil` nach Rückkehr aus dem
Versicherungslauf. Deshalb prüft der Summenzwang gegen die Kontierung und
nicht gegen die Zahlungszeilen — sonst würde genau dieser Fall ihn verletzen.

### Die harte Sperre

Vor der Übergabe wird geprüft, und zwar in dieser Reihenfolge. Die erste
Antwort ist die, die auf dem Bildschirm steht:

| Nr. | Geprüft wird |
|---|---|
| 1 | Sind alle Freigaben noch **gültig**? |
| 2 | Ist jede Pflichtstufe durch? |
| 3 | Ergibt die Kontierung den Rechnungsbetrag? |
| 4 | Steht ein harter Prüfhinweis offen (IBAN, Dublette)? |
| 5 | Ist am Objekt ein aktiver Zahlungsweg hinterlegt? |
| 6 | Gibt es eine verifizierte Bankverbindung, wenn der Weg sie verlangt? |

**Punkt 1 ist der wichtigste und der unauffälligste.** Ein gesetzter Stempel
ist nicht dasselbe wie ein gültiger. Wird nach der Freigabe der Betrag
korrigiert oder der Beleg einem anderen Objekt zugeordnet, galt die Freigabe
einer anderen Rechnung. Solche Belege sehen in keiner Liste verdächtig aus.

Das System lässt die betroffenen Freigaben dann **sichtbar verfallen**: Je
Stufe wird ein Eintrag geschrieben, die Aufgabe geht wieder auf, und der Beleg
springt auf die früheste betroffene Stufe zurück. Ein stiller Rücksprung wäre
schlimmer als gar keiner — niemand könnte erklären, warum der Beleg wieder da
ist.

Die Bankdaten werden **vor** der Wegewahl geprüft: Unvollständige Daten führen
zur Sperre, nicht zu einer fehlgeschlagenen Übergabe.

Der Mailversand läuft über das Ausgangsbuch, sobald `SMTP_URL` und
`DMS_ABSENDER` gesetzt sind. Ohne sie ist scan2bank — der Weg aus dem
Bestand — nicht benutzbar; der Bildschirm sagt es vor dem Stempeln. Das ist
Absicht: Eine als übergeben vermerkte Zahlung, die nie jemanden erreicht hat,
lässt den Beleg aus allen Listen verschwinden, und das Geld fließt nie.
Dateiexport und die Übergabe an ein Fremdsystem laufen unabhängig davon.

> Ebenfalls offen: das Feld *Rückmeldung* bleibt leer. Endet die Verantwortung
> mit der Übergabe, ist es ungenutzt; kommt später ein Kontoauszugsabgleich,
> ist der Platz da.

---

## Warten auf jemand anderen

Manche Belege sind im Haus fertig und trotzdem nicht abgeschlossen: Es fehlt
eine Erstattung der Versicherung, eine Zahlungsbestätigung, eine Antwort auf
eine Gewährleistungsrüge. Für sie gibt es den **Wartecontainer** — den Zustand
„wir haben alles getan und warten auf jemand anderen".

Eröffnet wird er am Beleg, gesehen wird er unter *Warten*. Ohne ihn wäre ein
solcher Beleg entweder eine offene Aufgabe, die niemand bearbeiten kann, oder
gar nichts.

**Die Wiedervorlage ist Pflicht und muss in der Zukunft liegen.** Das ist der
ganze Zweck: Ein Wartecontainer ohne Frist wäre ein Ort, an dem Belege
verschwinden. Die Liste ist nach Fälligkeit sortiert und hebt Überfälliges
hervor.

Geschlossen wird nur **mit Ergebnis** — „Erstattung eingegangen, 890,00 EUR".
Ein Container, der ohne Ergebnis endet, hinterlässt die Frage, warum nicht
mehr gewartet wird.

Ein Beleg kann auf **mehreres gleichzeitig** warten. Der Workflow läuft erst
weiter, wenn der letzte Container geschlossen ist.

### Bauteile und Gewährleistung

Bei einer Erneuerung wird das neue Bauteil mit Einbaudatum und
Gewährleistungsfrist erfasst; das alte wird stillgelegt und verkettet, nicht
gelöscht. Ohne die Kette wäre nach der zweiten Erneuerung nicht mehr zu sagen,
wie alt die Anlage ist.

Kommt später eine Reparaturrechnung, **weist der Beleg darauf hin**, dass am
Objekt noch Bauteile unter Gewährleistung stehen — mit Frist und Lieferant.
Aus der bisherigen Mailmeldung wird damit eine auswertbare Historie: Das
System schlägt vor, statt dass jemand nachsehen muss.

Gefragt wird zu einem **Stichtag**, nicht zum heutigen Tag: Die Frage lautet
„war zum Schadenszeitpunkt Gewährleistung offen", und zwischen Schaden und
Rechnung vergehen Wochen.

> **Was hier bewusst nicht steht:** die Versicherungs- und Technikabläufe
> selbst. „Nebenläufe sind keine Sonderprogramme, sondern Prozessdefinitionen
> mit eigenem Einstieg" — Selbstzahlung gegen Abtretung, Wartung gegen
> Reparatur gegen Erneuerung sind Stufen und Bedingungen unter *Abläufe*. Wer
> sie im Code sucht, sucht falsch.

**Systemaktionen** sind Stufen, die niemand stempelt: Erreicht der Beleg sie,
geht eine Vorlage aus dem Postausgang hinaus — die Abtretungserklärung an die
Versicherung, die Erfassungsmeldung an die Technik-Datenbank — und der Lauf
rückt selbst weiter. Angelegt werden sie im Workflow-Editor wie jede Stufe, mit
Art *Systemaktion*, der Vorlage und dem Empfänger: eine feste Adresse, die
Objektverantwortliche oder der Kreditor des Belegs (über die E-Mail-Adresse
im Stammdatum). Der Nachweis ist der Eintrag im Ausgangsbuch, nicht
ein Stempel — die Stempelkette hält Entscheidungen von Menschen fest.

Ein Lauf hält **nie** an einer Mail: Fehlt die Vorlage oder der Empfänger,
steht das mit Grund im Fehlerkorb, und der Beleg läuft weiter. Eine Rechnung,
die wegen einer fehlenden Adresse nie zur sachlichen Prüfung käme, wäre der
schlechtere Fehler.

Die Fristüberschreitung führt nicht in die Klärung, sondern zur
**Eskalation** (siehe *Eskalation: die Aufgabe wandert, die Rolle bleibt*):
Klärung ist eine Entscheidung mit Grund und Wiedervorlage, kein Zustand, in
den ein Zeitablauf jemanden versetzt.

---

## Stempel, Notizen und Schwärzungen

### Stempeln: wählen, platzieren, speichern

Wie ein Stempel aussieht — welche Felder er trägt (Stempeltext,
Mitarbeiter, Datum, Uhrzeit, Kommentar, Objektnummer, Betrag, Stufe), Form,
Rahmen, **Linienstärke** in Punkten, Schrift, Neigung, **Rahmenfarbe** und
**Schriftfarbe** — stellen Sie unter **Konfiguration → Stempel** ein, mit
Vorschau. Die Schriftfarbe ist eigenständig; *Schrift wie Rahmen* leitet sie
wie bisher aus der Rahmenfarbe ab. Zu helle Schrift wird in beiden Fällen
abgedunkelt, bis sie lesbar ist. Oben auf der Seite steht **Für alle
Stempel**: eine Gestaltung für alle Stempeltypen des Hauses auf einmal;
Rahmenfarbe und Sichtbarkeit bleiben dabei je Stempel, danach lässt sich
jeder weiter einzeln anpassen. Die Einstellung gilt für die nächsten
Stempel; ein gesetzter ändert sich nicht. Auch der PDF-Export zeichnet
Linienstärke und Schriftfarbe so.

Die Gruppe *Konfiguration* in der Seitenleiste führt alle Einrichtungsseiten
direkt: Abläufe, Stempel, Pflichtfelder, Kategorien, Vorlagen, Stammdaten,
Benutzer, Eingangsquellen, Vertretung.

Auf der Entscheidungsseite (Arbeitsplatz oder einzelne Aufgabe) entscheidet
nicht mehr der Klick auf den Stempelknopf. Der Klick **wählt** den Stempel,
und der Abdruck erscheint sofort auf dem Beleg, gestrichelt, an dem Platz,
den das System vorschlägt. Sie können ihn mit der Maus verschieben, an der
Ecke rechts unten vergrößern oder mit den Pfeiltasten bewegen (mit Umschalt
vergrößern). Liegt er über Text, über dem Seitenrand oder auf einem
anderen Stempel, wird er rot und sagt, warum, und *Speichern* bleibt
gesperrt. Erst **Speichern** setzt den Stempel; *Abbrechen* nimmt die Wahl
zurück, ohne dass etwas passiert ist.

Kommentar und Wiedervorlage füllen Sie wie bisher vor dem Speichern aus.
Wo der Beleg keine Seitenmaße hat (etwa vor der Aufbereitung), gibt es
keinen Abdruck zum Ziehen; dann wählt das System den Platz beim Speichern,
und die Seite sagt das.

Der Beleg auf der Entscheidungsseite zeigt **alle bisherigen Stempel**: Wer
rechnerisch prüft, sieht „Sachlich richtig" mit Name und Datum auf der
ersten Seite, wo die Vorprüferin ihn hingesetzt hat. Verschieben lässt sich
ein Stempel danach nur noch von dem, der ihn gesetzt hat, und nur bis zur
nächsten Stufe (siehe unten).

Alles, was am Beleg angebracht wird, liegt **neben** dem PDF — nie darin. Vier
Dinge folgen daraus, und alle vier sind der Grund für die Bauart:

* Das **Original bleibt bitgenau**. Sein Hash im Archiv gilt weiter, auch
  nachdem vier Menschen gestempelt und zwei kommentiert haben.
* Anmerkungen sind **durchsuchbar** wie der Belegtext.
* Die **Sichtbarkeit** ist je Eintrag steuerbar: Eine interne Notiz geht nie
  nach außen.
* Ein **Export** kann Layer wahlweise einbrennen oder weglassen.

Der Preis dafür: Wer das PDF herunterlädt, sieht nichts davon. Deshalb liefert
die externe Einsicht nie das Original, sondern Seitenbilder — mit allem, was
draufgehört, fest eingebrannt.

### Stempel

**Ein Stempel entsteht aus seinem Ereignis, nicht von Hand.** Wer stempelt,
löst beides zugleich aus: den Eintrag im Protokoll und das Bild auf dem Beleg.
Es gibt keinen Weg, das eine ohne das andere zu bekommen — sonst gäbe es
Stempel, die im Protokoll fehlen, oder Entscheidungen, die man am Beleg nicht
sieht.

**Wohin er kommt, rechnet das System beim Eingang aus.** Aus den Fundstellen
des Textes ergeben sich die freien Flächen; der Stempel bekommt die erste
davon, bevorzugt rechts oben, dann rechts unten. **Kein Stempel überdeckt
Text.** Das ist keine Kosmetik: Ein Stempel über dem Rechnungsbetrag macht aus
einer Prüfung eine Behauptung, und weil das Original unverändert bleibt, fiele
es erst beim Export auf.

Ist die Seite voll, wird der Stempel gemerkt und gehört auf eine angehängte
Leerseite. Verloren geht er nie.

**Verfällt eine Freigabe** (weil sich die Rechnungsdaten geändert haben),
verschwindet ihr Stempel vom Beleg. Das Ereignis bleibt im Protokoll — der
Beleg soll zeigen, was *gilt*, das Protokoll, was *geschehen ist*.

### Stempelrechte

Wer welchen Stempel setzen darf, steht unter **Stammdaten → Stempelrechte**
(`/stammdaten/stempelrechte`; verlinkt von der Stammdatenseite und vom
Stempel-Designer). Die Seite ist die Matrix aus dem Konzept: Zeilen sind die
Stempeltypen, Spalten die Träger. Jeder Haken ist eine Zeile und sagt:
*Dieser Träger darf diesen Stempel* — überall, oder eingegrenzt auf eine
Ablage, eine Belegart oder eine Ordnungsgruppe. Ohne Eingrenzung gilt die
Zeile in jeder Ablage, bei jeder Belegart und in jeder Ordnungsgruppe; mit
Eingrenzung nur dort. „Buchhaltung darf *Freigegeben* nur in der
Firmenbuchhaltung" ist damit eine Zeile.

Vier Trägerarten:

* **Rolle** — wer die Rolle für das Objekt des Belegs oder mandantenweit
  trägt.
* **Gruppe** — wer Mitglied ist.
* **Objektzuständige** — aufgelöst gegen die Zuständigkeit des Objekts, an
  dem der Beleg hängt: nur Hauptverantwortliche, nur Vertretung oder beide.
  Das ist eine Funktion, keine Person: Wechselt die Zuständigkeit am Objekt,
  wandert das Recht mit, ohne dass jemand die Matrix anfasst. Hat das Objekt
  keinen Zuständigen, öffnet die Zeile nichts.
* **Spezialgebiet des Belegs** — wer für das Spezialgebiet zuständig ist,
  das am Beleg steht (Person oder Gruppe).

Rechte je einzelnem Benutzer gibt es nicht. Ein Recht an einer Person
überlebt ihren Rollenwechsel und ist im Prüfungsfall nicht zu erklären; wer
eine Person meint, legt eine Gruppe mit einem Mitglied an.

**Rechte sind additiv.** Jede passende Zeile öffnet, keine schließt. Dazu
kommt **immer** das grobe Recht *stempeln* der Rolle (unter *Benutzer und
Rollen*): Es sagt, dass jemand überhaupt stempeln darf, in Reichweite
seiner Objektzuweisung — und es ist der Hebel, den der
[Notfallzugriff](#notfallzugriff) kennt. Beide müssen offen sein. Eine
Rolle ohne *stempeln* stempelt nie, auch nicht als Träger der Aufgabe.

**Der Rückfall.** Nennt **keine** geltende Zeile einen Stempeltyp, darf ihn
setzen, wer die Aufgabe trägt: der zugewiesene Benutzer, ein Mitglied der
zugewiesenen Gruppe, ein Inhaber der zugewiesenen Rolle für das Objekt. Ein
Haus, das seine Stempelrechte nie gepflegt hat, läuft damit — der Workflow
verlangt je Stufe ohnehin eine Zuständigkeit. Die Matrix zeigt solche
Stempeltypen mit *Rückfall: Träger der Aufgabe*, und die Aufgabenseite sagt
es dem, der stempelt: „Sie dürfen hier stempeln, weil Sie die Aufgabe
tragen." **Die erste Zeile beendet den Rückfall** für diesen Stempeltyp,
überall: Wer für *Freigegeben* zum ersten Mal einen Haken setzt, nimmt den
Trägern der Freigabestufe das Recht, sofern die Zeile sie nicht nennt.

**Objektregeln.** Mit *Regeln für → Objekt* (in der Adresse `?objekt=`)
zeigt die Seite die Zeilen eines Objekts. Sie **ergänzen** den Hausstandard;
die Hauszeilen, die dort mitgelten, stehen darunter. Soll in einem Objekt
*nur* gelten, was dort steht, wählt man **Nur eigene Stempelrechte gelten
lassen**: Dann zählen für Belege dieses Objekts allein die Zeilen mit seiner
Objektnummer, und jeder Stempeltyp ohne eigene Zeile fällt auf den Träger
der Aufgabe zurück — die Seite sagt das vor dem Umschalten. Der Schalter ist
eine sichtbare Tatsache am Objekt, kein verstecktes Verhalten; „warum durfte
er das" hat damit eine Antwort in zwei Schritten: Gilt hier das Haus oder
das Objekt, und welche Zeile hat geöffnet.

**Zeilen werden beendet, nie gelöscht.** *beenden* an der Zeile setzt ein
Ende; die Zeile bleibt mit ihrem Zeitraum stehen. Für jeden gesetzten
Stempel lässt sich so nachweisen, welches Recht damals galt — dieselbe
Antwort, die Rollen und Zuständigkeiten geben (siehe
[Was nicht gelöscht wird](#was-nicht-gelöscht-wird)). Eine beendete Zeile
lässt sich nicht wieder öffnen; dieselbe Regel wird neu angelegt.

**Wer pflegt.** Anlegen und Beenden braucht *Benutzer verwalten* — dasselbe
Recht wie für Rollen, weil es dieselbe Frage ist: wer darf was. Objektregeln
nur für Objekte, die die eigene Rollenzuweisung erreicht (oder mit
mandantenweiter Zuweisung). Der Objektverantwortliche pflegt **nicht**
selbst, er gäbe sich sonst die Freigabe der Geschäftsleitung. Wer das Recht
nicht hat, sieht die Matrix lesend. Wie ein Stempel *aussieht*, steht
weiter unter *Konfiguration → Stempel* und braucht *Workflows ändern*: Das
Aussehen ist Workflow, wer ihn setzt, ist Rechtevergabe.

**Die Datenbank prüft.** Die Knöpfe auf der Aufgabenseite, die Prüfung beim
Speichern und ein Trigger auf dem Stempelereignis fragen dieselbe Funktion.
Ein Stempel ohne Recht kommt auf keinem Weg in die Kette — auch nicht an der
Oberfläche vorbei.

**Wo man es sieht.** Die Aufgabenseite erklärt, warum kein Knopf da ist: je
Stempeltyp der Grund als Satz (kein Recht *stempeln*, keine Zeile nennt Sie,
Vier Augen) und der Fälligkeitstag, ab dem die Aufgabe nach der Regel der
Stufe eskaliert. Der Workflow-Editor hat neben *Rechnung über* das Feld
**für Objekt**: Hinter jedem Stempel im Baum steht dann, wer ihn für dieses
Objekt setzen könnte — „2 Personen" (die Namen im Hinweis des Kastens),
„niemand" oder „Träger" für den Rückfall —, und über dem Baum warnt die
Seite vor Stufen, die für das Objekt niemand stempeln kann, bevor ein Beleg
dort hängt. Das ist eine Leseanzeige; geändert wird nur in der Matrix.

### Notizen und Hervorhebungen

Anzulegen in der Belegansicht. Angaben in PDF-Punkten, Ursprung oben links;
eine A4-Seite ist 595 × 842. Das ist umständlich, und es ist ehrlich: Zum
Aufziehen mit der Maus bräuchte es Bedienlogik im Browser, die es hier sonst
nirgends gibt.

**Vorgabe ist intern.** Eine Notiz geht nur nach draußen, wenn das ausdrücklich
angehakt wird — die sichere Richtung, nicht die bequeme.

**Gelöscht wird nichts, nur ausgeblendet.** Eine Notiz, die spurlos
verschwindet, macht den Beleg unerklärbar. Und der Text lässt sich nachträglich
nicht ändern: Wer das könnte, könnte eine fremde Einschätzung umschreiben.

### Schwärzungen

Eine Schwärzung ist **immer auch nach außen sichtbar**. Sie auf „intern" zu
stellen hieße, dass sie draußen fehlt — und damit das Verdeckte erscheint.
Deshalb lässt sich das nicht einstellen.

**Ein geschwärzter Beleg geht extern nur noch als Seitenansicht hinaus, nicht
mehr als PDF.** Der Grund gehört dazugesagt:

> Ein schwarzes Rechteck in einem PDF liegt nur *darauf*. Der Text darunter
> bleibt im Dokument und lässt sich markieren, kopieren oder mit jedem
> Werkzeug auslesen. Genau so sind schon Behörden und Kanzleien aufgefallen.
> Richtig zu schwärzen hieße, den Seiteninhalt neu zu schreiben — das leistet
> die verwendete PDF-Bibliothek nicht, und eine halbe Lösung wäre hier
> schlimmer als keine: Sie *sähe aus* wie eine Schwärzung.

Im Seitenbild ist die Schwärzung dagegen echt — ein Bild hat keinen Text, was
übermalt ist, ist weg. Wer den Download braucht, muss die Schwärzung
ausblenden; dann steht der PDF-Download wieder zur Verfügung.

Sind die Seitenmaße eines Belegs nicht erfasst — Altbestand, abgebrochene
Aufbereitung —, lässt sich nichts umrechnen. Dann geht ein geschwärzter Beleg
**gar nicht** hinaus; Notizen und Hervorhebungen entfallen still.

### Den Beleg ausgeben

Unter der Belegansicht stehen vier Wege hinaus. Welchen man nimmt, hängt
daran, wer den Beleg bekommt.

| Ausgabe | Was drauf ist | Wofür |
|---|---|---|
| **Original-PDF** | nichts | Archiv, Prüfung, alles, wo der Hash zählen muss |
| **Beleg mit Stempeln** | Stempel | die eigene Ablage, der Steuerberater |
| **Belegeinsicht** | Stempel, Schwärzungen, freigegebene Hervorhebungen, Wasserzeichen | Eigentümer, Beirat, Mieter |
| **Interne Akte** | alles, auch Notizen | der eigene Gebrauch |

**Das Original bleibt Byte für Byte, was es war.** Es wird nicht neu
geschrieben, bekommt kein Wasserzeichen und keine Stempel — sonst stimmte der
Hash im Archiv nicht mehr, und dann ist das Archiv eine Behauptung.

**Stempel, die auf der Seite keinen Platz fanden**, bekommen im Export eine
angehängte Leerseite. Ein Stempel darf nicht verschwinden, nur weil das Blatt
voll war.

**Eine interne Notiz geht nie in die Belegeinsicht** — auch dann nicht, wenn
jemand sie ausdrücklich freigegeben hat. Diese Variante zeigt überhaupt keine
Notizen.

#### Geschwärzte Belege

Ist ein Beleg geschwärzt, entstehen **alle** Ausgaben außer dem Original aus
den Seitenbildern statt aus dem PDF. Das ist der wichtige Teil, und der Grund
gehört dazugesagt:

> Ein schwarzes Rechteck in einem PDF liegt nur *darauf*. Der Text darunter
> bleibt im Dokument und lässt sich markieren, kopieren oder mit jedem
> Werkzeug auslesen. Genau so sind schon Behörden und Kanzleien aufgefallen.

Ein Bild hat keinen Textlayer — was übermalt ist, ist weg. Der Preis: Das
ausgegebene PDF ist nicht mehr durchsuchbar. Für etwas, das aus dem Haus geht,
ist das der richtige Tausch; das durchsuchbare Original bleibt im Archiv.

Die Regel gilt **auch für „Beleg mit Stempeln"**, obwohl diese Variante
Schwärzungen gar nicht zeigt. Sonst gäbe es einen Weg zu einem PDF, in dem das
Geschwärzte im Klartext steht — einen Klick entfernt.

Fehlen die Seitenbilder (Altbestand, abgebrochene Aufbereitung), gibt es bei
einem geschwärzten Beleg **gar keine** Ausgabe außer dem Original. Lieber
keine als eine, die nur aussieht wie geschwärzt.

#### In der Objektakte

Die Akte für den Verwalterwechsel enthält zu jedem Beleg beides: `<id>.pdf`
mit dem Original und `<id>-gestempelt.pdf` mit den Freigaben darauf. Vorher
bekam ein Nachfolgeverwalter nur das rohe Original — ein Blatt, dem man nicht
ansieht, dass es je geprüft wurde. Beide stehen im Manifest, beide lassen sich
ohne uns prüfen.

Fehlt zu einem Beleg die Lesefassung, steht er im Kopf des Manifests. Eine
Akte mit einer stillen Lücke ist schlimmer als eine mit einer bekannten.



---

## Belegeinsicht nach außen geben

Eigentümer, Beirat und Mieter bekommen **keinen Benutzer**, sondern einen
befristeten Link. Unter *Einsicht* wird er angelegt.

**Der Link wird genau einmal angezeigt.** Danach steht in der Datenbank nur
seine Prüfsumme. Wer ihn verliert, legt einen neuen Zugang an und widerruft
den alten — das ist unbequem und genau der Grund, warum ein Datenbankauszug
keinen Zugang öffnet.

### Was der Empfänger sieht

| Empfänger | Auswahl |
|---|---|
| **Mieter** | Belege mit umlagefähigen Kosten aus **seiner Mietzeit** — berechnet |
| **Eigentümer / Beirat** | ein Wirtschaftsjahr oder ein Vorgang |

Die Mieterauswahl ist der wichtige Fall: Sie wird **gerechnet, nicht
freigegeben**. Es gibt keine Liste freigegebener Belege, die jemand pflegen
müsste. Wird eine Kontierungszeile nicht mehr als umlagefähig geführt, ist der
Beleg für den Mieter weg — ohne dass jemand den Zugang anfasst. Eine manuelle
Freigabe würde den Mieterwechsel übersehen: Wer im März auszieht, darf die
Aprilrechnung nicht sehen, auch wenn sie im Januar freigegeben wurde.

Nie enthalten: eingeschränkte und stornierte Belege. Was im Haus niemand mehr
sehen darf, darf erst recht nicht hinaus.

### Der Ablauf ist hart

Nach dem letzten Gültigkeitstag liefert der Link nichts mehr — auch dann
nicht, wenn er weitergereicht wurde. **Benutzung verlängert nicht.** Der
Widerruf wirkt sofort, nicht erst beim nächsten Aufräumlauf.

Für Mieter sind sieben Tage der übliche Zuschnitt. Erlaubt sind 1 bis 365.

### Wasserzeichen und Download

Jede angezeigte Seite trägt Name und Datum des Empfängers, quer über die
Fläche gekachelt. Das **verhindert nichts** — wer die Seite abfotografiert,
hat sie. Es macht eine weitergereichte Aufnahme aber zuordenbar, und das
ändert die Rechnung für den, der sie weitergibt. Der Beleg bleibt dabei
lesbar; ein Wasserzeichen, das die Zahlen verdeckt, führt nur dazu, dass
jemand stattdessen eine Kopie per Mail schickt.

**Download ist eine eigene Entscheidung** und standardmäßig aus. Ein
heruntergeladenes Original trägt kein Wasserzeichen und lässt sich nicht mehr
widerrufen.

### Das Protokoll

Jeder Aufruf wird festgehalten — auch der abgelehnte Versuch, und der ist der
interessantere Eintrag: Jemand hat eine Belegkennung ausprobiert, die nicht zu
seinem Zugang gehört.

Das Protokoll ist **nachträglich nicht änderbar**. Es ist zugleich der
Nachweis, dass Belegeinsicht gewährt wurde — ein Nachweis, den man wegräumen
kann, ist keiner.

> Zur IP-Adresse: Sie wird gespeichert, obwohl sie personenbezogen ist. Bei
> einem Zugang ohne Benutzerkonto ist sie das einzige Merkmal, an dem sich ein
> weitergereichter Link erkennen lässt. Eine eigene Aufbewahrungsfrist dafür
> ist noch offen.

**Den Link verschicken lassen.** Wer beim Anlegen eine Mailadresse einträgt,
bekommt den Link nicht nur angezeigt, sondern zusätzlich als Mail an den
Empfänger — über den [Postausgang](#postausgang). Bleibt das Feld leer, ändert
sich nichts am bisherigen Weg.

Der Ausgangseintrag ist dabei **flüchtig**: Sein Text enthält den Token, und
nach erfolgreichem Versand ersetzt ihn die Datenbank durch einen Vermerk. Sonst
läge ein gültiger Zugangslink im Klartext im Ausgangsbuch, so lange die
Gewährung läuft — und damit in jedem Datenbankauszug. Was der Zugang tat,
bleibt trotzdem nachvollziehbar: Empfänger, Umfang, Gültigkeit und Widerruf
stehen in der Gewährung, jeder Aufruf im Zugriffsprotokoll.

> Noch nicht da: die Rechte *Kommentar* und *Stempel* — sie stehen im Schema,
> aber es gibt noch keine Maske dafür.

---

## Postausgang

Alles, was das DMS nach außen schickt, geht durch das **Ausgangsbuch**. Kein
Modul versendet selbst.

**Warum ein Buch und nicht direkt senden?** Weil ein Versand fehlschlagen
kann, und zwar an einer Stelle, an der niemand hinsieht. Wenn der
Zahlungsstempel selbst die Mail an die Bank verschickt, entscheidet der
Mailserver darüber, ob der Stempel gilt: Ist er kurz nicht erreichbar,
scheitert entweder die Mail still oder die Freigabe. Beides ist falsch. Also
schreibt der Stempel einen Eintrag, und der Versand ist eine getrennte
Aufgabe, die man ansehen kann.

Ein Eintrag hat drei Zustände:

| Stand | Bedeutung |
|---|---|
| `offen` | Liegt bereit. Der Worker nimmt ihn beim nächsten Durchgang. |
| `gesendet` | Ist hinaus, mit Zeitpunkt. |
| `fehlgeschlagen` | Ist nicht hinaus. Der Grund steht dabei. |

Der Worker sieht alle halbe Minute nach. Was scheitert, bleibt **stehen** und
wird nicht von selbst wiederholt — ein Mailserver, der jetzt ablehnt, lehnt in
der nächsten Sekunde wieder ab, und ein Zähler, den niemand ansieht, ist keine
Lösung. Auf der Seite *Postausgang* steht der Grund, daneben *erneut
versuchen*. Die Zahl der bisherigen Versuche bleibt sichtbar, damit niemand den
Eintrag für unberührt hält.

**Ohne eingerichteten Mailversand geht nichts hinaus, aber auch nichts
verloren.** Sind `SMTP_URL` und `DMS_ABSENDER` nicht gesetzt, sagt die Seite
das oben ausdrücklich und alle Einträge bleiben `offen`. Das ist der Zustand
einer frischen Installation und kein Fehler.

### Flüchtige Einträge

Ein Eintrag kann ein Geheimnis enthalten — heute nur einer: die Mail mit dem
Link zur Belegeinsicht. Der Token steht darin im Klartext, denn anders käme
der Empfänger nicht hinein.

Solche Einträge sind **flüchtig**: Nach erfolgreichem Versand ersetzt die
Datenbank den Text durch einen Vermerk. Damit steht ein gültiger Zugangslink
höchstens die halbe Minute bis zum Versand im Ausgangsbuch und nicht die
ganze Laufzeit der Gewährung.

Scheitert der Versand, bleibt der Text stehen — sonst ginge die Wiederholung
leer hinaus.

Die Frage „was stand in dieser Mail" ist danach nur noch teilweise
beantwortbar, und das ist der Preis. Wer den Zugang selbst prüfen will, findet
in der Gewährung Empfänger, Umfang, Gültigkeit und Widerruf und im
Zugriffsprotokoll jeden Aufruf.

### Vorlagen

Betreff und Text kommen aus einer **Vorlage**, nicht aus dem Code. Vier gibt es
von Anfang an, in jedem neuen Mandanten:

| Schlüssel | Wofür |
|---|---|
| `zahlungsauftrag` | Zahlungsauftrag an die Bank, mit der Datei im Anhang |
| `einsicht_link` | Zugang zur Belegeinsicht für Eigentümer, Beirat, Mieter — der Eintrag ist **flüchtig**, siehe unten |
| `abtretung` | Abtretungserklärung an die ausführende Firma |
| `technikmeldung` | Meldung an eine Technik-Datenbank |

Platzhalter stehen in doppelten geschweiften Klammern: `{{rechnungsnummer}}`,
`{{kreditor}}`, `{{betrag}}`, `{{objekt}}`, `{{faellig}}`, `{{empfaenger}}`,
`{{link}}`, `{{gueltig_bis}}`, `{{heute}}`.

Zwei Regeln dazu, beide absichtlich:

**Ein unbekannter Name wird nicht eingesetzt, sondern bleibt stehen.** Wer
`{{rechnungsnr}}` schreibt, bekommt beim Speichern eine Meldung — und wenn er
sie überginge, stünde die Klammer in der Mail. Ein leerer Text an der Stelle
wäre schlimmer: Er fiele niemandem auf.

**Ein bekannter Name ohne Wert wird zu `—`.** Das Feld gab es, es war nur
nichts drin. Der Unterschied ist beim Lesen der Mail wichtig.

Vorlagen ändert man auf der Seite *Postausgang*. Geprüft wird **vor** dem
Speichern; schlägt die Prüfung an, bleibt das Formular offen und die Vorlage
unverändert.

Eigene Vorlagen legt man unter *Stammdaten → Vorlagen* an — mit einem
Schlüssel, unter dem eine Systemaktion sie findet. Gelöscht wird nie: Eine
Vorlage lässt sich **deaktivieren** und zurückholen; eine Systemaktion, die
eine inaktive Vorlage nennt, meldet in den Fehlerkorb statt still nichts zu
schicken.

> Noch nicht da: der Versand als PDF-Brief; hinaus geht bisher nur E-Mail.


---

## Schriftverkehr

Neben Rechnungen führt das System **Schriftstücke**: Behördenpost,
Anwaltsschreiben, Nachbarbeschwerden, Antworten des Verwalters. Sie laufen
durch denselben Posteingang, dasselbe Postfach und dieselbe Belegansicht —
es gibt keinen zweiten Weg.

Der Unterschied liegt in zwei Dingen:

**Was am Beleg steht.** Kein Betrag, keine Kontierung, kein Zahlungsweg.
Stattdessen: wer geschrieben hat, worum es geht, wann das Schreiben datiert
ist und **bis wann geantwortet sein muss**.

Der Absender ist Freitext. Ein Amt, ein Gericht oder ein Nachbar ist kein
Lieferant, und für jeden Absender einen Kreditor anzulegen machte den
Kreditorenstamm nach einem Jahr unbrauchbar. Wo es einen Stammsatz gibt, kann
er zusätzlich verknüpft werden.

**Welchen Weg er geht.** Schriftverkehr hat eine eigene Stufenfolge — im Seed
zwei Stufen: *Zur Kenntnis genommen* beim Objektverantwortlichen, dann
*Erledigt*. Keine Kontierung, keine Zahlung. Diese Folge ist **Konfiguration**
wie jede andere; sie lässt sich unter *Abläufe* ändern, ohne dass am Programm
etwas geschieht.

### Antwortfristen

Das fachlich wichtigste Feld. Eine versäumte Frist im Schriftverkehr kostet
mehr als ein verfallenes Skonto — und sie fällt niemandem von selbst auf,
weil kein Betrag daranhängt, den jemand vermisst.

Erledigte und stornierte Schreiben zählen nicht mehr mit; eine bereits
abgelaufene Frist wird mit negativer Zahl geführt und steht damit ganz oben.

### Aufbewahrung

**Sechs Jahre statt zehn** — ein Schriftstück ist ein Handelsbrief
(§ 147 Absatz 3 AO), kein Buchungsbeleg. Die Frist steht als Stammdatum je
Belegart; ist keine hinterlegt, gelten zehn Jahre, denn eine fehlende
Konfiguration darf nie zu einer kürzeren Frist führen.

## Auswertungen

Drei Zahlen, die man sonst nirgends sieht — weil jeder nur sein eigenes
Postfach kennt und dort alles erledigt aussieht.

### Verfallene Skonti

Die Zahl mit Geld daran, deshalb steht sie oben. Getrennt nach zwei Lagen,
und die Trennung ist der Punkt:

- **zu spät gezahlt** — der Beleg war freigegeben, die Zahlung ging nach
  Ablauf der Frist hinaus. Das Haus zahlt zu langsam.
- **noch nicht gezahlt** — die Frist ist vorbei und der Beleg liegt noch
  irgendwo. Das Haus gibt zu langsam frei.

Zusammengefasst wäre die Summe größer und die Auskunft kleiner: Man wüsste
nicht mehr, wo abzuhelfen ist. Unter der Summe stehen die fünfzig größten
Einzelfälle; jeder führt zum Beleg.

### Durchlaufzeiten je Stufe

Wie lange eine Stufe dauert, gemessen vom Eintritt bis zu dem Stempel, der
sie beendet.

**Der Median steht vor dem Mittel und ist die Zahl, auf die es ankommt.** Ein
einzelner Beleg, der über den Jahreswechsel liegen blieb, zieht das Mittel so
weit hoch, dass es nichts mehr aussagt. Daneben steht „9 von 10 unter" — das
ist die Zahl für die Frage, ob man jemandem eine Zusage machen kann.

Klärung und Rückgabe zählen **nicht** als Abschluss. Sie halten die Stufe an,
statt sie zu beenden; die Wartezeit läuft weiter und erscheint beim nächsten
Stempel. Wer sie mitzählte, bekäme kurze Durchlaufzeiten gerade für die
Belege, die am meisten Mühe gemacht haben.

Vorgabe sind die letzten **90 Tage**. Das ist kein willkürlicher Ausschnitt,
sondern eine Messung: Über den gesamten Bestand ist die Abfrage dreimal so
teuer und geht auf die Festplatte (siehe [messungen.md](messungen.md)).

### Älteste offene Belege

Der Einzelfall, nach dem der Lieferant anruft. Gerechnet **ab Eingang im
Haus**, nicht ab Start des Workflows — danach wird gefragt. Belege in Klärung
zählen als offen: Sie sind nicht erledigt, sie sind nur woanders. Wer sie
ausblendet, verliert genau die Fälle, die am längsten liegen.

> Die Auswertungen laufen unter **den Rechten des Fragenden**, nicht unter
> denen des Systems. Wer ein Objekt nicht sehen darf, findet es auch in
> keiner Summe wieder — aus einer Kennzahl lässt sich zurückrechnen.

## Archiv und Aufbewahrung

**Wenn der Workflow durch ist, wird der Beleg archiviert** — sofort, nicht in
einem Nachtlauf. Ein Beleg zwischen letzter Freigabe und Archivierung ist noch
änderbar, und niemand weiß, wie lang dieses Fenster ist.

Danach ist Schluss: Betrag, Kontierung und Objektzuordnung lassen sich nicht
mehr ändern, der Beleg lässt sich nicht löschen. **Korrekturen laufen über
Storno plus Neuerfassung** — die Ersatzrechnung ist ein neues Dokument und
wird mit dem stornierten verkettet. So bleibt beantwortbar, warum es zwei
Belege über dieselbe Leistung gibt.

Abgelehnte Belege werden ebenfalls archiviert und **behalten ihren Status**
`abgelehnt`. Der Archiveintrag sagt, dass archiviert wurde; der Status sagt,
was aus dem Beleg geworden ist.

### Wie lange aufbewahrt wird

Die Frist steht als Stammdatum je Belegart — zehn Jahre für Buchungsbelege,
sechs für Handelsbriefe. Ist nichts hinterlegt, gelten zehn Jahre; eine
fehlende Konfiguration darf nicht zu einer kürzeren Frist führen.

**Die Frist läuft ab dem Ende des Jahres**, nicht ab dem Belegdatum
(§ 147 AO). Ein Beleg vom 2. Januar und einer vom 30. Dezember desselben
Jahres verfallen am selben Tag.

### Der Objektspeicher schützt die Datei selbst

Die Aufbewahrung ruht auf zwei Säulen. Die eine ist die **Hash-Kette**: Zu
jedem archivierten Beleg steht die Prüfsumme seiner Datei fest. Ändert jemand
die Datei, stimmt die Summe nicht mehr — das *erkennt* eine Änderung.

Die zweite ist der **Object Lock** des Objektspeichers. Er sorgt dafür, dass
das Original dabei nicht verlorengeht.

Wichtig ist, was er genau zusagt, denn es ist nicht das Naheliegende:

> **Object Lock verhindert das Überschreiben nicht.** Er bewahrt die alte
> Fassung daneben auf. Wer eine gesperrte Datei überschreibt, hat Erfolg — es
> entsteht eine zweite Fassung, und ein gewöhnliches Lesen liefert ab dann
> diese. Die gesperrte Fassung bleibt liegen und lässt sich **von niemandem**
> löschen, auch nicht vom Administrator des Speichers.

Deshalb hält das System zu jedem archivierten Beleg fest, *welche* Fassung
gesperrt wurde, und fordert beim Anzeigen, beim Export und in der Objektakte
genau diese an. Untergeschobenes fällt damit nicht nur auf — es kommt gar
nicht erst heraus.

Gesperrt wird **nach** dem Archivieren, in einem Durchgang alle fünfzehn
Minuten. Das ist Absicht: Eine Sperre im Compliance-Modus nimmt niemand mehr
zurück, auch der Administrator nicht. Wäre sie für eine abgebrochene
Archivierung gesetzt worden, läge die Datei bis zum Ende der Frist da und
niemand könnte etwas daran ändern. Eine *fehlende* Sperre ist dagegen
harmlos: Sie bleibt sichtbar offen und wird beim nächsten Durchgang
nachgeholt — auch für Belege, die archiviert wurden, bevor es den Speicher
gab.

**Ohne Objektspeicher läuft alles weiter, nur ungeschützt.** Die
Dateisystem-Ablage der Entwicklung kann nicht sperren und bekommt deshalb
*kein* Datum eingetragen — ein Datum, das nichts bewirkt, sieht aus wie ein
Schutz. Der Worker sagt beim Start, was er hat:

```
[worker] Ablage im Dateisystem, keine Objektsperre -- nur die Hash-Kette
```

#### Einrichtung

Vier Angaben in der Umgebung, dann nimmt die Anwendung den Speicher:

```
DMS_S3_EIMER=dms-belege
DMS_S3_SCHLUESSEL=...
DMS_S3_GEHEIMNIS=...
DMS_S3_ENDPUNKT=https://s3.eu-central-1.amazonaws.com
```

Fehlt bei gesetztem Eimer eines der Zugangsdaten, bricht der Start ab. Es gibt
keinen stillen Rückfall ins Dateisystem — eine Ablage, die klaglos woanders
hinschreibt, wäre die schlechteste Antwort.

Für Hetzner Object Storage kommt eine fünfte Angabe dazu:
`DMS_S3_PFADFORM=nein`. Hetzner beantwortet nur die Unterdomänenform
(`eimer.nbg1.your-objectstorage.com`); die Vorgabe des Systems ist die
Pfadform, weil MinIO sie braucht. Der Endpunkt ist dann
`https://nbg1.your-objectstorage.com`, die Region `nbg1`.

> **Der Eimer muss mit Object Lock angelegt werden.** Nachträglich lässt sich
> das nicht einschalten; ein Eimer ohne Sperre bleibt für immer einer ohne.
> Das Sperren schlägt dann bei jedem Beleg fehl, und die Belege bleiben offen
> stehen. Wer den Speicher einrichtet, prüft das **vorher**.

Zum Ausprobieren genügt MinIO im Container:

```bash
npm run speicher:start
```

Es läuft dann unter `http://127.0.0.1:9000`, die Oberfläche unter Port 9001,
Benutzer und Passwort `dmsminio` / `dmsminio123`. `npm run speicher:stop`
räumt es wieder ab. Die Tests der Objektsperre nutzen es; fehlt es, prüfen sie
nur die Datenbankhälfte und sagen das ausdrücklich.

### Verfahrensdokumentation

Die dritte Säule. Hash-Kette und Objektsperre belegen, dass ein Beleg seit dem
Archivieren derselbe ist. Sie belegen nicht, **nach welchem Verfahren** er
dorthin kam — und ohne diesen Nachweis erkennt eine Betriebsprüfung die
Archivierung nicht an, egal wie gut die ersten beiden sind.

Der technische Teil wird **aus dem System erzeugt**: Tabellen, Trigger,
Zugriffsregeln, Ein- und Ausgangswege und die geprüften Zusicherungen. Das ist
kein Sparen an Sorgfalt, sondern das Gegenteil — eine von Hand gepflegte
Beschreibung eines Systems, das sich laufend ändert, ist nach einem Monat eine
Erzählung. Und eine falsche Verfahrensdokumentation ist schlimmer als gar
keine: Sie behauptet Kontrollen, und wer eine davon nachprüft, zweifelt danach
an allem anderen.

```bash
npm run verfahrensdoku
```

Der organisatorische Teil — Zuständigkeiten, Aufbewahrungsort, Sicherung,
Notfall — lässt sich nicht ableiten und steht von Hand in
`docs/verfahrensdoku-organisation.md`. Fehlt er, sagt das erzeugte Dokument
das an seiner Stelle.

#### Eine Fassung freigeben

Nicht jeder erzeugte Stand ist eine Fassung. Freigegeben wird, wenn sich am
Verfahren etwas geändert hat, das jemanden interessiert:

```bash
DMS_BENUTZER_FREIGABE=<kennung> npm run verfahrensdoku:freigeben
```

Damit wird der Text mit seinem Hash in der Ablage abgelegt, und **ab dem
Gültigkeitstag trägt jeder archivierte Beleg diese Versionsnummer**. Bei einem
Beleg aus 2027 ist damit später beantwortbar, nach welchem Verfahren er
*damals* verarbeitet wurde — nicht nach welchem heute.

Zwei Dinge weist der Befehl ab:

- **Einen veralteten Stand.** Passt das Dokument nicht mehr zum System, wird
  nicht freigegeben. Erst `npm run verfahrensdoku`.
- **Eine Fassung ohne Hash.** Ohne ihn wäre die Versionsnummer eine
  Behauptung.

Eine freigegebene Fassung lässt sich nicht mehr ändern und nicht löschen. Wer
etwas anderes beschreiben will, gibt eine neue frei.

> **Was vor der ersten Freigabe archiviert wurde, bleibt ohne Fassung.** Diese
> Lücke lässt sich nicht nachträglich schließen — sie wäre eine Behauptung
> über ein Verfahren, das damals nicht beschrieben war. Sie bleibt sichtbar
> und wird nicht stillschweigend gefüllt.

### Löschantrag an einem aufbewahrungspflichtigen Beleg

Ein Löschanspruch nach DSGVO trifft auf eine Aufbewahrungspflicht nach GoBD.
**Beides zu ignorieren wäre ein Verstoß, beides auszuführen auch** — nur gegen
verschiedene Gesetze.

Der Beleg wird deshalb nicht gelöscht, sondern die Verarbeitung wird
eingeschränkt: Er verschwindet **für alle** aus allen Sichten, auch für den
Objektverantwortlichen. Was sichtbar bleibt, ist der Eintrag darüber, dass ein
Antrag bearbeitet wurde — sonst wäre der Beleg unsichtbar und der Vorgang
spurlos.

Gelöscht werden darf er erst nach Ablauf der Aufbewahrung. Bis dahin steht er
in der Liste der Löschkandidaten mit seinem Fälligkeitsdatum. Eine
**Löschsperre** hält ihn darüber hinaus — laufendes Verfahren, Prüfung,
Rechtsstreit; ohne Begründung ist sie nicht setzbar.

Das Löschen selbst ist eine eigene Handlung je Beleg unter *Archiv*, Abschnitt
*Fällig zum Löschen* — nie eine Sammelaktion (siehe [Es gibt keinen Knopf
„alle löschen"](#es-gibt-keinen-knopf-alle-löschen)). Erst entsteht das
Löschprotokoll ohne Personenbezug, dann verschwindet der Beleg; die Datei im
Objektspeicher räumt der Worker danach ab.

### Verwalterwechsel: die Objektakte

```bash
DMS_BENUTZER_EXPORT=<benutzerkennung> npm run objektakte -- 42 ./export/objekt-42
```

Erzeugt ein Verzeichnis mit den Originaldateien, je Dokument einer
Metadatendatei (Beleg, Kontierung, Stempelhistorie samt Hashkette, Zahlungen)
und einem Manifest. Der Nachfolger prüft die Akte **ohne unser System**:

```bash
sha256sum -c manifest.txt
```

Belege ohne Originaldatei werden benannt, nicht verschwiegen — eine Akte mit
einer stillen Lücke ist schlimmer als eine mit einer bekannten. Eingeschränkte
Belege sind nicht enthalten.

Der Export läuft unter der Kennung eines Benutzers und damit unter dessen
Rechten. Das ist kein Umweg: Ein Export, der die Rechte umgeht, wäre ein
zweiter Zugang zu allen Daten.

---

## Bestandsübernahme aus Amagno

Zehn Jahre Belege liegen im alten System. Sie kommen hierher als
**archivierte** Belege mit ihren Fakten und dem Eingangsdatum von damals —
nicht als neue Eingänge. Ein Beleg von 2019 läuft nicht noch einmal durch
die sachliche Prüfung. Am Beleg steht für immer der Eingangskanal
*Übernahme*: Eine Betriebsprüfung fragt genau das.

### Der Export aus Amagno

In Amagno unter *Exportieren*: die Dateien im **PDF-Format** (das
Archivoriginal, ohne Anmerkungen) und die Eigenschaften als **CSV, alle
Spalten**. Ob mit oder ohne Ordnerstruktur ist gleich — die Zuordnung
geschieht über die CSV, nicht über Ordner.

### Die Zuordnung

Neben den Export gehört eine Datei `uebernahme.json`. Sie sagt, welche
Spalte der CSV was bedeutet. Welche Spalte der Kreditor ist, weiß nur, wer
den Export gemacht hat — deshalb steht das hier und nicht im Programm:

```json
{
  "quelle": "amagno",
  "index": "eigenschaften.csv",
  "dateibasis": "dateien",
  "datumsformat": "DD.MM.YYYY",
  "belegart": "rechnung",
  "spalten": {
    "datei": "Dateiname",
    "altKennung": "Dokument-ID",
    "kreditor": "Lieferant",
    "rechnungsnummer": "Rechnungsnummer",
    "rechnungsdatum": "Rechnungsdatum",
    "brutto": "Bruttobetrag",
    "objektnummer": "Objekt",
    "ordnungsgruppe": "Fachgebiet",
    "eingangAm": "Erstellt am"
  }
}
```

Pflicht sind `datei` und `altKennung`; alles andere ist so gut, wie der
Export es hergibt. Beträge dürfen deutsch geschrieben sein (`1.240,00`),
Datumsangaben mit Uhrzeit. Hat der Export eine Spalte für die Belegart,
ordnet `belegarten` ihre Werte zu (`"Gutschrift": "gutschrift"`).

### Erst die Probe, dann der Lauf

```bash
DMS_BENUTZER_UEBERNAHME=<kennung> npm run uebernahme -- <exportordner> --probe
```

`<kennung>` ist die E-Mail-Adresse des Benutzers (oder seine Kennung aus der
Datenbank); dasselbe gilt für die Skripte der Objektakte und der Freigabe.

Die Probe liest alles und schreibt nichts. Sie meldet je Zeile, was fehlt:
eine Datei, die nicht da ist, ein Objekt oder eine Ordnungsgruppe, die es
im System nicht gibt — das sind **Fehler**, solche Zeilen werden nicht
übernommen, bis die Stammdaten stehen. Ein unbekannter Kreditor ist nur
ein **Hinweis**: Er wird beim Übernehmen angelegt, sofern die übernehmende
Person Stammdaten pflegen darf. Die Zuordnung selbst wird gegen die
Kopfzeile der CSV geprüft, bevor eine Zeile gelesen wird; ein Tippfehler im
Spaltennamen fällt hier auf, nicht in Zeile 4.000.

```bash
DMS_BENUTZER_UEBERNAHME=<kennung> npm run uebernahme -- <exportordner>
```

Der Lauf übernimmt Zeile für Zeile, jede in ihrer eigenen Transaktion. Was
scheitert, steht mit Grund im Protokoll, der Rest geht weiter.

Die **Ampel** eines übernommenen Belegs steht für die Extraktion auf Grün:
Die Fakten kommen aus dem Altsystem, nichts wurde geraten. Die Plausibilität
wird gegen diese Fakten geprüft — fehlen Netto und Steuer im Export, bleibt
sie orange. Rot ist ein Altbeleg nur, wenn ein harter Befund vorliegt, etwa
eine Dublette. Ein zweiter
Lauf über denselben Export überspringt, was schon übernommen ist; dieselbe
Datei ein zweites Mal ist eine Dublette und bleibt als solche stehen.

Jeder übernommene Beleg ist sofort archiviert; die Objektsperre setzt der
Worker im nächsten Durchgang. Die Aufbereitung — Seitenbilder, Text,
Suche — läuft für Altbelege genauso wie für neue, nur im Lauf selbst statt
im Hintergrund.

### Das Protokoll

Zu jedem Altbeleg steht, welche Kennung er im alten System hatte, welche
Datei, welcher Beleg daraus wurde und mit welchem Ausgang. Es lässt sich
weder ändern noch löschen. Über die alte Kennung findet ein Prüfer vom
alten zum neuen Beleg — das ist der Grund, warum sie Pflicht ist.

**Was nicht übernommen wird:** die Stempelhistorie aus Amagno. Sie liegt
dort in den Anmerkungen der PDF, nicht in der CSV, und ein nachgebauter
Stempel wäre eine Behauptung über eine Entscheidung, die hier niemand
getroffen hat. Wer sie braucht, hält Amagno als Altarchiv lesend vor oder
exportiert zusätzlich die PDF *mit Anmerkungen* in einen eigenen Ordner.

## Verzeichnis von Verarbeitungstätigkeiten

Jedes Unternehmen, das personenbezogene Daten verarbeitet, muss ein
Verzeichnis darüber führen (Art. 30 DSGVO) und es der Aufsichtsbehörde auf
Verlangen vorlegen. Es liegt unter [verzeichnis.md](verzeichnis.md).

**Der technische Teil erzeugt sich selbst:**

```bash
npm run verzeichnis
```

Das ist kein Komfort, sondern der Kern der Sache. Ein von Hand geführtes
Verzeichnis wird unvollständig, sobald jemand eine neue Tabelle anlegt und
nicht daran denkt — und genau diese Lücke fällt erst auf, wenn jemand fragt.
Der Erzeuger vergleicht deshalb **jede** Tabelle des Systems mit der
Einordnung und **bricht ab**, wenn eine fehlt.

**Was Sie selbst ausfüllen müssen**, steht in
[verzeichnis-organisation.md](verzeichnis-organisation.md): Verantwortlicher,
Datenschutzbeauftragter, Rechtsgrundlagen, Empfänger. Das sind rechtliche
Festlegungen — sie stehen dort als „⬜ offen", damit die Lücke sichtbar ist,
statt übersehen zu werden.

Der organisatorische Teil gehört mindestens einmal im Jahr durchgesehen.


## Löschen nach Fristablauf

Unter **Archiv**. Die Seite zeigt Belege, deren Aufbewahrungsfrist abgelaufen
ist — und was bereits gelöscht wurde.

**Wer aufbewahren muss, muss danach löschen.** Das ist keine Kür: Die
Aufbewahrungspflicht endet, und danach ist das Weiterspeichern selbst ein
Verstoß. GoBD und DSGVO zeigen an dieser Stelle in dieselbe Richtung.

### Zwei Gründe, und sie sind verschieden

| Grund | Was er bedeutet |
|---|---|
| **Löschanspruch** | Jemand hat die Löschung verlangt, die Frist steht nicht mehr entgegen. Dort wartet eine Person auf eine Antwort. |
| **Frist abgelaufen** | Niemand hat gefragt, aber die Aufbewahrung ist vorbei. Dieselbe Pflicht, nur ohne Dringlichkeit. |

Der zweite Fall fehlte bis zu diesem Stand vollständig: Die Kandidatenliste
kannte nur Belege mit Anspruch, und die Löschpflicht nach Fristablauf war
damit unerfüllbar.

### Was das Löschen aufhält

- Eine **Löschsperre** — laufendes Verfahren, Prüfung, Rechtsstreit. Sie ist
  stärker als der Fristablauf, sonst wäre sie wirkungslos. Solche Belege
  stehen nicht in der Liste.
- Eine **noch laufende Frist**. Der Versuch wird mit dem Datum abgewiesen, bis
  zu dem aufbewahrt wird.

### Es gibt keinen Knopf „alle löschen"

Gelöscht wird je Beleg. Ein Sammelknopf wird irgendwann versehentlich
gedrückt, und danach gibt es nichts, worauf man zurückgreifen könnte. Das ist
unbequem — und das ist der Punkt.

Auf der Liste steht **kein Belegtext**: Wer löschen darf, muss den Inhalt
nicht noch einmal lesen. Eine Löschliste mit Kreditor und Betrag wäre ein
zweiter Weg an den Beleg, vorbei an der Berechtigung dafür.

### Was bleibt

Ein Protokolleintrag: dass es den Beleg gab, wann seine Frist ablief, wer
gelöscht hat — **ohne personenbezogene Daten**. Eines, das den Namen behielte,
hätte nicht gelöscht.

Ohne dieses Protokoll wäre eine Lücke im Archiv nicht von einem Verlust zu
unterscheiden: Ein Prüfer, der einen Beleg sucht und nicht findet, könnte
nicht wissen, ob er gelöscht wurde oder abhandenkam.

### Die Datei folgt kurz danach

Der Beleg ist mit dem Klick gelöscht. Die Datei im Objektspeicher räumt der
Worker ab — stündlich. Bis dahin steht in der Liste „liegt noch".

Das ist Absicht: Ob der Objektspeicher gerade erreichbar ist, darf nichts
daran ändern, dass der Beleg gelöscht ist. Und es geht auf, weil die
Objektsperre genau bis zum Ende der Aufbewahrungsfrist läuft — vorher gibt der
Speicher die Datei nicht her, danach schon.

## Der Server

Das System läuft auf **einem** Server mit vier Containern: Datenbank,
Anwendung, Worker und einem Reverse Proxy, der die Verschlüsselung übernimmt.
Warum so und nicht bei einem Cloudanbieter, steht in
[ADR 0007](adr/0007-betriebsumgebung.md).

### Hochfahren

```bash
cp .env.beispiel .env
```

Ausfüllen — vier Angaben sind Pflicht, ohne sie startet der Verbund gar nicht
erst: Datenbankpasswort, Domäne, Basisadresse und das Sitzungsgeheimnis.
Danach die Rechte einschränken (`chmod 600 .env`); in dieser Datei stehen
alle Zugangsdaten, auch die der Mailpostfächer.

```bash
DMS_FASSUNG=$(git rev-parse --short HEAD) docker compose up -d --build
```

Die **Domäne muss wirklich auf diesen Server zeigen**, bevor Sie starten: Der
Proxy holt das Zertifikat selbsttätig, und dafür muss der Name auflösen.

### Inbetriebnahme

Die Reihenfolge, in der ein neuer Server in Betrieb geht. Sie ist nicht
beliebig: Der Eimer muss vor dem ersten Beleg stehen, die Migration vor dem
Preset, die Freigabe der Verfahrensdokumentation vor der ersten
Archivierung.

1. **Objektspeicher anlegen** — bei Hetzner am Standort Nürnberg (`nbg1`),
   demselben wie der Server. Der Eimer muss **mit Object Lock** angelegt
   werden; die Konsole hat dafür einen Haken, die Befehlszeile den Schalter
   `--object-lock-enabled-for-bucket`. Ein Eimer ohne Sperre bleibt für immer
   einer ohne. In der `.env` dann `DMS_S3_ENDPUNKT=https://nbg1.your-objectstorage.com`,
   `DMS_S3_REGION=nbg1` und **`DMS_S3_PFADFORM=nein`** — Hetzner kennt nur die
   Unterdomänenform, und mit der Vorgabe scheitert jeder Zugriff mit einer
   Meldung, die das nicht sagt.
2. **Hochfahren** wie oben. Die Datenbank ist danach leer.
3. **Migrieren** über den SSH-Tunnel (nächster Abschnitt).
4. **Erstes Haus einrichten:** Mandant und ersten Benutzer anlegen, dann
   `npm run einrichten -- <mandant-id> weg` (oder `miet`, `se`).
5. **Verfahrensdokumentation freigeben** — erst den organisatorischen Teil
   ausfüllen, dann `npm run verfahrensdoku` und `verfahrensdoku:freigeben`.
   Was vor der Freigabe archiviert wird, bleibt für immer ohne Fassung.
6. **Erste Sicherung und erste Probe** (`npm run sicherung`,
   `npm run sicherung:pruefen`). Die Probe wird auf einer leeren Datenbank
   „leer" melden — das ist ehrlich, nicht schlecht; nach den ersten Belegen
   noch einmal.
7. **Prüfen lassen:**

```bash
npm run inbetriebnahme
```

Der Befehl läuft von der Wartungsmaschine aus, wie die Migrationen: die
`.env` des Servers in die Umgebung geladen (`set -a; source .env; set +a`),
die Datenbank durch den Tunnel als `DATABASE_URL`. Er liest keine
Checkliste ab, er **misst**: Er schreibt ein Objekt in den Eimer, sperrt es
sechzig Sekunden im Compliance-Modus und liest die gesperrte Fassung über
ihre Kennung zurück. Er rechnet den Hash der freigegebenen
Verfahrensdokumentation gegen den erzeugten Text nach. Er liest das
Probenprotokoll. Er zählt die eingespielten Migrationen gegen die Dateien
im Repository.

Jeder Bereich sagt, was er geprüft hat — auch wenn alles in Ordnung war.
Ein **harter** Befund (Rückgabewert 1) heißt: so nicht in Betrieb. Ein
**weicher** braucht jemanden, aber nicht heute — offene Punkte im
organisatorischen Teil, fehlende Texterkennung, eine alte Probe.

Der Befehl darf jederzeit wieder laufen; nach jeder Änderung an Ablage oder
Datenmodell sollte er es.

### Änderungen am Datenmodell

Nicht beim Start, sondern von Hand — über einen SSH-Tunnel zur Datenbank, die
absichtlich nur auf der Rückadresse des Servers lauscht:

```bash
ssh -L 5433:127.0.0.1:5432 server
npx supabase db push --db-url "postgresql://postgres:PASSWORT@127.0.0.1:5433/postgres?sslmode=disable"
```

**`sslmode=disable` gehört dazu**, und das ist hier kein Nachlassen: Die
CLI bricht sonst mit *„The server does not support SSL connections"* ab. Die
Verbindung läuft bereits durch den SSH-Tunnel, ist also verschlüsselt — eine
zweite Schicht darunter fügte nichts hinzu. Die Datenbank lauscht außerdem
nur auf der Rückadresse des Servers; ohne Tunnel kommt niemand an sie heran.

Das ist Absicht und keine Unbequemlichkeit: Ein Container, der beim Start
selbst migriert, tut das nachts um drei, ohne dass jemand zusieht — und wenn
zwei Container gleichzeitig hochfahren, tun es beide.

### Läuft noch alles?

Der Worker ist der Prozess, dessen Ausfall man **nicht** sieht. An ihm hängen
die Texterkennung, die Objektsperre, das Abräumen gelöschter Dateien und die
tägliche Benachrichtigung. Fällt er aus, arbeitet die Oberfläche völlig
normal weiter — Belege kommen herein, Stempel lassen sich setzen — nur
geschieht im Hintergrund nichts mehr.

Deshalb trägt er jede Minute ein Lebenszeichen ein:

```bash
npm run betrieb:pruefen
docker compose logs -f worker
```

Meldet der Befehl *verstummt*, läuft der Worker nicht mehr oder kommt nicht
an die Datenbank. **Ein Dienst, der noch nie eingetragen hat, gilt ebenfalls
als verstummt** — sonst gäbe eine leere Liste ausgerechnet für den Fall
Entwarnung, in dem gar nichts läuft.

Dieselbe Auskunft im Browser gibt es unter `/api/lebenszeichen`, aber nur
vom Server aus: Nach außen ist der Pfad gesperrt.

### Wenn etwas nicht startet

| Meldung | Grund |
|---|---|
| `POSTGRES_PASSWORT fehlt` | `.env` nicht angelegt oder nicht ausgefüllt |
| Container `web` bleibt *unhealthy* | Datenbank nicht erreichbar — `docker compose logs db` |
| Kein Zertifikat | Die Domäne zeigt nicht auf diesen Server |
| Uploads scheitern ab einer Größe | Grenze in `next.config.ts` und `Caddyfile` gemeinsam anheben |

## Sicherung und Wiederherstellung

**Ein Archiv ohne getesteten Restore ist kein Archiv.** Deshalb gibt es hier
zwei Befehle und nicht einen.

### Sichern

```bash
npm run sicherung
```

Legt unter `sicherung/<datum>/` zwei Dateien ab: das Abbild der Datenbank und
ein **Manifest** mit den Zählwerten. Das Manifest ist der Teil, den man leicht
weglässt und ohne den die Probe nichts wert ist — wenn beim Zurückholen die
Hälfte der Belege fehlt, sieht die Datenbank in sich völlig stimmig aus. Erst
der Vergleich mit den Zahlen von vorher deckt es auf.

Die Belegdateien werden **nicht** mitgesichert. Sie liegen im Objektspeicher
mit Object Lock; ein zweiter Satz Kopien wäre ein zweiter Ort, an dem sie
altern. Wie der Objektspeicher gesichert wird, gehört in die
Verfahrensdokumentation — es ist eine Entscheidung über Infrastruktur.

> Ist `pg_dump` auf dem Rechner nicht installiert — in der Entwicklung ist das
> der Normalfall —, hilft `DMS_PG_CONTAINER=supabase_db_DMS` davor: Dann läuft
> es im Datenbankcontainer.

### Die Probe

```bash
npm run sicherung:pruefen -- sicherung/2026-09-02
```

Holt die Sicherung in eine **eigene, danach verworfene** Datenbank zurück —
nie in die laufende. Eine Probe, die den Betrieb überschreiben kann, wird aus
gutem Grund nie ausgeführt.

Geprüft wird, was ein erfolgreicher `pg_restore` gerade nicht beantwortet:

| Frage | Warum sie zählt |
|---|---|
| Lief das Zurückholen fehlerfrei? | jede Fehlerzeile ist ein Befund, kein Hinweis |
| Sind alle Zeilen da? | gegen das Manifest |
| Trägt die Hash-Kette? | wurde ein Ereignis nachträglich verändert? |
| Greifen RLS, Policies, Trigger? | **der eigentliche Grund** |
| Stimmen die Dateien zu ihren Hashes? | liegt noch das Original da? |

Die vierte Zeile ist die stillste Gefahr: `pg_restore` bringt Zeilen zurück
und sagt nichts darüber, ob die Zugriffsregeln daran hängen. Ein System ohne
RLS sieht im Betrieb völlig normal aus — es fällt erst auf, wenn jemand Daten
sieht, die ihn nichts angehen.

**Findet die Probe nichts vor, sagt sie das.** Enthält die Sicherung noch
keine Stempelereignisse und keine Archiveinträge, dann haben Kettenprüfung und
Dateiprüfung nichts angesehen — und die Probe belegt sie nicht. Eine Prüfung,
die in diesem Fall Entwarnung gibt, erzieht dazu, ihr zu glauben.

### Die Probe notiert sich selbst

Eine Probe, die niemand notiert, hat im Prüfungsfall nicht stattgefunden.
Deshalb trägt sich jede Probe selbst ein — in die Datenbank, die sie
geprobt hat (`sicherungs_probe`): Zeitpunkt, Alter der Sicherung, Ausgang
(*getragen*, *befunde* oder *leer*) und die Zählwerte. Keine Befundtexte;
wer den Grund wissen will, wiederholt die Probe.

Der Vermerk lässt sich weder ändern noch löschen, und die Anwendung kann
keinen anlegen — ein zweiter Weg, eine Probe zu vermerken, wäre ein Weg, eine
vorzutäuschen. Kann die Probe sich nicht vermerken, endet sie mit
Rückgabewert 1, auch wenn die Sicherung getragen hätte.

Ob und wann zuletzt geprobt wurde, fragt `npm run inbetriebnahme` ab. Es
meldet eine fehlende Probe als harten Befund und eine ältere als fünf
Wochen als weichen.

## Berechtigungs-Presets

Ein frisches Haus hat keine Rollen, keine Rechte und keine Stempelzuordnung.
Wer das von Hand aufbaut, baut es beim ersten Mal falsch — man merkt erst
nach ein paar Wochen, welche Trennung im Alltag trägt. Deshalb gibt es drei
fertige Zuschnitte:

| Zuschnitt | Gedacht für |
|---|---|
| **WEG-Verwaltung** | Strikte Trennung: sachliche Prüfung am Objekt, rechnerische in der Buchhaltung, Freigabe bei der Geschäftsleitung |
| **Mietverwaltung** | Wie oben, aber die Objektbearbeitung kontiert mit — in kleineren Teams ist die Trennung mehr Reibung als Kontrolle |
| **Sondereigentum** | Der kleinste Zuschnitt: eine Rolle für die Arbeit, eine für die Verwaltung |

**In allen dreien bleibt die Freigabe von der Bearbeitung getrennt.** Das ist
die eine Regel, die keiner der Zuschnitte aufweicht — sonst wären die Stufen
Zierrat.

### Anwenden

Für ein Haus, das schon Benutzer hat: unter *Stammdaten → Benutzer und
Rollen*, Abschnitt *Berechtigungs-Presets*.

Für das **erste** Haus geht das nicht — dort darf noch niemand Benutzer
verwalten, und genau dieses Recht soll das Preset ja erst anlegen. Deshalb
gibt es dafür einen Befehl, der wie Migration und Seed außerhalb der
Rechteprüfung läuft:

```bash
npm run einrichten -- <mandant-id> weg
```

### Was ein Preset nicht tut

**Es nimmt nichts weg.** Eine vorhandene Rolle mit demselben Kurzcode bleibt,
wie sie ist; Rechte kommen hinzu. Angewendet auf ein laufendes Haus kann es
also niemandem etwas entziehen — das fiele sonst genau dann auf, wenn jemand
eine Freigabe braucht. Zweimal anwenden ist wie einmal.

**Es bindet nichts.** Nach dem Anwenden sind es gewöhnliche Rollen, die Sie
frei ändern können. Ändert sich später der Zuschnitt im Programm, ändert
sich an Ihrem Haus nichts.

**Es legt keine Stempeltypen an.** Fehlt zu einem Kurzcode der passende
Stempeltyp, sagt die Rückmeldung das — die Rollen stehen dann zwar da, aber
niemand kann damit stempeln. Stempeltypen gehören zur Workflow-Konfiguration:
angelegt unter *Konfiguration → Stempel*, mit dem Recht *Workflows ändern*.


## Stammdaten

Alles, was da sein muss, bevor der erste Beleg hereinkommt: Objekte,
Kreditoren, Konten, Zahlungswege, Ordnungsgruppen und Aufbewahrungsfristen.
Bis zu diesem Stand ließen sie sich nur über die Datenbank anlegen — damit
konnte niemand außer einem Entwickler das System einrichten.

Sie stehen auf **einer** Seite und nicht auf sechs: Wer ein Objekt einrichtet,
braucht im selben Zug einen Zahlungsweg und eine Ordnungsgruppe. Die
Abschnitte stehen in der Reihenfolge, in der man sie bei der Ersteinrichtung
braucht.

### Zwei Rechte, nicht eines

| Recht | Wofür | Wer im Auslieferungsstand |
|---|---|---|
| Stammdaten pflegen | Objekte, Kreditoren, Konten, Zahlungswege, Gruppen, Fristen | Buchhaltung, Geschäftsleitung |
| Benutzer verwalten | Benutzer, Rollen, Rollenzuweisungen, Zuständigkeiten, [Stempelrechte](#stempelrechte) | nur Geschäftsleitung |

Die Trennung ist kein Feinschliff. Einen Kreditor anzulegen ist
Tagesgeschäft. **Rollen zu vergeben ist es nicht:** Wer das darf, kann sich
jedes andere Recht selbst geben — es ist das Recht, aus dem alle anderen
folgen. Beides zusammenzufassen hieße, der Buchhaltung nebenbei die
Benutzerverwaltung zu geben.

Wer ein Recht nicht hat, sieht die Listen trotzdem — nur ohne Formulare. Das
ist Absicht: Auch wer nicht ändern darf, hat Grund nachzusehen, welches Konto
es gibt.

### Was nicht gelöscht wird

Objekte, Konten und Ordnungsgruppen lassen sich **deaktivieren, nicht
löschen**. An ihnen hängen Kontierungszeilen und Archiveinträge; gelöscht
wäre die Frage „worauf wurde das gebucht" für immer unbeantwortbar.

Dasselbe bei Rollen und Zuständigkeiten: Sie werden **beendet**, nicht
entfernt. Wer wann welche Rolle trug, ist die Antwort auf „wer durfte das
damals" — und die wird gestellt, wenn ein alter Beleg geprüft wird.

### Bankverbindungen

Eine Bankverbindung zu bestätigen heißt zu erklären: *Ich habe geprüft, dass
dieses Konto zu diesem Kreditor gehört.* Das ist der Betrugsschutz — ohne
verifizierte Bankverbindung geht keine Zahlung hinaus.

Deshalb ist es ein eigener Knopf und kein Feld in einem Formular, und deshalb
hält die Datenbank fest, **wer** bestätigt hat. Sie tut das auf jedem Weg;
auch wer die Maske umgeht, hinterlässt seinen Namen.

Neue IBANs entstehen von selbst, sobald sie auf einem Beleg auftauchen — sie
stehen dann als *neu* da und warten auf jemanden, der hinsieht.

### Benutzer anlegen heißt nicht: Zugang geben

Angelegt wird die **Kennung**. Ob jemand hereinkommt, entscheidet die
Anmeldung über Entra ID; die Verknüpfung entsteht bei der ersten Anmeldung.

Ein Benutzer ohne Rolle sieht nichts. Das ist die richtige Vorgabe — aber es
fällt sonst erst auf, wenn er sich das erste Mal anmeldet. Deshalb steht in
der Liste rot, wer keine Rolle hat.

### Eingangsquellen einrichten

Unter **Eingangsquellen**: ein überwachter Ordner oder ein Mailpostfach. Was
von dort hereinkommt, geht durch denselben Eingang wie ein Upload — dieselbe
Dublettenprüfung, dieselbe Aufbereitung.

> **Die Maske hat kein Passwortfeld, und das ist Absicht.** Eingetragen wird
> der *Name* einer Umgebungsvariablen; das Geheimnis selbst liegt auf dem
> Rechner, auf dem der Worker läuft. Ein Datenbankauszug gibt damit keinen
> Postfachzugang her — und was sich nicht eingeben lässt, kann auch nicht
> versehentlich gespeichert werden.

Neben dem Variablennamen steht, ob sie auf diesem Server **gesetzt** ist. Das
ist die Auskunft, die sonst fehlt: Eine Quelle mit fehlendem Passwort
scheitert beim nächsten Lauf, und der Fehler fällt erst auf, wenn jemand eine
Rechnung vermisst.

Ebenso sichtbar: **wer die Quelle trägt.** Sie arbeitet unter den Rechten
ihres Einrichters, nicht unter einem technischen Konto — am Beleg steht
dadurch ein Name, den man fragen kann. Ist diese Person gesperrt, steht die
Quelle still, und die Liste sagt es.

Einrichten darf, wer Abläufe konfigurieren darf. Eine Eingangsquelle
bestimmt, welche Belege überhaupt entstehen — das ist keine Sachbearbeitung.

### Anbindung an die Hausverwaltung

Unter **Anbindung**: Objekte, Einheiten, Personen, Firmen, Benutzer und
Vorgänge kommen aus dem Hausverwaltungssystem (Remas, später RealesOS) und
werden hier **gespiegelt** — nur gelesen, nie zurückgeschrieben. Das DMS ist
eine eigene Anwendung mit eigener Datenbank; die Hausverwaltung ist seine
Datenquelle, nicht sein Wirt ([ADR 0012](adr/0012-anbindung-hausverwaltung.md)).

**Ein Haus hat genau einen Wirt.** Eine zweite Anbindung lässt sich erst
einrichten, wenn die bestehende abgeschaltet ist. Gelesen wird immer das
Hausverwaltungssystem selbst, nicht das Buchhaltungssystem dahinter, aus dem
es seine Daten bezieht — ein Objekt gibt es im DMS, sobald die Hausverwaltung
es kennt, nicht früher.

> **Die Maske hat kein Schlüsselfeld, und das ist Absicht.** Eingetragen wird
> der *Name* einer Umgebungsvariablen; der Leseschlüssel liegt auf dem
> Rechner, auf dem der Worker läuft. Neben dem Namen steht, ob die Variable
> auf diesem Server gesetzt ist. Der Schlüssel soll nur lesen dürfen.
> Der Name beginnt mit `DMS_ANBINDUNG_`, und die Adresse ist ein
> Supabase-Projekt (`https://<projekt>.supabase.co`; selbst gehostete Wirte
> stehen in `DMS_ANBINDUNG_HOSTS`). So kann eine Anbindung kein anderes
> Geheimnis des Servers an eine fremde Adresse schicken.

**Was der Spiegel tut und was nicht.** Ein Lauf alle 15 Minuten (einstellbar,
„jetzt spiegeln" zieht den nächsten vor) prüft zuerst, ob die Quelle noch die
erwartete Form hat — weicht sie ab, wird **nichts** geschrieben und der Grund
steht an der Anbindung. Dann werden die Datensätze abgeglichen: neu angelegt,
geändert, oder ein von Hand angelegtes Objekt mit derselben Nummer an den
Wirt gebunden statt verdoppelt. **Gelöscht wird nie:** Was die Hausverwaltung
nicht mehr liefert, wird inaktiv (Objekt, Firma, Benutzer) oder bekommt ein
Ende (Mietzeit, Zuständigkeit). Ein gesperrter Kreditor bleibt gesperrt —
das ist eine Entscheidung des Hauses, keine der Quelle. Liefert die Quelle für
eine Tabelle **gar nichts**, obwohl der Spiegel Zeilen hat, bleibt der Bestand
stehen und der Lauf sagt es als Befund — eher ist der Mandant im Wirt falsch
als dass ein Haus alle Objekte verloren hätte.

**Rechte.** Die Anbindung arbeitet unter dem, der sie eingerichtet hat; er
braucht *Stammdaten pflegen*. Benutzer werden nur gespiegelt, wenn er auch
*Benutzer verwalten* darf — sonst bleiben sie von Hand gepflegt, und jeder
Lauf sagt das als Befund. Gespiegelte Benutzer haben **keine Rolle**; Rechte
vergibt das DMS. Ist der Einrichter gesperrt, steht die Anbindung still, und
die Liste sagt es.

**Letzte Läufe.** Unter der Liste stehen die letzten zwanzig Läufe mit
Ausgang (getragen, mit Befunden, abgebrochen) und Zählwerten je Tabelle. Das
Protokoll lässt sich nicht ändern. Es enthält Zahlen und Fehlerklassen, keine
Namen.

#### Anmeldung über den Wirt

Wer in der Hausverwaltung angemeldet ist und dort als Benutzer gespiegelt
wurde, öffnet das DMS von dort aus — ohne zweites Passwort und ohne zweite
Anmeldung. Dafür stehen an der Anbindung zwei Felder, beide ohne Geheimnis:

* **Oberfläche des Wirts** — der Ursprung der Hausverwaltungs-Oberfläche
  (`https://remas.example`, ohne Pfad). Nur Anmeldungen, die von dort kommen,
  werden angenommen; ein leeres Feld schaltet den Weg ab, der Spiegel läuft
  weiter.
* **JWT-Geheimnis** — der *Name* einer Umgebungsvariablen
  (`DMS_ANBINDUNG_…`) mit dem JWT-Geheimnis des Supabase-Projekts. Nur für
  Projekte, die ihre Token noch symmetrisch signieren; sonst bleibt das Feld
  leer, und die Schlüssel kommen vom Projekt selbst
  (`<adresse>/auth/v1/.well-known/jwks.json`). Nutzen zwei Häuser dasselbe
  Projekt, nennen beide dieselbe Variable — das Geheimnis gehört zum Projekt,
  nicht zum Haus; die Datenbank lässt nichts anderes zu.

Beide Felder setzt nur, wer **Benutzer verwalten** darf — nicht schon, wer
Stammdaten pflegt und die Anbindung angelegt hat. Wer bestimmt, mit welchem
Token man hereinkommt, bestimmt, wer hereinkommt.

Die Hausverwaltung schickt den Browser mit einem **Formular** an
`<DMS_BASIS_URL>/api/anmeldung/wirt`: Feld `token` trägt das
Supabase-Zugriffstoken der angemeldeten Person, Feld `weiter` den Pfad im
DMS, der sich öffnen soll (`/beleg/<id>`, `/belege?vorgang=task:<id>`;
alles andere landet im Postfach). Ein Formular, kein Link — ein Token in der
Adresszeile stünde in jedem Serverlog.

```html
<form method="post" action="https://dms.example/api/anmeldung/wirt" id="dms">
  <input type="hidden" name="token">
  <input type="hidden" name="weiter" value="/belege?vorgang=task:4711">
</form>
<script>
  // Remas: Token der laufenden Supabase-Sitzung holen und abschicken
  const { data: { session } } = await supabase.auth.getSession()
  document.querySelector('#dms token').value = session.access_token
  document.querySelector('#dms').submit()
</script>
```

Das DMS prüft Aussteller und Herkunft (beides zusammen wählt die Anbindung),
Signatur, Ablauf, Zielgruppe und Rolle des Tokens, sucht den gespiegelten
Benutzer im Haus dieser Anbindung und legt dann **seine eigene Sitzung** an —
dieselbe wie nach einer Anmeldung über Entra; eine schon laufende Sitzung im
selben Browser endet dabei. Das Token des Wirts wird nicht aufbewahrt. Was
scheitert, führt auf die Anmeldeseite mit einem Hinweis; im Anmeldeprotokoll
steht die Fehlerklasse, nie ein Tokenteil. Ist das Projekt des Wirts gerade
nicht erreichbar, heißt die Klasse `schluessel_nicht_erreichbar` — ein
Betriebsproblem, kein Benutzerfehler.

**Es wird kein Benutzer angelegt.** Wer in der Hausverwaltung angemeldet ist,
aber im DMS nicht gespiegelt wurde (weil der Einrichter der Anbindung keine
Benutzer verwalten darf, oder weil der Spiegel noch nicht gelaufen ist),
sieht denselben Hinweis wie bei Entra: Der Zugang wird in der Verwaltung
eingerichtet, nicht durch die Anmeldung. Gespiegelte Benutzer haben keine
Rolle, bis das DMS ihnen eine gibt — angemeldet, aber ohne Rechte, sehen sie
leere Postfächer. Wer im DMS gesperrt ist, bleibt es, auch mit gültigem
Token.

### Vorlagen für die Ausgangspost

Unter **Stammdaten → Vorlagen**: Betreff und Text der Mails, die das Haus
verlassen — Zahlungsauftrag, Einsichtslink, Abtretungserklärung.

**Die Vorschau ist der Punkt der Seite.** Unter jedem Textfeld steht, wie die
Mail mit Beispielwerten aussieht. Wer eine Formulierung ändert, die an eine
Bank oder einen Versicherer geht, will sehen, was ankommt — ein Eingabefeld
allein zeigt nur, was jemand getippt hat.

Die Beispielwerte sind **erfunden**. Die Vorschau mit dem zuletzt versandten
Beleg zu füllen wäre naheliegend und falsch: Sie wäre ein zweiter Weg, einen
Beleg zu lesen, vorbei an der Berechtigung dafür.

#### Platzhalter

Oben auf der Seite steht, welche es gibt — und es gibt nur diese. Eine freie
Vorlagensprache könnte den ganzen Belegtext in eine Mail schreiben, an einen
Empfänger, den ein Stammdatum bestimmt.

| Fall | Was geschieht |
|---|---|
| unbekannter Platzhalter | wird beim **Speichern abgewiesen** |
| bekannter, aber ohne Wert | wird zu einem Strich — die Angabe fehlt am Beleg |

Steht ein unbekannter Platzhalter doch in einer Vorlage — etwa aus einer
älteren Fassung —, bleibt er beim Versand **stehen** statt zu verschwinden.
Das ist die unbequemere Wahl und die richtige: So fällt der Tippfehler beim
Blick auf die Vorschau auf, statt einer Bank eine Mail mit einer Lücke zu
schicken. Die Seite markiert solche Vorlagen rot.

## Workflows ändern

Unter *Workflows* steht je Belegart und Ordnungsgruppe die aktive Fassung, dazu
die abgelösten in einem aufklappbaren Bereich. Abgelöst heißt nicht ungültig:
Belege, die vor der Umstellung gestartet sind, laufen in ihrer Fassung zu Ende.
Die Spalte *laufende Belege* zeigt, wie viele das sind.

**Ändern geht nur über einen Entwurf.** Die aktive Fassung wird nie
bearbeitet. Den Knopf *Entwurf anlegen* und die Formulare im Editor sieht nur,
wer Workflows konfigurieren darf; alle anderen lesen. Ein Entwurf ist eine vollständige Kopie mit eigenen Stufen — sonst
würde eine Änderung rückwirkend die Belege betreffen, die gerade unterwegs
sind. Es gibt höchstens einen Entwurf je Workflow; wer ihn angelegt hat, steht
dabei.

Der Workflow ist eine verschachtelte Liste aus vier Bausteinen:

| Baustein | Bedeutung |
|---|---|
| **Stufe** | eine Station: sachliche Prüfung, Kontierung, Freigabe |
| **Nacheinander** | was darin steht, läuft der Reihe nach |
| **Gleichzeitig** | was darin steht, läuft parallel; endet, wenn alles fertig ist |
| **Wenn / Sonst** | zwei Zweige, gewählt über eine Bedingung |

Weil die Bausteine ineinander rasten, können die typischen Fehler nicht
entstehen: Es gibt keine Aufspaltung ohne Zusammenführung, keine unerreichbare
Stufe, keine Endlosschleife.

### Baum und Liste

Der Editor zeigt den Workflow zunächst als **Baum**, von oben nach unten in
der Zeit. Jede Stufe ist ein Kasten mit Zuständigkeit, Betragsgrenze und
Frist, darunter die Stempel, die dort gesetzt werden dürfen (mehr als vier
stehen als *+n weitere*). *Nacheinander* ist eine senkrechte Kette ohne
eigenen Rahmen. *Gleichzeitig* ist eine **Gabel** mit der Marke
*gleichzeitig*: Die Zweige stehen nebeneinander und laufen unten wieder
zusammen. *Wenn / Sonst* ist eine **Raute** mit der Bedingung in Worten und
zwei Zweigen *ja* und *sonst*. Pflichtstufen haben den kräftigeren Rand,
freiwillige tragen das Wort *freiwillig*, Systemaktionen sind gestrichelt
und heißen so — an der Farbe allein hängt nichts. Ein breiter Baum wird
nicht geschrumpft, sondern lässt sich im Rahmen verschieben.

Oben rechts über dem Workflow schaltet *Baum · Liste* um; die Wahl steht in
der Adresse (`?ansicht=liste`), nicht im Browser. **Bearbeitet wird in der
Liste.** Der Baum ist zum Lesen da; er zeigt, was die eingerückte Liste nur
andeutet — dass zwei Zweige gleichzeitig laufen, dass eine Bedingung den Weg
teilt.

### Stufen anlegen und ändern

Im Normalfall ist ein Workflow eine Liste von Stufen, und so wird er in der
Liste auch bearbeitet: Jede Stufe ist eine Zeile — Bezeichnung, Art (sachlich,
rechnerisch, Freigabe, Kontierung, Zahlung …), wer zuständig ist
(Objektverantwortliche, eine Rolle, eine Gruppe, ein Spezialgebiet), ab
welchem Betrag sie greift, welche Frist gilt, ob sie Pflicht ist, und
welche **Stempel** dort gesetzt werden dürfen. *Stufe ändern* klappt die
Zeile zum Bearbeiten auf; *Stufe hinzufügen* steht unter der Liste.

Was in der Zeile **nicht** steht, ist ein Ziel. Wohin der Beleg nach dem
Stempel geht, ergibt sich aus der Reihenfolge — hoch und runter verschieben
die Stufe, und die Simulation rechts zeigt sofort die neue Kette. Das ist
der Unterschied zum alten System, in dem jeder Stempel mit einem
Zielmagneten verdrahtet war und eine eingeschobene Stufe dreißig Stempel
umhängte.

Die Auswahl der Rollen, Gruppen, Spezialgebiete und Stempel ist die des
eigenen Hauses. Ein Stempel eines anderen Mandanten wird abgewiesen, auch
wenn jemand seine Kennung kennt — die Prüfung läuft unter der
Zugriffsregel, nicht nur gegen den Fremdschlüssel.

Rechts stehen **Prüfung** und **Simulation**. Die Prüfung meldet, was die
Bauart offen lässt — ein leerer Behälter etwa, oder eine Stufe, die nicht
eingehängt ist. Die Simulation zeigt die Kette für einen gedachten Beleg;
ändert man den Betrag, ändert sich die Kette entsprechend. Beides steht vor
dem Knopf *Fassung aktivieren*, und das ist Absicht: Ein Entwurf mit Fehlern
lässt sich nicht scharfschalten.

Wer aktiviert, wird protokolliert. Eine Änderung am Workflow ist eine
Entscheidung — im Prüfungsfall ist sie die Erklärung dafür, warum ein Beleg
seinen Weg genommen hat.

> Das Recht dazu heißt `prozess_konfigurieren` und hat nicht jeder. Wer
> stempeln darf, darf noch lange nicht den Workflow ändern — das trifft alle.


---

## Notfallzugriff

**Der Fall:** Anna betreut Objekt 42 und fällt zwei Wochen aus. Die
Rechnungen laufen weiter ein, ihre Aufgaben stapeln sich — und niemand sonst
sieht sie. Skonti verfallen, Fristen laufen ab, und es fällt erst auf, wenn
jemand mahnt.

Unter *Notfall* richtet die Geschäftsleitung dafür einen befristeten Zugriff
ein: eine Person, **ein** Objekt, ein Grund, eine Dauer von höchstens
vierzehn Tagen.

### Was er tut — und was nicht

Er erweitert die **Reichweite** vorhandener Rechte auf dieses eine Objekt,
nie ihre Art:

| | |
|---|---|
| Wer stempeln darf | stempelt auch dort |
| Wer nie kontieren durfte | kontiert auch dort nicht |
| Stammdaten, Benutzer, Abläufe | bleiben außen vor |

**Die Rollenvergabe wird nicht angefasst.** Der bequeme Weg wäre, der
Vertretung schnell eine Zuständigkeit für das Objekt einzutragen. Danach
steht in den Stammdaten eine Zuständigkeit, die es nie gab — und sie bleibt
liegen, wenn Anna zurückkommt. Der Notfallzugriff läuft dagegen von selbst
aus.

### Warum ihn jeder sieht

Es gibt **keine Freigabe durch einen Zweiten**. Sie wäre genau dann nicht zu
bekommen, wenn es darauf ankommt — dann nämlich, wenn jemand ausgefallen
ist. An ihrer Stelle steht Sichtbarkeit: Solange ein Zugriff läuft, steht er
als Band über **jeder** Seite, für jeden im Haus, und unter *Notfall* mit
Grund und Frist. Wer selbst unter einem solchen Zugriff arbeitet, wird
ausdrücklich daran erinnert.

Das ist Absicht und keine Nachlässigkeit: Ein Zugriff auf fremde Belege, den
nur der Zugreifende sieht, wäre eine leise Hintertür.

### Der Grund gehört sachlich formuliert

„Vertretung für Objekt 42 während Abwesenheit" genügt. **Keine Angaben zur
Gesundheit** — das Feld liest das ganze Haus, und eine Krankheitsangabe wäre
ein besonders geschütztes Datum an einer Stelle, an der es nichts zu suchen
hat. Der Grund erklärt den Zugriff, nicht die Abwesenheit.

### Beenden

Wer ihn einrichten darf, beendet ihn — und **die betroffene Person selbst**.
Wer früher zurückkommt, soll nicht auf jemanden warten müssen. Sonst endet
er mit Ablauf der Frist, ohne dass jemand aufräumen muss.

Was länger dauert als vierzehn Tage, ist kein Notfall mehr, sondern eine
Zuständigkeit — die gehört in die Stammdaten, wo sie datiert und
nachvollziehbar steht.


## Vertretung

Unter *Vertretung* gibt man seine Aufgaben für eine Zeit an jemand anderen ab —
Urlaub, Krankheit, Projektarbeit. Der Umfang lässt sich einschränken: nur ein
Objekt, nur eine Ordnungsgruppe, nur eine Stufenart.

Drei Punkte, die im Alltag zählen:

**Es wandert die Aufgabe, nicht das Recht.** Wer vertritt, sieht die Belege im
eigenen Postfach — entscheiden darf er nur, was seine eigenen Rollen hergeben.
Vertritt die Buchhaltung die Objektbearbeitung, bekommt sie den Beleg, kann ihn
aber nicht sachlich freigeben; die Aufgabe eskaliert dann regulär. Das wirkt
zunächst unbequem und ist der Grund, warum im November noch feststellbar ist,
wer im März was entscheiden durfte. Die Aufgabenseite sagt der Vertretung je
Stempel, warum er nicht zur Wahl steht. Soll eine Vertretung stempeln können,
trägt man sie als *Vertretung* in die Objektzuständigkeit ein und gibt den
Objektzuständigen das [Stempelrecht](#stempelrechte) — dann wandert es mit
der Zuständigkeit, nicht mit der Vertretung.

**Es wirkt auf neue Aufgaben.** Was bereits zugewiesen ist, bleibt liegen, wo
es liegt. Für den Einzelfall gibt es die Zuweisung von Hand.

**Es gilt eine Stufe weit.** Vertritt A an B und B an C, geht die Aufgabe an B.
Eine Kette wäre schwer zu durchschauen und könnte im Kreis laufen.

Am Stempel bleibt vermerkt, dass eine Vertretung gewirkt hat — sonst stünde
später ein Name im Protokoll, dessen Zuständigkeit sich aus den Stammdaten
nicht erklärt.

Für sich selbst darf jeder eine Vertretung einrichten. Für einen anderen —
etwa bei unerwartetem Ausfall — braucht es das Recht `delegieren`.


---

## Was das System bewusst nicht tut

Diese Punkte wirken wie fehlende Funktionen und sind Entscheidungen.

**Belege werden nie gelöscht.** Ein abgelehnter Beleg bleibt im Status
`abgelehnt` und wird archiviert. Kommt eine korrigierte Rechnung, ist das ein
*neues* Dokument, mit dem alten verkettet. Beide gehören in die Akte, denn
beide hat es gegeben.

**Ordnungsgruppen werden nie gelöscht, nur deaktiviert.** Sobald Belege daran
hängen, wäre eine Löschung ein Loch in der Historie.

**Ein Stempel lässt sich nicht nachträglich ändern.** Die Stempelhistorie ist
eine Kette, in der jeder Eintrag den vorherigen absichert. Das erfüllt
gleichzeitig die Protokollpflicht nach GoBD.

**Mieter bekommen Belege nicht freigegeben, sie sehen sie gerechnet.** Ein
Mieter sieht einen Beleg genau dann, wenn dieser eine umlagefähige
Kontierungszeile hat und der Leistungszeitraum in seine Mietzeit fällt. Eine
manuelle Freigabe würde bei jedem Mieterwechsel Fehler produzieren.

**Vertretung überträgt keine Rechte.** Wer vertritt, bekommt die *Aufgabe*
über die Eskalation — die Rolle bleibt, wo sie war. Temporär verschobene
Rechte machen jede spätere Prüfung unbeantwortbar.

---

## Benachrichtigungen

Zwei Wege, und sie sind bewusst verschieden dosiert.

### Die Zahl neben „Postfächer"

Steht in der Navigation, sobald etwas offen ist — blau, und rot, sobald
etwas über der Frist liegt. Sie ist die wirksamere Hälfte: Die Mail kommt
einmal am Tag, diese Zahl sieht man den ganzen Tag.

Bei null Aufgaben steht dort nichts. Eine Null neben jedem Eintrag wäre
Rauschen, und Rauschen macht die eine Zahl unsichtbar, auf die es ankommt.

Dieselbe Form neben **Fehlerkorb**, immer rot: Was dort liegt, ist
liegengeblieben, und dafür gibt es keine Frist, die noch laufen könnte.

### Eskalation: die Aufgabe wandert, die Rolle bleibt

An einer Stufe lässt sich hinterlegen, nach wie vielen Stunden **über der
Frist** eine offene Aufgabe an welche Person geht (*Abläufe*, Zeile der
Stufe: *Eskalation nach*, *Eskalation an*). Der Worker sieht alle zehn
Minuten nach: Die Aufgabe erscheint dann persönlich bei dieser Person, bleibt
aber auch im Pool der Gruppe oder Rolle stehen. Genau einmal, nie im Kreis,
und mit Protokoll (Zuweisungsereignis mit Grund *Eskalation*).

Rechte wandern nicht mit: Wer die Aufgabe bekommt, darf nur, was seine Rollen
hergeben. Eine Geschäftsleitung, die über die Eskalation eine Kontierung
bekommt, sieht sie — kontieren muss jemand mit dem Recht dafür.

### Die tägliche Sammelmail

Eine Mail am Tag, zur gewünschten Uhrzeit — und **nur, wenn etwas offen
ist**. Einstellbar unten im Postfach; ohne Einstellung ist sie an, um 7 Uhr.

> **Warum keine Mail je Aufgabe.** Die erste Idee, und sie hält zwei Wochen.
> Danach filtert sie jeder in einen Ordner, den niemand öffnet — und dann ist
> auch die eine Mail verloren, die wichtig war. Ein Postfach mit vierzig
> ungelesenen Systemmails ist schlechter als gar keine Benachrichtigung, weil
> es Sicherheit vortäuscht.

**In der Mail stehen keine Belegdaten.** Kein Kreditor, kein Betrag, keine
Rechnungsnummer — nur zwei Zahlen und ein Link hierher.

Das ist Absicht: Ein Postfach ist schlechter geschützt als dieses System. Es
hat keine Berechtigungen, keine Sitzung und kein Zugriffsprotokoll, und es
wird auf Geräten gelesen, über die niemand Auskunft geben kann. Eine
Aufzählung der fälligen Belege wäre eine zweite, schwächere Kopie des
Bestands — und sie entstünde jeden Tag neu.

Die Mail ist ein Anstoß, kein Bericht. Gearbeitet wird im System.

### Wenn keine Mail ankommt

Drei Möglichkeiten, in dieser Reihenfolge:

1. **Nichts offen.** Dann kommt keine — das ist richtig so.
2. **Abgeschaltet.** Steht unten im Postfach.
3. **`DMS_BASIS_URL` fehlt.** Ohne sie weiß der Worker nicht, wohin der Link
   zeigen soll, und schickt deshalb gar nichts; er sagt es beim Start. Eine
   Mail mit einem Link ins Leere kostet den Empfänger zweimal Zeit — beim
   Lesen und beim Nachfragen.

Gesendet wird über das Ausgangsbuch wie jede andere Post: Was nicht hinausging,
steht dort mit Grund.

## Die drei Postfächer

Alle drei sind Sichten auf dieselben Daten, kein eigener Ablageort.

**Persönlich** — was namentlich zugewiesen ist. Der Objektverantwortliche
bekommt die sachliche Prüfung seiner Objekte hierhin.

**Pool: Spezialgebiet und Rolle** — was einer Gruppe oder einer Rolle gehört,
nicht einer Person. Die rechnerische Prüfung liegt bei der Buchhaltung, die
Freigabe bei der Geschäftsleitung; alle, die die Rolle für dieses Objekt
tragen, sehen die Aufgabe. Wer sie übernimmt, sperrt sie für eine Weile.

**Klärung** — persönlich, mit Wiedervorlagedatum. Der Beleg ist geparkt, die
bisherigen Stempel bleiben gültig.

Ein Klick auf einen Beleg öffnet die Aufgabe: Vorschau, Kopfdaten und die
Schaltflächen, die an dieser Stufe **und** mit diesen Rechten möglich sind —
in der Regel zwei oder drei. Es gibt kein Zielfeld: Wohin der Beleg danach
geht, leitet die Engine ab.

Wer an einer Stufe keinen passenden Stempel hat, sieht das ausdrücklich —
mit dem Grund je Stempel, siehe [Stempelrechte](#stempelrechte) — und
die Aufgabe bleibt offen. Das ist kein Fehler, sondern die Antwort auf eine
Konfiguration, in der jemand zwar den Beleg sehen, aber nicht entscheiden darf.


---

## Häufige Fragen

**Die Tests schlagen alle gleichzeitig fehl. Was ist los?**
Fast immer läuft die Datenbank nicht. `npm run db:start`, dann noch einmal.
Wenn die Fehlermeldung `permission denied to set role "dms_app"` lautet, fehlt
die Migration — `npm run db:reset`.

**Nach `git pull` verhält sich das Schema seltsam.**
`npm run db:reset`. Migrationen werden nicht rückwirkend angewendet.

**Ich habe eine Migration geschrieben, sie wird ignoriert.**
Der Dateiname muss `<zeitstempel>_name.sql` lauten, sonst übergeht die
Supabase CLI ihn stillschweigend. Neue Datei am besten mit
`npm run db:new <name>` anlegen.

**Ein Container startet immer wieder neu.**
Wenn es `supabase_vector` ist: der Log-Sammler, unter Windows bekannt,
unkritisch. Datenbank und Tests sind davon nicht betroffen.

**Warum sehe ich als Bearbeiter ein Objekt nicht?**
Die Sicht kommt aus zwei Quellen, die sich ergänzen: der Objektzuständigkeit
und einer Rollenzuweisung. Beide sind datiert — ein abgelaufenes `gueltig_bis`
nimmt die Sicht sofort, aber nur, wenn auch die andere Quelle nicht trägt.
Buchhaltung und Geschäftsleitung tragen keine Zuständigkeit; sie haben eine
Rolle ohne Objektbezug und sehen damit alle Objekte des Mandanten.

**Ein Update auf `stempel_ereignis` läuft durch, ändert aber nichts.**
Das ist beabsichtigt und doppelt abgesichert: Für die Tabelle gibt es keine
Änderungs-Policy, die Anweisung trifft deshalb null Zeilen. Wer die Rechte
umgeht, bekommt zusätzlich einen Fehler aus dem Trigger.

**Wie kommt ein Beleg ins System?**
Derzeit über `dokumentAufnehmen` im Code — Postfächer, Oberfläche und
Mailimport sind noch nicht gebaut. Der aktuelle Ausbaustand steht in
[stand.md](stand.md).

**Ich trage die Aufgabe, sehe aber keinen Stempel.**
Die Aufgabenseite nennt seit dem 27.12.2026 je Stempeltyp den Grund. Drei
sind häufig. Erstens: Ihre Rolle hat das Recht *stempeln* nicht — wer nur
ansehen darf, bleibt Leser, auch als Träger der Aufgabe. Zweitens: Unter
*Stammdaten → Stempelrechte* gibt es für diesen Stempeltyp Zeilen, und keine
nennt Sie — nicht Ihre Rolle für dieses Objekt, nicht Ihre Gruppe, nicht Ihre
Zuständigkeit. Seit der ersten Zeile gilt der Rückfall auf den Träger der
Aufgabe nicht mehr; typisch nach einer Vertretung, denn es wandert die
Aufgabe, nicht das Recht. Drittens: Vier Augen — Sie haben die vorige Stufe
selbst gestempelt. Die Aufgabe bleibt offen und eskaliert am Fälligkeitstag
nach der Regel der Stufe. Wer *Benutzer verwalten* darf, legt eine Zeile an
oder gibt die Rolle; siehe [Stempelrechte](#stempelrechte).

**In der Oberfläche heißt es Workflow, in Datenbank, Tests und manchen Befunden Ablauf oder Prozess. Was gilt?**
Beides meint dasselbe. Umbenannt wurde am 27.12.2026 nur, was ein Mensch in
der Oberfläche liest. `prozessdefinition`, `prozess_konfigurieren`,
Funktions- und Testnamen blieben: Die Testnamen gehen in die freigegebene
Verfahrensdokumentation ein, und jede Änderung hätte eine neue Freigabe
verlangt. Befunde der Workflow-Prüfung, die aus Datenbankfunktionen kommen
(etwa „ist im Ablauf nicht eingehängt"), sagen deshalb weiter Ablauf. Die
Begründung steht in [plan-workflow-aktionen.md](plan-workflow-aktionen.md),
Abschnitt A.1.

**Warum ist die Datenbank auf PostgreSQL 17, das Konzept nennt 16?**
Die Supabase CLI legt 17 an. Für das Schema ist das unkritisch. Sobald die
Zielumgebung feststeht, sollte die Entwicklungsumgebung dazu passen — die
Version steht in `supabase/config.toml`.

**Darf ich echte Belege zum Ausprobieren verwenden?**
Nicht im Repository, auch nicht anonymisiert. Zum lokalen Ausprobieren gibt es
`.ablage/` und `lokale-belege/`; beide sind von der Versionierung
ausgenommen. Testdaten werden erzeugt, siehe `tests/hilfe/pdf-bauen.ts`.

---

## Wo was liegt

| Ort | Inhalt |
|---|---|
| `docs/konzept.md` | Das Gesamtkonzept. Die verbindliche Referenz. |
| `docs/handbuch.md` | Dieses Dokument. |
| `docs/stand.md` | Erzeugte Übersicht des Ist-Zustands. |
| `docs/adr/` | Einzelne Architekturentscheidungen mit Begründung. |
| `docs/messungen.md` | Gemessene Zahlen mit Aufbau und Bedingungen. |
| `supabase/migrations/` | Das Schema, als handgeschriebenes DDL. |
| `supabase/seed.sql` | Synthetische Ausgangsdaten. |
| `src/` | Anwendungscode. |
| `tests/` | Tests gegen eine echte Datenbank. |
| `.claude/agents/` | Rollenbeschreibungen für die KI-Agenten. |
