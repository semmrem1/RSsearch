import { BAULAND, type BaulandGemeinde } from '../data/bauland';
import { chf } from './format';

export type BaulandMass = 'aktuell' | 'mittel' | 'parzelle';

export interface BaulandWert {
  bfs: number;
  name: string;
  kanton: string;
  art: 'statistik' | 'schaetzung';
  /** Median des neusten Jahres bzw. Schätzwert */
  aktuell: number;
  aktuellJahr: number | null;
  aktuellFaelle: number | null;
  von: number | null;
  bis: number | null;
  /** Ø der letzten 3 Jahre, gewichtet nach Fällen (bei Schätzung = Schätzwert) */
  mittel: number;
  mittelText: string;
  /** Veränderung Ø 3 Jahre gegenüber Ø 2016 bis 2018 in % (nur Statistik) */
  trend: number | null;
  /** Landpreis für die gewählte Parzellengrösse (Basis Ø 3 Jahre) */
  parzelle: number;
  quelle: string;
  quelle_url: string;
  herleitung: string;
}

function gewichtet(g: BaulandGemeinde, jahre: number[]): number | null {
  const r = g.reihe.filter((j) => jahre.includes(j.jahr));
  const n = r.reduce((s, j) => s + j.faelle, 0);
  if (n === 0) { return null; }
  return Math.round(r.reduce((s, j) => s + j.median * j.faelle, 0) / n);
}

export function baulandWerte(parzelleM2: number): BaulandWert[] {
  return BAULAND.map((g) => {
    if (g.art === 'schaetzung' || g.reihe.length === 0) {
      const s = g.schaetzung as { wert: number; von: number; bis: number; stand: string };
      return {
        bfs: g.bfs, name: g.name, kanton: g.kanton, art: g.art,
        aktuell: s.wert, aktuellJahr: null, aktuellFaelle: null, von: s.von, bis: s.bis,
        mittel: s.wert, mittelText: 'Schätzung ' + s.stand, trend: null,
        parzelle: Math.round(s.wert * parzelleM2), quelle: g.quelle, quelle_url: g.quelle_url, herleitung: g.herleitung,
      };
    }
    const letztes = g.reihe[g.reihe.length - 1];
    const drei = g.reihe.slice(-3).map((j) => j.jahr);
    const faelle3 = g.reihe.slice(-3).reduce((s, j) => s + j.faelle, 0);
    // Gepoolter Median (mehrere Jahre zusammen) ist bei wenigen Verkäufen robuster als der Ø einzelner Jahre
    const pool = g.pool !== undefined ? g.pool : null;
    const mittel = pool !== null ? pool.wert : gewichtet(g, drei) as number;
    const mittelText = pool !== null ? 'Median ' + pool.zeitraum + ' (gepoolt), ' + pool.faelle + ' Verkäufe' : 'Ø ' + drei[0] + ' bis ' + drei[drei.length - 1] + ', ' + faelle3 + ' Verkäufe';
    const frueh = gewichtet(g, [2016, 2017, 2018]);
    return {
      bfs: g.bfs, name: g.name, kanton: g.kanton, art: g.art,
      aktuell: letztes.median, aktuellJahr: letztes.jahr, aktuellFaelle: letztes.faelle, von: letztes.q25, bis: letztes.q75,
      mittel, mittelText,
      trend: frueh !== null ? Math.round((mittel / frueh - 1) * 100) : null,
      parzelle: Math.round(mittel * parzelleM2), quelle: g.quelle, quelle_url: g.quelle_url, herleitung: g.herleitung,
    };
  });
}

export function baulandWertVon(w: BaulandWert, mass: BaulandMass): number {
  if (mass === 'aktuell') { return w.aktuell; }
  if (mass === 'mittel') { return w.mittel; }
  return w.parzelle;
}

export function m2(n: number): string {
  return chf(n, true) + '/m²';
}

export function formatBauland(w: BaulandWert, mass: BaulandMass): string {
  if (mass === 'parzelle') { return chf(w.parzelle, true); }
  return m2(baulandWertVon(w, mass)) + (w.art === 'schaetzung' ? ' (Schätzung)' : '');
}

/** Hell (günstig) bis dunkel (teuer), feste Grenzen, damit die Gemeinden vergleichbar bleiben. */
export const BAULAND_FARBEN = ['#EAF2EC', '#C9E0CF', '#9CC6A8', '#6AA67D', '#3F8457', '#22603A'];
export const BAULAND_GRENZEN_M2 = [2000, 2400, 2800, 3200, 3600];

export function baulandFarbe(wert: number | null, mass: BaulandMass, parzelleM2: number): string {
  if (wert === null) { return '#D9DBD6'; }
  const proM2 = mass === 'parzelle' && parzelleM2 > 0 ? wert / parzelleM2 : wert;
  let i = 0;
  while (i < BAULAND_GRENZEN_M2.length && proM2 >= BAULAND_GRENZEN_M2[i]) { i++; }
  return BAULAND_FARBEN[i];
}

export function legendeBauland(mass: BaulandMass, parzelleM2: number): { farbe: string; text: string }[] {
  const g = BAULAND_GRENZEN_M2;
  const fmt = (v: number) => mass === 'parzelle' ? chf(v * parzelleM2, true) : chf(v);
  const out: { farbe: string; text: string }[] = [];
  out.push({ farbe: BAULAND_FARBEN[0], text: 'unter ' + fmt(g[0]) });
  for (let i = 0; i < g.length - 1; i++) { out.push({ farbe: BAULAND_FARBEN[i + 1], text: fmt(g[i]) + ' bis ' + fmt(g[i + 1]) }); }
  out.push({ farbe: BAULAND_FARBEN[g.length], text: 'ab ' + fmt(g[g.length - 1]) });
  return mass === 'parzelle' ? out : out.map((o) => ({ ...o, text: o.text + ' CHF/m²' }));
}
