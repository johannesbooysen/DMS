# Stand des Systems

<!-- ERZEUGT von scripts/stand-erzeugen.mjs -- nicht von Hand bearbeiten. -->
<!-- Neu schreiben mit: npm run docs:stand -->

Diese Datei ist der Einstieg fuer Agenten und beantwortet, was im Repository
vorhanden ist. Das *Warum* steht in [konzept.md](konzept.md) und den
[Architekturentscheidungen](adr/), das *Wie bediene ich es* im
[Handbuch](handbuch.md).

Auf einen Blick: 88 Tabellen, 226 Policies,
150 Module, 1314 Testfaelle in 81 Dateien,
13 Architekturentscheidungen, 3 markierte offene Stellen.

## Befehle

| Befehl | Wirkung |
|---|---|
| `npm run dev` | `concurrently -n web,worker -c blue,magenta "next dev" "tsx watch src/worker/index.ts"` |
| `npm run dev:web` | `next dev` |
| `npm run dev:worker` | `tsx watch src/worker/index.ts` |
| `npm run build` | `next build` |
| `npm run start` | `next start` |
| `npm run worker` | `tsx src/worker/index.ts` |
| `npm run test` | `vitest run` |
| `npm run test:watch` | `vitest` |
| `npm run lint` | `eslint .` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run docs:stand` | `node scripts/stand-erzeugen.mjs` |
| `npm run docs:check` | `node scripts/doku-pruefen.mjs` |
| `npm run docs:entwicklung` | `node scripts/entwicklung-erzeugen.mjs` |
| `npm run docs:ablagen` | `node scripts/ablagestruktur-erzeugen.mjs` |
| `npm run verfahrensdoku` | `node scripts/verfahrensdoku-erzeugen.mjs` |
| `npm run verfahrensdoku:freigeben` | `tsx scripts/verfahrensdoku-freigeben.ts` |
| `npm run db:start` | `supabase start` |
| `npm run db:stop` | `supabase stop` |
| `npm run db:new` | `supabase migration new` |
| `npm run db:migrate` | `supabase migration up` |
| `npm run db:reset` | `supabase db reset` |
| `npm run db:leicht` | `node scripts/db-leicht.mjs` |
| `npm run db:leicht:reset` | `node scripts/db-leicht.mjs reset` |
| `npm run speicher:start` | `docker run -d --name dms-minio -p 9000:9000 -p 9001:9001 -e MINIO_ROOT_USER=dmsminio -e MINIO_ROOT_PASSWORD=dmsminio123 quay.io/minio/minio:latest server /data --console-address ":9001"` |
| `npm run speicher:stop` | `docker rm -f dms-minio` |
| `npm run objektakte` | `tsx scripts/objektakte.ts` |
| `npm run sicherung` | `tsx scripts/sicherung.ts` |
| `npm run sicherung:pruefen` | `tsx scripts/sicherung-pruefen.ts` |
| `npm run e2e` | `playwright test --grep-invert @bilder` |
| `npm run e2e:ui` | `playwright test --ui` |
| `npm run betrieb:pruefen` | `tsx scripts/lebenszeichen-pruefen.ts` |
| `npm run inbetriebnahme` | `tsx scripts/inbetriebnahme.ts` |
| `npm run uebernahme` | `tsx scripts/uebernahme.ts` |
| `npm run verzeichnis` | `node scripts/verzeichnis-erzeugen.mjs` |
| `npm run einrichten` | `tsx scripts/einrichten.ts` |
| `npm run vorschau` | `node scripts/vorschau.mjs` |
| `npm run bilder` | `playwright test --grep @bilder` |
| `npm run vorschau:befuellen` | `tsx scripts/vorschau-befuellen.ts` |

## Migrationen

### `supabase/migrations/00000000000000_realesos_public_baseline.sql`

=============================================================================


### `supabase/migrations/20260828100000_kern.sql`

Kernschema: Stammdaten, Dokumentenkern, Workflow-Engine

Tabellen: `mandant`, `benutzer`, `gruppe`, `gruppe_mitglied`, `spezialgebiet`, `kontenrahmen`, `umlageschluessel`, `ordnungsgruppe`, `konto`, `belegmerkmal`, `zahlungsweg`, `objekt`, `objekt_zustaendigkeit`, `spezialgebiet_zustaendigkeit`, `kreditor`, `kreditor_bankverbindung`, `vertrag`, `prozessdefinition`, `prozessstufe`, `prozess_override`, `stempeltyp`, `stempel_recht`, `vorgang`, `dokument`, `dokument_datei`, `dokument_seite`, `dokument_merkmal`, `extraktion_feld`, `rechnung_fakten`, `dokument_beziehung`, `dokument_lauf`, `aufgabe`, `stempel_ereignis`, `klaerung`, `zuweisung_ereignis`

Funktionen: `app.stempel_kette`, `app.nur_anfuegen`, `app.freigabe_hash`


### `supabase/migrations/20260828100100_rls.sql`

Berechtigungen: Row Level Security

Funktionen: `app.mein_benutzer`, `app.mein_mandant`, `app.meine_objekte`, `app.meine_gruppen`, `app.meine_spezialgebiete`

Policies: 36

### `supabase/migrations/20260828120000_einheit_person_kontierung.sql`

Einheit, Person, zeitbezogene Belegeinsicht und Kontierung mit Split

Tabellen: `einheit`, `person`, `person_bezug`, `kontierung`, `kontierung_35a`

Funktionen: `app.kontierung_summe_stimmt`, `app.umlageflag_pflegen`, `app.belege_fuer_mieter`

Policies: 5

### `supabase/migrations/20260830100000_rollen.sql`

Rollenmodell

Tabellen: `rolle`, `rolle_recht`, `benutzer_rolle_objekt`

Funktionen: `app.meine_objekte`, `app.darf`

Policies: 3

### `supabase/migrations/20260830110000_zeitraum_pruefregeln.sql`

Nachgezogene Pruefregel auf datierten Zustaendigkeiten


### `supabase/migrations/20260830120000_prozessknoten.sql`

Workflow als Blockbaum

Tabellen: `prozessknoten`

Funktionen: `app.prozessbaum_pruefen`

Policies: 1

### `supabase/migrations/20260830130000_stufe_stempeltyp.sql`

Welche Stempel sind an welcher Stufe moeglich?

Tabellen: `prozessstufe_stempeltyp`

Funktionen: `app.moegliche_stempel`

Policies: 1

### `supabase/migrations/20260830140000_aufgabe_rolle.sql`

Aufgaben an eine Rolle


### `supabase/migrations/20260831100000_prozess_entwurf.sql`

Entwurf und Aktivierung einer Prozessfassung

Tabellen: `prozessdefinition_ereignis`

Policies: 2

### `supabase/migrations/20260831110000_delegation.sql`

Vertretung: Aufgaben weitergeben, Rechte nicht

Tabellen: `delegation`

Funktionen: `app.vertretung_fuer`

Policies: 3

### `supabase/migrations/20260831120000_plausibilitaet.sql`

Plausibilitaet: Befunde festhalten

Tabellen: `plausibilitaet_befund`

Policies: 1

### `supabase/migrations/20260831130000_lernspeicher.sql`

Lernspeicher

Tabellen: `zuordnungs_merkmal`, `kontierungs_muster`, `korrektur_ereignis`

Policies: 4

### `supabase/migrations/20260831140000_zuordnungssicht.sql`

Belege ohne Objektzuordnung sichtbar machen

Policies: 1

### `supabase/migrations/20260831150000_zuordnungstreffer.sql`

Zuordnungstreffer unabhaengig von der Objektsichtbarkeit

Funktionen: `app.zuordnungstreffer`


### `supabase/migrations/20260831160000_dokument_policies_trennen.sql`

Lesen und Schreiben am Dokument trennen

Policies: 4

### `supabase/migrations/20260831170000_dokument_zuordnen.sql`

Zuordnen als eigene Handlung

Funktionen: `app.dokument_zuordnen`


### `supabase/migrations/20260831180000_anmeldung.sql`

Anmeldung: Identitaet, Sitzung, Protokoll

Tabellen: `sitzung`, `anmelde_ereignis`

Funktionen: `app.sitzung_aufloesen`, `app.identitaet_aufloesen`, `app.sitzung_anlegen`, `app.sitzung_beenden`, `app.sitzungen_widerrufen`, `app.anmeldung_protokollieren`

Policies: 2

### `supabase/migrations/20260831190000_zahlung.sql`

Zahlungsuebergabe und die harte Sperre davor

Tabellen: `zahlung`

Funktionen: `app.stempel_hash_setzen`, `app.gueltige_freigaben`, `app.freigaben_nachpruefen`, `app.zahlung_moeglich`

Policies: 1

### `supabase/migrations/20260831200000_archiv.sql`

Archivierung, Aufbewahrung, Einschraenkung

Tabellen: `aufbewahrungsfrist`, `archiv_eintrag`, `einschraenkung`

Funktionen: `app.aufbewahrung_bis`, `app.archiv_eintrag_schutz`, `app.einschraenkung_spiegeln`, `app.archiv_unveraenderlich`, `app.archiv_satellit_schutz`, `app.dokument_archivieren`, `app.dokument_stornieren`, `app.verarbeitung_einschraenken`, `app.loeschkandidaten`

Policies: 4

### `supabase/migrations/20260831210000_policies_initplan.sql`

Die Policies rufen ihre Funktionen je Zeile auf -- und das kostet Minuten

Policies: 49

### `supabase/migrations/20260831220000_einsicht.sql`

Externe Belegeinsicht: Eigentuemer, Beirat, Mieter

Tabellen: `einsicht_gewaehrung`, `zugriff_protokoll`

Funktionen: `app.einsicht_aufloesen`, `app.einsicht_belege`, `app.einsicht_darf_beleg`, `app.einsicht_datei`, `app.einsicht_protokollieren`, `app.einsicht_gewaehren`, `app.einsicht_widerrufen`

Policies: 2

### `supabase/migrations/20260831230000_nebenlauf.sql`

Nebenlaeufe: Wartecontainer und Bauteile

Tabellen: `wartecontainer`, `bauteil`

Funktionen: `app.gewaehrleistung_offen`, `app.warten_beginnen`, `app.warten_beenden`, `app.wartecontainer_faellig`

Policies: 2

### `supabase/migrations/20260831240000_stapel.sql`

Posteingang: Stapelscan mit Belegtrennung

Tabellen: `stapel`, `stapel_seite`

Funktionen: `app.stapel_gruppieren`, `app.stapel_trennen`

Policies: 2

### `supabase/migrations/20260831250000_postausgang.sql`

Postausgang: Vorlagen und Ausgangsbuch

Tabellen: `vorlage`, `ausgang`

Funktionen: `app.ausgang_anlegen`, `app.ausgang_vermerken`, `app.ausgang_offen`, `app.vorlagen_grundbestand`, `app.vorlagen_beim_mandanten`

Policies: 4

### `supabase/migrations/20260831260000_ausgang_fluechtig.sql`

Fluechtige Ausgaenge: der Text verschwindet nach dem Senden

Funktionen: `app.ausgang_anlegen`, `app.ausgang_vermerken`, `app.ausgang_offen`


### `supabase/migrations/20260901100000_fehlerkorb.sql`

Fehlerkorb der Verarbeitungsqueue

Tabellen: `verarbeitungsfehler`

Funktionen: `app.verarbeitungsfehler_melden`, `app.verarbeitungsfehler_erledigen`, `app.aufbereitung_haengt`

Policies: 2

### `supabase/migrations/20260901120000_layer.sql`

Layer: Stempel, Notizen, Hervorhebungen, Schwaerzungen (Konzept 16)

Tabellen: `dokument_layer`

Funktionen: `app.layer_unveraenderlich`, `app.stempelplatz`, `app.stempel_layer_setzen`, `app.layer_anlegen`, `app.layer_ausblenden`

Policies: 3

### `supabase/migrations/20260901130000_einsicht_layer.sql`

Layer in der externen Einsicht

Funktionen: `app.einsicht_layer`, `app.hat_schwaerzung`


### `supabase/migrations/20260901140000_einsicht_seite.sql`

Layer und Seitenmasse in **einem** Aufruf

Funktionen: `app.einsicht_layer`


### `supabase/migrations/20260901160000_eingangsquelle.sql`

Eingangskanaele: ueberwachter Ordner und Mailpostfach

Tabellen: `eingangsquelle`, `eingang_geholt`

Funktionen: `app.eingangsquellen_faellig`, `app.eingangsquelle_vermerken`, `app.eingang_schon_geholt`, `app.eingang_vormerken`

Policies: 4

### `supabase/migrations/20260901170000_eingangsquelle_traeger.sql`

Unter wessen Rechten eine Eingangsquelle arbeitet

Funktionen: `app.eingangsquellen_faellig`


### `supabase/migrations/20260901180000_eingang_geholt_praefix.sql`

Eine Nachricht gilt als geholt, wenn eines ihrer Teile geholt wurde

Funktionen: `app.eingang_schon_geholt`


### `supabase/migrations/20260902100000_objektsperre.sql`

===========================================================================

Funktionen: `app.archiv_eintrag_schutz`, `app.objektsperre_offen`, `app.objektsperre_vermerken`


### `supabase/migrations/20260902140000_verfahrensdoku.sql`

===========================================================================

Tabellen: `verfahrensdokumentation`

Funktionen: `app.verfahrensdoku_gueltig`, `app.verfahrensdoku_freigeben`, `app.archiv_ohne_verfahrensdoku`

Policies: 2

### `supabase/migrations/20260902160000_auswertungen.sql`

===========================================================================

Funktionen: `app.durchlaufzeiten`, `app.skonto_verluste`, `app.skonto_summe`, `app.aelteste_offene`


### `supabase/migrations/20260902180000_schriftverkehr.sql`

===========================================================================

Tabellen: `schriftverkehr_fakten`

Funktionen: `app.freigabe_hash`

Policies: 1

### `supabase/migrations/20260902200000_sicherung.sql`

===========================================================================

Funktionen: `app.stempel_kette`, `app.freigabe_hash`, `app.kette_pruefen`, `app.schutz_pruefen`


### `supabase/migrations/20260903100000_stammdaten_rechte.sql`

===========================================================================

Funktionen: `app.darf_stammdaten`, `app.darf_benutzer`, `app.bankverbindung_verifizieren`, `app.rechtetraeger`, `app.bankverbindung_bestaetigung`

Policies: 26

### `supabase/migrations/20260903120000_vorlagen_rechte.sql`

===========================================================================

Funktionen: `app.vorlage_aenderung`

Policies: 2

### `supabase/migrations/20260903140000_loeschen.sql`

===========================================================================

Tabellen: `loeschung`

Funktionen: `app.loeschung_faellig`, `app.loeschung_schutz`, `app.archiv_unveraenderlich`, `app.archiv_satellit_schutz`, `app.archiv_eintrag_schutz`, `app.loeschfaellig`, `app.dokument_endgueltig_loeschen`, `app.loeschung_dateien_offen`, `app.loeschung_datei_vermerken`

Policies: 1

### `supabase/migrations/20260907100000_benachrichtigung.sql`

===========================================================================

Tabellen: `benachrichtigung`

Funktionen: `app.aufgaben_zaehler`, `app.benachrichtigung_faellig`, `app.benachrichtigung_vermerken`, `app.vorlagen_grundbestand`

Policies: 1

### `supabase/migrations/20260907140000_lebenszeichen.sql`

===========================================================================

Tabellen: `betrieb_lebenszeichen`

Funktionen: `app.lebenszeichen_setzen`, `app.lebenszeichen`

Policies: 1

### `supabase/migrations/20260908100000_notfallzugriff.sql`

===========================================================================

Tabellen: `notfallzugriff`

Funktionen: `app.notfallzugriff_schutz`, `app.meine_objekte`, `app.darf`, `app.notfallzugriff_offen`

Policies: 3

### `supabase/migrations/20260909100000_konfigurationsrechte.sql`

===========================================================================

Funktionen: `app.darf_prozess`

Policies: 18

### `supabase/migrations/20260911100000_kategorie_automatik.sql`

---------------------------------------------------------------------------

Funktionen: `app.dokument_spezialgebiet_ableiten`


### `supabase/migrations/20260911110000_kategorie_steuerung_recht.sql`

---------------------------------------------------------------------------

Funktionen: `app.kategorie_ablauf_recht`


### `supabase/migrations/20260916100000_ausfuehrbarkeit.sql`

---------------------------------------------------------------------------

Funktionen: `app.prozessbaum_pruefen`


### `supabase/migrations/20260922100000_zuordnung_begruendung.sql`

---------------------------------------------------------------------------

Funktionen: `app.dokument_zuordnen`


### `supabase/migrations/20260922120000_stempel_verschieben.sql`

---------------------------------------------------------------------------

Tabellen: `layer_position_ereignis`

Funktionen: `app.layer_position_unveraenderlich`, `app.stempel_verschiebbar`, `app.stempel_lage_pruefen`, `app.layer_unveraenderlich`, `app.layer_position_protokollieren`, `app.stempel_verschieben`, `app.stempel_layer_setzen`

Policies: 1

### `supabase/migrations/20260922140000_vier_augen.sql`

---------------------------------------------------------------------------

Funktionen: `app.vier_augen_grund`, `app.vier_augen_pruefen`, `app.moegliche_stempel`, `app.prozessbaum_pruefen`


### `supabase/migrations/20260923100000_stempel_gestaltung.sql`

---------------------------------------------------------------------------

Funktionen: `app.stempel_feldwert`, `app.stempel_layer_setzen`


### `supabase/migrations/20260923120000_gespeicherte_suche.sql`

---------------------------------------------------------------------------

Tabellen: `gespeicherte_suche`

Policies: 1

### `supabase/migrations/20260924100000_sicherungs_probe.sql`

===========================================================================

Tabellen: `sicherungs_probe`

Funktionen: `app.letzte_sicherungsprobe`, `app.schutz_pruefen`

Policies: 1

### `supabase/migrations/20260925100000_uebernahme.sql`

===========================================================================

Tabellen: `uebernahme_eintrag`

Funktionen: `app.schutz_pruefen`

Policies: 2

### `supabase/migrations/20260926100000_systemaktion.sql`

Systemaktionen (Konzept 8.4, 10, 11): eine Stufe, die niemand stempelt


### `supabase/migrations/20260926110000_kontierung_35a_schutz.sql`

Die Angaben nach Paragraf 35a EStG (Konzept 6, 13): Erfassung an der

Funktionen: `app.archiv_35a_schutz`


### `supabase/migrations/20260926120000_kreditor_email.sql`

Der Kreditor bekommt eine E-Mail-Adresse -- damit die Systemaktion


### `supabase/migrations/20260926130000_eskalation.sql`

Eskalation (Konzept 8, 17): Eine Aufgabe, die ueber der Frist liegt,

Funktionen: `app.eskalation_durchgang`


### `supabase/migrations/20260927100000_mahnung_sperre.sql`

Die Zahlungssperre kennt die Belegart: Eine Mahnung wird nie separat

Funktionen: `app.zahlung_moeglich`


### `supabase/migrations/20260927110000_klaerung_ausgang.sql`

Der Weg aus der Klaerung (Konzept 8.5): der naechste Stempel an der

Funktionen: `app.moegliche_stempel`


### `supabase/migrations/20260928100000_pflichtfeld.sql`

Pflichtfelder je Belegart -- Konfiguration statt Code

Tabellen: `pflichtfeld`

Policies: 2

### `supabase/migrations/20260929100000_belegart_erkennung.sql`

Belegart aus dem Inhalt -- woher die Belegart eines Belegs stammt


### `supabase/migrations/20260930100000_kreditor_vorschlag.sql`

Kreditorvorschlag: Ein Rechnungssteller, den es nicht gibt, wird

Tabellen: `kreditor_vorschlag`

Funktionen: `app.kreditor_vorschlag_melden`

Policies: 2

### `supabase/migrations/20260930110000_kreditor_vorschlag_email.sql`

Kreditorvorschlag: die E-Mail-Adresse aus dem Beleg mitnehmen

Funktionen: `app.kreditor_vorschlag_melden`


### `supabase/migrations/20260930120000_objekt_adresse_im_text.sql`

Objekt ueber seine Anschrift im Belegtext finden

Funktionen: `app.objekte_im_text`


### `supabase/migrations/20261001100000_suche_felder.sql`

Suche ueber Felder: Rechnungsnummer, Kreditorname, IBAN, Betrag


### `supabase/migrations/20261001120000_stempel_lage.sql`

Der Stempel wird platziert, bevor er gilt (ADR 0009)

Funktionen: `app.stempel_layer_setzen`


### `supabase/migrations/20261001130000_suche_funktion.sql`

Die Feldsuche als security-definer-Funktion -- gemessen, nicht angenommen

Funktionen: `app.suchtreffer`


### `supabase/migrations/20261002100000_eingangsstempel_paginierung.sql`

Eingangsstempel und Paginiernummer -- der Abschluss des Posteingangs

Tabellen: `paginierung`, `paginierung_zaehler`

Funktionen: `app.paginiernummer_fest`, `app.stempel_feldwert`, `app.stempeltext`, `app.stempel_layer_setzen`, `app.eingang_abschliessen`, `app.suchtreffer`

Policies: 3

### `supabase/migrations/20261006120000_create_dms_schema.sql`

=============================================================================


### `supabase/migrations/20261006130000_schutz_pruefen_dms.sql`

Die Schutzpruefung bewertet nur Tabellen, die dem DMS gehoeren

Funktionen: `app.schutz_pruefen`


### `supabase/migrations/20261006140000_schema_dms.sql`

Umzug in das Schema dms (ADR 0010, Weg B, Schritt 2)


### `supabase/migrations/20261006150000_ablagen.sql`

Ablagen: mehrere Bestaende statt einem, mit Rechten je Ablage

Tabellen: `dms`

Policies: 3

### `supabase/migrations/20261006170000_schriftverkehr_verteilung.sql`

Schriftverkehr: Wer bekommt ein Schreiben, und wann erfaehrt die

Tabellen: `dms`

Policies: 2

### `supabase/migrations/20261009100000_ablage_ablauf_kundenrechnung.sql`

Jede Ablage hat ihren Ablauf -- und Kundenrechnungen als dritte Ablage


### `supabase/migrations/20261226100000_dauerakte.sql`

Dauerakte als Belegart mit Ablegestufe -- nicht als Merkmal, nicht als

Tabellen: `dms`

Policies: 1

### `supabase/migrations/20261226120000_anbindung.sql`

Anbindung an Hausverwaltungssysteme: eigene Anwendung mit Adapter je

Tabellen: `dms`, `dms`

Policies: 4

### `supabase/migrations/20261226130000_anbindung_anmeldung.sql`

Anmeldung ueber das Token des Wirts (ADR 0012, Punkt 5; ADR 0004 fuer die


### `supabase/migrations/20261227100000_leckwege_ablage.sql`

Leckwege an der Ablage vorbei schliessen (docs/bereiche-und-workflow.md,

Policies: 11

### `supabase/migrations/20261227120000_stempelrechte.sql`

Stempelrechte: eine Tabelle, geschichtet, von der Datenbank geprueft

Policies: 2

## Module

| Datei | Aufgabe |
|---|---|
| [`src/ablage-s3.ts`](../src/ablage-s3.ts) | Ablage auf S3 — mit Object Lock im Compliance-Modus |
| [`src/ablage.ts`](../src/ablage.ts) | Ablage der Originaldateien |
| [`src/anbindung/index.ts`](../src/anbindung/index.ts) | Anbindung an Hausverwaltungssysteme: der Durchgang im Worker (ADR 0012) |
| [`src/anbindung/quelle.ts`](../src/anbindung/quelle.ts) | Die Schnittstelle zum Hausverwaltungssystem (ADR 0012) |
| [`src/anbindung/remas/quelle.ts`](../src/anbindung/remas/quelle.ts) | Remas als Stammdatenquelle — gelesen über die Supabase-Schnittstelle |
| [`src/anbindung/remas/zuordnung.ts`](../src/anbindung/remas/zuordnung.ts) | Remas → DMS: die Zuordnung Feld für Feld, an **einer** Stelle (ADR 0012) |
| [`src/anbindung/spiegel.ts`](../src/anbindung/spiegel.ts) | Der Spiegeldurchgang: eine Stammdatenquelle in die DMS-Tabellen schreiben |
| [`src/anbindung/zugang.ts`](../src/anbindung/zugang.ts) | Was eine Anbindung als Ziel und als Schlüsselquelle nennen darf |
| [`src/anmeldung/anbieter.ts`](../src/anmeldung/anbieter.ts) | Der Identitätsanbieter hinter einem Interface |
| [`src/anmeldung/entra.ts`](../src/anmeldung/entra.ts) | Anmeldung über Microsoft Entra ID (OpenID Connect) |
| [`src/anmeldung/entwicklung.ts`](../src/anmeldung/entwicklung.ts) | Anmeldung ohne Anbieter — ausschließlich für die Entwicklung |
| [`src/anmeldung/index.ts`](../src/anmeldung/index.ts) | Welcher Identitätsanbieter gilt? |
| [`src/anmeldung/nur-wirt.ts`](../src/anmeldung/nur-wirt.ts) | Ein Haus, das sich nur über die Hausverwaltung anmeldet |
| [`src/anmeldung/sitzung.ts`](../src/anmeldung/sitzung.ts) | Sitzungen: anlegen, auflösen, beenden |
| [`src/anmeldung/wirt.ts`](../src/anmeldung/wirt.ts) | Anmeldung über das Token des Wirts (ADR 0012, Punkt 5) |
| [`src/anmeldung/ziel.ts`](../src/anmeldung/ziel.ts) | Wohin nach der Anmeldung? |
| [`src/app/api/anmeldung/rueckkehr/route.ts`](../src/app/api/anmeldung/rueckkehr/route.ts) | Der Rückweg vom Identitätsanbieter |
| [`src/app/api/anmeldung/wirt/route.ts`](../src/app/api/anmeldung/wirt/route.ts) | Anmeldung aus der Hausverwaltung heraus (ADR 0012, Punkt 5) |
| [`src/app/api/beleg/[id]/export/route.ts`](../src/app/api/beleg/[id]/export/route.ts) | Beleg als PDF, in einer der vier Varianten aus Konzept 16 |
| [`src/app/api/beleg/[id]/pdf/route.ts`](../src/app/api/beleg/[id]/pdf/route.ts) | Das Original-PDF -- nur per Range-Request |
| [`src/app/api/beleg/[id]/seite/[nr]/route.ts`](../src/app/api/beleg/[id]/seite/[nr]/route.ts) | Vorgerenderte Seite als WebP |
| [`src/app/api/einsicht/[token]/[dokument]/[seite]/route.ts`](../src/app/api/einsicht/[token]/[dokument]/[seite]/route.ts) | Eine Belegseite für die externe Ansicht |
| [`src/app/api/einsicht/[token]/[dokument]/pdf/route.ts`](../src/app/api/einsicht/[token]/[dokument]/pdf/route.ts) | Das Original als PDF — nur bei ausdrücklichem Download-Recht |
| [`src/app/api/lebenszeichen/route.ts`](../src/app/api/lebenszeichen/route.ts) | Lebenszeichen der Betriebsumgebung (ADR 0007) |
| [`src/app/api/stapel/[id]/seite/[nr]/route.ts`](../src/app/api/stapel/[id]/seite/[nr]/route.ts) | Eine Stapelseite als Miniatur |
| [`src/app/lib/ablage-lesen.ts`](../src/app/lib/ablage-lesen.ts) | Aus der Ablage lesen -- und "gibt es nicht" als Antwort, nicht als Absturz |
| [`src/app/lib/adresse.ts`](../src/app/lib/adresse.ts) | Wie die Anwendung von außen heißt |
| [`src/app/lib/aktionen.ts`](../src/app/lib/aktionen.ts) | 'use server' |
| [`src/app/lib/anmelde-aktionen.ts`](../src/app/lib/anmelde-aktionen.ts) | 'use server' |
| [`src/app/lib/belege.ts`](../src/app/lib/belege.ts) | Datenzugriff des Viewers |
| [`src/app/lib/belegliste.ts`](../src/app/lib/belegliste.ts) | Die Belegübersicht mit Daten versorgen |
| [`src/app/lib/benachrichtigung-aktionen.ts`](../src/app/lib/benachrichtigung-aktionen.ts) | 'use server' |
| [`src/app/lib/einsicht-aktionen.ts`](../src/app/lib/einsicht-aktionen.ts) | 'use server' |
| [`src/app/lib/fehlerkorb-aktionen.ts`](../src/app/lib/fehlerkorb-aktionen.ts) | 'use server' |
| [`src/app/lib/konfig-aktionen.ts`](../src/app/lib/konfig-aktionen.ts) | 'use server' |
| [`src/app/lib/kontierung-aktionen.ts`](../src/app/lib/kontierung-aktionen.ts) | 'use server' |
| [`src/app/lib/kontierung-daten.ts`](../src/app/lib/kontierung-daten.ts) | Die Kontierungsmaske mit Daten versorgen |
| [`src/app/lib/layer-aktionen.ts`](../src/app/lib/layer-aktionen.ts) | 'use server' |
| [`src/app/lib/loeschen-aktionen.ts`](../src/app/lib/loeschen-aktionen.ts) | 'use server' |
| [`src/app/lib/nebenlauf-aktionen.ts`](../src/app/lib/nebenlauf-aktionen.ts) | 'use server' |
| [`src/app/lib/notfall-aktionen.ts`](../src/app/lib/notfall-aktionen.ts) | 'use server' |
| [`src/app/lib/postausgang-aktionen.ts`](../src/app/lib/postausgang-aktionen.ts) | 'use server' |
| [`src/app/lib/posteingang-aktionen.ts`](../src/app/lib/posteingang-aktionen.ts) | 'use server' |
| [`src/app/lib/postfach.ts`](../src/app/lib/postfach.ts) | Postfächer und Stempeln |
| [`src/app/lib/sitzung.ts`](../src/app/lib/sitzung.ts) | Wer ist angemeldet? |
| [`src/app/lib/stammdaten-aktionen.ts`](../src/app/lib/stammdaten-aktionen.ts) | 'use server' |
| [`src/app/lib/suche-aktionen.ts`](../src/app/lib/suche-aktionen.ts) | 'use server' |
| [`src/app/lib/vertretung-aktionen.ts`](../src/app/lib/vertretung-aktionen.ts) | 'use server' |
| [`src/app/lib/zahlung-daten.ts`](../src/app/lib/zahlung-daten.ts) | Die Zahlungsansicht mit Daten versorgen |
| [`src/app/lib/zahlungsmittel.ts`](../src/app/lib/zahlungsmittel.ts) | Womit die Anwendung Zahlungen übergibt |
| [`src/archiv/index.ts`](../src/archiv/index.ts) | Archivierung, Aufbewahrung, Einschränkung |
| [`src/archiv/loeschen.ts`](../src/archiv/loeschen.ts) | Löschen nach Fristablauf (Konzept §24.5) |
| [`src/archiv/objektakte.ts`](../src/archiv/objektakte.ts) | Objektakte für den Verwalterwechsel |
| [`src/archiv/objektsperre.ts`](../src/archiv/objektsperre.ts) | Objektsperre — was der Speicher selbst schützt |
| [`src/auswertung/index.ts`](../src/auswertung/index.ts) | Auswertungen (Konzept §24.11) |
| [`src/belegarten.ts`](../src/belegarten.ts) | Die Belegarten -- an **einer** Stelle |
| [`src/belege/ablage.ts`](../src/belege/ablage.ts) | Einen Beleg in eine andere Ablage legen |
| [`src/belege/belegweg.ts`](../src/belege/belegweg.ts) | Der Belegweg -- die Kette dieses Belegs, mit dem, was darin geschehen ist |
| [`src/belege/dauerakte.ts`](../src/belege/dauerakte.ts) | Dauerakte -- die Fakten eines Dokuments, das liegt (ADR 0011) |
| [`src/belege/erklaerung.ts`](../src/belege/erklaerung.ts) | Warum ist dieser Beleg hier? |
| [`src/belege/liste.ts`](../src/belege/liste.ts) | Interne Belegeinsicht: Akte, Feed, gefilterte Liste, Volltext |
| [`src/belege/nachtragen.ts`](../src/belege/nachtragen.ts) | Angaben von Hand nachtragen -- die manuelle Zuordnung (Konzept 13: "rot: |
| [`src/belege/rechnungsdaten.ts`](../src/belege/rechnungsdaten.ts) | Die Rechnungsdaten eines Belegs -- jedes Feld mit Wert und Herkunft |
| [`src/belege/suchen-speichern.ts`](../src/belege/suchen-speichern.ts) | Gespeicherte Suchen -- ein Filter der Belegliste mit Namen |
| [`src/benachrichtigung/index.ts`](../src/benachrichtigung/index.ts) | Benachrichtigungen (Konzept §24.9) |
| [`src/benutzer-kennung.ts`](../src/benutzer-kennung.ts) | Die Benutzerkennung der Skripte: E-Mail-Adresse oder Kennung |
| [`src/betrieb/inbetriebnahme.ts`](../src/betrieb/inbetriebnahme.ts) | Inbetriebnahmeprüfung — die Fragen, die sonst erst im Prüfungsfall |
| [`src/betrieb/index.ts`](../src/betrieb/index.ts) | Lebenszeichen und Gesundheit der Betriebsumgebung (ADR 0007) |
| [`src/datum.ts`](../src/datum.ts) | Ein `date` aus PostgreSQL als `YYYY-MM-DD` |
| [`src/db.ts`](../src/db.ts) | Datenbankzugriff |
| [`src/eingang/index.ts`](../src/eingang/index.ts) | Belege, die von selbst hereinkommen |
| [`src/eingang/mail.ts`](../src/eingang/mail.ts) | Mailpostfach als Eingangskanal |
| [`src/eingang/ordner.ts`](../src/eingang/ordner.ts) | Überwachter Ordner |
| [`src/eingang/quelle.ts`](../src/eingang/quelle.ts) | Was eine Eingangsquelle ist |
| [`src/einsicht/index.ts`](../src/einsicht/index.ts) | Externe Belegeinsicht |
| [`src/einsicht/schwaerzung.ts`](../src/einsicht/schwaerzung.ts) | Layer in das ausgelieferte Bild einbrennen |
| [`src/einsicht/wasserzeichen.ts`](../src/einsicht/wasserzeichen.ts) | Wasserzeichen für die externe Ansicht |
| [`src/export/index.ts`](../src/export/index.ts) | Belege ausgeben — mit den Layern, die zur Variante gehören |
| [`src/export/pdf.ts`](../src/export/pdf.ts) | Layer in ein PDF einbrennen |
| [`src/export/varianten.ts`](../src/export/varianten.ts) | Welche Layer in welchen Export gehören — und wie er gebaut wird |
| [`src/extraktion/dauerakte.ts`](../src/extraktion/dauerakte.ts) | Erkennung fuer Dauerakten -- Regeln, kein Modell (ADR 0011) |
| [`src/extraktion/einstellung.ts`](../src/extraktion/einstellung.ts) | Welche freie Erkennung eingestellt ist -- ohne die Anbieter selbst zu |
| [`src/extraktion/index.ts`](../src/extraktion/index.ts) | Auswahl des Anbieters und Übernahme der Ergebnisse |
| [`src/extraktion/ollama.ts`](../src/extraktion/ollama.ts) | Lokales Modell über Ollama |
| [`src/extraktion/regeln.ts`](../src/extraktion/regeln.ts) | Regelbasierte Erkennung -- was sich mit einem Muster sicher lesen laesst, |
| [`src/extraktion/typen.ts`](../src/extraktion/typen.ts) | Die Erkennung hinter einem Interface |
| [`src/extraktion/zahlen.ts`](../src/extraktion/zahlen.ts) | Beträge aus Text lesen |
| [`src/extraktion/zugferd.ts`](../src/extraktion/zugferd.ts) | Strukturierte Rechnungen: ZUGFeRD und XRechnung |
| [`src/fehlerkorb/index.ts`](../src/fehlerkorb/index.ts) | Fehlerkorb: was die Aufbereitung aufgegeben hat |
| [`src/ingest/aufnehmen.ts`](../src/ingest/aufnehmen.ts) | Eingang: eine Datei wird zum Dokument |
| [`src/ingest/dateiart.ts`](../src/ingest/dateiart.ts) | Was ist das fuer eine Datei? -- entschieden am Inhalt, nie am Namen oder |
| [`src/ingest/dublette.ts`](../src/ingest/dublette.ts) | Dublettenpruefung |
| [`src/ingest/pdf.ts`](../src/ingest/pdf.ts) | PDF: Seitentext mit Koordinaten und Vorrendern |
| [`src/ingest/schriften.ts`](../src/ingest/schriften.ts) | Schriften für das Rendern |
| [`src/kontierung/kontierung.ts`](../src/kontierung/kontierung.ts) | Kontierung mit Split |
| [`src/kontierung/vorschlag.ts`](../src/kontierung/vorschlag.ts) | Kontierungsvorschlag aus dem Lernspeicher |
| [`src/layer/gestaltung.ts`](../src/layer/gestaltung.ts) | Die Gestaltung eines Stempeltyps -- was der Stempel-Designer einstellt |
| [`src/layer/index.ts`](../src/layer/index.ts) | Layer: was neben dem Beleg liegt |
| [`src/layer/platzierung.ts`](../src/layer/platzierung.ts) | Wohin ein Stempel auf der Seite darf |
| [`src/lernen/belegart.ts`](../src/lernen/belegart.ts) | Belegart aus dem Inhalt erkennen |
| [`src/lernen/kategorie.ts`](../src/lernen/kategorie.ts) | Kategorie (Ordnungsgruppe) eines Belegs bestimmen |
| [`src/lernen/merkmale.ts`](../src/lernen/merkmale.ts) | Beschriftete Merkmale im Belegtext -- was gelernt werden kann |
| [`src/lernen/zuordnung.ts`](../src/lernen/zuordnung.ts) | Objektzuordnung aus gelernten Merkmalen |
| [`src/nebenlauf/index.ts`](../src/nebenlauf/index.ts) | Nebenläufe: Wartecontainer und Bauteile |
| [`src/notfall/index.ts`](../src/notfall/index.ts) | Notfallzugriff (Konzept §24.10) |
| [`src/ocr/index.ts`](../src/ocr/index.ts) | Auswahl der Texterkennung |
| [`src/ocr/ocrmypdf.ts`](../src/ocr/ocrmypdf.ts) | Texterkennung über ocrmypdf |
| [`src/ocr/tesseractjs.ts`](../src/ocr/tesseractjs.ts) | Texterkennung mit tesseract.js -- Tesseract als WebAssembly im Worker |
| [`src/ocr/typen.ts`](../src/ocr/typen.ts) | Texterkennung hinter einer Schnittstelle |
| [`src/postausgang/index.ts`](../src/postausgang/index.ts) | Postausgang: Vorlage füllen, in das Ausgangsbuch legen, senden |
| [`src/postausgang/versand.ts`](../src/postausgang/versand.ts) | Der Versand |
| [`src/postausgang/vorlagen.ts`](../src/postausgang/vorlagen.ts) | Vorlagen mit Platzhaltern |
| [`src/pruefung/mahnung.ts`](../src/pruefung/mahnung.ts) | Mahnungen |
| [`src/pruefung/plausibilitaet.ts`](../src/pruefung/plausibilitaet.ts) | Plausibilitätsprüfungen und die Gesamtampel |
| [`src/queue.ts`](../src/queue.ts) | Warteschlange |
| [`src/schriftverkehr/index.ts`](../src/schriftverkehr/index.ts) | Schriftverkehr — die zweite Belegart (Konzept §24.3) |
| [`src/schriftverkehr/verteilung.ts`](../src/schriftverkehr/verteilung.ts) | Verteilung eines Schriftstuecks: Wer bekommt es, und ist es wichtig? |
| [`src/sicherung/index.ts`](../src/sicherung/index.ts) | Sicherung und geprobter Restore (Konzept §24.7) |
| [`src/stammdaten/ablagen.ts`](../src/stammdaten/ablagen.ts) | Ablagen -- wo ein Beleg liegt und wer ihn sieht (Migration 20261006150000) |
| [`src/stammdaten/anbindung.ts`](../src/stammdaten/anbindung.ts) | Die Anbindung an das Hausverwaltungssystem pflegen (ADR 0012) |
| [`src/stammdaten/index.ts`](../src/stammdaten/index.ts) | Stammdatenpflege |
| [`src/stammdaten/kategorien.ts`](../src/stammdaten/kategorien.ts) | Kategorien und ihre Steuerung |
| [`src/stammdaten/kreditor-vorschlag.ts`](../src/stammdaten/kreditor-vorschlag.ts) | Kreditorvorschlaege -- vom Rechnungssteller im Beleg zum Stammdatum |
| [`src/stammdaten/paginierung.ts`](../src/stammdaten/paginierung.ts) | Die Paginierung -- Einstellung der Eingangsnummer je Haus |
| [`src/stammdaten/pflichtfeld.ts`](../src/stammdaten/pflichtfeld.ts) | Pflichtfelder je Belegart -- welche Angaben ein Haus unbedingt erfasst |
| [`src/stammdaten/presets.ts`](../src/stammdaten/presets.ts) | Berechtigungs-Presets je Verwaltungsart (Konzept §24.13) |
| [`src/stammdaten/quellen.ts`](../src/stammdaten/quellen.ts) | Eingangsquellen und Vorlagen pflegen |
| [`src/stammdaten/schriftverkehr-regeln.ts`](../src/stammdaten/schriftverkehr-regeln.ts) | Verteilregeln fuer Schriftverkehr -- Stammdaten (Migration 20261006170000) |
| [`src/stammdaten/stempel.ts`](../src/stammdaten/stempel.ts) | Stempeltypen und ihre Gestaltung -- die Fachschicht des Stempel-Designers |
| [`src/stammdaten/stempelrechte.ts`](../src/stammdaten/stempelrechte.ts) | Stempelrechte -- die Fachschicht der Matrix (ADR 0013) |
| [`src/stapel/barcode.ts`](../src/stapel/barcode.ts) | Barcodes auf einer Seite lesen -- fuer Trennblaetter, die nur einen |
| [`src/stapel/index.ts`](../src/stapel/index.ts) | Posteingang: Stapel aufnehmen, trennen, übernehmen |
| [`src/stapel/trennung.ts`](../src/stapel/trennung.ts) | Trennblätter erkennen |
| [`src/uebernahme/index.ts`](../src/uebernahme/index.ts) | Bestandsuebernahme aus dem abzuloesenden System (Konzept 24.12) |
| [`src/verfahrensdoku/index.ts`](../src/verfahrensdoku/index.ts) | Verfahrensdokumentation — welche Fassung wann galt |
| [`src/worker/aufbereitung.ts`](../src/worker/aufbereitung.ts) | Aufbereitung eines eingegangenen Dokuments |
| [`src/worker/index.ts`](../src/worker/index.ts) | Worker-Prozess |
| [`src/worker/stapelaufbereitung.ts`](../src/worker/stapelaufbereitung.ts) | Einen Stapel aufbereiten: Seiten lesen, rendern, Trennung vorschlagen |
| [`src/workflow/baum.ts`](../src/workflow/baum.ts) | Der Blockbaum: laden, ablaufen, simulieren |
| [`src/workflow/baumlayout.ts`](../src/workflow/baumlayout.ts) | Layout des Blockbaums fuer die Lesegrafik im Workflow-Editor |
| [`src/workflow/bedingung.ts`](../src/workflow/bedingung.ts) | Bedingungen an Verzweigungen des Ablaufs |
| [`src/workflow/engine.ts`](../src/workflow/engine.ts) | Workflow-Engine |
| [`src/workflow/eskalation.ts`](../src/workflow/eskalation.ts) | Eskalation -- die Aufgabe wandert, die Rolle bleibt (Konzept 8, 17) |
| [`src/workflow/konfiguration.ts`](../src/workflow/konfiguration.ts) | Konfiguration der Abläufe — der Baukasten |
| [`src/workflow/stufen.ts`](../src/workflow/stufen.ts) | Stufen als Liste -- der Normalfall des Baukastens (Konzept 8.8) |
| [`src/workflow/systemaktion.ts`](../src/workflow/systemaktion.ts) | Systemaktionen -- die Stufe, die niemand stempelt |
| [`src/workflow/vertretung.ts`](../src/workflow/vertretung.ts) | Vertretung anlegen, ansehen, widerrufen |
| [`src/zahlung/index.ts`](../src/zahlung/index.ts) | Zahlungsübergabe |
| [`src/zahlung/sperre.ts`](../src/zahlung/sperre.ts) | Die harte Sperre vor der Zahlung |
| [`src/zahlung/wege.ts`](../src/zahlung/wege.ts) | Die Zahlungswege |

## Tests

| Datei | Faelle | Gruppen |
|---|---|---|
| [`tests/ablage-ablauf.test.ts`](../tests/ablage-ablauf.test.ts) | 9 | Welcher Ablauf gilt, Ablagewechsel und Belegart, Kundenrechnung |
| [`tests/ablage-s3.test.ts`](../tests/ablage-s3.test.ts) | 3 | Schreiben und Lesen, Object Lock, Wer sperren kann, Einrichtung |
| [`tests/ablage.test.ts`](../tests/ablage.test.ts) | 21 | Ablage eines Belegs, Sichtbarkeit je Ablage, Ablagen pflegen, Beleg in eine andere Ablage legen |
| [`tests/anbindung-remas.test.ts`](../tests/anbindung-remas.test.ts) | 11 | Zuordnung Remas → DMS, RemasQuelle ueber die Supabase-Schnittstelle |
| [`tests/anbindung.test.ts`](../tests/anbindung.test.ts) | 28 | Spiegel: anlegen und idempotent, Spiegel: Form und Rechte, Mandantentrennung, Anbindung als Stammdatum, Durchgang und Laufprotokoll |
| [`tests/anmeldung-wirt.test.ts`](../tests/anmeldung-wirt.test.ts) | 30 | Oberflaeche des Wirts, Wirte, ueber die man sich anmelden kann, Schritt 1: Aussteller und Herkunft, Schritte 2 und 3: Token, Schritt 4: Benutzer, Zwei Haeuser, ein Projekt, Die Route, Der ganze Weg ohne Route |
| [`tests/anmeldung.test.ts`](../tests/anmeldung.test.ts) | 37 | Sitzung, Eine Sitzung verfaellt, Wer keine Sitzung bekommt, Identitaet und Benutzer, Der Zustand zwischen Hinweg und Rueckweg, Weiterleitungsziel, Anbieterwahl, Entwicklungsanbieter, Protokoll, Sichtbarkeit der Sitzungen |
| [`tests/archiv.test.ts`](../tests/archiv.test.ts) | 35 | Aufbewahrungsfrist, Archivieren, Nach der Archivierung ist Schluss, Storno statt Korrektur, DSGVO gegen GoBD, Objektakte für den Verwalterwechsel |
| [`tests/aufbereitung.test.ts`](../tests/aufbereitung.test.ts) | 16 | Seitentext, Textlayer-Erkennung, Vorrendern, Formaterkennung, Aufbereitung |
| [`tests/ausfuehrbarkeit.test.ts`](../tests/ausfuehrbarkeit.test.ts) | 6 | Niemand darf stempeln, Zustaendigkeit ohne Menschen, Genau eine Person |
| [`tests/auswertung.test.ts`](../tests/auswertung.test.ts) | 19 | Durchlaufzeiten, Verfallene Skonti, Aelteste offene Belege, Mandantentrennung |
| [`tests/baumlayout.test.ts`](../tests/baumlayout.test.ts) | 15 | Layout des Blockbaums |
| [`tests/belegart.test.ts`](../tests/belegart.test.ts) | 10 | Erkennung, Wechsel des Ablaufs |
| [`tests/belegarten.test.ts`](../tests/belegarten.test.ts) | 3 | Die Belegart-Konstante |
| [`tests/belegliste.test.ts`](../tests/belegliste.test.ts) | 41 | Feed, Akte eines Objekts, Filter, Volltext, Eigene Eingaenge, Die Sichtbarkeitsgrenze -- in jeder Sicht, Feed oder Suche, Der archivierte Beleg bleibt auffindbar, Feldsuche |
| [`tests/belegweg.test.ts`](../tests/belegweg.test.ts) | 7 | Belegweg, Stand in der Belegsuche: Aufgabe und Stempelbarkeit je Stufe |
| [`tests/benachrichtigung.test.ts`](../tests/benachrichtigung.test.ts) | 16 | Der Zaehler, Der Wunsch, Die Sammelmail, Die Weissliste |
| [`tests/benutzer-kennung.test.ts`](../tests/benutzer-kennung.test.ts) | 4 | Benutzerkennung |
| [`tests/betrieb.test.ts`](../tests/betrieb.test.ts) | 8 | Das Lebenszeichen, Der Worker-Dienstname |
| [`tests/dateiart.test.ts`](../tests/dateiart.test.ts) | 22 | Dateiart am Inhalt, ZIP entpacken, Eingang aufteilen |
| [`tests/dauerakte.test.ts`](../tests/dauerakte.test.ts) | 20 | Der Ablauf, Abgelegt ohne Titel, Nach der Archivierung, Sichtbarkeit, Die Erkennung, Nachtragen von Hand, Das Belegmerkmal "Dauerakte", Die Objektsperre, gegen den Speicher |
| [`tests/eingang-abschluss.test.ts`](../tests/eingang-abschluss.test.ts) | 11 | Abschluss des Posteingangs, Die Einstellung |
| [`tests/eingang.test.ts`](../tests/eingang.test.ts) | 26 | Überwachter Ordner, Mail: was aus einer Nachricht wird, Mail als Quelle, Mail als Schriftverkehr, Mehrere Quellen, Mandantengrenze, Eigene Quellenart |
| [`tests/einsicht.test.ts`](../tests/einsicht.test.ts) | 43 | Token, Der Ablauf ist hart, Mietersicht -- gerechnet, nicht freigegeben, Eigentuemer und Beirat, Was nie nach draussen geht, Der Umfang wird je Aufruf geprueft, Die Datei selbst, Zugriffsprotokoll, Die Grenze im Haus, Rechte, Link per Mail |
| [`tests/engine.test.ts`](../tests/engine.test.ts) | 28 | Kontext, Lauf, Betragsgrenze, Paralleler Block, Verzweigung, Systemaktion, Sperre vor der Zahlung, Simulation, Auswahl des Ablaufs, Entfallene Stufe mitten in der Kette, Rueckgabe, Entfallene Stufe im parallelen Block, Rueckgabe aus einem parallelen Zweig |
| [`tests/erklaerung.test.ts`](../tests/erklaerung.test.ts) | 7 | Gelesene Gruende, Abgeleitete Gruende, Mandantentrennung |
| [`tests/eskalation.test.ts`](../tests/eskalation.test.ts) | 5 | Eskalation |
| [`tests/export.test.ts`](../tests/export.test.ts) | 14 | Archivoriginal, Beleg mit Stempeln, Stempel ohne Platz auf der Seite, Schwaerzung, Wasserzeichen, Mandantengrenze, Ohne Datei |
| [`tests/exportvarianten.test.ts`](../tests/exportvarianten.test.ts) | 12 | Archivoriginal, Schwaerzung erzwingt Seitenbilder, Was in welche Variante geht, Variantennamen |
| [`tests/extraktion-regeln.test.ts`](../tests/extraktion-regeln.test.ts) | 8 | Bausteine, Regeln am Beleg, Zusammenfuehren |
| [`tests/extraktion.test.ts`](../tests/extraktion.test.ts) | 27 | ZUGFeRD: XML lesen, Vertrauen und Ampel, Antwort eines Modells lesen, Uebernahme in die Datenbank, Aufbereitung mit Erkennung, Betraege lesen |
| [`tests/fehlerkorb-queue.test.ts`](../tests/fehlerkorb-queue.test.ts) | 1 | Toter Briefkasten |
| [`tests/fehlerkorb.test.ts`](../tests/fehlerkorb.test.ts) | 30 | Melden, Mandantengrenze, Ausgaenge, Alle wiederholen, Zaehler, Haengengebliebene, Stapel, Haenger neu einreihen |
| [`tests/gespeicherte-suche.test.ts`](../tests/gespeicherte-suche.test.ts) | 7 | Weissliste, Speichern, Persoenlich |
| [`tests/inbetriebnahme.test.ts`](../tests/inbetriebnahme.test.ts) | 17 | Umgebung, Das Probenprotokoll, Datenbank, Verfahrensdokumentation, Objektspeicher |
| [`tests/ingest.test.ts`](../tests/ingest.test.ts) | 8 | Aufnahme, Dublettenpruefung |
| [`tests/kategorie.test.ts`](../tests/kategorie.test.ts) | 17 | Standard am Kreditor, Gelerntes Kontierungsmuster, Schluesselworte, Ohne jeden Anhaltspunkt, Mandantentrennung, Aus der Kategorie faellt das Spezialgebiet, Recht an der Ablaufsteuerung |
| [`tests/kette.test.ts`](../tests/kette.test.ts) | 4 | Vom Eingang bis zur ersten Aufgabe |
| [`tests/konfiguration.test.ts`](../tests/konfiguration.test.ts) | 28 | Recht am Baukasten, Entwurf, Bausteine bearbeiten, Aktivieren, Simulation, Stufen als Liste |
| [`tests/konfigurationsrechte.test.ts`](../tests/konfigurationsrechte.test.ts) | 10 | Stempelrechte, Stempeltypen und Gruppen, Der Ablauf, Der Mandantenfilter |
| [`tests/kontierung.test.ts`](../tests/kontierung.test.ts) | 34 | Kontierungsstand, Paragraf 35a, Vorschlaege aus dem Konto, Kontenrahmen, Rest uebernehmen, Summenzwang blockiert die Stufe, Pruefmeldung, Paragraf 35a, Mandanten- und Objektgrenze |
| [`tests/kontierungsvorschlag.test.ts`](../tests/kontierungsvorschlag.test.ts) | 11 | Vorschlag, Lernen, Mandantentrennung, Uebernehmen tut, was der Vorschlag sagt |
| [`tests/kreditor-vorschlag.test.ts`](../tests/kreditor-vorschlag.test.ts) | 5 | Vorschlag aus der Aufbereitung, Entscheidung |
| [`tests/layer.test.ts`](../tests/layer.test.ts) | 27 | Layer von Hand, Ausblenden, Mandantengrenze, Stempel-Layer, Einsicht, Was nach draussen geht |
| [`tests/leckwege.test.ts`](../tests/leckwege.test.ts) | 7 | Layer, Aufgaben, Ausgangsbuch, Fehlerkorb, Kreditorvorschlag, Loeschliste und endgueltiges Loeschen, Externe Einsicht |
| [`tests/lernen.test.ts`](../tests/lernen.test.ts) | 15 | Normalisieren, Kandidaten aus dem Text, Zuordnung aus gelernten Merkmalen, Mandantengrenze, Korrektur, Nachlauf |
| [`tests/loeschen.test.ts`](../tests/loeschen.test.ts) | 21 | Wann geloescht werden darf, Die Ausnahme reicht nicht weiter, als sie soll, Das Loeschprotokoll, Die Dateien werden abgeraeumt, Die Kandidatenliste |
| [`tests/mahnung.test.ts`](../tests/mahnung.test.ts) | 8 | Mahnung ohne Rechnung, Mahnung zu einer laufenden Rechnung, Mahnung zu einer erledigten Rechnung, Mahnung zu einer Rechnung in Klaerung, Verkettung |
| [`tests/merkmale.test.ts`](../tests/merkmale.test.ts) | 4 | Merkmale im Text, Lernen beim Zuordnen, Anschrift als Rueckfall |
| [`tests/mietersicht.test.ts`](../tests/mietersicht.test.ts) | 13 | Mietersicht, Umlageflag, Summenzwang |
| [`tests/nachtragen.test.ts`](../tests/nachtragen.test.ts) | 11 | Ohne Zustaendigkeit, Angaben nachtragen, Pflichtfelder beim Nachtragen, Aufbereitung erneut |
| [`tests/nebenlauf.test.ts`](../tests/nebenlauf.test.ts) | 26 | Wartecontainer, Warten beenden, Faelligkeit, Gewaehrleistung, Erneuerung haelt die Kette, Die Sichtbarkeitsgrenze |
| [`tests/notfall.test.ts`](../tests/notfall.test.ts) | 20 | Ohne Notfallzugriff, Die Reichweite, Die Befristung, Der Grund, Das Recht, einen einzurichten, Die Sichtbarkeit |
| [`tests/objektsperre.test.ts`](../tests/objektsperre.test.ts) | 9 | Der Vermerk in der Datenbank, Der Durchgang ohne sperrfaehige Ablage, Der Durchgang gegen den Speicher |
| [`tests/ocr-tesseractjs.test.ts`](../tests/ocr-tesseractjs.test.ts) | 2 | Auswahl, Erkennung |
| [`tests/ocr.test.ts`](../tests/ocr.test.ts) | 11 | Ohne Erkennung, Mit Erkennung, Zweiter Lauf, Anbieterauswahl |
| [`tests/pflichtfeld.test.ts`](../tests/pflichtfeld.test.ts) | 7 | Stammdatum, Extraktionsvertrauen |
| [`tests/platzierung.test.ts`](../tests/platzierung.test.ts) | 12 | Freie Bloecke |
| [`tests/plausibilitaet.test.ts`](../tests/plausibilitaet.test.ts) | 20 | Die Gesamtampel, IBAN gegen den bekannten Kreditor, Dublette, Betragsprobe, Pflichtangaben nach Paragraf 14 UStG, Kreditor, Harte Befunde halten an, Erneutes Pruefen |
| [`tests/postausgang.test.ts`](../tests/postausgang.test.ts) | 33 | Platzhalter, Vorlagen im Bestand, Ausgang anlegen, Senden, Einrichtung, Die Mandantengrenze, Flüchtige Einträge |
| [`tests/postfach.test.ts`](../tests/postfach.test.ts) | 20 | Persoenliches Postfach, Uebergabe zwischen den Rollen, Moegliche Stempel, Stempeln |
| [`tests/presets.test.ts`](../tests/presets.test.ts) | 10 | Die Presets selbst, Anwenden, Das Recht |
| [`tests/rechnungsdaten.test.ts`](../tests/rechnungsdaten.test.ts) | 2 | Rechnungsdaten |
| [`tests/rls.test.ts`](../tests/rls.test.ts) | 24 | Mandantentrennung, Objektzustaendigkeit, Rechte, Spezialgebiet, Stempelereignisse, Klaerung |
| [`tests/schriftverkehr-verteilung.test.ts`](../tests/schriftverkehr-verteilung.test.ts) | 16 | Empfaenger eines Schreibens, Wichtig und die Geschaeftsleitung, Eskalation an eine Rolle, Regeln pflegen |
| [`tests/schriftverkehr.test.ts`](../tests/schriftverkehr.test.ts) | 17 | Die Fakten, Der Freigabe-Hash -- der Fund, Derselbe Weg wie eine Rechnung, Antwortfristen |
| [`tests/sicherung.test.ts`](../tests/sicherung.test.ts) | 14 | Die Hash-Kette, Die Schutzmechanismen, Die Dateien, Das Manifest |
| [`tests/stammdaten-quellen.test.ts`](../tests/stammdaten-quellen.test.ts) | 19 | Eingangsquellen einrichten, Vorlagen |
| [`tests/stammdaten.test.ts`](../tests/stammdaten.test.ts) | 22 | Die geschlossene Luecke, Der Betrugsschutz, Anlegen und Pruefen, Die Rechtelage der Oberflaeche, Mandantentrennung |
| [`tests/stapel.test.ts`](../tests/stapel.test.ts) | 32 | Trennblatt erkennen, Barcode-Trennblatt, Gruppieren, Stapel aufnehmen, Trennung korrigieren, Uebernehmen, Verwerfen, Die Mandantengrenze, Ein Stapel ohne Trennblatt |
| [`tests/stempel-gestaltung.test.ts`](../tests/stempel-gestaltung.test.ts) | 13 | Weissliste, Der Trigger, Sammeleinstellung, Recht |
| [`tests/stempel-lage.test.ts`](../tests/stempel-lage.test.ts) | 9 | Die Lage aus der Hand des Menschen, Was die Seite zum Platzieren hergibt |
| [`tests/stempel-verschieben.test.ts`](../tests/stempel-verschieben.test.ts) | 15 | Wer und bis wann, Wohin, Der Riegel selbst |
| [`tests/stempelrechte.test.ts`](../tests/stempelrechte.test.ts) | 33 | Stempelrechte: die eine Prueffunktion, Stempelrechte: Rueckfall auf den Traeger der Aufgabe, Stempelrechte: Achsen und Funktionstraeger, Stempelrechte: die Datenbank ist die Grenze, Stempelrechte: wer pflegt, Stempelrechte: Knoepfe und Grenze sagen dasselbe, Stempelrechte: der Editor zeigt, wer stempeln koennte, Stempelrechte: Grenze gegen Umgehung (Review-Befunde) |
| [`tests/stufen.test.ts`](../tests/stufen.test.ts) | 5 | Zaehler und Liste, Mandantentrennung |
| [`tests/uebernahme.test.ts`](../tests/uebernahme.test.ts) | 11 | Die Zuordnung, Die Probe, Die Uebernahme |
| [`tests/verfahrensdoku.test.ts`](../tests/verfahrensdoku.test.ts) | 15 | Die geltende Fassung, Eine freigegebene Fassung, Der Nachweis am Text, Mandantentrennung |
| [`tests/vertretung.test.ts`](../tests/vertretung.test.ts) | 15 | Vertretung anlegen, Wirkung auf neue Aufgaben, Vertretung uebertraegt keine Rechte |
| [`tests/vier-augen.test.ts`](../tests/vier-augen.test.ts) | 7 | An der Stufe, Am Stempeltyp, Die Pruefung des Ablaufs |
| [`tests/workflow.test.ts`](../tests/workflow.test.ts) | 21 | Blockbaum, Bedingungen: Pruefung, Bedingungen: Auswertung |
| [`tests/zahlung.test.ts`](../tests/zahlung.test.ts) | 34 | Die harte Sperre, Ein Stempel ist nicht dasselbe wie ein gueltiger Stempel, Uebergabe, Lastschrift, Eigenanteil bei Selbstbeteiligung, Stempeln an der Zahlungsstufe, Exportzeile, Sichtbarkeit |

## Architekturentscheidungen

| Entscheidung | Stand |
|---|---|
| [0001 · PDF-Bibliothek: pdfjs-dist statt pdfium](adr/0001-pdf-bibliothek.md) | angenommen |
| [0002 · Workflow-Modell: Blockstruktur, Bedingungen, Delegation](adr/0002-workflow-modell.md) | angenommen |
| [0003 · Erkennung: strukturierte Rechnung zuerst, Modell nur auf Ansage](adr/0003-erkennung.md) | angenommen |
| [ADR 0004 — Anmeldung über Entra ID, Sitzung in Postgres](adr/0004-anmeldung.md) | unbekannt |
| [ADR 0005 — Linter mit Typwissen, dafür TypeScript 6](adr/0005-linter.md) | unbekannt |
| [ADR 0006 — Object Lock schützt Fassungen, nicht Schlüssel](adr/0006-objektsperre.md) | unbekannt |
| [ADR 0007 — Ein Server, ein Image, zwei Prozesse](adr/0007-betriebsumgebung.md) | unbekannt |
| [0008 — Stempel verschieben: Herkunft bleibt das Ereignis, Lage wird frei](adr/0008-stempel-verschieben.md) | unbekannt |
| [ADR 0009: Stempel platzieren, bevor er gilt](adr/0009-stempel-platzieren.md) | unbekannt |
| [ADR 0010: Einbindung in RealesOS — Gegenüberstellung und Wegentscheidung](adr/0010-realesos-einbindung.md) | unbekannt |
| [ADR 0011: Dauerakte als Belegart mit Ablegestufe, nicht als Merkmal und nicht als Modul](adr/0011-dauerakte.md) | unbekannt |
| [ADR 0012: Anbindung an Hausverwaltungssysteme — eigene Anwendung mit Adapter, kein Modul](adr/0012-anbindung-hausverwaltung.md) | unbekannt |
| [ADR 0013: Stempelrechte — eine Tabelle, geschichtet, von der Datenbank geprüft](adr/0013-stempelrechte.md) | unbekannt |

## Im Quelltext markierte offene Stellen

| Fundstelle |
|---|
| [`src/worker/aufbereitung.ts:480`](../src/worker/aufbereitung.ts) |
| [`src/workflow/engine.ts:105`](../src/workflow/engine.ts) |
| [`src/workflow/engine.ts:234`](../src/workflow/engine.ts) |
