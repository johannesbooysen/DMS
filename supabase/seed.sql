-- Seit Migration 20261006140000 liegen alle DMS-Tabellen im Schema dms.
set search_path = dms, public;

-- Seed-Daten. Ausschliesslich synthetisch: erfundene Namen, Adressen,
-- Objektnummern und Bankverbindungen. Keine echten Personendaten, auch nicht
-- abgewandelt (Projektregel, siehe CLAUDE.md).
--
-- Feste UUIDs, damit Tests darauf verweisen koennen. Die Konstellation ist so
-- gewaehlt, dass die Sichtbarkeitsgrenzen pruefbar werden:
--
--   Anna  -- zustaendig nur fuer Objekt 42
--   Bernd -- Rolle Buchhaltung ohne Objektbezug, sieht alle Objekte in Nord
--   Clara -- Spezialgebiet Versicherung, mandantenweit; sieht den
--            Versicherungsbeleg in Objekt 43, aber nicht dessen uebrige Belege
--   Doris -- anderer Mandant, darf nichts aus Nord sehen
--   Eva   -- Geschaeftsleitung, mandantenweit; bekommt die Freigabestufe

begin;

insert into mandant (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Hausverwaltung Nord (Testdaten)'),
  ('10000000-0000-0000-0000-000000000002', 'Hausverwaltung Sued (Testdaten)');

-- Ablagen (Migration 20261006150000): wo ein Beleg liegt und wer ihn sieht.
-- Vor den Belegen, weil der Trigger jeden Beleg ueber seine Belegart in eine
-- Ablage legt; ohne aktive Ablage weist er den Beleg ab.
insert into ablage (id, mandant_id, name, kurzcode, beschreibung, belegarten, ist_standard, sortierung) values
  ('38000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Lieferantenrechnungen', 'LR', 'Eingangsrechnungen, Gutschriften und Mahnungen der Lieferanten und Dienstleister.',
   array['rechnung', 'gutschrift', 'mahnung'], true, 10),
  ('38000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Schriftverkehr', 'SV', 'Briefe, Schreiben und Sonstiges -- was keine Rechnung ist.',
   array['schriftverkehr', 'sonstiges'], false, 20),
  -- Kundenrechnungen (Migration 20261009100000): die dritte Ablage, mit
  -- eigener Belegart und eigenem Ablauf -- Versand und Zahlungseingang statt
  -- Kontierung und Zahlung.
  ('38000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'Kundenrechnungen', 'KR', 'Rechnungen des Hauses an Mieter und Eigentuemer -- ausgehend.',
   array['kundenrechnung'], false, 15),
  -- Dauerakten (ADR 0011, Migration 20261226100000): was liegt statt zu
  -- laufen. Nie Standard -- was keine Belegart hat, ist keine Dauerakte.
  ('38000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   'Dauerakten', 'DA', 'Was liegt statt zu laufen: Teilungserklaerung, Verwaltervertrag, Versicherungsscheine, Mietvertraege, Energieausweis.',
   array['dauerakte'], false, 30),
  ('38000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000002',
   'Lieferantenrechnungen', 'LR', null, array['rechnung', 'gutschrift', 'mahnung'], true, 10),
  ('38000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000002',
   'Schriftverkehr', 'SV', null, array['schriftverkehr', 'sonstiges'], false, 20);

-- Mit Kuerzel (Migration 20261006170000): "z. Hd. AA" in einem Schreiben
-- trifft Anna. Erfundene Namen, erfundene Kuerzel.
insert into benutzer (id, mandant_id, name, email, kuerzel) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Anna Ahrens',   'anna@example.invalid', 'AA'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Bernd Bruns',   'bernd@example.invalid', 'BB'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'Clara Cordes',  'clara@example.invalid', 'CC'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002',
   'Doris Dahl',    'doris@example.invalid', 'DD'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
   'Eva Ebert',     'eva@example.invalid', 'EE');

insert into spezialgebiet (id, mandant_id, name, farbe) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Versicherung', '#6B4E8C');

-- Clara ist mandantenweit zustaendig (objekt_id NULL)
insert into spezialgebiet_zustaendigkeit (spezialgebiet_id, benutzer_id) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003');

insert into kontenrahmen (id, mandant_id, name) values
  ('35000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Kontenrahmen WEG (Testdaten)');

insert into umlageschluessel (id, mandant_id, name, kurzcode) values
  ('36000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Miteigentumsanteile', 'MEA');

insert into ordnungsgruppe (id, mandant_id, name, kurzcode, sortierung, farbe,
                            spezialgebiet_id, ki_beschreibung) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Betriebskosten', 'BK', 10, '#2F6F4E', null,
   'Laufende Bewirtschaftungskosten: Reinigung, Gartenpflege, Winterdienst, '
   'Hausmeister, Aufzugswartung.'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Versicherungsschaeden', 'VS', 20, '#B3271E',
   '30000000-0000-0000-0000-000000000001',
   'Schadensregulierung nach Leitungswasser, Sturm, Feuer; Gutachten und '
   'Sanierungsrechnungen mit Schadensnummer. Keine laufenden Praemien.');

-- Rechtssache (Migration 20261006170000): ein Thema, das die
-- Geschaeftsleitung sehen will. Ein Schriftstueck dieses Themas ist wichtig
-- und bekommt im Ablauf die parallele Kenntnisstufe der GL.
insert into ordnungsgruppe (id, mandant_id, name, kurzcode, sortierung, farbe,
                            spezialgebiet_id, ki_beschreibung, gl_informieren) values
  ('40000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001',
   'Rechtssache', 'RS', 90, '#7A1F3D', null,
   'Gerichte, Anwaelte, Mahnbescheide, Klagen, Kuendigungen, Widersprueche.', true);

-- Verteilregeln fuer Schriftverkehr: Signalwoerter setzen das Thema
-- Rechtssache und die Wichtig-Marke; der Absender "Amtsgericht" geht fest
-- an Eva (Geschaeftsleitung). Beides Stammdaten, erweiterbar unter
-- Konfiguration -> Schriftverkehr.
insert into schriftverkehr_regel (mandant_id, art, muster, ordnungsgruppe_id, wichtig, benutzer_id, sortierung) values
  ('10000000-0000-0000-0000-000000000001', 'signalwort', 'Klage',         '40000000-0000-0000-0000-000000000009', true, null, 10),
  ('10000000-0000-0000-0000-000000000001', 'signalwort', 'Mahnbescheid',  '40000000-0000-0000-0000-000000000009', true, null, 20),
  ('10000000-0000-0000-0000-000000000001', 'signalwort', 'Kündigung',     '40000000-0000-0000-0000-000000000009', true, null, 30),
  ('10000000-0000-0000-0000-000000000001', 'signalwort', 'Rechtsanwalt',  '40000000-0000-0000-0000-000000000009', true, null, 40),
  ('10000000-0000-0000-0000-000000000001', 'absender',   'Amtsgericht',   '40000000-0000-0000-0000-000000000009', true,
   '20000000-0000-0000-0000-000000000005', 50);

insert into konto (id, kontenrahmen_id, kontonummer, bezeichnung,
                   umlagefaehig_default, umlageschluessel_default_id,
                   ordnungsgruppe_default_id) values
  ('37000000-0000-0000-0000-000000000001', '35000000-0000-0000-0000-000000000001',
   '4200', 'Hausreinigung', true, '36000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000001');

insert into zahlungsweg (id, mandant_id, name, art, ziel, archiviert_sofort) values
  ('45000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'scan2bank', 'mail', 'zahlungen@bank.example.invalid', false);

insert into objekt (id, mandant_id, objektnummer, bezeichnung, adresse,
                    verwaltungsart, kontenrahmen_id, standard_ordnungsgruppe_id,
                    zahlungsweg_id, eskalationsgrenze_brutto) values
  ('50000000-0000-0000-0000-000000000042', '10000000-0000-0000-0000-000000000001',
   '42', 'WEG Lindenweg 3', 'Lindenweg 3, 00000 Musterstadt', 'weg',
   '35000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   '45000000-0000-0000-0000-000000000001', 5000.00),
  ('50000000-0000-0000-0000-000000000043', '10000000-0000-0000-0000-000000000001',
   '43', 'WEG Amselgasse 12', 'Amselgasse 12, 00000 Musterstadt', 'weg',
   '35000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   '45000000-0000-0000-0000-000000000001', 5000.00),
  ('50000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000002',
   '99', 'MV Birkenallee 7', 'Birkenallee 7, 00000 Andersstadt', 'miet',
   null, null, null, 2500.00);

insert into objekt_zustaendigkeit (objekt_id, benutzer_id, art) values
  ('50000000-0000-0000-0000-000000000042', '20000000-0000-0000-0000-000000000001',
   'hauptverantwortlich'),
  ('50000000-0000-0000-0000-000000000099', '20000000-0000-0000-0000-000000000004',
   'hauptverantwortlich');

insert into kreditor (id, mandant_id, name, ust_id) values
  ('55000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Musterreinigung GmbH', 'DE000000000');

insert into kreditor_bankverbindung (kreditor_id, iban, status) values
  ('55000000-0000-0000-0000-000000000001', 'DE00000000000000000000', 'verifiziert');

insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Sachlich richtig', 'SACHL', 'freigabe', '#3B4A80'),
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Zur Klaerung', 'KLAER', 'klaerung', '#B5741A');

insert into prozessdefinition (id, mandant_id, belegart, version, status, aktiv_ab) values
  ('65000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'rechnung', 1, 'aktiv', now());

insert into prozessstufe (id, definition_id, reihenfolge, stufentyp, bezeichnung,
                          zustaendigkeit_typ, sla_stunden, zustaendigkeit_ref) values
  ('66000000-0000-0000-0000-000000000001', '65000000-0000-0000-0000-000000000001',
   1, 'sachlich', 'Sachliche Pruefung', 'objektverantwortlich', 72, null),
  ('66000000-0000-0000-0000-000000000002', '65000000-0000-0000-0000-000000000001',
   2, 'rechnerisch', 'Rechnerische Pruefung', 'rolle', 48, '90000000-0000-0000-0000-000000000002'),
  ('66000000-0000-0000-0000-000000000003', '65000000-0000-0000-0000-000000000001',
   3, 'freigabe', 'Freigabe Geschaeftsleitung', 'rolle', 24, '90000000-0000-0000-0000-000000000003'),
  -- Kontierung und Zahlung schliessen die Kette (Konzept 9).
  --
  -- Sie fehlten hier, und das war keine Kleinigkeit: Eine frische
  -- Installation haette einen Ablauf gehabt, der nie zu einer Zahlung fuehrt.
  -- Die Kontierungsmaske und die Zahlungsansicht erscheinen ausschliesslich
  -- an ihrer Stufe -- ohne sie waren beide Masken im Betrieb unerreichbar,
  -- obwohl sie fertig sind. Gefunden von einem E2E-Test, der die Sperre vor
  -- der Zahlung sehen wollte und die Ansicht gar nicht erst fand.
  ('66000000-0000-0000-0000-000000000004', '65000000-0000-0000-0000-000000000001',
   4, 'kontierung', 'Kontierung', 'rolle', 48, '90000000-0000-0000-0000-000000000002'),
  ('66000000-0000-0000-0000-000000000005', '65000000-0000-0000-0000-000000000001',
   5, 'zahlung', 'Zahlungsuebergabe', 'rolle', 24, '90000000-0000-0000-0000-000000000002');

-- Der Ablauf als Blockbaum (ADR 0002): eine Wurzel "nacheinander" mit den
-- drei Stufen als Blaetter. Die Datenmigration in 20260830120000 erzeugt
-- denselben Baum fuer Bestandsdefinitionen -- beim Neuaufbau laeuft sie vor
-- dem Seed und findet nichts vor, deshalb steht er hier ausdruecklich.
insert into prozessknoten (id, definition_id, eltern_id, reihenfolge, knotentyp, stufe_id) values
  ('67000000-0000-0000-0000-000000000001', '65000000-0000-0000-0000-000000000001',
   null, 0, 'nacheinander', null),
  ('67000000-0000-0000-0000-000000000002', '65000000-0000-0000-0000-000000000001',
   '67000000-0000-0000-0000-000000000001', 0, 'stufe',
   '66000000-0000-0000-0000-000000000001'),
  ('67000000-0000-0000-0000-000000000003', '65000000-0000-0000-0000-000000000001',
   '67000000-0000-0000-0000-000000000001', 1, 'stufe',
   '66000000-0000-0000-0000-000000000002'),
  ('67000000-0000-0000-0000-000000000004', '65000000-0000-0000-0000-000000000001',
   '67000000-0000-0000-0000-000000000001', 2, 'stufe',
   '66000000-0000-0000-0000-000000000003'),
  ('67000000-0000-0000-0000-000000000005', '65000000-0000-0000-0000-000000000001',
   '67000000-0000-0000-0000-000000000001', 3, 'stufe',
   '66000000-0000-0000-0000-000000000004'),
  ('67000000-0000-0000-0000-000000000006', '65000000-0000-0000-0000-000000000001',
   '67000000-0000-0000-0000-000000000001', 4, 'stufe',
   '66000000-0000-0000-0000-000000000005');

-- ---------------------------------------------------------------------------
-- Stempel: welche Entscheidung an welcher Stufe, und wer darf sie treffen
-- ---------------------------------------------------------------------------

insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe,
                        kommentar_pflicht) values
  ('60000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'Rechnerisch richtig', 'RECHN', 'freigabe', '#3B4A80', false),
  ('60000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   'Freigegeben', 'FREI', 'freigabe', '#2F6F4E', false),
  ('60000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
   'Abgelehnt', 'ABL', 'ablehnung', '#B3271E', true),
  -- Eigene Stempel fuer Kontierung und Zahlung.
  --
  -- Nicht "Freigegeben" wiederverwendet: Den darf nur die
  -- Geschaeftsleitung setzen (`stempel_recht`), und die Zahlungsuebergabe
  -- gehoert der Buchhaltung. Mit dem geliehenen Stempel waere die Stufe
  -- eine, die niemand abschliessen kann -- genau der Fall, den Konzept 8.7
  -- beschreibt.
  ('60000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001',
   'Kontiert', 'KONT', 'freigabe', '#3B4A80', false),
  ('60000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001',
   'Zur Zahlung uebergeben', 'ZAHL', 'freigabe', '#2F6F4E', false);

-- Welche Stempel an welcher Stufe moeglich sind
insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values
  -- Sachliche Pruefung
  ('66000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 0),
  ('66000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000005', 2),
  -- Rechnerische Pruefung
  ('66000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000003', 0),
  ('66000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000002', 1),
  -- Freigabe Geschaeftsleitung
  ('66000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000004', 0),
  ('66000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000005', 2),
  -- Kontierung und Zahlung: je ein Weiter und der Weg in die Klaerung. Kein
  -- Ablehnen mehr -- nach der Freigabe der Geschaeftsleitung ist das eine
  -- Entscheidung, die zurueckgehen muss, keine, die man hier trifft.
  ('66000000-0000-0000-0000-000000000004', '60000000-0000-0000-0000-000000000006', 0),
  ('66000000-0000-0000-0000-000000000004', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000005', '60000000-0000-0000-0000-000000000007', 0),
  ('66000000-0000-0000-0000-000000000005', '60000000-0000-0000-0000-000000000002', 1);

-- Drei Belege in Nord, einer in Sued.
--   d1  Objekt 42, Betriebskosten          -> Anna sieht ihn
--   d2  Objekt 43, Versicherungsschaeden   -> Clara sieht ihn, Anna nicht
--   d3  Objekt 43, Betriebskosten          -> weder Anna noch Clara
--   d9  Objekt 99, anderer Mandant         -> nur Doris
insert into dokument (id, mandant_id, objekt_id, belegart, ordnungsgruppe_id,
                      spezialgebiet_id, eingangskanal, inhalt_hash,
                      storage_praefix, seitenzahl, ampel_gesamt, status) values
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000042', 'rechnung',
   '40000000-0000-0000-0000-000000000001', null, 'mail',
   'hash-d1', 'nord/42/2026/d1', 2, 'gruen', 'laufend'),
  ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000043', 'rechnung',
   '40000000-0000-0000-0000-000000000002',
   '30000000-0000-0000-0000-000000000001', 'scan',
   'hash-d2', 'nord/43/2026/d2', 5, 'orange', 'laufend'),
  ('70000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000043', 'rechnung',
   '40000000-0000-0000-0000-000000000001', null, 'mail',
   'hash-d3', 'nord/43/2026/d3', 1, 'gruen', 'laufend'),
  ('70000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002',
   '50000000-0000-0000-0000-000000000099', 'rechnung', null, null, 'upload',
   'hash-d9', 'sued/99/2026/d9', 1, 'gruen', 'laufend');

insert into rechnung_fakten (dokument_id, kreditor_id, rechnungsnummer,
                             rechnungsdatum, netto, steuer, brutto, wirtschaftsjahr) values
  ('70000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000001',
   'RE-2026-0001', date '2026-03-14', 1042.02, 197.98, 1240.00, 2026);

insert into dokument_seite (dokument_id, seite, text, breite, hoehe) values
  ('70000000-0000-0000-0000-000000000001', 1,
   'Musterreinigung GmbH Rechnung RE-2026-0001 Hausreinigung Lindenweg 3', 595, 842),
  ('70000000-0000-0000-0000-000000000001', 2,
   'Zahlbar innerhalb von 14 Tagen ohne Abzug.', 595, 842);

insert into dokument_lauf (id, dokument_id, definition_id, definition_version,
                           aktuelle_stufe_id) values
  ('75000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001',
   '65000000-0000-0000-0000-000000000001', 1,
   '66000000-0000-0000-0000-000000000001'),
  ('75000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000002',
   '65000000-0000-0000-0000-000000000001', 1,
   '66000000-0000-0000-0000-000000000001');

insert into aufgabe (lauf_id, stufe_id, zugewiesen_benutzer, faellig_am) values
  ('75000000-0000-0000-0000-000000000001', '66000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', now() + interval '3 days'),
  ('75000000-0000-0000-0000-000000000002', '66000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000003', now() + interval '3 days');

-- ---------------------------------------------------------------------------
-- Rollen
--
-- Anna traegt die Objektzustaendigkeit fuer Objekt 42 und braucht deshalb
-- keine objektbezogene Rollenzuweisung -- die Sicht kommt aus der
-- Zustaendigkeit. Bernd traegt keine Zustaendigkeit und sieht trotzdem
-- alles: mandantenweite Rolle ohne Objektbezug.
-- Clara bekommt bewusst keine Rollenzuweisung. Ihre Sicht entsteht
-- ausschliesslich ueber die Spezialgebietszustaendigkeit -- eine
-- objektbezogene Rolle wuerde ihr das ganze Objekt 43 oeffnen.
-- ---------------------------------------------------------------------------

insert into rolle (id, mandant_id, name, kurzcode, beschreibung) values
  ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'Objektbearbeitung', 'OB', 'Sachliche Pruefung und Bearbeitung am eigenen Objekt.'),
  ('90000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'Buchhaltung', 'BH', 'Mandantenweite Sicht, rechnerische Pruefung und Kontierung.'),
  ('90000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'Geschaeftsleitung', 'GL', 'Freigabe ueber der Eskalationsgrenze, Konfiguration.');

insert into rolle_recht (rolle_id, aktion, belegart, ordnungsgruppe_id) values
  ('90000000-0000-0000-0000-000000000001', 'ansehen',    null, null),
  ('90000000-0000-0000-0000-000000000001', 'bearbeiten', null, null),
  ('90000000-0000-0000-0000-000000000001', 'stempeln',   null, null),
  ('90000000-0000-0000-0000-000000000002', 'ansehen',    null, null),
  ('90000000-0000-0000-0000-000000000002', 'kontieren',  null, null),
  ('90000000-0000-0000-0000-000000000002', 'stempeln',   null, null),
  ('90000000-0000-0000-0000-000000000003', 'ansehen',    null, null),
  ('90000000-0000-0000-0000-000000000003', 'stempeln',   null, null),
  ('90000000-0000-0000-0000-000000000003', 'prozess_konfigurieren', null, null),
  ('90000000-0000-0000-0000-000000000003', 'delegieren', null, null),
  -- Stammdaten und Benutzerverwaltung.
  --
  -- Die Buchhaltung pflegt Kreditoren, Konten und Zahlungswege -- das ist
  -- ihr Tagesgeschaeft. Rollen vergeben darf sie nicht: Daraus folgt jedes
  -- andere Recht, und wer es hat, kann sich selbst zur Geschaeftsleitung
  -- machen. Genau das war bis 20260903100000 fuer *jeden* Benutzer moeglich.
  ('90000000-0000-0000-0000-000000000002', 'stammdaten_pflegen', null, null),
  ('90000000-0000-0000-0000-000000000003', 'stammdaten_pflegen', null, null),
  ('90000000-0000-0000-0000-000000000003', 'benutzer_verwalten', null, null),
  -- Notfallzugriff (Konzept 24.10): nur die Geschaeftsleitung. Getrennt
  -- von benutzer_verwalten, obwohl beides Rechteverwaltung ist -- der
  -- Notfallzugriff ist ein Vorgang mit Begruendungspflicht, und wer nur
  -- ihn soll, bekommt nur ihn.
  ('90000000-0000-0000-0000-000000000003', 'notfallzugriff', null, null);

insert into benutzer_rolle_objekt (benutzer_id, rolle_id, objekt_id) values
  -- Anna: Objektbearbeitung, ausdruecklich nur Objekt 42
  ('20000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000042'),
  -- Bernd: Buchhaltung, mandantenweit
  ('20000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000002', null),
  -- Eva: Geschaeftsleitung, mandantenweit
  ('20000000-0000-0000-0000-000000000005', '90000000-0000-0000-0000-000000000003', null);

-- Wer darf welchen Stempel setzen. Als Matrix Stempeltyp x Rolle gedacht
-- (Konzept 8.3), hier als Zeilen.
insert into stempel_recht (stempeltyp_id, rolle_id) values
  -- Objektbearbeitung: sachlich richtig, zur Klaerung, ablehnen
  ('60000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001'),
  ('60000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000001'),
  ('60000000-0000-0000-0000-000000000005', '90000000-0000-0000-0000-000000000001'),
  -- Buchhaltung: rechnerisch richtig, zur Klaerung
  ('60000000-0000-0000-0000-000000000003', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000002'),
  -- Geschaeftsleitung: freigeben, ablehnen, zur Klaerung
  ('60000000-0000-0000-0000-000000000004', '90000000-0000-0000-0000-000000000003'),
  ('60000000-0000-0000-0000-000000000005', '90000000-0000-0000-0000-000000000003'),
  ('60000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003'),
  -- Buchhaltung: kontieren und uebergeben
  ('60000000-0000-0000-0000-000000000006', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000007', '90000000-0000-0000-0000-000000000002');

-- ---------------------------------------------------------------------------
-- Einheit, Mieter und Kontierung
--
-- Die Konstellation prueft den Mieterwechsel: Meike mietet bis Ende Maerz
-- 2026, Nico ab April. Jeder darf nur die Belege sehen, deren
-- Leistungszeitraum in seine Mietzeit faellt -- und nur, wenn der Beleg
-- ueberhaupt eine umlagefaehige Zeile hat.
-- ---------------------------------------------------------------------------

insert into konto (id, kontenrahmen_id, kontonummer, bezeichnung,
                   umlagefaehig_default) values
  ('37000000-0000-0000-0000-000000000002', '35000000-0000-0000-0000-000000000001',
   '4000', 'Verwalterverguetung', false);

insert into einheit (id, objekt_id, einheitsnummer, lage, typ, mea, wohnflaeche) values
  ('80000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000042',
   'WE 1', 'Erdgeschoss links', 'wohnung', 0.2500, 72.40);

insert into person (id, mandant_id, art, name, email) values
  ('85000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'mieter', 'Meike Meier', 'meike@example.invalid'),
  ('85000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'mieter', 'Nico Neumann', 'nico@example.invalid');

insert into person_bezug (person_id, objekt_id, einheit_id, art,
                          gueltig_von, gueltig_bis) values
  ('85000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000042',
   '80000000-0000-0000-0000-000000000001', 'mieter',
   date '2025-01-01', date '2026-03-31'),
  ('85000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000042',
   '80000000-0000-0000-0000-000000000001', 'mieter',
   date '2026-04-01', null);

-- d1 liegt in Meikes Mietzeit
update dokument
   set leistung_von = date '2026-01-01', leistung_bis = date '2026-03-31'
 where id = '70000000-0000-0000-0000-000000000001';

-- d4 liegt in Nicos Mietzeit, d5 ist nicht umlagefaehig
insert into dokument (id, mandant_id, objekt_id, belegart, ordnungsgruppe_id,
                      eingangskanal, inhalt_hash, storage_praefix, seitenzahl,
                      leistung_von, leistung_bis, ampel_gesamt, status) values
  ('70000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000042', 'rechnung',
   '40000000-0000-0000-0000-000000000001', 'mail', 'hash-d4',
   'nord/42/2026/d4', 1, date '2026-05-01', date '2026-05-31', 'gruen', 'laufend'),
  ('70000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000042', 'rechnung',
   '40000000-0000-0000-0000-000000000001', 'mail', 'hash-d5',
   'nord/42/2026/d5', 1, date '2026-02-01', date '2026-02-28', 'gruen', 'laufend');

insert into rechnung_fakten (dokument_id, kreditor_id, rechnungsnummer,
                             rechnungsdatum, netto, steuer, brutto, wirtschaftsjahr) values
  ('70000000-0000-0000-0000-000000000004', '55000000-0000-0000-0000-000000000001',
   'RE-2026-0004', date '2026-06-02', 252.10, 47.90, 300.00, 2026),
  ('70000000-0000-0000-0000-000000000005', '55000000-0000-0000-0000-000000000001',
   'RE-2026-0005', date '2026-03-02', 420.17, 79.83, 500.00, 2026);

-- d1: zwei umlagefaehige Zeilen, Summe genau 1.240,00 -- der Summenzwang
-- muss dafuer erfuellt sein.
insert into kontierung (dokument_id, zeile_nr, konto_id, betrag_netto,
                        steuersatz, betrag_brutto, umlagefaehig,
                        umlageschluessel_id, quelle) values
  ('70000000-0000-0000-0000-000000000001', 1, '37000000-0000-0000-0000-000000000001',
   672.27, 19.00, 800.00, true, '36000000-0000-0000-0000-000000000001', 'muster'),
  ('70000000-0000-0000-0000-000000000001', 2, '37000000-0000-0000-0000-000000000001',
   369.75, 19.00, 440.00, true, '36000000-0000-0000-0000-000000000001', 'mensch'),
  ('70000000-0000-0000-0000-000000000004', 1, '37000000-0000-0000-0000-000000000001',
   252.10, 19.00, 300.00, true, '36000000-0000-0000-0000-000000000001', 'muster'),
  -- nicht umlagefaehig: Verwalterverguetung
  ('70000000-0000-0000-0000-000000000005', 1, '37000000-0000-0000-0000-000000000002',
   420.17, 19.00, 500.00, false, null, 'mensch');

commit;

-- ---------------------------------------------------------------------------
-- Schriftverkehr: die zweite Belegart -- rein als Konfiguration
-- ---------------------------------------------------------------------------
--
-- Konzept 24.3 sagt: "Schriftverkehr als zweite Belegart mit eigener
-- Faktentabelle; die Stufenfolge dafuer ist reine Konfiguration." Das steht
-- hier auf dem Pruefstand: Wenn unten eine Codeaenderung noetig waere, waere
-- der Dokumentenkern nicht generisch, sondern nur einfaeltig.
--
-- Zwei Stufen statt fuenf, und das ist der Punkt: Ein Schriftstueck wird
-- gelesen und beantwortet, nicht geprueft, kontiert und gezahlt. Es gibt
-- keine Zahlungsstufe -- deshalb kommt ein Schriftstueck nie in die Naehe
-- von `app.zahlung_moeglich`, und die Frage nach dem Rechnungsbetrag stellt
-- sich gar nicht erst.

insert into prozessdefinition (id, mandant_id, belegart, version, status, aktiv_ab) values
  ('65000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001',
   'schriftverkehr', 1, 'aktiv', now());

insert into prozessstufe (id, definition_id, reihenfolge, stufentyp, bezeichnung,
                          zustaendigkeit_typ, sla_stunden, zustaendigkeit_ref,
                          eskalation_nach_stunden, eskalation_an_rolle) values
  -- Zur Kenntnis: der ermittelte Empfaenger (Person im Schreiben, Absender,
  -- Thema, sonst Objektverantwortliche -- Migration 20261006170000). Bleibt
  -- es 48 h ueber der Frist liegen, eskaliert es an die Geschaeftsleitung.
  ('66000000-0000-0000-0000-000000000011', '65000000-0000-0000-0000-000000000002',
   1, 'sachlich', 'Zur Kenntnis genommen', 'ermittelt', 48, null,
   48, '90000000-0000-0000-0000-000000000003'),
  -- Erledigt: beantwortet, abgelegt oder beides. Die Geschaeftsleitung
  -- schliesst ab, weil ein Schriftstueck haeufig eine Zusage nach aussen
  -- nach sich zieht.
  ('66000000-0000-0000-0000-000000000012', '65000000-0000-0000-0000-000000000002',
   2, 'freigabe', 'Erledigt', 'rolle', 120, '90000000-0000-0000-0000-000000000003',
   null, null),
  -- Der wichtige Zweig: dieselbe Kenntnisnahme mit kuerzerer Frist (24 h) --
  -- und daneben, gleichzeitig, die Kenntnisnahme der Geschaeftsleitung.
  ('66000000-0000-0000-0000-000000000013', '65000000-0000-0000-0000-000000000002',
   3, 'sachlich', 'Zur Kenntnis genommen (wichtig)', 'ermittelt', 24, null,
   24, '90000000-0000-0000-0000-000000000003'),
  ('66000000-0000-0000-0000-000000000014', '65000000-0000-0000-0000-000000000002',
   4, 'sachlich', 'Kenntnis Geschaeftsleitung', 'rolle', 24, '90000000-0000-0000-0000-000000000003',
   null, null);

-- Eigene Stempel, aus demselben Grund wie bei Kontierung und Zahlung: Ein
-- geliehener "Freigegeben" haette die Bedeutung "Rechnung freigegeben", und
-- am Beleg staende spaeter ein Stempel, der etwas anderes sagt als das,
-- was geschehen ist. Der Stempel traegt die Entscheidung.
insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe,
                        kommentar_pflicht) values
  ('60000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001',
   'Zur Kenntnis', 'KENN', 'freigabe', '#3B4A80', false),
  ('60000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001',
   'Erledigt', 'ERL', 'freigabe', '#2F6F4E', false);

insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values
  ('66000000-0000-0000-0000-000000000011', '60000000-0000-0000-0000-000000000008', 0),
  ('66000000-0000-0000-0000-000000000011', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000012', '60000000-0000-0000-0000-000000000009', 0),
  ('66000000-0000-0000-0000-000000000012', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000013', '60000000-0000-0000-0000-000000000008', 0),
  ('66000000-0000-0000-0000-000000000013', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000014', '60000000-0000-0000-0000-000000000008', 0),
  ('66000000-0000-0000-0000-000000000014', '60000000-0000-0000-0000-000000000002', 1);

-- "Zur Kenntnis" darf die Objektbearbeitung, die Buchhaltung (als
-- ermittelter Empfaenger ueber ein Spezialgebiet) und die Geschaeftsleitung
-- (eigene Kenntnisstufe bei wichtigen Schreiben).
insert into stempel_recht (stempeltyp_id, rolle_id) values
  ('60000000-0000-0000-0000-000000000008', '90000000-0000-0000-0000-000000000001'),
  ('60000000-0000-0000-0000-000000000008', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000008', '90000000-0000-0000-0000-000000000003'),
  ('60000000-0000-0000-0000-000000000009', '90000000-0000-0000-0000-000000000003');

-- Aufbewahrung: Handelsbriefe sechs Jahre, nicht zehn (Paragraf 147 AO).
--
-- Der einzige Ort, an dem die Belegart im laufenden Betrieb wirklich einen
-- Unterschied macht -- und auch das ist ein Stammdatum, kein Code.
insert into aufbewahrungsfrist (mandant_id, belegart, jahre, grund, aktiv) values
  ('10000000-0000-0000-0000-000000000001', 'schriftverkehr', 6,
   'Handelsbrief, sechs Jahre (Paragraf 147 Absatz 3 AO)', true);

-- Ein Schriftstueck, damit die zweite Belegart nicht nur als Tabelle
-- existiert. Objekt 42, also in Annas Zustaendigkeit -- und ohne Kreditor:
-- Ein Amt ist kein Lieferant, und genau deshalb steht der Absender als Text.
insert into dokument (id, mandant_id, objekt_id, belegart, ordnungsgruppe_id,
                      spezialgebiet_id, eingangskanal, inhalt_hash,
                      storage_praefix, seitenzahl, ampel_gesamt, status) values
  ('70000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001',
   '50000000-0000-0000-0000-000000000042', 'schriftverkehr',
   '40000000-0000-0000-0000-000000000001', null, 'mail',
   'hash-sv1', 'nord/42/2026/sv1', 1, 'gruen', 'laufend');

insert into schriftverkehr_fakten (dokument_id, richtung, korrespondent,
                                   betreff, schreiben_datum, frist_am,
                                   aktenzeichen) values
  ('70000000-0000-0000-0000-000000000011', 'eingehend',
   'Bauordnungsamt Musterstadt', 'Anhoerung zur Nutzungsaenderung',
   current_date - 7, current_date + 21, 'BA-2026-4711');

-- Der Lauf dazu: dieselbe Engine, andere Definition. Kein Codepfad
-- unterscheidet die beiden -- die Auswahl geschieht ueber die Belegart.
insert into dokument_lauf (id, dokument_id, definition_id, definition_version,
                           aktuelle_stufe_id, status) values
  ('67000000-0000-0000-0000-000000000011', '70000000-0000-0000-0000-000000000011',
   '65000000-0000-0000-0000-000000000002', 1,
   '66000000-0000-0000-0000-000000000011', 'laufend');

-- Mit Traeger, wie die uebrigen Aufgaben des Seeds: Ohne
-- `zugewiesen_benutzer` landet die Aufgabe im Pool, und dort steht sie
-- richtig, aber niemand sieht sie in seinem persoenlichen Postfach.
insert into aufgabe (lauf_id, stufe_id, zugewiesen_benutzer, status, faellig_am) values
  ('67000000-0000-0000-0000-000000000011', '66000000-0000-0000-0000-000000000011',
   '20000000-0000-0000-0000-000000000001', 'offen', now() + interval '2 days');

-- Pflichtfelder (Konzept 14): die bisherige Liste aus dem Quelltext, je Haus.
insert into pflichtfeld (mandant_id, belegart, feldname)
select m.id, 'rechnung', f.feldname
  from mandant m
 cross join (values ('kreditor_name'), ('rechnungsnummer'), ('rechnungsdatum'), ('brutto')) as f(feldname)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Mahnung und Gutschrift: eigene Ablaeufe, damit die Erkennung der Belegart
-- aus dem Inhalt (src/lernen/belegart.ts) einen Beleg dorthin umstellen
-- kann. Ohne aktiven Ablauf fuer die erkannte Belegart bleibt der Beleg,
-- was der Eingang sagte -- mit dem Hinweis am Beleg.
-- ---------------------------------------------------------------------------

insert into prozessdefinition (id, mandant_id, belegart, version, status, aktiv_ab) values
  ('65000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001',
   'mahnung', 1, 'aktiv', now()),
  ('65000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   'gutschrift', 1, 'aktiv', now());

insert into prozessstufe (id, definition_id, reihenfolge, stufentyp, bezeichnung,
                          zustaendigkeit_typ, sla_stunden, zustaendigkeit_ref) values
  -- Mahnung: Die Buchhaltung prueft, ob die gemahnte Rechnung bezahlt oder
  -- offen ist -- schnell, weil Mahngebuehren laufen.
  ('66000000-0000-0000-0000-000000000021', '65000000-0000-0000-0000-000000000003',
   1, 'sachlich', 'Mahnung pruefen', 'rolle', 24, '90000000-0000-0000-0000-000000000002'),
  ('66000000-0000-0000-0000-000000000022', '65000000-0000-0000-0000-000000000003',
   2, 'freigabe', 'Erledigt', 'rolle', 48, '90000000-0000-0000-0000-000000000002'),
  -- Gutschrift: sachlich am Objekt, dann verbucht die Buchhaltung.
  ('66000000-0000-0000-0000-000000000031', '65000000-0000-0000-0000-000000000004',
   1, 'sachlich', 'Sachliche Pruefung', 'objektverantwortlich', 72, null),
  ('66000000-0000-0000-0000-000000000032', '65000000-0000-0000-0000-000000000004',
   2, 'freigabe', 'Erledigt', 'rolle', 48, '90000000-0000-0000-0000-000000000002');

insert into prozessknoten (id, definition_id, eltern_id, reihenfolge, knotentyp, stufe_id) values
  ('67000000-0000-0000-0000-000000000031', '65000000-0000-0000-0000-000000000003', null, 0, 'nacheinander', null),
  ('67000000-0000-0000-0000-000000000032', '65000000-0000-0000-0000-000000000003',
   '67000000-0000-0000-0000-000000000031', 0, 'stufe', '66000000-0000-0000-0000-000000000021'),
  ('67000000-0000-0000-0000-000000000033', '65000000-0000-0000-0000-000000000003',
   '67000000-0000-0000-0000-000000000031', 1, 'stufe', '66000000-0000-0000-0000-000000000022'),
  ('67000000-0000-0000-0000-000000000041', '65000000-0000-0000-0000-000000000004', null, 0, 'nacheinander', null),
  ('67000000-0000-0000-0000-000000000042', '65000000-0000-0000-0000-000000000004',
   '67000000-0000-0000-0000-000000000041', 0, 'stufe', '66000000-0000-0000-0000-000000000031'),
  ('67000000-0000-0000-0000-000000000043', '65000000-0000-0000-0000-000000000004',
   '67000000-0000-0000-0000-000000000041', 1, 'stufe', '66000000-0000-0000-0000-000000000032');

-- Stempel: "Zur Kenntnis" und "Erledigt" wie beim Schriftverkehr, dazu
-- "Sachlich richtig" und "Abgelehnt" fuer die Gutschrift.
insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values
  ('66000000-0000-0000-0000-000000000021', '60000000-0000-0000-0000-000000000008', 0),
  ('66000000-0000-0000-0000-000000000021', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000022', '60000000-0000-0000-0000-000000000009', 0),
  ('66000000-0000-0000-0000-000000000031', '60000000-0000-0000-0000-000000000001', 0),
  ('66000000-0000-0000-0000-000000000031', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000032', '60000000-0000-0000-0000-000000000009', 0);

-- Die Buchhaltung darf "Zur Kenntnis" und "Erledigt" setzen.
insert into stempel_recht (stempeltyp_id, rolle_id) values
  ('60000000-0000-0000-0000-000000000008', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000009', '90000000-0000-0000-0000-000000000002');

-- Der Stufenbaum des Schriftverkehrsablaufs. Er fehlte: Die Stufen standen
-- da, aber ohne Knoten laeuft `laufStarten` ins Leere -- ein Schriftstueck
-- aus einer Eingangsquelle bekam keinen Lauf und stand in keinem Postfach.
-- Der Seed-Beleg 70000000-...-0011 hatte seinen Lauf von Hand. Gefunden,
-- als die Belegart-Erkennung ein Angebot in diesen Ablauf stellen wollte.
--
-- Mit Verzweigung (Migration 20261006170000):
--
--   nacheinander
--   ├─ wenn wichtig = true
--   │  ├─ gleichzeitig: Zur Kenntnis (wichtig, 24 h)  |  Kenntnis Geschaeftsleitung
--   │  └─ sonst: Zur Kenntnis genommen (48 h)
--   └─ Erledigt (Geschaeftsleitung)
--
-- Die parallele GL-Stufe ist Konfiguration, kein Codepfad: Ein Haus, das
-- die GL nicht informieren will, nimmt die Verzweigung heraus.
insert into prozessknoten (id, definition_id, eltern_id, reihenfolge, knotentyp, bedingung, stufe_id) values
  ('67000000-0000-0000-0000-000000000021', '65000000-0000-0000-0000-000000000002', null, 0, 'nacheinander', null, null),
  ('67000000-0000-0000-0000-000000000024', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000021', 0, 'verzweigung', '{"feld": "wichtig", "op": "=", "wert": true}'::jsonb, null),
  ('67000000-0000-0000-0000-000000000025', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000024', 0, 'gleichzeitig', null, null),
  ('67000000-0000-0000-0000-000000000026', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000025', 0, 'stufe', null, '66000000-0000-0000-0000-000000000013'),
  ('67000000-0000-0000-0000-000000000027', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000025', 1, 'stufe', null, '66000000-0000-0000-0000-000000000014'),
  ('67000000-0000-0000-0000-000000000022', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000024', 1, 'stufe', null, '66000000-0000-0000-0000-000000000011'),
  ('67000000-0000-0000-0000-000000000023', '65000000-0000-0000-0000-000000000002',
   '67000000-0000-0000-0000-000000000021', 1, 'stufe', null, '66000000-0000-0000-0000-000000000012');

-- ---------------------------------------------------------------------------
-- Kundenrechnungen (Migration 20261009100000): eigene Belegart, eigener
-- Ablauf. Vier Stempel mit eigener Bedeutung -- ein geliehenes "Freigegeben"
-- hiesse "Eingangsrechnung freigegeben". "Gemahnt" ist eine Klaerung mit
-- Wiedervorlage: Die Mahnung geht raus, der Beleg wartet an derselben Stufe,
-- und der naechste Stempel dort ist "Bezahlt" oder noch einmal "Gemahnt".
-- Kein Loop im Baum noetig, kein zweiter Zustand.
--
-- Der Hausstandard (ohne Ablage) gilt fuer die Ablage "Kundenrechnungen",
-- solange sie keinen eigenen Ablauf hat -- genau wie fuer jede weitere
-- Ablage, die diese Belegart aufnimmt.
insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe, kommentar_pflicht) values
  ('60000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000001',
   'Versandfreigabe', 'KRFREI', 'freigabe', '#3B4A80', false),
  ('60000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001',
   'Versendet', 'VERS', 'freigabe', '#2F6F4E', false),
  ('60000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000001',
   'Bezahlt', 'BEZ', 'freigabe', '#2F6F4E', false),
  ('60000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000001',
   'Gemahnt', 'MAHN', 'klaerung', '#B3271E', true);

insert into prozessdefinition (id, mandant_id, belegart, version, status, aktiv_ab) values
  ('65000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
   'kundenrechnung', 1, 'aktiv', now());

insert into prozessstufe (id, definition_id, reihenfolge, stufentyp, bezeichnung,
                          zustaendigkeit_typ, sla_stunden, zustaendigkeit_ref, faellig_aus) values
  ('66000000-0000-0000-0000-000000000041', '65000000-0000-0000-0000-000000000005',
   1, 'sachlich', 'Sachlich geprueft', 'objektverantwortlich', 48, null, 'frist'),
  ('66000000-0000-0000-0000-000000000042', '65000000-0000-0000-0000-000000000005',
   2, 'freigabe', 'Versandfreigabe', 'rolle', 48, '90000000-0000-0000-0000-000000000002', 'frist'),
  ('66000000-0000-0000-0000-000000000043', '65000000-0000-0000-0000-000000000005',
   3, 'freigabe', 'Versendet', 'rolle', 24, '90000000-0000-0000-0000-000000000002', 'frist'),
  -- Faellig am Zahlungsziel der Rechnung, nicht nach Stunden: die Wiedervorlage.
  ('66000000-0000-0000-0000-000000000044', '65000000-0000-0000-0000-000000000005',
   4, 'freigabe', 'Zahlungseingang', 'rolle', 720, '90000000-0000-0000-0000-000000000002', 'zahlungsziel');

insert into prozessknoten (id, definition_id, eltern_id, reihenfolge, knotentyp, stufe_id) values
  ('67000000-0000-0000-0000-000000000051', '65000000-0000-0000-0000-000000000005', null, 0, 'nacheinander', null),
  ('67000000-0000-0000-0000-000000000052', '65000000-0000-0000-0000-000000000005',
   '67000000-0000-0000-0000-000000000051', 0, 'stufe', '66000000-0000-0000-0000-000000000041'),
  ('67000000-0000-0000-0000-000000000053', '65000000-0000-0000-0000-000000000005',
   '67000000-0000-0000-0000-000000000051', 1, 'stufe', '66000000-0000-0000-0000-000000000042'),
  ('67000000-0000-0000-0000-000000000054', '65000000-0000-0000-0000-000000000005',
   '67000000-0000-0000-0000-000000000051', 2, 'stufe', '66000000-0000-0000-0000-000000000043'),
  ('67000000-0000-0000-0000-000000000055', '65000000-0000-0000-0000-000000000005',
   '67000000-0000-0000-0000-000000000051', 3, 'stufe', '66000000-0000-0000-0000-000000000044');

insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values
  ('66000000-0000-0000-0000-000000000041', '60000000-0000-0000-0000-000000000001', 0),
  ('66000000-0000-0000-0000-000000000041', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000042', '60000000-0000-0000-0000-000000000010', 0),
  ('66000000-0000-0000-0000-000000000042', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000043', '60000000-0000-0000-0000-000000000011', 0),
  ('66000000-0000-0000-0000-000000000044', '60000000-0000-0000-0000-000000000012', 0),
  ('66000000-0000-0000-0000-000000000044', '60000000-0000-0000-0000-000000000013', 1);

-- Die Buchhaltung gibt frei, versendet, bucht den Zahlungseingang und mahnt.
insert into stempel_recht (stempeltyp_id, rolle_id) values
  ('60000000-0000-0000-0000-000000000010', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000011', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000012', '90000000-0000-0000-0000-000000000002'),
  ('60000000-0000-0000-0000-000000000013', '90000000-0000-0000-0000-000000000002');

-- ---------------------------------------------------------------------------
-- Dauerakte (ADR 0011, Migration 20261226100000): eine Belegart, die liegt.
--
-- Ein einstufiger Hausstandard: Stufe "Ablegen", Stempel "Abgelegt". Der
-- Stempel ist die letzte Stufe, die Engine archiviert danach wie nach jeder
-- letzten Freigabe -- kein Sonderfall im Code. Keine Faelligkeit, keine
-- Eskalation: Eine Dauerakte verliert kein Skonto. Klaerung und Ablehnung
-- bleiben moeglich (Ablehnung = "das ist keine Dauerakte").
-- ---------------------------------------------------------------------------
insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe) values
  ('60000000-0000-0000-0000-000000000014', '10000000-0000-0000-0000-000000000001',
   'Abgelegt', 'ABGEL', 'freigabe', '#5A6270');

insert into prozessdefinition (id, mandant_id, belegart, version, status, aktiv_ab) values
  ('65000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001',
   'dauerakte', 1, 'aktiv', now());

insert into prozessstufe (id, definition_id, reihenfolge, stufentyp, bezeichnung,
                          zustaendigkeit_typ, sla_stunden, zustaendigkeit_ref) values
  ('66000000-0000-0000-0000-000000000051', '65000000-0000-0000-0000-000000000006',
   1, 'freigabe', 'Ablegen', 'objektverantwortlich', null, null);

insert into prozessknoten (id, definition_id, eltern_id, reihenfolge, knotentyp, stufe_id) values
  ('67000000-0000-0000-0000-000000000061', '65000000-0000-0000-0000-000000000006', null, 0, 'nacheinander', null),
  ('67000000-0000-0000-0000-000000000062', '65000000-0000-0000-0000-000000000006',
   '67000000-0000-0000-0000-000000000061', 0, 'stufe', '66000000-0000-0000-0000-000000000051');

insert into prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung) values
  ('66000000-0000-0000-0000-000000000051', '60000000-0000-0000-0000-000000000014', 0),
  ('66000000-0000-0000-0000-000000000051', '60000000-0000-0000-0000-000000000002', 1),
  ('66000000-0000-0000-0000-000000000051', '60000000-0000-0000-0000-000000000005', 2);

-- Die Objektbearbeitung legt ab (Admin bekommt unten jeden Stempel).
insert into stempel_recht (stempeltyp_id, rolle_id) values
  ('60000000-0000-0000-0000-000000000014', '90000000-0000-0000-0000-000000000001');

-- Belegmerkmale: die ersten Zeilen seit der ersten Migration (Konzept 4).
-- "Dauerakte" am Beleg anderer Art heisst: gehoert zusaetzlich in die Akte.
insert into belegmerkmal (id, mandant_id, name) values
  ('39000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Dauerakte'),
  ('39000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'umlagefaehig'),
  ('39000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000002', 'Dauerakte'),
  ('39000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000002', 'umlagefaehig');

-- ---------------------------------------------------------------------------
-- Admin: ein Benutzer mit allen Rechten, fuer die Einrichtung und zum Testen.
--
-- Beim Bedienen gewuenscht: Clara hatte keine Rolle, Anna nur die
-- Objektbearbeitung -- wer die Vorschau als eine von beiden oeffnet, kann
-- keine Stammdaten anlegen und haelt das fuer einen Fehler. Die Rolle
-- "Administration" traegt jedes Recht, das es gibt, und jeden Stempel des
-- Hauses. Im Betrieb ist das die Rolle der Systemverwaltung; wer sie
-- vergibt, vergibt alles (benutzer_verwalten ist das Recht, aus dem die
-- anderen folgen).
-- ---------------------------------------------------------------------------

insert into benutzer (id, mandant_id, name, email) values
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001',
   'Admin', 'admin@example.invalid');

insert into rolle (id, mandant_id, name, kurzcode, beschreibung) values
  ('90000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
   'Administration', 'ADM', 'Systemverwaltung: alle Rechte, alle Stempel. Fuer Einrichtung und Test.');

insert into rolle_recht (rolle_id, aktion, belegart, ordnungsgruppe_id)
select '90000000-0000-0000-0000-000000000004', a, null, null
  from unnest(array['ansehen','bearbeiten','kontieren','stempeln','exportieren',
                    'freigeben_einsicht','prozess_konfigurieren','delegieren',
                    'stammdaten_pflegen','benutzer_verwalten','notfallzugriff']) as a;

insert into stempel_recht (stempeltyp_id, rolle_id)
select id, '90000000-0000-0000-0000-000000000004'
  from stempeltyp where mandant_id = '10000000-0000-0000-0000-000000000001';

insert into benutzer_rolle_objekt (benutzer_id, rolle_id, objekt_id) values
  ('20000000-0000-0000-0000-000000000006', '90000000-0000-0000-0000-000000000004', null);

-- Der Eingangsstempel (Migration 20261002100000): entscheidung 'eingang',
-- an keiner Stufe, gesetzt beim Abschluss des Posteingangs mit
-- Paginiernummer, Mitarbeiter und Datum.
insert into stempeltyp (id, mandant_id, name, kurzcode, entscheidung, farbe, gestaltung) values
  ('60000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000001',
   'Posteingang', 'EING', 'eingang', '#5A6270',
   '{"felder":["text","paginiernummer","mitarbeiter","datum"],"form":"rechteck","rahmen":"durchgezogen","drehung":0,"schrift":"normal","linie":2,"schriftfarbe":null}'::jsonb);
