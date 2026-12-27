# Umsetzungsplan: Workflow statt Abläufe, Aktionen am Stempel, Baumdarstellung

**Stand:** 27.12.2026 · **Status:** Entwurf zur Freigabe (Haltepunkt 1 des Supervisors) · **Verfasser:** dms-architekt

Dieser Plan ändert nichts. Er beschreibt, was gebaut werden soll, in welcher Reihenfolge, durch wen, und was vorher zu entscheiden ist. Freigegeben wird er vom Nutzer, ganz oder in Teilen.

---

> **Nummerierung (27.12.2026):** ADR 0013 ging an die Stempelrechte ([0013-stempelrechte.md](adr/0013-stempelrechte.md)). Das hier als 0013 bezeichnete ADR „Aktionen am Stempel" wird 0014, „Aufträge an den Wirt" wird 0015. Der Text unten ist unverändert.

## 0. Auftrag, Lesart, Lücken im Konzept

### 0.1 Auftrag (wörtlich)

> „Abläufe soll in 'Workflow' umbenannt werden und der Workflow-Agent soll ausgebaut werden, soll z.B. pro Stempel (hier 'Ablegen') auch Aktionen ausgelöst werden können, z.B. eine Email an eine bestimmte Adresse verschicken oder eine Nachricht absetzen oder ein Task in Remas erstellen oder oder. Die Darstellung des Workflows soll baumartig dargestellt werden."

Anlass war der Workflow-Editor `/konfiguration/[id]` für die Dauerakte: „Nacheinander › Ablegen — Freigabe · Objektverantwortliche · Pflicht · Stempel: Abgelegt, Zur Klaerung, Abgelehnt".

### 0.2 Lesart

- **„Workflow-Agent"** lese ich als Workflow-Engine samt Editor (`src/workflow/`, `/konfiguration`), nicht als KI-Agenten. Im Plan kommt keine KI vor; die anbieterneutrale KI-Schnittstelle wird nicht berührt. Falls ein KI-Agent gemeint war: Frage F1.
- **„pro Stempel (hier 'Ablegen')"**: *Ablegen* ist die **Stufe**, *Abgelegt* der **Stempel**. Ich lese den Wunsch als „je Stempel an einer Stufe": An der Stufe *Ablegen* löst der Stempel *Abgelegt* andere Aktionen aus als *Abgelehnt*.
- **„baumartig"**: eine Grafik des Blockbaums neben der bestehenden Liste, keine Zeichenfläche zum Bearbeiten.

### 0.3 Was das Konzept nicht abdeckt

Die folgenden Lücken benenne ich ausdrücklich. Der Plan füllt sie nicht stillschweigend, er schlägt ADRs vor.

1. **Aktionen am Stempel stehen nirgends im Konzept.** §8.1 kennt `systemaktion` nur als **Stufentyp** („Weiterleitung an ein Drittsystem, Mailversand, Export — als konfigurierte Aktion"), also als Station, die der Lauf erreicht. Eine Wirkung, die *eine Entscheidung* nebenbei auslöst, ist neu. Das ist eine tragende Entscheidung, deshalb ADR 0013 (Entwurf in Abschnitt B.9).
2. **Schreiben in den Wirt widerspricht ADR 0012, Punkt 2** („Der Wirt führt die Stammdaten; das DMS schreibt nichts zurück"). ADR 0012 führt „DMS-Aufgaben in der Aufgabenliste des Wirts" ausdrücklich als offene Frage E-5. Ein Task in Remas ist die erste Antwort darauf, und die braucht ein eigenes ADR, bevor Code entsteht (DSGVO-Auflage, Blocker). Entwurf ADR 0014 in Abschnitt B.7.
3. **Eine Aufgabe außerhalb der Stufenfolge kennt das Datenmodell nicht.** §8.3 definiert `aufgabe` als `lauf_id, stufe_id, …` — jede Aufgabe ist eine Station. Eine Kenntnisaufgabe ist keine. Wie sie trotzdem auf `aufgabe` passt, ohne die Engine zu stören, beantwortet Abschnitt B.6; die Antwort gehört in ADR 0013.
4. **§8.8 „Nichts davon ist Code"** gilt für Aktionen nur halb, und das sage ich offen: Eine neue *Instanz* (noch eine Mail an eine andere Adresse) ist Konfiguration. Eine neue *Art* (Teams-Nachricht, Export an ein weiteres System) ist Code, weil jede Art ihre eigene Weißliste, Empfängerprüfung und Ausführung hat. Wer das verspricht, verspricht eine freie Skriptsprache, und die lehnt ADR 0002 (Teil B3) zu Recht ab.
5. **Baumdarstellung gegen ADR 0002** („keine Zeichenfläche"). Kein Widerspruch: Eine **Lesegrafik** ist keine Zeichenfläche, bearbeitet wird weiter in der Liste. Das gehört als Ergänzung in ADR 0002, nicht in ein neues ADR.

### 0.4 Prüfpunkte je Schritt (nicht verhandelbar)

Jeder Schritt unten nennt, welche dieser Punkte er berührt. Code-Reviewer prüft jeden Schritt, bei Personenbezug oder Rechten zusätzlich der DSGVO-Prüfer.

| Kürzel | Prüfpunkt |
|---|---|
| P1 | Strikt je Mandant: jede neue Tabelle mit `mandant_id`, beiden Policies, Mandantentest („ein fremder Mandant sieht nichts") |
| P2 | Stempelereignisse nur anfügen; keine Aktion schreibt in die Hash-Kette |
| P3 | Freigabe-Hash und Kontierungs-Hash unberührt |
| P4 | Eine Workflow-Engine; Dokumenttypen und Aktionen per Konfiguration, keine Sonderpfade je Belegart |
| P5 | KI nur über die anbieterneutrale Schnittstelle (hier nicht berührt — der Reviewer bestätigt, dass das so bleibt) |
| P6 | Nur synthetische Testdaten (erfundene Namen, Adressen `*.example.invalid`, keine echten Remas-Daten) |
| P7 | Nichts verlässt das Haus außerhalb des Ausgangsbuchs bzw. einer gleich gebauten Warteschlange; Senden nur im Worker |
| P8 | Wer den Beleg nicht sieht, sieht auch nichts von ihm (Nebentabellen fragen den Beleg, Muster aus Migration 20261227100000) |

### 0.5 Verbindliche Auflagen aus der DSGVO-Prüfung

Die Prüfung ist erfolgt; ihre Auflagen sind hier übernommen und unten an den Schritten mit ihrem Kürzel vermerkt.

| Kürzel | Auflage |
|---|---|
| **D-0 (Blocker)** | Schreiben nach Remas erst nach eigenem ADR bzw. Nachtrag zu ADR 0012 |
| **D-a** | Zwei Platzhalter-Weißlisten je Empfängerklasse. *Intern* (Objektverantwortliche, Rollenmitglieder): kreditor, rechnungsnummer, betrag, objekt, faellig, empfaenger, heute + Link `/beleg/<id>`. *Extern* (feste Adresse, Kreditor): nur Objektnummer (keine Anschrift), rechnungsnummer, heute; betrag/kreditor/faellig nur an den Kreditor des Belegs selbst. `vorlagePruefen` prüft beim Speichern der Aktion gegen die Weißliste der Empfängerart. Dauerakten-Platzhalter (Titel, Vertragspartner, Gültigkeit) nur intern. **Kein PDF-Anhang** aus Stempelaktionen. Extern hinaus nur über die externe Einsicht (Token, `fluechtig`), intern nur Link `/beleg/<id>` |
| **D-b** | Keine Aktion bei `eingeschraenkt` oder Storno (Prüfung beim Auslösen); Versanddurchgang (Mail und Remas) prüft erneut und setzt auf „zurückgehalten"; eine Einschränkung zieht offene Aufträge zurück (Trigger an `einschraenkung`) |
| **D-c** | Rolle/Gruppe als Empfänger: Schnittmenge „Mitglied" **und** „sieht den Beleg", je Empfänger ausgewertet (wie `dms.ablagen_von`), Übersprungene nur gezählt. Nachrichten als Kenntnisaufgaben auf `aufgabe`, keine eigene Tabelle mit Belegdaten |
| **D-d** | Remas-Task: Titel aus fester Vorlage mit externer Weißliste (Anlass, Stufe, Objektnummer) + Link; Objekt über Spiegel-Abbildung, fehlt sie → Fehlerkorb, kein Auftrag; kein Kreditorname, Betrag, Vertragspartner, Belegtext (Betrag nur auf ausdrückliche Entscheidung). Eigener Schreibschlüssel `DMS_ANBINDUNG_…_SCHREIBEN`, nur Insert auf `tasks`, kein `service_role`, Adress-Allowlist wie `zugang.ts`, geprüft beim Anlegen und im Worker. Verzeichnis: `wirt_auftrag` als neue Tätigkeit „Übermittlung an Hausverwaltungssystem"; `stufen_aktion` mit festen Adressen → Tätigkeit „Workflow-Konfiguration" (nicht `OHNE_PERSONENBEZUG`). Bestehender Befund `ausgang.dokument_id on delete set null` → Frist für `ausgang` und Leeren bei Löschung als Vorbedingung |
| **D-e** | Fehlerkorb und Log nur Fehlerklassen (`nicht_erreichbar`, `abgewiesen_4xx`, `form_abweichend`, `objekt_ohne_abbildung`, `empfaenger_ohne_sicht`), Aktions-ID, HTTP-Status; kein Antworttext, keine Adresse, kein Titel |
| **D-f** | Freie externe Adressen nur aus einer Domain-Allowlist je Mandant (Stammdatum, Schreibrecht `benutzer_verwalten` oder neues Recht `versand_freigeben`), geprüft beim Anlegen und Auslösen; Aktivieren nur mit Simulation, die Empfänger und Platzhalter zeigt; `angelegt_von` festhalten |
| **D-j (juristisch, nicht unsere Entscheidung)** | AV-Vertrag Remas/Lovable/Supabase, Region → `docs/verzeichnis-organisation.md` |

---

## Teil A · Umbenennung „Abläufe" → „Workflow"

### A.1 Entscheidung

**Umbenannt wird die Beschriftung der Oberfläche, nicht das Modell.** Navigation, Seitentitel, Überschriften, Hinweistexte und Meldungen, die ein Mensch liest, sagen „Workflow". Datenbank- und Codebegriffe bleiben: `prozessdefinition`, `prozessstufe`, `prozessknoten`, `dokument_lauf`, `ablaufWaehlen`, `prozess_konfigurieren`, `docs:ablagen`, die Testnamen.

Optionen:

| Option | Konsequenz |
|---|---|
| **A1 — nur Oberfläche (empfohlen)** | Ein Tag Arbeit, kein Migrationsrisiko. Danach heißt es vorne „Workflow", hinten `prozessdefinition`/„Ablauf" — genau so, wie es heute schon vorne „Ablauf" und hinten `prozessdefinition` heißt. |
| A2 — Oberfläche und Code (Funktionsnamen, Kommentare) | Hunderte Stellen, kein fachlicher Gewinn, und jeder offene Zweig kollidiert. |
| A3 — auch Datenbank | Abgelehnt, siehe Begründung. |

**Begründung gegen A2/A3:**

- **Migrationsgeschichte.** Die 69 älteren Migrationen bleiben unverändert (CLAUDE.md); eine Umbenennung von Tabellen erzeugt eine zweite Begriffswelt im selben Schema, und die Grundmigration für RealesOS wird aus dem Zielschema erzeugt.
- **Policies hängen an Signaturen.** `dms.darf()` und die Konfigurationspolicies (Migration 20260909100000) nennen `prozess_konfigurieren`; der Rechtekatalog steht in `rolle_recht`, in Presets und in der Oberfläche.
- **Testnamen sind Zusicherungen der Verfahrensdokumentation.** 58 Stellen in 20 Testdateien tragen „Ablauf". Jede Änderung eines Testnamens ändert den erzeugten Text von `docs/verfahrensdokumentation.md`, dessen Hash freigegeben ist; `inbetriebnahme` meldet dann eine veraltete Fassung, und es braucht eine neue Freigabe — für eine reine Wortwahl.
- **Konzept §8 heißt schon „Workflow-Engine".** Der Code spricht seit jeher von Prozess und Lauf; das Wort „Ablauf" stand nur in der Oberfläche. Die Umbenennung schließt also eine Lücke zwischen Konzept und Oberfläche, sie öffnet keine.

**Sprachregel für die Oberfläche** (Vorschlag, Frage F2): „Workflow" für die Definition (Editor, Navigation, Recht „Workflows ändern"); „Lauf" bleibt für den einzelnen Beleg in einem Workflow („im Workflow" statt „im Ablauf" im Posteingang). „Stufe", „Stempel", „Fassung" bleiben.

### A.2 Fundstellen (vollständig, aus `grep "Abl[aä]uf"` über `src/app` und die Meldungen in `src/`)

**Sichtbare Texte in `src/app` — werden geändert:**

| Datei | Zeile(n) | Heute | Vorschlag |
|---|---|---|---|
| `src/app/lib/darstellung.tsx` | 63 | Navigation „Abläufe" | „Workflows" |
| `src/app/konfiguration/page.tsx` | 85 | Seitentitel „Abläufe" | „Workflows" |
| `src/app/konfiguration/[id]/page.tsx` | 62, 294, 296, 333 | „Ablauf (oben)", Überschrift „Ablauf", „Kein Ablauf hinterlegt.", „der Ablauf ist gültig" | „Workflow (oben)", „Workflow", „Kein Workflow hinterlegt.", „der Workflow ist gültig" |
| `src/app/stammdaten/ablagen/page.tsx` | 88, 89, 103, 144, 154, 158, 172 | „Ablauf", Spalte „Abläufe", „eigener Ablauf", „kein Ablauf", „eigenen Ablauf anlegen" | „Workflow", „Workflows", „eigener Workflow", „kein Workflow", „eigenen Workflow anlegen" |
| `src/app/stammdaten/benutzer/page.tsx` | 63, 272 | Recht „Abläufe ändern", Erläuterung | „Workflows ändern" |
| `src/app/stammdaten/kategorien/page.tsx` | 66, 73, 160, 165, 174–175 | „welchen Ablauf", Link „Ablauf", Knopf „Ablauf festlegen", Feld „Welcher Ablauf gilt", „Recht, Abläufe zu konfigurieren" | entsprechend „Workflow" |
| `src/app/stammdaten/page.tsx` | 440 | „welchen Ablauf sie nimmt" | „welchen Workflow" |
| `src/app/stammdaten/schriftverkehr/page.tsx` | 124, 125 | „im Ablauf Schriftverkehr unter Abläufe" | „im Workflow … unter Workflows" |
| `src/app/stammdaten/stempel/page.tsx` | 112, 278 | Link „Ablauf", „eingehängt wird er im Ablauf" | „Workflow" |
| `src/app/stammdaten/vorlagen/page.tsx` | 214 | „unter dem der Ablauf sie findet" | „der Workflow" |
| `src/app/eingang/page.tsx` | 225 | „Abläufe konfigurieren darf" | „Workflows konfigurieren darf" |
| `src/app/posteingang/page.tsx` | 31, 125, 138, 139 | Status „im Ablauf", „geht sofort in den Ablauf", „im Ablauf und liegt bei…" | „im Workflow" |
| `src/app/auswertung/page.tsx` | 220 | „ab Start des Ablaufs" | „ab Start des Workflows" |
| `src/app/beleg/[id]/page.tsx` | 282, 296 | „Ablauf und Bearbeiter", Zeile `['Ablauf', …]` der Erklärung | „Workflow" |
| `src/app/lib/belegweg.tsx` | 194, 280, 281 | „Kein Ablauf — …", „ohne durch einen Ablauf gegangen", „Für den Ablauf dieses Belegs" | „Workflow" |
| `src/app/lib/aktionen.ts` | 175–177 | Meldungen beim Ablagewechsel („im Ablauf dieser Ablage", „derselbe Ablauf", „der begonnene Ablauf") | „Workflow" |
| `src/app/lib/nachtragsformular.tsx` | 139 | „wechselt den Ablauf" | „wechselt den Workflow" |

**Meldungen aus Modulen außerhalb von `src/app`, die ein Mensch liest — werden mitgeändert:**

| Datei | Zeile | Heute |
|---|---|---|
| `src/workflow/konfiguration.ts` | 44, 498 | „Kein Recht, Abläufe zu konfigurieren", „Der Ablauf ist nicht gültig: …" |
| `src/belege/erklaerung.ts` | 139, 141, 143 | „hat einen eigenen Ablauf…", „benennt diesen Ablauf", „Ablauf für die Belegart…" |
| `src/belege/nachtragen.ts` | 291 | „keinen aktiven Ablauf — erst unter Abläufe anlegen" |
| `src/nebenlauf/index.ts` | 79 | „Zu diesem Beleg läuft kein Ablauf." |
| `src/stammdaten/stempel.ts` | 38, 105 | „wer Abläufe konfigurieren darf", „das Recht, Abläufe zu konfigurieren" |
| `src/stammdaten/quellen.ts` | 201 | „Teil der Ablaufkonfiguration." |
| `src/workflow/engine.ts` | 947 | „keinen aktiven Ablauf" (landet in `belegart_begruendung`, also sichtbar) |

**Bleiben unverändert:** Kommentare (`src/app/belege/page.tsx:5`, `src/app/lib/postfach.ts:474`, `konfig-aktionen.ts:40`, `stammdaten-aktionen.ts:240f.`, Seitenkommentare), Funktionsnamen (`kategorieAblaufAktion`, `ablaufWaehlen`, `ablagenablaeufe`), `src/app/api/beleg/[id]/export/route.ts:9` („Ablaufzeit" ist ein anderes Wort), `src/anmeldung/entra.ts:83` (OIDC-Ablauf), `src/workflow/engine.ts:764` (interner Fehler, kein Nutzertext).

**Bekannte Restinkonsistenz:** Rund zwei Dutzend Zeichenketten in Datenbankfunktionen (u. a. Befundtexte aus `dms.prozessbaum_pruefen`, Migrationen 20260830120000, 20260916100000, 20260922140000) sagen weiter „Ablauf". Sie zu ändern heißt, Funktionen per Migration neu zu schreiben — Risiko ohne Nutzen. Vorschlag: mitziehen, wenn die Funktion ohnehin angefasst wird (Teil B tut das für `prozessbaum_pruefen`). Frage F3.

### A.3 Browsertests, Verfahrensdokumentation, Skripte

- **E2E müssen mit**, weil Selektoren über deutschen Sichttext gehen: `e2e/barrierefreiheit.spec.ts:35` (`['/konfiguration', 'Abläufe']`), `e2e/konfiguration.spec.ts:17, 56, 57` (`navigiere(page, 'Abläufe')`, `heading 'Abläufe'`) und der Testname Z. 54 („Anna sieht die Abläufe …" → „… die Workflows …"), `e2e/posteingang.spec.ts:176` (`/wird aufbereitet|im Ablauf/`). Kommentare in `e2e/konfiguration.spec.ts:2, 8` und `zahlung.spec.ts:5` dürfen bleiben.
- **Regeltests in `tests/`** bleiben unverändert (Begründung oben: Zusicherungen der Verfahrensdoku).
- **Verfahrensdokumentation:** Der Erzeuger liest Testnamen. Der eine geänderte E2E-Testname kann den Text ändern, falls E2E-Namen einfließen — der Umsetzer prüft das mit `npm run verfahrensdoku` und meldet, ob eine neue Freigabe nötig wird. Freigeben ist eine eigene Handlung des Nutzers.
- **Skripte** (`ablagestruktur-erzeugen.mjs`: „kein Ablauf" in der SVG, Beschriftung für Menschen) → mitziehen, dann `npm run docs:ablagen` neu erzeugen. `verzeichnis-daten.mjs` („Ablaufkonfiguration") bleibt bis Teil B, dort wird die Tätigkeit ohnehin neu geordnet.

### A.4 Dokumentation

- **Handbuch** (`docs/handbuch.md`, 69 Stellen „Ablauf"): Im Abschnitt „Die Begriffe" (Z. 244) einmal einführen: „**Workflow** (früher: Ablauf) — die Definition, welche Stufen ein Beleg durchläuft …". Danach durchgängig „Workflow", wo die Oberfläche gemeint ist. Zuständig: `doku-pflege`.
- **CLAUDE.md** nur dort, wo es um die Oberfläche geht (Navigation, Browsertests: „Ablaufeditor mit Systemaktion" → „Workflow-Editor …"). Architekturabsätze über `prozessdefinition` bleiben. Zuständig: `doku-pflege`.
- **Konzept** bleibt unverändert (Sollzustand, §8 heißt bereits „Workflow-Engine").

### A.5 Tests (Zusicherungen)

- E2E „Anna sieht die Workflows, aber keinen Entwurf-Knopf" (umbenannt, sonst gleich).
- E2E Barrierefreiheit `/konfiguration` mit Überschrift „Workflows".
- Kein neuer Regeltest — die Umbenennung ändert kein Verhalten. `npm run docs:check` grün.

### A.6 Schritte, Zuständigkeit, Aufwand

| # | Schritt | Agent | Prüfpunkte |
|---|---|---|---|
| A-1 | Texte laut Tabelle A.2 ändern, E2E-Selektoren nachziehen | `umsetzer` | — |
| A-2 | `npm run e2e` (konfiguration, posteingang, barrierefreiheit), `npm run verfahrensdoku` prüfen | `test-writer` | — |
| A-3 | Review | `code-reviewer` | — |
| A-4 | Handbuch-Begriff, CLAUDE.md-Oberflächenstellen, `docs:ablagen` | `doku-pflege` | — |

**Aufwand: S.** Keine Migration.

---

## Teil B · Aktionen je Stempel an einer Stufe

### B.1 Entscheidungen im Überblick

1. **Eigene Tabelle `stufen_aktion`**, nicht jsonb an `prozessstufe`.
2. **Auslöser ist der Stempeltyp an der Stufe** (`stufe_id` + `stempeltyp_id`), nicht die Entscheidung allein — **Abweichung vom Vorschlag**, Begründung in B.2.
3. **Eine Registrierung der Aktionsarten im Code** (`src/workflow/aktionen/`), über die auch die bestehende Systemaktions-Stufe läuft — **ohne** Datenmigration.
4. **Ausgelöst wird in `stempeln`, unmittelbar nach dem Stempelereignis, in derselben Transaktion.** Eine Aktion legt nur einen Auftrag an (Ausgang, Kenntnisaufgabe, Wirt-Auftrag); nach außen geht erst der Worker. Kein Ereignis in der Hash-Kette.
5. **Ein Protokoll je Auslösung** (`aktion_ausloesung`) mit eindeutigem Schlüssel `(stempel_ereignis_id, aktion_id)` — Idempotenz und Nachweis an einer Stelle.
6. **Nachricht = Kenntnisaufgabe auf `aufgabe` ohne Stufe** (`stufe_id is null`), strukturell aus der Stufenlogik herausgehalten.
7. **Remas-Task erst nach ADR 0014** und Antworten von der Remas-Seite.

### B.2 Datenhaltung: Tabelle statt jsonb

| Option | Konsequenz |
|---|---|
| **B-T — Tabelle `stufen_aktion` (empfohlen)** | Mehrere Aktionen je Stempel mit Reihenfolge; Fremdschlüssel auf die Stufe, damit die Aktion der Fassung folgt; `aktiv` und `angelegt_von` je Aktion (D-f); eigene Policies, eigener Mandantentest, eigene Einordnung im Verzeichnis (D-d); einzeln abschaltbar. Preis: `entwurfKopieren` muss mitkopieren, eine weitere Tabelle in `baumLaden`. |
| B-J — jsonb-Liste an `prozessstufe` | Keine neue Tabelle, Kopieren geschieht von selbst. Aber: Die Aktion hätte keine eigene Kennung — Idempotenz `(ereignis, aktion)` und das Abschalten einer einzelnen Aktion bräuchten Kennungen *im* jsonb, also eine Tabelle in einer Spalte. `angelegt_von` je Aktion wäre ein Feld im jsonb ohne Fremdschlüssel. Und `prozessstufe` steht im Verzeichnis heute unter `OHNE_PERSONENBEZUG` — mit festen Adressen stimmt das nicht mehr. |
| B-S — Aktionen am Stempeltyp (mandantenweit, ohne Stufe) | Abgelehnt. Das ist der Amagno-Fehler in neuer Form: Wissen über den Workflow wandert in den Stempel, und *Abgelegt* löste in jeder Stufe und jeder Fassung dasselbe aus, ohne Versionierung und ohne Simulation. |

**Auslöser: Stempeltyp an der Stufe, nicht Entscheidung.** Vorgeschlagen war `entscheidung` als Schlüssel. Ich empfehle `stempeltyp_id`, aus drei Gründen: Der Nutzer sagt „pro Stempel"; eine Stufe kann zwei Stempel derselben Entscheidung tragen (*Sachlich richtig* und *Sachlich richtig, mit Vorbehalt* — beide `freigabe`), die verschiedene Aktionen brauchen; und Ablehnung und Klärung sind an den Stufen ebenfalls Stempeltypen (*Abgelehnt*, *Zur Klärung*), es geht also nichts verloren. Der Fremdschlüssel geht auf `prozessstufe_stempeltyp (stufe_id, stempeltyp_id)` — eine Aktion für einen Stempel, der an der Stufe gar nicht möglich ist, kann es dann nicht geben. `on delete restrict`: Wer im Entwurf einen Stempel von der Stufe nimmt, an dem Aktionen hängen, bekommt einen Satz („An diesem Stempel hängen zwei Aktionen") statt eines stillen Verlusts. Das verletzt nicht „der Stempel trägt die Entscheidung, nicht das Ziel": Eine Aktion ist eine Nebenwirkung, der Weg des Belegs bleibt Sache der Engine. Einschränkung: Ein `stempeln()` ohne `stempeltypId` löst nichts aus; der Test-Writer prüft, ob es solche Aufrufer gibt (Frage F7).

**Migration B-M1 `…_stufen_aktion.sql`** (Skizze, Spaltennamen deutsch und klein wie im Schema):

```
stufen_aktion
  id              uuid pk
  mandant_id      uuid not null → mandant          -- Trigger: = Mandant der Definition
  stufe_id        uuid not null                     -- (stufe_id, stempeltyp_id) → prozessstufe_stempeltyp
  stempeltyp_id   uuid not null                        on delete restrict
  reihenfolge     integer not null, unique (stufe_id, stempeltyp_id, reihenfolge)
  art             text not null                     -- Werteliste im Code; check gegen die bekannten Arten
  einstellung     jsonb not null                    -- je Art über Weißliste gelesen, nie roh benutzt
  kennung         uuid not null                     -- bleibt beim Kopieren gleich (für „nur einmal je Beleg")
  aktiv           boolean not null default true
  angelegt_von    uuid not null → benutzer
  angelegt_am     timestamptz not null default now()

aktion_ausloesung                                   -- append-only, Nachweis und Idempotenz
  id, mandant_id, dokument_id, lauf_id
  stempel_ereignis_id  → stempel_ereignis
  aktion_id            → stufen_aktion
  ergebnis        text check in ('angelegt','uebersprungen','unterdrueckt','fehler')
  fehlerklasse    text null                         -- nur Klassen (D-e)
  ziel_ausgang_id / ziel_aufgabe_id / ziel_wirt_auftrag_id  null
  uebersprungen   integer not null default 0        -- Empfänger ohne Sicht, nur gezählt (D-c)
  zeitpunkt       timestamptz not null default now()
  unique (stempel_ereignis_id, aktion_id)

versand_domain                                      -- Domain-Allowlist je Mandant (D-f)
  id, mandant_id, domain (klein, ohne @), aktiv, freigegeben_von, freigegeben_am
  unique (mandant_id, domain)
```

**Policies (P1, P8):**

- `stufen_aktion`: Lesen im Mandanten (wie `prozessstufe_lesen`); Schreiben mit `dms.darf_prozess()` **und** nur, wenn die Definition im Status `entwurf` ist — als Trigger, nicht nur in der Anwendung. Einzige Ausnahme in aktiven Fassungen: `aktiv` von `true` auf `false` (Notaus für eine falsch konfigurierte Mail), mit Eintrag in `prozessdefinition_ereignis`. Frage F8.
- `aktion_ausloesung`: Lesen über `exists (select 1 from dokument d where d.id = …)`; Schreiben nur mit `with check` derselben Bedingung plus Mandant — die Engine schreibt in der Sitzung des Stempelnden. Kein `update`, kein `delete` (Trigger).
- `versand_domain`: Lesen im Mandanten, Schreiben mit `dms.darf_benutzer()` oder einem neuen Recht `versand_freigeben` (Frage F12).
- `ausgang`: neuer Status `zurueckgehalten` (Check erweitern), Spalte `ausloesung_id` (null für bisherige Ausgänge).

**Befund am Bestand, beim Planen gefunden:** Die Schreibpolicies auf `prozessstufe`, `prozessknoten` und `prozessstufe_stempeltyp` prüfen den Status der Definition **nicht** (Migration 20260909100000). Dass eine aktive Fassung unveränderlich ist, steht nur in `entwurfPruefen` in der Anwendung; wer `prozess_konfigurieren` hat, kann per SQL an laufenden Fassungen ändern. Für `stufen_aktion` sieht der Plan den Trigger vor; für die drei Bestandstabellen schlage ich denselben Trigger als eigenen kleinen Schritt vor (B-0c), weil eine Aktion an einer Stufe hängt, die sonst weiterhin änderbar wäre. Frage F9.

### B.3 Registrierung der Aktionsarten

Modul `src/workflow/aktionen/`, je Art eine Datei, eine Registrierung in `index.ts`:

```ts
interface Aktionsart<E> {
  art: string                                   // 'email' | 'kenntnis' | 'wirt_aufgabe'
  name: string                                  // für die Oberfläche
  lesen(roh: unknown): E | null                 // jsonb über Weißliste, streng (wie systemaktionLesen)
  pruefen(c: PoolClient, e: E): Promise<Befund[]>   // beim Speichern und in der Workflow-Prüfung
  ausloesen(c: PoolClient, e: E, anlass: Anlass): Promise<Ausloesungsergebnis>  // legt nur Aufträge an
  simulieren(e: E, beispiel: Kontext): Simulationszeile                       // Empfängerklasse, Vorschau
}
```

`Anlass` trägt Kennungen (Beleg, Lauf, Stufe, Stempeltyp, Ereignis), keine Belegwerte; die Werte lädt die Art selbst und nur, was ihre Weißliste erlaubt.

**Neue Art = Code, neue Instanz = Konfiguration.** Eine Art kommt dazu, indem jemand eine Datei mit diesen fünf Funktionen schreibt, sie registriert und die Werteliste `stufen_aktion.art` per Migration erweitert. Eine weitere Mail an eine weitere Adresse ist eine Zeile in `stufen_aktion` über die Oberfläche.

**Die Systemaktions-Stufe läuft über dieselbe Registrierung — ohne Datenmigration.** Empfohlen, weil sonst zwei Mailwege mit zwei Weißlisten nebeneinander bestehen und die Auflage D-a nur für einen gälte. Umsetzung: `systemaktionLesen` wird zur Übersetzung `prozessstufe.systemaktion` (jsonb, unverändert gespeichert) → `{ art: 'email', … }`; `systemaktionAusfuehren` ruft `aktionsarten.email.ausloesen`. Die gespeicherten Stufen bleiben, wie sie sind; laufende Fassungen behalten ihre Struktur. **Was sich dabei ändert, sage ich offen:** Die Weißliste je Empfängerklasse gilt dann auch für bestehende Systemaktionen. Eine Vorlage mit `{{betrag}}` an eine feste Adresse liefert danach einen Strich statt des Betrags. Das ist die Auflage, nicht ein Nebeneffekt — aber es ändert das Verhalten aktiver Fassungen. Die Workflow-Prüfung meldet solche Stufen als Befund, bevor jemand überrascht wird. Der Seed hat keine Systemaktions-Stufen, betroffen sind nur Häuser, die welche angelegt haben. Frage F10.

### B.4 Auslösung in der Engine

**Ort:** In `stempeln` (`src/workflow/engine.ts`, ab Z. 616) unmittelbar nach dem `insert into stempel_ereignis` — das Insert bekommt `returning id` —, **vor** den Zweigen für Ablehnung, Klärung, Rückgabe und Vorrücken. Eine Stelle für alle Entscheidungen; die Zweige kehren früh zurück, ein Aufruf am Ende würde Ablehnung und Rückgabe verfehlen. Alles liegt in einer Transaktion: Scheitert der Stempel (Rückgabe ohne Kommentar wirft), rollt die Aktion mit zurück.

**Ablauf je Stempel:**

1. Aktionen laden: `select … from stufen_aktion where stufe_id = $1 and stempeltyp_id = $2 and aktiv order by reihenfolge` (Indexzugriff, eine Abfrage je Stempel; kein Einfluss auf Öffnen und Blättern).
2. Beleg prüfen: `dokument.eingeschraenkt` oder Status `storniert` → je Aktion eine Zeile `aktion_ausloesung` mit `ergebnis = 'unterdrueckt'`, nichts angelegt (D-b).
3. Je Aktion ein **Savepoint**. Fachlicher Fehler (keine Vorlage, kein Empfänger, keine Objektabbildung, Domain nicht freigegeben) → Rollback auf den Savepoint, Eintrag im Fehlerkorb mit Fehlerklasse und Aktions-ID (D-e), `aktion_ausloesung` mit `ergebnis = 'fehler'`. Der Stempel gilt, der Lauf läuft weiter — dieselbe Regel wie bei der Systemaktion: Ein Workflow hält nie an einer Mail. Unerwartete Fehler werden ebenfalls auf den Savepoint zurückgerollt und als Klasse `intern` gemeldet; Begründung: Eine falsch konfigurierte Aktion darf nicht die Arbeit am Beleg blockieren, und im Fehlerkorb ist sie sichtbar.
4. Erfolg → Auftrag angelegt (`postAnlegen` mit `ausloesung_id`, Kenntnisaufgabe, `wirt_auftrag`), `aktion_ausloesung` mit `ergebnis = 'angelegt'` und Verweis auf das Ziel.

**Kein Ereignis in der Hash-Kette (P2).** Die Kette hält Entscheidungen von Menschen fest; der Nachweis einer Aktion ist ihr Auftrag und die Zeile in `aktion_ausloesung`, die auf das Ereignis zeigt.

**Letzte Stufe:** An *Ablegen* archiviert `vorruecken` den Beleg in derselben Transaktion. Weil die Auslösung vor dem Vorrücken liegt, entstehen die Aufträge noch vor der Archivierung; ein Ausgang oder eine Kenntnisaufgabe verändert den Beleg nicht und fällt nicht unter `archiv_unveraenderlich`. Ein Test hält das fest.

**Verfall, Rückgabe, zweites „Abgelegt":**

- **`verfallen`** schreibt `dms.freigaben_nachpruefen()` direkt in der Datenbank, nicht über `stempeln`. Es löst also **nie** eine Aktion aus — richtig so, ein Verfall ist keine Entscheidung eines Menschen.
- **Rückgabe** ist ein Stempel; hängen an ihm Aktionen, laufen sie (etwa „Kenntnis an die vorige Stufe").
- **Zweite gleiche Entscheidung** nach Verfall oder Rückgabe ist ein **neues** Ereignis. Der Schlüssel `(stempel_ereignis_id, aktion_id)` verhindert nur die doppelte Auslösung desselben Ereignisses (Wiederholung der Transaktion, doppelter Klick). Ob die zweite Freigabe erneut mailt, ist fachlich: „Freigabe erteilt" nach Verfall erneut zu melden ist richtig, „Vertrag abgelegt" an den Hausmeister zweimal nicht. Vorschlag: Einstellung je Aktion `wiederholen: 'je_entscheidung' | 'einmal_je_beleg'`, Vorgabe **`einmal_je_beleg`** (die vorsichtigere: lieber eine Meldung zu wenig als eine Mail mit Belegdaten zu viel). „Einmal" prüft gegen `aktion_ausloesung` über `kennung` (bleibt beim Kopieren der Fassung gleich) und Beleg. Frage F11.

### B.5 Aktionsart 1: E-Mail (`email`)

**Empfängerarten** und ihre Klasse:

| Empfänger | Klasse | Regel |
|---|---|---|
| Objektverantwortliche (`objekt_zustaendigkeit`, hauptverantwortlich, heute gültig) | intern | nur wenn sie den Beleg sieht (D-c) |
| Mitglieder einer Rolle oder Gruppe | intern | je Mitglied: aktiv **und** sieht den Beleg; Übersprungene nur gezählt (D-c); Obergrenze 20 je Aktion, darüber Befund |
| Kreditor des Belegs (`kreditor.email`) | extern | betrag/kreditor/faellig erlaubt, weil es sein eigener Beleg ist (D-a) |
| feste Adresse | extern | Domain muss in `versand_domain` freigegeben sein, beim Anlegen **und** beim Auslösen geprüft (D-f) |

**Je Empfänger ein Ausgang** (`ausgang.empfaenger` ist eine Adresse); in derselben Transaktion wie der Stempel (P7).

**Zwei Weißlisten (D-a)** in `src/postausgang/vorlagen.ts` neben der bestehenden `PLATZHALTER`-Liste:

- `INTERN`: kreditor, rechnungsnummer, betrag, objekt, faellig, empfaenger, heute, link (nur `/beleg/<id>` mit `DMS_BASIS_URL`), stufe, stempel, dazu für Dauerakten titel, vertragspartner, gueltigkeit.
- `EXTERN`: objektnummer, rechnungsnummer, heute, stufe, stempel; an den Kreditor des Belegs zusätzlich kreditor, betrag, faellig.

**Abweichung vom Vorschlag:** Für die Objektnummer schlage ich einen **eigenen Platzhalter `objektnummer`** vor, statt `objekt` je Klasse verschieden zu füllen. Heute heißt `objekt` „Objektnummer — Bezeichnung" (`systemaktion.ts` Z. 94), und die Bezeichnung ist oft die Anschrift. Hieße derselbe Platzhalter intern „mit Anschrift" und extern „ohne", zeigte die Vorschau in der Vorlagenverwaltung etwas anderes als die Mail, und `vorlagePruefen` könnte den Unterschied nicht prüfen. Mit getrennten Namen ist die Prüfung eindeutig: `{{objekt}}` in einer Vorlage für eine externe Aktion ist ein Befund. Ebenso **Namenskonflikt:** `gueltig_bis` gibt es schon (Ende einer Einsichtsgewährung); die Gültigkeit der Dauerakte bekommt deshalb `gueltigkeit`.

**Zweifach durchgesetzt:** `vorlagePruefen(betreff, text, klasse)` weist beim Speichern der Aktion Platzhalter außerhalb der Klasse ab. Weil eine Vorlage später geändert werden kann (sie hängt über ihren Schlüssel an der Aktion), füllt `ausloesen` außerdem **nur** Werte der Klasse — ein nachträglich eingefügter `{{betrag}}` wird zum Strich, nicht zum Betrag. Die Workflow-Prüfung und die Vorlagenseite melden Vorlagen, die eine Aktion einer anderen Klasse benutzt.

**Kein Anhang (D-a).** `postAnlegen` kann `anhang`, und `postSenden` liest ihn ohne Fassung und ohne Schwärzungsprüfung. Die Mail-Art übergibt nie einen Anhang; ein Test hält das fest. Extern hinaus geht ein Beleg nur über die externe Einsicht — das automatische Anlegen einer Einsicht aus einer Aktion ist **nicht** Teil von B1 (wer ist der Gewährende, wie lange gilt sie?), sondern hängt an Frage F13.

**Spannung, die ich nicht verschweige:** CLAUDE.md begründet, warum in der Sammelmail **kein** Beleg steht: „Ein Postfach hat keine RLS, keine Sitzung und kein Protokoll." Die Auflage D-a erlaubt intern Kreditor und Betrag in einer Mail. Das ist eine bewusste Abweichung von diesem Grundsatz. Meine Empfehlung für interne Empfänger ist deshalb die **Kenntnisaufgabe** (B.6) als Normalfall und die interne Mail nur, wo jemand ohne Anmeldung erreicht werden muss. Frage F14.

**Versand und Zurückhalten (D-b):** `dms.ausgang_offen` liefert Ausgänge mit `ausloesung_id` nur, wenn der Beleg weder eingeschränkt noch storniert ist; sonst setzt der Durchgang sie auf `zurueckgehalten`. Ein Trigger an `einschraenkung` (insert) setzt offene Ausgänge und Wirt-Aufträge des Belegs auf `zurueckgehalten`. Ob das auch für Ausgänge ohne Aktion gilt (Zahlungsauftrag, Einsichtslink), ist Frage F15.

### B.6 Aktionsart 2: Nachricht als Kenntnisaufgabe (`kenntnis`)

**Empfehlung:** keine eigene Nachrichtentabelle, sondern eine Aufgabe der Art Kenntnis auf `aufgabe` (D-c). Sie erbt die Sichtpolicy `aufgabe_sicht` (sichtbar nur, wer den Lauf und damit den Beleg sieht, Migration 20261227100000), Postfach, Zähler und Sammelmail — ohne eine Zeile neuen Versandcode und ohne Belegdaten außerhalb des Belegs.

**Die Kernfrage: Passt eine Aufgabe ohne Station in ein Modell, in dem jede Aufgabe eine Station ist?** Heute ist `aufgabe.stufe_id not null` (Migration 20260828100000), und die Engine liest den Stand des Laufs **aus allen Aufgaben des Laufs**. Eine offene Kenntnisaufgabe mit `stufe_id` der stempelnden Stufe würde:

- in `standLaden` die Stufe als offen zählen → `naechsteBlaetter` hält einen parallelen Block für nicht durch, `vorruecken` schließt den Lauf nie;
- in `dms.pflichtstufen_offen` die Pflichtstufe offen halten → **Zahlungssperre**;
- von der Ablehnung (`update aufgabe … where lauf_id = $1 and status in ('offen','in_arbeit')`) mit erledigt und von der Rückgabe mit `entfallen` überschrieben werden;
- die aktuelle Stufe im Cache verfälschen.

Das wäre ein Fehler, der beim Lesen einer einzelnen Datei nicht auffällt. Drei Wege:

| Option | Konsequenz |
|---|---|
| K1 — Fahne `aufgabe.art`, `stufe_id` bleibt gesetzt | Jede der rund 33 Stellen in 14 Dateien, die `aufgabe` lesen (u. a. `engine.ts`, `postfach.ts`, `belegweg.ts`, `erklaerung.ts`, `pflichtstufen_offen`, `eskalation_durchgang`, `aufgaben_zaehler`), muss `art = 'stufe'` filtern. Wer eine vergisst, hängt Läufe auf oder sperrt Zahlungen. Abgelehnt. |
| **K2 — `stufe_id is null` für Kenntnis, Fahne als Prüfbedingung (empfohlen)** | `stufe_id` wird nullable, dazu `art text not null default 'stufe' check (art in ('stufe','kenntnis'))` und `check ((art = 'kenntnis') = (stufe_id is null))`. Alles, was über `join prozessstufe s on s.id = a.stufe_id` läuft, sieht die Kenntnis **von Bauart** nicht: `pflichtstufen_offen` (verbindet über `a.stufe_id = s.id`), `eskalation_durchgang` (innerer Verbund), die Bestimmung der aktuellen Stufe, die Postfachabfrage. Zu ändern bleiben die Stellen, die ohne Verbund über den Lauf gehen: `standLaden`, die beiden Sammel-Updates in Ablehnung und Rückgabe, `vorigeMenschlicheStufe`, `belegweg.ts` — je ein `and a.stufe_id is not null`, jede mit eigenem Test. |
| K3 — eigene Tabelle `kenntnis` | Sauber getrennt, aber eigenes Postfach, eigener Zähler, eigene Sammelmail-Zählung, eigene Policy — ein zweites Aufgabenmodell. Widerspricht D-c („Kenntnisaufgaben auf `aufgabe`"). |

**K2 also.** Weitere Spalten: `ausloesung_id → aktion_ausloesung` (woher kommt sie), `zugewiesen_benutzer` gesetzt (je Empfänger eine Aufgabe, auch bei Rolle — sonst nähme der Erste die Kenntnis für alle; das passt zur Regel „eine Aufgabe hat höchstens einen Träger"). `lauf_id` bleibt Pflicht: Die Kenntnis gehört zum Lauf des Belegs und wird über ihn sichtbar.

**Verhalten:**

- Die Kenntnis hält nichts auf, eskaliert nicht (keine Stufe, also kein `eskalation_nach_stunden`), hat optional eine Frist (`einstellung.frist_stunden`) und zählt im Zähler und in der Sammelmail mit.
- Sie überlebt Abschluss und Archivierung des Laufs: Eine Kenntnis an *Abgelegt* entsteht ja gerade am Ende.
- Erledigt wird sie mit dem Knopf **„Zur Kenntnis genommen"** — nur durch den Träger, kein Stempelereignis (P2: keine Entscheidung, also nicht in die Kette), `erledigt_am` gesetzt.
- Wer den Beleg später nicht mehr sieht (Ablagewechsel, Einschränkung), sieht auch die Kenntnis nicht mehr — die Policy fragt den Beleg.
- **Empfänger mit Sicht (D-c):** Eine neue security-definer-Funktion `dms.empfaenger_mit_sicht(p_dokument uuid, p_kandidaten uuid[]) returns uuid[]` liefert die Teilmenge der Kandidaten, die den Beleg nach derselben Regel wie die Policy auf `dokument` sehen (Objekt **und** Ablage **und** nicht eingeschränkt), nur im Mandanten des Aufrufers und nur, wenn der Aufrufer den Beleg selbst sieht. Damit die Sichtregel nicht ein zweites Mal geschrieben wird, braucht es `dms.objekte_von(p_benutzer)` analog zu `dms.ablagen_von` und eine Umstellung von `dms.meine_objekte()` auf `objekte_von(mein_benutzer())` — dieselbe Bauart wie in Migration 20261227100000. `objekte_von` wird für `dms_app` gesperrt (`revoke`), wie `ablagen_von`. Dieselbe Funktion nutzt die Mail-Art für interne Empfänger.

**Migration B-M2 `…_kenntnisaufgabe.sql`:** `aufgabe.stufe_id drop not null`, `art`, beide Checks, `ausloesung_id`, Index `(zugewiesen_benutzer, status) where art = 'kenntnis'` nur, wenn die Messung ihn verlangt (erst messen); `dms.objekte_von`, `dms.empfaenger_mit_sicht`, Umbau `dms.meine_objekte`. Kommentar in der Migration, warum `null` und nicht Fahne.

### B.7 Aktionsart 3: Task in Remas (`wirt_aufgabe`) und ADR-Entwurf 0014

**Blocker D-0.** Vor Code steht das ADR. Ich empfehle ein **eigenes ADR 0014** statt eines Nachtrags zu 0012: Punkt 2 von 0012 („schreibt nichts zurück") ist eine Entscheidung, kein Detail; ein Nachtrag, der sie umkehrt, macht 0012 unlesbar. 0014 grenzt 0012 eng ein („Stammdaten weiterhin nie; Aufträge ja") und beantwortet E-5 teilweise. 0013 ist für „Aktionen am Stempel" vorgesehen (B.9).

#### Entwurf ADR 0014: Aufträge an den Wirt

**Status:** vorgeschlagen

**Kontext.** ADR 0012 entscheidet: Das DMS spiegelt den Wirt und schreibt nie zurück. Offen blieb E-5, darunter „DMS-Aufgaben in der Aufgabenliste des Wirts". Der Nutzer wünscht am 27.12.2026, dass ein Stempel (Beispiel: *Abgelegt* an der Stufe *Ablegen*) einen Task in Remas anlegen kann. Das ist das erste Schreiben in ein Fremdsystem, und es trägt Daten über die Systemgrenze in eine Anwendung mit eigenem Rechtemodell, eigenem Auftragsverarbeiter (Lovable/Supabase) und eigener Region.

**Entscheidung (Vorschlag).**

1. **Stammdaten bleiben lesend.** Punkt 2 von ADR 0012 gilt unverändert für alles, was gespiegelt wird. Geschrieben werden ausschließlich **Aufträge**: neue Zeilen in einer Tabelle des Wirts, die das DMS danach nie ändert oder löscht.
2. **Eine enge Schnittstelle `Auftragsziel` neben `Stammdatenquelle`**, je Wirt eine Umsetzung in `src/anbindung/<wirt>/auftrag.ts`:
   ```ts
   interface Auftragsziel {
     formPruefen(): Promise<Formbefund[]>                 // erwartete Spalten der Zieltabelle
     aufgabeAnlegen(a: Wirtaufgabe): Promise<Uebergabe>    // idempotent über a.id
   }
   interface Wirtaufgabe { id: string; externerMandant: string; objektExterneId: string; titel: string; link: string }
   ```
   Der Kern kennt keinen Wirt; die Zuordnung Feld für Feld steht in der Datei des Wirts, wie bei `remas/zuordnung.ts`.
3. **Tabelle `wirt_auftrag`**, append-only bis auf Statusübergänge per Trigger:
   ```
   id (uuid, zugleich Idempotenzschlüssel und — wenn der Wirt es zulässt — Kennung des Tasks dort)
   mandant_id, anbindung_id, ausloesung_id (unique), dokument_id (on delete set null)
   art ('aufgabe'), objekt_id, stufe_id, stempeltyp_id      -- nur Kennungen, kein gerenderter Text
   status ('offen','uebergeben','fehlgeschlagen','zurueckgehalten')
   versuche, fehlerklasse, http_status, externe_id, angelegt_am, uebergeben_am
   ```
   Erlaubte Übergänge: offen → übergeben | fehlgeschlagen | zurückgehalten; fehlgeschlagen → offen (nur durch einen Menschen, wie `postWiederholen`). Alle anderen Spalten unveränderlich, kein `delete`. Lesen über den Beleg (P8).
4. **Übergeben wird nur im Worker, nie synchron.** Ein Durchgang `dms.wirt_auftraege_offen()` (security definer, nur ohne Benutzersitzung, wie `anbindungen_faellig`) liefert offene Aufträge; der Titel wird **erst dort** aus einer festen Vorlage gerendert, mit der externen Weißliste: Anlass (Stempelname), Stufe, Objektnummer, dazu der Link `/beleg/<id>` (D-d). Kein Kreditorname, kein Betrag, kein Vertragspartner, kein Belegtext. Vor dem Senden prüft der Durchgang erneut Einschränkung und Storno und setzt sonst `zurueckgehalten` (D-b).
5. **Eigener Schreibschlüssel.** `anbindung.schreib_variable`, Name mit Präfix `DMS_ANBINDUNG_` und Endung `_SCHREIBEN` (von der Datenbank erzwungen), setzen darf ihn nur, wer `benutzer_verwalten` hat (dieselbe Regel wie `jwt_variable`). Der Schlüssel darf in Remas **nur** `insert` auf `tasks` — kein `service_role`. Adresse ist `anbindung.adresse`, geprüft über `zugang.ts` beim Anlegen **und** vor jedem Senden (D-d).
6. **Objekt über den Spiegel.** `objekt.externe_id` mit `sync_quelle = anbindung.quelle`; `tenant_id` aus `anbindung.externer_mandant`. Fehlt die Abbildung, entsteht **kein** Auftrag, sondern ein Fehlerkorbeintrag `objekt_ohne_abbildung` (D-d).
7. **Fehler nur als Klasse** (D-e): `nicht_erreichbar`, `abgewiesen_4xx`, `form_abweichend`, `objekt_ohne_abbildung`, `empfaenger_ohne_sicht`, mit Aktions-ID und HTTP-Status. Kein Antworttext des Wirts, keine Adresse, kein Titel. Keine selbsttätige Wiederholung; ein Zeitablauf nach erfolgreichem Insert wird beim manuellen Wiederholen über die feste `id` erkannt (Konflikt = schon übergeben).
8. **Erst die Form prüfen.** Wie beim Spiegel: Weicht die Zieltabelle von der erwarteten Form ab, wird nichts gesendet, der Auftrag bleibt offen, der Fehlerkorb sagt `form_abweichend`.

**Alternativen.** (a) Kein Schreiben, stattdessen holt Remas offene DMS-Aufgaben über einen Lesezugang — kehrt die Richtung um, aber Remas müsste gebaut werden und der Mandantenschutz läge im Fremdsystem. (b) Edge Function in Remas mit eigenem Geheimnis, die den Task anlegt — engster Zugang, aber Änderung in Remas über Lovable, deren Lebenszyklus ADR 0012 gerade meidet. (c) Direkter Postgres-Zugang mit eigener Rolle — umgeht PostgREST und RLS des Wirts; abgelehnt. (d) Service-Key — abgelehnt (D-d).

**Konsequenzen.** Erste Abhängigkeit des DMS-Betriebs von der Schreibbereitschaft eines Wirts; die Oberfläche des Wirts zeigt danach Tasks, die das DMS angelegt hat, und der nächste Spiegellauf liest sie als `vorgang` mit Präfix `task:` zurück — ob der Beleg dann an diesem Vorgang hängt (`dokument.vorgang_id`), ist Frage F20. Neue Tätigkeit im Verzeichnis „Übermittlung an Hausverwaltungssystem" mit Empfänger Remas (Auftragsverarbeitung, D-j). Für RealesOS gilt dieselbe Schnittstelle, eine Umsetzung entsteht erst auf Anforderung.

#### Was wir über Remas nicht wissen (→ Fragen F16–F20)

- Welche Spalten von `tasks` Pflicht sind (bekannt sind nur die gelesenen: `id, tenant_id, objekt_id, aufgabe, status, created_at, erledigt_am, is_active`); ob es `created_by`, Zuweisung, Frist, Beschreibung oder Link-Feld gibt.
- Welche Werte `status` annimmt und welcher „neu/offen" bedeutet.
- Wie die Insert-Policy auf `tasks` aussieht (`tenant_id = get_user_tenant_id()` setzt ein Benutzer-JWT voraus) und welcher Zugang technisch „nur Insert auf `tasks`" ergibt: technischer Benutzer, eigene Datenbankrolle im JWT, Edge Function.
- Ob `tasks.id` eine vom Aufrufer gesetzte UUID annimmt (dann ist die Idempotenz trivial).
- Ob ein Insert in Remas weitere Wirkungen hat (Trigger, Benachrichtigungen, KI-Klassifizierung).

#### Oberfläche, Tests, Schritte

- Konfiguration: Aktion „Aufgabe im Hausverwaltungssystem" nur sichtbar, wenn eine aktive Anbindung mit Schreibvariable existiert; Anbindungsseite zeigt, **ob** die Schreibvariable gesetzt ist, nie ihren Wert.
- Ausgangsbuch-Ansicht für Wirt-Aufträge (Status, Fehlerklasse, Wiederholen) unter *Anbindung*.
- Tests gegen ein **erfundenes** `Auftragsziel` und gegen einen festgehaltenen Formschnappschuss; kein Test spricht Remas an (P6).

### B.8 Aktionsart „oder oder"

Nach B1–B3 hat die Registrierung drei Arten. Weitere (Teams/Chat per Webhook, Export an ein Archiv, Wiedervorlage setzen) entstehen als Datei in `src/workflow/aktionen/` mit Weißliste, Empfängerprüfung und — wenn etwas das Haus verlässt — eigener Warteschlange nach dem Muster Ausgangsbuch/`wirt_auftrag` (P7). Jede neue Art, die nach außen geht, braucht eine DSGVO-Prüfung und ein Zieleintrag in einer Allowlist. Ehrlich: neue Art = Code und Migration (Werteliste), neue Instanz = Konfiguration.

### B.9 Simulation und Workflow-Prüfung

**Simulation vor dem Aktivieren** (§8.8, D-f): `simulieren` bleibt rein; `fassungSimulieren` liefert zusätzlich je Stufe die Stempel mit ihren Aktionen: Art, Empfängerklasse (intern/extern), Empfänger in Worten („Objektverantwortliche", „Rolle Buchhaltung, 4 Mitglieder — wer den Beleg sieht, wird beim Auslösen bestimmt", „technik@… (Domain freigegeben)"), Wiederholungsregel und eine **Vorschau mit erfundenen Beispielwerten**, gefiltert nach der Weißliste der Klasse — dieselbe Regel wie die Vorlagenvorschau, nie mit echten Belegwerten. „Fassung aktivieren" ist erst möglich, nachdem die Simulation mit Aktionen angezeigt wurde (die Seite zeigt sie immer; ein eigener Bestätigungsschritt ist Frage F21).

**Workflow-Prüfung** (`entwurfPruefung`/`entwurfAktivieren`): Die SQL-Befunde aus `dms.prozessbaum_pruefen` werden um die Befunde der Aktionsarten ergänzt (`aktionsart.pruefen`) — in TypeScript, weil die Weißlisten dort stehen und nicht doppelt in SQL stehen sollen. Befunde:

- Fehler: Vorlage fehlt oder ist inaktiv; Platzhalter außerhalb der Klasse; feste Adresse ohne freigegebene Domain; Rolle/Gruppe leer oder über der Obergrenze; Wirt-Aufgabe ohne aktive Anbindung oder ohne Schreibvariable.
- Warnung: Objekte des Mandanten ohne Spiegel-Abbildung (Wirt-Aufgabe würde für sie scheitern, mit Anzahl); Kreditor-Empfänger bei Belegarten ohne Kreditor (Schriftverkehr, Dauerakte); bestehende Systemaktions-Stufe, deren Vorlage nach der Umstellung Striche liefern würde (B.3).

### B.10 Entwurf ADR 0013: Aktionen am Stempel

**Status:** vorgeschlagen · **Kontext:** Abschnitt 0.3, Punkte 1, 3, 4. **Entscheidung:** B.1 Punkte 1–6 mit den Begründungen aus B.2–B.6. **Alternativen:** jsonb an der Stufe (B-J), Aktionen am Stempeltyp (B-S), Auslöser Entscheidung statt Stempeltyp, Fahne statt `stufe_id is null` (K1), eigene Nachrichtentabelle (K3), Ausführung synchron im Stempel (abgelehnt: ein hängender Mailserver blockierte Stempel). **Konsequenzen:** `aufgabe.stufe_id` wird nullable (Konzept §8.3 weicht ab, das ADR ist der Ort dafür); jede Stelle, die Aufgaben eines Laufs ohne Verbund auf `prozessstufe` liest, muss Kenntnisse ausschließen (Liste in B.6); die Systemaktion läuft über dieselbe Registrierung, ihre Mails folgen der Klassen-Weißliste; neue Aktionsarten sind Code. Ergänzt ADR 0002 um „Nebenwirkungen einer Entscheidung" — der Stempel trägt weiter nur die Entscheidung, nie ein Ziel.

### B.11 Vorbedingung B-0: Ausgangsbuch und Löschung

Vorbedingung aus D-d (bestehender Befund) und D-b, **vor** B1, weil B1 der erste Schritt ist, der in großer Zahl Ausgänge mit Belegwerten erzeugt — **Abweichung vom Vorschlag**, der sie nach B2 einordnete.

- **B-0a Leeren bei Löschung.** Heute `ausgang.dokument_id … on delete set null` (Migration 20260831250000, Z. 63): Nach dem Löschen eines Belegs bleiben Betreff und Text mit Kreditor und Betrag im Ausgangsbuch, und die Löschfunktion (Migration 20260903140000) fasst `ausgang` nicht an. Vorschlag: Der Löschweg setzt `betreff`/`text` der Ausgänge des Belegs auf einen festen Vermerk („Inhalt mit dem Beleg gelöscht") und `empfaenger` auf die Domain, bevor der Beleg geht; das Ausgangsbuch behält, *dass* etwas hinausging. Das braucht eine enge Ausnahme im Unveränderlichkeitsschutz des Ausgangs, als nachprüfbare Tatsache (`dms.loeschung_faellig` des Belegs), nie als Fahne.
- **B-0b Frist für `ausgang`.** Gesendete Ausgänge ohne Aufbewahrungsgrund werden nach einer Frist geleert (Vorschlag: Text nach 90 Tagen, Zeile nach der Aufbewahrungsfrist des Belegs). Welche Frist gilt, ist fachlich-rechtlich: Frage F22.
- **B-0c** Status `zurueckgehalten`, Trigger an `einschraenkung`, erneute Prüfung in `dms.ausgang_offen`, Spalte `ausloesung_id`; dazu der Entwurfsschutz-Trigger für `prozessstufe`/`prozessknoten`/`prozessstufe_stempeltyp` (Befund in B.2, F9).

### B.12 Tests (Testnamen als Zusicherungen)

**Grundmechanik (B1):**
- „eine Aktion am Stempel Abgelehnt legt genau einen Ausgang in derselben Transaktion an"
- „scheitert der Stempel, entsteht auch kein Ausgang"
- „ein Stempel ohne Aktion schreibt keine Auslösung"
- „dasselbe Stempelereignis löst dieselbe Aktion höchstens einmal aus"
- „nach Verfall und erneuter Freigabe löst eine Aktion mit ‚einmal je Beleg' nicht erneut aus"
- „nach Verfall und erneuter Freigabe löst eine Aktion mit ‚je Entscheidung' erneut aus"
- „ein Verfall löst keine Aktion aus"
- „eine Aktion am letzten Stempel entsteht vor der Archivierung und scheitert nicht an den Archivtriggern"
- „eine fehlende Vorlage meldet in den Fehlerkorb, der Stempel gilt und der Lauf rückt vor"
- „der Fehlerkorbeintrag einer Aktion enthält Klasse und Aktions-ID, keine Adresse und keinen Belegwert"
- „eine Aktion schreibt kein Stempelereignis und lässt die Hash-Kette unverändert"
- „Freigabe-Hash und Kontierungs-Hash sind nach einer Aktion unverändert"
- „bei eingeschränktem Beleg wird keine Aktion ausgeführt und die Auslösung als unterdrückt vermerkt"
- „bei storniertem Beleg wird keine Aktion ausgeführt"
- „eine Einschränkung setzt offene Ausgänge des Belegs auf zurückgehalten"
- „der Versanddurchgang hält einen inzwischen eingeschränkten Ausgang zurück, statt ihn zu senden"
- „eine Stempelaktion hängt nie einen Anhang an"
- „ein Platzhalter außerhalb der Klasse wird beim Speichern der Aktion abgewiesen"
- „eine nachträglich geänderte Vorlage füllt extern keinen Betrag ein"
- „objektnummer trägt extern keine Anschrift"
- „eine feste Adresse ohne freigegebene Domain wird beim Anlegen abgewiesen"
- „eine Domain, deren Freigabe zurückgenommen wurde, verhindert das Auslösen"
- „Aktionen einer aktiven Fassung lassen sich nicht ändern, nur abschalten"
- „ein laufender Beleg nimmt die Aktionen seiner Fassung, nicht die des neuen Entwurfs"
- „entwurfKopieren nimmt Aktionen samt Kennung mit"
- „ein Stempel mit Aktionen lässt sich im Entwurf nicht von der Stufe nehmen"
- „die Systemaktions-Stufe legt ihren Ausgang über die Registrierung an" (bestehende Systemaktions-Tests bleiben grün)
- „ohne prozess_konfigurieren lässt sich keine Aktion anlegen" (Policy, Wirkung gezählt über `mussGewirktHaben`)
- „ohne benutzer_verwalten lässt sich keine Domain freigeben"
- Mandant: „ein fremder Mandant sieht keine stufen_aktion", „… keine aktion_ausloesung", „… keine versand_domain"
- Sicht: „wer den Beleg nicht sieht, sieht seine Auslösungen nicht"

**Empfänger (B1/B2):**
- „ein Rollenmitglied ohne Sicht auf den Beleg bekommt keine Mail und wird nur gezählt"
- „empfaenger_mit_sicht stimmt für jeden Seed-Benutzer und jeden Seed-Beleg mit der Policy auf dokument überein"
- „empfaenger_mit_sicht liefert nichts für Kandidaten eines fremden Mandanten"
- „meine_objekte liefert nach dem Umbau dasselbe wie vorher" (Vergleich über alle Seed-Benutzer)

**Kenntnis (B2):**
- „eine offene Kenntnisaufgabe hält den Lauf nicht auf"
- „eine offene Kenntnisaufgabe hält einen parallelen Block nicht auf"
- „pflichtstufen_offen zählt keine Kenntnisaufgabe, die Zahlungssperre bleibt unberührt"
- „eine Ablehnung schließt keine Kenntnisaufgabe"
- „eine Rückgabe lässt Kenntnisaufgaben stehen"
- „die Eskalation erfasst keine Kenntnisaufgabe"
- „eine Kenntnisaufgabe bleibt nach der Archivierung offen und für ihren Träger sichtbar"
- „der Zähler zählt die Kenntnisaufgabe, und das Postfach zeigt sie"
- „eine Kenntnis an eine Rolle entsteht je Mitglied mit Sicht einmal"
- „Zur Kenntnis genommen erledigt nur der Träger und schreibt kein Stempelereignis"
- „eine Aufgabe mit Stufe ohne stufe_id oder eine Kenntnis mit stufe_id wird abgewiesen" (Check)
- „nach einem Ablagewechsel sieht der Träger seine Kenntnis nicht mehr, wenn er den Beleg nicht mehr sieht"

**Remas (B3):**
- „ein Stempel mit Wirt-Aktion legt genau einen wirt_auftrag ohne Text an"
- „ohne Spiegel-Abbildung des Objekts entsteht kein Auftrag, sondern ein Fehlerkorbeintrag objekt_ohne_abbildung"
- „der Titel enthält Anlass, Stufe und Objektnummer und nie Kreditor, Betrag oder Belegtext"
- „ein wirt_auftrag lässt sich nur in erlaubten Statusübergängen ändern und nie löschen"
- „die Übergabe an ein erfundenes Auftragsziel ist bei Wiederholung idempotent"
- „eine abweichende Form der Zieltabelle sendet nichts und meldet form_abweichend"
- „eine Schreibvariable ohne Präfix oder Endung wird abgewiesen"
- „eine Adresse außerhalb der Allowlist wird beim Anlegen und vor dem Senden abgewiesen"
- „ohne benutzer_verwalten lässt sich keine Schreibvariable setzen"
- „ein fremder Mandant sieht keinen wirt_auftrag"
- „ein eingeschränkter Beleg setzt seinen offenen Wirt-Auftrag auf zurückgehalten"

**Vorbedingung (B-0):**
- „beim Löschen eines Belegs werden Betreff und Text seiner Ausgänge geleert"
- „das Leeren eines Ausgangs ist nur bei fälliger Löschung des Belegs möglich"
- „eine aktive Fassung lässt sich auch per SQL nicht ändern" (Entwurfsschutz-Trigger)

**Browser (E2E, je ein ganzer Weg):** „eine Mail-Aktion an einem Stempel anlegen, die Simulation zeigt Empfänger und Vorschau" (`konfiguration.spec`); „eine Kenntnisaufgabe erscheint im Postfach und wird zur Kenntnis genommen" (eigener Beleg je Datei, wie CLAUDE.md verlangt). `SEED_DEFINITIONEN` in `ausfuehrbarkeit`/`vier-augen` bleibt vollständig, wenn der Seed eine Beispielaktion bekommt.

**Verfahrensdokumentation:** Neue Testnamen ändern den erzeugten Text; nach jedem Schritt `npm run verfahrensdoku`, Freigabe durch den Nutzer.

### B.13 Oberfläche

- **Workflow-Editor** (`/konfiguration/[id]`): In der Stufenzeile je Stempel eine Unterzeile „Abgelegt → 2 Aktionen: Mail an Objektverantwortliche, Kenntnis an Rolle Verwaltung"; im aufklappbaren Bereich „Stufe ändern" ein Abschnitt **„Aktionen je Stempel"** mit Formular (Art wählen → art-spezifische Felder als serverseitiges Formular, Vorlage aus Auswahlliste mit Hinweis auf erlaubte Platzhalter der Klasse, Empfängerart, Wiederholungsregel), Liste mit hoch/runter/abschalten. Kein Client-Code nötig; Formularfelder je Art über einen Auswahlschritt (GET-Parameter `art=`), wie die Filter.
- **Prüfung und Simulation** rechts wie heute, um Aktionen erweitert (B.9).
- **Versanddomains** unter *Konfiguration › Vorlagen* oder eigener Seite (Recht laut F12).
- **Postfach:** Kenntnisaufgaben als eigene Gruppe „Zur Kenntnis" mit Knopf; die Postfachabfrage (`ZEILEN_ABFRAGE`, innerer Verbund auf `prozessstufe`) bekommt einen eigenen Zweig statt eines `left join`, damit die bestehende Abfrage und ihr gemessener Plan unverändert bleiben.
- **Ausgangsbuch:** Status „zurückgehalten" mit Erklärung; Anlass zeigt Stufe und Stempel.

### B.14 Schritte, Zuständigkeit, Aufwand

**Wer schreibt Migrationen?** Laut CLAUDE.md schreibt der `umsetzer` keine Migration. Zwei Wege, Frage F4: (a) `umsetzer` mit ausdrücklicher Freigabe je Migration durch den Nutzer, nach Plan-Skizze dieses Dokuments, Review durch `code-reviewer` und bei Personenbezug `dsgvo-pruefer`; (b) die Hauptsitzung schreibt die Migrationen, der `umsetzer` den Code. Ich empfehle (b) für B-M1/B-M2/B-M3 (Policies und security definer sind die Sicherheitsgrenze) und (a) für reine Werteliste-Erweiterungen.

| # | Schritt | Agent | Prüfpunkte | Aufwand |
|---|---|---|---|---|
| B-0 | Ausgang leeren bei Löschung, Frist, `zurueckgehalten`, Einschränkungs-Trigger, Entwurfsschutz (Migration + Code) | Migration laut F4, Code `umsetzer`, Tests `test-writer`, `code-reviewer`, `dsgvo-pruefer` | P1, P7, P8 | M |
| ADR 0013 | Text aus B.10 nach `docs/adr/0013-aktionen-am-stempel.md`, Verzeichnis in `docs/adr/README.md` | `dms-architekt` | — | S |
| B1-a | Migration B-M1 (`stufen_aktion`, `aktion_ausloesung`, `versand_domain`, `ausgang.ausloesung_id`), Verzeichniseinordnung | laut F4 | P1, P8 | M |
| B1-b | `src/workflow/aktionen/` mit Registrierung und Art `email`; Systemaktion umgestellt; Auslösung in `stempeln`; zwei Weißlisten; Prüfung und Simulation | `umsetzer` | P2, P3, P4, P7 | L |
| B1-c | Oberfläche Editor, Versanddomains, Ausgangsbuch | `umsetzer` | — | M |
| B1-d | Tests B.12 (Grundmechanik, Empfänger), E2E | `test-writer` | P6 | M |
| B1-e | Review; DSGVO-Prüfung | `code-reviewer`, `dsgvo-pruefer` | alle | — |
| B2-a | Migration B-M2 (Kenntnis, `objekte_von`, `empfaenger_mit_sicht`) | laut F4 | P1, P8 | M |
| B2-b | Art `kenntnis`, Engine-Stellen aus B.6, Postfach, „Zur Kenntnis genommen" | `umsetzer` | P2, P4 | M |
| B2-c | Tests Kenntnis, Messung Postfach vorher/nachher (CLAUDE.md: messen) | `test-writer` | P6 | S |
| B2-d | Review; DSGVO-Prüfung | `code-reviewer`, `dsgvo-pruefer` | alle | — |
| ADR 0014 | Text aus B.7, nach Antworten F16–F20 und F23 | `dms-architekt` | — | S |
| B3-a | Migration B-M3 (`wirt_auftrag`, `anbindung.schreib_variable`, Trigger) | laut F4 | P1, P8 | M |
| B3-b | `Auftragsziel`, Remas-Umsetzung, Worker-Durchgang, Art `wirt_aufgabe`, Oberfläche | `umsetzer` (Konnektor-Regeln aus CLAUDE.md) | P2, P6, P7 | M–L |
| B3-c | Tests gegen erfundenes Ziel und Formschnappschuss | `test-writer` | P6 | M |
| B3-d | Review; DSGVO-Prüfung | `code-reviewer`, `dsgvo-pruefer` | alle | — |

**Aufwand Teil B gesamt: L** (B-0 M, B1 L, B2 M, B3 M–L, abhängig von der Remas-Seite).

**Performance (Leitplanke):** Je Stempel eine indizierte Abfrage auf `stufen_aktion` und je Aktion einige Inserts; Öffnen, Blättern und Suchen in PDFs werden nicht berührt. Die Postfachabfrage bekommt einen zweiten Zweig für Kenntnisse — vor und nach dem Umbau messen (`docs/messungen.md`), weil der gemessene Plan (2,2 ms) eine Begründung des Schemas ist. `empfaenger_mit_sicht` läuft nur beim Auslösen, nicht beim Lesen.

**Verzeichnis (D-d):** `stufen_aktion` und `versand_domain` → neue Tätigkeit „Workflow-Konfiguration" (feste Adressen, `angelegt_von`, `freigegeben_von`); `aktion_ausloesung` → Belegverarbeitung; `wirt_auftrag` → neue Tätigkeit „Übermittlung an Hausverwaltungssystem". Beim Bestand auffällig und vorgeschlagen: `prozessstufe` steht unter `OHNE_PERSONENBEZUG` („Ablaufkonfiguration"), trägt aber `systemaktion.adresse` und `eskalation_an` (Benutzer) — gleiche Klasse wie `stufen_aktion`, also mit in „Workflow-Konfiguration" (Frage F24).

---

## Teil C · Baumdarstellung

### C.1 Entscheidung

**Eine serverseitige SVG-Grafik des Blockbaums, senkrecht von oben nach unten, als Lesegrafik neben der bestehenden Liste.** Die Liste bleibt die Bedienung (Tastatur, Tablet, zeilenweiser Vergleich — Gründe aus ADR 0002 gelten weiter).

| Option | Konsequenz |
|---|---|
| C1 — strenger Baum (jeder Behälter ein Kasten, Kinder als Fächer darunter) | Bildet die Datenstruktur wörtlich ab. Ein „Nacheinander" mit sechs Stufen wird ein breiter Fächer, und die zeitliche Folge läuft dann waagerecht neben der Ebenenfolge senkrecht — schwer zu lesen; die Breite wächst mit jeder Stufe. |
| **C2 — Fluss-Baum (empfohlen)** | „Nacheinander" ist eine **senkrechte Kette** ohne eigenen Kasten; „Gleichzeitig" eine **Gabel** mit Zweigen nebeneinander und Zusammenführung; „Wenn/Sonst" eine **Raute** mit Bedingungstext und zwei beschrifteten Zweigen („ja" / „sonst") und Zusammenführung. Jeder Block ist ein Teilbaum, man liest von oben nach unten in der Zeit. Breite wächst nur mit Parallelität, nicht mit Länge. |
| C3 — eingerückter Baum mit Verbindungslinien (wie ein Dateibaum) | Billig, aber nur eine schönere Fassung der vorhandenen Liste; Parallelität ist nicht zu sehen. |

**Senkrecht statt waagerecht:** Der Belegweg ist waagerecht, weil er eine kurze Kette mit wenig Text zeigt. Hier tragen Stufenkästen Zuständigkeit, Bedingung, Stempel und Aktionen — mehrere Zeilen —, und die Editorseite ist zweispaltig mit begrenzter Breite. Senkrecht wächst die Grafik in die Richtung, in die eine Seite ohnehin scrollt.

**Abweichung vom Vorschlag:** „Breite aus Blattzahl je Teilbaum" gilt in C1. In C2 ist die Breite eines Nacheinander das **Maximum** seiner Teile und die eines Gleichzeitig oder Wenn/Sonst die **Summe** seiner Zweige plus Abstände. Die Layout-Tests sind entsprechend formuliert.

### C.2 Layout (rein, testbar: `src/workflow/baumlayout.ts`)

Zwei Durchgänge über den geladenen `Knoten`-Baum aus `baum.ts`, keine Datenbank, keine Textmessung im Browser:

1. **Maß (von unten nach oben):**
   - Stufe: Breite `KASTEN_B` (fest, etwa 200), Höhe `KASTEN_H` + Zeilenhöhe × (Anzahl Stempel mit Aktionen, höchstens 4, dann „+n"); Systemaktions-Stufe als eigener Kastenstil.
   - Nacheinander: Breite = max(Kinder), Höhe = Σ Kinder + Abstände.
   - Gleichzeitig: Breite = Σ Kinder + Zweigabstand; Höhe = Gabelkopf + max(Kinder) + Zusammenführung.
   - Wenn/Sonst: wie Gleichzeitig, Kopf ist eine Raute mit Bedingungstext (gekürzt), Zweige beschriftet.
2. **Lage (von oben nach unten):** Kinder einer Gabel nebeneinander in `reihenfolge`, der Block mittig über seinen Zweigen; Kinder einer Kette untereinander, waagerecht mittig im Block. Ergebnis: Liste von Kästen, Linien und Beschriftungen mit absoluten Koordinaten plus `viewBox`.

**Text:** Kürzung über eine geschätzte Zeichenbreite (wie `belegweg.tsx`), Ellipse am Ende; der volle Text steht im `<title>` des Kastens und in der textlichen Zusammenfassung.

**Große Bäume:** Die Grafik wird in natürlicher Größe gezeichnet (`viewBox`, Breite in Pixeln aus dem Layout, `max-width: none`) in einem Rahmen mit `overflow: auto` — lieber waagerecht scrollen als eine Schrift unter 10 px. Probe ist der Seed-Workflow *Schriftverkehr* (Verzweigung `wichtig = true`, darin ein Gleichzeitig-Block mit Kenntnisstufe der GL): Er muss bei 1280 px Seitenbreite ohne Scrollen passen; die Rechnung als Hausstandard ebenso.

### C.3 Komponente (`src/app/lib/workflowbaum.tsx`)

- Serverkomponente, kein Client-Code, kein DOM (die `lib`-Grenze ohne `DOM` bleibt).
- Farben nur über CSS-Token (`style={{ fill: 'var(--farbe-…)' }}`), damit der Dunkelmodus trägt; keine Hexwerte. Stufenkästen `--farbe-akzent-hell`, Behälterlinien `--farbe-linie-stark`, Systemaktion gestrichelt, Bedingung `--farbe-orange`.
- Barrierefreiheit: `role="img"` mit `aria-label` als Zusammenfassung in Sätzen („Workflow mit 5 Stufen. Zuerst Sachliche Prüfung …; danach gleichzeitig …; wenn wichtig, dann …"). Bedeutung nie nur über Farbe: Knotentypen tragen Wörter („gleichzeitig", „wenn … / sonst").
- Je Stufe: Bezeichnung, Zuständigkeit, Kurzangaben (Pflicht/freiwillig, Betragsgrenze), darunter je Stempel eine Zeile „Abgelegt · 2 Aktionen" (bis Teil B ohne Aktionszähler; die Zeile ist im Layout vorgesehen). Symbole als Wort-Kürzel („Mail", „Kenntnis", „Remas"), keine Bildzeichen ohne Text.
- Unter der Grafik bleibt die Liste; die Grafik steht oberhalb unter der Überschrift „Workflow" mit einem Umschalter als GET-Parameter (`ansicht=baum|liste|beides`, Vorgabe `beides`) — Frage F25.

**Später, nicht Teil dieses Plans:** derselbe Baum im Belegweg, mit dem Zustand je Stufe eingefärbt (Quelle: `belegwegLaden`). Erst nach Freigabe von C und einem Blick auf die Bilder.

### C.4 Tests

Einheitstests `tests/baumlayout.test.ts` (rein, ohne Datenbank):
- „keine zwei Kästen überlappen sich"
- „eine Gabel steht waagerecht mittig über ihren Zweigen"
- „die Zweige eines Gleichzeitig stehen in ihrer Reihenfolge von links nach rechts"
- „die Teile eines Nacheinander stehen in ihrer Reihenfolge von oben nach unten"
- „die Breite eines Gleichzeitig ist die Summe seiner Zweige plus Abstände"
- „die Breite eines Nacheinander ist die seines breitesten Teils"
- „ein Wenn/Sonst beschriftet seine Zweige mit ja und sonst und zeigt die Bedingung"
- „die viewBox umschließt alle Kästen und Linien"
- „ein langer Name wird mit Ellipse gekürzt, der volle Text steht im Titel"
- „der Seed-Workflow Schriftverkehr passt in 1280 Pixel Breite"
- „ein leerer Baum ergibt eine leere Grafik ohne Fehler"

Browser: `e2e/barrierefreiheit.spec.ts` um `/konfiguration/<Kennung des Seed-Hausstandards Rechnung>` erweitern (hell und dunkel; die Kennung ist im Seed fest). Die Bestandsaufnahme (`npm run bilder`, Marke `@bilder`) nimmt die Seite in 1280 und 1920 auf — das ist die Sichtprüfung am Haltepunkt.

### C.5 Schritte, Zuständigkeit, Aufwand

| # | Schritt | Agent | Prüfpunkte |
|---|---|---|---|
| C-1 | `baumlayout.ts` mit Tests | `umsetzer`, Tests `test-writer` | P4 |
| C-2 | `workflowbaum.tsx`, Einbau in `/konfiguration/[id]` | `umsetzer` | — |
| C-3 | Barrierefreiheit-E2E, Bilder | `test-writer` | — |
| C-4 | Review | `code-reviewer` | — |
| C-5 | Ergänzung ADR 0002 („Lesegrafik, keine Zeichenfläche"), Handbuch | `dms-architekt`, `doku-pflege` | — |

**Aufwand: M.** Keine Migration.

---

## 4. Gesamtreihenfolge, Aufwand, Haltepunkte

| Reihenfolge | Schritt | Aufwand | Haltepunkt danach |
|---|---|---|---|
| 1 | **A** Umbenennung | S | — |
| 2 | **C** Baumdarstellung (mit leerem Platz für Aktionen) | M | **H2:** Nutzer sieht Bilder von Editor und Baum |
| 3 | **B-0** Ausgang-Löschung, Frist, Zurückhalten, Entwurfsschutz | M | — |
| 4 | **ADR 0013** Aktionen am Stempel | S | **H3:** Freigabe des ADR vor der ersten Migration aus B |
| 5 | **B1** Registrierung + E-Mail + Systemaktion umgestellt | L | **H4:** Review, DSGVO-Prüfung, Verfahrensdoku-Freigabe |
| 6 | **B2** Kenntnisaufgabe | M | **H5:** Review, DSGVO-Prüfung, Messung Postfach |
| 7 | **ADR 0014** Aufträge an den Wirt — nach Antworten der Remas-Seite (F16–F20) und D-j | S | **H6:** Freigabe des ADR (Blocker D-0) |
| 8 | **B3** Task in Remas | M–L | **H7:** Review, DSGVO-Prüfung, Probe gegen eine Remas-Testumgebung durch den Nutzer |

Gegenüber dem Vorschlag verschoben: B-0 vor B1 statt nach B2 (Begründung B.11); ADR 0013 als eigener Haltepunkt vor B1 ergänzt (Aktionen am Stempel sind tragend und nicht im Konzept). A und C sind unabhängig von allen Fragen zu B und können sofort beginnen.

**Gesamtaufwand:** A S + C M + B L ≈ L. B3 ist der unsicherste Teil, weil er von der Remas-Seite abhängt.

---

## 5. Offene Fragen an den Nutzer

**Lesart und Begriffe**
1. **F1** „Workflow-Agent": Ist die Workflow-Engine mit Editor gemeint (so gelesen), oder ein KI-Agent?
2. **F2** Sprachregel: „Workflow" für die Definition, „Lauf" bleibt für den einzelnen Beleg, Recht heißt „Workflows ändern" — einverstanden? Singular „Workflow" oder Plural „Workflows" in der Navigation?
3. **F3** Meldungstexte aus Datenbankfunktionen, die weiter „Ablauf" sagen: hinnehmen und beim nächsten Anfassen mitziehen, oder eigene Migration?

**Zuständigkeit**
4. **F4** Wer schreibt die Migrationen: der `umsetzer` mit ausdrücklicher Freigabe je Migration, oder die Hauptsitzung (empfohlen für Policies und security definer)?

**Aktionen allgemein**
5. **F5** Welche Aktionen braucht das Haus zuerst konkret (Beispiel *Abgelegt* an der Dauerakte: wer soll was erfahren)? Davon hängt ab, ob B1 oder B2 zuerst Nutzen bringt.
6. **F6** Externe Empfänger: nur eine Benachrichtigung mit Objektnummer und Anlass, oder auch Belegdaten (dann nur an den Kreditor des Belegs, D-a)? *(aus der DSGVO-Prüfung)*
7. **F7** Sollen Aktionen auch an Stempeln ohne Stempeltyp möglich sein (falls die Engine solche kennt), oder reicht „je Stempeltyp an der Stufe"?
8. **F8** Darf eine Aktion in einer **aktiven** Fassung abgeschaltet werden (Notaus), oder nur über einen neuen Entwurf?
9. **F9** Den fehlenden Entwurfsschutz auf `prozessstufe`/`prozessknoten`/`prozessstufe_stempeltyp` in der Datenbank mit schließen (B-0c)?
10. **F10** Die bestehende Systemaktions-Stufe auf dieselbe Registrierung umstellen und damit auch ihre Mails der Klassen-Weißliste unterwerfen (ändert das Verhalten aktiver Fassungen, falls ein Haus Beträge an feste Adressen schickt)?
11. **F11** Löst eine zweite gleiche Entscheidung nach Verfall oder Rückgabe die Aktion erneut aus? Vorschlag: einstellbar je Aktion, Vorgabe „einmal je Beleg".

**E-Mail**
12. **F12** Wer gibt externe Domains frei: Administration (`benutzer_verwalten`) oder Geschäftsleitung über ein neues Recht `versand_freigeben`? *(aus der DSGVO-Prüfung)*
13. **F13** Soll eine Aktion für externe Empfänger später eine externe Einsicht mit Token anlegen dürfen (wer ist dann der Gewährende, wie lange gilt sie)?
14. **F14** Interne Mails mit Kreditor und Betrag weichen vom Grundsatz der Sammelmail ab („kein Beleg in einem Postfach"). Soll intern die Kenntnisaufgabe der Normalfall sein und die interne Mail nur ohne Belegwerte (nur Link)?
15. **F15** Gilt „zurückhalten bei Einschränkung" für alle Ausgänge mit Beleg (auch Zahlungsauftrag, Einsichtslink) oder nur für solche aus Aktionen?

**Remas**
16. **F16** Was soll der Remas-Task enthalten — reichen Objekt, Anlass, Link? Soll er jemandem zugewiesen werden oder eine Frist tragen? *(aus der DSGVO-Prüfung)*
17. **F17** Welche Spalten von `tasks` sind Pflicht, welche `status`-Werte gibt es, nimmt `id` eine vom DMS gesetzte UUID an? (Antwort von der Remas-Seite)
18. **F18** Welcher Zugang ergibt in Remas „nur Insert auf `tasks`" — technischer Benutzer, eigene Rolle im JWT, Edge Function? Darf dafür in Remas etwas geändert werden (über Lovable)?
19. **F19** Hat ein Insert in `tasks` Folgen in Remas (Benachrichtigungen, Trigger, KI-Klassifizierung)?
20. **F20** Soll der Beleg nach dem nächsten Spiegellauf am zurückgelesenen Vorgang `task:<id>` hängen (`dokument.vorgang_id`)?
21. **F21** Reicht es, dass die Simulation mit Aktionen auf der Seite steht, oder soll „Fassung aktivieren" eine ausdrückliche Bestätigung der angezeigten Empfänger verlangen?

**Recht und Fristen**
22. **F22** Frist für Ausgangstexte (Vorschlag: Text nach 90 Tagen leeren, Zeile nach der Aufbewahrungsfrist des Belegs)?
23. **F23** AV-Vertrag mit Remas/Lovable/Supabase und Region der Daten — wer klärt das, bis wann? Ohne Antwort kein B3 (D-j).
24. **F24** `prozessstufe` im Verzeichnis aus `OHNE_PERSONENBEZUG` in „Workflow-Konfiguration" umordnen?

**Baum**
25. **F25** Baum und Liste immer beide zeigen, oder umschaltbar? Und später den Baum auch im Belegweg mit Zustand?

---

## 6. Abweichungen von den Vorgaben des Auftraggebers

1. **Auslöser = Stempeltyp an der Stufe** statt Entscheidung (B.2): „pro Stempel" wörtlich, und zwei Stempel derselben Entscheidung bleiben unterscheidbar.
2. **Eigener Platzhalter `objektnummer`** statt `objekt` je Klasse verschieden gefüllt; **`gueltigkeit`** statt eines zweiten `gueltig_bis` (B.5).
3. **Vorbedingung B-0 vor B1**, nicht nach B2 (B.11).
4. **Zwei ADRs** (0013 Aktionen am Stempel, 0014 Aufträge an den Wirt) statt nur eines für Remas; 0014 als eigenes ADR, nicht als Nachtrag zu 0012 (B.7).
5. **Layout C2** (Fluss-Baum): Breite = Summe bei Parallelität, Maximum bei Folge — nicht Blattzahl (C.1).
6. **`aktion_ausloesung`** als zusätzliche Tabelle für Idempotenz und Nachweis — im Vorschlag war Idempotenz je `(stempel_ereignis_id, aktion_id)` genannt, aber kein Ort dafür.
7. **Kenntnis mit `stufe_id is null`** statt eines Aufgabentyps mit gesetzter Stufe (B.6).

## 7. Bestehende Befunde, beim Planen gefunden

- Schreibpolicies auf `prozessstufe`, `prozessknoten`, `prozessstufe_stempeltyp` prüfen den Entwurfsstatus nicht; die Unveränderlichkeit aktiver Fassungen hängt allein an `entwurfPruefen` (B.2, F9).
- `ausgang.dokument_id on delete set null` ohne Leeren von Betreff und Text; die Löschfunktion fasst `ausgang` nicht an (B.11, D-d).
- `prozessstufe` steht im Verzeichnis ohne Personenbezug, trägt aber feste Adressen (`systemaktion`) und Benutzer (`eskalation_an`) (F24).
- Die bestehende Systemaktion füllt `objekt` mit Objektnummer **und** Bezeichnung und schickt Betrag und Kreditor auch an feste Adressen — genau die Klasse, die D-a für Stempelaktionen ausschließt (B.3, F10).
- `postSenden` liest Anhänge ohne `archiv_eintrag.storage_fassung` und ohne Schwärzungsprüfung (`ablage.lesen(schluessel)`); heute nutzt das kein Stempelweg, aber es ist eine Lesestelle des Originals ohne Fassung, wie CLAUDE.md sie verbietet. Nicht Teil dieses Plans; gehört in ein eigenes Ticket.

---

## 8. Antworten des Nutzers (27.12.2026)

| Frage | Antwort | Folge für den Plan |
|---|---|---|
| F1 Workflow-Agent | Die Engine mit Editor, kein KI-Agent. | Lesart bestätigt. |
| F5 Erste Aktion | „Je nach Stempel“ — keine feste Erstaktion, die Konfiguration je Stempel ist das Ziel. | B1 (E-Mail) und B2 (Kenntnisaufgabe) in der geplanten Reihenfolge. |
| F6 Externe Empfänger | Eventuell auch Belegdaten oder eine Belegkopie. | Für den **Kreditor des Belegs** Belegdaten wie heute; eine **Belegkopie** nach außen nur über die externe Einsicht mit Token (F13), nie als Anhang aus einer Stempelaktion — die DSGVO-Auflage D-b bleibt. Feste externe Adressen bekommen weiter nur Objektnummer, Anlass und Datum, es sei denn, sie stehen auf der freigegebenen Domain-Liste **und** die Aktion ist ausdrücklich „mit Belegdaten“ konfiguriert; das ADR 0013 legt das fest. |
| F12 Domain-Freigabe | Administration (`benutzer_verwalten`). | Kein neues Recht. |
| F16–F23 Remas-Task | Administration klärt; **die Funktion kommt später.** | B3 und ADR 0014 zurückgestellt; die Registrierung der Aktionsarten lässt die Art `wirt_aufgabe` offen. |
| F25 Baum und Liste | Umschaltbar. | GET-Parameter `ansicht=baum|liste`; Baum als Lesefassung, Liste zum Bearbeiten. |

Für alle übrigen Fragen gelten die Vorgaben des Plans.
