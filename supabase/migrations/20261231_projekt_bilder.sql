-- Bilder für Neubauprojekte (Wunsch Remo 31.12.2026). Nur additiv.
alter table public.neubauprojekte add column if not exists bild_pfad text;
alter table public.neubauprojekte add column if not exists bild_fehler text;
alter table public.neubauprojekte add column if not exists bild_geprueft_am timestamptz;
comment on column public.neubauprojekte.bild_pfad is 'Projektbild im Bucket objektbilder, automatisch von der Projekt-Website (Edge Function projekt-bild) oder von Hand hochgeladen';

-- Neue Website: Bildsuche sofort wieder erlauben, solange noch kein Bild da ist
create or replace function public.neubau_bild_trigger() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if new.bild_pfad is null and (new.website is distinct from old.website or new.quelle_url is distinct from old.quelle_url) then new.bild_geprueft_am := null; end if;
  return new;
end $f$;
create or replace trigger neubauprojekte_bild before update of website, quelle_url on public.neubauprojekte for each row execute function public.neubau_bild_trigger();

create or replace function public.projekt_bilder_sichern(p_body jsonb default '{}'::jsonb) returns bigint language plpgsql security definer set search_path to 'public' as $f$
begin
  perform public.nur_mitglieder();
  return public.edge_aufruf('projekt-bild', coalesce(p_body, '{}'::jsonb));
end $f$;
revoke all on function public.projekt_bilder_sichern(jsonb) from public, anon;
grant execute on function public.projekt_bilder_sichern(jsonb) to authenticated, service_role;
