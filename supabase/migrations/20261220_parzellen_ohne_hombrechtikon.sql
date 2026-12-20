-- Hombrechtikon (153) auf Wunsch aus dem Parzellen-Radar genommen. Nichts gelöscht, nur ausgeblendet.
update public.landpreise set m2_preis = 0, quelle = 'Ausgeschlossen auf Wunsch Remo 20.12.2026 (vorher 1300, Schätzung)' where bfs = 153;
update public.parzellen set aktiv = false, status = 'neu' where bfs = 153;
