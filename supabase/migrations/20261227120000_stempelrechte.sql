-- Stempelrechte: eine Tabelle, geschichtet, von der Datenbank geprueft
-- (ADR 0013, 27.12.2026)
--
-- Bis hierher entschied allein dms.moegliche_stempel ueber stempel_recht je
-- Rolle oder Gruppe, wer stempeln darf. Keine Oberflaeche pflegte die
-- Tabelle, kein Trigger und keine Policy prueften sie -- die Policy auf
-- stempel_ereignis verlangte nur den eigenen Namen und einen sichtbaren
-- Lauf --, und ein Recht galt fuer alle Ablagen, Belegarten,
-- Ordnungsgruppen und Objekte. Das Recht rolle_recht.stempeln wurde
-- nirgends gelesen. Eine geloeschte Zeile war weg, und "durfte er im Maerz"
-- nicht mehr zu beantworten.
--
-- Jetzt:
--   * stempel_recht bekommt optionale Achsen (Ablage, Belegart,
--     Ordnungsgruppe, Objekt; null = alle), Traegerarten rolle | gruppe |
--     objektzustaendig | spezialgebiet und eine Gueltigkeit. Zeilen werden
--     nie geloescht und nie geaendert, nur beendet (Trigger; fuer dms_app
--     gibt es keine Delete-Policy -- der Eigentuemer bleibt der Wartungsweg,
--     wie bei Seed und Presets).
--   * objekt.stempelrechte_eigen: Ein Objekt mit Schalter kennt nur noch
--     seine eigenen Zeilen (Antwort 1 des Hauses). Setzen nur mit
--     benutzer_verwalten.
--   * dms.stempel_pruefung / dms.darf_stempeln: EINE Prueffunktion --
--     Stufe bietet an -> offene Aufgabe -> grobes Recht "stempeln" (traegt
--     den Notfallzugriff) -> Zeilen im Haus oder im Objekt -> Rueckfall auf
--     den Traeger der Aufgabe, wenn keine Zeile den Stempeltyp nennt ->
--     Vier Augen. Gerufen von moegliche_stempel (Knoepfe), stempelSetzen
--     (Satz an den Anwender) und dem neuen Trigger auf stempel_ereignis
--     (Grenze). Systemereignisse (verfallen, uebersprungen) sind ausgenommen:
--     keine Entscheidung eines Menschen.
--   * dms.darf_als(benutzer, ...) ist dms.darf fuer einen benannten
--     Benutzer; dms.darf ruft sie mit dem angemeldeten. Policies haengen an
--     der Signatur von dms.darf, die bleibt.

set search_path = dms, public;

-- ---------------------------------------------------------------------------
-- 1. Achsen, Traegerart, Gueltigkeit
-- ---------------------------------------------------------------------------

alter table stempel_recht
  add column traeger            text,
  add column zustaendigkeit_art text,
  add column ablage_id          uuid references ablage(id) on delete cascade,
  add column belegart           text,
  add column ordnungsgruppe_id  uuid references ordnungsgruppe(id) on delete cascade,
  add column objekt_id          uuid references objekt(id) on delete cascade,
  add column gueltig_von        timestamptz not null default now(),
  add column gueltig_bis        timestamptz,
  add column angelegt_von       uuid references benutzer(id);

-- Bestehende Zeilen galten, seit es sie gibt (erste Migration).
update stempel_recht
   set traeger = case when rolle_id is not null then 'rolle' else 'gruppe' end,
       gueltig_von = '2026-08-28 00:00:00+00';

alter table stempel_recht alter column traeger set not null;
alter table stempel_recht drop constraint stempel_recht_traeger;
alter table stempel_recht add constraint stempel_recht_traeger check (
     (traeger = 'rolle'            and rolle_id is not null and gruppe_id is null and zustaendigkeit_art is null)
  or (traeger = 'gruppe'           and gruppe_id is not null and rolle_id is null and zustaendigkeit_art is null)
  or (traeger = 'objektzustaendig' and rolle_id is null and gruppe_id is null
      and (zustaendigkeit_art is null or zustaendigkeit_art in ('hauptverantwortlich','vertretung')))
  or (traeger = 'spezialgebiet'    and rolle_id is null and gruppe_id is null and zustaendigkeit_art is null)
);
alter table stempel_recht add constraint stempel_recht_belegart check (
  belegart is null or belegart in ('rechnung','gutschrift','mahnung','kundenrechnung','schriftverkehr','dauerakte','sonstiges')
);
alter table stempel_recht add constraint stempel_recht_zeitraum check (
  gueltig_bis is null or gueltig_bis >= gueltig_von
);

comment on column stempel_recht.traeger is
  'rolle | gruppe | objektzustaendig (gegen objekt_zustaendigkeit des Belegs) | '
  'spezialgebiet (gegen spezialgebiet_zustaendigkeit des Belegs). Die beiden '
  'letzten sind Funktionen, keine Personen: Wechselt die Zustaendigkeit, '
  'wandert das Recht mit (ADR 0013).';
comment on column stempel_recht.zustaendigkeit_art is
  'Nur bei objektzustaendig: hauptverantwortlich | vertretung | null = beide.';
comment on column stempel_recht.objekt_id is
  'Objektregel: ergaenzt den Hausstandard -- oder ersetzt ihn, wenn '
  'objekt.stempelrechte_eigen gesetzt ist. Null = Hauszeile.';
comment on column stempel_recht.gueltig_bis is
  'Zeilen werden nie geloescht, nur beendet: "durfte er im Maerz" bleibt '
  'aus den Daten beantwortbar (GoBD).';

-- Doppelte Zeilen aus der Zeit ohne Eindeutigkeit (Tests legten dasselbe
-- Recht mehrfach an): eine bleibt, welche ist gleichgueltig -- ein zweites
-- Recht war nie ein zweites Recht.
delete from stempel_recht a
 using stempel_recht b
 where a.stempeltyp_id = b.stempeltyp_id
   and a.rolle_id is not distinct from b.rolle_id
   and a.gruppe_id is not distinct from b.gruppe_id
   and a.id > b.id;

-- Nur geltende Zeilen sind eindeutig; nach dem Beenden darf dieselbe Zeile
-- neu entstehen. coalesce, weil null von null verschieden ist (dieselbe
-- Falle wie bei rolle_recht, siehe Presets).
create unique index stempel_recht_eindeutig on stempel_recht (
  stempeltyp_id, traeger,
  coalesce(rolle_id,          '00000000-0000-0000-0000-000000000000'),
  coalesce(gruppe_id,         '00000000-0000-0000-0000-000000000000'),
  coalesce(zustaendigkeit_art, ''),
  coalesce(ablage_id,         '00000000-0000-0000-0000-000000000000'),
  coalesce(belegart,          ''),
  coalesce(ordnungsgruppe_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(objekt_id,         '00000000-0000-0000-0000-000000000000')
) where gueltig_bis is null;

create index stempel_recht_stempeltyp_idx on stempel_recht (stempeltyp_id) where gueltig_bis is null;
create index stempel_recht_objekt_idx on stempel_recht (objekt_id) where objekt_id is not null;

-- Traegerart aus den alten Spalten ableiten (Seed, Presets und Tests
-- schreiben weiter nur rolle_id oder gruppe_id) und pruefen, dass alle
-- Achsen zum Haus des Stempeltyps gehoeren -- der Fremdschluessel kennt
-- keinen Mandanten.
create or replace function dms.stempel_recht_vorbereiten()
returns trigger
language plpgsql
set search_path = dms, public
as $$
declare
  haus uuid;
begin
  if new.traeger is null then
    new.traeger := case
      when new.rolle_id is not null then 'rolle'
      when new.gruppe_id is not null then 'gruppe'
    end;
  end if;
  if new.traeger is null then
    raise exception 'Ein Stempelrecht braucht einen Traeger: Rolle, Gruppe, Objektzustaendige oder Spezialgebiet.';
  end if;

  select st.mandant_id into haus from stempeltyp st where st.id = new.stempeltyp_id;
  if new.rolle_id is not null
     and not exists (select 1 from rolle r where r.id = new.rolle_id and r.mandant_id = haus) then
    raise exception 'Die Rolle gehoert nicht zum Haus des Stempeltyps.';
  end if;
  if new.gruppe_id is not null
     and not exists (select 1 from gruppe g where g.id = new.gruppe_id and g.mandant_id = haus) then
    raise exception 'Die Gruppe gehoert nicht zum Haus des Stempeltyps.';
  end if;
  if new.ablage_id is not null
     and not exists (select 1 from ablage a where a.id = new.ablage_id and a.mandant_id = haus) then
    raise exception 'Die Ablage gehoert nicht zum Haus des Stempeltyps.';
  end if;
  if new.ordnungsgruppe_id is not null
     and not exists (select 1 from ordnungsgruppe o where o.id = new.ordnungsgruppe_id and o.mandant_id = haus) then
    raise exception 'Die Ordnungsgruppe gehoert nicht zum Haus des Stempeltyps.';
  end if;
  if new.objekt_id is not null
     and not exists (select 1 from objekt o where o.id = new.objekt_id and o.mandant_id = haus) then
    raise exception 'Das Objekt gehoert nicht zum Haus des Stempeltyps.';
  end if;
  -- Die Geschichte wird nicht umgeschrieben: Aus einer Sitzung beginnt ein
  -- Recht fruehestens jetzt. Seed und Eigentuemer (keine Sitzung) duerfen
  -- datieren -- die Tests bauen damit Vergangenheit.
  if dms.mein_benutzer() is not null and new.gueltig_von < now() - interval '1 minute' then
    raise exception 'Ein Stempelrecht beginnt fruehestens jetzt -- die Geschichte wird nicht umgeschrieben.';
  end if;
  return new;
end;
$$;

create trigger stempel_recht_vorbereiten
  before insert on stempel_recht
  for each row execute function dms.stempel_recht_vorbereiten();

-- Nie aendern, nur beenden: Erlaubt ist allein gueltig_bis von null auf
-- einen Zeitpunkt, der nicht vor gueltig_von liegt. Alles andere ist eine
-- neue Zeile. Gilt fuer jeden, auch den Eigentuemer -- ein geaendertes
-- Recht haette keine Geschichte.
create or replace function dms.stempel_recht_unveraenderlich()
returns trigger
language plpgsql
as $$
begin
  if old.gueltig_bis is not null then
    raise exception 'Ein beendetes Stempelrecht wird nicht mehr geaendert.';
  end if;
  if new.gueltig_bis is null then
    raise exception 'Ein Stempelrecht wird nicht geaendert, sondern beendet (gueltig_bis) und neu angelegt.';
  end if;
  -- Ein Ende in der Vergangenheit machte aus einem Recht rueckwirkend keines.
  if dms.mein_benutzer() is not null and new.gueltig_bis < now() - interval '1 minute' then
    raise exception 'Ein Stempelrecht endet fruehestens jetzt -- die Geschichte wird nicht umgeschrieben.';
  end if;
  if row(new.id, new.stempeltyp_id, new.traeger, new.rolle_id, new.gruppe_id, new.zustaendigkeit_art,
         new.ablage_id, new.belegart, new.ordnungsgruppe_id, new.objekt_id, new.gueltig_von, new.angelegt_von)
     is distinct from
     row(old.id, old.stempeltyp_id, old.traeger, old.rolle_id, old.gruppe_id, old.zustaendigkeit_art,
         old.ablage_id, old.belegart, old.ordnungsgruppe_id, old.objekt_id, old.gueltig_von, old.angelegt_von) then
    raise exception 'Ein Stempelrecht wird nicht geaendert, sondern beendet (gueltig_bis) und neu angelegt.';
  end if;
  return new;
end;
$$;

create trigger stempel_recht_unveraenderlich
  before update on stempel_recht
  for each row execute function dms.stempel_recht_unveraenderlich();

-- ---------------------------------------------------------------------------
-- 2. Policies: lesen im Haus; anlegen und beenden mit benutzer_verwalten,
--    Objektzeilen nur in Reichweite der eigenen Rollenzuweisung; kein Delete.
-- ---------------------------------------------------------------------------

drop policy if exists stempel_recht_schreiben on stempel_recht;

create policy stempel_recht_anlegen on stempel_recht for insert
  with check (
    (select dms.darf_benutzer())
    and exists (select 1 from stempeltyp s
                 where s.id = stempel_recht.stempeltyp_id
                   and s.mandant_id = (select dms.mein_mandant()))
    and (stempel_recht.objekt_id is null
         or exists (select 1 from benutzer_rolle_objekt bro
                       join rolle r on r.id = bro.rolle_id and r.aktiv
                     where bro.benutzer_id = (select dms.mein_benutzer())
                       and (bro.objekt_id is null or bro.objekt_id = stempel_recht.objekt_id)
                       and bro.gueltig_von <= current_date
                       and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)))
  );

create policy stempel_recht_beenden on stempel_recht for update
  using (
    (select dms.darf_benutzer())
    and exists (select 1 from stempeltyp s
                 where s.id = stempel_recht.stempeltyp_id
                   and s.mandant_id = (select dms.mein_mandant()))
    and (stempel_recht.objekt_id is null
         or exists (select 1 from benutzer_rolle_objekt bro
                       join rolle r on r.id = bro.rolle_id and r.aktiv
                     where bro.benutzer_id = (select dms.mein_benutzer())
                       and (bro.objekt_id is null or bro.objekt_id = stempel_recht.objekt_id)
                       and bro.gueltig_von <= current_date
                       and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)))
  )
  with check (true);

-- ---------------------------------------------------------------------------
-- 3. Der Schalter am Objekt
-- ---------------------------------------------------------------------------

alter table objekt add column stempelrechte_eigen boolean not null default false;
comment on column objekt.stempelrechte_eigen is
  'Gesetzt: Fuer Belege dieses Objekts gelten nur Stempelrechte mit seiner '
  'objekt_id; Hauszeilen gelten dort nicht. Eine sichtbare Tatsache, kein '
  'Sitzungsschalter (ADR 0013). Setzen nur mit benutzer_verwalten.';

-- Die Objekt-Schreibpolicy verlangt stammdaten_pflegen; der Schalter ist
-- eine Rechtefrage und verlangt benutzer_verwalten. Ohne Sitzung (Seed,
-- Skripte als Eigentuemer) keine Pruefung -- dort gibt es auch kein darf().
create or replace function dms.objekt_stempelrechte_schutz()
returns trigger
language plpgsql
set search_path = dms, public
as $$
begin
  -- Beim Anlegen wie beim Aendern: Ein Objekt, das mit gesetztem Schalter
  -- entsteht, haette ohne diese Pruefung keine Hauszeilen mehr -- wer
  -- Stammdaten pflegt (oder der Spiegel aus dem Wirt), darf das nicht.
  if dms.mein_benutzer() is not null
     and not dms.darf_benutzer()
     and ((tg_op = 'INSERT' and new.stempelrechte_eigen)
          or (tg_op = 'UPDATE' and new.stempelrechte_eigen is distinct from old.stempelrechte_eigen)) then
    raise exception 'Den Schalter "eigene Stempelrechte" setzt nur, wer Benutzer verwalten darf.';
  end if;
  return new;
end;
$$;

create trigger objekt_stempelrechte_schutz
  before insert or update of stempelrechte_eigen on objekt
  for each row execute function dms.objekt_stempelrechte_schutz();

-- ---------------------------------------------------------------------------
-- 4. dms.darf fuer einen benannten Benutzer
-- ---------------------------------------------------------------------------

create or replace function dms.darf_als(
  p_benutzer_id      uuid,
  p_aktion           text,
  p_objekt_id        uuid default null,
  p_belegart         text default null,
  p_ordnungsgruppe_id uuid default null,
  p_tag              date default current_date
)
returns boolean
language sql
stable
security definer
set search_path = dms, public
as $$
  -- Ein security definer ohne Mandantenfilter waere ein Orakel: Aus einer
  -- Sitzung heraus gibt es nur Antworten ueber Benutzer des eigenen Hauses.
  select (dms.mein_benutzer() is null
          or exists (select 1 from benutzer b
                      where b.id = p_benutzer_id and b.mandant_id = dms.mein_mandant()))
  and (
  exists (
    select 1
      from benutzer_rolle_objekt bro
      join rolle r on r.id = bro.rolle_id and r.aktiv
      join rolle_recht rr on rr.rolle_id = r.id
     where bro.benutzer_id = p_benutzer_id
       and bro.gueltig_von <= p_tag
       and (bro.gueltig_bis is null or bro.gueltig_bis >= p_tag)
       and (p_objekt_id is null or bro.objekt_id = p_objekt_id or bro.objekt_id is null)
       and rr.aktion = p_aktion
       and (rr.belegart is null or rr.belegart = p_belegart)
       and (rr.ordnungsgruppe_id is null or rr.ordnungsgruppe_id = p_ordnungsgruppe_id)
  )
  or (
    -- Notfallzugriff: dieselben Rechte, weitere Reichweite (Migration 20260908100000).
    p_objekt_id is not null
    and p_aktion not in ('stammdaten_pflegen', 'benutzer_verwalten',
                         'prozess_konfigurieren', 'notfallzugriff')
    and exists (
      select 1
        from notfallzugriff n
        join benutzer_rolle_objekt bro on bro.benutzer_id = n.benutzer_id
        join rolle r on r.id = bro.rolle_id and r.aktiv
        join rolle_recht rr on rr.rolle_id = r.id
       where n.benutzer_id = p_benutzer_id
         and n.objekt_id = p_objekt_id
         and n.beendet_am is null
         and now() between n.beginn and n.ende
         and bro.gueltig_von <= p_tag
         and (bro.gueltig_bis is null or bro.gueltig_bis >= p_tag)
         and rr.aktion = p_aktion
         and (rr.belegart is null or rr.belegart = p_belegart)
         and (rr.ordnungsgruppe_id is null or rr.ordnungsgruppe_id = p_ordnungsgruppe_id)
    )
  )
  );
$$;

grant execute on function dms.darf_als(uuid, text, uuid, text, uuid, date) to dms_app;

create or replace function dms.darf(
  p_aktion text, p_objekt_id uuid default null, p_belegart text default null, p_ordnungsgruppe_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = dms, public
as $$
  select dms.darf_als(dms.mein_benutzer(), p_aktion, p_objekt_id, p_belegart, p_ordnungsgruppe_id, current_date);
$$;

-- Traegt dieser Benutzer die Aufgabe? Dieselbe Aufloesung wie die
-- Postfachsichten (src/app/lib/postfach.ts): persoenlich, Gruppe, Rolle fuer
-- das Objekt.
create or replace function dms.traegt_aufgabe(p_aufgabe_id uuid, p_benutzer_id uuid, p_tag date default current_date)
returns boolean
language sql
stable
security definer
set search_path = dms, public
as $$
  select exists (
    select 1
      from aufgabe a
      join dokument_lauf l on l.id = a.lauf_id
      join dokument d on d.id = l.dokument_id
     where a.id = p_aufgabe_id
       and (
         a.zugewiesen_benutzer = p_benutzer_id
         or (a.zugewiesen_gruppe is not null and exists (
               select 1 from gruppe_mitglied gm
                 join gruppe gr on gr.id = gm.gruppe_id and gr.aktiv
                where gm.gruppe_id = a.zugewiesen_gruppe and gm.benutzer_id = p_benutzer_id))
         or (a.zugewiesen_rolle is not null and exists (
               select 1 from benutzer_rolle_objekt bro
                 join rolle r on r.id = bro.rolle_id and r.aktiv
                where bro.rolle_id = a.zugewiesen_rolle
                  and bro.benutzer_id = p_benutzer_id
                  and (bro.objekt_id is null or bro.objekt_id = d.objekt_id)
                  and bro.gueltig_von <= p_tag
                  and (bro.gueltig_bis is null or bro.gueltig_bis >= p_tag)))
       )
  );
$$;

-- Nur intern (aus stempel_pruefung, als Eigentuemer): Fuer die Anwendung
-- waere die Funktion ein Orakel ueber fremde Aufgaben.
revoke execute on function dms.traegt_aufgabe(uuid, uuid, date) from public, dms_app;

-- ---------------------------------------------------------------------------
-- 5. Die eine Prueffunktion
-- ---------------------------------------------------------------------------

-- Oeffnet diese Zeile fuer diesen Benutzer bei diesem Beleg? Die eine
-- Stelle, an der Achsen und Traegerart ausgewertet werden -- Prueffunktion
-- und Editor (stufe_stempler) fragen beide hier.
create or replace function dms.stempelrecht_oeffnet(
  g                  dms.stempel_recht,
  p_objekt_id        uuid,
  p_ablage_id        uuid,
  p_belegart         text,
  p_ordnungsgruppe_id uuid,
  p_spezialgebiet_id uuid,
  p_benutzer_id      uuid,
  p_tag              date
)
returns boolean
language sql
stable
security definer
set search_path = dms, public
as $$
  select (g.ablage_id is null or g.ablage_id = p_ablage_id)
     and (g.belegart is null or g.belegart = p_belegart)
     and (g.ordnungsgruppe_id is null or g.ordnungsgruppe_id = p_ordnungsgruppe_id)
     and (
          (g.traeger = 'rolle' and exists (
             select 1 from benutzer_rolle_objekt bro
               join rolle r on r.id = bro.rolle_id and r.aktiv
              where bro.rolle_id = g.rolle_id
                and bro.benutzer_id = p_benutzer_id
                and (bro.objekt_id is null or bro.objekt_id = p_objekt_id)
                and bro.gueltig_von <= p_tag
                and (bro.gueltig_bis is null or bro.gueltig_bis >= p_tag)))
       or (g.traeger = 'gruppe' and exists (
             select 1 from gruppe_mitglied gm
               join gruppe gr on gr.id = gm.gruppe_id and gr.aktiv
              where gm.gruppe_id = g.gruppe_id and gm.benutzer_id = p_benutzer_id))
       or (g.traeger = 'objektzustaendig' and p_objekt_id is not null and exists (
             select 1 from objekt_zustaendigkeit z
              where z.objekt_id = p_objekt_id
                and z.benutzer_id = p_benutzer_id
                and (g.zustaendigkeit_art is null or z.art = g.zustaendigkeit_art)
                and z.gueltig_von <= p_tag
                and (z.gueltig_bis is null or z.gueltig_bis >= p_tag)))
       or (g.traeger = 'spezialgebiet' and p_spezialgebiet_id is not null and exists (
             select 1 from spezialgebiet_zustaendigkeit sz
              where sz.spezialgebiet_id = p_spezialgebiet_id
                and (sz.objekt_id is null or sz.objekt_id = p_objekt_id)
                and (sz.benutzer_id = p_benutzer_id
                     or exists (select 1 from gruppe_mitglied gm
                                 where gm.gruppe_id = sz.gruppe_id and gm.benutzer_id = p_benutzer_id))))
     );
$$;

-- Nur intern: Mit einer frei gebauten Zeile liesse sich sonst abfragen,
-- wer wo zustaendig ist.
revoke execute on function dms.stempelrecht_oeffnet(dms.stempel_recht, uuid, uuid, text, uuid, uuid, uuid, date) from public, dms_app;

-- grund: null = erlaubt, sonst der Satz. grundlage: woher die Erlaubnis
-- kommt -- 'recht' (eine Zeile hat geoeffnet) oder 'rueckfall' (keine Zeile
-- nennt den Stempeltyp, der Benutzer traegt die Aufgabe); null bei
-- Abweisung. security definer, weil sie Zuweisungen und Zustaendigkeiten
-- fremder Benutzer liest (Editor: wer koennte hier stempeln).
create or replace function dms.stempel_pruefung(
  p_lauf_id       uuid,
  p_stufe_id      uuid,
  p_stempeltyp_id uuid,
  p_benutzer_id   uuid,
  p_zeitpunkt     timestamptz default now()
)
returns table (grund text, grundlage text)
language plpgsql
stable
security definer
set search_path = dms, public
as $$
declare
  d           record;
  st          record;
  aufgabe_id  uuid;
  eigen       boolean := false;
  zeilen      integer := 0;
  passend     integer := 0;
  tag         date := (p_zeitpunkt at time zone 'UTC')::date;
  woher       text;
  vier        text;
begin
  -- Nur im eigenen Haus: Die Funktion ist security definer, und ein
  -- fremder Benutzer soll aus dem Grund nicht einmal erfahren, dass es den
  -- Lauf gibt.
  select dok.id, dok.objekt_id, dok.ablage_id, dok.belegart, dok.ordnungsgruppe_id,
         dok.spezialgebiet_id, l.status
    into d
    from dokument_lauf l
    join dokument dok on dok.id = l.dokument_id
    join benutzer b on b.id = p_benutzer_id and b.mandant_id = dok.mandant_id
   where l.id = p_lauf_id
     and (dms.mein_benutzer() is null or dok.mandant_id = dms.mein_mandant());
  if not found then
    return query select 'Der Lauf ist nicht bekannt.', null::text; return;
  end if;
  if d.status not in ('laufend', 'klaerung') then
    return query select 'Der Lauf ist nicht offen.', null::text; return;
  end if;

  select t.id, t.entscheidung into st from stempeltyp t where t.id = p_stempeltyp_id and t.aktiv;
  if not found then
    return query select 'Dieser Stempeltyp ist nicht aktiv.', null::text; return;
  end if;
  if not exists (select 1 from prozessstufe_stempeltyp pst
                  where pst.stufe_id = p_stufe_id and pst.stempeltyp_id = p_stempeltyp_id) then
    return query select 'Dieser Stempel steht an dieser Stufe nicht zur Wahl.', null::text; return;
  end if;

  select a.id into aufgabe_id
    from aufgabe a
   where a.lauf_id = p_lauf_id and a.stufe_id = p_stufe_id and a.status in ('offen', 'in_arbeit')
   order by a.erstellt_am desc
   limit 1;
  if aufgabe_id is null then
    return query select 'An dieser Stufe ist keine Aufgabe offen.', null::text; return;
  end if;

  -- grob: das Recht "stempeln" der Rollen, in Reichweite der Zuweisung;
  -- hier wirkt der Notfallzugriff.
  if not dms.darf_als(p_benutzer_id, 'stempeln', d.objekt_id, d.belegart, d.ordnungsgruppe_id, tag) then
    return query select 'Ihre Rollen erlauben das Stempeln für diesen Beleg nicht (Recht „stempeln“).', null::text; return;
  end if;

  if d.objekt_id is not null then
    select o.stempelrechte_eigen into eigen from objekt o where o.id = d.objekt_id;
    eigen := coalesce(eigen, false);
  end if;

  -- Welche Zeilen gelten: im Haus alle ohne Objekt plus die des Objekts;
  -- mit Schalter nur die des Objekts.
  with geltend as (
    select sr.*
      from stempel_recht sr
     where sr.stempeltyp_id = p_stempeltyp_id
       and sr.gueltig_von <= p_zeitpunkt
       and (sr.gueltig_bis is null or sr.gueltig_bis > p_zeitpunkt)
       and (case when eigen
                 then sr.objekt_id = d.objekt_id
                 else sr.objekt_id is null or sr.objekt_id = d.objekt_id end)
  )
  select count(*),
         count(*) filter (where dms.stempelrecht_oeffnet(
              g, d.objekt_id, d.ablage_id, d.belegart, d.ordnungsgruppe_id, d.spezialgebiet_id, p_benutzer_id, tag))
    into zeilen, passend
    from geltend g;

  if passend > 0 then
    woher := 'recht';
  elsif zeilen > 0 then
    return query select 'Für diesen Stempel haben Sie hier kein Stempelrecht.', null::text; return;
  elsif dms.traegt_aufgabe(aufgabe_id, p_benutzer_id, tag) then
    woher := 'rueckfall';
  else
    return query select 'Für diesen Stempel ist kein Stempelrecht bestimmt, und Sie tragen die Aufgabe nicht.', null::text; return;
  end if;

  if st.entscheidung = 'freigabe' then
    vier := dms.vier_augen_grund(p_lauf_id, p_stufe_id, p_stempeltyp_id, p_benutzer_id);
    if vier is not null then
      return query select vier, null::text; return;
    end if;
  end if;

  return query select null::text, woher;
end;
$$;

grant execute on function dms.stempel_pruefung(uuid, uuid, uuid, uuid, timestamptz) to dms_app;

create or replace function dms.darf_stempeln(
  p_lauf_id uuid, p_stufe_id uuid, p_stempeltyp_id uuid, p_benutzer_id uuid, p_zeitpunkt timestamptz default now()
)
returns text
language sql
stable
security definer
set search_path = dms, public
as $$
  select p.grund from dms.stempel_pruefung(p_lauf_id, p_stufe_id, p_stempeltyp_id, p_benutzer_id, p_zeitpunkt) p;
$$;

grant execute on function dms.darf_stempeln(uuid, uuid, uuid, uuid, timestamptz) to dms_app;

-- moegliche_stempel: dieselben Spalten wie bisher, dazu die Grundlage; der
-- Filter ist jetzt die Prueffunktion.
drop function dms.moegliche_stempel(uuid, uuid);
create function dms.moegliche_stempel(p_lauf_id uuid, p_stufe_id uuid)
returns table (
  stempeltyp_id uuid, name text, kurzcode text, entscheidung text, farbe text,
  kommentar_pflicht boolean, grundlage text
)
language sql
stable
set search_path = dms, public
as $$
  select st.id, st.name, st.kurzcode, st.entscheidung, st.farbe, st.kommentar_pflicht, pr.grundlage
    from prozessstufe_stempeltyp pst
    join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
    cross join lateral dms.stempel_pruefung(p_lauf_id, p_stufe_id, st.id, dms.mein_benutzer()) pr
   where pst.stufe_id = p_stufe_id
     and pr.grund is null
   order by pst.sortierung, st.name;
$$;

grant execute on function dms.moegliche_stempel(uuid, uuid) to dms_app;

-- Wer koennte an dieser Stufe fuer ein gedachtes Objekt stempeln? Fuer den
-- Workflow-Editor (Probeobjekt, ADR 0013 Punkt 8): je Stempeltyp der Stufe
-- die Personen, die eine geltende Zeile oeffnet und die das grobe Recht
-- haben -- und ob ueberhaupt eine Zeile den Typ nennt (sonst Rueckfall auf
-- den Traeger). Ohne Ordnungsgruppe und ohne Spezialgebiet: Zeilen mit
-- Ordnungsgruppe zaehlen nicht, Zeilen mit Traeger Spezialgebiet werden nur
-- gezaehlt (am_beleg) -- die Simulation kennt keinen Beleg. Nur das eigene Haus.
create or replace function dms.stufe_stempler(
  p_stufe_id  uuid,
  p_objekt_id uuid,
  p_belegart  text,
  p_ablage_id uuid
)
returns table (stempeltyp_id uuid, zeilen integer, personen text[], am_beleg integer)
language sql
stable
security definer
set search_path = dms, public
as $$
  with haus as (
    select p.mandant_id, coalesce(o.stempelrechte_eigen, false) as eigen
      from prozessstufe s
      join prozessdefinition p on p.id = s.definition_id
      left join objekt o on o.id = p_objekt_id and o.mandant_id = p.mandant_id
     where s.id = p_stufe_id
       and p.mandant_id = (select b.mandant_id from benutzer b where b.id = dms.mein_benutzer())
  ),
  typen as (
    select pst.stempeltyp_id
      from prozessstufe_stempeltyp pst
      join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
     where pst.stufe_id = p_stufe_id
  ),
  geltend as (
    select sr.*
      from stempel_recht sr, haus h
     where sr.stempeltyp_id in (select t.stempeltyp_id from typen t)
       and sr.gueltig_bis is null
       and (case when h.eigen then sr.objekt_id = p_objekt_id
                 else sr.objekt_id is null or sr.objekt_id = p_objekt_id end)
  )
  select t.stempeltyp_id,
         (select count(*)::integer from geltend g where g.stempeltyp_id = t.stempeltyp_id),
         coalesce((
           select array_agg(b.name order by b.name)
             from benutzer b, haus h
            where b.mandant_id = h.mandant_id and b.aktiv
              and dms.darf_als(b.id, 'stempeln', p_objekt_id, p_belegart, null, current_date)
              and exists (select 1 from geltend g
                           where g.stempeltyp_id = t.stempeltyp_id
                             and dms.stempelrecht_oeffnet(g, p_objekt_id, p_ablage_id, p_belegart, null,
                                                          null, b.id, current_date))
         ), '{}'::text[]),
         -- Zeilen mit Traeger Spezialgebiet: Das Spezialgebiet steht am Beleg
         -- (dokument.spezialgebiet_id), die Simulation kennt keinen -- der
         -- Editor sagt "haengt am Beleg" statt Namen zu raten.
         (select count(*)::integer from geltend g
           where g.stempeltyp_id = t.stempeltyp_id and g.traeger = 'spezialgebiet')
    from typen t
   where exists (select 1 from haus);
$$;

grant execute on function dms.stufe_stempler(uuid, uuid, text, uuid) to dms_app;

-- ---------------------------------------------------------------------------
-- 6. Die Grenze: der Trigger auf stempel_ereignis
-- ---------------------------------------------------------------------------

-- Laeuft nach der Vier-Augen-Pruefung (aaa_) und vor Hash und Layer: ein
-- Ereignis ohne Recht bekommt keinen Platz in der Kette.
create or replace function dms.stempel_recht_pruefen()
returns trigger
language plpgsql
set search_path = dms, public
as $$
declare
  g   text;
  typ text;
begin
  -- Die Grenze gilt fuer die Anwendungsrolle. Systemwege laufen als
  -- Eigentuemer (security definer: dokument_stornieren, freigaben_nachpruefen;
  -- Seed; Tests, die Vergangenheit bauen) und schreiben, was ein Mensch nicht
  -- schreiben darf.
  if current_user <> 'dms_app' then
    return new;
  end if;
  -- Kein Mensch schreibt ein Systemereignis: 'verfallen' blendete die
  -- Freigaben anderer aus (Zahlungssperre), ein Ereignis ohne Typ truege
  -- einen gueltigen Freigabe-Hash ohne Recht.
  if new.stempeltyp_id is null or new.entscheidung in ('verfallen', 'uebersprungen') then
    raise exception 'Dieses Ereignis schreibt nur das System.';
  end if;
  -- Die Entscheidung ist die des Stempeltyps: Wer "Zur Klaerung" darf,
  -- stempelt damit keine Freigabe.
  select st.entscheidung into typ from stempeltyp st where st.id = new.stempeltyp_id;
  if new.entscheidung is distinct from typ then
    raise exception 'Die Entscheidung passt nicht zum Stempeltyp.';
  end if;
  -- Der Zeitpunkt ist jetzt -- ein rueckdatierter Stempel traefe ein
  -- beendetes Recht und stuende rueckdatiert in der Kette.
  new.zeitpunkt := now();
  g := dms.darf_stempeln(new.lauf_id, new.stufe_id, new.stempeltyp_id, new.benutzer_id, now());
  if g is not null then
    raise exception '%', g;
  end if;
  return new;
end;
$$;

create trigger aab_stempel_ereignis_recht
  before insert on stempel_ereignis
  for each row execute function dms.stempel_recht_pruefen();

-- ---------------------------------------------------------------------------
-- 7. Ablaufpruefung: nur geltende Hauszeilen zaehlen
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION dms.prozessbaum_pruefen(p_definition_id uuid)
 RETURNS TABLE(schwere text, befund text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'dms', 'public'
AS $function$
  with
  stempler as (
    select distinct s.id as stufe_id, s.reihenfolge, s.vier_augen_pflicht, s.bezeichnung,
           b.id as benutzer_id
      from prozessstufe s
      join prozessdefinition p on p.id = s.definition_id
      join prozessstufe_stempeltyp pst on pst.stufe_id = s.id
      join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
                        and st.entscheidung = 'freigabe'
      -- Nur geltende Hauszeilen (ADR 0013): Objektzeilen und Funktionstraeger
      -- haengen am Beleg und sind ohne Objekt nicht zu beurteilen.
      join stempel_recht sr on sr.stempeltyp_id = st.id
                            and sr.gueltig_bis is null and sr.objekt_id is null
      join benutzer b on b.mandant_id = p.mandant_id and b.aktiv
     where s.definition_id = p_definition_id
       and (
         exists (select 1 from gruppe_mitglied gm
                  where gm.gruppe_id = sr.gruppe_id and gm.benutzer_id = b.id)
         or exists (select 1 from benutzer_rolle_objekt bro
                     where bro.rolle_id = sr.rolle_id
                       and bro.benutzer_id = b.id
                       and bro.gueltig_von <= current_date
                       and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date))
       )
  ),
  zustaendige as (
    select s.id as stufe_id, count(distinct b.id) as personen
      from prozessstufe s
      join prozessdefinition p on p.id = s.definition_id
      left join benutzer b on b.mandant_id = p.mandant_id and b.aktiv and (
           (s.zustaendigkeit_typ = 'rolle' and exists (
              select 1 from benutzer_rolle_objekt bro
               where bro.rolle_id = s.zustaendigkeit_ref and bro.benutzer_id = b.id
                 and bro.gueltig_von <= current_date
                 and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)))
        or (s.zustaendigkeit_typ = 'gruppe' and exists (
              select 1 from gruppe_mitglied gm
               where gm.gruppe_id = s.zustaendigkeit_ref and gm.benutzer_id = b.id))
        or (s.zustaendigkeit_typ = 'spezialgebiet' and exists (
              select 1 from spezialgebiet_zustaendigkeit sz
               where sz.spezialgebiet_id = s.zustaendigkeit_ref
                 and (sz.benutzer_id = b.id
                      or exists (select 1 from gruppe_mitglied gm
                                  where gm.gruppe_id = sz.gruppe_id and gm.benutzer_id = b.id))))
      )
     where s.definition_id = p_definition_id
       and s.zustaendigkeit_typ in ('rolle','gruppe','spezialgebiet')
     group by s.id
  )

  select 'fehler', 'Kein Wurzelknoten vorhanden.'
   where not exists (select 1 from prozessknoten k
                      where k.definition_id = p_definition_id and k.eltern_id is null)

  union all
  select 'fehler',
         'Knoten ' || k.knotentyp || ' (' || k.id || ') enthaelt nichts.'
    from prozessknoten k
   where k.definition_id = p_definition_id
     and k.knotentyp <> 'stufe'
     and not exists (select 1 from prozessknoten kind where kind.eltern_id = k.id)

  union all
  select 'fehler',
         'Verzweigung ' || k.id || ' hat ' ||
         (select count(*) from prozessknoten kind where kind.eltern_id = k.id) ||
         ' Zweige statt zwei.'
    from prozessknoten k
   where k.definition_id = p_definition_id
     and k.knotentyp = 'verzweigung'
     and (select count(*) from prozessknoten kind where kind.eltern_id = k.id) <> 2

  union all
  select 'fehler', 'Verzweigung ' || k.id || ' hat keine Bedingung.'
    from prozessknoten k
   where k.definition_id = p_definition_id
     and k.knotentyp = 'verzweigung'
     and k.bedingung is null

  union all
  select 'warnung',
         'Paralleler Block ' || k.id || ' enthaelt nur einen Baustein.'
    from prozessknoten k
   where k.definition_id = p_definition_id
     and k.knotentyp = 'gleichzeitig'
     and (select count(*) from prozessknoten kind where kind.eltern_id = k.id) = 1

  union all
  select 'fehler',
         'Stufe "' || s.bezeichnung || '" ist im Ablauf nicht eingehaengt.'
    from prozessstufe s
   where s.definition_id = p_definition_id
     and not exists (select 1 from prozessknoten k where k.stufe_id = s.id)

  union all
  select 'fehler',
         'Stufe "' || s.bezeichnung || '" ist mehrfach eingehaengt.'
    from prozessstufe s
    join prozessknoten k on k.stufe_id = s.id
   where s.definition_id = p_definition_id
   group by s.id, s.bezeichnung
  having count(*) > 1

  union all
  select 'fehler',
         'An Stufe "' || s.bezeichnung || '" darf niemand stempeln, was sie abschliesst -- ' ||
         'kein aktiver Benutzer traegt das Recht auf einen ihrer Freigabestempel. ' ||
         'Belege blieben dort liegen.'
    from prozessstufe s
   where s.definition_id = p_definition_id
     and s.stufentyp <> 'systemaktion'
     and exists (select 1 from prozessstufe_stempeltyp pst
                  join stempeltyp st on st.id = pst.stempeltyp_id and st.aktiv
                                    and st.entscheidung = 'freigabe'
                 where pst.stufe_id = s.id)
     and not exists (select 1 from stempler x where x.stufe_id = s.id)

  union all
  select 'fehler',
         'Stufe "' || s.bezeichnung || '": die Zustaendigkeit (' || s.zustaendigkeit_typ ||
         ') loest auf keine aktive Person auf. Die Aufgabe erreichte kein Postfach.'
    from prozessstufe s
    join zustaendige z on z.stufe_id = s.id
   where s.definition_id = p_definition_id
     and z.personen = 0

  union all
  select 'warnung',
         'Stufe "' || s.bezeichnung || '" haengt an genau einer Person -- faellt sie aus, ' ||
         'steht der Ablauf. Fuer den Alltag gehoert die Stelle in eine Gruppe oder Rolle ' ||
         'mit mehreren Traegern.'
    from prozessstufe s
   where s.definition_id = p_definition_id
     and s.stufentyp <> 'systemaktion'
     and (select count(*) from stempler x where x.stufe_id = s.id) = 1

  union all
  -- Vier Augen verlangt, aber es gibt kein zweites Paar: Niemand kann diese
  -- Stufe abschliessen, ohne auch die vorherige abgeschlossen zu haben.
  select 'fehler',
         'Stufe "' || s.bezeichnung || '" verlangt vier Augen, aber niemand kann sie ' ||
         'abschliessen, der nicht auch die vorherige Stufe "' || v.bezeichnung ||
         '" abschliessen kann. Die Stufe waere unerfuellbar.'
    from prozessstufe s
    join lateral (
      select x.id, x.bezeichnung from prozessstufe x
       where x.definition_id = s.definition_id and x.reihenfolge < s.reihenfolge
       order by x.reihenfolge desc limit 1
    ) v on true
   where s.definition_id = p_definition_id
     and s.vier_augen_pflicht
     and exists (select 1 from stempler a where a.stufe_id = s.id)
     and not exists (
       select 1 from stempler a
        join stempler b on b.stufe_id = v.id and b.benutzer_id <> a.benutzer_id
       where a.stufe_id = s.id
     );
$function$
;

-- ---------------------------------------------------------------------------
-- 8. freigaben_nachpruefen ist ein Systemweg
-- ---------------------------------------------------------------------------
-- Die Funktion schreibt 'verfallen' unter dem Namen des damaligen
-- Freigebenden. Als gewoehnliche Funktion lief sie unter der Anwendungsrolle
-- -- und seit dem Trigger oben schreibt die kein Systemereignis mehr (davor
-- liess die Insert-Policy den fremden Namen ohnehin nur durch, wenn der
-- Freigebende selbst die Pruefung anstiess). Jetzt security definer, mit
-- eigenem Mandantenfilter: Aus einer Sitzung heraus nur Laeufe des eigenen
-- Hauses. Text unveraendert aus Migration 20260831140000.
create or replace function dms.freigaben_nachpruefen(p_lauf_id uuid)
returns integer
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  betroffen uuid[];
  s         uuid;
  anzahl    integer;
begin
  if dms.mein_benutzer() is not null and not exists (
       select 1 from dokument_lauf l
         join dokument d on d.id = l.dokument_id
        where l.id = p_lauf_id and d.mandant_id = dms.mein_mandant()) then
    return 0;
  end if;

  select coalesce(array_agg(g.stufe_id), '{}')
    into betroffen
    from dms.gueltige_freigaben(p_lauf_id) g
   where not g.gueltig;

  anzahl := coalesce(array_length(betroffen, 1), 0);
  if anzahl = 0 then
    return 0;
  end if;

  foreach s in array betroffen loop
    insert into stempel_ereignis (lauf_id, stufe_id, benutzer_id, entscheidung, kommentar)
    select p_lauf_id, s, e.benutzer_id, 'verfallen',
           'Freigaberelevante Daten haben sich nach der Freigabe geaendert.'
      from stempel_ereignis e
     where e.lauf_id = p_lauf_id and e.stufe_id = s and e.entscheidung = 'freigabe'
     order by e.folge desc
     limit 1;

    update aufgabe
       set status = 'offen', erledigt_am = null
     where lauf_id = p_lauf_id and stufe_id = s and status = 'erledigt';
  end loop;

  -- Zurueck auf die frueheste betroffene Stufe.
  update dokument_lauf l
     set aktuelle_stufe_id = (
           select st.id from prozessstufe st
            where st.id = any (betroffen)
            order by st.reihenfolge
            limit 1),
         status = 'laufend',
         beendet_am = null
   where l.id = p_lauf_id;

  return anzahl;
end;
$$;
