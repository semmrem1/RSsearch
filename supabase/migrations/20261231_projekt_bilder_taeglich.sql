-- Verworfene Bilder merken, damit die Bildsuche sie nicht wieder nimmt. Nur additiv.
alter table public.neubauprojekte add column if not exists bild_verworfen text[];
comment on column public.neubauprojekte.bild_verworfen is 'Bildadressen, die nicht dieses Projekt zeigen; die Edge Function projekt-bild überspringt sie';

-- Täglich nach der Frühwarnung (07:50 Zürich) Bilder für neue Projekte holen
select cron.schedule('projekt-bilder', '30 8 * * *', 'select public.projekt_bilder_sichern()');
