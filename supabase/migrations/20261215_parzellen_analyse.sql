-- Parzellen-Radar: Auswertung der Rohdaten (geo_*) zu Opportunitäten in public.parzellen. Rein additiv.
-- Aufruf: select public.parzellen_analysieren();
--
-- Regeln (Entscheid Remo 15.12.2026: alle drei Typen, EFH 5.5 Zi muss Platz haben, nicht viel grösser, nur Eigentum):
-- - nur Wohnzonen mit höchstens 3 Vollgeschossen (ZH: Kürzel W, WG oder L mit Geschosszahl; SG: Wohnzone, Wohn-Gewerbezone)
-- - Uster ohne Nänikon (8606) und Wermatswil (8615); Stäfa inkl. Uerikon; Rapperswil-Jona ganz
-- - Platz für EFH: AZ × Fläche >= 140 m² Geschossfläche, sonst BMZ × Fläche >= 600 m³, sonst Fläche >= 350 m²
-- - unbebaut: kein Hauptgebäude (>= 40 m² oder Wohnbau) auf der Parzelle, 300 bis 1'200 m², Form erlaubt Kreis mit 7 m Radius
-- - abbruch: genau ein Wohnhaus mit höchstens 2 Wohnungen, Baujahr bis 1975, 300 bis 899 m²
-- - abparzellierung: genau ein Wohnhaus mit höchstens 2 Wohnungen, 900 bis 4'000 m², abtrennbar
--   (Fläche minus max(450 m², 3 × Gebäudefläche)) mind. 330 m², höchstens 600 m² gerechnet, freier Kreis mit 8 m Radius
-- - Landwert = (Teil-)Fläche × Ø-Preis der Gemeinde (public.landpreise); über CHF 2 Mio. fällt weg
-- Score 0 bis 100: Budget 35, Grösse 20, Typ 20, Zone 15, Form 10.

create or replace function public.parzellen_platz_efh(p_flaeche numeric, p_az numeric, p_bmz numeric) returns boolean
language sql immutable as $$
  select case
    when p_az is not null and p_az > 0 then p_flaeche * p_az / 100 >= 140
    when p_bmz is not null and p_bmz > 0 then p_flaeche * p_bmz >= 600
    else p_flaeche >= 350 end
$$;

create or replace function public.parzellen_analysieren() returns jsonb
language plpgsql security definer set search_path = public, extensions
set statement_timeout = '600s' as $$
declare
  v_start timestamptz := now();
  v_neu int; v_total int; v_inaktiv int;
begin
  create temp table _kand on commit drop as
  with par as (
    select p.egrid, p.bfs, p.nummer, p.flaeche, p.geom, st_pointonsurface(p.geom) as pt
    from geo_parzellen p
    where p.bfs in (198, 158, 3340) and p.flaeche between 280 and 4000
  ),
  par2 as (
    select par.* from par
    where not exists (select 1 from geo_gebiete g where g.art = 'plz_aus' and st_contains(g.geom, par.pt))
  ),
  mitzone as (
    select par2.*, z.abk, z.bezeichnung, z.az,
      coalesce(z.bmz, case when z.az is null then replace(substring(z.abk from '^[A-Z]+[0-9]/([0-9]+[.,][0-9]+)'), ',', '.')::numeric end) as bmz,
      z.geschosse, z.ueberbauung
    from par2
    join lateral (
      select z.* from geo_zonen z
      where z.bfs = par2.bfs and st_contains(z.geom, par2.pt)
        and ((z.quelle like 'ZH%' and z.abk ~ '^(W|WG|L)[0-9]') or (z.quelle like 'SG%' and z.bezeichnung ~ '(Wohnzone|Wohn-Gewerbezone)'))
      order by st_area(z.geom) limit 1
    ) z on true
    where coalesce(z.geschosse, 2) <= 3 and coalesce(z.ueberbauung, '') <> 'Technischer Rest'
  ),
  geb as (
    select m.egrid,
      coalesce(jsonb_agg(jsonb_build_object(
        'egid', g.egid, 'flaeche', round(st_area(g.geom)), 'baujahr', w.gbauj, 'periode', w.gbaup, 'wohnungen', w.ganzwhg,
        'klasse', w.gklas, 'kategorie', w.gkat, 'geschosse', w.gastw, 'adresse', w.adresse
      ) order by st_area(g.geom) desc) filter (where g.id is not null), '[]'::jsonb) as liste,
      count(g.id) filter (where st_area(g.geom) >= 40 or w.gkat in (1020, 1030, 1040)) as haupt,
      coalesce(sum(st_area(g.geom)) filter (where g.id is not null), 0)::numeric as grund,
      st_union(g.geom) filter (where g.id is not null) as gu
    from mitzone m
    left join geo_gebaeude g on g.bfs = m.bfs and st_intersects(g.geom, m.geom)
      and st_area(st_intersection(g.geom, m.geom)) > 0.5 * st_area(g.geom)
    left join geo_gwr w on w.egid = g.egid
    group by m.egrid
  ),
  basis as (
    select m.*, geb.liste, geb.haupt, geb.grund, geb.gu,
      (geb.liste -> 0) as hg,
      lp.m2_preis, lp.gemeinde
    from mitzone m join geb using (egrid) join landpreise lp on lp.bfs = m.bfs
  ),
  typisiert as (
    select b.*,
      case
        when b.haupt = 0 and b.grund < 60 and b.flaeche between 300 and 1200 then 'unbebaut'
        when b.haupt = 1 and coalesce((b.hg ->> 'wohnungen')::int, 1) <= 2
             and coalesce((b.hg ->> 'kategorie')::int, 1020) in (1020, 1030) and b.flaeche >= 900 then 'abparzellierung'
        when b.haupt = 1 and coalesce((b.hg ->> 'wohnungen')::int, 1) <= 2
             and coalesce((b.hg ->> 'kategorie')::int, 1020) in (1020, 1030) and b.flaeche between 300 and 899
             and (coalesce((b.hg ->> 'baujahr')::int, 0) between 1 and 1975
                  or ((b.hg ->> 'baujahr') is null and coalesce((b.hg ->> 'periode')::int, 9999) <= 8014)) then 'abbruch'
        else null end as typ
    from basis b
  ),
  flaechen as (
    select t.*,
      (case when t.typ = 'abparzellierung' then least(t.flaeche - greatest(450, t.grund * 3), 600) else t.flaeche end)::numeric as nutzflaeche
    from typisiert t where t.typ is not null
  ),
  formen as (
    select f.*,
      case
        when f.typ = 'abparzellierung' then (st_maximuminscribedcircle(st_difference(f.geom, st_buffer(f.gu, 4)))).radius
        else (st_maximuminscribedcircle(f.geom)).radius end as radius
    from flaechen f
    where (f.typ <> 'abparzellierung' or f.nutzflaeche >= 330)
      and public.parzellen_platz_efh(f.nutzflaeche, f.az, f.bmz)
  ),
  gewertet as (
    select f.*,
      round(f.nutzflaeche * f.m2_preis, -3) as landwert,
      (select jsonb_build_object('adresse', w.adresse, 'plz', w.plz, 'ort', w.ort)
         from geo_gwr w where w.bfs = f.bfs and st_dwithin(w.geom, f.pt, 400) order by w.geom <-> f.pt limit 1) as nah
    from formen f
    where f.radius >= case when f.typ = 'abparzellierung' then 8 else 7 end
  )
  select g.*,
    case when g.landwert <= 1000000 then 35 when g.landwert <= 1100000 then 30 when g.landwert <= 1250000 then 22 when g.landwert <= 1400000 then 14 else 5 end as s_budget,
    case when g.nutzflaeche between 380 and 650 then 20 when g.nutzflaeche between 320 and 800 then 12 else 5 end as s_groesse,
    case g.typ when 'unbebaut' then (case when g.ueberbauung = 'Ueberbaut' then 12 else 20 end) when 'abbruch' then 14 else 9 end as s_typ,
    case when g.geschosse is null then 10 when g.geschosse <= 2 then 15 else 8 end as s_zone,
    case when g.radius >= 10 then 10 when g.radius >= 8 then 7 when g.radius >= 7 then 4 else 2 end as s_form
  from gewertet g
  where g.landwert <= 2000000;

  insert into parzellen as p (egrid, typ, bfs, gemeinde, ortschaft, plz, nummer, adresse, flaeche, teilflaeche, zone, zone_bez, az, bmz, geschosse,
    ueberbauung, gebaeude, lat, lng, umriss, landwert, m2_preis, budget, score, score_detail, aktiv, zuletzt_gesehen_am)
  select k.egrid, k.typ, k.bfs, k.gemeinde, k.nah ->> 'ort', (k.nah ->> 'plz')::int, k.nummer,
    case when k.typ = 'unbebaut' then case when k.nah ->> 'adresse' is not null then 'bei ' || (k.nah ->> 'adresse') else null end
         else coalesce(k.hg ->> 'adresse', k.nah ->> 'adresse') end,
    k.flaeche, case when k.typ = 'abparzellierung' then round(k.nutzflaeche) else null end,
    k.abk, k.bezeichnung, k.az, k.bmz, k.geschosse, k.ueberbauung, k.liste,
    st_y(st_transform(k.pt, 4326)), st_x(st_transform(k.pt, 4326)),
    st_asgeojson(st_transform(st_simplifypreservetopology(k.geom, 0.3), 4326), 6)::jsonb,
    k.landwert, k.m2_preis,
    case when k.landwert <= 1100000 then 'im_budget' when k.landwert <= 1400000 then 'knapp' else 'darueber' end,
    k.s_budget + k.s_groesse + k.s_typ + k.s_zone + k.s_form,
    jsonb_build_object(
      'score', k.s_budget + k.s_groesse + k.s_typ + k.s_zone + k.s_form,
      'stand', to_char(now(), 'YYYY-MM-DD'),
      'radius', round(k.radius::numeric, 1), 'nutzflaeche', round(k.nutzflaeche),
      'hinweise', to_jsonb(array_remove(array[
        case when k.ueberbauung = 'Ueberbaut' then 'Im Zonenplan als überbaut geführt (evtl. Garten oder Parkplatz einer Nachbarliegenschaft)' end,
        case when k.geschosse = 3 then '3-geschossige Zone: Land eher für Mehrfamilienhaus bewertet' end,
        case when k.typ = 'abparzellierung' then 'Teilung braucht Zustimmung des Eigentümers und eine Baubewilligung für die neue Parzelle' end
      ], null)),
      'faktoren', jsonb_build_array(
        jsonb_build_object('name', 'Budget', 'punkte', k.s_budget, 'max', 35, 'text', 'Landwert ca. CHF ' || replace(to_char(k.landwert, 'FM9,999,999'), ',', '''') || ' (' || round(k.nutzflaeche) || ' m² × ' || round(k.m2_preis) || ')'),
        jsonb_build_object('name', 'Grösse', 'punkte', k.s_groesse, 'max', 20, 'text', round(k.nutzflaeche) || ' m², ideal 380 bis 650 m² für ein EFH mit 5.5 Zi'),
        jsonb_build_object('name', 'Typ', 'punkte', k.s_typ, 'max', 20, 'text', case k.typ when 'unbebaut' then 'Unbebaut, sofort bebaubar' when 'abbruch' then 'Abbruchobjekt, Rückbau nötig' else 'Abparzellierung, Teilung nötig' end),
        jsonb_build_object('name', 'Zone', 'punkte', k.s_zone, 'max', 15, 'text', coalesce(k.abk, '?') || coalesce(' · ' || k.bezeichnung, '')),
        jsonb_build_object('name', 'Form', 'punkte', k.s_form, 'max', 10, 'text', 'Grösster freier Kreis ' || round(k.radius::numeric * 2) || ' m Durchmesser')
      )
    ),
    true, now()
  from _kand k
  on conflict (egrid) do update set
    typ = excluded.typ, gemeinde = excluded.gemeinde, ortschaft = excluded.ortschaft, plz = excluded.plz, nummer = excluded.nummer, adresse = excluded.adresse,
    flaeche = excluded.flaeche, teilflaeche = excluded.teilflaeche, zone = excluded.zone, zone_bez = excluded.zone_bez, az = excluded.az, bmz = excluded.bmz,
    geschosse = excluded.geschosse, ueberbauung = excluded.ueberbauung, gebaeude = excluded.gebaeude, lat = excluded.lat, lng = excluded.lng, umriss = excluded.umriss,
    landwert = excluded.landwert, m2_preis = excluded.m2_preis, budget = excluded.budget, score = excluded.score, score_detail = excluded.score_detail,
    aktiv = true, zuletzt_gesehen_am = now();

  select count(*) into v_total from _kand;
  select count(*) into v_neu from parzellen where gefunden_am >= v_start;
  -- Nicht mehr gefunden (z.B. inzwischen überbaut): nur unbearbeitete ausblenden, nichts löschen
  update parzellen set aktiv = false where zuletzt_gesehen_am < v_start and status = 'neu' and aktiv;
  get diagnostics v_inaktiv = row_count;

  insert into lauf_protokoll (makler, geprueft, anzahl_inserate, neue, geaendert, fehler, gestartet_am, beendet_am)
  values ('Parzellen Analyse', true, v_total, v_neu, v_inaktiv, null, v_start, now());

  return jsonb_build_object('kandidaten', v_total, 'neu', v_neu, 'ausgeblendet', v_inaktiv,
    'nach_typ', (select jsonb_object_agg(typ, n) from (select typ, count(*) n from parzellen where aktiv group by typ) x));
end $$;

revoke execute on function public.parzellen_analysieren() from public, anon, authenticated;
