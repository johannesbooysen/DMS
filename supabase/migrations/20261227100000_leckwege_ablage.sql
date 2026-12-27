-- Leckwege an der Ablage vorbei schliessen (docs/bereiche-und-workflow.md,
-- Vorschlag 1).
--
-- Seit den Ablagen (20261006150000) prueft die Sichtpolicy auf `dokument`
-- Objekt **und** Ablage **und** die DSGVO-Einschraenkung. Die Nebentabellen
-- taten das nicht: Sie filterten nach Mandant oder Objekt, wie vor den
-- Ablagen. Wer eine Ablage nicht sehen durfte, sah ihre Belege nicht -- aber
-- deren Notizen und Stempeltexte (`dokument_layer`), die ihm zugewiesenen
-- Aufgaben samt Zaehler, Mailtexte im Ausgangsbuch, Fehlerkorb-Eintraege
-- (und konnte sie "verwerfen", also den Beleg stornieren), Kreditorvorschlaege
-- mit Name und IBAN, die Loeschliste, und eine externe Einsicht reichte
-- Belege hinaus, die der Gewaehrende selbst nicht sah. Die Layer ignorierten
-- ausserdem `dokument.eingeschraenkt` -- fuer einen Beleg mit Loeschanspruch
-- blieben Notizen lesbar.
--
-- Die Bauart ist die der uebrigen Satelliten (`dokument_seite`,
-- `dokument_lauf`): `exists (select 1 from dokument d where d.id = …)`. Die
-- Unterabfrage laeuft unter der Policy auf `dokument`; was dort verschwindet,
-- verschwindet hier mit -- **eine** Sichtregel, nicht acht. Die Nebenwege
-- bekommen keine eigene Ablagelogik, sie fragen den Beleg.
--
-- Nicht hier: `stapel`/`stapel_seite` (ein Stapel hat noch keine Ablage --
-- das ist Vorschlag 5, `eingangsquelle.ablage_id`), `zuordnungs_merkmal`/
-- `kontierungs_muster` (Lernen ist bewusst mandantenweit; je Bereich ist
-- Vorschlag 5), `uebernahme_eintrag` (Dateinamen, gering).
--
-- Gemessen: klein, nicht gegen eine Million Zeilen -- der Plan ist derselbe
-- wie bei `dokument_seite` (Index-Lookup auf dokument.pkey je Zeile, die
-- Policy auf dokument mit ihren InitPlans einmal je Statement). Faellt die
-- Layer-Abfrage der Belegansicht unter Last auf, ist die Alternative eine
-- denormalisierte `ablage_id` am Layer -- erst messen.

set search_path = dms, public;

-- ---------------------------------------------------------------------------
-- Die Ablagen eines bestimmten Benutzers -- fuer Pruefungen, die nicht unter
-- seiner Sitzung laufen (externe Einsicht: dort gibt es keinen Benutzer, nur
-- den, der die Einsicht gewaehrt hat). `meine_ablagen()` ist seither nur noch
-- der Aufruf fuer den angemeldeten Benutzer; die Regel steht einmal.
-- ---------------------------------------------------------------------------

create or replace function dms.ablagen_von(p_benutzer uuid)
returns uuid[]
language sql
stable
security definer
set search_path = dms, public
as $$
  with rollen as (
    select bro.rolle_id
      from benutzer_rolle_objekt bro
      join rolle r on r.id = bro.rolle_id and r.aktiv
     where bro.benutzer_id = p_benutzer
       and bro.gueltig_von <= current_date
       and (bro.gueltig_bis is null or bro.gueltig_bis >= current_date)
  )
  select coalesce(array_agg(distinct a.id), '{}'::uuid[])
    from ablage a
   -- Ein gesperrter Benutzer sieht nichts -- auch eine Einsicht, die er
   -- gewaehrt hat, reicht dann nichts mehr hinaus (wie eine Eingangsquelle
   -- unter gesperrtem Traeger).
   where a.mandant_id = (select b.mandant_id from benutzer b where b.id = p_benutzer and b.aktiv)
     and (
       not exists (
         select 1 from rolle_recht rr join rollen ro on ro.rolle_id = rr.rolle_id
          where rr.aktion = 'ansehen'
       )
       or exists (
         select 1
           from rolle_recht rr
           join rollen ro on ro.rolle_id = rr.rolle_id
          where rr.aktion = 'ansehen'
            and (rr.ablage_id is null or rr.ablage_id = a.id)
       )
     );
$$;

create or replace function dms.meine_ablagen()
returns uuid[]
language sql
stable
security definer
set search_path = dms, public
as $$
  select dms.ablagen_von(dms.mein_benutzer());
$$;

-- Nur fuer die beiden Aufrufer (beide security definer, laufen als
-- Eigentuemer). Fuer die Anwendung ist die Funktion gesperrt: Mit einer
-- fremden Kennung aufgerufen waere sie die erste Abfrage ohne Mandantenfilter
-- des Fragenden (vom Reviewer gefunden). PostgreSQL macht Funktionen
-- standardmaessig fuer public ausfuehrbar -- deshalb ein revoke, kein
-- weggelassener grant.
revoke execute on function dms.ablagen_von(uuid) from public, dms_app;

-- ---------------------------------------------------------------------------
-- Layer: Notizen, Stempeltexte, Schwaerzungen -- sichtbar, aenderbar und
-- anlegbar nur, wer den Beleg sieht. Damit gilt hier auch `eingeschraenkt`.
-- ---------------------------------------------------------------------------

drop policy if exists dokument_layer_lesen on dokument_layer;
create policy dokument_layer_lesen on dokument_layer
  for select
  using (exists (select 1 from dokument d where d.id = dokument_layer.dokument_id));

drop policy if exists dokument_layer_aendern on dokument_layer;
create policy dokument_layer_aendern on dokument_layer
  for update
  using (exists (select 1 from dokument d where d.id = dokument_layer.dokument_id));

drop policy if exists dokument_layer_anlegen on dokument_layer;
create policy dokument_layer_anlegen on dokument_layer
  for insert
  with check (
    mandant_id = (select dms.mein_mandant())
    and exists (select 1 from dokument d where d.id = dokument_layer.dokument_id)
  );

-- Das Positionsprotokoll der Stempel haengt am Layer.
drop policy if exists layer_position_ereignis_lesen on layer_position_ereignis;
create policy layer_position_ereignis_lesen on layer_position_ereignis
  for select
  using (exists (select 1 from dokument_layer l where l.id = layer_position_ereignis.layer_id));

-- ---------------------------------------------------------------------------
-- Aufgaben: Eine Aufgabe ist sichtbar, wenn der Lauf sichtbar ist -- und
-- der Lauf, wenn der Beleg sichtbar ist. Bis hierher stand daneben "oder sie
-- ist mir zugewiesen": Eine Aufgabe zu einem Beleg, den ich nicht sehen
-- darf, zaehlte damit im Zaehler und war auf `aufgabe` lesbar (die
-- Postfachliste verbindet den Beleg und zeigte sie nicht). Die Engine weist sie
-- weiter zu (das ist richtig: die Zustaendigkeit ist Konfiguration), aber
-- sehen kann sie erst, wer den Beleg sieht. `dms.aufgaben_zaehler` laeuft
-- ohne security definer und folgt damit -- der Zaehler zaehlt nicht mehr
-- als die Liste zeigt (CLAUDE.md: "Offen: zaehlt ohne Blick auf die Ablage"
-- ist damit geschlossen).
-- ---------------------------------------------------------------------------

drop policy if exists aufgabe_sicht on aufgabe;
create policy aufgabe_sicht on aufgabe
  for all
  using (exists (select 1 from dokument_lauf l where l.id = aufgabe.lauf_id))
  with check (exists (select 1 from dokument_lauf l where l.id = aufgabe.lauf_id));

-- ---------------------------------------------------------------------------
-- Ausgangsbuch: Ein Ausgang zu einem Beleg zeigt sich mit dem Beleg. Ohne
-- Beleg (Sammelmail) bleibt es beim Mandanten.
-- ---------------------------------------------------------------------------

drop policy if exists ausgang_sicht on ausgang;
create policy ausgang_sicht on ausgang
  for select
  using (
    mandant_id = (select dms.mein_mandant())
    and (dokument_id is null or exists (select 1 from dokument d where d.id = ausgang.dokument_id))
  );

drop policy if exists ausgang_wiederholen on ausgang;
create policy ausgang_wiederholen on ausgang
  for update
  using (
    mandant_id = (select dms.mein_mandant())
    and status = 'fehlgeschlagen'
    and (dokument_id is null or exists (select 1 from dokument d where d.id = ausgang.dokument_id))
  )
  with check (
    mandant_id = (select dms.mein_mandant())
    and (dokument_id is null or exists (select 1 from dokument d where d.id = ausgang.dokument_id))
  );

-- ---------------------------------------------------------------------------
-- Fehlerkorb: Lesen **und** Erledigen nur mit Sicht auf den Beleg --
-- "verworfen" ist ein Storno. Eintraege zu einem Stapel bleiben beim
-- Mandanten (ein Stapel hat noch keine Ablage).
-- ---------------------------------------------------------------------------

drop policy if exists verarbeitungsfehler_lesen on verarbeitungsfehler;
create policy verarbeitungsfehler_lesen on verarbeitungsfehler
  for select
  using (
    mandant_id = (select dms.mein_mandant())
    and (objekt_id is null or objekt_id = any ((select dms.meine_objekte())::uuid[]))
    and (dokument_id is null or exists (select 1 from dokument d where d.id = verarbeitungsfehler.dokument_id))
  );

drop policy if exists verarbeitungsfehler_erledigen on verarbeitungsfehler;
create policy verarbeitungsfehler_erledigen on verarbeitungsfehler
  for update
  using (
    mandant_id = (select dms.mein_mandant())
    and (objekt_id is null or objekt_id = any ((select dms.meine_objekte())::uuid[]))
    and (dokument_id is null or exists (select 1 from dokument d where d.id = verarbeitungsfehler.dokument_id))
  );

-- ---------------------------------------------------------------------------
-- Kreditorvorschlag: Name, USt-IdNr. und IBAN eines Rechnungsstellers gehoeren
-- zum Beleg, aus dem sie gelesen wurden.
-- ---------------------------------------------------------------------------

drop policy if exists kreditor_vorschlag_lesen on kreditor_vorschlag;
create policy kreditor_vorschlag_lesen on kreditor_vorschlag
  for select
  using (
    mandant_id = (select dms.mein_mandant())
    and exists (select 1 from dokument d where d.id = kreditor_vorschlag.dokument_id)
  );

drop policy if exists kreditor_vorschlag_entscheiden on kreditor_vorschlag;
create policy kreditor_vorschlag_entscheiden on kreditor_vorschlag
  for update
  using (
    (select dms.darf_stammdaten())
    and mandant_id = (select dms.mein_mandant())
    and exists (select 1 from dokument d where d.id = kreditor_vorschlag.dokument_id)
  )
  with check (
    (select dms.darf_stammdaten())
    and mandant_id = (select dms.mein_mandant())
    and exists (select 1 from dokument d where d.id = kreditor_vorschlag.dokument_id)
  );

-- ---------------------------------------------------------------------------
-- Loeschliste und endgueltiges Loeschen: security definer mit Mandantenfilter
-- von Hand, weil eingeschraenkte Belege sonst unloeschbar waeren -- jetzt
-- zusaetzlich auf die Ablagen des Loeschenden begrenzt. `eingeschraenkt`
-- bleibt bewusst ausser Acht: Das ist der Grund fuer den security definer.
-- ---------------------------------------------------------------------------

create or replace function dms.loeschfaellig(p_stichtag date default current_date, p_grenze integer default 500)
returns table (dokument_id uuid, grund text, aufbewahrung_bis date, archiviert_am date, belegart text, objektnummer text)
language sql
stable
security definer
set search_path = dms, public
as $$
  select a.dokument_id,
         case when exists (
                select 1 from einschraenkung e
                 where e.dokument_id = a.dokument_id
                   and e.aufgehoben_am is null
                   and e.geloescht_am is null)
              then 'loeschanspruch' else 'fristablauf' end,
         a.aufbewahrung_bis,
         a.archiviert_am::date,
         d.belegart,
         o.objektnummer
    from archiv_eintrag a
    join dokument d on d.id = a.dokument_id
    left join objekt o on o.id = d.objekt_id
   -- Mandantenfilter von Hand, weil `security definer` die RLS umgeht --
   -- dieselbe Auflage wie bei dms.loeschkandidaten. Dazu die Ablagen des
   -- Fragenden: Wer eine Ablage nicht sieht, loescht auch nicht darin.
   where d.mandant_id = dms.mein_mandant()
     and d.ablage_id = any (dms.meine_ablagen())
     and a.aufbewahrung_bis < p_stichtag
     and not a.loeschsperre
   -- Loeschanspruecke zuerst: Dort wartet jemand auf eine Antwort.
   order by 2, a.aufbewahrung_bis
   limit p_grenze;
$$;

create or replace function dms.dokument_endgueltig_loeschen(p_dokument_id uuid)
returns boolean
language plpgsql
security definer
set search_path = dms, public
as $$
declare
  eintrag record;
begin
  if not dms.darf('stammdaten_pflegen') then
    raise exception
      'Endgueltiges Loeschen ist Teil der Stammdatenpflege. Dieses Recht '
      'fehlt.';
  end if;

  select a.dokument_id, a.aufbewahrung_bis, a.archiviert_am::date as archiviert_am,
         a.hash_sha256, a.storage_fassung, d.mandant_id,
         (select f.storage_key from dokument_datei f
           where f.dokument_id = a.dokument_id and f.variante = 'original'
           limit 1) as storage_key,
         exists (select 1 from einschraenkung e
                  where e.dokument_id = a.dokument_id
                    and e.aufgehoben_am is null and e.geloescht_am is null) as anspruch
    into eintrag
    from archiv_eintrag a
    join dokument d on d.id = a.dokument_id
   -- Mandantenfilter von Hand: `security definer` umgeht die RLS, und ein
   -- Loeschen ueber die Mandantengrenze waere der schlimmste denkbare Fehler.
   -- Und die Ablage: Wer sie nicht sieht, loescht nicht darin.
   where a.dokument_id = p_dokument_id
     and d.mandant_id = dms.mein_mandant()
     and d.ablage_id = any (dms.meine_ablagen());

  if not found then
    return false;
  end if;

  if not dms.loeschung_faellig(p_dokument_id) then
    raise exception
      'Der Beleg ist noch aufzubewahren (bis %) oder traegt eine '
      'Loeschsperre.', eintrag.aufbewahrung_bis;
  end if;

  insert into loeschung (dokument_id, mandant_id, grund, archiviert_am,
                         aufbewahrung_bis, hash_sha256, storage_key,
                         storage_fassung, geloescht_von)
  values (p_dokument_id, eintrag.mandant_id,
          case when eintrag.anspruch then 'loeschanspruch' else 'fristablauf' end,
          eintrag.archiviert_am, eintrag.aufbewahrung_bis, eintrag.hash_sha256,
          eintrag.storage_key, eintrag.storage_fassung, dms.mein_benutzer());

  /*
   * Die Einschraenkung wird als erledigt vermerkt, bevor sie mitgeloescht
   * wird -- der Vorgang "Loeschantrag bearbeitet" bleibt damit im Protokoll
   * derselben Transaktion nachvollziehbar.
   */
  update einschraenkung set geloescht_am = now()
   where dokument_id = p_dokument_id and geloescht_am is null;

  delete from dokument where id = p_dokument_id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Externe Einsicht: Es gibt dort keinen Benutzer, nur den, der sie gewaehrt
-- hat (`erstellt_von`, von dms.einsicht_gewaehren gesetzt). Hinaus geht nur,
-- was er selbst sieht -- Objekt war schon die Grenze, die Ablage kommt dazu.
-- `einsicht_darf_beleg` fragt dieselbe Funktion, die Regel steht einmal.
-- Eine Gewaehrung ohne Ersteller (gibt es im Code nicht) reicht nichts
-- hinaus: `ablagen_von(null)` ist leer.
-- ---------------------------------------------------------------------------

create or replace function dms.einsicht_belege(p_gewaehrung_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table (dokument_id uuid, eingang_am timestamptz, belegart text, rechnungsnummer text, brutto numeric, kreditor text, leistung_von date, leistung_bis date)
language plpgsql
stable
security definer
set search_path = dms, public
as $$
declare
  g        record;
  ablagen  uuid[];
begin
  select * into g from einsicht_gewaehrung eg
   where eg.id = p_gewaehrung_id
     and eg.widerrufen_am is null
     and eg.gueltig_von <= current_date
     and eg.gueltig_bis >= current_date;

  if not found then
    return;
  end if;

  ablagen := dms.ablagen_von(g.erstellt_von);

  if g.empfaenger_typ = 'mieter' then
    return query
      select b.dokument_id, b.eingang_am, b.belegart,
             f.rechnungsnummer, f.brutto, k.name,
             b.leistung_von, b.leistung_bis
        from dms.belege_fuer_mieter(g.person_id, g.objekt_id, p_limit, p_offset) b
        join dokument d on d.id = b.dokument_id
        left join rechnung_fakten f on f.dokument_id = d.id
        left join kreditor k on k.id = f.kreditor_id
       where not d.eingeschraenkt
         and d.status <> 'storniert'
         and d.ablage_id = any (ablagen);
    return;
  end if;

  return query
    select d.id, d.eingang_am, d.belegart,
           f.rechnungsnummer, f.brutto, k.name,
           d.leistung_von, d.leistung_bis
      from dokument d
      left join rechnung_fakten f on f.dokument_id = d.id
      left join kreditor k on k.id = f.kreditor_id
     where d.objekt_id = g.objekt_id
       and not d.eingeschraenkt
       and d.status <> 'storniert'
       and d.ablage_id = any (ablagen)
       and (g.umfang <> 'vorgang' or d.vorgang_id = g.vorgang_id)
       and (g.umfang <> 'wirtschaftsjahr' or f.wirtschaftsjahr = g.wirtschaftsjahr)
     order by d.eingang_am desc
     limit p_limit offset p_offset;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pflichtstufen: eine Regel, eine Stelle -- fuer die Zahlungssperre und fuer
-- `fehlendePflichtstempel` in der Engine. Bis hierher zaehlte `entfallen`
-- ueberall als "durch". Das stimmte, solange `entfallen` nur "Betragsgrenze
-- greift nicht" hiess. Seit der Rueckgabe heisst es auch "durch eine
-- Rueckgabe abgebrochen" -- und eine Pflichtstufe, die zurueckgegeben hat,
-- hat nicht entschieden (vom Reviewer gefunden). Deshalb: offen schlaegt
-- erledigt (nach einer Rueckgabe liegt neben der alten erledigten eine neue
-- offene Aufgabe), erledigt ist durch, und `entfallen` ist nur durch, wenn
-- die Stufe fuer den Betrag des Belegs nicht gilt -- dieselbe Regel wie
-- `stufeGiltFuer` im Baum; ohne Betrag gilt jede Stufe. Keine Reihenfolge
-- der Zeilen: `now()` steht in einer Transaktion still.
-- ---------------------------------------------------------------------------

create or replace function dms.pflichtstufen_offen(p_lauf_id uuid)
returns table (stufe_id uuid, bezeichnung text, stufentyp text)
language sql
stable
set search_path = dms, public
as $$
  select s.id, s.bezeichnung, s.stufentyp
    from dokument_lauf l
    join prozessstufe s on s.definition_id = l.definition_id
    left join rechnung_fakten f on f.dokument_id = l.dokument_id
    left join lateral (
      select bool_or(a.status in ('offen','in_arbeit')) as offen,
             bool_or(a.status = 'erledigt')              as erledigt,
             bool_or(a.status = 'entfallen')             as entfallen
        from aufgabe a
       where a.lauf_id = l.id and a.stufe_id = s.id
    ) st on true
   where l.id = p_lauf_id
     and s.pflicht
     and not (
       not coalesce(st.offen, false)
       and (coalesce(st.erledigt, false)
            or (coalesce(st.entfallen, false)
                and f.brutto is not null
                and ((s.betrag_von is not null and f.brutto < s.betrag_von)
                  or (s.betrag_bis is not null and f.brutto > s.betrag_bis))))
     )
   order by s.reihenfolge;
$$;

grant execute on function dms.pflichtstufen_offen(uuid) to dms_app;

-- Die Zahlungssperre (Migration 20260927100000), Schritt 2 ueber die
-- gemeinsame Regel; alles andere unveraendert.
create or replace function dms.zahlung_moeglich(p_dokument_id uuid)
returns table (moeglich boolean, hindernis text)
language plpgsql
stable
set search_path = dms, public
as $$
declare
  lauf         record;
  offene       integer;
  ungueltige   integer;
  hart         text;
  weg          record;
  bank         integer;
begin
  select l.id, l.status, d.status as dokument_status, d.belegart
    into lauf
    from dokument_lauf l
    join dokument d on d.id = l.dokument_id
   where l.dokument_id = p_dokument_id;

  if not found then
    return query select false, 'Zu diesem Beleg laeuft kein Ablauf.'::text;
    return;
  end if;

  if lauf.dokument_status = 'abgelehnt' then
    return query select false, 'Der Beleg ist abgelehnt.'::text;
    return;
  end if;

  -- 0. Die Belegart. Eine Mahnung wird nie separat bezahlt -- bezahlt wird
  --    die Rechnung, auf die sie sich bezieht (Konzept 14).
  if lauf.belegart = 'mahnung' then
    return query select false,
      'Eine Mahnung wird nie separat bezahlt -- bezahlt wird die Rechnung, '
      'auf die sie sich bezieht.'::text;
    return;
  end if;

  -- 1. Gueltige Stempel. Zuerst, weil eine nachtraegliche Aenderung alle
  --    weiteren Pruefungen bedeutungslos macht.
  select count(*) into ungueltige
    from dms.gueltige_freigaben(lauf.id) g where not g.gueltig;

  if ungueltige > 0 then
    return query select false,
      'Die freigaberelevanten Daten haben sich nach der Freigabe geaendert. '
      'Die betroffenen Stufen muessen erneut durchlaufen werden.'::text;
    return;
  end if;

  -- 2. Jede Pflichtstufe ist durch (dms.pflichtstufen_offen). Die
  --    Zahlungsstufe selbst zaehlt nicht -- sie ist ja gerade die, an der
  --    gefragt wird.
  select count(*) into offene
    from dms.pflichtstufen_offen(lauf.id) p
   where p.stufentyp <> 'zahlung';

  if offene > 0 then
    return query select false,
      'Es sind noch Pflichtstufen offen.'::text;
    return;
  end if;

  -- 3. Summenzwang.
  if not coalesce(dms.kontierung_summe_stimmt(p_dokument_id), false) then
    return query select false,
      'Die Kontierung ergibt nicht den Rechnungsbetrag.'::text;
    return;
  end if;

  -- 4. Harte Plausibilitaetsbefunde.
  select b.hinweis into hart
    from plausibilitaet_befund b
   where b.dokument_id = p_dokument_id and b.schwere = 'hart'
   order by b.erkannt_am
   limit 1;

  if hart is not null then
    return query select false, hart;
    return;
  end if;

  -- 5. Bankdaten, wenn der Weg sie verlangt.
  select z.* into weg
    from dokument d
    join objekt o on o.id = d.objekt_id
    join zahlungsweg z on z.id = o.zahlungsweg_id
   where d.id = p_dokument_id;

  if not found then
    return query select false,
      'Am Objekt ist kein Zahlungsweg hinterlegt.'::text;
    return;
  end if;

  if not weg.aktiv then
    return query select false,
      ('Der Zahlungsweg "' || weg.name || '" ist nicht aktiv.')::text;
    return;
  end if;

  if weg.bankdaten_pflicht then
    select count(*) into bank
      from rechnung_fakten f
      join kreditor_bankverbindung kb on kb.kreditor_id = f.kreditor_id
     where f.dokument_id = p_dokument_id and kb.status = 'verifiziert';

    if bank = 0 then
      return query select false,
        'Es gibt keine verifizierte Bankverbindung zum Kreditor.'::text;
      return;
    end if;
  end if;

  return query select true, null::text;
end;
$$;
