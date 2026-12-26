-- Anbindung an Hausverwaltungssysteme: eigene Anwendung mit Adapter je
-- System, kein Modul (ADR 0012).
--
-- Remas und RealesOS fuehren Objekte, Einheiten, Personen, Firmen und
-- Vorgaenge; das DMS **spiegelt** sie und schreibt nie zurueck. Die
-- Adapterspalten `externe_id`, `sync_quelle` und `sync_stand` standen seit der
-- ersten Migration an `objekt` und zur Haelfte an `kreditor` und `person` --
-- hier kommen sie an alle Tabellen, die ein Wirt fuellt, mit einem Schluessel,
-- der jeden Durchgang idempotent macht: (Mandant, Quelle, externe Kennung).
--
-- Entschieden (ADR 0012, 26.12.2026):
--   * **Ein Wirt je Mandant** (E-1): Die Tabelle `anbindung` erlaubt je
--     Mandant genau eine aktive Quelle. Dasselbe Objekt aus zwei Systemen
--     zusammenzufuehren ist damit kein Fall.
--   * **Immer der Wirt, nie das System dahinter** (E-2): Remas importiert
--     aus OfficeWare per Datei; das DMS liest Remas, weil der Wirt die Daten
--     zusammengefuehrt hat und die Kennungen vergibt, an denen Vorgaenge
--     haengen.
--   * **Kein Geheimnis in der Datenbank.** `anbindung.schluessel_variable`
--     traegt den *Namen* einer Umgebungsvariablen, dieselbe Bauart wie
--     `eingangsquelle.einstellungen.passwort_variable`.
--   * **Gespiegelt wird nie geloescht.** Was der Wirt loescht, wird im DMS
--     inaktiv -- der Beleg ueberlebt das Objekt, die Mietersicht haengt an
--     Zeitraeumen, die bleiben muessen. Deshalb hier keine
--     `on delete cascade` und kein Loeschweg.
--   * **Jeder Lauf vermerkt sich** in `anbindung_lauf` (append-only, nur ueber
--     die Funktion): Zeitpunkt, Zaehlwerte je Tabelle, Ausgang, Fehlerklasse
--     -- keine Personendaten, auch nicht der Name eines Objekts.
--
-- Abweichung vom ADR bei der Umsetzung: Der Durchgang laeuft **unter den
-- Rechten des Einrichters** (`angelegt_von`), wie eine Eingangsquelle, nicht
-- als security definer mit eigenem Mandantenfilter. So bleibt jede
-- Schreibpolicy wirksam (Stammdaten mit `stammdaten_pflegen`, Benutzer mit
-- `benutzer_verwalten`), und ein gesperrter Einrichter haelt die Anbindung
-- sichtbar an. Security definer sind nur die drei kleinen Funktionen fuer den
-- Worker, der ohne Benutzer nachsieht, was faellig ist.

-- ---------------------------------------------------------------------------
-- 1. Spiegelspalten
-- ---------------------------------------------------------------------------

alter table dms.kreditor
  add column sync_quelle text,
  add column sync_stand  timestamptz;

alter table dms.person
  add column sync_quelle text,
  add column sync_stand  timestamptz;

alter table dms.einheit
  add column externe_id  text,
  add column sync_quelle text,
  add column sync_stand  timestamptz;

alter table dms.person_bezug
  add column externe_id  text,
  add column sync_quelle text,
  add column sync_stand  timestamptz;

alter table dms.objekt_zustaendigkeit
  add column externe_id  text,
  add column sync_quelle text,
  add column sync_stand  timestamptz;

alter table dms.vorgang
  add column externe_id  text,
  add column sync_quelle text,
  add column sync_stand  timestamptz;

-- `anbieter`/`externe_kennung` bezeichnen den Anmeldeanbieter und bleiben;
-- `sync_quelle`/`externe_id` sagen, aus welchem Wirt der Datensatz stammt.
alter table dms.benutzer
  add column externe_id  text,
  add column sync_quelle text,
  add column sync_stand  timestamptz;

comment on column dms.benutzer.externe_id is
  'Kennung im Wirt (profiles.user_id). Zusammen mit sync_quelle der Spiegelschluessel; anbieter/externe_kennung sind davon unabhaengig die Anmeldeidentitaet.';

-- Eine Quelle ohne Kennung waere ein Spiegel, den kein Lauf wiederfindet.
alter table dms.objekt               add constraint objekt_spiegel_check               check (sync_quelle is null or externe_id is not null);
alter table dms.kreditor             add constraint kreditor_spiegel_check             check (sync_quelle is null or externe_id is not null);
alter table dms.person               add constraint person_spiegel_check               check (sync_quelle is null or externe_id is not null);
alter table dms.einheit              add constraint einheit_spiegel_check              check (sync_quelle is null or externe_id is not null);
alter table dms.person_bezug         add constraint person_bezug_spiegel_check         check (sync_quelle is null or externe_id is not null);
alter table dms.objekt_zustaendigkeit add constraint objekt_zustaendigkeit_spiegel_check check (sync_quelle is null or externe_id is not null);
alter table dms.vorgang              add constraint vorgang_spiegel_check              check (sync_quelle is null or externe_id is not null);
alter table dms.benutzer             add constraint benutzer_spiegel_check             check (sync_quelle is null or externe_id is not null);

-- Der Spiegelschluessel. Partiell, weil von Hand angelegte Zeilen keinen
-- haben; eindeutig, damit ein zweiter Lauf dieselbe Zeile trifft statt eine
-- zweite anzulegen. Wo es einen Mandanten an der Zeile gibt, gehoert er in
-- den Schluessel; Einheit, Bezug und Zustaendigkeit haengen ueber das Objekt
-- am Mandanten, und die Kennungen der Wirte sind UUIDs.
create unique index objekt_spiegel_idx on dms.objekt (mandant_id, sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index kreditor_spiegel_idx on dms.kreditor (mandant_id, sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index person_spiegel_idx on dms.person (mandant_id, sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index benutzer_spiegel_idx on dms.benutzer (mandant_id, sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index vorgang_spiegel_idx on dms.vorgang (mandant_id, sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index einheit_spiegel_idx on dms.einheit (sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index person_bezug_spiegel_idx on dms.person_bezug (sync_quelle, externe_id)
  where sync_quelle is not null;
create unique index objekt_zustaendigkeit_spiegel_idx on dms.objekt_zustaendigkeit (sync_quelle, externe_id)
  where sync_quelle is not null;

-- Vorgaenge des Wirts: Aufgabe und Projekt kannte die Werteliste nicht.
-- Der Schadensfall heisst hier schon so.
alter table dms.vorgang drop constraint vorgang_art_check;
alter table dms.vorgang add constraint vorgang_art_check
  check (art in ('schadensfall', 'massnahme', 'rechtsstreit', 'mieterwechsel',
                 'beschlussumsetzung', 'aufgabe', 'projekt'));

-- ---------------------------------------------------------------------------
-- 2. Die Anbindung -- ein Stammdatum je Mandant
-- ---------------------------------------------------------------------------

create table dms.anbindung (
  id                   uuid primary key default gen_random_uuid(),
  mandant_id           uuid not null references dms.mandant(id),

  quelle               text not null check (quelle in ('remas', 'realesos')),
  bezeichnung          text not null,
  -- Adresse des Supabase-Projekts des Wirts, z. B. https://xyz.supabase.co
  adresse              text not null,
  -- Der **Name** der Umgebungsvariablen mit dem Leseschluessel, nie ihr Wert.
  schluessel_variable  text not null,
  -- Der Mandant im Wirt (tenant_id). Ein Leseschluessel sieht dort unter
  -- Umstaenden alle Mandanten; der Adapter filtert auf diesen.
  externer_mandant     text not null,

  takt_sekunden        integer not null default 900 check (takt_sekunden >= 60),
  aktiv                boolean not null default true,

  zuletzt_geprueft     timestamptz,
  zuletzt_erfolg       timestamptz,
  letzter_fehler       text,

  angelegt_am          timestamptz not null default now(),
  angelegt_von         uuid not null references dms.benutzer(id),

  unique (mandant_id, bezeichnung)
);

comment on table dms.anbindung is
  'Verbindung eines Mandanten zu seinem Hausverwaltungssystem (ADR 0012). Je Mandant hoechstens eine aktive (E-1). Traegt den Namen der Schluesselvariablen, nie den Schluessel.';

-- E-1: ein Wirt je Mandant.
create unique index anbindung_ein_wirt_je_mandant on dms.anbindung (mandant_id) where aktiv;

-- Und ein Mandant je Wirt: Zwei DMS-Mandanten auf demselben Remas-Mandanten
-- fuehrten zu Spiegelzeilen mit gleicher externer Kennung in zwei Haeusern --
-- der zweite kollidierte dauerhaft am Spiegelindex der Einheiten (ohne
-- Mandant im Schluessel) und erfuehre so, dass ein anderes Haus die Kennung
-- fuehrt. Ein Remas-Mandant *ist* ein Haus.
create unique index anbindung_ein_mandant_je_wirt
  on dms.anbindung (quelle, adresse, externer_mandant) where aktiv;

create index anbindung_faellig_idx on dms.anbindung (zuletzt_geprueft) where aktiv;

alter table dms.anbindung enable row level security;

-- Lesen im Mandanten; schreiben, wer Stammdaten pflegt. Beide getrennt,
-- wie bei jedem Stammdatum seit 20260903100000.
create policy anbindung_lesen on dms.anbindung
  for select using (mandant_id = (select dms.mein_mandant()));

create policy anbindung_anlegen on dms.anbindung
  for insert with check (
    (select dms.darf_stammdaten()) and mandant_id = (select dms.mein_mandant())
  );

create policy anbindung_aendern on dms.anbindung
  for update using (
    (select dms.darf_stammdaten()) and mandant_id = (select dms.mein_mandant())
  );

grant select, insert, update on dms.anbindung to dms_app;

-- ---------------------------------------------------------------------------
-- 3. Das Laufprotokoll -- append-only, nur ueber die Funktion
-- ---------------------------------------------------------------------------

create table dms.anbindung_lauf (
  id            uuid primary key default gen_random_uuid(),
  anbindung_id  uuid not null references dms.anbindung(id),
  mandant_id    uuid not null references dms.mandant(id),
  begonnen_am   timestamptz not null,
  beendet_am    timestamptz not null default now(),
  -- getragen: alles gespiegelt. befunde: gespiegelt, aber mit Luecken
  -- (uebersprungene Zeilen, fehlendes Recht). abgebrochen: nichts geschrieben.
  ausgang       text not null check (ausgang in ('getragen', 'befunde', 'abgebrochen')),
  -- je Tabelle { neu, geaendert, inaktiv, uebersprungen } -- Zahlen, keine Namen
  zaehlwerte    jsonb not null default '{}'::jsonb,
  -- Fehlerklasse oder Befundsatz ohne Personendaten
  fehler        text
);

comment on table dms.anbindung_lauf is
  'Protokoll der Spiegellaeufe: Zeitpunkt, Ausgang, Zaehlwerte, Fehlerklasse. Append-only; geschrieben nur ueber dms.anbindung_lauf_vermerken. Keine Personendaten.';

create index anbindung_lauf_anbindung_idx on dms.anbindung_lauf (anbindung_id, beendet_am desc);

alter table dms.anbindung_lauf enable row level security;

create policy anbindung_lauf_lesen on dms.anbindung_lauf
  for select using (mandant_id = (select dms.mein_mandant()));

grant select on dms.anbindung_lauf to dms_app;

-- Ein Protokoll, das sich aendern laesst, ist keines.
create or replace function dms.anbindung_lauf_unveraenderlich()
returns trigger
language plpgsql
as $$
begin
  raise exception 'anbindung_lauf ist append-only';
end;
$$;

create trigger anbindung_lauf_unveraenderlich
  before update or delete on dms.anbindung_lauf
  for each row execute function dms.anbindung_lauf_unveraenderlich();

-- ---------------------------------------------------------------------------
-- 4. Fuer den Worker
-- ---------------------------------------------------------------------------

-- Was faellig ist. `security definer`, weil der Worker ohne Benutzer nachsieht
-- -- dieselbe Bauart und dieselbe Enge wie `eingangsquellen_faellig`: nur
-- aktive, nur abgelaufener Takt, dazu ob der Traeger noch darf.
--
-- Und enger: Die Funktion liefert **nur ohne Benutzer** etwas (Worker,
-- `alsAnmeldung`). Unter einer Benutzersitzung ist sie leer -- sonst saehe
-- jede Sitzung Adresse, Mandant im Wirt und Variablenname aller Haeuser.
create or replace function dms.anbindungen_faellig(p_grenze integer default 20)
returns table (
  anbindung_id        uuid,
  mandant_id          uuid,
  quelle              text,
  adresse             text,
  schluessel_variable text,
  externer_mandant    text,
  traeger_id          uuid,
  traeger_aktiv       boolean
)
language sql
stable
security definer
set search_path = dms, public
as $$
  select a.id, a.mandant_id, a.quelle, a.adresse, a.schluessel_variable,
         a.externer_mandant, a.angelegt_von, coalesce(b.aktiv, false)
    from anbindung a
    left join benutzer b on b.id = a.angelegt_von
   where coalesce(current_setting('app.benutzer_id', true), '') = ''
     and a.aktiv
     and (a.zuletzt_geprueft is null
          or a.zuletzt_geprueft < now() - make_interval(secs => a.takt_sekunden))
   order by a.zuletzt_geprueft nulls first
   limit p_grenze;
$$;

grant execute on function dms.anbindungen_faellig(integer) to dms_app;

-- Einen Lauf festhalten -- unter dem Traeger, in derselben Transaktion wie
-- der Spiegel. Die Funktion prueft, dass die Anbindung zum Mandanten des
-- Aufrufers gehoert; einen fremden Lauf kann so niemand vortaeuschen.
create or replace function dms.anbindung_lauf_vermerken(
  p_anbindung_id uuid,
  p_begonnen_am  timestamptz,
  p_ausgang      text,
  p_zaehlwerte   jsonb,
  p_fehler       text default null
)
returns uuid
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  v_mandant uuid;
  v_id      uuid;
begin
  select a.mandant_id into v_mandant from anbindung a where a.id = p_anbindung_id;
  if v_mandant is null or v_mandant is distinct from dms.mein_mandant() then
    raise exception 'Anbindung nicht gefunden oder nicht im eigenen Mandanten';
  end if;

  insert into anbindung_lauf (anbindung_id, mandant_id, begonnen_am, ausgang, zaehlwerte, fehler)
  values (p_anbindung_id, v_mandant, p_begonnen_am, p_ausgang,
          coalesce(p_zaehlwerte, '{}'::jsonb), left(p_fehler, 500))
  returning id into v_id;

  update anbindung
     set zuletzt_geprueft = now(),
         zuletzt_erfolg   = case when p_ausgang <> 'abgebrochen' then now() else zuletzt_erfolg end,
         -- Nur ein Abbruch ist ein Fehler an der Anbindung. Befunde eines
         -- getragenen Laufs (etwa: Benutzer absichtlich von Hand gefuehrt)
         -- stehen im Lauf, nicht rot an der Anbindung.
         letzter_fehler   = case when p_ausgang = 'abgebrochen' then left(p_fehler, 500) else null end
   where id = p_anbindung_id;

  return v_id;
end;
$$;

grant execute on function dms.anbindung_lauf_vermerken(uuid, timestamptz, text, jsonb, text) to dms_app;

-- Stillstand vermerken, wenn der Traeger gesperrt ist: Unter ihm gibt es
-- keinen Mandanten mehr (`mein_mandant` liefert null), also keinen Weg ueber
-- `anbindung_lauf_vermerken`. Diese Funktion schreibt nur die Spalten, die
-- "es wurde nachgesehen" und den Grund sagen.
--
-- Sie schreibt **nur**, wenn der Zustand, den sie behauptet, vorliegt:
-- Traeger gesperrt -- oder der Aufrufer ist im Mandanten der Anbindung.
-- Offen fuer jeden `dms_app`-Aufrufer (Reviewer) koennte eine fremde Sitzung
-- im Minutentakt `zuletzt_geprueft` setzen, und die Anbindung wuerde nie
-- faellig -- ein stiller Stillstand mit frei gewaehltem rotem Text.
create or replace function dms.anbindung_stillstand_vermerken(
  p_anbindung_id uuid,
  p_fehler       text
)
returns boolean
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  betroffen integer;
begin
  update anbindung a
     set zuletzt_geprueft = now(),
         letzter_fehler   = left(p_fehler, 500)
    from benutzer b
   where a.id = p_anbindung_id
     and b.id = a.angelegt_von
     and (not b.aktiv or a.mandant_id = dms.mein_mandant());
  get diagnostics betroffen = row_count;
  return betroffen > 0;
end;
$$;

grant execute on function dms.anbindung_stillstand_vermerken(uuid, text) to dms_app;
