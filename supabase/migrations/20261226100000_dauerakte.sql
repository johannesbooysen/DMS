-- Dauerakte als Belegart mit Ablegestufe -- nicht als Merkmal, nicht als
-- Modul (ADR 0011).
--
-- Ein Beleg wird bearbeitet, eine Dauerakte liegt: Teilungserklaerung,
-- Verwaltervertrag, Versicherungsschein, Energieausweis, Mietvertrag. Niemand
-- prueft sie sachlich oder kontiert sie; sie gilt, bis sie ersetzt wird, und
-- ihre Aufbewahrung beginnt erst dann. Vorher blieb so ein Dokument als
-- `sonstiges` ohne Ablauf fuer immer `laufend`, oder es lief als Rechnung mit
-- roter Ampel durch die sachliche Pruefung -- und bekam in jedem Fall eine
-- Frist ab Jahresende des Eingangs, die fuer eine Urkunde von 1987 nichts
-- bedeutet.
--
-- Entschieden (ADR 0011, 15.11.2026):
--   * Belegart `dauerakte`, Ablage "Dauerakten" (DA, nie Standard), eigene
--     Faktentabelle `dauerakte_fakten` neben `rechnung_fakten` und
--     `schriftverkehr_fakten`.
--   * Ein **einstufiger** Hausstandard "Dauerakte ablegen": Stufe *Ablegen*,
--     Stempel *Abgelegt* (Freigabe). Der Stempel ist die letzte Stufe, die
--     Engine archiviert danach wie nach jeder letzten Freigabe -- kein neuer
--     Codepfad. Ein Mensch stempelt, weil die Erkennung eine
--     Teilungserklaerung keinem Objekt zuordnen kann und eine falsch abgelegte
--     Akte fuer immer verloren ist. Keine Faelligkeit, keine Eskalation: Eine
--     Dauerakte verliert kein Skonto.
--   * Die Frist rechnet ab Jahresende von `gueltig_bis`, nicht des Eingangs.
--     Ohne Ende ist **auch die Frist null** -- "bis auf Weiteres" ist eine
--     ehrliche Antwort, ein erfundenes Datum nicht. `archiv_eintrag.
--     aufbewahrung_bis` wird dafuer nullable; `loeschfaellig` und
--     `loeschung_faellig` vergleichen mit `<` und finden eine offene Frist
--     damit nie.
--   * Die Objektsperre braucht ein Datum: Eine Dauerakte wird fuer die
--     Vorgabefrist ab Archivierung gesperrt und beim Setzen von `gueltig_bis`
--     **verlaengert**, nie verkuerzt -- genau die Richtung, die S3 im
--     Compliance-Modus zulaesst.
--   * Die eine Ausnahme der Archivtrigger: `gueltig_bis` darf **einmal** von
--     null auf ein Datum, nachdem der Beleg archiviert ist -- denn genau das
--     passiert, wenn der Nachfolger kommt. Der Trigger prueft die Tatsache
--     (war null, sonst nichts geaendert), keine Fahne.
--   * Das Belegmerkmal "Dauerakte" bleibt dem vorbehalten, was das Konzept
--     (Paragraf 4) meinte: ein Beleg anderer Art, der zusaetzlich in die Akte
--     gehoert (die Rechnung der Heizung). Die Tabellen `belegmerkmal` und
--     `dokument_merkmal` stehen seit der ersten Migration ohne Seed und ohne
--     Aufruf; hier bekommen sie ihre ersten Zeilen.
--
-- Abweichung vom ADR: Die Pflichtfeld-Tabelle bleibt den Rechnungsfeldern
-- vorbehalten. "Titel und Objekt sind Pflicht" steht im Code
-- (`nachtragNoetig`), weil `pflichtfeld.feldname` Extraktionsfelder nennt
-- und ein Titel keines ist.

-- ---------------------------------------------------------------------------
-- Teil 1: Die siebte Belegart
-- ---------------------------------------------------------------------------
alter table dms.dokument drop constraint dokument_belegart_check;
alter table dms.dokument add constraint dokument_belegart_check
  check (belegart in ('rechnung', 'gutschrift', 'mahnung', 'kundenrechnung',
                      'schriftverkehr', 'dauerakte', 'sonstiges'));

-- ---------------------------------------------------------------------------
-- Teil 2: Die Fakten einer Dauerakte
-- ---------------------------------------------------------------------------
create table dms.dauerakte_fakten (
  dokument_id                 uuid primary key references dms.dokument(id) on delete cascade,
  -- "Teilungserklaerung vom 12.03.1987" -- der Name, unter dem die Akte
  -- gefunden wird. Ohne Titel ist eine Dauerakte ein namenloses PDF.
  titel                       text not null,
  gueltig_von                 date,
  -- null = gilt bis auf Weiteres. Wird gesetzt, wenn der Nachfolger kommt
  -- oder der Vertrag endet -- und damit beginnt die Aufbewahrung.
  gueltig_bis                 date,
  -- Versicherer, Wartungsfirma; null bei Urkunden.
  vertragspartner_kreditor_id uuid references dms.kreditor(id),
  -- Garantieurkunde der Heizung: Die Dauerakte ist das Dokument eines
  -- Bauteils, nicht umgekehrt (`bauteil.dokument_id` gibt es daneben).
  bauteil_id                  uuid references dms.bauteil(id),
  check (gueltig_von is null or gueltig_bis is null or gueltig_bis >= gueltig_von)
);

create index dauerakte_fakten_gueltig_bis_idx on dms.dauerakte_fakten (gueltig_bis)
  where gueltig_bis is not null;
create index dauerakte_fakten_vertragspartner_idx on dms.dauerakte_fakten (vertragspartner_kreditor_id)
  where vertragspartner_kreditor_id is not null;
create index dauerakte_fakten_bauteil_idx on dms.dauerakte_fakten (bauteil_id)
  where bauteil_id is not null;

comment on table dms.dauerakte_fakten is
  'Fachliche Daten einer Dauerakte -- die dritte Faktentabelle neben '
  'rechnung_fakten und schriftverkehr_fakten (ADR 0011). 1:1 zum Dokument. '
  'Objekt, Einheit und Person stehen am Dokument, die Kategorie ist die '
  'Ordnungsgruppe, der Vorgaenger haengt ueber dokument_beziehung (ersetzt).';
comment on column dms.dauerakte_fakten.gueltig_bis is
  'null = gilt bis auf Weiteres; dann ist auch die Aufbewahrungsfrist null. '
  'Darf nach der Archivierung einmal von null auf ein Datum -- die einzige '
  'Aenderung an einer archivierten Akte.';

alter table dms.dauerakte_fakten enable row level security;

-- Dieselbe Policy wie bei den anderen Faktentabellen: Sichtbarkeit erbt sich
-- vom Dokument, und das `exists` laeuft selbst unter dessen RLS -- Objekt
-- **und** Ablage.
create policy dauerakte_fakten_sicht on dms.dauerakte_fakten for all
  using (exists (select 1 from dms.dokument d where d.id = dokument_id))
  with check (exists (select 1 from dms.dokument d where d.id = dokument_id));

grant select, insert, update, delete on dms.dauerakte_fakten to dms_app;

-- Nach der Archivierung fest -- mit der einen Ausnahme.
create or replace function dms.dauerakte_fakten_schutz()
returns trigger
language plpgsql
set search_path = dms, public
as $$
declare
  betroffen uuid;
begin
  betroffen := case tg_op when 'DELETE' then old.dokument_id else new.dokument_id end;

  if exists (select 1 from archiv_eintrag a where a.dokument_id = betroffen) then
    -- Beim faelligen Loeschen gehen die Satelliten mit (wie ueberall).
    if tg_op = 'DELETE' and dms.loeschung_faellig(betroffen) then
      return old;
    end if;

    -- Die Ausnahme: das Ende der Gueltigkeit, einmal, von null auf ein Datum,
    -- und sonst nichts. Eine Tatsache, keine Fahne -- und drei Tatsachen
    -- zugleich: (1) nur dieses Feld, (2) das Ende liegt nicht vor der
    -- Archivierung (ein rueckdatiertes Ende waere eine Frist in der
    -- Vergangenheit und damit sofortige Loeschbarkeit -- wer ein altes Ende
    -- kennt, traegt es vor dem Ablegen ein), (3) der Setzende darf in der
    -- Ablage bearbeiten. Die Sichtpolicy allein genuegt nicht: Wer eine Akte
    -- nur sieht, bestimmt nicht, wann sie geloescht werden darf.
    if tg_op = 'UPDATE'
       and old.gueltig_bis is null
       and new.gueltig_bis is not null
       and (new.dokument_id, new.titel, new.gueltig_von,
            new.vertragspartner_kreditor_id, new.bauteil_id)
           is not distinct from
           (old.dokument_id, old.titel, old.gueltig_von,
            old.vertragspartner_kreditor_id, old.bauteil_id)
       and new.gueltig_bis >= (select (a.archiviert_am at time zone 'Europe/Berlin')::date
                                 from archiv_eintrag a where a.dokument_id = new.dokument_id)
       and exists (select 1 from dokument d
                    where d.id = new.dokument_id
                      and dms.darf_in_ablage('bearbeiten', d.ablage_id, d.objekt_id,
                                             d.belegart, d.ordnungsgruppe_id)) then
      return new;
    end if;

    raise exception
      'Die Akte ist archiviert und damit fest. Nur das Ende der Gueltigkeit '
      'laesst sich einmal setzen -- nicht vor der Archivierung, und nur von '
      'jemandem, der in der Ablage bearbeiten darf; alles andere geht ueber '
      'Storno und Neuerfassung (ADR 0011).';
  end if;

  return case tg_op when 'DELETE' then old else new end;
end;
$$;

create trigger dauerakte_fakten_archiv_schutz
  before insert or update or delete on dms.dauerakte_fakten
  for each row execute function dms.dauerakte_fakten_schutz();

-- ---------------------------------------------------------------------------
-- Teil 3: Die Frist einer Dauerakte beginnt mit dem Ende ihrer Gueltigkeit
-- ---------------------------------------------------------------------------
create or replace function dms.aufbewahrung_bis(p_dokument_id uuid)
returns table (bis date, grund text)
language sql
stable
set search_path = dms, public
as $$
  select case
           when d.belegart = 'dauerakte' and da.gueltig_bis is null then null::date
           when d.belegart = 'dauerakte'
             then make_date(extract(year from da.gueltig_bis)::integer + coalesce(af.jahre, 10), 12, 31)
           else make_date(
                  coalesce(f.wirtschaftsjahr, extract(year from d.eingang_am)::integer)
                    + coalesce(af.jahre, 10),
                  12, 31)
         end,
         case
           when d.belegart = 'dauerakte' and da.gueltig_bis is null
             then 'Dauerakte: gilt bis auf Weiteres -- die Frist beginnt mit dem Ende der Gueltigkeit (ADR 0011)'
           when d.belegart = 'dauerakte'
             then coalesce(af.grund, 'Dauerakte: zehn Jahre ab Jahresende des Gueltigkeitsendes (ADR 0011, Paragraf 147 AO)')
           else coalesce(af.grund, 'Vorgabefrist zehn Jahre (Paragraf 147 AO)')
         end
    from dokument d
    left join rechnung_fakten f on f.dokument_id = d.id
    left join dauerakte_fakten da on da.dokument_id = d.id
    left join aufbewahrungsfrist af on af.mandant_id = d.mandant_id
                                   and af.belegart = d.belegart
                                   and af.aktiv
   where d.id = p_dokument_id;
$$;

comment on function dms.aufbewahrung_bis(uuid) is
  'Ohne hinterlegte Frist gilt zehn Jahre -- die laengere. Eine Dauerakte '
  'ohne Ende der Gueltigkeit hat keine Frist (null): bis auf Weiteres ist '
  'eine ehrliche Antwort, ein erfundenes Datum nicht (ADR 0011).';

-- Die Frist darf offen sein. Alles, was loescht oder sperrt, liest sie als
-- Datum und vergleicht mit `<` -- null faellt dabei durch, und das ist richtig.
alter table dms.archiv_eintrag alter column aufbewahrung_bis drop not null;
comment on column dms.archiv_eintrag.aufbewahrung_bis is
  'Ende der Aufbewahrung, ab Jahresende. null nur bei Dauerakten ohne Ende '
  'der Gueltigkeit: offen, nie abgelaufen. Wird einmal von null auf ein Datum '
  'gesetzt, wenn dauerakte_fakten.gueltig_bis gesetzt wird -- vom Trigger, '
  'nie von der Anwendung (ADR 0011).';

-- Dieselbe Spalte noch einmal, an der Einschraenkung: dms.verarbeitung_
-- einschraenken schreibt die Frist als loeschbar_ab. Ein Loeschanspruch
-- (Art. 17 DSGVO) an einem Mietvertrag ohne Ende -- genau der Beleg, an
-- dem so ein Anspruch kommt -- braeche sonst an der not-null-Bedingung.
-- null heisst: wird nachgeholt, sobald die Frist steht; loeschkandidaten
-- vergleicht mit < und findet eine offene Frist nie.
alter table dms.einschraenkung alter column loeschbar_ab drop not null;
comment on column dms.einschraenkung.loeschbar_ab is
  'Ab wann geloescht werden darf (Ende der Aufbewahrung). null nur bei einer '
  'Dauerakte ohne Ende der Gueltigkeit: Der Anspruch ist eingetragen und '
  'wartet; die Frist kommt mit dem Ende (ADR 0011).';

-- Wenn das Ende der Gueltigkeit bekannt wird, bekommen Archiveintrag und
-- offene Einschraenkung ihre Frist. Ausgeloest von der Faktentabelle, nie
-- von der Anwendung; als Eigentuemer, weil dms_app auf archiv_eintrag nicht
-- schreibt.
create or replace function dms.dauerakte_frist_nachziehen()
returns trigger
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  frist record;
begin
  if new.gueltig_bis is not null
     and (tg_op = 'INSERT' or old.gueltig_bis is distinct from new.gueltig_bis) then
    select * into frist from dms.aufbewahrung_bis(new.dokument_id);
    update archiv_eintrag
       set aufbewahrung_bis   = frist.bis,
           aufbewahrungsgrund = frist.grund
     where dokument_id = new.dokument_id
       and aufbewahrung_bis is null;
    update einschraenkung
       set loeschbar_ab = frist.bis
     where dokument_id = new.dokument_id
       and loeschbar_ab is null;
  end if;
  return new;
end;
$$;

create trigger dauerakte_fakten_frist
  after insert or update of gueltig_bis on dms.dauerakte_fakten
  for each row execute function dms.dauerakte_frist_nachziehen();

-- ---------------------------------------------------------------------------
-- Teil 4: Der Archiveintrag laesst zwei Dinge zu, die er vorher nicht zuliess
-- ---------------------------------------------------------------------------
-- (a) Die Frist von null auf ein Datum -- einmal, aus Teil 3.
-- (b) Die Objektsperre nach **hinten** -- verlaengern, nie verkuerzen. Der
--     Speicher laesst eine Compliance-Sperre genau in diese Richtung aendern,
--     und fachlich ist es die einzige, die vorkommt.
create or replace function dms.archiv_eintrag_schutz()
returns trigger
language plpgsql
set search_path = dms, public
as $$
begin
  if tg_op = 'DELETE' then
    if not dms.loeschung_faellig(old.dokument_id) then
      raise exception 'Archiveintraege werden nicht geloescht (Konzept 19).';
    end if;
    return old;
  end if;

  if (new.dokument_id, new.archiviert_am, new.hash_sha256, new.verfahrensdoku_version)
     is distinct from
     (old.dokument_id, old.archiviert_am, old.hash_sha256, old.verfahrensdoku_version) then
    raise exception
      'Am Archiveintrag laesst sich nur die Loeschsperre aendern. Die '
      'Aufbewahrungsfrist ist eine Pflicht, keine Einstellung.';
  end if;

  -- Die Frist: fest, sobald sie steht. Von null auf ein Datum ist kein
  -- Aendern, sondern das Ende einer Dauerakte (ADR 0011).
  if (new.aufbewahrung_bis, new.aufbewahrungsgrund)
     is distinct from (old.aufbewahrung_bis, old.aufbewahrungsgrund)
     and (old.aufbewahrung_bis is not null or new.aufbewahrung_bis is null) then
    raise exception
      'Die Aufbewahrungsfrist steht fest. Nur eine offene Frist (Dauerakte '
      'ohne Ende) bekommt einmal ein Datum.';
  end if;

  -- Die Sperre: einmal setzbar, danach nur noch laenger.
  if old.storage_object_lock_bis is not null
     and new.storage_object_lock_bis is distinct from old.storage_object_lock_bis
     and not (new.storage_object_lock_bis > old.storage_object_lock_bis) then
    raise exception
      'Die Objektsperre ist gesetzt und laesst sich nur verlaengern -- der '
      'Speicher nimmt sie auch nicht zurueck (Compliance-Modus).';
  end if;

  if old.storage_fassung is not null
     and new.storage_fassung is distinct from old.storage_fassung then
    raise exception
      'Die gesperrte Fassung steht fest. Eine andere einzutragen hiesse, auf '
      'Bytes zu zeigen, die nicht die archivierten sind.';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Teil 5: Die Objektsperre einer Dauerakte -- Vorgabefrist, dann verlaengern
-- ---------------------------------------------------------------------------
-- Offene Sperren: Ohne Frist (Dauerakte bis auf Weiteres) gilt die
-- Vorgabefrist der Belegart ab Jahresende der Archivierung. Das ist kein
-- erfundenes Ende der Aufbewahrung -- die Frist am Eintrag bleibt null --,
-- sondern das Mindeste, was der Speicher schuetzt, bis mehr bekannt ist.
create or replace function dms.objektsperre_offen(p_grenze integer default 200)
returns table (
  dokument_id      uuid,
  storage_key      text,
  aufbewahrung_bis date
)
language sql
stable
security definer
set search_path = dms, public
as $$
  select a.dokument_id, f.storage_key,
         coalesce(a.aufbewahrung_bis,
                  make_date(extract(year from a.archiviert_am at time zone 'Europe/Berlin')::integer + coalesce(af.jahre, 10), 12, 31))
    from archiv_eintrag a
    join dokument d on d.id = a.dokument_id
    join dokument_datei f
      on f.dokument_id = a.dokument_id
     and f.variante = 'original'
    left join aufbewahrungsfrist af on af.mandant_id = d.mandant_id
                                   and af.belegart = d.belegart
                                   and af.aktiv
   where a.storage_object_lock_bis is null
   order by a.archiviert_am
   limit p_grenze;
$$;

-- Sperren, die hinter der Frist zurueckbleiben: Das Ende der Gueltigkeit
-- wurde bekannt, die Frist steht jetzt spaeter als die Sperre. Dieselbe
-- Warteschlange (der Archiveintrag), dieselbe Reihenfolge (erst Speicher,
-- dann Vermerk), nur die Richtung "laenger".
create or replace function dms.objektsperre_zu_verlaengern(p_grenze integer default 200)
returns table (
  dokument_id      uuid,
  storage_key      text,
  storage_fassung  text,
  aufbewahrung_bis date
)
language sql
stable
security definer
set search_path = dms, public
as $$
  select a.dokument_id, f.storage_key, a.storage_fassung, a.aufbewahrung_bis
    from archiv_eintrag a
    join dokument_datei f
      on f.dokument_id = a.dokument_id
     and f.variante = 'original'
   where a.storage_object_lock_bis is not null
     and a.aufbewahrung_bis is not null
     and a.aufbewahrung_bis > a.storage_object_lock_bis
   order by a.archiviert_am
   limit p_grenze;
$$;

comment on function dms.objektsperre_zu_verlaengern(integer) is
  'Archivierte Belege, deren Frist spaeter endet als ihre Objektsperre -- '
  'Dauerakten, deren Ende der Gueltigkeit nach der Sperre bekannt wurde (ADR '
  '0011). Verlaengern, nie verkuerzen; der Speicher laesst nur das zu.';

create or replace function dms.objektsperre_verlaengern(
  p_dokument_id uuid,
  p_bis         date
)
returns boolean
language plpgsql
security definer
set search_path = dms, public
as $$
begin
  if p_bis is null then
    raise exception 'Eine Objektsperre ohne Datum ist keine.';
  end if;

  update archiv_eintrag
     set storage_object_lock_bis = p_bis
   where dokument_id = p_dokument_id
     and storage_object_lock_bis is not null
     and storage_object_lock_bis < p_bis;

  return found;
end;
$$;

grant execute on function dms.objektsperre_zu_verlaengern(integer) to dms_app;
grant execute on function dms.objektsperre_verlaengern(uuid, date) to dms_app;

-- ---------------------------------------------------------------------------
-- Teil 6: Bestand -- Ablage, Stempel, Hausstandard und Merkmale je Mandant
-- ---------------------------------------------------------------------------
do $$
declare
  m record;
  v_ablage uuid;
  v_rolle_ob uuid; v_rolle_adm uuid;
  v_abgel uuid; v_klaer uuid; v_abl uuid;
  v_def uuid; v_s1 uuid; v_wurzel uuid;
begin
  for m in select id from dms.mandant loop
    -- Ablage "Dauerakten": nie Standard -- was keine Belegart hat, ist keine
    -- Dauerakte.
    select id into v_ablage from dms.ablage where mandant_id = m.id and kurzcode = 'DA';
    if v_ablage is null then
      insert into dms.ablage (mandant_id, name, kurzcode, beschreibung, belegarten, ist_standard, sortierung)
      values (m.id, 'Dauerakten', 'DA',
              'Was liegt statt zu laufen: Teilungserklaerung, Verwaltervertrag, Versicherungsscheine, '
              'Mietvertraege, Energieausweis, Baugenehmigung, Garantieurkunden.',
              array['dauerakte'], false, 30)
      returning id into v_ablage;
    end if;

    -- Stempel: "Abgelegt" neu, Klaerung und Ablehnung des Hauses wiederverwendet.
    select id into v_abgel from dms.stempeltyp where mandant_id = m.id and kurzcode = 'ABGEL';
    if v_abgel is null then
      insert into dms.stempeltyp (mandant_id, name, kurzcode, entscheidung, farbe)
      values (m.id, 'Abgelegt', 'ABGEL', 'freigabe', '#5A6270') returning id into v_abgel;
    end if;
    select id into v_klaer from dms.stempeltyp
     where mandant_id = m.id and entscheidung = 'klaerung' and kurzcode <> 'MAHN' order by name limit 1;
    select id into v_abl from dms.stempeltyp
     where mandant_id = m.id and entscheidung = 'ablehnung' order by name limit 1;

    -- Hausstandard "Dauerakte ablegen": eine Stufe, keine Faelligkeit, keine
    -- Eskalation. Nur, wenn es noch keinen gibt.
    if not exists (select 1 from dms.prozessdefinition
                    where mandant_id = m.id and belegart = 'dauerakte' and ablage_id is null) then
      insert into dms.prozessdefinition (mandant_id, belegart, version, status, aktiv_ab)
      values (m.id, 'dauerakte', 1, 'aktiv', now()) returning id into v_def;

      insert into dms.prozessstufe (definition_id, reihenfolge, stufentyp, bezeichnung,
                                    zustaendigkeit_typ, zustaendigkeit_ref, sla_stunden)
      values (v_def, 1, 'freigabe', 'Ablegen', 'objektverantwortlich', null, null)
      returning id into v_s1;

      insert into dms.prozessknoten (definition_id, eltern_id, reihenfolge, knotentyp)
      values (v_def, null, 0, 'nacheinander') returning id into v_wurzel;
      insert into dms.prozessknoten (definition_id, eltern_id, reihenfolge, knotentyp, stufe_id)
      values (v_def, v_wurzel, 0, 'stufe', v_s1);

      insert into dms.prozessstufe_stempeltyp (stufe_id, stempeltyp_id, sortierung)
      select v_s1, s.id, s.n from (values (v_abgel, 0), (v_klaer, 1), (v_abl, 2)) as s(id, n)
       where s.id is not null;
    end if;

    -- Wer ablegt: die Objektbearbeitung -- und die Administration, die jeden
    -- Stempel des Hauses hat.
    for v_rolle_ob in
      select id from dms.rolle where mandant_id = m.id and kurzcode in ('OB', 'ADM')
    loop
      insert into dms.stempel_recht (stempeltyp_id, rolle_id)
      select v_abgel, v_rolle_ob
       where not exists (select 1 from dms.stempel_recht r
                          where r.stempeltyp_id = v_abgel and r.rolle_id = v_rolle_ob);
    end loop;

    -- Belegmerkmale: die ersten Zeilen seit der ersten Migration.
    insert into dms.belegmerkmal (mandant_id, name)
    values (m.id, 'Dauerakte'), (m.id, 'umlagefaehig')
    on conflict (mandant_id, name) do nothing;
  end loop;
end $$;

comment on table dms.belegmerkmal is
  'Frei erweiterbare Kennzeichen am Beleg (Konzept 4). "Dauerakte" heisst: '
  'Dieser Beleg anderer Art gehoert zusaetzlich in die Dauerakte des Objekts '
  '-- die Rechnung der neuen Heizung, das Abnahmeprotokoll. Die Belegart '
  'dauerakte ist etwas anderes: ein Dokument, das liegt (ADR 0011).';
