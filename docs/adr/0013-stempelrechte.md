# ADR 0013: Stempelrechte — eine Tabelle, geschichtet, von der Datenbank geprüft

**Status:** angenommen, 27.12.2026

## Kontext

Am 27.12.2026 gefragt: Wo ist geregelt, wer wo welche Stempel setzen darf,
und wie lässt sich das flexibel vergeben — mit einer Vorgabe, wenn nichts
bestimmt ist, Standardrechten je Rolle, Rechten für Objektverantwortliche,
frei festgelegten Rechten für bestimmte Objekte und Rechten je
Ordnungsgruppe. „Das Stempeln ist fundamental."

### Was heute gilt

Die Regel steht an **einer** Stelle, `dms.moegliche_stempel(lauf, stufe)`.
Aufgabenseite (Knöpfe) und `stempelSetzen` (Prüfung) fragen dieselbe
Funktion. Vier Bedingungen zugleich:

1. Die Stufe bietet den Stempeltyp an (`prozessstufe_stempeltyp`, Workflow-
   Konfiguration).
2. Eine Zeile in `stempel_recht` verbindet den Stempeltyp mit einer **Rolle**
   oder einer **Gruppe**.
3. Über die Rolle: eine gültige Zuweisung in `benutzer_rolle_objekt` auf das
   Objekt des Belegs oder mandantenweit. Über die Gruppe: Mitgliedschaft.
4. Vier Augen (`dms.vier_augen_grund`): Was der Trigger abweisen würde, wird
   nicht angeboten.

Zuständigkeit (`objekt_zustaendigkeit`, Zuständigkeitstyp an der Stufe) und
Vertretung (`delegation`) entscheiden, **wer die Aufgabe bekommt** — nicht,
wer stempeln darf. Rechte wandern dabei nie mit (Konzept 22). Der Träger der
Aufgabe ist keine Bedingung: Wer das Stempelrecht für das Objekt hat, darf
jede offene Stufe stempeln, auch eine fremde Aufgabe (so kommt der
Administrator aus der Belegsuche in jede Stufe).

### Drei Lücken

1. **Keine Oberfläche.** Keine Seite legt ein Stempelrecht an oder nimmt es
   weg; die Zeilen stammen aus Seed und Presets. Konzept 5.3 verlangt eine
   Matrix *Stempeltyp × Rolle/Gruppe*.
2. **Die Datenbank prüft nicht.** Die Policy auf `stempel_ereignis` verlangt
   nur den eigenen Namen und einen sichtbaren Lauf; keiner der fünf Trigger
   fragt `stempel_recht`. Die Grenze ist allein `stempelSetzen`. Das
   widerspricht der Projektregel „die Policies sind die Sicherheitsgrenze";
   Vier Augen, Stempellage und Archivschutz sitzen alle im Trigger.
3. **Zu grob.** Ein Stempelrecht gilt je Rolle für alle Ablagen, Belegarten,
   Ordnungsgruppen und Objekte. „Buchhaltung darf *Freigegeben* nur in der
   Firmenbuchhaltung" ist nicht ausdrückbar — genau die Achse, die
   abgeschlossene Bereiche ([docs/bereiche-und-workflow.md](../bereiche-und-workflow.md),
   Vorschlag 3) brauchen.

Dazu ein totes Recht: `rolle_recht.aktion = 'stempeln'` existiert in allen
vier Seed-Rollen und allen Presets, wird aber von keiner Stempelprüfung
gelesen. Und keine Antwort auf die GoBD-Frage „durfte er im März": Eine
gelöschte `stempel_recht`-Zeile ist weg.

## Entscheidung

**Eine Tabelle, eine Prüffunktion, Trigger als Grenze, Matrix-Oberfläche,
keine Rechte je Benutzer.** Die Antworten des Hauses vom 27.12.2026 sind
eingearbeitet und je Punkt genannt.

### 1. Schichten, die sich ergänzen — in einer Tabelle

`stempel_recht` behält seine Bauart und bekommt optionale Achsen. Jede Zeile
sagt: *dieser Träger* darf *diesen Stempeltyp*, eingegrenzt auf das, was
gesetzt ist; null heißt alle.

| Schicht | Beispiel | Zeile |
|---|---|---|
| Hausstandard je Rolle | „Buchhaltung darf *Kontiert*" | `rolle_id`, sonst nichts (heute) |
| Verfeinerung | „… nur in Ablage X, Belegart Y, Ordnungsgruppe Z" | dazu `ablage_id`, `belegart`, `ordnungsgruppe_id` |
| Funktionsträger | „Der Objektverantwortliche darf *Sachlich richtig*" | `traeger = 'objektzustaendig'` |
| Objektregel | „In Objekt 42 darf die Hausmeistergruppe *Sachlich richtig*" | dazu `objekt_id` |

**Trägerarten** (Spalte `traeger`, Check): `rolle` (mit `rolle_id`), `gruppe`
(mit `gruppe_id`), `objektzustaendig` (gegen `objekt_zustaendigkeit` des
Belegs aufgelöst; `zustaendigkeit_art` = `hauptverantwortlich` |
`vertretung` | null = beide — **Antwort 3: beide sollen möglich sein**),
`spezialgebiet` (gegen `spezialgebiet_zustaendigkeit` des Belegs, Benutzer
oder Gruppe, wie `spezialgebietTraeger` in der Engine). Die beiden
Funktionsträger sind keine Personen in der Tabelle: Wechselt die
Zuständigkeit am Objekt, wandert das Recht mit, ohne dass jemand eine Zeile
anfasst. Das ist der Unterschied zur Vertretung über `delegation`, die
weiter keine Rechte bekommt. Hat das Objekt keinen Zuständigen, ist die
Zeile **wirkungslos** — sie öffnet nichts und löst keinen Rückfall aus (der
greift nur, wenn gar keine Zeile den Stempeltyp nennt).

**Antwort 5 (meine Präferenz, vom Haus übernommen):** Alle Achsen sind in
einer Zeile kombinierbar; die Ordnungsgruppe bekommt keine eigene Tabelle.
Was sie an Funktionsträgern braucht, deckt `spezialgebiet` ab —
`ordnungsgruppe.spezialgebiet_id` verbindet beide schon heute.

Rechte bleiben **additiv**: Jede passende Zeile öffnet, keine schließt. Der
eindeutige Index nimmt alle Achsen auf (`coalesce` auf Null-Kennungen, wie
bei `rolle_recht`); doppelte Zeilen sind ein Fehler, nicht ein zweites
Recht.

### 2. Objektregel: ergänzen, oder mit Schalter ersetzen (Antwort 1)

Objektzeilen **ergänzen** den Hausstandard — wie überall im Rechtemodell.
„Frei festlegen" heißt mehr: Ein Objekt, dessen Rechte das Haus nicht gelten
sollen, trägt `objekt.stempelrechte_eigen = true`. Dann zählen für Belege
dieses Objekts **nur** Zeilen mit seiner `objekt_id`; Hauszeilen (ohne
Objekt) gelten dort nicht. Innerhalb des Objekts bleibt alles additiv.

Der Schalter ist eine **Tatsache am Objekt**, sichtbar auf der Objektseite
und als Marke am Beleg — keine Sitzungsfahne, kein verstecktes Verhalten.
„Warum durfte er das" hat damit eine Antwort in zwei Schritten: Gilt für
das Objekt das Haus oder das Objekt, und welche Zeile hat geöffnet. Ein
Objekt mit Schalter und ohne Zeilen hat für **jeden** Stempeltyp den
Rückfall (Punkt 3) — die Oberfläche warnt davor beim Setzen des Schalters.

### 3. Rückfall: der Träger der Aufgabe (Antwort 2)

Nennt **keine** geltende Zeile den Stempeltyp (im Haus, oder im Objekt bei
gesetztem Schalter), darf ihn setzen, **wer die Aufgabe trägt**: der
zugewiesene Benutzer, ein Mitglied der zugewiesenen Gruppe, ein Inhaber der
zugewiesenen Rolle für das Objekt (`aufgabe_traeger`, dieselbe Auflösung wie
im Postfach). Ein Haus ohne Rechtepflege läuft damit, weil der
Workflow-Editor die Zuständigkeit je Stufe ohnehin verlangt.

Der Preis — Zuständigkeit und Recht fallen zusammen — wird durch zwei Dinge
begrenzt: Der Rückfall gilt **nur, wenn keine Zeile den Stempeltyp nennt**;
die erste Zeile für *Freigegeben* beendet den Rückfall für *Freigegeben*
überall, und das sagt die Matrix beim Anlegen der ersten Zeile. Und die
Vorbedingung aus Punkt 4 gilt auch im Rückfall: Eine Rolle ohne `stempeln`
stempelt nie, auch nicht als Träger.

Die Aufgabenseite zeigt den Rückfall als Wort („Sie dürfen stempeln, weil
Sie die Aufgabe tragen — kein Stempelrecht bestimmt") — der Administrator
soll ihn sehen, bevor er ihn vermisst.

### 4. Das Recht `stempeln` bleibt — als grobe Vorbedingung (Antwort 7)

Zwei Hebel, beide müssen offen sein:

- **grob:** `dms.darf('stempeln', objekt, belegart, ordnungsgruppe)` — die
  Rolle darf überhaupt stempeln, in Reichweite ihrer Objektzuweisung. Das
  ist der Hebel, der den **Notfallzugriff** kennt: Wer im Notfall ein
  fremdes Objekt übernimmt, darf dort stempeln, wenn er es anderswo darf.
  `stempel_recht` kennt den Notfall nicht und muss ihn nicht kennen.
- **fein:** `stempel_recht` — welcher Stempeltyp, wo.

Am sinnvollsten ist das Behalten, weil es den Notfallzugriff mitnimmt, die
Presets und das Konzept das Recht schon kennen und ein Leser (Rolle nur mit
`ansehen`) damit auch im Rückfall nicht stempelt. Streichen hätte beides
in die feine Tabelle gezwungen.

### 5. Eine Prüffunktion, und die Datenbank prüft

`dms.darf_stempeln(lauf_id, stufe_id, stempeltyp_id, benutzer_id) returns
text` — null heißt erlaubt, sonst der Grund als Satz (dieselbe Bauart wie
`dms.vier_augen_grund` und `dms.stempel_lage_pruefen`). Reihenfolge: Stufe
bietet an → `stempeln` grob → Zeilen (Haus oder Objekt nach Schalter) →
Rückfall → Vier Augen. `security definer`, `stable`, weil sie
`objekt_zustaendigkeit`, `benutzer_rolle_objekt` und `delegation` fremder
Benutzer liest.

Gerufen von **drei** Stellen, nie nachgebaut:

- `dms.moegliche_stempel` filtert damit (Knöpfe, Belegweg-Links).
- `stempelSetzen` prüft vorab und wirft `StempelAbgelehnt` mit dem Satz.
- **Neu:** Trigger `aab_stempel_ereignis_recht` (before insert) weist ab, wenn
  der Grund nicht null ist. Die Grenze gilt für die Anwendungsrolle
  `dms_app`, und für sie ohne Ausnahme: kein Ereignis ohne Stempeltyp, kein
  `verfallen`/`uebersprungen`, die Entscheidung ist die des Stempeltyps,
  den Zeitpunkt setzt der Trigger. Systemereignisse schreiben nur Systemwege
  — `security definer`-Funktionen als Eigentümer (`dokument_stornieren`,
  `freigaben_nachpruefen`), Seed, Tests über die Eigentümerverbindung. Der
  erste Entwurf nahm `verfallen`/`uebersprungen` und den fehlenden Typ
  pauschal aus; das Review zeigte, dass ein Mensch damit Freigaben anderer
  ausblenden (Zahlungssperre) und eine Freigabe mit gültigem Hash ohne Recht
  schreiben konnte. Damit ist die Datenbank die Grenze; Oberfläche und
  Anwendung sind Bequemlichkeit, wie überall sonst im Projekt.

### 6. Nachweis über die Zeit (Antwort 6)

`stempel_recht` bekommt `gueltig_von` (Vorgabe `now()`) und `gueltig_bis`.
Zeilen werden **nie gelöscht und nie geändert**, nur beendet (Trigger
`stempel_recht_unveraenderlich`: `delete` abgewiesen, `update` nur, wenn
sich allein `gueltig_bis` von null auf einen Zeitpunkt ändert — die Bauart
von `benutzer_rolle_objekt`). Die Prüffunktion liest nur Zeilen, die zum
Zeitpunkt gelten. Die GoBD-Frage „durfte er im März" ist damit aus den
Daten beantwortbar: `darf_stempeln` bekommt einen optionalen Zeitpunkt, mit
dem Sicherungsprobe und Auswertung jede historische Entscheidung
nachrechnen können.

Bestehende Zeilen bekommen `gueltig_von = '2026-08-28'` (erste Migration) —
sie galten seit es sie gibt.

### 7. Wer pflegt (Antwort 4)

Hauszeilen und Objektzeilen setzt nur, wer `benutzer_verwalten` hat — wie
die bestehende Schreibpolicy auf `stempel_recht` es verlangt. Für
Objektzeilen zusätzlich: die Rollenzuweisung des Pflegenden muss das Objekt
erreichen (`objekt_id` der Zeile in `dms.meine_objekte()` **oder**
mandantenweite Zuweisung). Der Objektverantwortliche pflegt **nicht** selbst
— er gäbe sich die Freigabe der Geschäftsleitung. Den Schalter am Objekt
setzt dieselbe Policy.

### 8. Oberfläche

- **Matrix** unter *Stammdaten → Stempel*: Zeilen = Stempeltypen, Spalten =
  Rollen, Gruppen, „Objektverantwortliche", „Objektvertretung",
  „Spezialgebiet"; Häkchen = Hauszeile. Verfeinerungen (Ablage, Belegart,
  Ordnungsgruppe) als Zusatz am Häkchen, nicht als eigene Spalten — die
  Matrix bleibt lesbar. Konzept 5.3: „Matrix, nicht pro Benutzer."
- **Objektseite**: Schalter „eigene Stempelrechte" mit Warnung und
  dieselbe Matrix für das Objekt.
- **Aufgabenseite**: Warum ein Stempel möglich ist (Zeile oder Rückfall) und
  — für den Träger ohne Recht — warum nicht, mit Eskalationstermin. Heute
  sieht eine Vertretung ohne Recht nur keine Knöpfe.
- **Workflow-Editor** (Antwort 8): Der Baum zeigt je Stufe für ein
  **Probeobjekt** (wie heute der Probebetrag, GET-Parameter), wer dort
  stempeln dürfte — und markiert Stufen, die niemand erreicht, bevor ein
  Beleg dort hängenbleibt. Reine Leseanzeige aus `darf_stempeln` über die
  Benutzer des Hauses; keine Rechteänderung.

## Verworfen

- **Rechte je Benutzer.** Ein Recht an einer Person überlebt ihren
  Rollenwechsel und ist im Prüfungsfall nicht erklärbar (Konzept 5.3, 22).
  Wer eine Person meint, legt eine Gruppe mit einem Mitglied an.
- **Objektachse als Ersatz der Rollenzuweisung.** „Anna darf *Sachlich
  richtig* nur in Objekt 42" steckt in `benutzer_rolle_objekt`; eine zweite
  Objektachse hätte dieselbe Frage an zwei Stellen beantwortet. Die
  Objektzeile meint „in diesem Objekt gilt für diesen Träger", nicht „diese
  Person in diesem Objekt".
- **Rechte wandern mit der Vertretung.** Bleibt bei Konzept 22. Wer
  vertreten will, dass jemand stempeln kann, gibt der Vertretung die Rolle
  oder trägt sie als `vertretung` in `objekt_zustaendigkeit` ein — dann
  greift die Trägerart `objektzustaendig` mit `vertretung`.
- **Eine zweite Tabelle je Ordnungsgruppe oder je Ablage.** Dieselbe Frage
  an zwei Stellen; die Achsen reichen.
- **Rückfall „niemand".** Sicher, aber ein Workflow, der ohne Erklärung
  steht. Rückfall „Administration" hätte den Administrator zum Stempler
  jeder Stufe gemacht.

## Konsequenzen

- **Migration** `stempel_recht`: `traeger`, `zustaendigkeit_art`,
  `ablage_id`, `belegart`, `ordnungsgruppe_id`, `objekt_id`, `gueltig_von`,
  `gueltig_bis`; `objekt.stempelrechte_eigen`; Funktion `dms.darf_stempeln`;
  `dms.moegliche_stempel` auf sie umgestellt; Trigger
  `stempel_ereignis_recht` und `stempel_recht_unveraenderlich`; Schreibpolicy
  um die Objekt-Eingrenzung ergänzt; eindeutiger Index über alle Achsen.
  Bestehende Zeilen: `traeger` aus `rolle_id`/`gruppe_id` abgeleitet.
- **Tests, die die Zusicherungen tragen** (Testnamen gehen in die
  Verfahrensdokumentation): Trigger weist ein Ereignis ohne Recht ab, auch
  mit direktem `insert`; Objektschalter blendet Hauszeilen aus; Rückfall
  gilt nur ohne Zeile; `stempeln` fehlt → kein Stempel, auch als Träger;
  Notfallzugriff stempelt, was er anderswo darf; Objektverantwortlicher
  wechselt → Recht wechselt; beendete Zeile gilt nicht mehr, galt aber zum
  Zeitpunkt; Mandantentest für jede Lesefunktion; `moegliche_stempel` und
  `darf_stempeln` liefern dieselbe Antwort (Test über alle Seed-Stufen).
- **Presets** legen weiter Hauszeilen an (`traeger = 'rolle'`) und bleiben
  idempotent über `where not exists` mit allen Achsen.
- **Engine** unverändert: Zuständigkeit, Vertretung, Eskalation bleiben, wie
  sie sind. `aufgabe_traeger` wird für den Rückfall gelesen, nicht
  geschrieben.
- **Bereiche**: Die Ablage-Achse ist die Grundlage für abgeschlossene
  Bereiche (Vorschlag 3 des Bereichsberichts); der Schalter „abgeschlossen"
  an der Ablage ist ein eigener Schritt und nicht Teil dieses ADR.
- **Nummerierung**: [docs/plan-workflow-aktionen.md](../plan-workflow-aktionen.md)
  hatte 0013 für „Aktionen am Stempel" und 0014 für „Aufträge an den Wirt"
  vorgesehen; beide rücken um eins (0014, 0015). Die Nummern sind
  Schreibreihenfolge, keine Zusage.

## Nachträge aus dem Review der Umsetzung (27.12.2026)

- **Keine Orakel:** `stempel_pruefung`, `darf_als` und `stufe_stempler`
  prüfen den Mandanten des Aufrufers; `traegt_aufgabe` und
  `stempelrecht_oeffnet` sind nur intern aufrufbar.
- **Die Geschichte wird nicht umgeschrieben:** Aus einer Sitzung heraus
  beginnt und endet eine Zeile frühestens jetzt (Trigger); Seed und
  Eigentümer dürfen datieren.
- **Der Objektschalter wird auch beim Anlegen geprüft** — der Spiegel aus dem
  Wirt legt Objekte an, und ein gesetzter Schalter ohne Zeilen wäre der
  Rückfall für alles.
- **Spezialgebiet im Editor:** Das Spezialgebiet steht am Beleg, nicht am
  Objekt; die Simulation kennt keinen Beleg und sagt bei solchen Zeilen
  „hängt am Beleg" statt Namen zu raten.
- **Die Engine leitet einen fehlenden Stempeltyp ab** (Stufe, Entscheidung,
  Recht), statt ohne Typ zu schreiben.

## Offen

- **Performance** von `darf_stempeln` unter Last: je Stempel wenige
  Abfragen, Stempel sind selten. `moegliche_stempel` ruft sie je
  Stempeltyp der Stufe; das sind unter zehn. Messen, nicht annehmen, sobald
  die Funktion steht.
- **Externe Prüfung** (`zustaendigkeit_typ = 'extern'`, Beirat): bleibt ohne
  Träger und ohne Stempelrecht, bis die Beiratsprüfung (Marktabgleich,
  Vorschlag 3) entschieden ist.
- **Historische Prüfung** über `darf_stempeln(…, zeitpunkt)` braucht auch
  historische `benutzer_rolle_objekt`- und `objekt_zustaendigkeit`-Stände;
  beide tragen Gültigkeitsdaten, `gruppe_mitglied` nicht. Ob die
  Gruppenmitgliedschaft ebenfalls datiert wird, entscheidet die erste
  Sicherungsprobe, die danach fragt.
