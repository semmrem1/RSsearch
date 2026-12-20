/**
 * Baulandpreise (CHF pro m² Grundstück, unüberbautes Wohnbauland) für die Gemeinden im Parzellen-Radar.
 * Uster, Stäfa, Rapperswil-Jona recherchiert am 15.12.2026; Pfäffikon ZH, Meilen bis Hombrechtikon und Horgen bis Lachen SZ
 * am 16.12.2026, Oberrieden am 20.12.2026 (ZH: Statistisches Amt, «Effektive Quadratmeterpreise von Wohnbauland pro Gemeinde», Stand 2025/Q4,
 * Median über 3 bzw. 5 Jahre gepoolt; SZ: Schätzung aus den Richtwerten der Steuerverwaltung 2023).
 * Die Werte für die Parzellen-Auswertung stehen zusätzlich in der Tabelle public.landpreise (gleiche Zahlen).
 *
 * ZH: Statistisches Amt Kanton Zürich, Handänderungsstatistik (Freihandverkäufe Wohn- und Mischzonen,
 *     Median mit 25 % / 75 %, provisorisch für die letzten 3 Jahre), abgerufen über heimster.ch.
 * SG: keine öffentliche Gemeindestatistik. Rapperswil-Jona ist eine Schätzung aus aktuellen
 *     Angebotspreisen und dem Marktwert laut Grundbuchamt (2016), siehe `herleitung`.
 */

export interface BaulandJahr { jahr: number; median: number; q25: number | null; q75: number | null; faelle: number }

export interface BaulandGemeinde {
  bfs: number;
  name: string;
  kanton: 'ZH' | 'SZ' | 'SG';
  /** statistik = effektive Verkaufspreise, schaetzung = aus Angeboten und älteren Werten hergeleitet */
  art: 'statistik' | 'schaetzung';
  /** Statistik: Werte pro Jahr (neustes zuletzt). Schätzung: leer */
  reihe: BaulandJahr[];
  /** Nur bei Schätzung: Mittelwert und Spanne */
  schaetzung?: { wert: number; von: number; bis: number; stand: string };
  /** Median über mehrere Jahre gepoolt (Statistisches Amt ZH), ersetzt den Ø 3 Jahre bei wenigen Fällen pro Jahr */
  pool?: { wert: number; zeitraum: string; faelle: number; q25: number | null; q75: number | null };
  herleitung: string;
  quelle: string;
  quelle_url: string;
}

export interface BaulandAngebot {
  gemeinde_bfs: number;
  ort: string;
  adresse: string;
  flaeche: number | null;
  preis: number | null;
  /** Früherer Angebotspreis, falls gesenkt */
  preis_vorher?: number;
  hinweis: string;
  anbieter: string | null;
  url: string;
  stand: string;
}

export const BAULAND_STAND = '20.12.2026';

/** Kanton Zürich, Bauland pro m² Grundstück (Vergleichswert auf heimster.ch, Statistisches Amt Kanton Zürich) */
export const KANTON_ZH_M2 = 1742;

export const BAULAND: BaulandGemeinde[] = [
  {
    bfs: 198,
    name: 'Uster',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 1215, q25: 1195, q75: 1672, faelle: 11 },
      { jahr: 2017, median: 942, q25: 400, q75: 1150, faelle: 9 },
      { jahr: 2018, median: 1838, q25: 1144, q75: 2101, faelle: 10 },
      { jahr: 2019, median: 1626, q25: 813, q75: 2031, faelle: 9 },
      { jahr: 2020, median: 1202, q25: 920, q75: 2946, faelle: 7 },
      { jahr: 2021, median: 2229, q25: 1516, q75: 4013, faelle: 8 },
      { jahr: 2022, median: 1865, q25: 700, q75: 2580, faelle: 5 },
      { jahr: 2023, median: 2052, q25: 1462, q75: 2892, faelle: 3 },
      { jahr: 2024, median: 2135, q25: 1522, q75: 3012, faelle: 3 },
      { jahr: 2025, median: 2850, q25: 1305, q75: 3716, faelle: 5 },
    ],
    herleitung: 'Effektive Verkaufspreise aus der Handänderungsstatistik. Wenige Fälle pro Jahr (3 bis 5 seit 2022), deshalb schwankt der Median stark; der Ø 3 Jahre ist robuster. Die Spanne umfasst alle Ortsteile (Uster, Nänikon, Wermatswil, Riedikon usw.).',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (via heimster.ch)',
    quelle_url: 'https://heimster.ch/immobilien/zh/uster/seilerweg-1',
  },
  {
    bfs: 158,
    name: 'Stäfa',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 1971, q25: 1523, q75: 2070, faelle: 8 },
      { jahr: 2017, median: 2029, q25: 1185, q75: 2404, faelle: 7 },
      { jahr: 2018, median: 2424, q25: 2344, q75: 2532, faelle: 5 },
      { jahr: 2019, median: 1231, q25: 288, q75: 2343, faelle: 9 },
      { jahr: 2020, median: 2206, q25: 1349, q75: 2556, faelle: 8 },
      { jahr: 2021, median: 2807, q25: 2390, q75: 3156, faelle: 10 },
      { jahr: 2022, median: 2937, q25: 2930, q75: 3692, faelle: 5 },
      { jahr: 2023, median: 3872, q25: null, q75: null, faelle: 4 },
      { jahr: 2024, median: 3324, q25: 2308, q75: 3574, faelle: 6 },
      { jahr: 2025, median: 2991, q25: 2117, q75: 4218, faelle: 2 },
    ],
    herleitung: 'Effektive Verkaufspreise aus der Handänderungsstatistik. 2025 nur 2 Fälle (mit Vorsicht lesen), 2024 6 Fälle. Seelage und Hanglagen mit Seesicht liegen deutlich über dem Median, das Hinterland (Ötikon, Redlikon) darunter.',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (via heimster.ch)',
    quelle_url: 'https://heimster.ch/immobilien/zh/staefa/dorfstrasse-47',
  },
  {
    bfs: 3340,
    name: 'Rapperswil-Jona',
    kanton: 'SG',
    art: 'schaetzung',
    reihe: [],
    schaetzung: { wert: 2800, von: 2300, bis: 3300, stand: 'Dez. 2026' },
    herleitung: 'Der Kanton St. Gallen veröffentlicht keine Baulandpreise pro Gemeinde. Schätzung aus den aktuellen Angeboten (Frohbergstrasse 77: CHF 2\'902/m², zwei Parzellen in Jona: CHF 3\'198/m², Angebotspreise liegen meist etwas über dem Abschluss) und dem Marktwert laut Grundbuchamt Rapperswil-Jona von 2016 (W3/W4: CHF 1\'700 bis 2\'500/m²), hochgerechnet mit der Entwicklung in den Zürcher Vergleichsgemeinden. Altstadt Rapperswil laut Stadt bis CHF 4\'500/m² (2019).',
    quelle: 'Schätzung PRimmo aus Angeboten homegate.ch (Dez. 2026), Stadt Rapperswil-Jona «Preisgünstiger Wohnraum» (2016), nau.ch (2019)',
    quelle_url: 'https://www.rapperswil-jona.ch/_docn/1841854/Bericht_Preisgunstiger_Wohnraum.pdf',
  },
  {
    bfs: 177,
    name: 'Pfäffikon ZH',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 800, q25: null, q75: null, faelle: 4 },
      { jahr: 2017, median: 1199, q25: null, q75: null, faelle: 4 },
      { jahr: 2019, median: 1678, q25: null, q75: null, faelle: 7 },
      { jahr: 2021, median: 1948, q25: null, q75: null, faelle: 6 },
    ],
    pool: { wert: 1800, zeitraum: '2021 bis 2025', faelle: 11, q25: 1519, q75: 2500 },
    herleitung: 'Zu wenige Verkäufe für einen 3-Jahres-Wert; massgebend ist der Median 2021 bis 2025 zusammen (gepoolt).',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 156,
    name: 'Meilen',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 1600, q25: null, q75: null, faelle: 5 },
      { jahr: 2017, median: 2048, q25: null, q75: null, faelle: 9 },
      { jahr: 2018, median: 2137, q25: null, q75: null, faelle: 7 },
      { jahr: 2019, median: 1227, q25: null, q75: null, faelle: 7 },
      { jahr: 2020, median: 1418, q25: null, q75: null, faelle: 6 },
      { jahr: 2021, median: 2340, q25: null, q75: null, faelle: 4 },
      { jahr: 2022, median: 4555, q25: null, q75: null, faelle: 4 },
      { jahr: 2024, median: 4252, q25: null, q75: null, faelle: 5 },
    ],
    pool: { wert: 4252, zeitraum: '2023 bis 2025', faelle: 7, q25: 2081, q75: 4933 },
    herleitung: 'Wenige Verkäufe pro Jahr; massgebend ist der Median über die Jahre 2023 bis 2025 zusammen (gepoolt). Seit 2022 deutlich höher als früher; die mittlere Hälfte der Verkäufe 2023 bis 2025 liegt zwischen ca. 2\'100 und 4\'900.',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 159,
    name: 'Uetikon am See',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2020, median: 3586, q25: null, q75: null, faelle: 4 },
    ],
    pool: { wert: 2800, zeitraum: '2021 bis 2025', faelle: 4, q25: null, q75: null },
    herleitung: 'Zu wenige Verkäufe für einen 3-Jahres-Wert; massgebend ist der Median 2021 bis 2025 zusammen (gepoolt). Nur 4 Fälle, deshalb unsicher.',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 155,
    name: 'Männedorf',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2017, median: 1799, q25: null, q75: null, faelle: 6 },
      { jahr: 2022, median: 2224, q25: null, q75: null, faelle: 7 },
    ],
    pool: { wert: 2315, zeitraum: '2023 bis 2025', faelle: 6, q25: 1374, q75: 3299 },
    herleitung: 'Wenige Verkäufe pro Jahr; massgebend ist der Median über die Jahre 2023 bis 2025 zusammen (gepoolt).',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 153,
    name: 'Hombrechtikon',
    kanton: 'ZH',
    art: 'schaetzung',
    reihe: [
      { jahr: 2018, median: 710, q25: null, q75: null, faelle: 4 },
      { jahr: 2020, median: 893, q25: null, q75: null, faelle: 4 },
    ],
    schaetzung: { wert: 1300, von: 1000, bis: 1800, stand: 'Dez. 2026' },
    herleitung: 'Seit 2021 keine Werte (weniger als 4 Verkäufe pro Zeitraum). 2018 und 2020 lag Hombrechtikon bei 30 bis 40 % von Stäfa; hochgerechnet auf Stäfa 2023 bis 2025 (3\'324) ergibt das ca. 1\'300. Feldbach am See liegt eher darüber.',
    quelle: 'Schätzung PRimmo aus der Handänderungsstatistik ZH (Werte 2018, 2020 und Stäfa)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 137,
    name: 'Oberrieden',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2020, median: 2370, q25: 615, q75: 3276, faelle: 5 },
      { jahr: 2023, median: 4000, q25: 3733, q75: 4269, faelle: 5 },
    ],
    pool: { wert: 3733, zeitraum: '2023 bis 2025', faelle: 7, q25: 3360, q75: 4135 },
    herleitung: 'Wenige Verkäufe pro Jahr; massgebend ist der Median über die Jahre 2023 bis 2025 zusammen (gepoolt).',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 295,
    name: 'Horgen',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 1815, q25: null, q75: null, faelle: 4 },
      { jahr: 2017, median: 917, q25: null, q75: null, faelle: 4 },
      { jahr: 2018, median: 1957, q25: null, q75: null, faelle: 6 },
      { jahr: 2019, median: 1250, q25: null, q75: null, faelle: 4 },
      { jahr: 2020, median: 1405, q25: null, q75: null, faelle: 8 },
      { jahr: 2021, median: 2345, q25: null, q75: null, faelle: 8 },
      { jahr: 2022, median: 1107, q25: null, q75: null, faelle: 5 },
    ],
    pool: { wert: 2000, zeitraum: '2023 bis 2025', faelle: 7, q25: 1184, q75: 4283 },
    herleitung: 'Wenige Verkäufe pro Jahr; massgebend ist der Median über die Jahre 2023 bis 2025 zusammen (gepoolt). Die Gemeinde umfasst seit 2018 auch Hirzel (im Radar ausgeschlossen).',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 293,
    name: 'Wädenswil',
    kanton: 'ZH',
    art: 'schaetzung',
    reihe: [
      { jahr: 2016, median: 1844, q25: null, q75: null, faelle: 6 },
      { jahr: 2018, median: 1610, q25: null, q75: null, faelle: 5 },
      { jahr: 2019, median: 2525, q25: null, q75: null, faelle: 6 },
      { jahr: 2020, median: 1845, q25: null, q75: null, faelle: 5 },
      { jahr: 2021, median: 1700, q25: null, q75: null, faelle: 11 },
      { jahr: 2024, median: 683, q25: null, q75: null, faelle: 12 },
      { jahr: 2025, median: 735, q25: null, q75: null, faelle: 4 },
    ],
    schaetzung: { wert: 2000, von: 1600, bis: 2500, stand: 'Dez. 2026' },
    herleitung: 'Die Statistik 2023 bis 2025 ergibt nur 820 (19 Fälle), weil seit 2019 Hütten und Schönenberg dazugehören und dort viel günstiges Land verkauft wird. Für das Seegebiet (Wädenswil, Au) gilt eher das Niveau 2016 bis 2021 (Ø ca. 1\'900) plus Teuerung: Schätzung ca. 2\'000.',
    quelle: 'Schätzung PRimmo aus der Handänderungsstatistik ZH (2016 bis 2025)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 138,
    name: 'Richterswil',
    kanton: 'ZH',
    art: 'statistik',
    reihe: [
      { jahr: 2016, median: 1365, q25: null, q75: null, faelle: 4 },
      { jahr: 2018, median: 1032, q25: null, q75: null, faelle: 4 },
      { jahr: 2022, median: 1230, q25: null, q75: null, faelle: 5 },
      { jahr: 2023, median: 2832, q25: null, q75: null, faelle: 5 },
    ],
    pool: { wert: 2832, zeitraum: '2023 bis 2025', faelle: 7, q25: 2125, q75: 2941 },
    herleitung: 'Wenige Verkäufe pro Jahr; massgebend ist der Median über die Jahre 2023 bis 2025 zusammen (gepoolt). Die Gemeinde umfasst auch Samstagern.',
    quelle: 'Statistisches Amt Kanton Zürich, Handänderungsstatistik (Stand 2025/Q4)',
    quelle_url: 'https://www.zh.ch/de/planen-bauen/raumplanung/immobilienmarkt/bodenpreise.html',
  },
  {
    bfs: 1323,
    name: 'Wollerau',
    kanton: 'SZ',
    art: 'schaetzung',
    reihe: [],
    schaetzung: { wert: 3500, von: 1800, bis: 8500, stand: 'Dez. 2026' },
    herleitung: 'Der Kanton Schwyz veröffentlicht keine Verkaufspreise pro Gemeinde. Die Steuerverwaltung gibt Richtwerte für Wohnzonen von 1\'800 bis 8\'500 (Stand 31.12.2023); Schätzung am unteren Viertel der Spanne (typische EFH-Lage ohne Seeanstoss).',
    quelle: 'Steuerverwaltung Kanton Schwyz, Richtwerte 2023 für Baulandpreise (Wohnzone), Schätzung PRimmo',
    quelle_url: 'https://www.sz.ch/public/upload/assets/81755/Richtwerte_2023_fuer_Baulandpreise.pdf',
  },
  {
    bfs: 1322,
    name: 'Freienbach',
    kanton: 'SZ',
    art: 'schaetzung',
    reihe: [],
    schaetzung: { wert: 2900, von: 1800, bis: 6000, stand: 'Dez. 2026' },
    herleitung: 'Richtwerte Steuerverwaltung Schwyz für Wohnzonen in Freienbach, Pfäffikon, Bäch und Hurden: 1\'800 bis 6\'000, Wilen 1\'600 bis 5\'000 (Stand 31.12.2023). Schätzung am unteren Viertel der Spanne.',
    quelle: 'Steuerverwaltung Kanton Schwyz, Richtwerte 2023 für Baulandpreise (Wohnzone), Schätzung PRimmo',
    quelle_url: 'https://www.sz.ch/public/upload/assets/81755/Richtwerte_2023_fuer_Baulandpreise.pdf',
  },
  {
    bfs: 1341,
    name: 'Altendorf',
    kanton: 'SZ',
    art: 'schaetzung',
    reihe: [],
    schaetzung: { wert: 2300, von: 1600, bis: 4500, stand: 'Dez. 2026' },
    herleitung: 'Richtwerte Steuerverwaltung Schwyz für Wohnzonen in Altendorf: 1\'600 bis 4\'500 (Stand 31.12.2023). Schätzung am unteren Viertel der Spanne.',
    quelle: 'Steuerverwaltung Kanton Schwyz, Richtwerte 2023 für Baulandpreise (Wohnzone), Schätzung PRimmo',
    quelle_url: 'https://www.sz.ch/public/upload/assets/81755/Richtwerte_2023_fuer_Baulandpreise.pdf',
  },
  {
    bfs: 1344,
    name: 'Lachen',
    kanton: 'SZ',
    art: 'schaetzung',
    reihe: [],
    schaetzung: { wert: 2300, von: 1600, bis: 4500, stand: 'Dez. 2026' },
    herleitung: 'Richtwerte Steuerverwaltung Schwyz für Wohnzonen in Lachen: 1\'600 bis 4\'500 (Stand 31.12.2023). Schätzung am unteren Viertel der Spanne.',
    quelle: 'Steuerverwaltung Kanton Schwyz, Richtwerte 2023 für Baulandpreise (Wohnzone), Schätzung PRimmo',
    quelle_url: 'https://www.sz.ch/public/upload/assets/81755/Richtwerte_2023_fuer_Baulandpreise.pdf',
  },
];

export const BAULAND_ANGEBOTE: BaulandAngebot[] = [
  {
    gemeinde_bfs: 198,
    ort: 'Uster',
    adresse: 'Winikerstrasse, 8610 Uster',
    flaeche: 382,
    preis: 1250000,
    hinweis: 'Voll erschlossen, ruhige zentrale Lage. Die Parzelle aus der EFH-Studie (winikerstrasse-3d). Zone und genaue Adresse beim Anbieter erfragen.',
    anbieter: 'VZ VermögensZentrum',
    url: 'https://www.homegate.ch/buy/4003615103',
    stand: '15.12.2026',
  },
  {
    gemeinde_bfs: 3340,
    ort: 'Rapperswil-Jona',
    adresse: 'Frohbergstrasse 77, 8645 Rapperswil-Jona',
    flaeche: 2343,
    preis: 6800000,
    preis_vorher: 6900000,
    hinweis: 'Grosse Parzelle mit Aussicht, ruhig und sonnig, sofort verfügbar.',
    anbieter: null,
    url: 'https://www.homegate.ch/buy/4003206395',
    stand: '15.12.2026',
  },
  {
    gemeinde_bfs: 3340,
    ort: 'Rapperswil-Jona',
    adresse: '8645 Jona (Nähe Obersee)',
    flaeche: 1829,
    preis: 5850000,
    hinweis: 'Zwei Parzellen. Machbarkeitsstudie mit 8 Reihenhäusern à ca. 114 m² und Tiefgarage.',
    anbieter: null,
    url: 'https://homegate.ch/buy/plot/city-jona/matching-list',
    stand: '15.12.2026',
  },
  {
    gemeinde_bfs: 158,
    ort: 'Stäfa',
    adresse: '8712 Stäfa (Seeanstoss)',
    flaeche: 2800,
    preis: null,
    hinweis: 'Seegrundstück mit drei Abbruchbauten, Preis auf Anfrage.',
    anbieter: null,
    url: 'https://www.homegate.ch/buy/plot/city-staefa/matching-list',
    stand: '15.12.2026',
  },
];
