-- Parzellen-Radar Ausbau (16.12.2026): Pfäffikon ZH, rechtes Ufer Meilen bis Rapperswil (Meilen, Uetikon am See, Männedorf,
-- Hombrechtikon inkl. Feldbach), linkes Ufer Horgen bis Lachen SZ (Horgen ohne Hirzel, Wädenswil ohne Hütten und Schönenberg,
-- Richterswil, Wollerau, Freienbach, Altendorf, Lachen). Rein additiv.
--
-- 1. landpreise: neue Gemeinden (ZH: Handänderungsstatistik, Stand 2025/Q4, Median 3 bzw. 5 Jahre gepoolt; SZ: Schätzung aus den
--    Richtwerten der Steuerverwaltung 2023). Die Analyse nimmt jetzt alle Gemeinden aus landpreise.
-- 2. parzellen_analysieren() per Ersetzung auf der Live-Definition:
--    - Gemeinden aus landpreise statt fester Liste (198, 158, 3340)
--    - SZ-Zonen (geodienste.ch npl, Quelle «SZ npl Grundnutzung»): Wohnzonen und Wohn-/Gewerbezonen über das Feld wohn
--    - Zonen aus npl (SG, SZ) haben keine Gemeindenummer: eine Zone, die über die Gemeindegrenze geladen wurde, zählt auch
--      für die Nachbargemeinde (nur ZH-Zonen werden weiter nach BFS-Nummer gefiltert)

insert into public.landpreise (bfs, gemeinde, m2_preis, quelle) values
  (177, 'Pfäffikon ZH', 1800, 'Statistisches Amt ZH, Handänderungen, Median 2021 bis 2025 (5 Jahre gepoolt), 11 Fälle'),
  (156, 'Meilen', 4252, 'Statistisches Amt ZH, Handänderungen, Median 2023 bis 2025 (3 Jahre gepoolt), 7 Fälle'),
  (159, 'Uetikon am See', 2800, 'Statistisches Amt ZH, Handänderungen, Median 2021 bis 2025 (5 Jahre gepoolt), nur 4 Fälle'),
  (155, 'Männedorf', 2315, 'Statistisches Amt ZH, Handänderungen, Median 2023 bis 2025 (3 Jahre gepoolt), 6 Fälle'),
  (153, 'Hombrechtikon', 1300, 'Schätzung: keine Werte seit 2021, 2018/2020 ca. 30 bis 40 % von Stäfa'),
  (295, 'Horgen', 2000, 'Statistisches Amt ZH, Handänderungen, Median 2023 bis 2025 (3 Jahre gepoolt), 7 Fälle'),
  (293, 'Wädenswil', 2000, 'Schätzung: Statistik 2023 bis 2025 nur 820 (inkl. Hütten, Schönenberg), Seegemeinde 2016 bis 2021 Ø ca. 1900'),
  (138, 'Richterswil', 2832, 'Statistisches Amt ZH, Handänderungen, Median 2023 bis 2025 (3 Jahre gepoolt), 7 Fälle'),
  (1323, 'Wollerau', 3500, 'Schätzung aus Richtwerten Steuerverwaltung SZ 2023, Wohnzone 1800 bis 8500 (unteres Viertel)'),
  (1322, 'Freienbach', 2900, 'Schätzung aus Richtwerten Steuerverwaltung SZ 2023, Wohnzone 1800 bis 6000 (unteres Viertel)'),
  (1341, 'Altendorf', 2300, 'Schätzung aus Richtwerten Steuerverwaltung SZ 2023, Wohnzone 1600 bis 4500 (unteres Viertel)'),
  (1344, 'Lachen', 2300, 'Schätzung aus Richtwerten Steuerverwaltung SZ 2023, Wohnzone 1600 bis 4500 (unteres Viertel)')
on conflict (bfs) do nothing;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.parzellen_analysieren()'::regprocedure);
  n := replace(d, 'where p.bfs in (198, 158, 3340) and p.flaeche between 280 and 4000',
                  'where p.bfs in (select l.bfs from landpreise l where l.m2_preis > 0) and p.flaeche between 280 and 4000');
  n := replace(n, 'where z.bfs = par2.bfs and st_contains(z.geom, par2.pt)',
                  'where (z.bfs = par2.bfs or z.quelle not like ''ZH%'') and st_contains(z.geom, par2.pt)');
  n := replace(n, 'or (z.quelle like ''SG%'' and z.bezeichnung ~ ''(Wohnzone|Wohn-Gewerbezone)''))',
                  'or (z.quelle like ''SG%'' and z.bezeichnung ~ ''(Wohnzone|Wohn-Gewerbezone)'') or (z.quelle like ''SZ%'' and z.wohn))');
  if n = d or position('landpreise l where' in n) = 0 or position('z.quelle like ''SZ%''' in n) = 0 or position('z.quelle not like ''ZH%''' in n) = 0 then
    raise exception 'parzellen_analysieren: Ersetzung nicht vollständig';
  end if;
  execute n;
end $$;

-- 3. ZH-Zonen mit Baumassenziffer im Kürzel («W 1.4», «W/1.1», «W1.25», «WG 2.4» in Meilen, Männedorf, Uetikon, Pfäffikon)
--    erkennt der Lader (bmz, geschätzte Geschosse); die Auswertung lässt im Kürzel neu ein Leerzeichen oder «/» vor der Zahl zu.
--    Für Uster und Stäfa identisch zur bisherigen Regel (Kürzel W, WG oder L mit Zahl).
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.parzellen_analysieren()'::regprocedure);
  n := replace(d, '(z.quelle like ''ZH%'' and z.abk ~ ''^(W|WG|L)[0-9]'')', '(z.quelle like ''ZH%'' and z.abk ~ ''^(W|WG|L)[ /]?[0-9]'')');
  if n = d then raise exception 'parzellen_analysieren: ZH-Bedingung nicht gefunden'; end if;
  execute n;
end $$;
