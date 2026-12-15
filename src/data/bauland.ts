/**
 * Baulandpreise (CHF pro m² Grundstück, unüberbautes Wohnbauland) für Uster, Stäfa und Rapperswil-Jona.
 * Recherchiert am 15.12.2026. Nur diese drei Gemeinden, weil die Recherche pro Gemeinde aufwändig ist.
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

export const BAULAND_STAND = '15.12.2026';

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
