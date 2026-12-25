# Designsystem PRimmo

Stand 25.12.2026. Grundlage: Regelwerk [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), Produkttyp «Real Estate/Property», Dichte 7, Bewegung 3, Varianz 4.

## Richtung
- App-Shell mit Navigation, Filterleiste, Kennzahlen, Tabelle und Detail. Swiss-Minimalismus: feine Linien, ein Akzent, Schatten nur für schwebende Flächen
- Schrift Geist, Zahlen immer tabellarisch (`tnum`)

## Farben
- Alle Farben stehen einmal in `:root` in `src/index.css` als `light-dark(hell, dunkel)`. In Komponenten nur die Variablen verwenden, keine festen Farben
- Akzent Petrol (`--accent`), Blau (`--blau`) nur für ungelesene Inserate, `--green`, `--amber`, `--warm` nur für Bewertungen und Status
- Abweichung vom Regelwerk: Hintergrund und Linien neutraler als die vorgeschlagenen Mint-Töne, damit Fotos und Ampelfarben wirken
- Fest bleiben Marker und Flächen auf Karten (`kartenpunkte.ts`, `radarkarte.ts`, `parzellen.ts`, `steuerkarte.ts`, `baulandkarte.ts`)
- Personenfarben laufen über `personenFarbe()` in `src/lib/thema.ts` (im Dunkeln aufgehellt). Text darauf: `--auf-person`
- Kontrast: Text mindestens 4.5:1 in beiden Schemas, leere Sterne rund 3:1

## Farbschema
- Automatisch (Gerät), Hell oder Dunkel, pro Gerät unter `primmo.thema`. `index.html` setzt `data-thema` vor dem ersten Rendern

## Navigation (`src/components/Layout.tsx`)
- Ab 721 px Leiste links: schmal mit Icon und Text, offen ab 1600 px oder per Knopf (`primmo.leiste`)
- Handy: höchstens fünf Tabs (Übersicht, Inserate, Karte, Radar, Mehr). Neue Seiten in `GRUPPEN` eintragen, sie erscheinen dann automatisch in der Leiste und unter «Mehr»

## Regeln
- Icons nur aus `src/components/Icon.tsx`, keine Emojis
- Tippflächen auf dem Handy mindestens 44 px, Beschriftungen mindestens 12 px in den Tabs
- Laden: `<Laden />` statt Text, damit nichts springt
- Animationen 150 bis 300 ms, `prefers-reduced-motion` schaltet sie ab
