# ADR 0012: Anbindung an Hausverwaltungssysteme — eigene Anwendung mit Adapter, kein Modul

**Status:** angenommen, 26.12.2026

## Kontext

Am 26.12.2026 kam die Anforderung: Das DMS muss an eine
Hausverwaltungs-Anwendung mit Objektdaten, Eigentümer- und Mieterdaten
sowie Vorgangs- oder Projektmanagement anschließbar sein. Genannt wurden
**zwei** Systeme desselben Eigentümers: **RealesOS** (Übergabepaket vom
06.10.2026, [ADR 0010](0010-realesos-einbindung.md)) und **Remas**
(Repository `weghub-manager`, als Archiv übergeben und am 26.12.2026 nur
gelesen, nichts ausgeführt).

Was Remas ist, aus dem Quelltext: eine Lovable-Anwendung wie RealesOS —
Vite, React 18, Supabase mit einem `public`-Schema von 170 Tabellen, 450
Migrationen, rund 70 Edge Functions in Deno. Anders als RealesOS sind die
Bezeichner **deutsch**. Das Mandanten-Idiom ist dasselbe:
`tenant_id = public.get_user_tenant_id()`, Benutzer in `profiles`, Rollen
`admin`, `manager`, `mitarbeiter_intern`, `mitarbeiter_extern`, `readonly`,
Feinrechte als `module:*` und `action:*`. Fachlich ist Remas eine
WEG-Verwaltung: Eigentümerversammlungen mit Beschlüssen und Protokoll,
Versicherungsschäden mit eigenem Beleg-Kanban (`schaden_belege`: Angebot
oder Rechnung, Betrag, Firma, Abtretung, Genehmigung, Workflow-Status),
Projekte mit Phasen, Budget und KI-klassifizierten Dokumenten, Aufgaben
(`tasks`), ein Posteingang (`korrespondenz`) mit Outlook-Abgleich, eigene
Honorarrechnungen (`auftraege`), Zeiterfassung, Vorlagen. Die Stammdaten
importiert Remas selbst aus **OfficeWare** (`externe_id` an `einheiten`,
`personen`, `firmen`). Dokumente liegen je Modul in Supabase-Buckets; es
gibt kein zentrales Archiv, keine Objektsperre, keinen Hash. Die Wörter
DMS, Archiv und GoBD kommen im Quelltext nicht vor.

Die Anknüpfpunkte, die das DMS braucht, hat Remas alle:

| DMS | Remas | Bemerkung |
|---|---|---|
| `objekt` | `objekte` | `objekt_nr`, Anschrift, `mitarbeiter_id` = Objektverantwortlicher, Modulfahnen |
| `einheit` | `einheiten` | `einheit_nr`, `mea`, `mietvertrag_von/bis`, `externe_id` aus OfficeWare |
| `person` | `personen` | `typ` person/firma, Anschrift, E-Mail, IBAN, `externe_id` |
| `person_bezug` | `personen_einheiten` | `rolle` hauptmieter/mieter/haupteigentuemer/eigentuemer, `gueltig_von/bis`, `mieternummer` — **deckungsgleich** |
| `kreditor` | `firmen` | `ust_idnr`, `kundennummer`, `spezialgebiet`, dazu `firmen_kontakte`, `firmen_objekte` |
| `objekt_zustaendigkeit` | `objekte.mitarbeiter_id`, `objekt_modul_zustaendigkeiten` | je Modul eine Person; `spezialgebiete` wie in der Schriftverkehr-Verteilung |
| `benutzer` | `profiles` | `user_id` = `auth.users`, Kürzel, E-Mail, aktiv |
| `vorgang` | `tasks`, `projekte`, `versicherung_schaeden` | drei Arten mit Objekt, Frist, Status; `projekte.budget_betrag` |

[ADR 0010](0010-realesos-einbindung.md) hat für RealesOS **Weg B**
beschlossen: Die DMS-Datenbank liegt als Schema `dms` **neben** dem
`public`-Schema des Wirts, in dessen Supabase-Projekt. Schritte 1 und 2
(Grundlage lokal, alles nach `dms`) sind getan; Schritte 3 bis 5 (Mandant
und Benutzer auf `tenants`/`profiles`, Stammdaten spiegeln, Anmeldung über
das Supabase-Token) stehen aus. Weg B setzt **einen** Wirt voraus. Mit zwei
Wirten in zwei Supabase-Projekten trägt er nur für einen.

## Optionen

**1 — Modul in Remas.** Das DMS wird Teil des Remas-Codes: Tabellen im
Remas-Supabase, Seiten als React-SPA mit deren Bausteinen, Logik in Edge
Functions, Dateien in Buckets. Vorteile: eine Anmeldung, eine Oberfläche,
Fremdschlüssel auf `objekte` und `tasks`. Nachteile, und sie sind nicht
klein:

- Der **Worker** passt nicht hinein. Texterkennung, Rendern, Extraktion und
  Barcode laufen minutenlang; Edge Functions haben Zeitlimits, und Lovable
  erlaubt keine fremden Pakete (tesseract, sharp, zxing, pg-boss). Ein
  eigener Prozess außerhalb von Remas wäre trotzdem nötig.
- Die **Nachweiskette** verliert ihre Grundlage. Supabase Storage kennt
  keine Objektsperre im Compliance-Modus ([ADR 0006](0006-objektsperre.md));
  Hash-Kette, Fassungen und erzeugte Verfahrensdokumentation hängen an
  Postgres-Funktionen mit festgenagelter Zeitzone und an S3. Als Modul wäre
  die GoBD-Zusage schwächer als heute.
- **Zwei Lebenszyklen.** Remas wird über Lovable weiterentwickelt, ein
  Werkzeug, das Code neu schreibt, mit 450 Migrationen in einem Jahr. Ein
  Archiv mit zehn Jahren Aufbewahrung sollte nicht in dem Repository liegen,
  das am schnellsten umgebaut wird.
- **Zwei Rechtemodelle.** Elf Rechte, Stempelrechte, Ablagen und
  Objektzuständigkeit in 208 Policies, gemessen gegen eine Million Belege,
  gegen Rollen und Modulrechte. Eines müsste weichen.
- **Ein Wirt.** Ein Modul in Remas bedient RealesOS nicht, und ein zweites
  Modul in RealesOS wäre ein zweites Archiv.

**2 — Eigene Anwendung mit Adapter je System.** Das DMS behält Datenbank,
Objektspeicher, Worker und Oberfläche. Je Wirt gibt es einen Adapter, der
dieselbe Schnittstelle erfüllt: Stammdaten lesen und in die DMS-Tabellen
spiegeln, Benutzer spiegeln, Vorgänge spiegeln. Die Anmeldung nimmt das
Supabase-Token des Wirts an. Der Wirt zeigt Belege über Links oder eine
eingebettete Ansicht und übergibt Uploads an den DMS-Posteingang. So sind
Amagno, DocuWare und d.velop gebaut: ein eigenes System, verbunden über
Schnittstellen und Einbettung. Nachteil: Der Spiegel ist eine Kopie und
kann nachhinken; ein Fremdschlüssel vom Beleg auf `tasks` ist nicht
möglich, nur eine Kennung.

**3 — Weg B je Wirt.** Eine DMS-Instanz je Supabase-Projekt, Schema `dms`
jeweils neben `public`. Das wäre Weg B verallgemeinert. Es löst die
Stammdatenfrage per `select` statt per Spiegel, aber: Worker und
Objektspeicher blieben ohnehin außerhalb; die DMS-Migrationen liefen in
einem Projekt, das Lovable verwaltet; ein Haus, das beide Systeme nutzt,
hätte zwei Archive; und RealesOS-Vorschrift und Remas-Konventionen
(Englisch gegen Deutsch) müssten beide eingehalten werden. Die Nähe zur
Datenbank des Wirts kauft wenig und bindet viel.

## Entscheidung

**Option 2.** Das DMS bleibt eine eigene Anwendung mit eigener Datenbank
und eigenem Objektspeicher. Die Verbindung zu einem Hausverwaltungssystem
ist ein **Adapter**, einer je System, hinter einer Schnittstelle, die der
Kern kennt — der Kern kennt kein bestimmtes System.

1. **Die Adapterschicht trägt.** `externe_id`, `sync_quelle` und
   `sync_stand` stehen seit der ersten Migration an `objekt`, teilweise an
   `kreditor` und `person`. Sie kommen an **alle** gespiegelten Tabellen:
   `einheit`, `person_bezug`, `objekt_zustaendigkeit`, `vorgang`, und an
   `benutzer` als Herkunft (`anbieter`/`externe_kennung` gibt es dort
   schon, sie bezeichnen den Anmeldeanbieter und bleiben). `sync_quelle`
   nennt das System (`remas`, `realesos`), `externe_id` die Kennung dort.
   Ein eindeutiger Index auf `(mandant_id, sync_quelle, externe_id)` macht
   jeden Durchgang idempotent.
2. **Gespiegelt wird nur gelesen, und nie gelöscht.** Der Wirt führt die
   Stammdaten; das DMS schreibt nichts zurück. Was der Wirt deaktiviert oder
   löscht, wird im DMS **inaktiv**, nie entfernt — der Beleg überlebt das
   Objekt, die Mietersicht hängt an Zeiträumen, die bleiben müssen. Ein
   Kreditorvorschlag im DMS bleibt, was er ist: ein Vorschlag an den Menschen,
   der ihn dann im Wirt anlegt oder im DMS übernimmt.
3. **Die Zuordnung für Remas** steht in der Tabelle oben. Festgelegt:
   `personen_einheiten` → `person_bezug` mit `art` aus `rolle`
   (Hauptmieter und Mieter → Mieter, Haupteigentümer und Eigentümer →
   Eigentümer, die Hauptrolle als Merkmal), `gueltig_von/bis` unverändert;
   `firmen` → `kreditor` mit `ust_id` aus `ust_idnr` und `externe_id`;
   die IBAN einer Firma kennt Remas nicht, `kreditor_bankverbindung` bleibt
   DMS-Sache und damit der Betrugsschutz (wie bei RealesOS, ADR 0010 Punkt
   3); `objekte.mitarbeiter_id` → `objekt_zustaendigkeit` mit `art =
   'verantwortlich'`, `objekt_modul_zustaendigkeiten` → eine Zeile je Modul
   mit `art` aus dem Modulkürzel; `profiles` → `benutzer` (Name, Kürzel,
   E-Mail, aktiv) **ohne Rechte** — Rollen, Stempelrechte und Ablagen
   vergibt das DMS, ein Wirt kennt sie nicht. Die Zuordnung für RealesOS
   folgt derselben Schnittstelle aus `objects`, `units`, `persons`,
   `business_partners`, `unit_occupancies`/`occupancy_tenants`,
   `unit_ownerships`/`ownership_owners`.
4. **Der Durchgang läuft im Worker**, periodisch und auf Abruf, je Mandant
   unter dessen Einstellungen (Quelle, Projekt-URL, Name der
   Umgebungsvariablen mit dem Schlüssel — **kein Geheimnis in der
   Datenbank**, dieselbe Bauart wie `eingangsquelle`). Er schreibt als
   security definer mit handgeschriebenem Mandantenfilter, weil der Worker
   keinen Benutzer hat; `sync_stand` je Zeile sagt, wann sie zuletzt
   gesehen wurde. Ein Durchgang, der die Quelle nicht erreicht, meldet das
   in den Fehlerkorb und lässt den Spiegel stehen.
5. **Anmeldung über das Token des Wirts.** Der Next-Server nimmt das
   Supabase-JWT eines angebundenen Projekts an, prüft es gegen dessen
   Schlüssel und sucht den Benutzer über `(sync_quelle, externe_id =
   profiles.user_id)`. Gefunden: serverseitige Sitzung wie bisher
   ([ADR 0004](0004-anmeldung.md)); nicht gefunden oder ohne Rolle: der
   Hinweis, den es heute schon gibt. Es wird **kein** Benutzer angelegt —
   der Spiegel hat ihn angelegt oder nicht. Entra bleibt als zweiter Weg.
6. **Vorgänge werden gespiegelt, nicht geführt.** Die Tabelle `vorgang`
   (seit der ersten Migration, bis heute ohne Schreiber) wird der Spiegel
   der Vorgänge des Wirts: `art` aus der Quelle (`aufgabe`, `projekt`,
   `schaden`), `bezeichnung`, `status`, `eroeffnet_am`, `abgeschlossen_am`,
   `objekt_id` über den gespiegelten Bezug. `dokument.vorgang_id` ist der
   Anker: Ein Beleg zeigt seinen Vorgang, die Belegsuche filtert danach,
   und ein Link aus dem Wirt auf `/belege?vorgang=<externe_id>` zeigt alle
   Belege eines Vorgangs. Welche Richtungen darüber hinaus gelten (DMS löst
   Vorgang aus, DMS-Aufgaben in der Aufgabenliste des Wirts, Prüfung gegen
   Projektbudget), ist **offen** und steht unten.
7. **Einbettung statt Modul.** Der Wirt zeigt Belege über Deep Links
   (`/beleg/<id>`, `/belege?objekt=…`, `/belege?vorgang=…`) in einem
   Frame oder neuem Fenster; die DMS-Sitzung entsteht aus dem Token (Punkt
   5). Uploads aus dem Wirt gehen über einen **HTTP-Eingang** mit
   Mandantenschlüssel in denselben `dokumentAufnehmen` wie Upload, Ordner
   und Mail — ein zweiter Eingangsweg liefe auseinander. Der Eingangskanal
   heißt nach dem Wirt, damit der Beleg für immer sagt, woher er kam.
8. **ADR 0010 wird angepasst, nicht aufgehoben.** Schritte 1 und 2 (Schema
   `dms`, RealesOS-Grundlage lokal) bleiben nützlich: Das Schema ist der
   Namensraum des DMS, die Grundlage die Entwicklungsdatenbank für den
   RealesOS-Adapter. Schritt 3 entfällt in seiner harten Form: `mandant`
   bleibt eigene Tabelle und zeigt **nicht** per Fremdschlüssel auf
   `public.tenants`, sondern trägt `sync_quelle`/`externe_id` wie jedes
   andere Stammdatum. Schritte 4 und 5 laufen über den Adapter dieses ADR.
   Die Vorschrift von RealesOS verlangt ein Modul; die Abweichung ist mit
   dem RealesOS-Team zu besprechen und in
   [INTEGRATION.md § 14](../realesos/INTEGRATION.md) einzutragen.

## Was dieses ADR nicht entscheidet

Diese Fragen prägen den Adapter, nicht seine Bauart. Sie werden vor der
jeweiligen Umsetzung beantwortet und hier nachgetragen oder bekommen ein
eigenes ADR.

- **E-1 Beide Wirte zugleich? — entschieden 26.12.2026: ein Wirt je Mandant.**
  Die Tabelle `anbindung` erlaubt je Mandant genau eine aktive Quelle
  (eindeutiger Index auf `mandant_id where aktiv`). Dasselbe Objekt aus zwei
  Systemen zusammenzuführen ist damit kein Fall; braucht ein Haus später
  beide Wirte, bekommt das ein eigenes ADR zur Zusammenführung, und bis
  dahin ist nichts verbaut. Die Bauart (`sync_quelle` je Zeile) bleibt
  offen dafür.
- **E-2 Quelle der Stammdaten — entschieden 26.12.2026: immer der Wirt, nie
  das System dahinter.** Remas importiert aus OfficeWare per ZIP mit
  Excel-Export und Stammdaten-XML, von Hand ausgelöst; OfficeWare bietet
  keine lebende Schnittstelle. Das DMS liest Remas über Supabase: Der Wirt
  hat die Daten schon zusammengeführt, vergibt die Kennungen, an denen
  Vorgänge und Aufgaben hängen, und ist periodisch abfragbar. Ein zweiter
  Importpfad aus OfficeWare baute die Importlogik von Remas nach, und zwei
  Kopien desselben Exports laufen auseinander. Der Preis ist bekannt: Ein
  Objekt gibt es im DMS erst, wenn Remas es kennt. Dieselbe Regel gilt für
  RealesOS und jeden weiteren Wirt.
- **E-3 Schadensbelege.** Remas führt Angebote und Rechnungen zu Schäden in
  einem eigenen Kanban mit KI-Auslese. Ob das DMS diese Belege übernimmt
  und Remas nur verweist, oder beide nebeneinander laufen und das DMS
  archiviert, was Remas entschieden hat.
- **E-4 Posteingang.** Remas gleicht Outlook ab und führt `korrespondenz`;
  das DMS hat Mailquellen und Schriftverkehr. Wer der Posteingang des
  Hauses ist und was an wen übergeben wird.
- **E-5 Richtungen am Vorgang.** Beleg zeigt Vorgang (entschieden); DMS
  löst Vorgang aus; Vorgang als Akte im DMS; DMS-Aufgaben in der
  Aufgabenliste des Wirts.
- **E-6 Projektbudget.** Ob ein Beleg gegen `projekte.budget_betrag`
  geprüft wird und mit welcher Härte (Hinweis oder Befund).
- **E-7 Zahlungsübergabe.** Ob die Kontierung des DMS an OfficeWare oder
  den Wirt übergeben wird, und in welchem Format.
- **E-8 Reihenfolge.** Vorschlag: Stammdaten-Adapter Remas → Anmeldung →
  Vorgänge → RealesOS-Adapter.

## Abweichungen bei der Umsetzung (26.12.2026)

Das Grundgerüst (Migration 20261226120000, `src/anbindung/`) weicht an
vier Stellen von der Entscheidung oben ab, jede beim Bauen gefunden:

- **Der Durchgang läuft unter dem Einrichter**, nicht als security definer
  mit handgeschriebenem Mandantenfilter. Unter `alsBenutzer(angelegt_von)`
  bleibt jede Schreibpolicy wirksam — Stammdaten mit `stammdaten_pflegen`,
  Benutzer mit `benutzer_verwalten` —, und ein gesperrter Einrichter hält
  die Anbindung sichtbar an, wie bei einer Eingangsquelle. Security definer
  sind nur `anbindungen_faellig`, `anbindung_lauf_vermerken` (prüft den
  Mandanten des Aufrufers) und `anbindung_stillstand_vermerken`. Fehlt dem
  Einrichter `benutzer_verwalten`, werden die Benutzer ausgelassen und der
  Lauf trägt einen Befund; er bricht nicht ab.
- **`objekt_zustaendigkeit.art`** erlaubt nur `hauptverantwortlich` und
  `vertretung`; `objekte.mitarbeiter_id` wird zur Hauptverantwortung. Die
  Zuständigkeiten je Modul (`objekt_modul_zustaendigkeiten`) werden im
  Grundgerüst nicht gespiegelt — kein Abnehmer im DMS.
- **Der Mandant des Wirts steht an `anbindung.externer_mandant`**, nicht an
  `mandant`. `mandant` bekommt keine Adapterspalten.
- **`vorgang.art`** wurde um `aufgabe` und `projekt` erweitert;
  Schadensfälle heißen weiter `schadensfall`. Die externe Kennung trägt die
  Art als Präfix (`task:`, `projekt:`, `schaden:`), weil drei Tabellen
  von Remas in eine Tabelle des DMS laufen.

Ergänzt gegenüber der Entscheidung: Ein von Hand angelegtes Objekt mit
derselben Objektnummer (ebenso Einheit im Objekt, Benutzer über die
E-Mail) wird beim ersten Lauf **an den Wirt gebunden**, nicht verdoppelt —
an ihm hängen Belege. Ein Kreditor im Stand `gesperrt` bleibt gesperrt,
auch wenn der Wirt die Firma aktiv nennt (Betrugsschutz ist eine
Entscheidung des Hauses).

Aus dem Review des Grundgerüsts: Die Anbindung nennt nur Variablen mit
Präfix `DMS_ANBINDUNG_` und nur Supabase-Projekte als Adresse (oder Hosts
aus `DMS_ANBINDUNG_HOSTS`), beides beim Anlegen und im Worker geprüft —
sonst wäre sie ein Weg, jedes Geheimnis des Workers an jede Adresse zu
schicken. Ein Mandant im Wirt gehört zu höchstens einem Haus (zweiter
eindeutiger Index neben E-1). Eine leere Antwort der Quelle beendet nichts.

## Umsetzung von Punkt 5: Anmeldung über das Token des Wirts (26.12.2026)

Migration 20261226130000, `src/anmeldung/wirt.ts`, Route
`/api/anmeldung/wirt`. Gebaut wie entschieden, mit vier Festlegungen, die
die Entscheidung offen ließ:

- **Übergabe als Formular, nicht als Link — und nur als Formular.** Der
  Wirt schickt den Browser mit einem POST (`token`, `weiter`) zum DMS; die
  Antwort ist ein 303 mit dem Sitzungscookie. Ein Token in der Adresszeile
  stünde in Serverlog und Chronik. Ein Bearer-Weg per `fetch` wurde im
  Review verworfen: Er bräuchte CORS mit Anmeldedaten und baute die
  Herkunftsprüfung an einer Stelle um, die niemand im Blick hat. Eine schon
  laufende DMS-Sitzung im selben Browser endet vorher (auch im
  Entra-Rückweg nachgezogen) — sonst bliebe sie serverseitig offen, ohne
  dass ein Cookie noch auf sie zeigt.
- **Aussteller und Herkunft wählen eine Zeile.** Die Anbindung trägt den
  Ursprung der Oberfläche des Wirts (`anbindung.oberflaeche`, gespeichert
  wie der Browser den `Origin` schickt). Aussteller des ungeprüften Tokens
  **und** `Origin` der Anfrage wählen zusammen genau eine aktive Zeile; die
  Benutzersuche (`dms.wirt_anmeldung_aufloesen(anbindung_id, sub)`) bleibt
  im Haus dieser Zeile. Vom Reviewer gefunden: Zwei Häuser dürfen dasselbe
  Projekt nutzen, und hätte der Aussteller allein gewählt und die Suche über
  alle Häuser der Adresse gereicht, hätte Haus B mit eigenem HS256-Geheimnis
  ein Token für einen Benutzer von Haus A signieren können. Dazu zwei Regeln
  im Trigger `anbindung_anmeldung_schutz`: Alle aktiven Anbindungen
  derselben Adresse tragen **dieselbe** `jwt_variable` (das Geheimnis gehört
  zum Projekt, nicht zum Haus), und Oberfläche und JWT-Variable setzt nur,
  wer **Benutzer verwalten** darf — wer bestimmt, mit welchem Token man
  hereinkommt, bestimmt, wer hereinkommt. Ohne Herkunft gibt es keine
  Anmeldung (Login-CSRF); ohne eingetragene Oberfläche keine über diesen
  Wirt — eine Anbindung ist erst einmal nur ein Spiegel.
- **Zwei Schlüsselwege.** Supabase-Projekte signieren asymmetrisch
  (ES256/RS256, Schlüssel aus `<adresse>/auth/v1/.well-known/jwks.json`,
  je Prozess einmal geholt und bei unbekannter Kennung nachgeladen) oder
  noch symmetrisch (HS256 mit dem JWT-Geheimnis des Projekts). Für Letzteres
  trägt die Anbindung den **Namen** einer Umgebungsvariablen
  (`anbindung.jwt_variable`, Präfix `DMS_ANBINDUNG_`, von der Datenbank
  erzwungen), nie den Wert. Der Algorithmus ist je Weg festgelegt; ein mit dem
  Geheimnis signiertes Token zählt nicht für einen JWKS-Wirt.
- **Der Treffer muss eindeutig sein.** Zwei Benutzer mit derselben Kennung
  im selben Haus wären ein Fehler des Spiegels, und dann gibt es keine
  Anmeldung — lieber keine als die falsche. `aktiv` wird dort nicht
  gefiltert, damit der Anmeldeweg „gesperrt" statt „unbekannt" sagt. Ein
  gesperrter **Einrichter** der Anbindung hält den Spiegel an, nicht die
  Anmeldung: Die Schranke für den Einzelnen bleibt `benutzer.aktiv`, und wer
  im Wirt entfernt wurde, bekommt dort kein Token mehr. Der Anmeldeweg prüft
  Adresse und Variablennamen aus der Zeile noch einmal, bevor er ein JWKS
  holt oder ein Geheimnis liest; Netz- und Schlüsselfehler stehen im
  Protokoll als eigene Klasse (`schluessel_nicht_erreichbar`), getrennt vom
  ungültigen Token. Bewusst hingenommen wie bei Entra: Wer ein gültiges Token
  seines Wirts hat, erfährt über „unbekannt", ob seine Kennung gespiegelt ist.

Dazu ein dritter Anbieter für `anbieter()`: `DMS_ANMELDUNG=wirt` für ein
Haus, dessen Benutzer alle aus der Hausverwaltung kommen. Er meldet niemanden
an; die Anmeldeseite verweist auf die Hausverwaltung. Ausdrücklich gewählt,
nie Rückfall — ADR 0004 bleibt: Ohne Einrichtung startet die Anwendung nicht.
Die Sitzung trägt als Anbieter den Namen der Quelle (`remas`), das
Anmeldeprotokoll Fehlerklassen ohne Tokenteile und Kennungen.

## Konsequenzen

- **Neues Modul `src/anbindung/`** mit einer Schnittstelle
  (`Stammdatenquelle`: Objekte, Einheiten, Personen, Bezüge, Firmen,
  Zuständigkeiten, Benutzer, Vorgänge als Iteratoren) und je Wirt einer
  Umsetzung (`remas`, `realesos`). Der Spiegeldurchgang (`spiegeln`) ist
  quellenunabhängig und wird gegen eine **erfundene** Quelle getestet — die
  Tests brauchen keine Remas-Datenbank. Jede Lesefunktion des Spiegels hat
  ihren Mandantentest (CLAUDE.md).
- **Eine Migration** ergänzt `sync_quelle`/`externe_id`/`sync_stand` an
  `einheit`, `person_bezug`, `objekt_zustaendigkeit`, `vorgang`, `benutzer`
  und `mandant`, mit eindeutigem Index je Tabelle, und legt die Tabelle
  `anbindung` an (Stammdatum je Mandant: Quelle, Projekt-URL, Name der
  Schlüsselvariablen, aktiv; beide Policies, Schreiben mit
  `stammdaten_pflegen`). Einordnung im Verzeichnis der
  Verarbeitungstätigkeiten ist Pflicht.
- **Der Spiegel ist gewöhnliches Stammdatum.** Policies, Oberfläche und
  Tests behandeln ein gespiegeltes Objekt wie ein von Hand angelegtes; die
  Stammdatenseiten zeigen Herkunft und Stand und sperren die Felder, die
  der Wirt führt.
- **`vorgang` bekommt endlich Schreiber**, und `einsicht_gewaehrung.vorgang_id`
  wird dadurch wirksam: Eine Einsicht auf einen Vorgang zeigt dessen
  Belege.
- **Die Anmeldung bekommt einen dritten Weg** neben Entra und Entwicklung:
  Supabase-JWT eines angebundenen Projekts. Die Prüfung des Tokens läuft
  gegen den JWKS-Endpunkt oder das Projektgeheimnis des Wirts, aus der
  Umgebung.
- **Kein Fremdschlüssel über Systemgrenzen.** Wer einen braucht, hat die
  Grenze falsch gezogen; der Spiegel ist die Grenze.
- **Für RealesOS** entfällt der Umbau von `mandant` auf `public.tenants`;
  INTEGRATION.md § 14 bekommt die Ausnahme „eigene Datenbank, Anbindung
  über Adapter". Die lokale RealesOS-Grundlage bleibt als
  Entwicklungsquelle für den zweiten Adapter.
- **Was offen bleibt** (E-1 bis E-8) wird nicht durch Bauen entschieden:
  Der erste Adapter spiegelt Stammdaten und Benutzer; Schadensbelege,
  Posteingang und die weiteren Richtungen am Vorgang warten auf ihre
  Antwort.
