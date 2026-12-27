# Verfahrensdokumentation

> **Erzeugt aus dem Repository.** Nicht von Hand bearbeiten —
> `npm run verfahrensdoku` schreibt diese Datei neu. Der organisatorische
> Teil steht in [verfahrensdoku-organisation.md](verfahrensdoku-organisation.md)
> und wird von Hand gepflegt.
>
> Diese Datei beschreibt den **Stand des Quelltexts**. Verbindlich ist die
> jeweils *freigegebene* Fassung: `npm run verfahrensdoku:freigeben` legt
> eine Kopie mit Hash in der Ablage ab und hält in der Tabelle
> `verfahrensdokumentation` fest, ab wann sie gilt. Jeder archivierte Beleg
> trägt die Fassung, die bei seiner Archivierung galt
> (`archiv_eintrag.verfahrensdoku_version`).

## 1. Organisatorischer Teil

Dieser Abschnitt wird **von Hand gepflegt**. Er beschreibt, was sich nicht aus
dem Quelltext ableiten lässt: wer wofür zuständig ist, wo etwas liegt, was bei
einem Ausfall geschieht. Der Erzeuger stellt ihn dem technischen Teil voran.

> **Noch nicht vollständig.** Die mit „⬜ offen" gekennzeichneten Punkte sind
> vor der ersten Betriebsprüfung auszufüllen. Sie stehen hier ausgewiesen,
> statt zu fehlen — eine Verfahrensdokumentation mit einer benannten Lücke ist
> brauchbar, eine mit einer verschwiegenen nicht.

### Gegenstand

Das System ist ein Dokumentenmanagementsystem für die Immobilienverwaltung. Es
nimmt Eingangsrechnungen und zugehörigen Schriftverkehr auf, führt sie durch
einen konfigurierten Freigabe- und Kontierungsablauf, bereitet die Zahlung vor
und bewahrt die Belege auf.

**Aufzeichnungspflichtige Unterlagen** im Sinne der GoBD sind die
Eingangsrechnungen (`dokument` mit `belegart = 'rechnung'`), ihre Kontierung
(`kontierung`), die Freigabeentscheidungen (`stempel_ereignis`) und die
Zahlungsanweisungen. Alles Weitere — Vorschaubilder, Seitentexte,
Extraktionsergebnisse — sind Hilfsmittel und werden bei Bedarf neu erzeugt.

### Zuständigkeiten

| Rolle | Aufgabe | Wer |
|---|---|---|
| Verfahrensverantwortung | gibt die Verfahrensdokumentation frei, entscheidet über Ablaufänderungen | ⬜ offen |
| Systembetreuung | Betrieb, Sicherung, Wiederherstellung, Zugriffsverwaltung | Johannes Booysen |
| Datenschutz | Löschanträge, Einschränkungen, Verzeichnis der Verarbeitungstätigkeiten | ⬜ offen |
| Fachliche Prüfung | sachliche und rechnerische Richtigkeit, Kontierung | siehe Rollen im System (§17 des Konzepts) |

Die fachlichen Rollen stehen nicht hier, sondern in den Stammdaten
(`rolle`, `benutzer_rolle_objekt`, `objekt_zustaendigkeit`) — dort sind sie
datiert und nachvollziehbar, hier wären sie eine zweite Wahrheit.

### Betriebsumgebung

Ein Server in Deutschland, betrieben als `docker compose` mit vier
Containern: Datenbank (PostgreSQL 17), Anwendung, Worker und Reverse Proxy
(TLS). Anwendung und Worker teilen sich **ein** Image und unterscheiden sich
nur im Startbefehl. Die Begründung samt Verworfenem steht in
[ADR 0007](adr/0007-betriebsumgebung.md).

Am Worker hängen neben den Warteschlangen die Objektsperre, das Abräumen
gelöschter Dateien und die tägliche Benachrichtigung. Fällt er aus, geschieht
nichts davon — sichtbar wird das über das Lebenszeichen
(`npm run betrieb:pruefen`, `/api/lebenszeichen`), nicht über die
Oberfläche.

**Änderungen am Datenmodell** werden von Hand eingespielt, nie beim Start
eines Containers: Zwei startende Container würden dieselbe Migration
nebenläufig anwenden, und eine fehlerhafte liefe ohne Aufsicht.

Vorgesehen ist ein Server der Hetzner Online GmbH im Rechenzentrum
Nürnberg (`nbg1`) — derselbe Standort wie der Objektspeicher, weil jedes
Seitenbild durch den Webprozess geht ([ADR 0007](adr/0007-betriebsumgebung.md)).
Konkrete Maschine und Datum der Inbetriebnahme: ⬜ offen.

Vor dem ersten Beleg und danach jederzeit stellt `npm run inbetriebnahme`
die Fragen, die sonst erst im Prüfungsfall gestellt werden: Sperrt der
Eimer wirklich? Beschreibt die freigegebene Verfahrensdokumentation diesen
Stand? Wurde geprobt? Es liest keine Checkliste, es misst.

### Aufbewahrungsort

| Was | Wo | Schutz |
|---|---|---|
| Belegdateien (Original) | S3-kompatibler Objektspeicher | Object Lock, Compliance-Modus |
| Datenbank | PostgreSQL | Rollen und Row Level Security |
| Freigegebene Verfahrensdokumentation | derselbe Objektspeicher, `verfahrensdoku/` | Hash in der Datenbank |

Anbieter des Objektspeichers: Hetzner Object Storage, Standort Nürnberg
(`nbg1`), Eimer **mit Object Lock angelegt** — nachträglich geht das nicht.
Hetzner beantwortet nur die Unterdomänenform (`DMS_S3_PFADFORM=nein`).
Auftragsverarbeitungsvertrag nach Art. 28 DSGVO mit der Hetzner Online GmbH:
⬜ offen — abzuschließen über das Hetzner-Kundenkonto, vor dem ersten Beleg.

### Datensicherung und Wiederherstellung

**Verfahren.** `npm run sicherung` zieht ein Abbild der Datenbankschemata
`public` und `app` (`pg_dump`, Format `custom`) und legt daneben ein
**Manifest** mit den Zählwerten der tragenden Tabellen. Die Belegdateien
selbst werden hier *nicht* mitgesichert: Sie liegen im Objektspeicher mit
Object Lock im Compliance-Modus, und ein zweiter Satz Kopien wäre ein
zweiter Ort, an dem sie altern.

**Die Probe ist Teil des Verfahrens, nicht ein Zusatz.**
`npm run sicherung:pruefen -- <verzeichnis>` holt die Sicherung in eine
eigene, anschließend verworfene Datenbank zurück und prüft dort fünf Dinge:

1. Lief das Zurückholen fehlerfrei?
2. Sind alle Zeilen da? (gegen das Manifest)
3. Trägt die Hash-Kette der Stempelereignisse?
4. Greifen RLS, Policies und die append-only-Trigger noch?
5. Liegen die archivierten Dateien noch, und stimmen ihre Hashes?

Punkt 4 ist der Grund für das ganze Verfahren: `pg_restore` bringt Zeilen
zurück und sagt nichts darüber, ob die Schutzmechanismen daran hängen. Ein
System ohne RLS sieht im Betrieb völlig normal aus.

Findet die Probe nichts vor — etwa weil die Sicherung noch keine
Stempelereignisse enthält —, sagt sie das ausdrücklich, statt Entwarnung zu
geben.

**Turnus:** ⬜ offen — festzulegen. Empfohlen: tägliche Sicherung,
Probe monatlich und nach jeder Änderung an Schema oder Ablage.

**Aufbewahrung der Sicherungen:** ⬜ offen — Ort, Verschlüsselung,
Aufbewahrungsdauer.

**Letzte geprobte Wiederherstellung:** wird nicht hier geführt, sondern von
der Probe selbst. Jeder Lauf von `npm run sicherung:pruefen` vermerkt
Zeitpunkt, Alter der Sicherung, Ausgang und Zählwerte in `sicherungs_probe`
(append-only, ohne Befundtexte). Die Frage „wann zuletzt, mit welchem
Ausgang" beantwortet `npm run inbetriebnahme` — sie ist eine Abfrage, keine
Erinnerung. Eine Probe, die sich nicht vermerken konnte, endet mit
Rückgabewert 1: Sie hat nicht stattgefunden.

### Änderungen am Verfahren

Änderungen am Ablauf sind Stammdaten, keine Programmierung: Stufenfolgen,
Stempeltypen, Betragsgrenzen und Zuständigkeiten stehen in
`prozessdefinition` / `prozessstufe` und werden **versioniert** — eine
laufende Akte behält die Fassung, unter der sie begonnen wurde
(`dokument_lauf.definition_version`).

Änderungen am Programm gehen über das Versionsverwaltungssystem; jede
Änderung am Datenmodell ist eine eigene Migrationsdatei unter
`supabase/migrations/` und wird nie nachträglich verändert.

Nach einer Änderung, die das Verfahren berührt, ist eine neue Fassung dieser
Dokumentation freizugeben (`npm run verfahrensdoku` und
`npm run verfahrensdoku:freigeben`).

### Notfall und Vertretung

Vertretung im laufenden Betrieb ist im System abgebildet: Die Aufgabe wandert
über die Eskalation, die Rolle bleibt beim Vertretenen — eine Vertretung
überträgt **keine** Rechte.

**Notfallzugriff** bei Ausfall des einzigen Zuständigen ist im System
abgebildet (Konzept §24.10, Migration `20260908100000`): Ein befristeter
Eintrag deckt **ein** Objekt, trägt einen Pflichtgrund und läuft nach
höchstens vierzehn Tagen von selbst aus.

Er erweitert die **Reichweite** vorhandener Rechte, nie ihre Art — wer nie
stempeln durfte, stempelt auch im Notfall nicht; Stammdatenpflege,
Benutzerverwaltung und Ablaufkonfiguration bleiben ausgenommen. Die
Rollenvergabe wird dabei **nicht** angefasst: In `benutzer_rolle_objekt`
entsteht keine Zuständigkeit, die es fachlich nie gab.

Eine Freigabe durch einen Zweiten gibt es bewusst nicht — sie wäre genau
dann nicht zu bekommen, wenn es darauf ankommt. An ihrer Stelle steht
**Sichtbarkeit**: Jeder laufende Zugriff steht über jeder Seite und ist für
alle im Mandanten einsehbar (`/notfall`).

Einrichten darf, wer das Recht `notfallzugriff` trägt — im Auslieferungs-
stand die Geschäftsleitung. **Wer dieses Recht bekommt, ist festzulegen:**
⬜ offen.

### Bekannte Einschränkungen

Diese Punkte gehören in eine ehrliche Verfahrensdokumentation, weil ein Prüfer
sie ohnehin findet:

- **Die Objektsperre greift nur mit S3.** Läuft das System gegen ein
  Dateiverzeichnis, bleibt `archiv_eintrag.storage_object_lock_bis` leer. Der
  Schutz besteht dann allein aus der Hash-Kette: Eine Änderung fällt auf, wird
  aber nicht verhindert.
- **Belege, die vor der ersten Freigabe archiviert wurden**, tragen keine
  Fassung. Diese Lücke lässt sich nicht nachträglich schließen — sie wäre eine
  Behauptung über ein Verfahren, das damals nicht beschrieben war. Sichtbar
  über `dms.archiv_ohne_verfahrensdoku()`.
- **Das System läuft auf einem Rechner.** Fällt er aus, steht es, bis er
  wiederhergestellt ist. Das ist für diese Größenordnung eine bewusste
  Entscheidung ([ADR 0007](adr/0007-betriebsumgebung.md)) und trägt nur,
  solange die Wiederherstellung tatsächlich geprobt wird — siehe „Letzte
  geprobte Wiederherstellung" oben. Ein zweiter Rechner ohne geprobtes
  Zurückholen wäre die schlechtere Absicherung.
- **Das Löschen nach Fristablauf geschieht nicht von selbst.** Fällige Belege
  stehen unter *Archiv*; gelöscht wird je Beleg auf ausdrückliche Handlung.
  Das ist Absicht — ein automatischer Lauf, der Belege entfernt, ist im
  Schadensfall nicht zurückzunehmen. Wer die Liste nicht regelmäßig ansieht,
  erfüllt die Löschpflicht trotzdem nicht: **Der Turnus gehört festgelegt**
  (⬜ offen).

## 2. Das Datenmodell

88 Tabellen. Sie sind der Gegenstand der Aufbewahrung — was
hier nicht steht, wird auch nicht aufbewahrt.

| Tabelle | Angelegt in |
|---|---|
| `mandant` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `benutzer` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `gruppe` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `gruppe_mitglied` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `spezialgebiet` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `kontenrahmen` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `umlageschluessel` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `ordnungsgruppe` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `konto` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `belegmerkmal` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `zahlungsweg` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `objekt` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `objekt_zustaendigkeit` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `spezialgebiet_zustaendigkeit` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `kreditor` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `kreditor_bankverbindung` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `vertrag` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `prozessdefinition` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `prozessstufe` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `prozess_override` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `stempeltyp` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `stempel_recht` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `vorgang` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument_datei` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument_seite` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument_merkmal` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `extraktion_feld` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `rechnung_fakten` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument_beziehung` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `dokument_lauf` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `aufgabe` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `stempel_ereignis` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `klaerung` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `zuweisung_ereignis` | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `einheit` | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `person` | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `person_bezug` | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `kontierung` | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `kontierung_35a` | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `rolle` | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `rolle_recht` | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `benutzer_rolle_objekt` | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `prozessknoten` | [`20260830120000_prozessknoten.sql`](../supabase/migrations/20260830120000_prozessknoten.sql) |
| `prozessstufe_stempeltyp` | [`20260830130000_stufe_stempeltyp.sql`](../supabase/migrations/20260830130000_stufe_stempeltyp.sql) |
| `prozessdefinition_ereignis` | [`20260831100000_prozess_entwurf.sql`](../supabase/migrations/20260831100000_prozess_entwurf.sql) |
| `delegation` | [`20260831110000_delegation.sql`](../supabase/migrations/20260831110000_delegation.sql) |
| `plausibilitaet_befund` | [`20260831120000_plausibilitaet.sql`](../supabase/migrations/20260831120000_plausibilitaet.sql) |
| `zuordnungs_merkmal` | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `kontierungs_muster` | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `korrektur_ereignis` | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `sitzung` | [`20260831180000_anmeldung.sql`](../supabase/migrations/20260831180000_anmeldung.sql) |
| `anmelde_ereignis` | [`20260831180000_anmeldung.sql`](../supabase/migrations/20260831180000_anmeldung.sql) |
| `zahlung` | [`20260831190000_zahlung.sql`](../supabase/migrations/20260831190000_zahlung.sql) |
| `aufbewahrungsfrist` | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `archiv_eintrag` | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `einschraenkung` | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `einsicht_gewaehrung` | [`20260831220000_einsicht.sql`](../supabase/migrations/20260831220000_einsicht.sql) |
| `zugriff_protokoll` | [`20260831220000_einsicht.sql`](../supabase/migrations/20260831220000_einsicht.sql) |
| `wartecontainer` | [`20260831230000_nebenlauf.sql`](../supabase/migrations/20260831230000_nebenlauf.sql) |
| `bauteil` | [`20260831230000_nebenlauf.sql`](../supabase/migrations/20260831230000_nebenlauf.sql) |
| `stapel` | [`20260831240000_stapel.sql`](../supabase/migrations/20260831240000_stapel.sql) |
| `stapel_seite` | [`20260831240000_stapel.sql`](../supabase/migrations/20260831240000_stapel.sql) |
| `vorlage` | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `ausgang` | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `verarbeitungsfehler` | [`20260901100000_fehlerkorb.sql`](../supabase/migrations/20260901100000_fehlerkorb.sql) |
| `dokument_layer` | [`20260901120000_layer.sql`](../supabase/migrations/20260901120000_layer.sql) |
| `eingangsquelle` | [`20260901160000_eingangsquelle.sql`](../supabase/migrations/20260901160000_eingangsquelle.sql) |
| `eingang_geholt` | [`20260901160000_eingangsquelle.sql`](../supabase/migrations/20260901160000_eingangsquelle.sql) |
| `verfahrensdokumentation` | [`20260902140000_verfahrensdoku.sql`](../supabase/migrations/20260902140000_verfahrensdoku.sql) |
| `schriftverkehr_fakten` | [`20260902180000_schriftverkehr.sql`](../supabase/migrations/20260902180000_schriftverkehr.sql) |
| `loeschung` | [`20260903140000_loeschen.sql`](../supabase/migrations/20260903140000_loeschen.sql) |
| `benachrichtigung` | [`20260907100000_benachrichtigung.sql`](../supabase/migrations/20260907100000_benachrichtigung.sql) |
| `betrieb_lebenszeichen` | [`20260907140000_lebenszeichen.sql`](../supabase/migrations/20260907140000_lebenszeichen.sql) |
| `notfallzugriff` | [`20260908100000_notfallzugriff.sql`](../supabase/migrations/20260908100000_notfallzugriff.sql) |
| `layer_position_ereignis` | [`20260922120000_stempel_verschieben.sql`](../supabase/migrations/20260922120000_stempel_verschieben.sql) |
| `gespeicherte_suche` | [`20260923120000_gespeicherte_suche.sql`](../supabase/migrations/20260923120000_gespeicherte_suche.sql) |
| `sicherungs_probe` | [`20260924100000_sicherungs_probe.sql`](../supabase/migrations/20260924100000_sicherungs_probe.sql) |
| `uebernahme_eintrag` | [`20260925100000_uebernahme.sql`](../supabase/migrations/20260925100000_uebernahme.sql) |
| `pflichtfeld` | [`20260928100000_pflichtfeld.sql`](../supabase/migrations/20260928100000_pflichtfeld.sql) |
| `kreditor_vorschlag` | [`20260930100000_kreditor_vorschlag.sql`](../supabase/migrations/20260930100000_kreditor_vorschlag.sql) |
| `paginierung` | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `paginierung_zaehler` | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `dms` | [`20261006150000_ablagen.sql`](../supabase/migrations/20261006150000_ablagen.sql) |
| `dms` | [`20261006170000_schriftverkehr_verteilung.sql`](../supabase/migrations/20261006170000_schriftverkehr_verteilung.sql) |
| `dms` | [`20261226100000_dauerakte.sql`](../supabase/migrations/20261226100000_dauerakte.sql) |
| `dms` | [`20261226120000_anbindung.sql`](../supabase/migrations/20261226120000_anbindung.sql) |
| `dms` | [`20261226120000_anbindung.sql`](../supabase/migrations/20261226120000_anbindung.sql) |

## 3. Unveränderlichkeit: die Trigger

Diese Regeln wirken in der Datenbank und damit unabhängig davon, ob die
Anwendung sich daran hält. Eine Regel, die nur im Anwendungscode stünde, wäre
eine Absichtserklärung — hier ist sie eine Sperre.

| Trigger | Auf | Wann | Quelle |
|---|---|---|---|
| `stempel_ereignis_kette` | `stempel_ereignis` | before insert | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `stempel_ereignis_unveraenderlich` | `stempel_ereignis` | before update or delete | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `zuweisung_ereignis_unveraenderlich` | `zuweisung_ereignis` | before update or delete | [`20260828100000_kern.sql`](../supabase/migrations/20260828100000_kern.sql) |
| `kontierung_umlageflag` | `kontierung` | after insert or update or delete | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `prozessdefinition_ereignis_unveraenderlich` | `prozessdefinition_ereignis` | before update or delete | [`20260831100000_prozess_entwurf.sql`](../supabase/migrations/20260831100000_prozess_entwurf.sql) |
| `korrektur_ereignis_unveraenderlich` | `korrektur_ereignis` | before update or delete | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `stempel_ereignis_freigabe_hash` | `stempel_ereignis` | before insert | [`20260831190000_zahlung.sql`](../supabase/migrations/20260831190000_zahlung.sql) |
| `archiv_eintrag_unveraenderlich` | `archiv_eintrag` | before update or delete | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `einschraenkung_spiegel` | `einschraenkung` | after insert or update or delete | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `dokument_archiv_schutz` | `dokument` | before update or delete | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `kontierung_archiv_schutz` | `kontierung` | before insert or update or delete | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `rechnung_fakten_archiv_schutz` | `rechnung_fakten` | before insert or update or delete | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `zugriff_protokoll_unveraenderlich` | `zugriff_protokoll` | before update or delete | [`20260831220000_einsicht.sql`](../supabase/migrations/20260831220000_einsicht.sql) |
| `mandant_vorlagen` | `mandant` | after insert | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `dokument_layer_unveraenderlich` | `dokument_layer` | before update | [`20260901120000_layer.sql`](../supabase/migrations/20260901120000_layer.sql) |
| `stempel_ereignis_layer` | `stempel_ereignis` | after insert | [`20260901120000_layer.sql`](../supabase/migrations/20260901120000_layer.sql) |
| `verfahrensdoku_unveraenderlich` | `verfahrensdokumentation` | before update or delete | [`20260902140000_verfahrensdoku.sql`](../supabase/migrations/20260902140000_verfahrensdoku.sql) |
| `schriftverkehr_fakten_archiv_schutz` | `schriftverkehr_fakten` | before insert or update or delete | [`20260902180000_schriftverkehr.sql`](../supabase/migrations/20260902180000_schriftverkehr.sql) |
| `kreditor_bankverbindung_bestaetigung` | `kreditor_bankverbindung` | before update | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `vorlage_aenderung` | `vorlage` | before insert or update | [`20260903120000_vorlagen_rechte.sql`](../supabase/migrations/20260903120000_vorlagen_rechte.sql) |
| `loeschung_unveraenderlich` | `loeschung` | before update or delete | [`20260903140000_loeschen.sql`](../supabase/migrations/20260903140000_loeschen.sql) |
| `notfallzugriff_unveraenderlich` | `notfallzugriff` | before update or delete | [`20260908100000_notfallzugriff.sql`](../supabase/migrations/20260908100000_notfallzugriff.sql) |
| `dokument_spezialgebiet` | `dokument` | before insert or update of ordnungsgruppe_id | [`20260911100000_kategorie_automatik.sql`](../supabase/migrations/20260911100000_kategorie_automatik.sql) |
| `ordnungsgruppe_ablauf_recht` | `ordnungsgruppe` | before insert or update | [`20260911110000_kategorie_steuerung_recht.sql`](../supabase/migrations/20260911110000_kategorie_steuerung_recht.sql) |
| `layer_position_ereignis_unveraenderlich` | `layer_position_ereignis` | before update or delete | [`20260922120000_stempel_verschieben.sql`](../supabase/migrations/20260922120000_stempel_verschieben.sql) |
| `dokument_layer_position_protokoll` | `dokument_layer` | after update | [`20260922120000_stempel_verschieben.sql`](../supabase/migrations/20260922120000_stempel_verschieben.sql) |
| `aaa_stempel_ereignis_vier_augen` | `stempel_ereignis` | before insert | [`20260922140000_vier_augen.sql`](../supabase/migrations/20260922140000_vier_augen.sql) |
| `sicherungs_probe_unveraenderlich` | `sicherungs_probe` | before update or delete | [`20260924100000_sicherungs_probe.sql`](../supabase/migrations/20260924100000_sicherungs_probe.sql) |
| `uebernahme_eintrag_unveraenderlich` | `uebernahme_eintrag` | before update or delete | [`20260925100000_uebernahme.sql`](../supabase/migrations/20260925100000_uebernahme.sql) |
| `kontierung_35a_archiv_schutz` | `kontierung_35a` | before insert or update or delete | [`20260926110000_kontierung_35a_schutz.sql`](../supabase/migrations/20260926110000_kontierung_35a_schutz.sql) |
| `dokument_paginiernummer_fest` | `dokument` | before update of paginiernummer | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `dokument_ablage_vorgabe` | `dms` | before insert or update of ablage_id | [`20261006150000_ablagen.sql`](../supabase/migrations/20261006150000_ablagen.sql) |
| `schriftverkehr_regel_pruefen` | `dms` | before insert or update | [`20261006170000_schriftverkehr_verteilung.sql`](../supabase/migrations/20261006170000_schriftverkehr_verteilung.sql) |
| `prozessdefinition_ablage_pruefen` | `dms` | before insert or update of ablage_id | [`20261009100000_ablage_ablauf_kundenrechnung.sql`](../supabase/migrations/20261009100000_ablage_ablauf_kundenrechnung.sql) |
| `rechnung_fakten_zahlungsziel_faelligkeit` | `dms` | after insert or update of zahlungsziel | [`20261009100000_ablage_ablauf_kundenrechnung.sql`](../supabase/migrations/20261009100000_ablage_ablauf_kundenrechnung.sql) |
| `dauerakte_fakten_archiv_schutz` | `dms` | before insert or update or delete | [`20261226100000_dauerakte.sql`](../supabase/migrations/20261226100000_dauerakte.sql) |
| `dauerakte_fakten_frist` | `dms` | after insert or update of gueltig_bis | [`20261226100000_dauerakte.sql`](../supabase/migrations/20261226100000_dauerakte.sql) |
| `anbindung_lauf_unveraenderlich` | `dms` | before update or delete | [`20261226120000_anbindung.sql`](../supabase/migrations/20261226120000_anbindung.sql) |
| `anbindung_anmeldung_schutz` | `dms` | before insert or update | [`20261226130000_anbindung_anmeldung.sql`](../supabase/migrations/20261226130000_anbindung_anmeldung.sql) |
| `stempel_recht_vorbereiten` | `stempel_recht` | before insert | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |
| `stempel_recht_unveraenderlich` | `stempel_recht` | before update | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |
| `objekt_stempelrechte_schutz` | `objekt` | before insert or update of stempelrechte_eigen | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |
| `aab_stempel_ereignis_recht` | `stempel_ereignis` | before insert | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |

## 4. Zugriffsschutz: die Policies

Row Level Security ist in diesem System die Sicherheitsgrenze, nicht ein
Feature. Jede Abfrage läuft unter der Rolle `dms_app` — nicht als
Tabelleneigentümer —, sodass die Policies nicht umgangen werden können.

Tabellen mit Policies (77): `anmelde_ereignis`, `archiv_eintrag`, `aufbewahrungsfrist`, `aufgabe`, `ausgang`, `bauteil`, `belegmerkmal`, `benachrichtigung`, `benutzer`, `benutzer_rolle_objekt`, `delegation`, `dokument`, `dokument_beziehung`, `dokument_datei`, `dokument_lauf`, `dokument_merkmal`, `dokument_seite`, `einheit`, `einschraenkung`, `einsicht_gewaehrung`, `extraktion_feld`, `gespeicherte_suche`, `gruppe`, `gruppe_mitglied`, `klaerung`, `kontenrahmen`, `kontierung`, `kontierung_35a`, `kontierungs_muster`, `konto`, `korrektur_ereignis`, `kreditor`, `kreditor_bankverbindung`, `kreditor_vorschlag`, `layer_position_ereignis`, `loeschung`, `mandant`, `notfallzugriff`, `objekt`, `objekt_zustaendigkeit`, `ordnungsgruppe`, `paginierung`, `paginierung_zaehler`, `person`, `person_bezug`, `pflichtfeld`, `plausibilitaet_befund`, `prozess_override`, `prozessdefinition`, `prozessdefinition_ereignis`, `prozessknoten`, `prozessstufe`, `prozessstufe_stempeltyp`, `rechnung_fakten`, `rolle`, `rolle_recht`, `schriftverkehr_fakten`, `sitzung`, `spezialgebiet`, `spezialgebiet_zustaendigkeit`, `stapel`, `stapel_seite`, `stempel_ereignis`, `stempel_recht`, `stempeltyp`, `uebernahme_eintrag`, `umlageschluessel`, `verfahrensdokumentation`, `vertrag`, `vorgang`, `vorlage`, `wartecontainer`, `zahlung`, `zahlungsweg`, `zugriff_protokoll`, `zuordnungs_merkmal`, `zuweisung_ereignis`

| Policy | Tabelle | Art | Quelle |
|---|---|---|---|
| `mandant_sicht` | `mandant` | select | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `benutzer_sicht` | `benutzer` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `gruppe_sicht` | `gruppe` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `gruppe_mitglied_sicht` | `gruppe_mitglied` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `spezialgebiet_sicht` | `spezialgebiet` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `spezialgebiet_zustaendigkeit_sicht` | `spezialgebiet_zustaendigkeit` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `kontenrahmen_sicht` | `kontenrahmen` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `konto_sicht` | `konto` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `umlageschluessel_sicht` | `umlageschluessel` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `ordnungsgruppe_sicht` | `ordnungsgruppe` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `belegmerkmal_sicht` | `belegmerkmal` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `zahlungsweg_sicht` | `zahlungsweg` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `objekt_sicht` | `objekt` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `objekt_zustaendigkeit_sicht` | `objekt_zustaendigkeit` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `kreditor_sicht` | `kreditor` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `kreditor_bankverbindung_sicht` | `kreditor_bankverbindung` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `vertrag_sicht` | `vertrag` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `prozessdefinition_sicht` | `prozessdefinition` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `prozessstufe_sicht` | `prozessstufe` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `prozess_override_sicht` | `prozess_override` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `stempeltyp_sicht` | `stempeltyp` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `stempel_recht_sicht` | `stempel_recht` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `vorgang_sicht` | `vorgang` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_sicht` | `dokument` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_datei_sicht` | `dokument_datei` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_seite_sicht` | `dokument_seite` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_merkmal_sicht` | `dokument_merkmal` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `extraktion_feld_sicht` | `extraktion_feld` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `rechnung_fakten_sicht` | `rechnung_fakten` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_beziehung_sicht` | `dokument_beziehung` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `dokument_lauf_sicht` | `dokument_lauf` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `klaerung_sicht` | `klaerung` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `zuweisung_ereignis_sicht` | `zuweisung_ereignis` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `aufgabe_sicht` | `aufgabe` | all | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `stempel_ereignis_lesen` | `stempel_ereignis` | select | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `stempel_ereignis_anlegen` | `stempel_ereignis` | insert | [`20260828100100_rls.sql`](../supabase/migrations/20260828100100_rls.sql) |
| `einheit_sicht` | `einheit` | all | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `person_sicht` | `person` | all | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `person_bezug_sicht` | `person_bezug` | all | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `kontierung_sicht` | `kontierung` | all | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `kontierung_35a_sicht` | `kontierung_35a` | all | [`20260828120000_einheit_person_kontierung.sql`](../supabase/migrations/20260828120000_einheit_person_kontierung.sql) |
| `rolle_sicht` | `rolle` | all | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `rolle_recht_sicht` | `rolle_recht` | all | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `benutzer_rolle_objekt_sicht` | `benutzer_rolle_objekt` | all | [`20260830100000_rollen.sql`](../supabase/migrations/20260830100000_rollen.sql) |
| `prozessknoten_sicht` | `prozessknoten` | all | [`20260830120000_prozessknoten.sql`](../supabase/migrations/20260830120000_prozessknoten.sql) |
| `prozessstufe_stempeltyp_sicht` | `prozessstufe_stempeltyp` | all | [`20260830130000_stufe_stempeltyp.sql`](../supabase/migrations/20260830130000_stufe_stempeltyp.sql) |
| `prozessdefinition_ereignis_lesen` | `prozessdefinition_ereignis` | select | [`20260831100000_prozess_entwurf.sql`](../supabase/migrations/20260831100000_prozess_entwurf.sql) |
| `prozessdefinition_ereignis_anlegen` | `prozessdefinition_ereignis` | insert | [`20260831100000_prozess_entwurf.sql`](../supabase/migrations/20260831100000_prozess_entwurf.sql) |
| `delegation_sicht` | `delegation` | select | [`20260831110000_delegation.sql`](../supabase/migrations/20260831110000_delegation.sql) |
| `delegation_anlegen` | `delegation` | insert | [`20260831110000_delegation.sql`](../supabase/migrations/20260831110000_delegation.sql) |
| `delegation_widerrufen` | `delegation` | update | [`20260831110000_delegation.sql`](../supabase/migrations/20260831110000_delegation.sql) |
| `plausibilitaet_befund_sicht` | `plausibilitaet_befund` | all | [`20260831120000_plausibilitaet.sql`](../supabase/migrations/20260831120000_plausibilitaet.sql) |
| `zuordnungs_merkmal_sicht` | `zuordnungs_merkmal` | all | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `kontierungs_muster_sicht` | `kontierungs_muster` | all | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `korrektur_ereignis_lesen` | `korrektur_ereignis` | select | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `korrektur_ereignis_anlegen` | `korrektur_ereignis` | insert | [`20260831130000_lernspeicher.sql`](../supabase/migrations/20260831130000_lernspeicher.sql) |
| `dokument_sicht` | `dokument` | all | [`20260831140000_zuordnungssicht.sql`](../supabase/migrations/20260831140000_zuordnungssicht.sql) |
| `dokument_lesen` | `dokument` | select | [`20260831160000_dokument_policies_trennen.sql`](../supabase/migrations/20260831160000_dokument_policies_trennen.sql) |
| `dokument_anlegen` | `dokument` | insert | [`20260831160000_dokument_policies_trennen.sql`](../supabase/migrations/20260831160000_dokument_policies_trennen.sql) |
| `dokument_aendern` | `dokument` | update | [`20260831160000_dokument_policies_trennen.sql`](../supabase/migrations/20260831160000_dokument_policies_trennen.sql) |
| `dokument_loeschen` | `dokument` | delete | [`20260831160000_dokument_policies_trennen.sql`](../supabase/migrations/20260831160000_dokument_policies_trennen.sql) |
| `sitzung_eigene` | `sitzung` | select | [`20260831180000_anmeldung.sql`](../supabase/migrations/20260831180000_anmeldung.sql) |
| `anmelde_ereignis_eigene` | `anmelde_ereignis` | select | [`20260831180000_anmeldung.sql`](../supabase/migrations/20260831180000_anmeldung.sql) |
| `zahlung_sicht` | `zahlung` | all | [`20260831190000_zahlung.sql`](../supabase/migrations/20260831190000_zahlung.sql) |
| `dokument_lesen` | `dokument` | select | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `aufbewahrungsfrist_sicht` | `aufbewahrungsfrist` | all | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `archiv_eintrag_sicht` | `archiv_eintrag` | select | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `einschraenkung_sicht` | `einschraenkung` | select | [`20260831200000_archiv.sql`](../supabase/migrations/20260831200000_archiv.sql) |
| `anmelde_ereignis_eigene` | `anmelde_ereignis` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `aufbewahrungsfrist_sicht` | `aufbewahrungsfrist` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `aufgabe_sicht` | `aufgabe` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `belegmerkmal_sicht` | `belegmerkmal` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `benutzer_sicht` | `benutzer` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `benutzer_rolle_objekt_sicht` | `benutzer_rolle_objekt` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `delegation_anlegen` | `delegation` | insert | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `delegation_sicht` | `delegation` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `delegation_widerrufen` | `delegation` | update | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `dokument_aendern` | `dokument` | update | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `dokument_anlegen` | `dokument` | insert | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `dokument_lesen` | `dokument` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `dokument_loeschen` | `dokument` | delete | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `einheit_sicht` | `einheit` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `einschraenkung_sicht` | `einschraenkung` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `gruppe_sicht` | `gruppe` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `gruppe_mitglied_sicht` | `gruppe_mitglied` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `kontenrahmen_sicht` | `kontenrahmen` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `kontierungs_muster_sicht` | `kontierungs_muster` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `konto_sicht` | `konto` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `korrektur_ereignis_anlegen` | `korrektur_ereignis` | insert | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `kreditor_sicht` | `kreditor` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `kreditor_bankverbindung_sicht` | `kreditor_bankverbindung` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `mandant_sicht` | `mandant` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `objekt_sicht` | `objekt` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `objekt_zustaendigkeit_sicht` | `objekt_zustaendigkeit` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `ordnungsgruppe_sicht` | `ordnungsgruppe` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `person_sicht` | `person` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `person_bezug_sicht` | `person_bezug` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozess_override_sicht` | `prozess_override` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessdefinition_sicht` | `prozessdefinition` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessdefinition_ereignis_anlegen` | `prozessdefinition_ereignis` | insert | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessdefinition_ereignis_lesen` | `prozessdefinition_ereignis` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessknoten_sicht` | `prozessknoten` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessstufe_sicht` | `prozessstufe` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `prozessstufe_stempeltyp_sicht` | `prozessstufe_stempeltyp` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `rolle_sicht` | `rolle` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `rolle_recht_sicht` | `rolle_recht` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `sitzung_eigene` | `sitzung` | select | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `spezialgebiet_sicht` | `spezialgebiet` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `spezialgebiet_zustaendigkeit_sicht` | `spezialgebiet_zustaendigkeit` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `stempel_ereignis_anlegen` | `stempel_ereignis` | insert | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `stempel_recht_sicht` | `stempel_recht` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `stempeltyp_sicht` | `stempeltyp` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `umlageschluessel_sicht` | `umlageschluessel` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `vertrag_sicht` | `vertrag` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `vorgang_sicht` | `vorgang` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `zahlungsweg_sicht` | `zahlungsweg` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `zuordnungs_merkmal_sicht` | `zuordnungs_merkmal` | all | [`20260831210000_policies_initplan.sql`](../supabase/migrations/20260831210000_policies_initplan.sql) |
| `einsicht_gewaehrung_sicht` | `einsicht_gewaehrung` | all | [`20260831220000_einsicht.sql`](../supabase/migrations/20260831220000_einsicht.sql) |
| `zugriff_protokoll_lesen` | `zugriff_protokoll` | select | [`20260831220000_einsicht.sql`](../supabase/migrations/20260831220000_einsicht.sql) |
| `wartecontainer_sicht` | `wartecontainer` | all | [`20260831230000_nebenlauf.sql`](../supabase/migrations/20260831230000_nebenlauf.sql) |
| `bauteil_sicht` | `bauteil` | all | [`20260831230000_nebenlauf.sql`](../supabase/migrations/20260831230000_nebenlauf.sql) |
| `stapel_sicht` | `stapel` | all | [`20260831240000_stapel.sql`](../supabase/migrations/20260831240000_stapel.sql) |
| `stapel_seite_sicht` | `stapel_seite` | all | [`20260831240000_stapel.sql`](../supabase/migrations/20260831240000_stapel.sql) |
| `vorlage_sicht` | `vorlage` | all | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `ausgang_sicht` | `ausgang` | select | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `ausgang_anlegen` | `ausgang` | insert | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `ausgang_wiederholen` | `ausgang` | update | [`20260831250000_postausgang.sql`](../supabase/migrations/20260831250000_postausgang.sql) |
| `verfahrensdoku_lesen` | `verfahrensdokumentation` | select | [`20260902140000_verfahrensdoku.sql`](../supabase/migrations/20260902140000_verfahrensdoku.sql) |
| `verfahrensdoku_anlegen` | `verfahrensdokumentation` | insert | [`20260902140000_verfahrensdoku.sql`](../supabase/migrations/20260902140000_verfahrensdoku.sql) |
| `schriftverkehr_fakten_sicht` | `schriftverkehr_fakten` | all | [`20260902180000_schriftverkehr.sql`](../supabase/migrations/20260902180000_schriftverkehr.sql) |
| `objekt_lesen` | `objekt` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `objekt_schreiben` | `objekt` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `kreditor_lesen` | `kreditor` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `kreditor_schreiben` | `kreditor` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `bankverbindung_lesen` | `kreditor_bankverbindung` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `bankverbindung_schreiben` | `kreditor_bankverbindung` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `konto_lesen` | `konto` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `konto_schreiben` | `konto` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `kontenrahmen_lesen` | `kontenrahmen` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `kontenrahmen_schreiben` | `kontenrahmen` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `ordnungsgruppe_lesen` | `ordnungsgruppe` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `ordnungsgruppe_schreiben` | `ordnungsgruppe` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `spezialgebiet_lesen` | `spezialgebiet` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `spezialgebiet_schreiben` | `spezialgebiet` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `zahlungsweg_lesen` | `zahlungsweg` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `zahlungsweg_schreiben` | `zahlungsweg` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `aufbewahrungsfrist_lesen` | `aufbewahrungsfrist` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `aufbewahrungsfrist_schreiben` | `aufbewahrungsfrist` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `benutzer_lesen` | `benutzer` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `benutzer_schreiben` | `benutzer` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `rolle_lesen` | `rolle` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `rolle_schreiben` | `rolle` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `rolle_recht_lesen` | `rolle_recht` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `rolle_recht_schreiben` | `rolle_recht` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `benutzer_rolle_objekt_lesen` | `benutzer_rolle_objekt` | select | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `benutzer_rolle_objekt_schreiben` | `benutzer_rolle_objekt` | all | [`20260903100000_stammdaten_rechte.sql`](../supabase/migrations/20260903100000_stammdaten_rechte.sql) |
| `vorlage_lesen` | `vorlage` | select | [`20260903120000_vorlagen_rechte.sql`](../supabase/migrations/20260903120000_vorlagen_rechte.sql) |
| `vorlage_schreiben` | `vorlage` | all | [`20260903120000_vorlagen_rechte.sql`](../supabase/migrations/20260903120000_vorlagen_rechte.sql) |
| `loeschung_lesen` | `loeschung` | select | [`20260903140000_loeschen.sql`](../supabase/migrations/20260903140000_loeschen.sql) |
| `benachrichtigung_eigene` | `benachrichtigung` | all | [`20260907100000_benachrichtigung.sql`](../supabase/migrations/20260907100000_benachrichtigung.sql) |
| `notfallzugriff_lesen` | `notfallzugriff` | select | [`20260908100000_notfallzugriff.sql`](../supabase/migrations/20260908100000_notfallzugriff.sql) |
| `notfallzugriff_schreiben` | `notfallzugriff` | insert | [`20260908100000_notfallzugriff.sql`](../supabase/migrations/20260908100000_notfallzugriff.sql) |
| `notfallzugriff_beenden` | `notfallzugriff` | update | [`20260908100000_notfallzugriff.sql`](../supabase/migrations/20260908100000_notfallzugriff.sql) |
| `stempel_recht_lesen` | `stempel_recht` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `stempel_recht_schreiben` | `stempel_recht` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `gruppe_lesen` | `gruppe` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `gruppe_schreiben` | `gruppe` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `gruppe_mitglied_lesen` | `gruppe_mitglied` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `gruppe_mitglied_schreiben` | `gruppe_mitglied` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `stempeltyp_lesen` | `stempeltyp` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `stempeltyp_schreiben` | `stempeltyp` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessdefinition_lesen` | `prozessdefinition` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessdefinition_schreiben` | `prozessdefinition` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessstufe_lesen` | `prozessstufe` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessstufe_schreiben` | `prozessstufe` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessknoten_lesen` | `prozessknoten` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessknoten_schreiben` | `prozessknoten` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessstufe_stempeltyp_lesen` | `prozessstufe_stempeltyp` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozessstufe_stempeltyp_schreiben` | `prozessstufe_stempeltyp` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozess_override_lesen` | `prozess_override` | select | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `prozess_override_schreiben` | `prozess_override` | all | [`20260909100000_konfigurationsrechte.sql`](../supabase/migrations/20260909100000_konfigurationsrechte.sql) |
| `layer_position_ereignis_lesen` | `layer_position_ereignis` | select | [`20260922120000_stempel_verschieben.sql`](../supabase/migrations/20260922120000_stempel_verschieben.sql) |
| `gespeicherte_suche_eigene` | `gespeicherte_suche` | all | [`20260923120000_gespeicherte_suche.sql`](../supabase/migrations/20260923120000_gespeicherte_suche.sql) |
| `uebernahme_eintrag_lesen` | `uebernahme_eintrag` | select | [`20260925100000_uebernahme.sql`](../supabase/migrations/20260925100000_uebernahme.sql) |
| `uebernahme_eintrag_anlegen` | `uebernahme_eintrag` | insert | [`20260925100000_uebernahme.sql`](../supabase/migrations/20260925100000_uebernahme.sql) |
| `pflichtfeld_lesen` | `pflichtfeld` | select | [`20260928100000_pflichtfeld.sql`](../supabase/migrations/20260928100000_pflichtfeld.sql) |
| `pflichtfeld_schreiben` | `pflichtfeld` | all | [`20260928100000_pflichtfeld.sql`](../supabase/migrations/20260928100000_pflichtfeld.sql) |
| `kreditor_vorschlag_lesen` | `kreditor_vorschlag` | select | [`20260930100000_kreditor_vorschlag.sql`](../supabase/migrations/20260930100000_kreditor_vorschlag.sql) |
| `kreditor_vorschlag_entscheiden` | `kreditor_vorschlag` | update | [`20260930100000_kreditor_vorschlag.sql`](../supabase/migrations/20260930100000_kreditor_vorschlag.sql) |
| `paginierung_lesen` | `paginierung` | select | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `paginierung_schreiben` | `paginierung` | all | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `paginierung_zaehler_lesen` | `paginierung_zaehler` | select | [`20261002100000_eingangsstempel_paginierung.sql`](../supabase/migrations/20261002100000_eingangsstempel_paginierung.sql) |
| `stempel_recht_anlegen` | `stempel_recht` | insert | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |
| `stempel_recht_beenden` | `stempel_recht` | update | [`20261227120000_stempelrechte.sql`](../supabase/migrations/20261227120000_stempelrechte.sql) |

## 5. Ein- und Ausgang

Je Richtung gibt es genau **eine** Schleuse. Jeder Beleg — hochgeladen, aus
einem überwachten Ordner geholt, aus einem Postfach abgerufen oder aus einem
Stapel getrennt — geht durch `dokumentAufnehmen`, mit derselben Hash-,
Dubletten- und Warteschlangenbehandlung. Nichts verlässt das Haus außerhalb
des Ausgangsbuchs (`postAnlegen`).

| Weg | Rolle | Modul |
|---|---|---|
| Eingang | nutzt sie | [`src/app/lib/posteingang-aktionen.ts`](../src/app/lib/posteingang-aktionen.ts) |
| Ausgang | nutzt sie | [`src/app/lib/zahlungsmittel.ts`](../src/app/lib/zahlungsmittel.ts) |
| Ausgang | nutzt sie | [`src/benachrichtigung/index.ts`](../src/benachrichtigung/index.ts) |
| Eingang | nutzt sie | [`src/eingang/index.ts`](../src/eingang/index.ts) |
| Ausgang | nutzt sie | [`src/einsicht/index.ts`](../src/einsicht/index.ts) |
| Eingang | Schleuse | [`src/ingest/aufnehmen.ts`](../src/ingest/aufnehmen.ts) |
| Ausgang | Schleuse | [`src/postausgang/index.ts`](../src/postausgang/index.ts) |
| Eingang | nutzt sie | [`src/stapel/index.ts`](../src/stapel/index.ts) |
| Eingang | nutzt sie | [`src/uebernahme/index.ts`](../src/uebernahme/index.ts) |
| Ausgang | nutzt sie | [`src/workflow/systemaktion.ts`](../src/workflow/systemaktion.ts) |

## 6. Nachweis der Wirksamkeit

Für die GoBD genügt es nicht, Kontrollen zu beschreiben — sie müssen wirksam
sein. Die folgenden Zusicherungen werden bei jedem Testlauf geprüft. Der
Testname *ist* die Zusicherung; verschwindet sie hier, ist sie nicht mehr
belegt.

### [`tests/ablage-ablauf.test.ts`](../tests/ablage-ablauf.test.ts)

- eine Lieferantenrechnung nimmt den Hausstandard, eine Kundenrechnung ihren eigenen
- ein Ablauf der Ablage schlaegt den Hausstandard -- und die Kategorie
- eine neue Ablage bringt je Belegart einen Entwurf des Hausstandards mit
- ohne das Recht, Ablaeufe zu konfigurieren, entsteht die Ablage trotzdem -- nur ohne Entwurf
- beim Ablagewechsel folgt der Lauf -- solange keine Entscheidung darin liegt
- die Ablage begrenzt die Belegart: Kundenrechnungen werden nicht zur Lieferantenrechnung
- ablaufWaehlen ist die eine Stelle -- mit Vorgabe fuer eine andere Belegart und Ablage
- Kunde ist eine Person; ohne Kunden ist die Rechnung nachzutragen
- laeuft Pruefung → Versandfreigabe → Versendet → Zahlungseingang, faellig am Zahlungsziel

### [`tests/ablage-s3.test.ts`](../tests/ablage-s3.test.ts)

- erkennt die S3-Ablage als sperrbar
- erkennt die Dateisystem-Ablage als nicht sperrbar
- legt eine Datei ab und liest sie unveraendert zurueck
- meldet eine fehlende Datei als Fehler
- meldet ohne Sperre schlicht keine
- sperrt bis zum Datum und sagt das auch
- bewahrt das Original, wenn jemand darueber schreibt
- gibt die Kennung der Fassung heraus, die sie gesperrt hat
- laesst die Frist verlaengern
- laesst die Frist nicht verkuerzen
- ohne Object Lock am Eimer schlaegt die Sperre fehl

### [`tests/ablage.test.ts`](../tests/ablage.test.ts)

- legt einen Beleg ohne Angabe ueber seine Belegart ab
- nimmt eine gewaehlte Ablage und merkt sich den Menschen
- faellt fuer eine Belegart ohne Ablage auf den Standard zurueck
- stellt die Ablage mit der Belegart um -- nur ohne Wahl eines Menschen
- ein Sichtrecht auf eine Ablage versteckt die anderen -- auch im eigenen Objekt
- "alle" schlaegt die Einzelwahl derselben Aktion -- es steht nur einmal da
- einer Rolle mit Sichtrecht laesst sich das ansehen nicht ganz nehmen -- nur einschraenken
- nur ein Recht, das je Ablage wirkt, laesst sich je Ablage vergeben
- ohne jedes Sichtrecht aus einer Rolle gelten alle Ablagen -- gemessen am Beleg
- eine fremde oder deaktivierte Ablage laesst sich an keinem Beleg setzen
- ein Recht zeigt nie auf die Ablage eines anderen Hauses
- ein fremder Mandant sieht keine Ablage von Nord
- Rechte vergeben darf nur, wer Benutzer verwaltet -- gemessen an der Wirkung
- eine neue Ablage legt an, wer Stammdaten pflegt; Anna nicht
- weist einen doppelten Kurzcode und eine unbekannte Belegart ab
- die Standard-Ablage laesst sich nicht deaktivieren
- wechselt mit Begruendung und hinterlaesst ein Korrekturereignis
- verlangt eine Begruendung und weist dieselbe Ablage ab
- in eine Ablage legen darf nur, wer dort bearbeiten darf
- ein bearbeiten mit Belegartgeltung oeffnet den Wechsel nur fuer diese Belegart
- ein fremder Mandant findet den Beleg nicht

### [`tests/anbindung-remas.test.ts`](../tests/anbindung-remas.test.ts)

- bildet ein Objekt mit Anschrift und Verwaltungsart ab
- liest den Einheitstyp aus der Nutzung und nimmt Gewerbeflaeche, wenn keine Wohnflaeche da ist
- leitet die Art der Person aus ihren Bezuegen ab: Eigentum schlaegt Miete schlaegt sonstiges
- braucht fuer einen Bezug einen Beginn -- notfalls den Tag, an dem Remas ihn anlegte
- laesst ein Profil ohne E-Mail oder ohne Konto aus und nimmt sonst user_id als Kennung
- loest die Zustaendigkeit ueber profiles.id → user_id auf
- macht aus Aufgabe, Projekt und Schaden Vorgaenge mit eindeutiger Kennung je Art
- meldet fehlende Tabellen und Spalten als Abweichung, ohne Daten
- filtert immer auf den Mandanten und liest seitenweise
- nennt einen abgewiesenen Schluessel beim Namen, nicht die Adresse
- liefert Benutzer, Zustaendigkeiten und Vorgaenge zusammenhaengend

### [`tests/anbindung.test.ts`](../tests/anbindung.test.ts)

- legt beim ersten Lauf an und aendert beim zweiten nichts
- zieht eine Aenderung nach und setzt Verschwundenes inaktiv statt zu loeschen
- bindet ein von Hand angelegtes Objekt mit derselben Nummer an den Wirt, statt es zu verdoppeln
- ueberspringt, was auf einen unbekannten Bezug zeigt, und laeuft weiter
- laesst den Bestand stehen, wenn die Quelle fuer eine Tabelle nichts liefert
- beendet bei einem Zustaendigkeitswechsel die alte Zeile und legt eine neue an
- laesst einen gesperrten Kreditor gesperrt, auch wenn der Wirt ihn aktiv nennt
- schreibt nichts, wenn die Form der Quelle abweicht
- lehnt einen Traeger ohne stammdaten_pflegen ab
- spiegelt ohne benutzer_verwalten die Stammdaten, aber keine Benutzer -- mit Befund
- haelt den Traeger aktiv, auch wenn der Wirt ihn inaktiv meldet -- mit Befund
- gibt einem gespiegelten Benutzer keine Rolle
- zeigt einem fremden Mandanten nichts vom Spiegel
- zeigt einem fremden Mandanten weder Anbindung noch Laeufe
- erlaubt je Mandant genau eine aktive Anbindung (E-1)
- legt nur an, wer Stammdaten pflegt
- nimmt nur Variablen mit Praefix DMS_ANBINDUNG_ und nur Supabase-Adressen -- kein Geheimnis an fremde Adressen
- verraet fuer fremde Variablennamen nicht, ob sie gesetzt sind
- sagt, ob die Umgebungsvariable gesetzt ist -- nie ihren Wert
- spiegelt die faellige Anbindung und vermerkt den Lauf mit Zaehlwerten
- vermerkt einen Abbruch mit Grund an der Anbindung und schreibt nichts
- haelt an, wenn die Umgebungsvariable fehlt -- der Satz nennt den Namen, nie einen Wert
- prueft die Grenze im Worker noch einmal -- eine an der Maske vorbei geaenderte Zeile liest nichts
- liefert faellige Anbindungen nur ohne Benutzer -- eine Sitzung sieht keine fremden Adressen
- laesst einen Stillstand nicht aus einem fremden Mandanten vermerken
- schreibt Befunde eines getragenen Laufs in den Lauf, nicht rot an die Anbindung
- ist append-only: ein Lauf laesst sich weder aendern noch loeschen
- laesst einen Lauf nur fuer eine Anbindung des eigenen Mandanten vermerken

### [`tests/anmeldung-wirt.test.ts`](../tests/anmeldung-wirt.test.ts)

- ist ein https-Ursprung ohne Pfad
- wird gespeichert, wie der Browser den Origin schickt
- wird beim Eintragen geprueft, und das JWT-Geheimnis traegt das Praefix
- setzt nur, wer Benutzer verwalten darf -- Stammdaten pflegen reicht nicht
- nennt die aktive Anbindung mit Oberflaeche, ohne Geheimnis
- laesst eine Anbindung ohne Oberflaeche aus
- findet den Wirt an Aussteller und Herkunft, Herkunft ohne Gross/Klein
- weist fremden Aussteller, fremde oder fehlende Herkunft und Unlesbares ab
- weist zwei Zeilen mit derselben Adresse und Oberflaeche als mehrdeutig ab
- nimmt ein gueltiges Token des Projekts an
- weist fremde Signatur, falsche Zielgruppe, fremden Aussteller und noch nicht Gueltiges ab
- nennt Ablauf und unbekannten Schluessel als eigene Klassen
- weist ein unsigniertes Token (alg none) ab
- weist ein anonymes Token und eines ohne Kennung ab
- prueft symmetrisch signierte Token gegen das Geheimnis aus der Umgebung
- verlangt das Geheimnis und prueft Variablenname und Adresse noch einmal
- findet den gespiegelten Benutzer und vermerkt die Anmeldung
- legt keinen Benutzer an: unbekannte Kennung heisst niemand
- sucht nur im Haus der Anbindung, die die Pruefung getragen hat
- findet niemanden, wenn die Anbindung abgeschaltet oder ohne Oberflaeche ist
- traegt je Projekt ein JWT-Geheimnis: Haus B kann kein eigenes waehlen
- laesst Haus B mit eigenem Geheimnis kein Token fuer Haus A bauen
- meldet mit einem gueltigen Formular an, setzt das Cookie und leitet weiter
- weist ein Formular ohne oder mit fremder Herkunft ab, ohne Cookie
- leitet nie nach draussen, auch wenn der Wirt es verlangt
- nimmt nur Formulare an und sagt "gesperrt" fuer einen gesperrten Benutzer
- beendet eine schon laufende Sitzung im selben Browser
- endet in einer gewoehnlichen DMS-Sitzung unter dem Namen des Wirts
- kann als einziger Anmeldeweg eines Hauses gewaehlt werden -- ausdruecklich, nie als Rueckfall
- bleibt fuer einen anderen Mandanten unsichtbar

### [`tests/anmeldung.test.ts`](../tests/anmeldung.test.ts)

- loest den eigenen Token auf
- legt den Token nicht im Klartext ab
- kennt einen erfundenen Token nicht
- kennt den leeren Token nicht
- endet mit der Abmeldung
- protokolliert Anmeldung und Abmeldung
- nach Ablauf -- und wird dabei beendet, nicht nur uebergangen
- nach zu langer Untaetigkeit
- sofort, wenn der Benutzer gesperrt wird
- haelt sich bei jeder Benutzung frisch
- laesst sich fuer einen Benutzer geschlossen widerrufen
- ein gesperrter Benutzer
- eine Kennung, zu der es niemanden gibt
- bindet beim ersten Mal ueber die E-Mail-Adresse
- geht danach ueber die Kennung, nicht mehr ueber die Adresse
- legt niemanden an, den es nicht gibt
- verdraengt eine bestehende Identitaet nicht ueber dieselbe Adresse
- bindet keinen gesperrten Benutzer
- vergleicht die Adresse ohne Rücksicht auf Gross- und Kleinschreibung
- merkt sich den Zeitpunkt der Anmeldung
- kommt unveraendert zurueck
- faellt auf, wenn jemand daran dreht
- faellt auf, wenn die Signatur fehlt
- vertraegt fehlende und unsinnige Werte
- laesst eigene Pfade durch
- weist fremde Adressen ab
- leitet nicht auf die Anmeldung zurueck
- nimmt Entra, sobald es eingerichtet ist
- bricht ab, wenn gar nichts eingerichtet ist
- nimmt die Entwicklungsanmeldung nur, wenn sie ausdruecklich eingeschaltet ist
- nimmt sie im Betrieb auch dann nicht, wenn die Variable gesetzt ist
- gibt einen Zustand mit eigenem state aus
- weist eine Antwort mit fremdem state ab
- liefert bei passendem state die gewaehlte Identitaet
- haelt einen vergeblichen Versuch ohne Benutzerbezug fest
- zeigt niemandem die Sitzungen eines anderen
- laesst niemanden eine Sitzung von Hand anlegen

### [`tests/archiv.test.ts`](../tests/archiv.test.ts)

- rechnet ab dem Ende des Jahres, nicht ab dem Belegdatum
- nimmt zehn Jahre, wenn nichts hinterlegt ist
- nimmt die hinterlegte Frist der Belegart
- faellt auf das Eingangsjahr zurueck, wenn kein Wirtschaftsjahr steht
- haelt den Hash der Datei fest
- setzt den Status auf archiviert
- laesst einen abgelehnten Beleg abgelehnt
- archiviert nicht zweimal
- traegt ohne Object Lock kein Datum ein
- laesst den Betrag nicht mehr aendern
- laesst die Kontierung nicht mehr aendern
- laesst keine Kontierungszeile mehr hinzufuegen
- laesst den Beleg nicht umgruppieren
- laesst ihn nicht loeschen
- laesst den Archiveintrag selbst nicht aendern
- setzt den Beleg auf storniert und verlangt eine Begruendung
- verkettet die Ersatzrechnung mit dem Ursprungsbeleg
- loescht nicht, sondern schraenkt bis zum Fristablauf ein
- entzieht die Leserechte -- auch dem Zustaendigen
- laesst den Nachweis stehen, dass der Antrag bearbeitet wurde
- zeigt einen Loeschkandidaten erst nach Fristablauf
- haelt ihn trotz Fristablauf, wenn eine Loeschsperre steht
- zeigt einem fremden Mandanten keine Loeschkandidaten
- zeigt einem fremden Mandanten die Einschraenkung nicht
- sammelt Beleg, Kontierung und Stempelhistorie
- benennt Belege ohne Originaldatei, statt sie zu verschweigen
- schreibt ein Manifest, mit dem sich die Akte ohne uns pruefen laesst
- legt neben das Original eine gestempelte Lesefassung
- benennt einen Beleg ohne Lesefassung, statt ihn zu uebergehen
- stimmt: der Hash im Manifest passt zur geschriebenen Datei
- schreibt Datumsangaben als Datum, nicht als Zeitpunkt
- schreibt Zeitstempel als gueltiges ISO-8601
- schreibt ein Manifest, das "sha256sum -c" ohne Warnung liest
- gibt einem nicht zustaendigen Kollegen eine leere Akte
- nimmt eingeschraenkte Belege nicht mit

### [`tests/aufbereitung.test.ts`](../tests/aufbereitung.test.ts)

- liest jede Seite einzeln
- liefert den Text der Seite
- haelt die Seitenmasse fest
- gibt zu jedem Textstueck eine Fundstelle mit Ursprung oben links
- erkennt einen Beleg mit Textlayer
- schickt einen Scan mit fast keinem Text in die OCR-Strecke
- haelt ein Dokument ohne Seiten nicht fuer lesbar
- erzeugt eine WebP-Datei in der gewuenschten Breite
- liefert bei groesserer Zielbreite auch mehr Daten
- erkennt eine reine XRechnung
- haelt ein PDF nicht dafuer
- schreibt Seitentext, Derivate und Seitenzahl
- macht den Seitentext volltextdurchsuchbar
- stellt eine unlesbare Datei nicht still auf laufend, sondern in den Fehlerkorb
- meldet bei einem Scan ohne Textlayer, dass OCR noetig ist
- legt die Derivate in der Ablage ab

### [`tests/ausfuehrbarkeit.test.ts`](../tests/ausfuehrbarkeit.test.ts)

- meldet eine Stufe, deren Stempel kein aktiver Benutzer setzen darf
- meldet nichts, solange jemand darf
- meldet eine Gruppe ohne Mitglieder
- laesst objektverantwortlich ungeprueft -- das haengt am Beleg
- warnt, wenn eine Stufe an einer Person haengt
- ist eine Warnung, kein Hindernis -- aktivieren geht trotzdem

### [`tests/auswertung.test.ts`](../tests/auswertung.test.ts)

- misst vom Eintritt in die Stufe bis zum beendenden Stempel
- rechnet den zweiten Stempel ab dem ersten, nicht ab dem Start
- zaehlt Klaerung und Rueckgabe nicht als Abschluss
- zaehlt verfallene Stempel nicht mit
- laesst ohne Angabe alles aelter als 90 Tage weg
- nimmt einen frischen Stempel in den Vorgabezeitraum
- rechnet den Verlust aus Brutto und Prozentsatz
- trennt zu spaet gezahlt von gar nicht gezahlt
- zaehlt eine rechtzeitige Zahlung nicht als Verlust
- zaehlt einen stornierten Beleg nicht
- zaehlt einen Beleg ohne Skontovereinbarung nicht
- haelt Summe und Einzelfaelle zusammen
- rechnet ab Eingang im Haus
- zaehlt einen Beleg in Klaerung als offen
- zaehlt einen abgeschlossenen Lauf nicht
- haelt sich an die Grenze
- zeigt einem fremden Mandanten keinen Skontoverlust
- zeigt einem fremden Mandanten keine Durchlaufzeit
- zeigt einem fremden Mandanten keinen offenen Beleg

### [`tests/baumlayout.test.ts`](../tests/baumlayout.test.ts)

- ein leeres Gleichzeitig reisst die Kette nicht -- der Weg fuehrt hindurch
- ein leerer Baum ergibt eine leere Grafik ohne Fehler
- die Teile eines Nacheinander stehen in ihrer Reihenfolge von oben nach unten
- die Breite eines Nacheinander ist die seines breitesten Teils
- die Zweige eines Gleichzeitig stehen in ihrer Reihenfolge von links nach rechts
- die Breite eines Gleichzeitig ist die Summe seiner Zweige plus Abstaende
- eine Gabel steht waagerecht mittig ueber ihren Zweigen
- keine zwei Kaesten ueberlappen sich
- ein Wenn/Sonst beschriftet seine Zweige mit ja und sonst und zeigt die Bedingung
- die viewBox umschliesst alle Kaesten und Linien
- ein langer Name wird mit Ellipse gekuerzt, der volle Text steht im Titel
- ein Hinweis hinter dem Stempel (wer ihn setzen koennte) bekommt Platz, der Name wird dafuer gekuerzt
- mehr als vier Stempel werden zu vier Zeilen und einem "+n weitere"
- der Workflow Schriftverkehr mit GL-Zweig passt in 1280 Pixel Breite
- eine Bedingung wird in Worten beschrieben

### [`tests/belegart.test.ts`](../tests/belegart.test.ts)

- erkennt eine Rechnung an Rechnungsnummer und Rechnungsdatum
- haelt eine Mahnung nicht fuer eine Rechnung, obwohl sie die Rechnung nennt
- erkennt eine Gutschrift
- ordnet ein Angebot dem Schriftverkehr zu -- ohne Rechnungsnummer ist es keine Rechnung
- bleibt bei Widerspruch orange und bei leerem Text rot
- zaehlt nur die ersten zwei Seiten und den Kopf doppelt
- stellt Belegart und Lauf um, solange keine Entscheidung vorliegt
- laesst die Belegart stehen, wenn es keinen Ablauf dafuer gibt -- und sagt es am Beleg
- stellt nichts um, was ein Mensch gewaehlt hat
- weist von Hand eine Belegart ohne Ablauf ab

### [`tests/belegarten.test.ts`](../tests/belegarten.test.ts)

- entspricht der check-Bedingung an dokument.belegart
- hat fuer jede Belegart einen Namen und kennt keine fremde
- zaehlt Dauerakte und Schriftverkehr nicht zu den Belegarten mit Rechnungsfakten

### [`tests/belegliste.test.ts`](../tests/belegliste.test.ts)

- zeigt den eigenen Beleg
- bringt die Marken samt Farbe aus den Stammdaten mit
- sortiert das Neueste nach oben
- liefert einen Zeitstempel, den JavaScript lesen kann
- zeigt einen Beleg ohne Objekt -- gerade der braucht Aufmerksamkeit
- haelt das Limit ein
- laesst ein Objekt mit vielen frischen Belegen die anderen verdraengen
- zeigt die Belege des Objekts
- zeigt keine Belege eines anderen Objekts
- filtert nach Ampel
- filtert nach Ordnungsgruppe
- filtert nach Belegart
- nimmt Belege des letzten Tages mit
- laesst einen Beleg vor dem Zeitraum weg
- zaehlt dasselbe, was die Liste zeigt
- findet ein Wort im Belegtext
- liefert Seite und Auszug zur Fundstelle
- versteht eine Wortgruppe in Anfuehrungszeichen
- versteht den Ausschluss mit Minus
- scheitert nicht an unsinniger Eingabe
- zaehlt Volltexttreffer genauso
- zeigt, was man selbst hochgeladen hat
- zeigt nicht, was ein Kollege hochgeladen hat -- auch wenn man es sehen darf
- laesst die RLS die Grenze -- ein fremder Mandant sieht nichts, auch als Erfasser
- laesst einen Beleg per Mail weg -- der kam nicht ueber den Posteingang
- zeigt einem fremden Mandanten nichts
- zeigt einem Kollegen ohne Zustaendigkeit nichts
- zeigt der mandantenweiten Buchhaltungsrolle alles
- oeffnet einen Spezialgebietsbeleg nur dem Spezialisten
- nimmt einen eingeschraenkten Beleg aus jeder Sicht
- erkennt einen leeren Filter als ungefiltert
- erkennt jeden gesetzten Filter
- taucht in der Liste auf, obwohl keine Aufgabe mehr offen ist
- findet einen Beleg ueber die Rechnungsnummer
- findet ein Teilstueck der Nummer
- findet einen Beleg ueber den Kreditornamen -- auch ein Teilstueck
- findet einen Beleg ueber den Betrag -- deutsch geschrieben
- findet einen Beleg ueber die IBAN, mit oder ohne Leerzeichen
- stellt die exakte Nummer vor den Textfund
- zaehlt Feldtreffer genauso wie die Liste
- zeigt einem fremden Mandanten keinen Feldtreffer

### [`tests/belegweg.test.ts`](../tests/belegweg.test.ts)

- zeigt die Kette des Laufs -- die erste Stufe offen, der Rest ausstehend
- traegt nach dem Stempel Erledigt mit Namen und Zeit ein, und die naechste Stufe wird aktuell
- zeigt einem fremden Mandanten nichts
- traegt an der offenen Stufe die Aufgabe, und wer dort stempeln darf, sieht das
- laesst ausstehende Stufen ohne Aufgabe und ohne Weg
- gibt dem Administrator den Weg ins Stempeln, auch wenn die Aufgabe bei Anna liegt
- wandert nach dem Stempel zur naechsten Stufe

### [`tests/benachrichtigung.test.ts`](../tests/benachrichtigung.test.ts)

- zaehlt die eigenen offenen Aufgaben
- zaehlt nicht die Aufgaben anderer
- gilt ohne Eintrag als an
- laesst sich abschalten und wieder einschalten
- weist eine unmoegliche Stunde ab
- laesst niemanden den Wunsch eines anderen aendern
- legt einen Ausgang an, wenn Aufgaben offen sind
- nennt Zahlen und einen Link, aber keinen Beleg
- schickt keine Mail ueber null Aufgaben
- schickt nicht zweimal am selben Tag
- beachtet die gewuenschte Stunde
- schickt nichts an jemanden, der abgeschaltet hat
- schickt nichts ohne bekannte Adresse der Anwendung
- schneidet den Schraegstrich am Ende ab
- kennt die beiden neuen Platzhalter
- kennt weiterhin keinen Belegtext

### [`tests/benutzer-kennung.test.ts`](../tests/benutzer-kennung.test.ts)

- loest die E-Mail-Adresse auf -- Gross-/Kleinschreibung egal
- nimmt die Kennung selbst
- kennt eine erfundene Adresse nicht -- und nennt sie nicht
- weist die leere Kennung ab

### [`tests/betrieb.test.ts`](../tests/betrieb.test.ts)

- wird eingetragen und gilt danach als frisch
- meldet einen Dienst, der nie eingetragen hat, als verstummt
- meldet ein zu altes Lebenszeichen als verstummt
- prueft nur die erwarteten Dienste
- nennt die Fassung, die eingetragen hat
- laesst sich nicht von Hand setzen
- zeigt allen dasselbe -- die Tabelle hat bewusst keinen Mandanten
- ist der, den der Worker eintraegt

### [`tests/dateiart.test.ts`](../tests/dateiart.test.ts)

- erkennt PDF, Bild, Mail, XML-Rechnung und ZIP an den ersten Bytes
- laesst sich vom Dateinamen nicht taeuschen -- entschieden wird am Inhalt
- liefert jede Datei mit Pfad und entpacktem Inhalt, auch ungepackt gespeicherte
- uebergeht Ordner, Apple-Beiwerk und Punktdateien
- liest ein Archiv mit Kommentar hinter dem Endsatz
- weist verschluesselte Eintraege ab, mit Namen
- weist ein abgeschnittenes Archiv ab, statt zu raten
- weist ein Archiv mit zu vielen Dateien ab, bevor es eine entpackt
- liest Archive mit Data Descriptor -- die Groessen kommen aus dem Verzeichnis
- rechnet den Datenanfang aus dem lokalen Kopf, nicht aus dem Verzeichnis
- nimmt Namen ohne UTF-8-Flag als latin1 statt als Ersatzzeichen
- weist eine Zip-Bombe ab, die klein behauptet und gross entpackt -- ohne sie aufzubauen
- weist zu grosse Eintraege und zu grosse Summen vor dem Entpacken ab
- weist ZIP64 und fremde Packverfahren mit eigenem Satz ab
- gibt bei jedem Abschneiden und jedem Zufallsmuell eine Abweisung, nie etwas anderes
- weist einen Eintrag ab, dessen Inhalt nicht zur angegebenen Groesse passt
- nimmt ein PDF als eine Einheit mit festem Mime-Typ
- macht aus einem ZIP mit fuenf PDFs fuenf Einheiten mit Archiv- und Dateinamen
- traegt einen Pfad mit ../ nur als Anzeigetext weiter
- weist Bilder und Unbekanntes mit Dateinamen und Grund ab -- auch aus dem Archiv heraus
- weist ein kaputtes oder leeres Archiv als Ganzes ab
- nimmt Mail und XML-Rechnung als Einheiten

### [`tests/dauerakte.test.ts`](../tests/dauerakte.test.ts)

- nimmt den einstufigen Hausstandard und legt die Aufgabe beim Objektverantwortlichen ab
- "Abgelegt" archiviert -- ohne Ende der Gueltigkeit ohne Frist
- eine Dauerakte ohne Ende steht nie in loeschfaellig
- mit Ende der Gueltigkeit rechnet die Frist ab dessen Jahresende, nicht ab dem Eingang
- wird abgewiesen -- nach dem Stempel bekaeme die Akte nie mehr einen Namen
- setzt das Ende der Gueltigkeit die Frist -- einmal; ein zweites Setzen wird abgewiesen
- wer nur sieht, setzt kein Ende der Gueltigkeit -- und rueckdatiert wird nicht
- ein Loeschanspruch an einer Dauerakte ohne Ende wird eingetragen und wartet auf das Ende der Gueltigkeit
- ist die Faktentabelle sonst fest und das Objekt auch
- ein fremder Mandant sieht keine dauerakte_fakten
- ein Mieter sieht keine Dauerakte
- macht aus einer Versicherungsrechnung keine Dauerakte
- macht aus einem Versicherungsschein keinen Schriftverkehr
- erkennt eine Teilungserklaerung und einen Verwaltervertrag
- liest Titel und Gueltigkeit mit Regeln -- und schreibt nur, was leer ist
- braucht Objekt und Titel -- und der Titel kommt aus dem Formular
- weist ein Ende vor dem Beginn ab
- heisst an einer Rechnung: gehoert zusaetzlich in die Akte -- gesetzt von Hand, und nur mit Recht
- bekommt ohne Frist die Vorgabefrist ab Archivierung und wird spaeter verlaengert, nie verkuerzt
- verlaengert die Sperre der archivierten Fassung im Speicher

### [`tests/eingang-abschluss.test.ts`](../tests/eingang-abschluss.test.ts)

- vergibt die Nummer nach Vorgabe und setzt den Eingangsstempel mit Nummer, Name und Datum
- zaehlt lueckenlos weiter, und ein zweiter Aufruf vergibt nichts zweimal
- folgt der Einstellung des Hauses -- Praefix, ohne Jahr, drei Stellen
- vergibt nichts, wenn die Paginierung aus ist -- der Stempel kommt trotzdem, ohne Nummer
- laesst eine vergebene Nummer nie mehr aendern
- gibt einer Bestandsuebernahme weder Nummer noch Stempel
- stempelt nicht ohne aktiven Eingangs-Stempeltyp -- die Nummer gibt es trotzdem
- ist kein Ereignis in der Stempelkette und laesst sich nicht verschieben
- schreibt nur, wer Stammdaten pflegt
- weist ein unbrauchbares Praefix und falsche Stellen ab
- zeigt einem fremden Mandanten nichts

### [`tests/eingang.test.ts`](../tests/eingang.test.ts)

- nimmt eine abgelegte Rechnung auf
- holt dieselbe Datei nicht zweimal
- laesst eine Datei liegen, die noch geschrieben wird
- uebergeht Dateien, die keine Belege sein koennen
- macht aus einem ZIP im Ordner je Datei einen Beleg -- und holt es nicht zweimal
- vermerkt an der Quelle, was kein Beleg sein kann -- ohne Dateinamen
- verschiebt nach dem Aufnehmen, wenn ein Zielordner eingestellt ist
- laesst die Datei liegen, wenn kein Zielordner eingestellt ist
- haelt einen fehlenden Ordner in der Quelle fest, nicht im Log
- verlangt einen Pfad
- macht aus jedem Rechnungsanhang einen Beleg
- macht aus einer Mail ohne Anhang die Mail selbst
- nimmt die Ersatzkennung, wenn die Message-Id fehlt
- macht aus einem Signaturbild keinen Beleg
- gewinnt aus einer Mail lesbaren Text
- nimmt den Anhang auf und merkt sich die Nachricht
- fuehrt eine Nachricht ohne Anhang als Schriftverkehr, nicht als Rechnung
- macht aus dem Anhang trotzdem eine Rechnung
- macht den Mailtext bei der Aufbereitung durchsuchbar
- laesst eine kaputte Quelle die andere nicht aufhalten
- uebergeht eine abgeschaltete Quelle
- uebergeht eine Quelle, deren Einrichter gesperrt ist
- zaehlt nur, was wirklich hereinkam
- zeigt Doris die Quellen des fremden Mandanten nicht
- nimmt den Beleg im Mandanten der Quelle auf, nicht im Mandanten des Aufrufers
- reicht jedes Fundstueck durch denselben Eingang

### [`tests/einsicht.test.ts`](../tests/einsicht.test.ts)

- loest die Gewaehrung auf
- liegt in der Datenbank nur als Hash
- kennt einen erfundenen Token nicht
- kennt den leeren Token nicht
- liefert Datumsangaben, die ein Datum ergeben
- liefert nach gueltig_bis nichts mehr
- verlaengert sich nicht durch Benutzung
- gilt vor gueltig_von noch nicht
- endet mit dem Widerruf sofort
- laesst sich nicht zweimal widerrufen
- weist eine unsinnige Gueltigkeit ab
- zeigt den Beleg aus der Mietzeit
- zeigt den Beleg nach dem Auszug nicht
- zeigt dem Nachmieter nur seine Zeit
- zeigt keinen Beleg ohne umlagefaehige Zeile
- aendert sich mit den Daten, nicht mit einer Freigabe
- verweigert einem Mieter einen Umfang, der nicht zu ihm passt
- sieht das gewaehlte Wirtschaftsjahr
- sieht ein anderes Wirtschaftsjahr nicht
- braucht fuer den Umfang Vorgang einen Vorgang
- ein eingeschraenkter Beleg
- ein stornierter Beleg
- ein Beleg eines anderen Objekts
- laesst einen Beleg ausserhalb des Umfangs nicht durch
- antwortet nach dem Widerruf mit nein
- antwortet nach Ablauf mit nein
- liefert die Leseansicht, nicht die Miniatur
- liefert nichts fuer einen Beleg ausserhalb des Umfangs
- liefert nach dem Widerruf nichts mehr
- haelt jeden Abruf fest
- haelt auch den abgelehnten Versuch fest
- laesst sich nicht nachtraeglich aendern
- zaehlt die Zugriffe in der Uebersicht
- laesst niemanden Einsicht auf ein fremdes Objekt gewaehren
- zeigt einem fremden Mandanten die Gewaehrung nicht
- zeigt einem nicht zustaendigen Kollegen die Gewaehrung nicht
- laesst einen Fremden nicht widerrufen
- gibt standardmaessig nur Ansicht
- nimmt den Download nur, wenn er ausdruecklich dabeisteht
- setzt das Wasserzeichen als Vorgabe
- legt ohne Adresse nichts ins Ausgangsbuch
- legt mit Adresse einen fluechtigen Eintrag an, der den Link traegt
- legt keinen Eintrag an, wenn die Gewaehrung scheitert

### [`tests/engine.test.ts`](../tests/engine.test.ts)

- liest die Werte des Belegs fuer Bedingungen zusammen
- startet mit der ersten Stufe und weist sie dem Objektverantwortlichen zu
- ruecktdurch die Kette, ohne dass der Stempel ein Ziel nennt
- schreibt zu jedem Schritt ein Stempelereignis
- beendet den Lauf bei Ablehnung und setzt den Beleg auf abgelehnt
- haelt bei Klaerung an, ohne die Aufgabe zu schliessen
- kommt aus der Klaerung wieder heraus -- mit dem naechsten Stempel
- laesst eine Stufe entfallen, statt sie stillschweigend zu ueberspringen
- oeffnet beide Stufen gleichzeitig und wartet auf die zweite
- nimmt den Dann-Zweig, wenn die Bedingung zutrifft
- nimmt den Sonst-Zweig, wenn sie nicht zutrifft
- fuehrt die Aktion beim Erreichen aus und rueckt selbst weiter
- haelt den Lauf nicht an, wenn kein Empfaenger auffindbar ist -- meldet in den Fehlerkorb
- schreibt an den Kreditor des Belegs, wenn er eine Adresse hat
- schliesst den Lauf, wenn die Systemaktion die letzte Stufe ist
- meldet die Pflichtstufen, die noch keinen Stempel haben
- gibt frei, wenn jede Pflichtstufe erledigt ist
- zeigt die Kette, die sich fuer einen gedachten Beleg ergibt
- laesst eine Stufe aus, deren Betragsgrenze nicht greift
- veraendert dabei nichts
- folgt der Kategorie, nicht der hoechsten Fassung
- faellt ohne Angabe auf die bisherige Regel zurueck
- rueckt nach einer entfallenen Stufe weiter, statt den Lauf anzuhalten
- geht an die vorige menschliche Stufe zurueck, und alles danach beginnt neu
- wird an der ersten Stufe abgewiesen -- es gibt nichts, wohin sie zurueckgeht
- schliesst den Lauf nicht, bevor das Geschwister entschieden hat
- geht vor den Block zurueck, und beide Zweige werden neu gefragt
- verlangt einen Kommentar -- auch an der Engine, nicht nur in der Oberflaeche

### [`tests/erklaerung.test.ts`](../tests/erklaerung.test.ts)

- nennt Objekt und Kategorie mit dem aufgeschriebenen Grund
- sagt ehrlich, wenn kein Grund aufgezeichnet ist
- erklaert den Standardablauf, wenn die Kategorie keinen benennt
- erklaert den Ablauf ueber die Kategorie, wenn sie ihn benennt
- nennt die offene Stufe und wer sie bearbeiten kann
- hat keine Stufe ohne Lauf
- erklaert einem fremden Mandanten nichts

### [`tests/eskalation.test.ts`](../tests/eskalation.test.ts)

- laesst eine Aufgabe in der Frist, wo sie ist
- laesst sie auch kurz nach der Frist -- die Spanne ist noch nicht um
- gibt sie nach der Spanne der hinterlegten Person -- mit Protokoll
- eskaliert genau einmal, nie im Kreis
- sieht Eva die Aufgabe danach persoenlich

### [`tests/export.test.ts`](../tests/export.test.ts)

- gibt die Datei unveraendert heraus
- bleibt auch dann das Original, wenn geschwaerzt wurde
- zeichnet den Stempel auf den Beleg
- ersetzt Zeichen, die die Standardschrift nicht kennt
- nimmt keine Notiz mit
- haengt eine Seite an und schreibt den Stempel darauf
- nimmt die Masse der letzten Seite
- entfernt den Text darunter wirklich
- zwingt auch die Stempelvariante in den Bilderweg
- verweigert den Export, wenn keine Seitenbilder vorliegen
- traegt Empfaenger und Datum
- fehlt bei den internen Varianten
- gibt Doris keinen Export eines fremden Belegs
- sagt, dass es nichts auszugeben gibt

### [`tests/exportvarianten.test.ts`](../tests/exportvarianten.test.ts)

- traegt keinen einzigen Layer
- bleibt auch bei Schwaerzungen das Original
- bei jeder Variante ausser dem Archivoriginal
- auch bei der Variante, die Schwaerzungen gar nicht zeigt
- ohne Schwaerzung bleibt es beim Original mit gezeichneten Layern
- nimmt Stempel in alles ausser das Archivoriginal
- laesst eine interne Notiz nie nach draussen
- nimmt eine Schwaerzung unabhaengig von ihrer Sichtbarkeit
- laesst eine Hervorhebung nur ausdruecklich freigegeben hinaus
- nimmt in die Stempelvariante wirklich nur Stempel
- erkennt die vier aus dem Konzept
- weist alles andere ab

### [`tests/extraktion-regeln.test.ts`](../tests/extraktion-regeln.test.ts)

- liest deutsche Daten mit zwei- und vierstelligem Jahr und ISO
- prueft die IBAN ueber die Pruefziffer
- findet Faelligkeit und Rechnungsdatum mit zweistelligem Jahr
- findet IBAN, USt-IdNr., E-Mail und Rechnungsnummer
- nimmt den letzten Gesamtbetrag
- rechnet "zahlbar innerhalb von 14 Tagen" vom Rechnungsdatum
- liefert nichts fuer einen Text ohne Merkmale
- nimmt je Feld das hoehere Vertrauen, bei Gleichstand die Regel

### [`tests/extraktion.test.ts`](../tests/extraktion.test.ts)

- liest alle Felder aus einer CrossIndustryInvoice
- setzt das Vertrauen per Definition auf 1
- liest auch das UBL-Format der XRechnung
- wandelt das knappe Datumsformat um
- erkennt eine reine XML-Rechnung ohne PDF-Huelle
- holt das XML aus dem PDF heraus
- findet in einem gewoehnlichen PDF keines
- nimmt das Minimum ueber die Pflichtfelder, nicht den Durchschnitt
- gibt kein Vertrauen an, wenn ein Pflichtfeld fehlt
- faerbt die Ampel nach dem Vertrauen
- liest Felder mit Vertrauenswert
- verweigert einem Modell die volle Sicherheit
- ueberspringt Felder ausserhalb der Liste
- ueberspringt ein Datum in falschem Format, statt es zu erfinden
- kommt mit Geschwaetz um das JSON herum zurecht
- gibt bei unlesbarer Antwort nichts zurueck
- schreibt die Felder und fuellt die Rechnungsdaten
- ordnet den Kreditor ueber die USt-ID zu
- setzt die Ampel auf rot, wenn niemand etwas erkennt
- ueberschreibt einen bestaetigten Wert nicht
- erkennt die Felder einer ZUGFeRD-Rechnung im ganzen Durchlauf
- liest das deutsche Format
- liest das Format, um das der Prompt bittet
- erkennt eine Tausendergruppe an den drei Stellen dahinter
- kommt mit Waehrungszeichen und Leerraum zurecht
- liest Zahlen ohne Trennzeichen
- gibt bei Unlesbarem nichts zurueck, statt zu raten

### [`tests/fehlerkorb-queue.test.ts`](../tests/fehlerkorb-queue.test.ts)

- reicht Nutzlast, Grund und Herkunft weiter

### [`tests/fehlerkorb.test.ts`](../tests/fehlerkorb.test.ts)

- haelt Grund, Warteschlange und Versuche fest
- meldet denselben Vorgang nicht zweimal offen
- kuerzt einen ausufernden Grund
- meldet nichts zu einer verschwundenen Quelle
- verlangt genau eine Quelle
- zeigt Doris den Korb des fremden Mandanten nicht
- laesst Doris einen fremden Eintrag nicht erledigen
- zeigt einen Beleg ohne Objekt jedem im Mandanten
- wiederholen reiht neu ein und schliesst den Eintrag
- manuell macht den Beleg laufend
- manuell schliesst den Eingang ab -- Paginiernummer auch ohne Aufbereitung
- verwerfen storniert, statt zu loeschen
- verlangt fuer das Verwerfen eine Begruendung
- erledigt einen Eintrag nicht zweimal
- reiht jeden offenen Eintrag neu ein und schliesst ihn
- wiederholt fuer Doris nichts -- der Korb ist mandantengetrennt
- ist beim zweiten Mal leer, statt doppelt einzureihen
- zaehlt offene Eintraege und Haenger zusammen
- zaehlt fuer Doris nichts aus dem fremden Mandanten
- findet einen Beleg, den niemand gemeldet hat
- schweigt, solange der Beleg im Korb steht
- schweigt bei einem frisch eingegangenen Beleg
- zeigt Doris nichts aus dem fremden Mandanten
- meldet einen Beleg nach dem Erledigen nicht wieder als Haenger
- landet mit eigener Quelle im Korb
- laesst sich nicht von Hand uebernehmen
- wird beim Verwerfen verworfen, nicht storniert
- reiht ein und laesst den Beleg in Aufbereitung
- reiht einen Beleg nicht ein, der schon weiter ist
- laesst Doris keinen fremden Beleg einreihen

### [`tests/gespeicherte-suche.test.ts`](../tests/gespeicherte-suche.test.ts)

- behaelt nur, was die Liste kennt, und laesst Leeres weg
- baut daraus die Abfrage der Belegliste
- speichert und liest die eigene Suche
- ersetzt bei gleichem Namen statt zu scheitern
- verlangt einen Namen und einen Filter
- zeigt Bernd nicht, was Anna gespeichert hat -- auch nicht im selben Haus
- laesst Bernd Annas Suche nicht loeschen

### [`tests/inbetriebnahme.test.ts`](../tests/inbetriebnahme.test.ts)

- hat bei vollstaendiger Umgebung keinen Befund und sagt, was sie sah
- weist die Entwicklungsanmeldung hart ab
- verlangt fuer Hetzner die Unterdomaenenform
- macht aus fehlendem Objektspeicher einen harten und aus fehlendem Postausgang einen weichen Befund
- kennt ohne Probe keine -- und das ist ein harter Befund
- vermerkt eine Probe und liest sie als letzte zurueck
- leitet den Ausgang an einer Stelle ab
- macht aus Befunden einen harten und aus "leer" einen weichen Befund
- meldet eine alte Probe als weichen Befund
- laesst die Anwendung keine Probe vortaeuschen und keine aendern
- zeigt die letzte Probe auch der Anwendungsrolle
- findet die lokale Datenbank vollstaendig migriert und geschuetzt
- sagt, wenn es die Migrationsdateien nicht pruefen konnte
- meldet jeden Mandanten ohne Freigabe hart
- erkennt eine Freigabe, die den laufenden Stand beschreibt -- und eine, die es nicht tut
- findet einen Eimer mit Object Lock in Ordnung und beschreibt die Probe
- weist einen Eimer ohne Object Lock hart ab

### [`tests/ingest.test.ts`](../tests/ingest.test.ts)

- legt Dokument, Datei und Lauf an
- legt das Original in der Ablage ab
- bildet den Hash ueber die Bytes der Datei
- erkennt dieselbe Datei am Inhaltshash und startet keinen Lauf
- verkettet die Dublette mit dem Original
- erkennt dasselbe Papier an Kreditor, Rechnungsnummer und Betrag
- haelt gleichen Kreditor und gleichen Betrag ohne Rechnungsnummer nicht fuer eine Dublette
- sucht nicht ueber Mandantengrenzen hinweg

### [`tests/kategorie.test.ts`](../tests/kategorie.test.ts)

- gilt und ist gruen
- schlaegt das gelernte Muster — senkt dabei aber die Ampel
- ist gruen, wenn bei diesem Kreditor immer gleich kontiert wurde
- ist orange, wenn derselbe Kreditor auf mehrere Kategorien lief
- zaehlt Muster ohne Objektbezug mit
- ergeben nie besser als orange
- ergeben nichts, wenn zwei Kategorien passen
- greifen erst, wenn Kreditor und Muster nichts hergeben
- wird rot und sagt warum
- schlaegt keine Kategorie eines fremden Mandanten vor
- wird beim Setzen der Kategorie abgeleitet
- ueberschreibt kein von Hand gewaehltes Spezialgebiet
- fuehrt ueber die Zustaendigkeit zu einem Menschen
- weist Bernd ab, obwohl er Stammdaten pflegen darf
- laesst Bernd die uebrigen Spalten weiterhin aendern
- laesst Eva die Steuerung setzen
- wirkt bei Anna gar nicht -- die Policy, nicht der Trigger

### [`tests/kette.test.ts`](../tests/kette.test.ts)

- reiht die Aufbereitung ein
- reiht fuer eine Dublette nichts ein
- schreibt Auftrag und Dokument gemeinsam fest
- fuehrt vom Eingang ueber die Aufbereitung zur offenen Aufgabe

### [`tests/konfiguration.test.ts`](../tests/konfiguration.test.ts)

- laesst die Geschaeftsleitung einen Entwurf anlegen
- verweigert es dem Objektbearbeiter
- verweigert es der Buchhaltung
- kopiert Stufen und Baum vollstaendig
- gibt der Kopie eigene Stufen -- sonst aendert sie laufende Belege mit
- uebernimmt auch die erlaubten Stempel je Stufe
- laesst keinen zweiten Entwurf zu derselben Belegart zu
- verweigert das Bearbeiten der aktiven Fassung
- haengt einen Baustein an und zaehlt ihn mit
- vertauscht zwei Geschwister
- bewegt den obersten Baustein nicht weiter nach oben
- laesst die Wurzel weder bewegen noch entfernen
- weist eine Bedingung ausserhalb der Weissliste ab
- schaltet einen gueltigen Entwurf scharf und loest die alte Fassung ab
- weigert sich bei einem ungueltigen Ablauf
- meldet die Befunde vor dem Aktivieren
- protokolliert, wer aktiviert hat
- laesst das Protokoll nicht nachtraeglich aendern
- zeigt die Kette fuer einen gedachten Beleg
- zeigt dieselbe Fassung fuer verschiedene Belege verschieden
- legt eine Stufe an, haengt sie in den Baum und ordnet die Stempel zu
- aendert eine Stufe und ersetzt die Stempel als Ganzes
- entfernt eine Stufe samt Blatt
- legt eine Systemaktion an -- Zustaendigkeit System, Vorlage geprueft
- haelt die Eskalation an der Stufe -- beides oder nichts, die Person unter der RLS
- weist ab, was nicht zusammenpasst -- und sagt, was fehlt
- nimmt keinen Stempel und keine Rolle aus einem anderen Haus
- verlangt das Recht und einen Entwurf

### [`tests/konfigurationsrechte.test.ts`](../tests/konfigurationsrechte.test.ts)

- kann sich niemand selbst zuweisen
- vergibt die Benutzerverwaltung
- bleiben für alle lesbar
- legt eine Objektbearbeiterin nicht an
- legt die Geschaeftsleitung an
- laesst niemanden sich selbst in eine Gruppe eintragen
- wird nicht von jedem konfiguriert
- wird von der Geschaeftsleitung konfiguriert
- bleibt fuer alle lesbar
- haelt auch fuer die Konfiguration

### [`tests/kontierung.test.ts`](../tests/kontierung.test.ts)

- weist den vollen Rechnungsbetrag als offen aus, solange nichts kontiert ist
- rechnet netto aus brutto und Steuersatz
- stimmt, sobald die Zeilen den Rechnungsbetrag ergeben
- stimmt auch bei einem Split ueber mehrere Konten
- meldet eine Ueberverteilung als negativen Rest
- haengt die Angaben an die Zeile und liest sie mit
- weist Anteile ab, die zusammen ueber dem Betrag der Zeile liegen
- entfernt die Angaben mit null
- findet fuer einen fremden Mandanten keine Zeile
- uebernimmt Umlagefaehigkeit und Umlageschluessel des Kontos
- uebernimmt auch ein nicht umlagefaehiges Konto richtig
- laesst einen ausdruecklich gewaehlten Umlageschluessel gewinnen
- reicht den Umlageschluessel auch beim Rest durch
- laesst die Umlagefaehigkeit je Zeile ueberschreiben
- pflegt dabei das denormalisierte Flag am Dokument mit
- bietet nur Konten des Rahmens an, der am Objekt haengt
- weist ein Konto aus einem fremden Rahmen ab
- weist einen Betrag von null ab
- legt genau den offenen Betrag an
- tut nichts, wenn nichts offen ist
- verweigert die Arbeit ohne Rechnungsbetrag am Beleg
- stellt die Aufgabe als Kontierungsstufe zu
- laesst den Beleg ohne jede Zeile nicht weiter
- laesst ihn bei unvollstaendiger Kontierung nicht weiter
- laesst ihn durch, sobald die Summe stimmt
- laesst die Klaerung trotz offener Summe zu -- sie ist keine Freigabe
- nennt den unkontierten Beleg beim Namen
- nennt bei Abweichung beide Betraege
- schweigt, wenn alles stimmt
- nimmt die Handwerkerangaben beim Entfernen der Zeile mit
- zeigt einem nicht zustaendigen Kollegen weder Zeilen noch Konten
- zeigt einem fremden Mandanten nichts
- laesst beide auch keine Zeile anlegen
- haelt den Beleg auch vor dem Loeschen einer fremden Zeile geschuetzt

### [`tests/kontierungsvorschlag.test.ts`](../tests/kontierungsvorschlag.test.ts)

- bleibt aus, wenn nichts bekannt ist
- ist orange nach einer Kontierung und gruen ab drei
- zieht das Muster fuer dieses Objekt dem allgemeinen vor
- schlaegt kein Konto aus einem fremden Kontenrahmen vor
- faellt auf den Kontovorschlag der Kategorie zurueck -- orange
- leitet den Steuersatz aus dem Beleg ab
- legt beim ersten Mal ein Muster an und zaehlt danach hoch
- setzt bei einem anderen Konto neu an statt zu mischen
- lernt aus einem Split nichts
- traegt kein Muster ueber die Mandantengrenze
- haelt die Umlagefaehigkeit des Vorschlags, nicht die Kontovorgabe

### [`tests/kreditor-vorschlag.test.ts`](../tests/kreditor-vorschlag.test.ts)

- meldet einen unbekannten Rechnungssteller -- und keinen bekannten
- zeigt einem fremden Mandanten nichts
- uebernimmt: Kreditor mit IBAN als neu, alle Belege desselben Rechnungsstellers zugeordnet
- ordnet einem vorhandenen Kreditor zu
- verwirft -- und laesst ohne Recht nichts zu

### [`tests/layer.test.ts`](../tests/layer.test.ts)

- legt eine Notiz an und liefert sie zurueck
- weist eine Notiz ohne Text ab
- weist einen Layer ohne Flaeche ab
- laesst keinen Stempel von Hand anlegen
- setzt eine Schwaerzung immer auf sichtbar
- nimmt die Notiz vom Beleg, aber nicht aus der Tabelle
- blendet zweimal nicht zweimal aus
- holt einen ausgeblendeten Layer nicht zurueck
- laesst den Text einer Notiz nicht nachtraeglich aendern
- zeigt Doris die Layer eines fremden Belegs nicht
- laesst Doris keinen Layer an einem fremden Beleg anlegen
- entsteht mit dem Ereignis, auf dem ersten freien Platz
- laesst das Original unberuehrt
- setzt den zweiten Stempel auf den zweiten Platz
- setzt Seite 0, wenn kein Platz mehr ist
- blendet den Stempel aus, wenn die Freigabe verfaellt
- laesst sich nicht von Hand ausblenden
- reicht eine Schwaerzung hinaus, auch wenn sie intern gesetzt wurde
- behaelt eine interne Notiz drinnen
- reicht eine ausdruecklich freigegebene Notiz hinaus
- legt die Schwaerzung zuletzt, damit sie oben liegt
- sperrt den PDF-Download, sobald geschwaerzt wurde
- gibt den Download wieder frei, wenn die Schwaerzung ausgeblendet wird
- laesst interne Notizen drinnen
- laesst ausdruecklich freigegebene Notizen hinaus
- laesst Schwaerzungen immer hinaus
- laesst Stempel hinaus

### [`tests/leckwege.test.ts`](../tests/leckwege.test.ts)

- sind nur sichtbar, wer den Beleg sieht -- auch bei einem Beleg ohne Objekt
- verschwinden mit der Einschraenkung des Belegs -- fuer alle
- lassen sich ohne Sicht auf den Beleg weder anlegen noch aendern
- sind ohne Sicht auf den Beleg weder sichtbar noch gezaehlt, auch wenn sie mir zugewiesen sind
- zeigen nichts zu einem Beleg, den ich nicht sehe
- kennen nur Belege aus Ablagen, die der Loeschende sieht
- reicht keine Belege hinaus, die der Gewaehrende selbst nicht sieht

### [`tests/lernen.test.ts`](../tests/lernen.test.ts)

- macht aus Schreibweisen denselben Wert
- findet Nummern ab vier Zeichen
- findet eine IBAN
- uebergeht zu kurze Folgen
- ordnet ueber die Kundennummer eindeutig zu
- ordnet zu, auch wenn derselbe Lieferant viele Objekte betreut
- wird bei mehreren Kandidaten rot, nicht orange
- schlaegt nichts vor, wenn kein Merkmal bekannt ist
- nimmt ein Merkmal ohne Kreditorbezug fuer jeden Lieferanten
- lernt nichts ueber die Mandantengrenze hinweg
- deaktiviert die alte Regel und schreibt eine neue
- haelt die Korrektur als Ereignis fest
- ordnet den Beleg selbst gleich mit zu
- ordnet offene Belege nach einer neuen Regel zu
- laesst mehrdeutige Belege liegen, statt zu raten

### [`tests/loeschen.test.ts`](../tests/loeschen.test.ts)

- haelt einen Beleg auf, dessen Frist noch laeuft
- nennt dabei das Datum, bis zu dem aufbewahrt wird
- loescht einen Beleg, dessen Frist abgelaufen ist
- nimmt den Archiveintrag mit
- haelt einen Beleg mit Loeschsperre auf
- laesst ein direktes delete am nicht faelligen Beleg nicht zu
- laesst die Kontierung eines nicht faelligen Belegs nicht loeschen
- laesst einen Archiveintrag ohne faelligen Beleg nicht loeschen
- laesst eine Objektbearbeiterin nicht loeschen
- laesst nicht ueber die Mandantengrenze loeschen
- haelt fest, dass es den Beleg gab
- unterscheidet Loeschanspruch von blossem Fristablauf
- enthaelt keine personenbezogenen Daten
- laesst sich nicht loeschen
- laesst sich nicht umschreiben
- entfernt die Datei erst im Durchgang, nicht beim Loeschen
- greift dieselbe Datei kein zweites Mal auf
- zeigt nur Belege mit abgelaufener Frist
- zeigt auch Belege ohne Loeschanspruch
- laesst eine Loeschsperre die Frist ueberdauern
- zeigt einem fremden Mandanten nichts

### [`tests/mahnung.test.ts`](../tests/mahnung.test.ts)

- meldet, dass der Beleg fehlt
- nennt die Stufe und die Liegezeit
- findet die Rechnung trotz abweichendem Betrag
- haelt an -- das ist der Doppelzahlungsfall
- nennt den Verantwortlichen und die Mahnkosten
- verkettet die Mahnung mit der Rechnung
- verkettet auch dann, wenn der Befund harmlos ist
- haelt eine Mahnung nicht fuer die Rechnung einer anderen Mahnung

### [`tests/merkmale.test.ts`](../tests/merkmale.test.ts)

- findet beschriftete Nummern und laesst Daten und Betraege liegen
- lernt die Kundennummer, und der naechste Beleg wird von selbst zugeordnet
- findet das Objekt an seiner Anschrift im Beleg, wenn nichts gelernt ist
- bleibt rot, wenn zwei Anschriften im Beleg stehen

### [`tests/mietersicht.test.ts`](../tests/mietersicht.test.ts)

- zeigt dem Mieter den Beleg aus seiner Mietzeit
- zeigt dem Nachmieter denselben Beleg nicht
- zeigt dem Nachmieter nur die Belege ab seinem Einzug
- zeigt dem Vormieter den spaeteren Beleg nicht
- verbirgt Belege ohne umlagefaehige Zeile, auch im richtigen Zeitraum
- zeigt einer Person ohne Mietverhaeltnis am Objekt nichts
- beruecksichtigt eine unterbrochene Mietzeit stueckweise
- wird beim Anlegen einer umlagefaehigen Zeile gesetzt
- faellt zurueck, wenn die letzte umlagefaehige Zeile entfaellt
- faellt zurueck, wenn die Zeile geloescht wird
- bestaetigt eine vollstaendige Kontierung
- erkennt eine zu niedrige Summe
- erkennt eine zu hohe Summe

### [`tests/nachtragen.test.ts`](../tests/nachtragen.test.ts)

- fuehrt den Beleg ohne Objekt -- die Aufgabe hat niemanden
- zeigt einem fremden Mandanten nichts davon
- setzt Objekt und Fakten -- und die Aufgabe bekommt die Objektverantwortliche
- laesst leere Felder stehen und ueberschreibt gefuellte -- ein Mensch hat das letzte Wort
- weist ein Objekt ab, das es im eigenen Haus nicht gibt
- laesst einen fremden Mandanten nichts nachtragen
- bietet nur die Listen des eigenen Hauses an
- nennt, was fehlt -- und stellt die Ampel auf gruen, wenn alles da ist
- nimmt auch die weiteren Angaben -- und weist eine unlesbare IBAN ab
- reiht denselben Auftrag ein wie der Eingang und laesst den Beleg warten
- laesst einen fremden Mandanten nichts einreihen

### [`tests/nebenlauf.test.ts`](../tests/nebenlauf.test.ts)

- setzt den Lauf auf wartend
- erscheint in der Wartenliste
- verlangt eine Wiedervorlage
- weist ein leeres Datum ab, bevor die Datenbank es sieht
- verlangt eine Wiedervorlage in der Zukunft
- verlangt eine Bezeichnung
- braucht einen Lauf
- schliesst den Container und setzt den Lauf fort
- verlangt ein Ergebnis
- laesst sich nicht zweimal schliessen
- setzt den Lauf erst fort, wenn kein Container mehr offen ist
- haelt den Verlauf am Beleg fest
- meldet einen ueberfaelligen Container
- meldet einen nicht faelligen nicht
- nimmt einen geschlossenen aus der Liste
- schlaegt ein Bauteil mit laufender Frist vor
- laesst ein abgelaufenes Bauteil weg
- laesst ein Bauteil ohne Frist weg
- antwortet zum Stichtag, nicht zum heutigen Tag
- rechnet die Resttage
- sortiert die naechste Frist nach oben
- legt das alte Teil still und verkettet das neue
- schlaegt das stillgelegte Teil nicht mehr vor
- zeigt einem nicht zustaendigen Kollegen keinen Wartecontainer
- zeigt ihm auch keine Bauteile
- laesst ihn keinen Container schliessen

### [`tests/notfall.test.ts`](../tests/notfall.test.ts)

- sieht Anna nur ihr eigenes Objekt
- macht das fremde Objekt sichtbar
- nimmt ein Recht mit, das anderswo schon gilt
- verleiht kein Recht, das die Person nie hatte
- laesst die Verwaltungsrechte aussen vor
- laesst die Rollenvergabe unberuehrt
- endet mit dem Ablauf
- endet mit dem vorzeitigen Beenden
- laesst den Betroffenen selbst beenden
- weist eine Dauer ueber der Hoechstgrenze ab
- weist sie auch dann ab, wenn die Anwendung uebergangen wird
- ist Pflicht
- laesst sich nachtraeglich nicht umschreiben
- haelt den Eintrag gegen das Loeschen
- hat die Geschaeftsleitung
- hat sonst niemand
- gibt sich niemand ueber einen Notfallzugriff selbst
- zeigt den Zugriff allen im Mandanten
- zeigt einem fremden Mandanten nichts
- zeigt abgelaufene und beendete nicht mehr

### [`tests/objektsperre.test.ts`](../tests/objektsperre.test.ts)

- bleibt leer, solange nicht gesperrt wurde
- meldet den Beleg als offen, bis er gesperrt ist
- nimmt den Vermerk nur einmal an
- laesst eine gesetzte Sperre nicht mehr aendern
- laesst die Loeschsperre weiterhin setzen
- tut nichts und behauptet nichts
- sperrt die archivierte Fassung und findet sie wieder
- holt nach, was vor der Einrichtung des Speichers archiviert wurde
- laesst einen Beleg offen, dessen Datei fehlt

### [`tests/ocr-tesseractjs.test.ts`](../tests/ocr-tesseractjs.test.ts)

- ist ueber DMS_OCR=tesseractjs waehlbar

### [`tests/ocr.test.ts`](../tests/ocr.test.ts)

- legt einen Scan in den Fehlerkorb, statt ihn still durchzulassen
- nennt das Werkzeug, wenn es eingerichtet, aber nicht aufrufbar ist
- laesst einen Beleg mit Textlayer unberuehrt
- uebernimmt den erkannten Text und meldet nichts in den Korb
- legt die erkannte Fassung als PDF/A-Derivat ab und laesst das Original
- reicht einen Fehler durch, damit die Warteschlange wiederholt
- verdoppelt die Derivate nicht
- ist ohne DMS_OCR nicht eingerichtet
- waehlt ocrmypdf, wenn es eingestellt ist
- raeumt die Zwischendateien weg, auch wenn der Aufruf scheitert
- meldet sich als nicht verfuegbar, wenn das Programm fehlt

### [`tests/pflichtfeld.test.ts`](../tests/pflichtfeld.test.ts)

- beginnt mit der Liste aus dem Quelltext
- laesst setzen, wer Stammdaten pflegen darf -- und stellt die Liste ganz
- weist ab, wer das Recht nicht hat -- und aendert nichts
- kennt keine Pflichtfelder fuer Schriftverkehr
- liefert fuer einen Beleg die Liste seines Hauses
- rechnet ueber die uebergebene Liste, nicht ueber die aus dem Quelltext
- ist ohne Pflichtfelder 1 -- nichts kann fehlen

### [`tests/platzierung.test.ts`](../tests/platzierung.test.ts)

- findet auf einer leeren Seite Platz
- legt den ersten Stempel rechts oben
- ueberdeckt keinen Text
- weicht nach unten aus, wenn oben rechts Text steht
- gibt sich ueberschneidungsfreie Plaetze
- liefert nichts, wenn die Seite voll ist
- liefert nichts, wenn die Seite kleiner ist als ein Stempel
- haelt Abstand zum Seitenrand
- haelt Abstand zum Text, nicht nur Beruehrungsfreiheit
- rechnet auch eine dicht bedruckte Seite schnell genug
- nimmt eigene Masse an
- benutzt die Vorgabemasse eines Stempels

### [`tests/plausibilitaet.test.ts`](../tests/plausibilitaet.test.ts)

- nimmt den schlechteren der beiden Werte
- ist gruen nur, wenn beide gruen sind
- wertet eine fehlende Extraktion als rot
- macht aus einem harten Befund rot, aus orange orange
- laesst die hinterlegte Bankverbindung durch
- haelt bei einer fremden Bankverbindung an
- greift nicht bei einem Kreditor ohne hinterlegte Bankverbindung
- erkennt dasselbe Papier an Kreditor, Nummer und Betrag
- haelt einen anderen Betrag nicht fuer eine Dublette
- haelt wiederkehrende Rechnungen ohne Nummer nicht fuer Dubletten
- meldet, wenn netto plus Steuer nicht den Rechnungsbetrag ergibt
- laesst einen Cent Rundung durchgehen
- prueft nicht, wenn ein Betrag fehlt
- meldet fehlende Angaben und nennt sie
- schweigt bei vollstaendigem Beleg
- meldet einen nicht zugeordneten Rechnungssteller
- setzt den Lauf auf Klaerung und legt einen Klaerungsfall an
- laesst einen unauffaelligen Beleg weiterlaufen
- loescht Befunde, die behoben sind
- faerbt die Ampel danach wieder gruen

### [`tests/postausgang.test.ts`](../tests/postausgang.test.ts)

- setzt bekannte Werte ein
- laesst einen unbekannten Platzhalter stehen
- macht aus einem bekannten, aber leeren Platzhalter einen Strich
- vertraegt Leerzeichen in den Klammern
- setzt denselben Platzhalter mehrfach ein
- kennt den Belegtext nicht -- mit Absicht
- meldet unbekannte Namen beim Pruefen einer Vorlage
- hat jeder Mandant
- bekommt auch ein neuer Mandant
- sind je Mandant getrennt
- fuellt Betreff und Text aus der Vorlage
- haelt den fertigen Text fest, nicht die Vorlage
- weist eine fehlende Vorlage ab
- weist eine abgeschaltete Vorlage ab
- weist einen Ausgang ohne Empfaenger ab
- sendet, was offen ist
- vermerkt den Erfolg
- sendet nichts zweimal
- sendet gar nicht, wenn kein Versand eingerichtet ist
- haelt einen Fehlschlag mit Grund fest
- wiederholt einen Fehlschlag nicht von selbst
- laesst sich auf Ansage wiederholen
- wiederholt einen bereits gesendeten nicht
- nimmt den Anhang mit
- scheitert sichtbar, wenn der Anhang fehlt
- liefert ohne SMTP_URL keinen Versand
- liefert ohne Absender keinen Versand
- liefert mit beidem einen Versand
- zeigt einem fremden Mandanten den Ausgang nicht
- laesst einen Fremden nicht wiederholen
- entfernt den Text nach erfolgreichem Versand
- behält den Text, solange der Versand scheitert
- lässt gewöhnliche Einträge unangetastet

### [`tests/postfach.test.ts`](../tests/postfach.test.ts)

- zeigt dem Objektverantwortlichen die neue Aufgabe
- zeigt sie einem anderen Benutzer nicht
- nimmt eine erledigte Aufgabe aus dem Postfach
- reicht den Beleg von der Objektbearbeitung an die Buchhaltung weiter
- fuehrt den Beleg ueber die ganze Kette bis zum Abschluss
- gibt die Freigabestufe niemandem ausserhalb der Geschaeftsleitung
- bietet dem Objektbearbeiter genau seine drei Entscheidungen
- bietet dem Buchhalter an derselben Stufe nur die Klaerung
- zeigt einem Benutzer ohne Sicht auf den Beleg gar nichts
- rueckt den Lauf zur naechsten Stufe
- weist einen Stempel ab, der an dieser Stufe nicht vorgesehen ist
- weist einen Stempel ab, fuer den dem Benutzer das Recht fehlt
- verlangt bei Klaerung einen Kommentar
- verlangt bei Klaerung ein Wiedervorlagedatum
- legt bei Klaerung einen Eintrag im Klaerungspostfach an
- haelt die Aufgabe bei Klaerung offen -- die Stempel bleiben gueltig
- haelt bei einem harten Befund den Stempel auf -- Ablehnung und Klaerung gehen
- beendet die Klaerung mit dem naechsten Stempel -- das Postfach ist wieder leer
- macht den Beleg unloeschbar, sobald gestempelt wurde
- schreibt zu jedem Stempel ein Ereignis mit dem handelnden Benutzer

### [`tests/presets.test.ts`](../tests/presets.test.ts)

- decken die drei Verwaltungsarten ab
- geben der Geschaeftsleitung ueberall die Verwaltungsrechte
- trennen ueberall die Freigabe von der Bearbeitung
- weist ein unbekanntes Preset ab
- richtet ein leeres Haus ein
- ist beim zweiten Mal wirkungslos
- nimmt einer vorhandenen Rolle nichts weg
- meldet Stempelkurzcodes, zu denen es keinen Typ gibt
- hat, wer Benutzer verwaltet
- hat sonst niemand

### [`tests/rechnungsdaten.test.ts`](../tests/rechnungsdaten.test.ts)

- zeigt Wert und Herkunft je Feld -- erkannt mit Vertrauen, geaendert, eingetragen, fehlt
- zeigt einem fremden Mandanten nichts

### [`tests/rls.test.ts`](../tests/rls.test.ts)

- zeigt einem Benutzer aus einem fremden Mandanten keinen einzigen Beleg des anderen
- zeigt einem Benutzer aus einem fremden Mandanten keine Objekte
- liefert auch bei gezieltem Zugriff auf eine bekannte ID nichts
- zeigt dem Objektbearbeiter die Belege seines Objekts
- zeigt ihm keinen Beleg eines fremden Objekts
- zeigt dem Benutzer mit mandantenweiter Rolle alle Belege seines Mandanten
- haelt die Sicht, solange die Rollenzuweisung gilt
- beendet die Sicht, wenn beide Quellen abgelaufen sind
- beendet die Sicht des Buchhalters mit dem Ablauf seiner Rolle
- gibt dem Objektbearbeiter das Recht zu stempeln
- verweigert ihm das Konfigurieren des Ablaufs
- bindet ein objektbezogenes Recht an genau dieses Objekt
- laesst eine mandantenweite Rolle fuer jedes Objekt gelten
- gibt niemandem ein Recht, das keine seiner Rollen traegt
- zeigt dem Spezialisten den Beleg seines Gebiets in einem fremden Objekt
- zeigt ihm dabei nicht die uebrigen Belege desselben Objekts
- haengt jeden Eintrag an den vorherigen an
- gibt unter der Anwendungsrolle keine Zeile zum Aendern frei
- gibt unter der Anwendungsrolle keine Zeile zum Loeschen frei
- wehrt eine Aenderung auch am Rechtesystem vorbei ab
- wehrt ein Loeschen auch am Rechtesystem vorbei ab
- verhindert das Stempeln im fremden Namen
- verlangt einen Kommentar
- verlangt ein Wiedervorlagedatum

### [`tests/schriftverkehr-verteilung.test.ts`](../tests/schriftverkehr-verteilung.test.ts)

- ohne Treffer: der Objektverantwortliche, eine Kenntnisstufe, kein GL-Zweig
- eine im Schreiben genannte Person schlaegt alles -- per Name
- … und per Kuerzel, als ganzes Wort
- eine Absenderregel gibt das Schreiben einer Person -- Person im Schreiben geht vor
- ohne Korrespondent trifft die Absenderregel den Kopf der ersten Seite
- das Thema fuehrt zum Spezialisten, wenn niemand genannt ist (Stufe ermittelt)
- ein Signalwort setzt Thema und Wichtig-Marke und oeffnet den GL-Zweig
- "Klagenfurt" ist keine Klage -- ganzes Wort
- ein Thema mit GL-Information macht wichtig, auch ohne Signalwort
- ein Signalwort stellt ein von Hand gesetztes Thema nicht um
- nach einer Entscheidung wird der Lauf nicht mehr neu aufgesetzt
- Angaben nachtragen verteilt sofort -- ein Mensch setzt das Thema Rechtssache
- eine liegengebliebene Kenntnisnahme wandert zur Geschaeftsleitung -- als Rolle, protokolliert
- anlegen darf, wer Stammdaten pflegt; ein fremder Mandant sieht nichts
- weist eine Regel ohne Wirkung, ein Thema eines fremden Hauses und doppelte Muster ab
- ein Kuerzel ist je Haus eindeutig und hat zwei bis fuenf Buchstaben

### [`tests/schriftverkehr.test.ts`](../tests/schriftverkehr.test.ts)

- speichert und liest ein Schriftstueck
- kommt ohne Stammsatz fuer den Absender aus
- zeigt einem fremden Mandanten nichts
- bindet auch ein Schriftstueck an seinen Datenstand
- verfaellt, wenn der Beleg das Objekt wechselt
- verfaellt, wenn sich die Antwortfrist aendert
- laesst den Hash einer Rechnung unveraendert
- findet seine eigene Stufenfolge aus der Konfiguration
- hat keine Zahlungsstufe
- wird nicht zahlbar -- und das bleibt so
- wird sechs Jahre aufbewahrt, nicht zehn
- ist nach der Archivierung fest
- meldet ein Schreiben, dessen Frist naht
- meldet eine bereits abgelaufene Frist mit negativer Zahl
- laesst ein Schreiben ohne Frist weg
- laesst ein storniertes Schreiben weg
- zeigt einem fremden Mandanten keine Frist

### [`tests/sicherung.test.ts`](../tests/sicherung.test.ts)

- meldet nichts, solange sie unversehrt ist
- merkt es, wenn ein Ereignis nachtraeglich veraendert wurde
- merkt es, wenn ein Ereignis herausgeschnitten wurde
- rechnet unabhaengig von der Zeitzone des Servers
- meldet nichts, solange alles greift
- merkt es, wenn die RLS an einer Tabelle abgeschaltet ist
- merkt es, wenn ein Unveraenderlichkeits-Trigger fehlt
- meldet nichts, solange Datei und Hash zusammenpassen
- merkt es, wenn die Datei fehlt
- merkt es, wenn die Datei eine andere geworden ist
- nennt keinen Ablageschluessel in der Meldung
- zaehlt den Bestand, nicht die Sicht eines Benutzers
- meldet fehlende Zeilen nach dem Zurueckholen
- meldet zusaetzliche Zeilen nicht

### [`tests/stammdaten-quellen.test.ts`](../tests/stammdaten-quellen.test.ts)

- speichert den Namen der Umgebungsvariablen, nicht das Passwort
- meldet, ob die Variable auf diesem Server gesetzt ist
- gibt den Wert der Variablen nirgends heraus
- haelt fest, wer die Quelle traegt
- laesst eine Objektbearbeiterin keine Quelle einrichten
- weist einen zu kurzen Takt ab
- loescht beim Einschalten den alten Fehler
- zeigt einem fremden Mandanten keine Quelle
- weist einen unbekannten Platzhalter ab
- nimmt eine Vorlage mit erlaubten Platzhaltern an
- zeigt die Vorschau mit erfundenen Beispielwerten
- haelt fest, wer zuletzt geaendert hat
- legt eine eigene Vorlage an -- Schluessel geprueft, Platzhalter geprueft, eindeutig
- laesst eine Objektbearbeiterin keine Vorlage anlegen
- zieht eine Vorlage aus dem Verkehr und holt sie zurueck -- nie loeschen
- laesst eine Objektbearbeiterin keine Vorlage aendern
- laesst sie die Vorlagen aber lesen
- zeigt einem fremden Mandanten keine Vorlage aus Nord
- nennt die Weissliste vollstaendig

### [`tests/stammdaten.test.ts`](../tests/stammdaten.test.ts)

- laesst eine Objektbearbeiterin sich keine Rolle zuweisen
- laesst auch die Buchhaltung keine Rollen vergeben
- laesst die Geschaeftsleitung Rollen vergeben
- laesst eine Objektbearbeiterin keinen Kreditor anlegen
- laesst die Buchhaltung einen Kreditor anlegen
- haelt die E-Mail-Adresse des Kreditors und prueft ihre Form
- laesst eine Objektbearbeiterin keine Bankverbindung bestaetigen
- haelt fest, wer bestaetigt hat
- haelt es auch fest, wenn jemand die Funktion umgeht
- legt ein Objekt an
- weist ein leeres Pflichtfeld mit klarem Grund ab
- weist eine unsinnige IBAN ab, ohne sie zu rechnen
- weist dieselbe Ordnungsgruppe kein zweites Mal an
- legt einen Zahlungsweg an
- meldet fuer die Objektbearbeitung beides als nein
- meldet fuer die Buchhaltung nur die Stammdaten
- meldet fuer die Geschaeftsleitung beides
- zeigt einem fremden Mandanten keine Objekte
- zeigt einem fremden Mandanten keine Kreditoren
- zeigt einem fremden Mandanten keine Benutzer aus Nord
- laesst keine Zustaendigkeit ueber die Mandantengrenze setzen
- zeigt einem fremden Mandanten keine Konten

### [`tests/stapel.test.ts`](../tests/stapel.test.ts)

- erkennt eine fast leere Seite mit dem Wort
- nennt den Grund
- erkennt eine Rechnung nicht als Trennblatt
- faellt nicht auf das Wort mitten in einer langen Rechnung herein
- vertraegt eine Seite ohne Text
- liest den Barcode aus einem Seitenbild
- liest nichts aus einer leeren Seite
- laesst DMS_TRENNBARCODE entscheiden, welcher Barcode zaehlt
- trennt einen Stapel an einem Blatt, das nur einen Barcode traegt
- teilt an den Trennblaettern
- macht aus einem Stapel ohne Trennblatt einen Beleg
- erzeugt keinen Phantombeleg, wenn der Stapel mit einem Trennblatt beginnt
- vertraegt zwei Trennblaetter hintereinander
- endet mit einem Trennblatt ohne leeren letzten Beleg
- erkennt drei Belege in sechs Seiten
- legt **kein** Dokument an
- legt Miniaturen fuer die Korrekturansicht an
- weist dieselbe Datei ein zweites Mal ab
- weist etwas ab, das kein PDF ist
- teilt einen Beleg auf, wenn eine Trennung dazukommt
- fuehrt zwei Belege zusammen, wenn eine Trennung wegfaellt
- merkt sich, dass ein Mensch entschieden hat
- meldet eine Seite, die es nicht gibt
- legt je Beleg ein Dokument mit eigenem Hash an
- gibt jedem Beleg nur seine eigenen Seiten
- setzt den Stapel auf uebernommen
- uebernimmt nicht zweimal
- weigert sich, wenn jede Seite ein Trennblatt ist
- braucht eine Begruendung
- zeigt einem fremden Mandanten den Stapel nicht
- laesst ihn auch nicht trennen
- wird ein Beleg mit allen Seiten

### [`tests/stempel-gestaltung.test.ts`](../tests/stempel-gestaltung.test.ts)

- meldet Unbekanntes beim Einstellen
- setzt den Stempeltext immer zuerst und ordnet die Felder
- ersetzt Verdorbenes aus der Datenbank durch die Vorgabe
- haelt Linienstaerke und Schriftfarbe in der Weissliste
- rueckt Datum und Uhrzeit zusammen
- setzt den Text aus den gewaehlten Feldern zusammen
- nimmt ohne Einstellung die Vorgabe: Text, Mitarbeiter, Datum mit Uhrzeit
- aendert einen gesetzten Stempel nicht, wenn der Designer spaeter bedient wird
- setzt eine Gestaltung fuer alle Typen des Hauses -- Farbe bleibt je Typ
- bleibt ohne das Recht wirkungslos
- laesst nur gestalten, wer Ablaeufe konfigurieren darf
- legt einen Stempeltyp nur mit dem Recht an -- und nie mit Zielfeld
- weist eine Farbe ab, die keine ist

### [`tests/stempel-lage.test.ts`](../tests/stempel-lage.test.ts)

- setzt den Abdruck dorthin, wo er platziert wurde
- nimmt ohne Lage den errechneten Platz -- wie bisher
- weist eine Lage ueber Text mit Grund ab, und die Aufgabe bleibt offen
- weist zu kleine und ueber den Rand ragende Lagen ab
- haelt die Grenze auch im Trigger -- an der Anwendung vorbei
- traegt die Lage am Ereignis, nicht in der Hash-Kette
- liefert Vorschlag, Masse, Textkaesten und die schon gesetzten Stempel
- schlaegt einen Block vor, auf dem nichts liegt -- auch wenn der abgezaehlte belegt ist
- liefert null ohne Seitenmasse -- dann waehlt die Datenbank

### [`tests/stempel-verschieben.test.ts`](../tests/stempel-verschieben.test.ts)

- laesst den Setzer verschieben und schreibt es ins Protokoll
- weist jeden anderen ab -- auch einen, der den Beleg bearbeiten darf
- liegt fest, sobald die naechste Stufe gestempelt ist
- ist fuer einen fremden Mandanten nicht da
- nie ueber Text
- nie ueber den Rand
- nie kleiner als lesbar
- darf groesser werden
- darf auf eine andere Seite -- und auf die Leerseite
- nicht auf eine Seite, die es nicht gibt
- nicht auf eine Seite ohne Textkaesten
- haelt jede andere Aenderung weiterhin ab
- prueft auch ein direktes Update der Lage
- schreibt Datum mit Uhrzeit auf den Stempel
- LayerAbgelehnt traegt den Grund der Datenbank

### [`tests/stempelrechte.test.ts`](../tests/stempelrechte.test.ts)

- erlaubt den Stempel, den eine geltende Zeile der eigenen Rolle fuer das Objekt oeffnet
- weist einen Stempel ab, den keine Zeile fuer diesen Benutzer oeffnet, mit Satz
- weist einen Stempel ab, der an der Stufe nicht zur Wahl steht
- verlangt das grobe Recht "stempeln" -- auch vom Traeger der Aufgabe
- kennt den Notfallzugriff ueber das grobe Recht: wer anderswo stempeln darf, darf es im Notfall auch hier
- erlaubt dem Traeger der Aufgabe einen Stempeltyp, den keine Zeile nennt -- als Rueckfall
- verwehrt den Rueckfall, wer die Aufgabe nicht traegt
- beendet den Rueckfall mit der ersten Zeile, die den Stempeltyp nennt -- auch fuer den Traeger
- gilt mit Eingrenzung auf eine Ablage nur dort
- oeffnet fuer Objektzustaendige -- und schliesst, wenn die Zustaendigkeit endet
- blendet mit dem Schalter am Objekt die Hauszeilen aus; es gelten nur noch Objektzeilen
- zaehlt eine beendete Zeile nicht mehr -- wohl aber zu dem Zeitpunkt, zu dem sie galt
- weist ein Stempelereignis ohne Stempelrecht ab, auch bei direktem insert
- weist ein Stempelereignis ab, wenn die Zeile dazu beendet ist
- laesst das Systemereignis verfallen ohne Stempelrecht durch
- leitet die Traegerart aus rolle_id oder gruppe_id ab und weist Achsen aus einem fremden Haus ab
- aendert eine Zeile nie -- nur gueltig_bis darf einmal von null auf einen Zeitpunkt
- lehnt doppelte geltende Zeilen ab, erlaubt dieselbe Zeile aber nach dem Beenden erneut
- laesst nur anlegen, wer Benutzer verwalten darf
- laesst Objektzeilen nur fuer Objekte in Reichweite der eigenen Zuweisung anlegen
- loescht unter dms_app nichts -- ein delete trifft null Zeilen, die Zeile bleibt
- laesst den Schalter am Objekt nur setzen, wer Benutzer verwalten darf
- zeigt einem fremden Mandanten keine Zeile und keinen Lauf
- bietet moegliche_stempel genau die Stempel an, fuer die darf_stempeln null liefert -- ueber alle offenen Aufgaben
- nennt je Stufe und Stempeltyp die Personen, die eine Zeile oeffnet, und null Zeilen fuer den Rueckfall
- liefert einem fremden Mandanten fuer die Stufe nichts
- weist eine Entscheidung ab, die nicht die des Stempeltyps ist -- "Zur Klaerung" stempelt keine Freigabe
- laesst keinen Menschen ein Systemereignis schreiben: verfallen, uebersprungen, ohne Stempeltyp
- setzt den Zeitpunkt selbst -- ein rueckdatierter Stempel trifft kein beendetes Recht
- schreibt die Geschichte nicht um: kein rueckdatierter Beginn, kein rueckdatiertes Ende aus einer Sitzung
- ist kein Orakel: aus einer fremden Sitzung gibt es weder Pruefung noch Rechte noch Traeger eines anderen Hauses
- laesst den Schalter am Objekt auch beim Anlegen nur setzen, wer Benutzer verwalten darf
- wandert mit der Objektverantwortung: wechselt der Hauptverantwortliche, wechselt das Recht

### [`tests/stufen.test.ts`](../tests/stufen.test.ts)

- zaehlt genau das, was die Liste zeigt -- fuer jede Stufe
- fuehrt den neuen Beleg in seiner Stufe
- zaehlt ueberfaellig, was faellig war
- zeigt einem fremden Mandanten nichts -- weder Zahl noch Zeile
- zaehlt fuer den Objektverantwortlichen nur seine Objekte

### [`tests/uebernahme.test.ts`](../tests/uebernahme.test.ts)

- liest CSV mit Semikolon, Anfuehrungszeichen, Zeilenumbruch im Feld und BOM
- erkennt das Trennzeichen an der Kopfzeile
- macht aus einer Zeile einen Altbeleg -- Datum und Betrag deutsch
- weist eine Zuordnung mit unbekannter Spalte ab -- bevor eine Zeile gelesen wird
- meldet fehlende Datei, unbekanntes Objekt und unbekannten Kreditor -- ohne zu schreiben
- macht aus dem Altbeleg einen archivierten Beleg mit Fakten und altem Eingangsdatum
- setzt die Ampel nach den uebernommenen Fakten, nicht nach dem Geratenen
- uebernimmt dieselbe Datei kein zweites Mal -- die Dublette steht im Protokoll
- legt einen unbekannten Kreditor an, wenn der Uebernehmende Stammdaten pflegen darf -- sonst Fehler mit Grund
- zeigt das Protokoll nur dem eigenen Mandanten
- laesst das Protokoll nicht aendern

### [`tests/verfahrensdoku.test.ts`](../tests/verfahrensdoku.test.ts)

- steht am archivierten Beleg
- ist die zum Zeitpunkt geltende, nicht die neueste
- bleibt leer, wenn es keine gibt -- und haelt das Archivieren nicht auf
- laesst sich nicht vom Aufrufer bestimmen
- laesst sich nicht aendern
- braucht einen Hash
- gehoert zu einem Mandanten
- kann nicht vor ihrer Vorgaengerin in Kraft treten
- darf am selben Tag ersetzt werden
- erkennt den unveraenderten Text
- erkennt einen veraenderten Text
- unterscheidet fehlend von veraendert
- haengt nur am Inhalt, nicht am Zeitpunkt
- zeigt einem fremden Mandanten keine Fassung
- haelt am Beleg die Fassung des eigenen Mandanten fest

### [`tests/vertretung.test.ts`](../tests/vertretung.test.ts)

- legt eine Vertretung fuer sich selbst an
- zeigt sie auch dem Vertreter
- weist die Vertretung an sich selbst ab
- weist ein Ende vor dem Beginn ab
- laesst niemanden ohne Recht fuer einen anderen delegieren
- erlaubt es der Geschaeftsleitung, die das Recht traegt
- lenkt die Aufgabe an den Vertreter
- vermerkt an der Aufgabe, dass eine Vertretung gewirkt hat
- greift nicht bei einer Vertretung fuer ein anderes Objekt
- greift nicht bei einer Vertretung fuer eine andere Stufenart
- greift ausserhalb des Zeitfensters nicht
- greift nach dem Widerruf nicht mehr
- laesst bereits zugewiesene Aufgaben unberuehrt
- gibt dem Vertreter nur die Stempel, die seine eigenen Rollen hergeben
- aendert die Rollen des Vertreters nicht

### [`tests/vier-augen.test.ts`](../tests/vier-augen.test.ts)

- weist dieselbe Person an der naechsten Stufe ab -- und bietet ihr den Knopf nicht an
- laesst eine andere Person die naechste Stufe abschliessen
- ist ohne Schalter wie bisher: dieselbe Person darf beides
- haelt auch ein direktes Ereignis ab -- die Grenze ist der Trigger
- laesst nur stempeln, wer auf dem Beleg noch nichts abgeschlossen hat
- meldet, wenn vier Augen verlangt sind, aber es kein zweites Paar gibt
- meldet nichts, wo ein zweites Paar da ist

### [`tests/workflow.test.ts`](../tests/workflow.test.ts)

- haelt den Ablauf aus dem Seed fuer gueltig
- warnt im Seed an jeder Stufe: genau eine Person kann entscheiden
- laesst keinen zweiten Wurzelknoten zu
- laesst kein Blatt ohne Stufe zu
- laesst keine Bedingung ausserhalb einer Verzweigung zu
- laesst zwei Geschwister nicht auf derselben Position stehen
- meldet eine Verzweigung ohne beide Zweige
- meldet einen leeren Behaelter
- meldet eine Stufe, die im Ablauf nicht eingehaengt ist
- nimmt einen gueltigen Ausdruck an
- weist ein Feld ausserhalb der Weissliste ab
- weist einen Vergleich ab, der zum Feldtyp nicht passt
- weist einen Wert vom falschen Typ ab
- verlangt fuer "in" eine nicht leere Liste
- meldet den Ort des Fehlers im verschachtelten Ausdruck
- wertet eine Betragsgrenze aus
- verknuepft mit und, oder, nicht
- prueft Mitgliedschaft in einer Liste
- vergleicht Text ohne Ruecksicht auf Gross- und Kleinschreibung
- nimmt bei fehlendem Wert den Sonst-Zweig, statt den Lauf anzuhalten
- nennt die verwendeten Felder

### [`tests/zahlung.test.ts`](../tests/zahlung.test.ts)

- haelt den Beleg auf, solange eine Pflichtstufe offen ist
- gibt ihn frei, wenn alle Pflichtstufen durch sind
- haelt ihn auf, wenn die Kontierung nicht mehr aufgeht
- haelt ihn auf bei einem harten Plausibilitaetsbefund
- haelt ihn auf ohne verifizierte Bankverbindung
- haelt eine Mahnung auf -- sie wird nie separat bezahlt
- haelt ihn auf ohne Zahlungsweg am Objekt
- haelt jeden Freigabestempel am Datenstand fest
- laesst die Freigabe verfallen, wenn der Betrag sich aendert
- laesst sie auch verfallen, wenn der Beleg umgruppiert wird
- schreibt das Verfallen als Ereignis, nicht stillschweigend
- oeffnet die betroffene Aufgabe wieder
- laesst gueltige Stempel in Ruhe
- legt beim Dateiexport eine Datei an und vermerkt sie
- vermerkt die Zahlung als uebergeben, mit Zeitpunkt und Person
- uebergibt per Mail an das Ziel des Weges
- uebergibt nichts, wenn kein Postausgang eingerichtet ist
- legt bei gesperrtem Beleg keine Zahlung an
- erkennt sie am Beleg
- erkennt sie am Vertrag, wenn der Beleg nichts sagt
- laesst den Beleg gewinnen
- uebergibt nichts, vermerkt aber die Faelligkeit
- ist kein Zahlungsweg
- legt eine zweite Zahlung an, ohne den Summenzwang zu verletzen
- weist den Stempel ab, solange die Sperre greift
- haelt die Aufgabe dabei offen
- legt den Auftrag ins Ausgangsbuch, statt am Mailversand zu haengen
- sagt in der Ansicht, dass die Mail liegen bleibt
- maskiert die IBAN in der Ansicht
- uebergibt und schliesst den Lauf ab, wenn alles stimmt
- schreibt den Betrag mit Komma und ohne Tausenderpunkt
- zerlegt sich nicht an einem Semikolon im Verwendungszweck
- verdoppelt Anfuehrungszeichen im Namen
- zeigt einem nicht zustaendigen Kollegen keine Zahlung
