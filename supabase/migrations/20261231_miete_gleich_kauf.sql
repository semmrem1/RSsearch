-- Miete und Kauf gleich behandeln (Entscheid Remo 31.12.2026). Nur additiv, kein drop/delete.
-- Mietprojekte: phase 'miete', Stand als Markierung vorne in notiz ([MIETE:geplant] usw.), preis_ab = Bruttomiete pro Monat.

create or replace function public.miet_stand(p_notiz text) returns text language sql immutable as
$f$ select coalesce(substring(p_notiz from '^\[MIETE:([a-z]+)\]'), 'geplant') $f$;

create or replace function public.neubau_vor_start(p_phase text, p_notiz text) returns boolean language sql immutable set search_path to 'public' as
$f$ select p_phase = 'geplant' or (p_phase = 'miete' and public.miet_stand(p_notiz) in ('geplant', 'bewilligt', 'bau')) $f$;
comment on function public.neubau_vor_start(text, text) is 'Projekt noch vor dem Verkaufs- bzw. Vermietungsstart';

-- Hilfsfunktion nur für diese Migration: Stellen in der Live-Definition ersetzen, Abbruch falls eine fehlt
create function pg_temp.ersetzen(p_fn regprocedure, p_alt text[], p_neu text[]) returns void language plpgsql as $f$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. array_length(p_alt, 1) loop
    if position(p_alt[i] in d) = 0 then raise exception 'Stelle % fehlt in %', i, p_fn; end if;
    d := replace(d, p_alt[i], p_neu[i]);
  end loop;
  execute d;
end $f$;

-- 1. Score "Passt zu uns" für Mietprojekte (Bruttomiete bis 4'000, ab 110 m2)
select pg_temp.ersetzen('public.neubau_score_rechnen(public.neubauprojekte)'::regprocedure,
  array[
    'budget constant bigint := 2500000;',
    'if p.phase in (''ausverkauft'', ''miete'') then',
    '''Nur Miete, kein Kauf möglich''',
    'elsif p.preis_ab > budget then',
    'fb >= 115',
    'Minimum von 115 m²''',
    'f := f || jsonb_build_object(''name'', ''Phase'''
  ],
  array[
    'miete constant boolean := p.phase = ''miete''; stand constant text := public.miet_stand(p.notiz); mind constant int := case when p.phase = ''miete'' then 110 else 115 end;
  budget constant bigint := case when p.phase = ''miete'' then 4000 else 2500000 end;',
    'if p.phase = ''ausverkauft'' or (miete and stand = ''vermietet'') then',
    '''Vermietet, nichts mehr frei''',
    'elsif miete then
    pts := case when p.preis_ab > budget then 0 when coalesce(p.preis_bis, p.preis_ab) <= 3500 then 25 when p.preis_ab <= 3500 then 20 else 15 end;
    txt := ''ab CHF '' || public.chf_text(p.preis_ab) || '' pro Monat, '' || case when p.preis_ab > budget then ''über der Grenze von CHF 4''''000'' when p.preis_ab > 3500 then ''an der Grenze von CHF 4''''000'' else ''im Budget'' end;
  elsif p.preis_ab > budget then',
    'fb >= mind',
    'Minimum von '' || mind || '' m²''',
    'if miete then
    pts := case stand when ''vermietung'' then 20 when ''vormerkung'' then 16 else 10 end;
    txt := case stand when ''vermietung'' then ''In Vermietung, jetzt bewerben'' when ''vormerkung'' then ''Vormerkung offen, früh dabei sein möglich'' else ''Erst geplant, Vermietung noch nicht gestartet; Chance, früh dabei zu sein'' end;
  end if;
  f := f || jsonb_build_object(''name'', ''Phase'''
  ]);
create or replace trigger neubauprojekte_score before insert or update of phase, typ, zimmer_von, zimmer_bis, flaeche_von, flaeche_bis, preis_ab, preis_bis, gemeinde, claude_lage, claude_fazit, notiz
  on public.neubauprojekte for each row execute function public.neubau_score_trigger();

-- 2. "Kontakt sinnvoll", Push und Erinnerungen
select pg_temp.ersetzen('public.neubau_kontakt_trigger()'::regprocedure,
  array['if new.phase = ''geplant'' then', '''Vermarkter gefunden: '' || new.vermarkter'],
  array['if public.neubau_vor_start(new.phase, new.notiz) then', 'case when new.phase = ''miete'' then ''Vermieter'' else ''Vermarkter'' end || '' gefunden: '' || new.vermarkter']);
select pg_temp.ersetzen('public.neubau_kontakt_melden()'::regprocedure, array['and phase = ''geplant'''], array['and public.neubau_vor_start(phase, notiz)']);
select pg_temp.ersetzen('public.neubau_erinnerungen_senden()'::regprocedure,
  array['phase not in (''ausverkauft'', ''miete'', ''uninteressant'')', '''/radar'''],
  array['phase not in (''ausverkauft'', ''uninteressant'') and not (phase = ''miete'' and public.miet_stand(notiz) = ''vermietet'')', '''/projekte''']);
select pg_temp.ersetzen('public.neubau_kontaktiert(uuid, text)'::regprocedure,
  array['if v.phase = ''geplant'' then', 'elsif v.phase = ''vormerkung'' then'],
  array['if public.neubau_vor_start(v.phase, v.notiz) then', 'elsif v.phase = ''vormerkung'' or (v.phase = ''miete'' and public.miet_stand(v.notiz) = ''vormerkung'') then']);

create or replace function public.neubau_kontakt_standard() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if new.naechster_kontakt is null and new.kontaktiert_am is null and new.interessent_seit is null
     and (new.phase = 'vormerkung' or public.neubau_vor_start(new.phase, new.notiz) or (new.phase = 'miete' and public.miet_stand(new.notiz) = 'vormerkung')) then
    new.naechster_kontakt := current_date;
  end if;
  return new;
end $f$;
create or replace function public.neubau_kontakt_phase() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if new.interessent_seit is null and public.neubau_vor_start(old.phase, old.notiz) and (
       (new.phase is distinct from old.phase and new.phase in ('vormerkung', 'verkauf'))
       or (new.phase = 'miete' and public.miet_stand(new.notiz) in ('vormerkung', 'vermietung'))) then
    new.naechster_kontakt := current_date;
    new.erinnert_am := null;
  end if;
  return new;
end $f$;
create or replace trigger neubau_kontakt_phase before update of phase, notiz on public.neubauprojekte for each row execute function public.neubau_kontakt_phase();

-- 3. Frühwarnung: Prognose und täglicher Rhythmus auch für Mietprojekte
select pg_temp.ersetzen('public.neubau_fruehwarnung_aktualisieren()'::regprocedure,
  array['(b.vermarktung in (''miete'', ''eigenbedarf'') or b.bauherr_typ in (''oeffentlich'', ''gemeinnuetzig''))', 'eher_miete', 'where p.phase = ''geplant''', 'where phase <> ''geplant'' and'],
  array['b.vermarktung = ''eigenbedarf''', 'eigenbedarf', 'where public.neubau_vor_start(p.phase, p.notiz)', 'where not public.neubau_vor_start(phase, notiz) and']);

-- 4. Baugesuche: Mietwohnungsbau im Fokus statt ausgeblendet (ohne Alters-, Sozial-, Not- und Studentenwohnungen)
create or replace function public.baugesuch_miete_relevant(b public.baugesuche) returns boolean language sql immutable as $f$
  select coalesce(b.vermarktung, '') = 'miete' and coalesce(b.kategorie, '') in ('mfh', 'ueberbauung', 'reihen')
    and concat_ws(' ', b.beschreibung, b.bauherr) !~* 'asyl|notwohn|notunterk|sozialwohn|alterswohn|pflegeheim|altersheim|baracke|student' $f$;
create or replace function public.baugesuche_miete_trigger() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if new.einstufung = 'irrelevant' and new.klassifiziert_von is distinct from 'manuell' and public.baugesuch_miete_relevant(new) then new.einstufung := 'fokus'; end if;
  return new;
end $f$;
create or replace trigger baugesuche_miete before insert or update of einstufung, vermarktung, kategorie on public.baugesuche for each row execute function public.baugesuche_miete_trigger();
update public.baugesuche b set einstufung = 'fokus' where b.einstufung = 'irrelevant' and b.klassifiziert_von is distinct from 'manuell' and public.baugesuch_miete_relevant(b);

-- 5. Score 0 bis 100 für Mietinserate
create or replace function public.objekt_score_miete(o public.objekte) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
declare
  h public.haushalt%rowtype; g public.gemeinden%rowtype; p record; st jsonb;
  f jsonb := '[]'::jsonb; hinweise text[] := array[]::text[];
  mt numeric := o.preis_chf; fl numeric := o.flaeche_m2; zi numeric := o.zimmer; jahr int := extract(year from current_date)::int;
  pts numeric; total numeric := 0; cap numeric := 100; faktor numeric := 1; txt text; v_kanton text;
  m2 numeric; med numeric; n int; ratio numeric; netto_arr numeric[] := array[]::numeric[]; weitere numeric; betrag numeric;
  st_dies numeric; st_min numeric; st_max numeric; pz_avg numeric; pz_n int; neg_n int; neg_wer text;
begin
  select * into h from public.haushalt where id = 1;
  select g2.* into g from public.gemeinden g2 left join public.ortschaften ol on ol.gemeinde = g2.name where g2.name = o.ort or ol.ort = o.ort limit 1;
  v_kanton := coalesce(g.kanton, o.kanton);

  if mt > 4000 then pts := 0; cap := 45;
  elsif mt > 3500 then pts := round(15 - 9 * (mt - 3500) / 500, 1);
  elsif mt > 2500 then pts := round(30 - 15 * (mt - 2500) / 1000, 1);
  else pts := 30; end if;
  f := f || jsonb_build_object('name', 'Miete', 'punkte', pts, 'max', 30, 'text', 'CHF ' || public.chf_text(mt) || ' pro Monat'
    || case when mt > 4000 then ', über der Grenze von CHF 4''000: Score auf 45 begrenzt' when mt > 3500 then ', an der Grenze von CHF 4''000' else ', im Budget' end
    || case when h.einkommen_jahr > 0 then ' (' || round(mt * 1200 / h.einkommen_jahr) || ' % vom Bruttoeinkommen)' else '' end);
  total := total + pts;

  if fl is null or fl <= 0 then
    pts := 5; txt := 'Wohnfläche unbekannt';
  else
    m2 := mt * 12 / fl;
    select percentile_cont(0.5) within group (order by x.preis_chf * 12.0 / x.flaeche_m2), count(*) into med, n
      from public.objekte x left join public.ortschaften xo on xo.ort = x.ort left join public.gemeinden xg on xg.name = coalesce(xo.gemeinde, x.ort)
     where x.id is distinct from o.id and x.zusammengefuehrt_in is null and x.markt_status in ('aktiv', 'reserviert') and x.preis_chf > 0 and x.flaeche_m2 > 0 and x.angebot = 'miete' and coalesce(xg.kanton, x.kanton) = v_kanton;
    txt := 'Mietobjekte im Kanton ' || coalesce(v_kanton, '?');
    if n < 5 then
      select percentile_cont(0.5) within group (order by x.preis_chf * 12.0 / x.flaeche_m2), count(*) into med, n
        from public.objekte x where x.id is distinct from o.id and x.zusammengefuehrt_in is null and x.markt_status in ('aktiv', 'reserviert') and x.preis_chf > 0 and x.flaeche_m2 > 0 and x.angebot = 'miete';
      txt := 'alle aktiven Mietobjekte';
    end if;
    if med > 0 then
      ratio := m2 / med;
      pts := round(14 * least(1, greatest(0, (1.25 - ratio) / 0.4)), 1);
      txt := 'CHF ' || public.chf_text(round(m2)) || '/m² im Jahr, Median ' || public.chf_text(round(med)) || ' (' || n || ' ' || txt || '): ' || case when ratio < 0.97 then round((1 - ratio) * 100) || ' % günstiger' when ratio > 1.03 then round((ratio - 1) * 100) || ' % teurer' else 'im Mittel' end;
    else pts := 7; txt := 'noch keine Vergleichsobjekte, neutral'; end if;
  end if;
  f := f || jsonb_build_object('name', 'Miete pro m²', 'punkte', pts, 'max', 14, 'text', txt); total := total + pts;

  if fl is null then pts := 5; txt := 'unbekannt';
  elsif fl < 110 then pts := round(greatest(0, 10 - (110 - fl)), 1); txt := fl || ' m², unter dem Minimum von 110 m² (' || (110 - fl) || ' m² fehlen)';
  else pts := round(least(15, 10 + (fl - 110) * 0.1), 1); txt := fl || ' m²' || case when fl > 110 then ', ' || (fl - 110) || ' m² über dem Minimum' else ', genau am Minimum' end; end if;
  f := f || jsonb_build_object('name', 'Wohnfläche', 'punkte', pts, 'max', 15, 'text', txt); total := total + pts;

  if zi is null then pts := 5; txt := 'unbekannt';
  elsif zi < 4 then pts := 1; txt := 'zu wenig';
  elsif zi < 4.5 then pts := 5; txt := 'knapp';
  elsif zi < 5 then pts := 8; txt := 'in Ordnung';
  elsif zi < 5.5 then pts := 10; txt := 'gut';
  elsif zi < 6 then pts := 12; txt := 'ideal';
  elsif zi < 7 then pts := 9; txt := 'eher gross';
  else pts := 5; txt := 'zu gross'; end if;
  f := f || jsonb_build_object('name', 'Zimmer', 'punkte', pts, 'max', 12, 'text', coalesce(trim_scale(zi)::text || ' Zimmer, ', '') || txt); total := total + pts;

  pts := case o.typ when 'haus' then 4 when 'wohnung' then 3.5 else 2 end;
  f := f || jsonb_build_object('name', 'Objekttyp', 'punkte', pts, 'max', 4, 'text', case o.typ when 'haus' then 'Haus' when 'wohnung' then 'Wohnung' else 'anderer Typ' end); total := total + pts;

  if o.baujahr is null then pts := 4; txt := 'unbekannt, neutral';
  elsif o.baujahr >= jahr - 1 then pts := 8; txt := 'Neubau';
  elsif o.baujahr >= 2015 then pts := 7; txt := 'neuwertig';
  elsif o.baujahr >= 2005 then pts := 6; txt := 'jünger';
  elsif o.baujahr >= 1995 then pts := 5; txt := 'mittleres Alter';
  elsif o.baujahr >= 1980 then pts := 4; txt := 'älter';
  else pts := 3; txt := 'alt'; end if;
  f := f || jsonb_build_object('name', 'Baujahr', 'punkte', pts, 'max', 8, 'text', coalesce('Baujahr ' || o.baujahr || ', ', '') || txt); total := total + pts;

  for p in select nettolohn_100_monat, pensum_pct from public.profiles where rolle <> 'leser' order by created_at loop
    betrag := round(coalesce(p.nettolohn_100_monat, 0) * coalesce(p.pensum_pct, 100) / 100);
    if betrag > 0 then netto_arr := netto_arr || (betrag * 12); end if;
  end loop;
  weitere := coalesce(h.weitere_einkuenfte_monat, 0) * 12;
  if g.name is not null and g.steuerfuss is not null and g.steuerfuss_kanton is not null then
    st := public.steuer_schaetzung(g.kanton, g.steuerfuss + g.steuerfuss_kanton + coalesce(g.steuerfuss_bezirk, 0), netto_arr, weitere, h.kinder);
  end if;
  if st is not null then
    st_dies := (st->>'total')::numeric;
    select min(s.t), max(s.t) into st_min, st_max from (
      select (public.steuer_schaetzung(x.kanton, x.steuerfuss + x.steuerfuss_kanton + coalesce(x.steuerfuss_bezirk, 0), netto_arr, weitere, h.kinder)->>'total')::numeric as t
      from public.gemeinden x where x.steuerfuss is not null and x.steuerfuss_kanton is not null) s;
    pts := case when st_max > st_min then round(7 * (st_max - st_dies) / (st_max - st_min), 1) else 3.5 end;
    txt := g.name || ' ' || g.kanton || ': geschätzt CHF ' || public.chf_text(st_dies) || '/Jahr; günstigste Gemeinde ' || public.chf_text(st_min) || ', teuerste ' || public.chf_text(st_max);
  else pts := 3; txt := 'Gemeinde nicht erfasst oder ohne Steuerfuss, neutral'; end if;
  f := f || jsonb_build_object('name', 'Steuern', 'punkte', pts, 'max', 7, 'text', txt); total := total + pts;

  select avg(pz.minuten), count(*) into pz_avg, pz_n from public.pendelzeiten pz join public.profiles pr on pr.id = pz.user_id and pr.rolle <> 'leser' where pz.objekt_id = o.id and pz.minuten is not null;
  if pz_n > 0 then pts := round(10 * least(1, greatest(0, (75 - pz_avg) / 45)), 1); txt := 'im Mittel ' || round(pz_avg) || ' Min';
  else pts := 5; txt := 'noch nicht berechnet, neutral'; end if;
  f := f || jsonb_build_object('name', 'Pendeln ÖV', 'punkte', pts, 'max', 10, 'text', txt); total := total + pts;

  if o.markt_status in ('verkauft', 'offline') then faktor := 0; hinweise := array_append(hinweise, 'Objekt ist ' || case when o.markt_status = 'verkauft' then 'vermietet' else 'nicht mehr online' end || ': Score 0');
  elsif o.markt_status = 'reserviert' then faktor := 0.5; hinweise := array_append(hinweise, 'reserviert: Score halbiert'); end if;
  if o.zusammengefuehrt_in is not null then faktor := 0; hinweise := array_append(hinweise, 'in ein anderes Objekt zusammengeführt'); end if;
  select count(*), string_agg(pr.kuerzel, ', ') into neg_n, neg_wer from public.bewertungen b join public.profiles pr on pr.id = b.user_id and pr.rolle <> 'leser'
   where b.objekt_id = o.id and b.uninteressant and b.sterne between 1 and 2;
  if neg_n >= 2 then faktor := faktor * 0.2; hinweise := array_append(hinweise, 'von ' || neg_wer || ' abgelehnt: Score auf 20 % reduziert');
  elsif neg_n = 1 then faktor := faktor * 0.5; hinweise := array_append(hinweise, 'von ' || neg_wer || ' abgelehnt: Score halbiert'); end if;

  total := round(least(cap, total) * faktor);
  return jsonb_build_object('score', greatest(0, least(100, total))::int, 'punkte_roh', total, 'max', 100, 'faktoren', f, 'hinweise', to_jsonb(hinweise), 'steuer', st, 'stand', now());
end $f$;
revoke all on function public.objekt_score_miete(public.objekte) from public, anon;

select pg_temp.ersetzen('public.objekt_score_rechnen(public.objekte)'::regprocedure,
  array['if o.angebot = ''miete'' then', 'Mietobjekt: kein Kauf-Score', 'r := public.objekt_score_berechnet(o);'],
  array['if o.angebot = ''miete'' and coalesce(o.preis_chf, 0) <= 0 then', 'Keine Miete bekannt, Score erst mit Miete', 'r := case when o.angebot = ''miete'' then public.objekt_score_miete(o) else public.objekt_score_berechnet(o) end;']);

update public.objekte o set score_auto = (r.j->>'score')::int, score_auto_detail = r.j, score_auto_am = now()
  from (select x.id, public.objekt_score_rechnen(x) as j from public.objekte x where x.angebot = 'miete') r where r.id = o.id;
select public.neubau_fruehwarnung_aktualisieren();
