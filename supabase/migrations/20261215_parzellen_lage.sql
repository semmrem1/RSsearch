-- Parzellen: Strassen in der Nähe, damit unbebaute Parzellen (ohne eigene Adresse) eindeutig beschrieben sind.
-- Nur additive Änderungen: neue Spalte, neue Funktion, neuer Trigger.

alter table public.parzellen add column if not exists strassen text[];

comment on column public.parzellen.strassen is
  'Strassen mit Gebäudeadressen (GWR) bis 30 m um die Parzelle, nach Abstand sortiert, höchstens 3';

-- Strassennamen aus den GWR-Adressen rund um die Parzellenfläche (nicht nur um den Mittelpunkt)
create or replace function public.parzellen_strassen(p_egrid text, p_bfs int) returns text[]
language sql stable security definer set search_path = public, extensions as $$
  select array_agg(q.strasse order by q.abstand)
  from (
    select regexp_replace(w.adresse, '\s+[0-9][0-9a-zA-Z.]*$', '') as strasse, min(st_distance(w.geom, g.geom)) as abstand
    from public.geo_parzellen g
    join public.geo_gwr w on w.bfs = p_bfs and w.adresse is not null and st_dwithin(w.geom, g.geom, 30)
    where g.egrid = p_egrid
    group by 1
    order by 2
    limit 3
  ) q
$$;

revoke execute on function public.parzellen_strassen(text, int) from public, anon, authenticated;

-- Bei jeder neuen oder neu vermessenen Parzelle (die Analyse schreibt umriss bei jedem Lauf) mitrechnen
create or replace function public.parzellen_strassen_setzen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.strassen := public.parzellen_strassen(new.egrid, new.bfs);
  return new;
end $$;

create or replace trigger parzellen_strassen before insert or update of umriss on public.parzellen
  for each row execute function public.parzellen_strassen_setzen();

-- Bestehende Parzellen nachführen, ohne Verlauf und Änderungsdatum zu berühren
alter table public.parzellen disable trigger parzellen_status;
update public.parzellen set strassen = public.parzellen_strassen(egrid, bfs);
alter table public.parzellen enable trigger parzellen_status;
