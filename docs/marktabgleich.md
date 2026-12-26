# Marktabgleich: Zweck, Bestand und Vorschläge für die Immobilienverwaltung

Stand: 26. Dezember 2026. Grundlage: [Konzept](konzept.md) §1 bis §3, der Funktionsbestand im Repository (Stand `f852d78`), die ADRs 0010 und 0011 sowie eine Marktsichtung generischer DMS, integrierter Hausverwaltungssoftware und Portale. Das Dokument ist eine Bewertung, kein Beschluss. Was daraus umgesetzt wird, bekommt ein ADR.

## 1. Zweck gegen den Markt

Das Konzept nennt den Zweck in einem Satz: Ersatz für Amagno, zugeschnitten auf die Immobilienverwaltung, betreibbar eigenständig oder als Modul einer Verwaltungssoftware. Mit ADR 0010 ist die zweite Form entschieden: Das DMS wird Modul von RealesOS.

Drei Klassen von Systemen leisten heute, was dieses DMS leisten soll:

| Klasse | Beispiele | Stärke | Schwäche für die Immobilienverwaltung |
|---|---|---|---|
| Generische DMS / ECM | Amagno, DocuWare, d.velop, ELO | Rechnungseingang mit Workflow, revisionssicheres Archiv, Volltext, Mail- und Office-Anbindung, Vertragsakten | Kennen kein Objekt, keine Einheit, keine Umlagefähigkeit, keinen Beschluss. Fachlichkeit wird über Indexfelder und Regeln nachgebaut, genau die Magnete, an denen Amagno im Bestand scheitert |
| Hausverwaltungssoftware mit DMS | Aareon, Haufe PowerHaus, DOMUS, haussoft, immoware24, immocloud | Stammdaten, Buchhaltung, Abrechnung und Belege in einem System | Das DMS ist meist ein Ablagefach am Objekt: wenig Workflow, keine Hash-Kette, keine Objektsperre, kaum Rechte je Beleg |
| Portale | casavi, ecowo, Eigentümer- und Mieterportale der Hersteller | Digitale Belegprüfung durch den Beirat, Schadensmeldung, Dokumentenfreigabe an Eigentümer und Mieter | Kein Belegprozess dahinter; sie zeigen, was ein anderes System freigibt |

Die Position dieses DMS liegt zwischen den drei Klassen: Es ist ein **Belegprozess-System mit Immobilienfachlichkeit**, dessen Stammdaten und Buchhaltung aus RealesOS kommen und dessen Einsicht die Portalfunktion abdeckt, soweit sie Belege betrifft. Was es nicht sein will und nicht sein soll: Buchhaltung, Abrechnung, Mieterkommunikation. Das trennt es sauber von RealesOS.

## 2. Was gebaut ist

Gegen generische DMS gemessen fehlt dem Kern nichts Wesentliches; gegen Branchenlösungen gemessen ist die Fachlichkeit tiefer als bei jeder gesichteten.

**Kern, wie ihn jedes DMS braucht:** Posteingang über Upload, Ablegen per Ziehen, überwachten Ordner und Mailpostfach; Stapelscan mit Trennblättern und Barcode; Dubletten über Hash; Texterkennung mit zwei Anbietern; Seitenbilder in zwei Größen; Volltext und Feldsuche mit Rang, gemessen gegen eine Million Belege; Workflow als Blockbaum mit Simulation, Vertretung, Eskalation, Klärung, Wartecontainer und Systemaktionen; Vier-Augen über Stempelrechte; Hash-Kette, Object Lock, PDF/A, Aufbewahrungsfristen, Löschkonzept, Verfahrensdokumentation, Sicherungsprobe; Rollen und Rechte additiv, Zeilenrechte als Grenze; Ausgangsbuch mit Vorlagen; Fehlerkorb; Auswertungen.

**Fachlichkeit der Immobilienverwaltung, im Code vorhanden:**

| Funktion | Wo |
|---|---|
| Beleg hängt am Objekt, Sichtbarkeit über Objektzuständigkeit und Rollen | `objekt_zustaendigkeit`, `benutzer_rolle_objekt`, `dms.meine_objekte()` |
| Kontierung mit Split, Umlagefähigkeit, Umlageschlüssel, § 35a, Rücklagenentnahme | `kontierung`, `umlageschluessel` |
| Zeitbezogene Mietersicht über Einheit und Person | `einheit`, `person_bezug`, `hat_umlagefaehige_zeile` |
| Externe Einsicht für Eigentümer, Beirat, Mieter: befristet, gefiltert, mit Wasserzeichen, pro Wirtschaftsjahr oder Vorgang | `einsicht_gewaehrung` |
| Nebenläufe Versicherung und Technik, Eigenanteil bei Selbstbeteiligung | `vorgang`, `wartecontainer`, Zahlung `art = eigenanteil` |
| Bauteile mit Gewährleistung zum Stichtag, Erneuerungskette | `bauteil` |
| Dauerverträge mit erwartetem Betrag und Toleranz als Plausibilitätsprüfung | `vertrag`, `src/pruefung/plausibilitaet.ts` |
| Zahlungswege als Stammdatum je Objekt (scan2bank, SFirm), Lastschrift als Eigenschaft | `zahlungsweg`, `zahlung` |
| Kundenrechnung als ausgehende Belegart mit Zahlungseingang und Mahnung | Migration 20261009100000 |
| Schriftverkehr mit Verteilung nach Person, Absenderregel, Spezialgebiet, Objekt; Rechtssachen an die GL | `schriftverkehr_regel`, `dokument.wichtig` |
| Objektakte für den Verwalterwechsel | `npm run objektakte` |
| Bestandsübernahme aus Amagno | `npm run uebernahme` |
| Ablagen mit Rechten und eigenem Ablauf | `ablage`, Migration 20261006150000 |
| Mahnung wird nie separat bezahlt, Gutschrift als eigene Belegart | Migration 20260927100000 |
| ZUGFeRD-Eingang mit Vertrauen 1,0 | `src/extraktion` |

**Angelegt, aber nicht ausgebaut:** `kontierung.beschluss_id` und `kontierung.wirtschaftsplan_position_id` sind lose UUID-Spalten ohne Zieltabelle; `belegmerkmal` und `dokument_merkmal` haben weder Seed noch Aufruf; `zahlung.rueckmeldung` ist für einen Kontoauszugsabgleich reserviert und leer.

## 3. Lücken

Geordnet nach dem, was in der Immobilienverwaltung Arbeit kostet oder Haftung trägt, nicht nach dem, was generische DMS im Prospekt haben.

### 3.1 Fachliche Lücken

1. **Dauerakte.** Teilungserklärung, Verwaltervertrag, Versicherungsscheine, Energieausweis, Mietverträge, Übergabeprotokolle haben keinen Platz; jeder Beleg läuft durch einen Prüfprozess und bekommt eine Jahresfrist. ADR 0011 liegt vor, Stand vorgeschlagen.
2. **Beschluss als Stammdatum.** Eine Rechnung über eine Maßnahme muss in der WEG auf einen Beschluss zurückgehen; der Beirat prüft genau das. Heute ein Feld ohne Tabelle. Die Beschlusssammlung nach § 24 Abs. 7 WEG ist zugleich eine Dauerakte mit eigener Nummernfolge.
3. **Wirtschaftsplan und Budget.** Ob eine Rechnung eine Planposition überzieht, ist in der WEG die zweite Frage des Beirats und in der Mietverwaltung die erste des Eigentümers. Heute ein Feld ohne Tabelle, kein Befund.
4. **Belegprüfung durch den Beirat als Vorgang.** Die Einsicht zeigt Belege, aber der Beirat kann nichts vermerken: keine Beanstandung je Beleg, kein Prüfprotokoll, kein Abschluss. Marktseitig ist die digitale Beiratsprüfung Standard geworden; die Rechtsprechung begrenzt sie auf die rechnerische Prüfung gegen die Belege, also genau auf das, was dieses DMS hält.
5. **Angebot, Auftrag, Rechnung als Kette.** Größere Maßnahmen verlangen in der WEG Vergleichsangebote; die Rechnung muss zum Auftrag passen. Heute gibt es die Belegart nicht und keinen Befund „Rechnung über Auftragssumme".
6. **Prüfpflichten und Fristen an Objekt und Bauteil.** Aufzugsprüfung, Trinkwasser, Rauchwarnmelder, Heizungsprüfung, Brandschutz, Spielgeräte: Termine mit Nachweisdokument und Verkehrssicherungspflicht. `bauteil.gewaehrleistung_bis` und `vertrag.turnus` sind die Anker, ein Kalender darüber fehlt.
7. **Vertragsfristen.** `vertrag` kennt Turnus und Betrag, aber keine Laufzeit, Kündigungsfrist oder Preisanpassungsklausel. Ein Wartungsvertrag, der sich still verlängert, ist der häufigste vermeidbare Kostenposten.
8. **E-Rechnung ausgehend.** Kundenrechnungen entstehen, aber nicht als XRechnung oder ZUGFeRD. Die Ausstellungspflicht greift ab 2027 für Aussteller über 800.000 € Vorjahresumsatz, ab 2028 für alle. Ob die WEG selbst als Unternehmerin gilt, ist mit dem Steuerberater zu klären; die Verwaltervergütung an die WEG fällt in jedem Fall darunter.
9. **E-Rechnung eingehend ohne PDF.** Der Posteingang nimmt ZUGFeRD, aber keine reine XRechnung (XML ohne Sichtteil). Mit der Empfangspflicht seit 2025 kommen solche Dateien.

### 3.2 Lücken gegen generische DMS

10. **Mail als Dokument.** Der Mail-Eingang nimmt Anhänge, verwirft den Mailtext. Eine Zusage eines Handwerkers per Mail ist Schriftverkehr und gehört an das Objekt.
11. **Aktenstruktur.** Ablagen sind flach. Für die Dauerakte braucht es die Sicht „alles zu diesem Objekt, nach Kategorie", die Objektakte kennt sie schon als Exportordner.
12. **Mobile Erfassung.** Foto vom Handwerker oder Hausmeister vor Ort direkt in einen Vorgang. Heute nur über Mail möglich.
13. **Arbeitsdokumente mit Versionen.** Entwürfe von Schreiben, Protokollen, Verträgen. Bewusst außerhalb: Das Original wird nie verändert, Versionierung ist ein anderes System. Bleibt bei Office oder RealesOS.

### 3.3 Bewusst nicht zu bauen

Buchhaltung und Abrechnung, Mieter- und Eigentümerkommunikation jenseits der Belegeinsicht, Bankabgleich, DATEV-Export, Zählerstände, Schadensmeldung als Portal. Das sind Aufgaben von RealesOS oder eines Portals; das DMS liefert Belege und Nachweise dorthin über die Adapterschicht.

## 4. Vorschläge

Reihenfolge nach Abhängigkeit und Ertrag. Die ersten drei bauen aufeinander auf und tragen alles Weitere.

| # | Vorschlag | Baut auf | Ertrag | Aufwand |
|---|---|---|---|---|
| 1 | **ADR 0011 umsetzen**: Belegart `dauerakte`, Ablage Dauerakten, Ablegestufe, Gültigkeit statt Jahresfrist | Ablagen, Engine | Teilungserklärung bis Energieausweis haben einen Ort; Objektakte wird vollständig | mittel |
| 2 | **Beschluss und Wirtschaftsplan als Stammdaten** mit Sync aus RealesOS (`externe_id`), Fremdschlüssel aus `kontierung`, Beschlusssammlung als Dauerakte-Kategorie | 1, ADR 0010 Schritt 4 | Jede Maßnahmenrechnung nennt ihren Beschluss; Planüberschreitung wird Befund (gelb), fehlender Beschluss über Grenzbetrag Befund (rot) | mittel |
| 3 | **Belegprüfung durch den Beirat als Vorgang**: Einsicht je Wirtschaftsjahr erhält `einsicht_vermerk` (append-only: geprüft, beanstandet mit Text), Prüfprotokoll als Ausgang, Abschlussstempel des Verwalters legt das Protokoll als Dauerakte ab | 1, Einsicht | Der sichtbarste Fortschritt für Verwaltung und Beirat; Jahresabrechnung ohne Aktenordner | klein bis mittel |
| 4 | **Angebot und Auftrag als Belegarten**, Beziehung `rechnung_zu_auftrag`, Befund „Rechnung über Auftragssumme" und „Vergleichsangebote fehlen" ab Grenzbetrag | Belegarten, `dokument_beziehung` | Maßnahmen werden nachvollziehbar von der Ausschreibung bis zur Zahlung | mittel |
| 5 | **Fristenkalender** über `bauteil`, `vertrag` und Dauerakten: Prüftermin, Nachweis-Dokument, Wiedervorlage an den Objektverantwortlichen, überfällig als Befund am Objekt | 1 | Verkehrssicherung belegbar; Prüfpflichten kommen nicht aus dem Gedächtnis | klein |
| 6 | **Vertrag erweitern** um Laufzeit, Kündigungsfrist, Preisklausel; Wiedervorlage vor Ablauf; Abweichung vom erwarteten Betrag nennt die Klausel | `vertrag` | Stille Verlängerungen und unbegründete Erhöhungen fallen auf | klein |
| 7 | **XRechnung ausgehend** für Kundenrechnungen (Verwaltervergütung), ZUGFeRD als Sichtfassung dazu | Kundenrechnung, Ausgangsbuch | Pflicht 2027/2028 ist vorbereitet | mittel |
| 8 | **XRechnung eingehend** ohne PDF: XML annehmen, Sichtfassung rendern, Extraktion mit Vertrauen 1,0 wie ZUGFeRD | Eingang, Extraktion | Empfangspflicht vollständig | klein |
| 9 | **Mailtext als Schriftverkehr** aufnehmen, wenn kein Anhang ein Beleg ist oder die Quelle es verlangt | Mail-Eingang | Zusagen und Absprachen liegen am Objekt | klein |
| 10 | **Objektsicht**: eine Seite je Objekt mit Dauerakten nach Kategorie, offenen Vorgängen, Fristen, letzten Belegen | 1, 5 | Der Blick, den ein Verwalter am Telefon braucht | mittel |

Nicht vorgeschlagen, obwohl im Markt üblich: mobile App, Office-Add-in, Versionierung. Der Ertrag liegt unter dem der zehn Punkte, und zwei davon gehören zu RealesOS.

## 5. Empfehlung

Mit 1 bis 3 wird das DMS vom Rechnungsworkflow zur Akte der WEG: Dauerakten, Beschlüsse, Plan und Beiratsprüfung sind die vier Dinge, die eine Hausverwaltung von einem Handwerksbetrieb unterscheiden, und kein gesichtetes DMS bietet sie als Prozess. Alles davon fügt sich in die bestehenden Mechanismen (Belegart, Ablage, Stufe, Befund, Einsicht), nichts verlangt ein zweites Modul. Punkt 2 sollte mit ADR 0010 Schritt 4 zusammen geplant werden, weil Beschluss und Wirtschaftsplan in RealesOS entstehen und das DMS sie nur spiegelt.

Quellen der Marktsichtung: [heise: Hausverwaltungssoftware im Vergleich](https://www.heise.de/download/specials/Hausverwaltungssoftware-im-Vergleich-7151831), [trusted.de: Hausverwaltungssoftware](https://trusted.de/hausverwaltungssoftware), [drweb: Vergleich 2026](https://www.drweb.de/hausverwaltungssoftware-vergleich/), [d.velop: Funktionsübersicht Rechnungsverarbeitung](https://whitepaper.d-velop.de/e-rechnungspflicht/funktionsbersicht-digitale-rechnungsverarbeitung), [VDIV: Das Ende der analogen Belegprüfung](https://vdiv.de/publikationen/magazine/detail/das-ende-der-analogen-belegpruefung), [VDIV: 10 Tipps für die Belegprüfung mit Verwaltungsbeiräten](https://vdiv.de/publikationen/magazine/detail/10-tipps-fuer-die-belegpruefung-mit-verwaltungsbeiraeten), [Haufe: Belegprüfung durch Beirat](https://www.haufe.de/id/beitrag/belegpruefung-durch-beirat-HI14375117.html), [IHK: E-Rechnung Fristen](https://www.ihk.de/erfurt/branchen/aktuelles/e-rechnung-diese-fristen-muessen-unternehmen-beachten-7266928), [konii: E-Rechnungspflicht in der Immobilienverwaltung](https://www.konii.de/blogs/beitraege/e-rechnungspflicht-in-der-verwaltung/).
