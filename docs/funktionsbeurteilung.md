# Beurteilung der Anwendung gegen die Anforderungen der Immobilienwirtschaft

Datum: 26.12.2026 · Stand: Commit `906eace` (Zweig `main`) · Art: Beurteilung durch Lesen des Bestands, erstellt vom Agenten `supervisor` mit seinen Fachagenten. Es wurde nichts geändert und kein Testlauf gemacht; das grüne Ergebnis von heute gilt (1168 Tests in 74 Dateien gegen eine Wegwerf-Datenbank; `docs/stand.md` zählt statisch 1158 Fälle).

Stichprobe nach Abgabe: Fünf tragende Befunde wurden gegen den Quelltext nachgeprüft und bestätigt — `fristenLaufenAb` und `bauteilErfassen` haben außerhalb ihres Moduls und der Tests keinen Aufrufer, kein Code legt eine Zeile in `vorgang` an, die Einsichtsrechte `kommentar` und `stempel` kommen nur im Typ vor, und `docs/stand.md` listet bei drei schema-qualifizierten Migrationen `dms` als Tabelle.

Grundlagen: `CLAUDE.md`, `docs/stand.md`, `docs/konzept.md` (§4–§7, §10, §17, §19, §24), `docs/marktabgleich.md`, `docs/adr/0010` und `0011`, die Migrationen unter `supabase/migrations/`, die Module unter `src/` und die Testnamen unter `tests/`. Jede Aussage über die Anwendung ist mit einer Datei, Tabelle oder Funktion belegt. Mit „ohne Aufrufer“ ist gemeint: Eine Suche über `src/` und `scripts/` findet keine Stelle außerhalb des Moduls und der Tests, die die Funktion aufruft.

---

## Teil 1 · Funktionsbaum

- **1 Eingang**
  - 1.1 Upload im Posteingang, eine oder mehrere Dateien; jede Datei in eigener Transaktion: `src/app/lib/posteingang-aktionen.ts`, `src/ingest/aufnehmen.ts` (`dokumentAufnehmen`)
    - Ablegen per Ziehen über das ganze Fenster: `src/app/lib/ablagezone` (Client-Komponente)
    - Eigene Eingänge als Rückmeldung, Filter innerhalb der RLS: `src/belege/liste.ts` (`eigeneEingaenge`)
  - 1.2 Dublettenprüfung über den Inhaltshash, Verkettung `dublette_von`: `src/ingest/dublette.ts`, `dokument_beziehung`
  - 1.3 Eingangsquellen (Stammdatum `eingangsquelle`, `eingang_geholt`): `src/eingang/`
    - Überwachter Ordner: `src/eingang/ordner.ts`
    - Mailpostfach (IMAP), je Anhang ein Beleg; eine Mail ohne verwertbaren Anhang wird als `.eml` aufgenommen: `src/eingang/mail.ts`
    - Passwort nur als Name einer Umgebungsvariablen, die Quelle arbeitet unter den Rechten ihres Einrichters: Migration 20260901170000, `src/app/eingang/page.tsx`
  - 1.4 Stapelscan: `stapel`, `stapel_seite`, `src/stapel/`
    - Trennblatt über Text (`trennung.ts`) oder Barcode (`barcode.ts`, zxing-wasm)
    - Korrekturoberfläche, erst beim Übernehmen entstehen Dokumente: `dms.stapel_gruppieren`, `dms.stapel_trennen`
  - 1.5 Eingangsabschluss: Eingangsstempel und Paginiernummer je Mandant und Jahr: `dms.eingang_abschliessen`, `paginierung`, `paginierung_zaehler`
- **2 Aufbereitung (Worker)**: `src/worker/aufbereitung.ts`, Warteschlange pg-boss in `src/queue.ts`
  - 2.1 Seitentext mit Koordinaten, Textlayer-Prüfung, Seitenbilder als WebP in zwei Größen: `src/ingest/pdf.ts`, `dokument_seite`
  - 2.2 Texterkennung hinter einer Schnittstelle: `src/ocr/` (`ocrmypdf`, `tesseractjs`); das Ergebnis ist ein `pdfa_derivat`
  - 2.3 Freie Stempelflächen und Textkästen je Seite: `src/layer/platzierung.ts`, `dokument_seite.freie_bloecke` und `.textkaesten`
  - 2.4 Erkennung
    - ZUGFeRD/XRechnung eingebettet in ein PDF, Vertrauen 1,0: `src/extraktion/zugferd.ts`
    - Regeln (IBAN mit Prüfziffer, USt-IdNr., Daten, Skonto, Betrag): `src/extraktion/regeln.ts`
    - Modell: ausschließlich Ollama (`src/extraktion/ollama.ts`, `einstellung.ts` kennt nur `'ollama'`)
    - Dauerakte über Regeln: `src/extraktion/dauerakte.ts`
    - Pflichtfelder je Belegart als Stammdatum: `pflichtfeld`, `src/stammdaten/pflichtfeld.ts`
  - 2.5 Belegart aus dem Inhalt; umgestellt wird nur bei Grün: `src/lernen/belegart.ts`, `belegartWechseln`
  - 2.6 Objektzuordnung über gelernte Merkmale, sonst über die Anschrift: `src/lernen/zuordnung.ts`, `merkmale.ts`, `dms.zuordnungstreffer`, `dms.objekte_im_text`
  - 2.7 Kategorie (Ordnungsgruppe) und daraus das Spezialgebiet: `src/lernen/kategorie.ts`, `dms.dokument_spezialgebiet_ableiten`
  - 2.8 Plausibilität mit den Befunden `dublette`, `iban_unbekannt`, `iban_unbestaetigt`, `iban_gesperrt`, `kreditor_unbekannt`, `pflichtangaben_ust`, `betragsprobe`, `vertragstoleranz`: `src/pruefung/plausibilitaet.ts`, `plausibilitaet_befund`
  - 2.9 Mahnung wird gegen die Ursprungsrechnung abgeglichen (`mahnung_zu`): `src/pruefung/mahnung.ts`
  - 2.10 Kreditorvorschlag, nie Anlage durch das Modell: `kreditor_vorschlag`, `src/stammdaten/kreditor-vorschlag.ts`
  - 2.11 Fehlerkorb mit den Ausgängen wiederholt, manuell oder verworfen; Hänger werden erkannt: `verarbeitungsfehler`, `src/fehlerkorb/`, `dms.aufbereitung_haengt`
- **3 Workflow**: `src/workflow/`
  - 3.1 Ablauf als Blockbaum (`nacheinander`, `gleichzeitig`, `verzweigung`, `stufe`): `prozessknoten`, `baum.ts`
  - 3.2 Bedingungen über eine Weißliste (Brutto, Netto, Wirtschaftsjahr, Belegart, Ordnungsgruppe, Spezialgebiet, Objektnummer, **Verwaltungsart**, Kreditor, Zahlungsart, umlagefähige Zeile, wichtig): `bedingung.ts` (`FELDER`)
  - 3.3 Versionierte Fassungen mit Entwurf, Simulation und Aktivierung: `prozessdefinition_ereignis`, `konfiguration.ts`, `/konfiguration`
  - 3.4 Wahl des Ablaufs nach Ablage, dann Belegart, dann Kategorie: `ablaufWaehlen` in `engine.ts`
  - 3.5 Stempeln: Ereignis mit Hash-Kette, Lage auf der Seite, Vier-Augen-Prüfung: `stempel_ereignis`, `dms.stempel_kette`, `dms.vier_augen_pruefen`, ADR 0008/0009
  - 3.6 Freigabe-Hash: Bricht er, verfallen die Freigaben: `dms.freigabe_hash`, `dms.freigaben_nachpruefen`
  - 3.7 Klärung mit Pflichtkommentar und Wiedervorlage; heraus geht es mit dem nächsten Stempel: `klaerung`, Migration 20260927110000
  - 3.8 Zuständigkeit nach Benutzer, Gruppe, Rolle, Spezialgebiet, Objekt oder `ermittelt`; `extern` bleibt ohne Träger (OFFEN in `engine.ts:105` und `:234`)
  - 3.9 Vertretung (die Aufgabe wandert, Rechte nicht): `delegation`, `vertretung.ts`
  - 3.10 Eskalation, auch an eine Rolle: `dms.eskalation_durchgang`, `eskalation.ts`
  - 3.11 Systemaktion: Mail über Vorlage, ohne Ereignis in der Kette: `systemaktion.ts`
  - 3.12 Wartecontainer (Erstattung, Versicherungszahlung, Gewährleistungsantwort) mit Pflicht-Wiedervorlage: `wartecontainer`, `src/nebenlauf/`, `/warten`
  - 3.13 Fälligkeit einer Stufe aus der Frist oder dem Zahlungsziel: `prozessstufe.faellig_aus`
- **4 Postfächer und Arbeitsplatz**
  - 4.1 Postfach persönlich, Gruppe, Rolle, Spezialgebiet, Klärung: `src/app/lib/postfach.ts`, `/postfach`
  - 4.2 Arbeitsplatz als Layout mit Liste, Beleg und Entscheidung; Pfeiltasten: `src/app/arbeitsplatz/`
  - 4.3 Aufgaben ohne Träger sind sichtbar, mit dem Formular *Angaben nachtragen*, das zugleich lernt: `src/belege/nachtragen.ts`
  - 4.4 Kontierungsmaske mit Split, Summenzwang, § 35a, Rest verteilen und einem Vorschlag aus dem Lernspeicher: `src/kontierung/`, `kontierung`, `kontierung_35a`, `kontierungs_muster`
  - 4.5 Zahlungsübergabe über Dateiexport, externen Weg oder Mail (scan2bank); Lastschrift, Eigenanteil und Teilbetrag: `src/zahlung/`, `zahlung`, `zahlungsweg`
  - 4.6 Zähler und Sammelmail: `dms.aufgaben_zaehler`, `src/benachrichtigung/`
- **5 Belegsuche und Belegansicht**
  - 5.1 Suche über Felder und Volltext mit Rang, als `security definer` gebaut: `src/belege/liste.ts`, `dms.suchtreffer`
  - 5.2 Gespeicherte Suchen: `gespeicherte_suche`
  - 5.3 Belegweg als SVG und senkrecht als Link in die stempelbare Stufe: `src/belege/belegweg.ts`, `src/app/lib/belegweg.tsx`
  - 5.4 Belegansicht mit Miniaturen, Zoom und Suche im Beleg: `belegbetrachter.tsx`
  - 5.5 Layer (Stempel, Notiz, Hervorhebung, Schwärzung), nur ausblenden: `dokument_layer`, `src/layer/`
  - 5.6 Rechnungsdaten mit Herkunft je Feld: `src/belege/rechnungsdaten.ts`
  - 5.7 „Warum ist der Beleg hier“: `src/belege/erklaerung.ts`
  - 5.8 Gewährleistungshinweis am Beleg: `gewaehrleistungOffen` in `src/app/beleg/[id]/page.tsx`
  - 5.9 Export in vier Varianten; bei Schwärzung aus Bildern: `src/export/`
- **6 Ablagen und Belegarten**
  - 6.1 Belegarten `rechnung`, `gutschrift`, `mahnung`, `kundenrechnung`, `schriftverkehr`, `dauerakte`, `sonstiges`: `src/belegarten.ts`
  - 6.2 Ablagen als Stammdatum (LR, SV, KR, DA im Seed), Rechte je Ablage nur für `ansehen` und `bearbeiten`, Ablagewechsel auch nach der Archivierung: `ablage`, `src/stammdaten/ablagen.ts`, `src/belege/ablage.ts`
  - 6.3 Schriftverkehr: Fakten mit Richtung, Korrespondent, Betreff, `frist_am` und Aktenzeichen; Verteilung nach Rangfolge; Wichtig-Marke zur GL: `schriftverkehr_fakten`, `schriftverkehr_regel`, `src/schriftverkehr/`
  - 6.4 Kundenrechnung: Kunde als Person, Stufe Zahlungseingang zum Zahlungsziel, Stempel *Bezahlt* und *Gemahnt*: Migration 20261009100000
  - 6.5 Dauerakte: Titel, Gültigkeit, Vertragspartner, Bauteil; einstufig *Abgelegt*; die Frist beginnt mit dem Ende der Gültigkeit: `dauerakte_fakten`, `src/belege/dauerakte.ts`, ADR 0011
  - 6.6 Belegmerkmal „Dauerakte“ an anderen Belegen: `belegmerkmal`, `dokument_merkmal`
- **7 Stammdaten und Rechte**
  - 7.1 Pflege in der Oberfläche: Objekt, Kreditor mit Bankverbindung (IBAN-Bestätigung), Konto, Zahlungsweg, Ordnungsgruppe, Aufbewahrungsfrist, Benutzer, Rollen, Zuständigkeit: `src/stammdaten/index.ts`, `/stammdaten`
  - 7.2 Weitere Pflegeseiten: Ablagen, Kategorien, Paginierung, Pflichtfelder, Schriftverkehrsregeln, Stempel-Designer, Vorlagen
  - 7.3 **Ohne Pflege in der Oberfläche und ohne Sync**: `einheit`, `person`, `person_bezug`, `vertrag`, `umlageschluessel`, `vorgang`, `bauteil` (`bauteilErfassen` in `src/nebenlauf/index.ts:219` hat keinen Aufrufer)
  - 7.4 Rechte: additiv, Lesen und Schreiben getrennt (`dms.darf`, `dms.darf_stammdaten`, `dms.darf_benutzer`, `dms.darf_prozess`), Stempelrechte, Notfallzugriff (`notfallzugriff`), Presets WEG/Miet/SE (`src/stammdaten/presets.ts`)
  - 7.5 Anmeldung über Entra ID, Sitzung in Postgres: `src/anmeldung/`, ADR 0004
- **8 Archiv und GoBD**
  - 8.1 Archivieren nach der letzten Freigabe; der Beleg ist danach fest (Trigger); Storno und Neuerfassung über `ersetzt`: `src/archiv/index.ts`, `archiv_eintrag`
  - 8.2 Aufbewahrungsfrist ab Jahresende, als Stammdatum: `aufbewahrungsfrist`, `dms.aufbewahrung_bis`
  - 8.3 Objektsperre auf die Fassung, mit Verlängerung: `src/archiv/objektsperre.ts`, ADR 0006
  - 8.4 Verfahrensdokumentation wird erzeugt und freigegeben: `src/verfahrensdoku/`, `verfahrensdokumentation`
  - 8.5 Prüfung der Hash-Kette: `dms.kette_pruefen`
- **9 Datenschutz und Löschen**
  - 9.1 Einschränkung statt Löschung: `einschraenkung`, `dokument.eingeschraenkt` in der SELECT-Policy
  - 9.2 Löschen nach Fristablauf oder auf Anspruch, je Beleg; Protokoll ohne Personenbezug; Dateien werden abgeräumt: `src/archiv/loeschen.ts`, `loeschung`, `/archiv`
  - 9.3 Verzeichnis von Verarbeitungstätigkeiten mit Vollständigkeitsprüfung: `scripts/verzeichnis-erzeugen.mjs`
- **10 Ausgang und Benachrichtigung**
  - 10.1 Ausgangsbuch, Vorlagen mit Weißliste, flüchtige Texte: `src/postausgang/`, `ausgang`, `vorlage` (Grundbestand u. a. `abtretung`)
  - 10.2 Sammelmail einmal am Tag: `benachrichtigung`
- **11 Externe Einsicht**
  - 11.1 Token, befristet und widerrufbar; Umfang Vorgang, Wirtschaftsjahr oder Belegliste; Wasserzeichen; Schwärzung wird eingebrannt; Zugriffsprotokoll: `einsicht_gewaehrung`, `zugriff_protokoll`, `src/einsicht/`
  - 11.2 Mietersicht aus umlagefähiger Kontierung und Mietzeit gerechnet: `dms.belege_fuer_mieter`, `hat_umlagefaehige_zeile`
  - 11.3 Rechte `kommentar` und `stempel` sind erlaubt (`check` in `einsicht_gewaehrung`), **aber nirgends umgesetzt**
- **12 Übernahme und Objektakte**
  - 12.1 Amagno-Übernahme aus CSV mit Probe, archiviert, idempotent: `src/uebernahme/`, `uebernahme_eintrag`
  - 12.2 Objektakte mit Original, Lesefassung, Manifest und Dauerakten-Ordner: `src/archiv/objektakte.ts`, `npm run objektakte`
- **13 Betrieb und Sicherung**
  - 13.1 Lebenszeichen von Worker und Web, `betrieb:pruefen`: `src/betrieb/`
  - 13.2 Inbetriebnahmeprüfung (Eimer, Verfahrensdokumentation, Probe, Migrationen): `src/betrieb/inbetriebnahme.ts`
  - 13.3 Sicherung und Restore-Probe mit Protokoll: `src/sicherung/`, `sicherungs_probe`
  - 13.4 Mandantentrennung über RLS (`dms.mein_mandant`), Schema `dms`: ADR 0010
- **14 Auswertungen**: `src/auswertung/`, `/auswertung`
  - Durchlaufzeiten je Stufe (Vorgabe 90 Tage), verlorene Skonti, älteste offene Belege — ohne `security definer`

---

## Teil 2 · Prüfung je Teilgebiet

Zur Verankerung: **K** heißt Konfiguration oder Stammdatum (ein Haus kann es ohne Code ändern), **C** heißt Codepfad oder fest im Schema, **T** heißt Tabelle oder Spalte ohne Funktion dahinter, **—** heißt fehlt.

### 2.1 WEG-Verwaltung

| Anforderung (Grundlage) | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Beschlusssammlung (§ 24 Abs. 7, 8 WEG) | Ablage über Dauerakte möglich, keine eigene Nummernfolge | K (Dauerakte) | teilweise | Eine fortlaufend geführte Sammlung mit Eintragungs- und Löschvermerk fehlt. |
| Beschluss als Grundlage einer Maßnahmenrechnung (§ 19, § 27 WEG) | `kontierung.beschluss_id` ohne Zieltabelle, kein Befund | T | fehlt | Ohne Tabelle `beschluss` lässt sich nicht prüfen, ob es zu einer Rechnung einen Beschluss gibt. |
| Eigentümerversammlung (§§ 23–25 WEG): Einladung, Protokoll | Protokoll als Schriftverkehr oder Dauerakte ablegbar | K | teilweise | Keine Versammlung als Vorgang, kein Bezug vom Protokoll zu den Beschlüssen. |
| Beirat und Belegprüfung (§ 29 Abs. 2 WEG) | Einsicht je Wirtschaftsjahr für `beirat`, Wasserzeichen, Protokoll (`tests/einsicht.test.ts`) | C | teilweise | Der Beirat kann nichts vermerken; das Recht `kommentar` ist vorgesehen, aber nicht gebaut. |
| Wirtschaftsplan und Jahresabrechnung (§ 28 WEG) | Wirtschaftsjahr, Rücklagenentnahme, Umlageschlüssel, Leistungszeitraum vorhanden; `wirtschaftsplan_position_id` ohne Tabelle | T | teilweise | Abrechnen ist bewusst RealesOS (ADR 0010); die Prüfung gegen den Plan fehlt im DMS. |
| Teilungserklärung, Gemeinschaftsordnung | Dauerakte mit Titel, ohne Ende gültig (`tests/dauerakte.test.ts`) | K | trägt | — |
| Sonderumlage | nicht abgebildet | — | fehlt | Belegseitig betrifft das nur Beschluss und Kontierung, also dieselbe Lücke wie beim Beschluss. |
| Bauliche Veränderung (§ 20 WEG) mit eigener Kostenverteilung | als Ordnungsgruppe anlegbar (Konzept §4 schlägt sie vor), nicht im Seed | K | teilweise | Ohne Beschluss lässt sich die Kostenverteilung nicht belegen. |
| Ablauf je Verwaltungsart | Bedingung `objekt.verwaltungsart` im Ablauf, Preset `weg` | K | trägt | — |

### 2.2 Mietverwaltung

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Mietvertrag, Übergabeprotokoll in der Mieterakte (§ 535 BGB) | Dauerakte; `dokument.einheit_id` und `betrifft_person_id` laut Konzept §7 vorgesehen, aber **kein Code in `src/` liest oder setzt sie** | K / T | teilweise | Es gibt keine Akte je Einheit oder Mieter, nur je Objekt. |
| Betriebskostenabrechnung, Umlagefähigkeit (§ 556 BGB, BetrKV) | Umlagefähigkeit je Kontierungszeile, Schlüssel, `hat_umlagefaehige_zeile` (`tests/mietersicht.test.ts`) | C + K | trägt (Belegseite) | Die Abrechnung selbst macht RealesOS. |
| Belegeinsicht des Mieters (§ 556 Abs. 4 BGB, BGH zur Belegeinsicht) | gerechnet aus Kontierung × Mietzeit, Token, Protokoll | C | trägt, mit Einschränkung | `person` und `person_bezug` haben weder Pflege noch Sync, das trägt heute also nur mit Seed-Daten. |
| Heizkosten (HeizKV) | Umlageschlüssel ist frei benennbar | K | teilweise | Keine Verbrauchs- oder Grundkostentrennung; gehört nach RealesOS und ist hier richtig ausgelassen. |
| Mieterwechsel | `person_bezug` ist datiert, die Mietersicht folgt ihm; `vorgang.art = 'mieterwechsel'` ohne Code | C / T | teilweise | Den Wechsel selbst erfasst niemand, weil es keine Pflege gibt. |
| Mahnwesen gegenüber dem Mieter | nur eingehende Mahnungen (`src/pruefung/mahnung.ts`) und *Gemahnt* an der Kundenrechnung | C | fehlt (bewusst) | Mietforderungen führt die Buchhaltung, also RealesOS. |
| Kaution (§ 551 BGB) | — | — | fehlt (bewusst) | Belegseitig nur Ablage als Dauerakte (Kautionsbürgschaft), ohne Verfall der Bürgschaft. |

### 2.3 Sondereigentumsverwaltung

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Verwaltung für einen einzelnen Eigentümer, Belege der WEG zum Sondereigentum | Verwaltungsart `se`, Preset `se`, Einsicht `eigentuemer` | K | teilweise | Bezug Einheit ↔ Eigentümer nur über `person_bezug` ohne Pflege; kein Weiterreichen von Belegen aus der WEG-Akte zur SE-Akte. |

### 2.4 Rechnungseingang und Zahlung

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Sachliche und rechnerische Prüfung, Freigabe nach Betrag | Blockbaum, Betragsgrenzen, Vier-Augen, Freigabe-Hash (`tests/engine.test.ts`, `vier-augen.test.ts`) | K | trägt | — |
| Kontierung mit Split, Summenzwang | `kontierung`, Trigger (`tests/kontierung.test.ts`) | C | trägt | — |
| § 35a EStG | `kontierung_35a`, geschützt nach der Archivierung (Migration 20260926110000) | C | trägt (Erfassung) | Keine Bescheinigung als Auswertung (gehört nach RealesOS). |
| Skonto | Erkennung `skonto_prozent`/`skonto_bis`, Auswertung „verlorene Skonti“ | C | teilweise | `prozessstufe.faellig_aus` kennt nur `frist` und `zahlungsziel`; dass ein Skonto verfällt, sieht man erst in der Auswertung, nicht im Postfach. |
| Betrugsschutz (IBAN-Wechsel) | IBAN gegen Kreditor als harter Befund, Bestätigung durch einen Menschen (`tests/stammdaten.test.ts`, `plausibilitaet.test.ts`) | C | trägt | — |
| Dublette | Hash und Kreditor+Nummer+Betrag, hart | C | trägt | — |
| Pflichtangaben (§ 14 UStG) | Befund `pflichtangaben_ust` | C | trägt | — |
| Harte Sperre vor der Zahlung | `dms.zahlung_moeglich` (`tests/zahlung.test.ts`) | C | trägt | — |
| E-Rechnung eingehend (§ 14 UStG seit 2025) | ZUGFeRD/XRechnung eingebettet in ein PDF: `src/extraktion/zugferd.ts` | C | teilweise | Reines XML ohne PDF hat keinen Weg (`src/ingest/aufnehmen.ts` kennt kein XML). |
| E-Rechnung ausgehend (2027/2028) | Kundenrechnung als Beleg, ohne Ausgabe als XRechnung | — | fehlt | wie Marktabgleich Nr. 7 |
| Dauervertrag als Plausibilität | Befund `vertragstoleranz` aus `vertrag` | C | teilweise | `vertrag` hat keine Pflege, keine Laufzeit und keine Kündigungsfrist. |

### 2.5 Technik und Instandhaltung

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Bauteile, Gewährleistung (§ 634a BGB) zum Stichtag | `bauteil`, `dms.gewaehrleistung_offen`, Hinweis am Beleg (`tests/nebenlauf.test.ts`) | C | teilweise | `bauteilErfassen` hat keinen Aufrufer: Kein Mensch kann ein Bauteil anlegen. |
| Wartung, Reparatur, Erneuerung (Konzept §10) | Wartecontainer `gewaehrleistungsantwort`; keine Unterkategorien | K / — | teilweise | Die drei Wege aus §10 sind nicht als Seed-Ablauf hinterlegt. |
| Angebot, Auftrag, Rechnung | `dokument_beziehung` kennt `angebot_zu`, `auftrag_zu`, `rechnung_zu`, kein Code benutzt sie; keine Belegart | T | fehlt | wie Marktabgleich Nr. 4 |
| Prüfpflichten (BetrSichV Aufzug, TrinkwV, Landesbauordnung Rauchwarnmelder, Verkehrssicherung § 823 BGB) | — | — | fehlt | Kein Termin, kein Nachweis, keine Wiedervorlage am Objekt. |

### 2.6 Versicherung

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Schadensfall als Vorgang | `vorgang` (Art `schadensfall`) — **kein Code legt einen Vorgang an** | T | fehlt | Belege eines Schadens lassen sich nicht bündeln; die Einsicht mit Umfang `vorgang` ist deshalb nicht benutzbar. |
| Selbstzahlung oder Abtretung, Eigenanteil (Konzept §10) | Wartecontainer, Vorlage `abtretung`, Zahlung `eigenanteil`, Systemaktion (`tests/zahlung.test.ts`) | K + C | trägt | — |
| Spezialgebiet Versicherung | Ordnungsgruppe VS mit Spezialgebiet im Seed | K | trägt | — |
| Policen | Dauerakte mit Vertragspartner | K | trägt | Hauptfälligkeit und Kündigungsfrist fehlen (gleiche Lücke wie `vertrag`). |

### 2.7 Schriftverkehr und Recht

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Verteilung an die zuständige Person | Rangfolge aus Person, Absenderregel, Spezialgebiet, Objekt (`tests/schriftverkehr-verteilung.test.ts`) | K + C | trägt | — |
| GL-Information bei Rechtssachen | `dokument.wichtig`, Verzweigung im Seed, Eskalation an eine Rolle | K | trägt | — |
| Antwort- und Rechtsfristen (Widerspruch, Klage, Anfechtung § 45 WEG) | `schriftverkehr_fakten.frist_am`, `fristenLaufenAb` in `src/schriftverkehr/index.ts:125` — **nur in `tests/schriftverkehr.test.ts` aufgerufen**, keine Oberfläche, keine Wiedervorlage | T + C | teilweise | Eine eingetragene Frist erscheint nirgends; das ist das haftungsträchtigste Loch im Bestand. |
| Mail als Schriftverkehr | Mail ohne verwertbaren Anhang wird als `.eml` aufgenommen (`src/eingang/mail.ts`, Test „Mail als Schriftverkehr“) | C | teilweise | Bei Mails mit Anhang geht der Text verloren. |

### 2.8 Dauerakten

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Liegende Akte mit Gültigkeit, Frist ab Ende | ADR 0011 umgesetzt (`tests/dauerakte.test.ts`, 20 Fälle) | K + C | trägt | Ende einer eingeschränkten Akte nicht eintragbar; Mietersicht offen (CLAUDE.md). |
| Sicht „alles zum Objekt nach Kategorie“ | Objektakte nur als Export | C | teilweise | wie Marktabgleich Nr. 10 |

### 2.9 Kommunikation mit Eigentümern, Mietern und Beirat

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Belegeinsicht | Token-Einsicht mit Protokoll, harter Ablauf (`tests/einsicht.test.ts`, 43 Fälle) | C | trägt | — |
| Rückmeldung des Empfängers (Kommentar, Prüfvermerk) | Rechte `kommentar`, `stempel` nur im `check` | T | fehlt | Basis für die Beiratsprüfung |
| Ausgang an Externe | Ausgangsbuch, Vorlagen, Einsicht-Link per Mail | K | trägt | Kein Portal (bewusst). |

### 2.10 Compliance

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Unveränderbarkeit (GoBD Rz. 58 ff., § 146 Abs. 4 AO) | Trigger, Hash-Kette, Objektsperre auf Fassung | C | trägt | — |
| Aufbewahrung (§ 147 AO, § 257 HGB) | Frist ab Jahresende, Stammdatum, mindestens 10 Jahre | K | trägt | — |
| Verfahrensdokumentation (GoBD Rz. 151 ff.) | erzeugt, freigegeben, am Archiveintrag | C | trägt | Organisatorischer Teil von Hand (`docs/verfahrensdoku-organisation.md` vorhanden). |
| Art. 17/18 DSGVO | Einschränkung, Löschung nach Fristablauf, Protokoll ohne Personenbezug | C | trägt (Belege) | Personenbezogene Stammdaten (`person`, Kontakt) lassen sich nicht löschen — es gibt keine Pflege. |
| Art. 15 DSGVO Auskunft | — | — | fehlt | Keine Funktion „alle Belege und Einträge zu einer Person“. |
| Art. 30 DSGVO | Verzeichnis mit Vollständigkeitsprüfung | C | trägt | — |
| Art. 28 DSGVO, AVV für die KI-Strecke (Konzept §24.6) | nur lokales Ollama, kein externer Anbieter | — | trägt heute | Wird Pflicht, sobald ein Dienst angebunden wird. |

### 2.11 Verwalterwechsel

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Übergabe der Unterlagen (§ 667 BGB, Herausgabepflicht) | Objektakte mit Manifest, Hashes, Stempelhistorie, Dauerakten (`tests/archiv.test.ts`) | C | trägt | Nur als Skript, nicht über die Oberfläche. |
| Übernahme vom Vorverwalter | Amagno-CSV (`tests/uebernahme.test.ts`) | K (`uebernahme.json`) | trägt | Andere Quellsysteme nur über eine eigene Zuordnungsdatei. |

### 2.12 Betrieb und Mandantenfähigkeit

| Anforderung | Heute | Verankerung | Bewertung | Lücke |
|---|---|---|---|---|
| Strikte Mandantentrennung, auch beim Lernen | RLS auf allen Tabellen, je Datei ein Test „fremder Mandant sieht nichts“ | C | trägt | — |
| Sicherung mit geprobtem Restore | Probe mit Protokoll | C | trägt | — |
| Überwachung | Lebenszeichen, Inbetriebnahme | C | trägt | — |
| Stammdaten aus dem Hauptsystem | `externe_id`/`sync_quelle` vorhanden, Sync nicht gebaut | T | teilweise | ADR 0010 Schritt 4 ist offen; ohne ihn fehlen Einheit, Person und Vertrag im Betrieb. |

---

## Teil 3 · Gesamturteil und Rangfolge

### 3.1 Was die Anwendung ist

Die Einordnung stimmt, mit einer Schärfung: Die Anwendung ist ein **DMS mit Belegprozess (Rechnung, Schriftverkehr, Kundenrechnung, Dauerakte) und revisionssicherem Archiv für die Immobilienverwaltung**, kein Hausverwaltungsprogramm. Es gibt weder Buchung noch Abrechnung, Sollstellung, Mahnlauf, Kautionskonto oder Versammlung. Die Fachlichkeit steckt in den Belegen (Objekt, Umlagefähigkeit, § 35a, Mietzeit, Rücklage), nicht in einer Verwaltung des Bestands.

### 3.2 Wo sie über den Markt hinausgeht

- **Nachweis:** Hash-Kette, Objektsperre auf die Fassung, erzeugte Verfahrensdokumentation, protokollierte Restore-Probe, Inbetriebnahme als Messung. Keine gesichtete Hausverwaltungssoftware hat das, generische DMS nur teilweise.
- **Freigaben verfallen von selbst** über den Freigabe-Hash. Kontierung und Freigabe haben getrennte Hashes.
- **Die Mietersicht wird gerechnet**, nicht freigegeben. Sie ist damit sicher gegen Mieterwechsel.
- **Der Ablauf ist Konfiguration**: Blockbaum, Bedingungen auch über die Verwaltungsart, Simulation vor der Aktivierung. Drei weitere Belegarten kamen ohne Änderung an der Engine dazu (Belege dafür in CLAUDE.md und ADR 0011).
- Gemessen gegen 1 Mio. Belege (`docs/messungen.md`).

### 3.3 Wo sie bewusst zurückbleibt (ADR 0010, Marktabgleich §3.3)

Buchhaltung, Abrechnung (BK, HeizKV, Jahresabrechnung), Sollstellung und Mahnwesen gegenüber Mietern, Kaution, Bankabgleich, Versammlungsverwaltung, Portal.

### 3.4 Wo sie unbewusst zurückbleibt

Das sind die Funde, die der Marktabgleich nicht nennt oder zu günstig darstellt:

1. **Fristen ohne Oberfläche.** `frist_am` und `fristenLaufenAb` gibt es, aber außer dem Test ruft niemand sie auf. Auch das Skonto wird nicht fällig gestellt (`faellig_aus` kennt es nicht).
2. **Stammdaten, auf denen Fachfunktionen ruhen, sind weder pflegbar noch synchronisiert:** `einheit`, `person`, `person_bezug`, `vertrag`, `umlageschluessel`, `bauteil`, `vorgang`. Mietersicht, Einsicht an Personen, Kunde der Kundenrechnung, Vertragstoleranz und Gewährleistung sind getestet — im Betrieb tragen sie erst, wenn diese Daten aus RealesOS kommen oder gepflegt werden können.
3. **`vorgang` ist tot.** Es gibt die Tabelle und die Einsicht mit Umfang „Vorgang“ in der Oberfläche (`src/app/einsicht/page.tsx:132`), aber nichts legt einen Vorgang an. Schadensfall, Maßnahme und Mieterwechsel lassen sich nicht bündeln.
4. **Die Einsichtsrechte `kommentar` und `stempel`** sind zulässige Werte ohne jede Wirkung. Eine Gewährung kann sie tragen und verspricht damit etwas, was es nicht gibt.
5. **Die KI ist nur über Ollama angebunden.** Konzept und CLAUDE.md nennen Bedrock Frankfurt als Standard; die Schnittstelle (`src/extraktion/typen.ts`) ist vorbereitet, ein zweiter Anbieter fehlt. Das ist kein Mangel, aber eine Abweichung, die in ein ADR gehört.
6. **Keine Auskunft nach Art. 15 DSGVO** und keine Löschung personenbezogener Stammdaten.

**Widerspruch zum Marktabgleich:**
- **Nr. 1 (Dauerakte)** ist mit `906eace` erledigt.
- **Nr. 9 (Mailtext)** ist zur Hälfte erledigt. Eine Mail ohne Anhang wird als `.eml` Beleg; die Aussage „verwirft den Mailtext“ gilt nur für Mails mit Anhang.
- **Nr. 5 (Fristenkalender)** ist zu eng gefasst. Die dringendere Frist ist die im Schriftverkehr, die schon in der Datenbank steht.

### 3.5 Die fünf wichtigsten nächsten Schritte

| Rang | Schritt | Begründung | Bezug zum Marktabgleich |
|---|---|---|---|
| 1 | **Fristen sichtbar machen**: `frist_am` als Fälligkeit und Wiedervorlage im Postfach und am Arbeitsplatz; Skonto als `faellig_aus = 'skonto'`; danach Prüftermine an Bauteil und Objekt und Laufzeit/Kündigungsfrist an `vertrag` | Haftung (versäumte Widerspruchs- oder Anfechtungsfrist, Verkehrssicherung). Der Aufwand ist klein, weil Daten und Funktion schon da sind. | erweitert Nr. 5 und 6 |
| 2 | **Stammdaten-Spiegel aus RealesOS** (ADR 0010 Schritt 4): Einheit, Person, Bezug, Vertrag, Umlageschlüssel, dazu Beschluss und Wirtschaftsplanposition als neue Tabellen mit Fremdschlüsseln aus `kontierung` | Ohne ihn tragen fünf getestete Fachfunktionen nur mit Seed-Daten. Beschluss und Plan entstehen in RealesOS. | Nr. 2, vorgezogen und breiter |
| 3 | **Beiratsprüfung**: Das Recht `kommentar` bekommt Wirkung über einen append-only `einsicht_vermerk`, mit Prüfprotokoll als Ausgang und Ablage als Dauerakte | Der sichtbarste fachliche Fortschritt; schließt nebenbei das leere Versprechen in Punkt 3.4/4 | Nr. 3 |
| 4 | **Vorgang beleben, Angebot und Auftrag als Belegarten**: Vorgang anlegen und Belege zuordnen, `angebot_zu`/`auftrag_zu` setzen, Befund „Rechnung über Auftragssumme“ | Tabelle und Beziehungsarten gibt es schon; Schaden und Maßnahme werden nachvollziehbar, die Einsicht „Vorgang“ wird benutzbar | Nr. 4 |
| 5 | **E-Rechnung**: zuerst XRechnung eingehend als reines XML (Pflicht seit 2025), dann ausgehend für Kundenrechnungen (2027/2028) | Rechtliche Frist; eingehend klein, weil `zugferd.ts` XRechnung schon liest | Nr. 8, dann 7 |

Danach: Objektsicht (Nr. 10), Mailtext auch bei Mails mit Anhang (Rest von Nr. 9), Auskunft nach Art. 15 DSGVO.

### 3.6 Risiken im Bestand

- **`dms.aufgaben_zaehler` zählt ohne Blick auf die Ablage** (CLAUDE.md, Ablagen). Der Zähler kann mehr zählen, als die Liste zeigt, und widerspricht damit der eigenen Regel „ein Zähler, der mehr zählt, schickt jemanden suchen“.
- **Ende einer eingeschränkten Dauerakte**: Weil sie für alle unsichtbar ist, kann niemand `gueltig_bis` setzen. Die Aufbewahrungsfrist beginnt nie, und die Löschpflicht wird unerfüllbar. Das ist dieselbe Klasse wie der früher gefundene Fehler bei `loeschkandidaten` und verlangt einen `security definer`-Weg mit eigener Prüfung.
- **Mietersicht auf Dauerakten ist offen**: Ein Mietvertrag ist für den Mieter heute nicht einsehbar, weil Dauerakten keine Kontierung haben.
- **Zuständigkeit `extern` bleibt ohne Träger** (`src/workflow/engine.ts:105`, `:234`): Eine solche Stufe erzeugt eine Aufgabe, die niemandem gehört.
- **PDF/A entsteht nur nach einer Texterkennung** (`src/worker/aufbereitung.ts:464`): Belege mit Textlayer haben kein Langzeitformat-Derivat. Die GoBD verlangt das nicht, Konzept §19 sieht es aber vor.
- **Veraltete OFFEN-Markierung**: `aufbereitung.ts:464 ff.` behauptet, `kontierungs_muster` habe „keine Zeile Code“; `src/kontierung/vorschlag.ts` nutzt die Tabelle längst. Wer die offenen Stellen abarbeitet, wird in die Irre geführt.
- **`docs/stand.md` nennt Tabellen falsch**: `scripts/stand-erzeugen.mjs:63` liest `create table (\w+)` und listet deshalb bei schema-qualifizierten Migrationen (20261006150000, 20261006170000, 20261226100000) `dms` als Tabelle. Die Tabellenzahl im Kopf ist damit unzuverlässig. Das Verzeichnis (`verzeichnis-erzeugen.mjs:68`) behandelt den Präfix richtig, dort entsteht keine Lücke.
- **Einsicht mit unwirksamen Rechten**: Eine Gewährung mit `kommentar` oder `stempel` ist zulässig und bewirkt nichts. Bis zur Umsetzung sollte die Oberfläche diese Werte nicht anbieten.
- **Wirkung hängt am Sync**: Solange Personen und Einheiten nicht aus RealesOS kommen, ist jede Einsicht an eine Person auf von Hand per SQL angelegte Datensätze angewiesen. Das läuft außerhalb der Policies für Stammdatenpflege, weil es dafür keine Pflege gibt.
