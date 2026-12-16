import type { Parzelle, ParzellenStatus, ParzellenTyp } from './types';
import { chf } from './format';

export const TYPEN: { code: ParzellenTyp; name: string; mehrzahl: string; farbe: string; hinweis: string }[] = [
  { code: 'unbebaut', name: 'Unbebaut', mehrzahl: 'Unbebaute Parzellen', farbe: '#2F7D4F', hinweis: 'Kein Hauptgebäude auf der Parzelle, Wohnzone, Platz für ein EFH mit 5.5 Zi.' },
  { code: 'abbruch', name: 'Abbruchobjekt', mehrzahl: 'Abbruchobjekte', farbe: '#B0511E', hinweis: 'Ein altes Wohnhaus (bis Baujahr 1975, höchstens 2 Wohnungen) auf 300 bis 899 m². Preis ist im Wesentlichen der Landwert.' },
  { code: 'abparzellierung', name: 'Abparzellierung', mehrzahl: 'Abparzellierungen', farbe: '#2E5FA8', hinweis: 'Grosse Parzelle (ab 900 m²) mit einem Wohnhaus und so viel freiem Garten, dass sich ein Teil für ein EFH abtrennen liesse.' },
];

export function typInfo(t: ParzellenTyp) { return TYPEN.find((x) => x.code === t) as (typeof TYPEN)[number]; }

export const STATUS: { code: ParzellenStatus; name: string; offen: boolean }[] = [
  { code: 'neu', name: 'Neu', offen: true },
  { code: 'pruefen', name: 'Prüfen', offen: true },
  { code: 'eigentuemer', name: 'Eigentümer abgeklärt', offen: true },
  { code: 'brief', name: 'Brief verschickt', offen: true },
  { code: 'antwort', name: 'Antwort erhalten', offen: true },
  { code: 'besichtigung', name: 'Besichtigung', offen: true },
  { code: 'verhandlung', name: 'Verhandlung', offen: true },
  { code: 'gekauft', name: 'Gekauft', offen: false },
  { code: 'absage', name: 'Absage', offen: false },
  { code: 'uninteressant', name: 'Uninteressant', offen: false },
];
export function statusName(s: ParzellenStatus): string { const x = STATUS.find((y) => y.code === s); return x !== undefined ? x.name : s; }
export function inBearbeitung(p: Parzelle): boolean { return p.status !== 'neu' && p.status !== 'pruefen' && p.status !== 'absage' && p.status !== 'uninteressant'; }
export function ausgeschieden(p: Parzelle): boolean { return p.status === 'absage' || p.status === 'uninteressant'; }

export const BUDGET_TEXT: Record<string, { name: string; chip: string }> = {
  im_budget: { name: 'im Budget', chip: 'chip green' },
  knapp: { name: 'knapp', chip: 'chip accent' },
  darueber: { name: 'über Budget', chip: 'chip warm' },
};

/** GWR-Bauperiode als Text */
const PERIODEN: Record<number, string> = { 8011: 'vor 1919', 8012: '1919 bis 1945', 8013: '1946 bis 1960', 8014: '1961 bis 1970', 8015: '1971 bis 1980', 8016: '1981 bis 1985', 8017: '1986 bis 1990', 8018: '1991 bis 1995', 8019: '1996 bis 2000', 8020: '2001 bis 2005', 8021: '2006 bis 2010', 8022: '2011 bis 2015', 8023: 'ab 2016' };
export function baujahrText(baujahr: number | null, periode: number | null): string | null {
  if (baujahr !== null) { return String(baujahr); }
  if (periode !== null && PERIODEN[periode] !== undefined) { return PERIODEN[periode]; }
  return null;
}

/** Nutzbare Fläche: bei Abparzellierung der abtrennbare Teil */
export function nutzflaeche(p: Parzelle): number | null { return p.typ === 'abparzellierung' ? p.teilflaeche : p.flaeche; }

export function titel(p: Parzelle): string {
  const ort = p.ortschaft !== null && p.ortschaft !== p.gemeinde ? p.ortschaft + ' (' + p.gemeinde + ')' : p.gemeinde;
  return ort + (p.nummer !== null ? ', Parzelle ' + p.nummer : '');
}

/** Strassenname ohne Hausnummer, z.B. "Hasenbühlstrasse 4" → "Hasenbühlstrasse" */
function strasseVon(adresse: string): string {
  return adresse.replace(/^bei /, '').replace(/\s+[0-9][0-9a-zA-Z.]*$/, '');
}

/** Hausnummer ohne GWR-Zusatz ".1" (Nebengebäude), z.B. "Falmenstrasse 31.1" → "Falmenstrasse 31" */
function adresseSauber(adresse: string): string {
  return adresse.replace(/^bei /, '').replace(/(\s[0-9]+[a-zA-Z]?)\.[0-9]+$/, '$1');
}

/** Überschrift: unbebaute Parzellen haben keine eigene Adresse, daher "Neben <nächste Adresse>" */
export function parzellenName(p: Parzelle): string {
  if (p.adresse === null) { return 'Parzelle ' + (p.nummer !== null ? p.nummer : ''); }
  if (p.typ === 'unbebaut') { return 'Neben ' + adresseSauber(p.adresse); }
  return adresseSauber(p.adresse);
}

/** Weitere Strassen in der Nähe (ohne die Strasse aus der Überschrift), z.B. "Winikerstrasse" */
export function weitereStrassen(p: Parzelle): string[] {
  if (p.strassen === null) { return []; }
  const eigene = p.adresse !== null ? strasseVon(p.adresse) : '';
  return p.strassen.filter((s) => s !== eigene).slice(0, 2);
}

/** Lagebeschreibung für Karte, Teilen und Brief, z.B. "neben Hasenbühlstrasse 4, im Bereich Winikerstrasse" */
export function lageText(p: Parzelle): string {
  const weitere = weitereStrassen(p);
  const basis = p.adresse !== null ? (p.typ === 'unbebaut' ? 'neben ' : '') + adresseSauber(p.adresse) : '';
  const zusatz = weitere.length > 0 ? 'im Bereich ' + weitere.join(' und ') : '';
  return [basis, zusatz].filter((x) => x !== '').join(', ');
}

/** Link auf map.geo.admin.ch mit Katasterplan, zentriert auf die Parzelle */
export function kartenLink(p: Parzelle): string | null {
  if (p.lat === null || p.lng === null) { return null; }
  return 'https://map.geo.admin.ch/#/map?lang=de&swisssearch=' + p.lat.toFixed(6) + ',' + p.lng.toFixed(6) + '&layers=ch.kantone.cadastralwebmap-farbe&bgLayer=ch.swisstopo.swissimage';
}

/** Gemeinden im Kanton Schwyz im Parzellen-Radar (Wollerau, Freienbach, Altendorf, Lachen) */
const SZ_GEMEINDEN = [1323, 1322, 1341, 1344];

/** Wo man die Eigentümerschaft erfährt (grundstücksbezogene Einzelabfrage, Art. 970 ZGB) */
export function eigentuemerAbfrage(p: Parzelle): { text: string; url: string } {
  if (p.bfs === 3340) {
    return { text: 'Grundbuchamt Rapperswil-Jona (telefonisch oder schriftlich, Parzelle ' + (p.nummer || '?') + ', EGRID ' + p.egrid + ')', url: 'https://www.rapperswil-jona.ch/' };
  }
  if (SZ_GEMEINDEN.includes(p.bfs)) {
    // Kanton Schwyz: Eigentümerabfrage im WebGIS (Parzellennummer suchen, Parzelle anklicken, Link «Eigentumsinformation», Captcha)
    const amt = p.bfs === 1341 || p.bfs === 1344 ? 'Grundbuchamt March (Lachen)' : 'Grundbuchamt Höfe';
    return {
      text: 'WebGIS Kanton Schwyz: Parzelle ' + (p.nummer || '?') + ' in ' + p.gemeinde + ' suchen, anklicken, «Eigentumsinformation» öffnen (Captcha). Stockwerkeigentum und rechtsgültige Angaben: ' + amt,
      url: 'https://map.geo.sz.ch/s/sz_webgis_SmNMxL',
    };
  }
  // Direkt die Eigentümerauskunft des Kantons für diese Parzelle (gleiche Seite wie aus dem GIS-Browser)
  return {
    text: 'Eigentümerauskunft Kanton Zürich für Parzelle ' + (p.nummer || '?') + ' (Handynummer und SMS-Code, max. 5 Abfragen pro Tag)',
    url: 'https://portal.objektwesen.zh.ch/aks/detail?egrid=' + encodeURIComponent(p.egrid) + '&bfsNr=' + p.bfs,
  };
}

/** Briefvorlage für die Erstanfrage an die Eigentümerschaft */
export function briefVorlage(p: Parzelle, anrede: string, absender: string[]): string {
  const name = anrede.trim() !== '' ? anrede.trim() : 'Sehr geehrte Damen und Herren';
  const gruss = name.startsWith('Sehr geehrte') || name.startsWith('Liebe') || name.startsWith('Guten Tag') ? name : 'Guten Tag ' + name;
  const lage = lageText(p);
  const nr = p.nummer !== null ? 'Nr. ' + p.nummer : '';
  let anliegen: string;
  if (p.typ === 'unbebaut') {
    // Unbebaut: keine eigene Adresse, darum Lage über das Nachbarhaus und die Strasse beschreiben, damit sie nicht mit dem Nachbarhaus verwechselt wird
    const wo = lage !== '' ? ' (' + lage.replace(/^neben /, 'gleich neben der Liegenschaft ') + ')' : '';
    anliegen = 'Bei unserer Suche sind wir auf Ihre unbebaute Parzelle ' + nr + ' in ' + p.gemeinde + wo + ' gestossen. Falls Sie sich vorstellen können, sie zu verkaufen, würden wir uns sehr über eine Kontaktaufnahme freuen.';
  } else if (p.typ === 'abbruch') {
    const ort = p.adresse !== null ? ' an der ' + adresseSauber(p.adresse) : '';
    anliegen = 'Bei unserer Suche sind wir auf Ihre Liegenschaft' + ort + ' (Parzelle ' + nr + ') in ' + p.gemeinde + ' gestossen. Falls ein Verkauf für Sie heute oder in den nächsten Jahren ein Thema ist, würden wir uns sehr über eine Kontaktaufnahme freuen.';
  } else {
    const ort = p.adresse !== null ? ' an der ' + adresseSauber(p.adresse) : '';
    anliegen = 'Bei unserer Suche sind wir auf Ihr Grundstück' + ort + ' (Parzelle ' + nr + ') in ' + p.gemeinde + ' gestossen. Falls Sie sich vorstellen können, einen Teil des Gartens abzutrennen und zu verkaufen (rund ' + (p.teilflaeche !== null ? p.teilflaeche : 450) + ' m²), würden wir uns sehr über eine Kontaktaufnahme freuen. Die Kosten für Vermessung und Teilung würden wir übernehmen.';
  }
  return [
    gruss,
    '',
    'Wir sind eine junge Familie aus der Region und suchen in ' + p.gemeinde + ' ein Grundstück, um ein Einfamilienhaus für uns selbst zu bauen.',
    '',
    anliegen,
    '',
    'Wir kaufen privat und ohne Makler, haben eine Finanzierungsbestätigung und sind beim Zeitpunkt flexibel, zum Beispiel mit einem späteren Übergabetermin. Ihre Antwort behandeln wir selbstverständlich vertraulich. Auch wenn ein Verkauf für Sie kein Thema ist, freuen wir uns über eine kurze Rückmeldung.',
    '',
    'Sie erreichen uns unter [Telefon] oder [E-Mail].',
    '',
    'Freundliche Grüsse',
    absender.filter((x) => x.trim() !== '').join(' und '),
    '[Adresse]',
  ].join('\n');
}

export function teilenText(p: Parzelle): string {
  return [typInfo(p.typ).name, lageText(p) !== '' ? lageText(p) : null, p.flaeche !== null ? p.flaeche + ' m²' : null, p.landwert !== null ? 'Landwert ca. ' + chf(p.landwert, true) : null].filter(Boolean).join(' · ');
}
