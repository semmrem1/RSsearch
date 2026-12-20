-- Parzellen-Radar: Oberrieden (BFS 137) ergänzt. Rein additiv; parzellen_analysieren() nimmt alle Gemeinden aus landpreise.
insert into public.landpreise (bfs, gemeinde, m2_preis, quelle) values
  (137, 'Oberrieden', 3733, 'Statistisches Amt ZH, Handänderungen, Median 2023 bis 2025 (3 Jahre gepoolt), 7 Fälle')
on conflict (bfs) do nothing;
