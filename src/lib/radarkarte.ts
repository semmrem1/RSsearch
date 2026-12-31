import type { KartenPunkt } from '../components/Karte';
import { versatz } from './geo';
import { chf, dateShort } from './format';
import { bildKandidaten, projektBild } from './bild';
import { ANGEBOT_NAME, angebotArt, mietStand, projektStufe, STUFE_NAME } from './projektstufe';
import type { Baugesuch, BaugesuchKategorie, NeubauBewertung, Neubauprojekt, Profile } from './types';

/** Für «Geplant» überwachte Bauarten (Entscheid 01.11.2026: Mehrfamilienbauten inkl. Überbauungen und Reihenhäuser) */
export const MEHRFAMILIEN_KAT: BaugesuchKategorie[] = ['mfh', 'ueberbauung', 'reihen'];

export const GWR_TEXT: Record<number, string> = { 1001: 'projektiert', 1002: 'bewilligt', 1003: 'im Bau', 1004: 'fertig', 1007: 'abgebrochen', 1008: 'nicht realisiert' };

/** Gleiche Regel wie public.neubau_mehrfamilien() */
export function istMehrfamilien(p: Neubauprojekt, gesuche: Baugesuch[]): boolean {
  if (gesuche.some((g) => g.neubauprojekt_id === p.id && g.kategorie !== null && MEHRFAMILIEN_KAT.includes(g.kategorie))) { return true; }
  const t = (p.typ || '').toLowerCase();
  return /(wohnung|reihen|doppel|überbauung|mehrfamilien|loft|maisonet|attika)/.test(t) && !/^einfamilienh/.test(t);
}

/** Geplantes Projekt, bei dem sich eine Kontaktaufnahme lohnt (bewilligt, im Bau, fertig oder Vermarkter/Website gefunden) */
export function kontaktSinnvoll(p: Neubauprojekt): boolean {
  const vorStart = p.phase === 'geplant' || (p.phase === 'miete' && ['geplant', 'bewilligt', 'bau'].includes(mietStand(p)));
  return vorStart && p.kontakt_sinnvoll_seit !== undefined && p.kontakt_sinnvoll_seit !== null;
}
/** Kontaktiert seit «Kontakt sinnvoll» gesetzt wurde */
export function schonKontaktiert(p: Neubauprojekt): boolean {
  const k = p.kontaktiert_am !== undefined ? p.kontaktiert_am : null;
  const s = p.kontakt_sinnvoll_seit !== undefined ? p.kontakt_sinnvoll_seit : null;
  return k !== null && (s === null || k >= s);
}

export function farbeProjekt(p: Neubauprojekt): string {
  if (kontaktSinnvoll(p)) { return '#A4470B'; } // warm: jetzt handeln
  const st = projektStufe(p);
  if (st === 'vermarktung') { return '#2F7D4F'; }
  if (st === 'preise') { return '#0F766E'; }
  if (st === 'angekuendigt') { return '#1D5B84'; }
  return '#5E6670';
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** Pin-Text für Neubauprojekte im Verkauf: Preis ab in Mio., sonst «Neubau» */
function neubauLabel(p: Neubauprojekt): string {
  if (p.phase === 'miete') { return p.preis_ab !== null ? 'Miete ab ' + chf(p.preis_ab) : 'Miete'; }
  return p.preis_ab !== null ? 'ab ' + (p.preis_ab / 1000000).toFixed(2) + ' M' : 'Neubau';
}

/**
 * navPfad: true auf der Inserate-Karte, dort führen die Links im Popup als Pfad zu den Projekten («/projekte?projekt=…»),
 * auf der Projektseite selbst genügt die Projekt-ID.
 */
export function zuRadarPunkt(p: Neubauprojekt, gesuche: Baugesuch[], bewertungen: NeubauBewertung[], profiles: Profile[], optionen?: { navPfad?: boolean }): KartenPunkt | null {
  if (p.lat === undefined || p.lat === null || p.lng === undefined || p.lng === null) { return null; }
  const genau = p.geo_genauigkeit === 'gwr' || p.geo_genauigkeit === 'adresse' || p.geo_genauigkeit === 'manuell';
  const [lat, lng] = genau ? [p.lat, p.lng] : versatz(p.id, p.lat, p.lng);
  const gemerkt = bewertungen.filter((b) => b.neubauprojekt_id === p.id && b.gemerkt === true);
  const kontakt = kontaktSinnvoll(p);
  const einheiten = p.einheiten !== null ? p.einheiten : (p.gwr_wohnungen !== undefined ? p.gwr_wohnungen : null);
  const meine = gesuche.filter((x) => x.neubauprojekt_id === p.id);
  const g = meine.length > 0 ? meine[0] : undefined;
  const stufe = projektStufe(p);
  const neubau = stufe === 'vermarktung';
  const nav = optionen !== undefined && optionen.navPfad === true ? '/projekte?projekt=' + p.id : p.id;

  const label = [
    gemerkt.length > 0 ? '★' : null,
    kontakt ? 'Kontakt' : stufe === 'baugesuch' ? (einheiten !== null ? einheiten + ' Whg' : 'MFH') : neubau ? neubauLabel(p) : STUFE_NAME[stufe],
  ].filter(Boolean).join(' ');

  const status = [
    STUFE_NAME[stufe],
    ANGEBOT_NAME[angebotArt(p, meine)],
    p.gwr_status !== undefined && p.gwr_status !== null ? 'GWR: ' + (GWR_TEXT[p.gwr_status] || String(p.gwr_status)) : null,
    einheiten !== null ? einheiten + ' Einheiten' : null,
    p.preis_ab !== null ? 'ab ' + chf(p.preis_ab, true) + (p.phase === 'miete' ? ' pro Monat' : '') : null,
  ].filter(Boolean).join(' · ');
  const wer = gemerkt.map((b) => { const pr = profiles.find((x) => x.id === b.user_id); return pr ? pr.name.split(' ')[0] : ''; }).filter(Boolean).join(', ');

  const bild = bildKandidaten(projektBild(p, [])).find((k) => k.art === 'foto');
  const html =
    (bild !== undefined ? '<img class="pp-img" src="' + esc(bild.src) + '" referrerpolicy="no-referrer" alt="" onerror="this.remove()">' : '') +
    '<div class="pp-body">' +
    '<a class="pp-title" href="/projekte?projekt=' + p.id + '" data-nav="' + esc(nav) + '">' + esc(p.name) + '</a>' +
    '<div class="pp-facts">' + esc([p.gemeinde, p.adresse !== null && !p.name.includes(p.adresse) ? p.adresse : null].filter(Boolean).join(' · ')) + '</div>' +
    (p.kurznotiz ? '<div class="pp-notiz">«' + esc(p.kurznotiz) + '»</div>' : '') +
    (neubau && p.vermarkter ? '<div class="pp-facts">Vermarkter: ' + esc(p.vermarkter) + '</div>' : '') +
    (neubau && p.bezug ? '<div class="pp-facts">Bezug: ' + esc(p.bezug) + '</div>' : '') +
    '<div class="pp-stage">' + esc(status) + (genau ? '' : ' · Lage nur auf Ortsebene') + '</div>' +
    (kontakt ? '<div class="pp-kontakt">Kontakt sinnvoll seit ' + esc(dateShort(p.kontakt_sinnvoll_seit)) + ': ' + esc(p.kontakt_grund || '') + (schonKontaktiert(p) ? ' (kontaktiert)' : '') + '</div>' : '') +
    (g !== undefined && g.beschreibung ? '<div class="pp-facts">' + esc(g.beschreibung.slice(0, 140)) + '</div>' : '') +
    (wer !== '' ? '<div class="pp-stage">Gemerkt: ' + esc(wer) + '</div>' : '') +
    '<div class="pp-links"><a class="pp-detail" href="/projekte?projekt=' + p.id + '" data-nav="' + esc(nav) + '">Zum Projekt</a>' +
    (p.website ? '<a class="pp-ext" href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">Website ↗</a>' : '') +
    (g !== undefined && g.url ? '<a class="pp-ext" href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer">Baugesuch ↗</a>' : '') +
    '</div></div>';

  return { id: p.id, lat, lng, genau, label, farbe: farbeProjekt(p), neubau, popupHtml: html };
}
