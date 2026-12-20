-- Parzellen-Radar: Baucheck für unbebaute Parzellen (grün). Auf jede Parzelle wird rechnerisch ein EFH gesetzt
-- (Grenzabstände, Strassenabstand, Baulinien, Wald, Gewässer, Ausnützung). Ergebnis = Rating 1 bis 100, ersetzt den Score.
-- Unter 75 m² pro Geschoss oder bereits bebaut: Rating unter 10. Rein additiv.
create table if not exists public.parzellen_baucheck (
  egrid text primary key,
  score integer not null check (score between 1 and 100),
  detail jsonb not null,
  gerechnet_am timestamptz not null default now()
);
alter table public.parzellen_baucheck enable row level security;
create policy parzellen_baucheck_select on public.parzellen_baucheck for select to authenticated using (true);

-- Der Baucheck übersteuert den Score der Auswertung, auch wenn parzellen_analysieren() neu läuft
create or replace function public.parzellen_baucheck_anwenden() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare b record;
begin
  if new.typ = 'unbebaut' then
    select score, detail into b from public.parzellen_baucheck where egrid = new.egrid;
    if found then new.score := b.score; new.score_detail := b.detail; end if;
  end if;
  return new;
end $$;
revoke execute on function public.parzellen_baucheck_anwenden() from public, anon, authenticated;
create or replace trigger parzellen_baucheck_score before insert or update of score, score_detail, typ on public.parzellen
  for each row execute function public.parzellen_baucheck_anwenden();
