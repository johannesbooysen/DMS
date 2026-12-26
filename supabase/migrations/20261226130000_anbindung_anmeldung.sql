-- Anmeldung ueber das Token des Wirts (ADR 0012, Punkt 5; ADR 0004 fuer die
-- Sitzung).
--
-- Ein Benutzer, den der Spiegel aus Remas angelegt hat, kommt mit dem
-- Supabase-Token seines Wirts herein. Der Next-Server prueft das Token gegen
-- den Schluessel des Wirts (Aussteller, Zielgruppe, Ablauf, Signatur) und
-- fragt dann hier nach: Welcher Benutzer traegt diese Kennung in **dem**
-- Haus, dessen Anbindung die Pruefung getragen hat?
--
-- Zwei neue Spalten an der Anbindung, beide ohne Geheimnis:
--
--   * `oberflaeche` -- der Ursprung der Oberflaeche des Wirts
--     (https://remas.example). Nur von dort nimmt das DMS eine Anmeldung
--     entgegen (Origin-Pruefung gegen Login-CSRF). Ohne diesen Wert gibt es
--     keine Anmeldung ueber den Wirt -- eine Anbindung ist erst einmal nur
--     ein Spiegel.
--   * `jwt_variable` -- der **Name** der Umgebungsvariablen mit dem
--     JWT-Geheimnis des Projekts, fuer Projekte, die ihre Token noch
--     symmetrisch (HS256) signieren. Leer heisst: Die Schluessel kommen von
--     `<adresse>/auth/v1/.well-known/jwks.json` (ES256/RS256). Dieselbe
--     Bauart wie `schluessel_variable`: nie der Wert.
--
-- Vom Reviewer gefunden, bevor es lief: Zwei Haeuser duerfen dasselbe
-- Supabase-Projekt nutzen (zwei Mandanten im Wirt, Index
-- anbindung_ein_mandant_je_wirt). Wuerde der Wirt nur ueber den Aussteller
-- gewaehlt und der Benutzer in jedem Haus derselben Adresse gesucht, koennte
-- Haus B mit einem eigenen HS256-Geheimnis ein Token fuer einen Benutzer von
-- Haus A signieren. Deshalb drei Regeln:
--
--   1. Der Wirt wird ueber Aussteller **und** Herkunft gewaehlt, und der
--      Benutzer nur im Haus dieser einen Anbindungszeile gesucht
--      (`wirt_anmeldung_aufloesen(anbindung_id, …)`).
--   2. Das JWT-Geheimnis ist eine Eigenschaft des **Projekts**: Alle aktiven
--      Anbindungen derselben Adresse tragen dieselbe `jwt_variable`
--      (Trigger). Kein Haus waehlt, gegen welchen Schluessel Token eines
--      Projekts geprueft werden, das ein anderes mitbenutzt.
--   3. Wer bestimmt, mit welchem Token man hereinkommt, bestimmt, wer
--      hereinkommt: Oberflaeche und JWT-Variable setzt nur, wer Benutzer
--      verwalten darf (Trigger prueft `dms.darf_benutzer()`), nicht schon,
--      wer Stammdaten pflegt (Migration 20260903100000, dieselbe Begruendung).
--
-- Es wird **kein** Benutzer angelegt. Der Spiegel hat ihn angelegt oder
-- nicht; eine gueltige Anmeldung ohne Benutzer endet mit demselben Hinweis
-- wie bei Entra.

set search_path = dms, public;

alter table dms.anbindung
  add column oberflaeche  text,
  add column jwt_variable text;

alter table dms.anbindung
  add constraint anbindung_oberflaeche_form
    check (oberflaeche is null or oberflaeche ~ '^https://[a-z0-9.-]+(:[0-9]+)?$'),
  add constraint anbindung_variablen_praefix
    check (schluessel_variable ~ '^DMS_ANBINDUNG_[A-Z0-9_]+$'
       and (jwt_variable is null or jwt_variable ~ '^DMS_ANBINDUNG_[A-Z0-9_]+$'));

comment on column dms.anbindung.oberflaeche is
  'Ursprung der Oberflaeche des Wirts (https://host, normalisiert wie der Origin-Kopf). Nur von dort '
  'wird eine Anmeldung ueber das Token des Wirts angenommen; leer = keine Anmeldung ueber den Wirt.';
comment on column dms.anbindung.jwt_variable is
  'Name der Umgebungsvariablen mit dem JWT-Geheimnis des Wirts (HS256). Leer: '
  'Schluessel aus dem JWKS des Projekts. Nie der Wert. Je Projekt derselbe Name (Trigger).';


-- Regeln 2 und 3 als Trigger. Ohne Benutzersitzung (Eigentuemer, Migration,
-- Skript) gilt nur Regel 2 -- die Policies gelten dort ebenfalls nicht.
create or replace function dms.anbindung_anmeldung_schutz()
returns trigger
language plpgsql
set search_path = dms, public
as $$
begin
  if tg_op = 'INSERT'
     or new.oberflaeche  is distinct from old.oberflaeche
     or new.jwt_variable is distinct from old.jwt_variable then
    if (new.oberflaeche is not null or new.jwt_variable is not null)
       and dms.mein_benutzer() is not null
       and not dms.darf_benutzer() then
      raise exception 'Die Anmeldung ueber den Wirt richtet nur ein, wer Benutzer verwalten darf'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if new.aktiv and exists (
       select 1 from anbindung a
        where a.id <> new.id
          and a.aktiv
          and a.quelle = new.quelle
          and a.adresse = new.adresse
          and a.jwt_variable is distinct from new.jwt_variable
     ) then
    raise exception 'Anbindungen desselben Projekts tragen dasselbe JWT-Geheimnis'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger anbindung_anmeldung_schutz
  before insert or update on dms.anbindung
  for each row execute function dms.anbindung_anmeldung_schutz();


-- Welche Wirte nehmen Anmeldungen an? Fuer den Anmeldeweg, der ohne
-- Benutzer laeuft (alsAnmeldung) -- unter der RLS saehe er keine Zeile.
-- Liefert keine Geheimnisse: Kennung der Zeile, Adresse, Oberflaeche und
-- Variablen**namen**. Je Zeile ein Wirt, damit der Anmeldeweg Aussteller und
-- Herkunft an **einer** Zeile festmacht.
create or replace function dms.wirt_anmeldung_wirte()
returns table (anbindung_id uuid, quelle text, adresse text, oberflaeche text, jwt_variable text)
language sql
security definer
stable
set search_path = dms, public
as $$
  select a.id, a.quelle, a.adresse, a.oberflaeche, a.jwt_variable
    from anbindung a
   where a.aktiv
     and a.oberflaeche is not null;
$$;

comment on function dms.wirt_anmeldung_wirte() is
  'Aktive Anbindungen, ueber deren Token man sich anmelden kann. Ohne Geheimnisse, je Zeile ein Wirt.';


-- Den Benutzer zum Token finden -- nur im Haus der Anbindung, die die
-- Pruefung getragen hat.
--
-- Der Treffer muss eindeutig sein; zwei Zeilen mit derselben Kennung im
-- selben Haus waeren ein Fehler des Spiegels, und dann gibt es keine
-- Anmeldung -- lieber keine als die falsche.
--
-- `aktiv` wird hier nicht gefiltert: `sitzung_anlegen` liefert fuer einen
-- gesperrten Benutzer nichts, und der Anmeldeweg sagt dann "gesperrt" statt
-- "unbekannt". Das ist der richtige Hinweis. Ein gesperrter **Einrichter**
-- der Anbindung haelt den Spiegel an (sichtbar auf der Seite), nicht die
-- Anmeldung: Die Schranke fuer den Einzelnen bleibt `benutzer.aktiv`, und
-- wer im Wirt entfernt wurde, bekommt dort kein Token mehr.
create or replace function dms.wirt_anmeldung_aufloesen(
  p_anbindung_id uuid,
  p_externe_id   text
)
returns uuid
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  treffer uuid[];
begin
  select coalesce(array_agg(b.id), '{}')
    into treffer
    from anbindung a
    join benutzer b on b.mandant_id = a.mandant_id
   where a.id = p_anbindung_id
     and a.aktiv
     and a.oberflaeche is not null
     and b.sync_quelle = a.quelle
     and b.externe_id = p_externe_id;

  if cardinality(treffer) <> 1 then
    return null;
  end if;

  update benutzer set letzte_anmeldung = now() where id = treffer[1];
  return treffer[1];
end;
$$;

comment on function dms.wirt_anmeldung_aufloesen(uuid, text) is
  'Findet den gespiegelten Benutzer zu einem geprueften Wirt-Token im Haus dieser Anbindung. '
  'Legt keinen an; ein mehrdeutiger Treffer ist keiner.';

grant execute on function dms.wirt_anmeldung_wirte() to dms_app;
grant execute on function dms.wirt_anmeldung_aufloesen(uuid, text) to dms_app;
