import type { Baugesuch, Neubauprojekt } from './types';
import { dateShort } from './format';

/**
 * Weg eines Neubauprojekts (Wunsch Remo 31.12.2026): Baugesuch, Angekündigt, Preise bekannt, In Vermarktung.
 * Die Stufe wird aus den vorhandenen Feldern abgeleitet, es gibt dafür keine eigene Spalte in der DB.
 * Gilt für Kauf und Miete. Mietprojekte haben phase 'miete' und den Stand als Markierung vorne in notiz: [MIETE:geplant] usw.
 */
export type ProjektStufe = 'baugesuch' | 'angekuendigt' | 'preise' | 'vermarktung' | 'abgeschlossen' | 'uninteressant';
export type AngebotArt = 'kauf' | 'miete' | 'offen';
export type MietStand = 'geplant' | 'bewilligt' | 'bau' | 'vormerkung' | 'vermietung' | 'vermietet';
export type BauStand = 'auflage' | 'eingereicht' | 'bewilligt' | 'bau' | 'fertig';

export const STUFEN: { code: ProjektStufe; name: string; hinweis: string }[] = [
  { code: 'baugesuch', name: 'Baugesuch', hinweis: 'Noch keine Website, kein Anbieter' },
  { code: 'angekuendigt', name: 'Angekündigt', hinweis: 'Website, Anbieter oder Inserat da, noch keine Preise' },
  { code: 'preise', name: 'Preise bekannt', hinweis: 'Preise oder Mieten da, Start steht noch aus' },
  { code: 'vermarktung', name: 'In Vermarktung', hinweis: 'Verkauf oder Vermietung läuft' },
];
export const STUFE_NAME: Record<ProjektStufe, string> = {
  baugesuch: 'Baugesuch', angekuendigt: 'Angekündigt', preise: 'Preise bekannt', vermarktung: 'In Vermarktung', abgeschlossen: 'Abgeschlossen', uninteressant: 'Uninteressant',
};
export const AKTIVE_STUFEN: ProjektStufe[] = ['vermarktung', 'preise', 'angekuendigt', 'baugesuch'];
export const ANGEBOT_NAME: Record<AngebotArt, string> = { kauf: 'Kauf', miete: 'Miete', offen: 'Kauf oder Miete offen' };
export const MIET_STAENDE: { code: MietStand; name: string }[] = [
  { code: 'geplant', name: 'Geplant' }, { code: 'bewilligt', name: 'Bewilligt' }, { code: 'bau', name: 'Im Bau' },
  { code: 'vormerkung', name: 'Vormerkung offen' }, { code: 'vermietung', name: 'In Vermietung' }, { code: 'vermietet', name: 'Vermietet' },
];
export const BAU_STAENDE: { code: BauStand; name: string }[] = [
  { code: 'auflage', name: 'Auflage läuft' }, { code: 'eingereicht', name: 'Bewilligung offen' }, { code: 'bewilligt', name: 'Bewilligt' },
  { code: 'bau', name: 'Im Bau' }, { code: 'fertig', name: 'Fertig' },
];

const MARKE = /^\[MIETE:([a-z]+)\]\s*/;

export function mietStand(p: Neubauprojekt): MietStand {
  const m = MARKE.exec(p.notiz || '');
  const s = m !== null ? MIET_STAENDE.find((x) => x.code === m[1]) : undefined;
  return s !== undefined ? s.code : 'geplant';
}
/** Notiz ohne die technische Markierung, für die Anzeige */
export function notizText(p: Neubauprojekt): string { return (p.notiz || '').replace(MARKE, ''); }
export function notizMitStand(notiz: string | null, stand: MietStand): string { return ('[MIETE:' + stand + '] ' + (notiz || '').replace(MARKE, '')).trim(); }

/** Inserat oder Projektseite als Quelle. Amtsblätter zählen nicht, das ist nur das Baugesuch. */
function quelleIstAnkuendigung(url: string | null): boolean {
  return url !== null && url !== '' && !/amtsblatt|publikationen\.sg\.ch|baupublikationen/i.test(url);
}

export function projektStufe(p: Neubauprojekt): ProjektStufe {
  if (p.phase === 'uninteressant') { return 'uninteressant'; }
  if (p.phase === 'ausverkauft') { return 'abgeschlossen'; }
  if (p.phase === 'verkauf') { return 'vermarktung'; }
  if (p.phase === 'miete') {
    const s = mietStand(p);
    if (s === 'vermietet') { return 'abgeschlossen'; }
    if (s === 'vermietung') { return 'vermarktung'; }
    if (p.preis_ab !== null) { return 'preise'; }
    if (s === 'vormerkung') { return 'angekuendigt'; }
  }
  if (p.preis_ab !== null) { return 'preise'; }
  if (p.phase === 'vormerkung' || p.website || p.vermarkter || quelleIstAnkuendigung(p.quelle_url)) { return 'angekuendigt'; }
  return 'baugesuch';
}

/** gesuche: nur die Baugesuche dieses Projekts */
export function angebotArt(p: Neubauprojekt, gesuche: Baugesuch[]): AngebotArt {
  if (p.phase === 'miete') { return 'miete'; }
  if (p.phase === 'verkauf' || p.phase === 'vormerkung' || p.phase === 'ausverkauft') { return 'kauf'; }
  const notiz = p.notiz || '';
  if (/^miet/i.test(p.typ || '')) { return 'miete'; }
  if (/mietwohnung|mietprojekt|reine miete/i.test(notiz)) { return 'offen'; }
  if (p.preis_ab !== null || /eigentum|\bETW\b|reihenh|doppel|einfamilienh/i.test((p.typ || '') + ' ' + p.name) || /\d+x? (Eigentumswohnungen|ETW)\b|mit Eigentumswohnungen|: Eigentumswohnungen/i.test(notiz)) { return 'kauf'; }
  if (gesuche.some((g) => g.vermarktung === 'verkauf')) { return 'kauf'; }
  if (gesuche.length > 0 && gesuche.every((g) => g.vermarktung === 'miete')) { return 'miete'; }
  return 'offen';
}
/** Offene Projekte erscheinen bei Kauf und bei Miete, bis klar ist, was es wird */
export function passtAngebot(art: AngebotArt, filter: '' | 'kauf' | 'miete'): boolean { return filter === '' || art === 'offen' || art === filter; }

/** Stand des Baugesuchs: Gebäuderegister (GWR) vor Auflagefrist */
export function bauStand(p: Neubauprojekt, gesuche: Baugesuch[], heute: string): BauStand | null {
  const g = p.gwr_status !== undefined ? p.gwr_status : null;
  if (g === 1004) { return 'fertig'; }
  if (g === 1003) { return 'bau'; }
  const m = p.phase === 'miete' ? mietStand(p) : null;
  if (m === 'bau') { return 'bau'; }
  if (g === 1002 || m === 'bewilligt') { return 'bewilligt'; }
  if (gesuche.some((x) => x.frist_bis !== null && x.frist_bis >= heute)) { return 'auflage'; }
  if (g === 1001 || gesuche.length > 0) { return 'eingereicht'; }
  return null;
}
export function bauStandText(s: BauStand, gesuche: Baugesuch[]): string {
  if (s === 'auflage') {
    const frist = gesuche.map((g) => g.frist_bis).filter((x): x is string => x !== null).sort().pop();
    return 'Baugesuch: Auflage bis ' + dateShort(frist);
  }
  return s === 'eingereicht' ? 'Baugesuch: Bewilligung offen' : s === 'bewilligt' ? 'Baugesuch: bewilligt' : s === 'bau' ? 'Im Bau' : 'Bau fertig';
}

/** Mietwohnungsbau, der für uns in Frage kommt (keine Alters-, Sozial- oder Notwohnungen) */
export function mietbauRelevant(b: Baugesuch): boolean {
  if (b.vermarktung !== 'miete' || b.kategorie === null || !['mfh', 'ueberbauung', 'reihen'].includes(b.kategorie)) { return false; }
  return !/asyl|notwohn|notunterk|sozialwohn|alterswohn|pflegeheim|altersheim|baracke|student/i.test([b.beschreibung, b.bauherr].join(' '));
}
