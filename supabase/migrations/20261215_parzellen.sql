-- Parzellen-Radar (15.12.2026): Bauland-Opportunitäten in Uster (ohne Nänikon, Wermatswil), Stäfa (inkl. Uerikon), Rapperswil-Jona.
-- Drei Typen: unbebaut, abbruch (altes kleines Wohnhaus), abparzellierung (grosse Parzelle mit teilbarem Garten).
-- Rohdaten (amtliche Vermessung, Zonenpläne, GWR) lädt die Edge Function parzellen-laden in die geo_*-Tabellen;
-- public.parzellen_analysieren() wertet sie mit PostGIS aus und schreibt public.parzellen. Rein additiv.

create extension if not exists postgis with schema extensions;

-- ---------- Rohdaten (nur Service-Role, RLS ohne Richtlinien) ----------
create table if not exists public.geo_parzellen (
  egrid text primary key,
  bfs int not null,
  nummer text,
  flaeche numeric,
  geom extensions.geometry(Geometry, 2056) not null,
  geladen_am timestamptz not null default now()
);
create table if not exists public.geo_gebaeude (
  id text primary key,
  bfs int not null,
  egid text,
  geom extensions.geometry(Geometry, 2056) not null,
  geladen_am timestamptz not null default now()
);
create table if not exists public.geo_zonen (
  id text primary key,
  bfs int not null,
  quelle text not null,
  abk text,
  bezeichnung text,
  wohn boolean not null default false,
  az numeric,
  bmz numeric,
  geschosse int,
  ueberbauung text,
  geom extensions.geometry(Geometry, 2056) not null,
  geladen_am timestamptz not null default now()
);
create table if not exists public.geo_gwr (
  egid text primary key,
  bfs int not null,
  gkat int, gklas int, gstat int, gbauj int, gbaup int, garea int, gastw int, ganzwhg int,
  plz int, ort text, adresse text,
  geom extensions.geometry(Point, 2056) not null,
  geladen_am timestamptz not null default now()
);
create table if not exists public.geo_gebiete (
  id text primary key,
  art text not null,
  name text,
  geom extensions.geometry(Geometry, 2056) not null
);
create index if not exists geo_parzellen_geom_idx on public.geo_parzellen using gist (geom);
create index if not exists geo_parzellen_bfs_idx on public.geo_parzellen (bfs);
create index if not exists geo_gebaeude_geom_idx on public.geo_gebaeude using gist (geom);
create index if not exists geo_zonen_geom_idx on public.geo_zonen using gist (geom);
create index if not exists geo_gwr_geom_idx on public.geo_gwr using gist (geom);
create index if not exists geo_gebiete_geom_idx on public.geo_gebiete using gist (geom);
alter table public.geo_parzellen enable row level security;
alter table public.geo_gebaeude enable row level security;
alter table public.geo_zonen enable row level security;
alter table public.geo_gwr enable row level security;
alter table public.geo_gebiete enable row level security;

-- ---------- Landpreise (Ø 3 Jahre bzw. Schätzung, wie Reiter «Bauland») ----------
create table if not exists public.landpreise (
  bfs int primary key,
  gemeinde text not null,
  m2_preis numeric not null,
  quelle text
);
alter table public.landpreise enable row level security;
create policy landpreise_select on public.landpreise for select to authenticated using (true);
insert into public.landpreise (bfs, gemeinde, m2_preis, quelle) values
  (198, 'Uster', 2437, 'Statistisches Amt ZH, Handänderungen, Ø 2023 bis 2025'),
  (158, 'Stäfa', 3451, 'Statistisches Amt ZH, Handänderungen, Ø 2023 bis 2025'),
  (3340, 'Rapperswil-Jona', 2800, 'Schätzung aus Angeboten Dez. 2026')
on conflict (bfs) do nothing;

-- ---------- Opportunitäten ----------
create table if not exists public.parzellen (
  id uuid primary key default gen_random_uuid(),
  egrid text not null unique,
  typ text not null check (typ in ('unbebaut', 'abbruch', 'abparzellierung')),
  bfs int not null,
  gemeinde text not null,
  ortschaft text,
  plz int,
  nummer text,
  adresse text,
  flaeche numeric,
  teilflaeche numeric,
  zone text,
  zone_bez text,
  az numeric,
  bmz numeric,
  geschosse int,
  ueberbauung text,
  gebaeude jsonb not null default '[]'::jsonb,
  lat double precision,
  lng double precision,
  umriss jsonb,
  landwert numeric,
  m2_preis numeric,
  budget text,
  score int,
  score_detail jsonb,
  status text not null default 'neu' check (status in ('neu', 'pruefen', 'eigentuemer', 'brief', 'antwort', 'besichtigung', 'verhandlung', 'gekauft', 'absage', 'uninteressant')),
  aktiv boolean not null default true,
  kurznotiz text,
  kurznotiz_von uuid,
  kurznotiz_am timestamptz,
  kontakt_am date,
  nachfassen_am date,
  gefunden_am timestamptz not null default now(),
  zuletzt_gesehen_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now()
);
create index if not exists parzellen_typ_idx on public.parzellen (typ, aktiv);
alter table public.parzellen enable row level security;
create policy parzellen_auth_all on public.parzellen for all to authenticated using (not public.ist_leser()) with check (not public.ist_leser());
create policy parzellen_leser_select on public.parzellen for select to authenticated using (public.ist_leser());

-- Eigentümer: nur Mitglieder (nicht Leser), von Hand aus der Einzelabfrage erfasst
create table if not exists public.parzellen_eigentuemer (
  parzelle_id uuid primary key references public.parzellen(id),
  name text,
  adresse text,
  abgefragt_am date,
  quelle text,
  aktualisiert_von uuid,
  aktualisiert_am timestamptz not null default now()
);
alter table public.parzellen_eigentuemer enable row level security;
create policy parzellen_eigentuemer_mitglieder on public.parzellen_eigentuemer for all to authenticated using (not public.ist_leser()) with check (not public.ist_leser());

create table if not exists public.parzellen_bewertungen (
  parzelle_id uuid not null references public.parzellen(id),
  user_id uuid not null,
  sterne int not null default 0 check (sterne between 0 and 5),
  gemerkt boolean not null default false,
  aktualisiert_am timestamptz not null default now(),
  primary key (parzelle_id, user_id)
);
alter table public.parzellen_bewertungen enable row level security;
create policy pb_select on public.parzellen_bewertungen for select to authenticated using (true);
create policy pb_insert_own on public.parzellen_bewertungen for insert to authenticated with check (user_id = auth.uid() and not public.ist_leser());
create policy pb_update_own on public.parzellen_bewertungen for update to authenticated using (user_id = auth.uid() and not public.ist_leser()) with check (user_id = auth.uid() and not public.ist_leser());

create table if not exists public.parzellen_verlauf (
  id bigserial primary key,
  parzelle_id uuid not null references public.parzellen(id),
  art text not null,
  text text,
  user_id uuid,
  am timestamptz not null default now()
);
alter table public.parzellen_verlauf enable row level security;
create policy pv_select on public.parzellen_verlauf for select to authenticated using (true);
create policy pv_insert on public.parzellen_verlauf for insert to authenticated with check (not public.ist_leser());

-- Statuswechsel automatisch im Verlauf
create or replace function public.parzellen_status_verlauf() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.parzellen_verlauf (parzelle_id, art, text, user_id) values (new.id, 'status', old.status || ' › ' || new.status, auth.uid());
  end if;
  new.aktualisiert_am := now();
  return new;
end $$;
create trigger parzellen_status before update on public.parzellen for each row execute function public.parzellen_status_verlauf();

-- Laden auslösen (aus SQL oder der App): ein Aufruf pro Gemeinde und Schicht
create or replace function public.parzellen_laden(p_bfs int, p_schicht text, p_von int default 0) returns bigint
language plpgsql security definer set search_path = public as $$
begin
  perform public.nur_mitglieder();
  return public.edge_aufruf('parzellen-laden', jsonb_build_object('bfs', p_bfs, 'schicht', p_schicht, 'von', p_von));
end $$;
