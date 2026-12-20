// Edge Function: Rohdaten für den Parzellen-Radar laden (Gemeinden siehe GEBIET).
// Body: { bfs: <BFS-Nr. aus GEBIET>, schicht: 'parzellen' | 'gebaeude' | 'zonen' | 'gwr' | 'plz', von?: number (erste Kachel), kette?: boolean (Standard true),
//         nur?: number[] (nur diese Kacheln, ohne Kette) }
//
// Quellen (alle offen, ohne Schlüssel):
// - parzellen: amtliche Vermessung, Liegenschaften (geodienste.ch WFS av_0, ms:RESF)
// - gebaeude:  amtliche Vermessung, Bodenbedeckung Art «Gebaeude» (ms:LCSF, mit GWR_EGID)
// - zonen:     ZH: Zonenplan mit Überbauungsstand (maps.zh.ch OGDZHWFS, ogd-0066); SG und SZ: Nutzungsplanung Grundnutzung (geodienste.ch npl)
// - gwr:       Gebäude- und Wohnungsregister (api3.geo.admin.ch identify, Layer ch.bfs.gebaeude_wohnungs_register)
// - plz:       Ortschaften, die ausgeschlossen werden (Uster: 8606 Nänikon, 8615 Wermatswil; Horgen: 8816 Hirzel;
//              Wädenswil: 8824 Schönenberg, 8825 Hütten)
// Die Gemeinde wird in Kacheln à 600 m geladen, eine Kachel pro Aufruf (CPU-Limit). Danach ruft sich die Funktion über
// public.edge_aufruf mit der nächsten Kachel selbst wieder auf. Auswertung danach: select public.parzellen_analysieren();
import { admin, berechtigt, cors, json, leseBody } from './auth.ts';

const HDR = { 'User-Agent': 'PRimmo/1.0 (private Parzellensuche)', Accept: 'application/json' };
const KACHEL = 600;
// Edge Functions haben nur ca. 2 s CPU-Zeit pro Aufruf: deshalb kleine Kacheln und höchstens eine Kachel pro Aufruf
const KACHELN_PRO_AUFRUF = 1;

/** Grosszügige Umrisse der Gemeinden (LV95). Gefiltert wird danach über die BFS-Nummer der Objekte. */
const GEBIET: Record<number, { name: string; bbox: [number, number, number, number]; kanton: 'ZH' | 'SG' | 'SZ' }> = {
  198: { name: 'Uster', bbox: [2692500, 1240000, 2701500, 1249500], kanton: 'ZH' },
  158: { name: 'Stäfa', bbox: [2694000, 1229500, 2702000, 1237000], kanton: 'ZH' },
  3340: { name: 'Rapperswil-Jona', bbox: [2702500, 1228500, 2714500, 1236500], kanton: 'SG' },
  // Ausbau 16.12.2026: Pfäffikon ZH, rechtes Ufer Meilen bis Rapperswil, linkes Ufer Horgen bis Lachen SZ
  // (Umrisse aus swissBOUNDARIES3D, auf 100 m gerundet und etwas vergrössert)
  177: { name: 'Pfäffikon ZH', bbox: [2699100, 1243800, 2706000, 1251100], kanton: 'ZH' },
  156: { name: 'Meilen', bbox: [2688600, 1235200, 2694200, 1239700], kanton: 'ZH' },
  159: { name: 'Uetikon am See', bbox: [2692900, 1234800, 2695300, 1237800], kanton: 'ZH' },
  155: { name: 'Männedorf', bbox: [2693800, 1233500, 2696700, 1236700], kanton: 'ZH' },
  153: { name: 'Hombrechtikon', bbox: [2697700, 1232200, 2703800, 1236400], kanton: 'ZH' },
  295: { name: 'Horgen', bbox: [2683000, 1228200, 2690500, 1236400], kanton: 'ZH' },
  137: { name: 'Oberrieden', bbox: [2684000, 1234800, 2688200, 1238400], kanton: 'ZH' }, // 20.12.2026
  293: { name: 'Wädenswil', bbox: [2689100, 1223800, 2695100, 1234200], kanton: 'ZH' },
  138: { name: 'Richterswil', bbox: [2692700, 1226400, 2696600, 1230700], kanton: 'ZH' },
  1323: { name: 'Wollerau', bbox: [2694100, 1224700, 2697700, 1228800], kanton: 'SZ' },
  1322: { name: 'Freienbach', bbox: [2697200, 1225500, 2703800, 1231000], kanton: 'SZ' },
  1341: { name: 'Altendorf', bbox: [2702700, 1220700, 2707600, 1228800], kanton: 'SZ' },
  1344: { name: 'Lachen', bbox: [2706400, 1226800, 2708700, 1229200], kanton: 'SZ' },
};
const PLZ_AUS: Record<number, number[]> = { 198: [8606, 8615], 295: [8816], 293: [8824, 8825] };

type Pos = number[];
interface Geo { type: string; coordinates: unknown }
interface Feat { properties: Record<string, unknown>; geometry: Geo | null }

function kacheln(b: [number, number, number, number]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let x = b[0]; x < b[2]; x += KACHEL) {
    for (let y = b[1]; y < b[3]; y += KACHEL) { out.push([x, y, Math.min(x + KACHEL, b[2]), Math.min(y + KACHEL, b[3])]); }
  }
  return out;
}

function ring(r: Pos[]): string { return '(' + r.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join(',') + ')'; }
function ewkt(g: Geo | null): string | null {
  if (g === null) { return null; }
  if (g.type === 'Polygon') { return 'SRID=2056;POLYGON(' + (g.coordinates as Pos[][]).map(ring).join(',') + ')'; }
  if (g.type === 'MultiPolygon') { return 'SRID=2056;MULTIPOLYGON(' + (g.coordinates as Pos[][][]).map((p) => '(' + p.map(ring).join(',') + ')').join(',') + ')'; }
  return null;
}
function ersterPunkt(g: Geo | null): string {
  if (g === null) { return '0'; }
  const c = g.type === 'Polygon' ? (g.coordinates as Pos[][])[0][0] : (g.coordinates as Pos[][][])[0][0][0];
  return c[0].toFixed(1) + ':' + c[1].toFixed(1);
}
const PK: Record<string, string> = { geo_parzellen: 'egrid', geo_gebaeude: 'id', geo_zonen: 'id', geo_gwr: 'egid' };
/**
 * Doppelte Schlüssel in einer Kachel: gleiche Parzelle/EGID nur einmal; bei Gebäuden und SG-Zonen mit gleichem ersten
 * Eckpunkt (Nachbargebäude teilen Ecken) bekommt jede weitere Form ein Suffix «:2», «:3», damit keine verloren geht.
 */
function eindeutigNach(tabelle: string, zeilen: Record<string, unknown>[]): Record<string, unknown>[] {
  const m = new Map<string, Record<string, unknown>>();
  const suffix = tabelle === 'geo_gebaeude' || tabelle === 'geo_zonen';
  for (const z of zeilen) {
    let k = String(z[PK[tabelle]]);
    const vorher = m.get(k);
    if (suffix && vorher !== undefined && vorher.geom !== z.geom) {
      let n = 2;
      while (m.has(k + ':' + n)) { n++; }
      k = k + ':' + n;
      z[PK[tabelle]] = k;
    }
    m.set(k, z);
  }
  return Array.from(m.values());
}
function zahl(v: unknown): number | null { const n = Number(v); return v === null || v === undefined || v === '' || Number.isNaN(n) ? null : n; }

async function holeJson(url: string): Promise<unknown> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: HDR });
      if (r.ok) { return await r.json(); }
      if (r.status < 500 && r.status !== 429) { throw new Error('HTTP ' + r.status + ' ' + url); }
    } catch (e) { if (i === 2) { throw e; } }
    await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
  }
  return null;
}

function wfs(basis: string, typ: string, b: number[]): string {
  return basis + '?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' + typ + '&OUTPUTFORMAT=geojson&BBOX=' + b.join(',') + ',urn:ogc:def:crs:EPSG::2056';
}
const AV = 'https://geodienste.ch/db/av_0/deu';
const NPL = 'https://geodienste.ch/db/npl_nutzungsplanung_v1_2_0/deu';
const ZHWFS = 'https://maps.zh.ch/wfs/OGDZHWFS';

async function ladeKachel(schicht: string, bfs: number, b: number[]): Promise<{ tabelle: string; zeilen: Record<string, unknown>[] }> {
  if (schicht === 'parzellen') {
    const j = await holeJson(wfs(AV, 'ms:RESF', b)) as { features?: Feat[] } | null;
    const zeilen = (j !== null && j.features ? j.features : []).filter((f) => zahl(f.properties.BFSNr) === bfs).map((f) => {
      const p = f.properties;
      const egrid = String(p.EGRIS_EGRID || '') !== '' ? String(p.EGRIS_EGRID) : 'NB:' + String(p.NBIdent) + ':' + String(p.Nummer);
      return { egrid, bfs, nummer: p.Nummer === undefined ? null : String(p.Nummer), flaeche: zahl(p.Flaeche), geom: ewkt(f.geometry), geladen_am: new Date().toISOString() };
    }).filter((z) => z.geom !== null);
    return { tabelle: 'geo_parzellen', zeilen };
  }
  if (schicht === 'gebaeude') {
    const j = await holeJson(wfs(AV, 'ms:LCSF', b)) as { features?: Feat[] } | null;
    const zeilen = (j !== null && j.features ? j.features : []).filter((f) => zahl(f.properties.BFSNr) === bfs && f.properties.Art === 'Gebaeude').map((f) => ({
      id: bfs + ':' + ersterPunkt(f.geometry), bfs, egid: f.properties.GWR_EGID ? String(f.properties.GWR_EGID) : null, geom: ewkt(f.geometry), geladen_am: new Date().toISOString(),
    })).filter((z) => z.geom !== null);
    return { tabelle: 'geo_gebaeude', zeilen };
  }
  if (schicht === 'zonen') {
    if (GEBIET[bfs].kanton === 'ZH') {
      const j = await holeJson(wfs(ZHWFS, 'ms:ogd-0066_giszhpub_zonenplan_ueberbauungsstand_f', b)) as { features?: Feat[] } | null;
      const zeilen = (j !== null && j.features ? j.features : []).filter((f) => zahl(f.properties.bfsnr) === bfs).map((f) => {
        const p = f.properties;
        const abk = String(p.typ_gde_abkuerzung || '');
        const az = zahl(p.ausnuetzungsziffer_max);
        // Zwei Schreibweisen: «W2/1.5» (Geschosse/Baumassenziffer, z.B. Stäfa) und «W 1.4», «W/1.1», «W1.25», «WG 2.4»
        // (nur Baumassenziffer, z.B. Meilen, Männedorf, Uetikon, Pfäffikon). Bei der zweiten fehlt die Geschosszahl:
        // grobe Schätzung aus der BMZ (bis 1.8 = 2 Geschosse, bis 2.8 = 3, darüber 4)
        const kurz = abk.replace(/\s+/g, '');
        const m = kurz.match(/^[A-Z]+\d\/(\d+[.,]\d+)/);
        const nurBmz = m === null ? kurz.match(/^(?:W|WG|L)\/?(\d+[.,]\d+)/) : null;
        const bmzText = m !== null ? m[1] : nurBmz !== null ? nurBmz[1] : null;
        const bmz = az === null && bmzText !== null ? Number(bmzText.replace(',', '.')) : null;
        let geschosse = zahl(p.vollgeschosse_max);
        if (geschosse === null && nurBmz !== null && bmz !== null) { geschosse = bmz <= 1.8 ? 2 : bmz <= 2.8 ? 3 : 4; }
        return {
          id: 'zh:' + String(p.geodb_oid), bfs, quelle: 'ZH ogd-0066', abk, bezeichnung: p.typ_gde_bezeichnung ? String(p.typ_gde_bezeichnung) : null,
          wohn: /^(W|WG|L)\/?\d/.test(kurz), az, bmz, geschosse, ueberbauung: p.bclab ? String(p.bclab) : null,
          geom: ewkt(f.geometry), geladen_am: new Date().toISOString(),
        };
      }).filter((z) => z.geom !== null);
      return { tabelle: 'geo_zonen', zeilen };
    }
    const kt = GEBIET[bfs].kanton;
    const j = await holeJson(wfs(NPL, 'ms:grundnutzung', b)) as { features?: Feat[] } | null;
    const alle = j !== null && j.features ? j.features : [];
    if (kt === 'SZ') {
      // SZ: Gemeindebezeichnungen sind uneinheitlich («Wohnzone W2», «Wohnzone 2 Geschosse», «Landhauszone 1»),
      // deshalb über den kantonalen Typ: 11.x = Wohnzone x, 13.x = Wohn- und Gewerbezone (Geschosse in der Bezeichnung)
      const zeilen = alle.filter((f) => f.properties.kanton === 'SZ').map((f) => {
        const p = f.properties;
        const code = String(p.typ_kantonal_code || '');
        const kant = String(p.typ_kantonal_bezeichnung || '');
        const g = kant.match(/(\d)\s*$/);
        const geschosse = g !== null ? Number(g[1]) : null;
        const wohn = /^1[13]\./.test(code);
        const abk = code.startsWith('11.') ? 'W' + (geschosse !== null ? geschosse : '') : code.startsWith('13.') ? 'WG' + (geschosse !== null ? geschosse : '') : code;
        return {
          id: 'sz:' + ersterPunkt(f.geometry) + ':' + String(p.typ_kommunal_code || ''), bfs, quelle: 'SZ npl Grundnutzung',
          abk, bezeichnung: String(p.typ_kommunal_bezeichnung || kant), wohn, az: null, bmz: null, geschosse, ueberbauung: null,
          geom: ewkt(f.geometry), geladen_am: new Date().toISOString(),
        };
      }).filter((z) => z.geom !== null);
      return { tabelle: 'geo_zonen', zeilen };
    }
    const zeilen = alle.filter((f) => f.properties.kanton === 'SG').map((f) => {
      const p = f.properties;
      const bez = String(p.typ_kommunal_bezeichnung || '').replace(/^BauG[ _]/, '');
      const g = bez.match(/(?:^|[^\d])(\d)(?:[^\d]|$)/);
      const kurz = bez.match(/(WG?\d[a-z]?)/);
      return {
        id: 'sg:' + ersterPunkt(f.geometry) + ':' + String(p.typ_kommunal_code || ''), bfs, quelle: 'SG npl Grundnutzung',
        abk: kurz !== null ? kurz[1] : p.typ_kommunal_code ? String(p.typ_kommunal_code) : null, bezeichnung: bez,
        wohn: /(Wohnzone|Wohn-Gewerbezone)/.test(bez), az: null, bmz: null, geschosse: g !== null ? Number(g[1]) : null, ueberbauung: null,
        geom: ewkt(f.geometry), geladen_am: new Date().toISOString(),
      };
    }).filter((z) => z.geom !== null);
    return { tabelle: 'geo_zonen', zeilen };
  }
  if (schicht === 'gwr') {
    const zeilen: Record<string, unknown>[] = [];
    for (let offset = 0; offset < 20000; offset += 200) {
      const url = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/identify?geometryType=esriGeometryEnvelope&layers=all:ch.bfs.gebaeude_wohnungs_register&tolerance=0&returnGeometry=false&sr=2056&limit=200&offset=' + offset + '&geometry=' + b.join(',');
      const j = await holeJson(url) as { results?: { attributes?: Record<string, unknown> }[] } | null;
      const res = j !== null && Array.isArray(j.results) ? j.results : [];
      for (const r of res) {
        const p = r.attributes;
        if (!p || zahl(p.ggdenr) !== bfs) { continue; }
        const e = zahl(p.gkode); const n = zahl(p.gkodn);
        if (e === null || n === null) { continue; }
        zeilen.push({
          egid: String(p.egid), bfs, gkat: zahl(p.gkat), gklas: zahl(p.gklas), gstat: zahl(p.gstat), gbauj: zahl(p.gbauj), gbaup: zahl(p.gbaup),
          garea: zahl(p.garea), gastw: zahl(p.gastw), ganzwhg: zahl(p.ganzwhg), plz: zahl(p.dplz4), ort: p.dplzname ? String(p.dplzname) : null,
          adresse: String(p.strname_deinr || '').trim() || null, geom: 'SRID=2056;POINT(' + e.toFixed(2) + ' ' + n.toFixed(2) + ')', geladen_am: new Date().toISOString(),
        });
      }
      if (res.length < 200) { break; } // identify liefert höchstens ca. 200 Treffer pro Seite
    }
    // gleiche EGID kann mehrfach kommen (eine Zeile pro Eingang)
    const eindeutig = new Map<string, Record<string, unknown>>();
    zeilen.forEach((z) => eindeutig.set(z.egid as string, z));
    return { tabelle: 'geo_gwr', zeilen: Array.from(eindeutig.values()) };
  }
  throw new Error('Unbekannte Schicht ' + schicht);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: cors }); }
  const a = admin();
  const ber = await berechtigt(req, a);
  if (!ber.ok) { return json({ fehler: 'Nicht berechtigt' }, 401); }
  const body = await leseBody(req);
  const bfs = Number(body.bfs);
  const schicht = String(body.schicht || '');
  const kette = !(body.kette === false || body.kette === 'false');
  const gebiet = GEBIET[bfs];
  if (gebiet === undefined) { return json({ fehler: 'Unbekannte Gemeinde ' + bfs }, 400); }
  const start = Date.now();
  const stapelStart = typeof body.gestartet === 'string' ? body.gestartet as string : new Date(start).toISOString();

  if (schicht === 'plz') {
    const zeilen: Record<string, unknown>[] = [];
    for (const plz of PLZ_AUS[bfs] || []) {
      const j = await holeJson('https://api3.geo.admin.ch/rest/services/api/MapServer/find?layer=ch.swisstopo-vd.ortschaftenverzeichnis_plz&searchField=plz&searchText=' + plz + '&contains=false&returnGeometry=true&geometryFormat=geojson&sr=2056') as { results?: { id: string; geometry: Geo; properties?: Record<string, unknown> }[] } | null;
      for (const r of (j !== null && j.results ? j.results : [])) {
        const g = ewkt(r.geometry);
        if (g !== null) { zeilen.push({ id: 'plz:' + r.id, art: 'plz_aus', name: plz + ' ' + String((r.properties || {}).langtext || ''), geom: g }); }
      }
    }
    const { error } = await a.from('geo_gebiete').upsert(zeilen);
    return json({ schicht, bfs, geladen: zeilen.length, fehler: error ? error.message : null });
  }

  const alle = kacheln(gebiet.bbox);
  let i = Number(body.von || 0);
  let geladen = Number(body.geladen || 0);
  const fehler: string[] = Array.isArray(body.fehler) ? (body.fehler as string[]).slice(0, 5) : [];
  const nur = Array.isArray(body.nur) ? (body.nur as number[]) : null;
  const bisKachel = i + KACHELN_PRO_AUFRUF;
  if (nur !== null) {
    for (const k of nur) {
      try {
        const geholt = await ladeKachel(schicht, bfs, alle[k]);
        const zeilen = eindeutigNach(geholt.tabelle, geholt.zeilen);
        const { error } = await a.from(geholt.tabelle).upsert(zeilen);
        if (error) { fehler.push('Kachel ' + k + ': ' + error.message); } else { geladen += zeilen.length; }
      } catch (e) { fehler.push('Kachel ' + k + ': ' + String(e instanceof Error ? e.message : e)); }
    }
    return json({ schicht, bfs, nur, geladen, fehler });
  }
  while (i < alle.length && i < bisKachel) {
    try {
      const geholt = await ladeKachel(schicht, bfs, alle[i]);
      const tabelle = geholt.tabelle;
      const zeilen = eindeutigNach(tabelle, geholt.zeilen);
      for (let k = 0; k < zeilen.length; k += 300) {
        const { error } = await a.from(tabelle).upsert(zeilen.slice(k, k + 300));
        if (error) { fehler.push('Kachel ' + i + ': ' + error.message); break; }
      }
      geladen += zeilen.length;
    } catch (e) {
      fehler.push('Kachel ' + i + ': ' + String(e instanceof Error ? e.message : e));
    }
    i++;
  }
  const weiter = i < alle.length ? i : null;
  if (weiter !== null && kette) {
    await a.rpc('edge_aufruf', { p_funktion: 'parzellen-laden', p_body: { bfs, schicht, von: weiter, gestartet: stapelStart, geladen, fehler } });
  }
  if (weiter === null) {
    await a.from('lauf_protokoll').insert({
      makler: 'Parzellen ' + schicht + ' ' + gebiet.name, geprueft: weiter === null, anzahl_inserate: geladen, neue: 0, geaendert: 0,
      fehler: fehler.length > 0 ? fehler.slice(0, 5).join(' | ') : null, gestartet_am: stapelStart, beendet_am: new Date().toISOString(),
    });
  }
  return json({ schicht, bfs, kacheln: alle.length, bis: i, weiter, geladen, fehler });
});
