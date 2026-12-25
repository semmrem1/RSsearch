# PRimmo für iPhone

Native SwiftUI-App im Liquid-Glass-Design. Gebaut mit Xcode 27, läuft ab iOS 26. Gleiche Supabase-Datenbank, gleiche Konten und gleiche Rechte (RLS) wie die Web-App, keine Fremdbibliotheken.

## Umfang

- Übersicht, Inserate (Kauf und Miete, Suche, Filter), Detail mit Einschätzung, Finanzierung, Budget, Preisverlauf, Aktivitäten, Dokumenten und Quellen
- Karte mit Inseraten, Neubauprojekten und Parzellen, Radar (Projekte, Baugesuche, Parzellen), Pipeline
- Schreiben: Favorit, Uninteressant, Sterne, Kriterien, Notiz, Stufe, Aktivitäten, Merken, Status von Baugesuchen und Parzellen. Leser sehen nur
- Letzter Stand der Inserate und Radar-Projekte bleibt für unterwegs auf dem Gerät. Abmelden löscht ihn
- Nur in der Web-App: Bauland, Steuern, Upload und Auswertung von Dokumenten, Budget pro Objekt anpassen, Einstellungen, Inserate erfassen und zusammenführen, Push

## Aufbau

- `PRimmo/Core`: Modelle, Supabase-Client, Logik. `Finanzen.swift` und `Ampel.swift` sind Portierungen aus `src/lib`
- `PRimmo/Ansichten`: Oberfläche. Farben aus `docs/DESIGN.md`. Glas nur für Navigation und Bedienelemente, Inhalte auf deckenden Karten
- Nach Änderungen an `src/lib/{ampel,budget,finanz,steuern}.ts`: Swift nachziehen und `npx tsx scripts/ios/golden.mts` ausführen. Die Tests vergleichen beide Seiten
- Demodaten ohne Server: Startargument `-demo` (nur Debug)

## Build und Download

`.github/workflows/ios.yml` testet bei jedem Push, macht Screenshots und baut eine unsignierte `PRimmo.ipa`. Auf `main` entsteht daraus ein GitHub-Release, auf das die Download-Seite `/app/` (`public/app/index.html`) verweist.

Die IPA muss vor der Installation signiert werden, siehe Anleitung auf der Download-Seite.

## Direkt mit Xcode installieren

Braucht einen Mac mit einem Xcode, das die iOS-Version des iPhones unterstützt. Eine kostenlose Apple-ID reicht, die App verwendet keine Entitlements. Die Signatur gilt dann 7 Tage, danach nochmals installieren. Die Daten liegen auf dem Server.

1. In Xcode unter Settings, Apple Accounts die Apple-ID anmelden
2. iPhone per Kabel anschliessen, dem Computer vertrauen, unter Einstellungen, Datenschutz und Sicherheit den Entwicklermodus einschalten
3. `ios/PRimmo.xcodeproj` öffnen, beim Target PRimmo unter Signing & Capabilities das eigene Team wählen. Meldet Xcode, dass die Bundle-ID vergeben ist, eine eigene setzen und danach beibehalten
4. iPhone als Ziel wählen, unter Product, Scheme, Edit Scheme bei Run die Konfiguration Release einstellen und starten
5. Auf dem iPhone unter Allgemein, VPN und Geräteverwaltung der eigenen Apple-ID vertrauen
