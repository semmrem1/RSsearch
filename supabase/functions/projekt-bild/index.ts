// Edge Function: Bilder für Neubauprojekte im Bucket "objektbilder" sichern.
// Quellen: neubauprojekte.bild_url, dann og:image und grosse Bilder der Projekt-Website bzw. der Projektseite in quelle_url.
// Logos, Icons und kleine Bilder werden aussortiert (Pixelmasse aus der Datei gelesen).
// Body: { ids?: string[], limit?: number, neu?: boolean (auch vor kurzem geprüfte) }
// Aufruf aus SQL: select public.projekt_bilder_sichern(); (pg_cron projekt-bilder)
import { admin, berechtigt, cors, json, leseBody } from './auth.ts';

const UA = 'Mozilla/5.0 (compatible; PRimmo/1.0)';
const MIN_B = 600; const MIN_H = 340;
/** Bytes pro Pixel: Fotos und Visualisierungen liegen darüber, einfarbige Flächen mit Logo darunter */
const MIN_DICHTE = 0.036;

interface Projekt { id: string; name: string; website: string | null; quelle_url: string | null; bild_url: string | null; bild_fehler: string | null; bild_geprueft_am: string | null; bild_verworfen: string[] | null }

/** Seiten ohne eigenes Projektbild: Amtsblätter, Presse, PDF, Portale und Trefferlisten */
const KEINE_PROJEKTSEITE = /amtsblatt|publikationen\.sg|baupublikationen|zo-online|\.pdf($|\?)|homegate\.|immoscout24\.|comparis\.|neubauprojekte\.ch|huusli\.ch|realadvisor|dreamo\.ch|buy-and-rent|in-planung|matching-list|postcode-/i;
/** Stockfotos zeigen nicht das Projekt */
const STOCK = /unsplash|shutterstock|istock|adobe-?stock|pexels|pixabay|gettyimages|depositphotos/i;
const KEIN_FOTO = /sticker|verkaufsstart|logo|favicon|icon|sprite|avatar|team|portr[aä]t|portrait|placeholder|platzhalter|blank|pixel|flag|qr-?code|badge|signet|wappen|grundriss|floorplan|situationsplan|\.svg($|\?)|^data:/i;
const INNEN = /_int[_-]|[-_/]int\d|innen|living|wohnzimmer|k(ue|%C3%BC)che|kitchen|bad(ezimmer)?[-_.]|bath|schlaf|material/i;
const GUTES_FOTO = /visual|render|aussen|hero|titel|header|fassade|startbild|building|ansicht|perspekt|exterior/i;

async function holen(url: string, referer: string | null, ms = 12000): Promise<Response> {
  const headers: Record<string, string> = { 'User-Agent': UA, 'Accept-Language': 'de-CH,de;q=0.9' };
  if (referer !== null) { headers['Referer'] = referer; }
  return await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(ms) });
}

/** Breite und Höhe aus JPEG, PNG, WebP oder GIF */
function masse(b: Uint8Array): { b: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 32) { return null; }
  if (b[0] === 0x89 && b[1] === 0x50) { return { b: v.getUint32(16), h: v.getUint32(20) }; }
  if (b[0] === 0x47 && b[1] === 0x49) { return { b: v.getUint16(6, true), h: v.getUint16(8, true) }; }
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) {
    const art = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (art === 'VP8X') { return { b: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }; }
    if (art === 'VP8 ') { return { b: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff }; }
    if (art === 'VP8L') { const n = v.getUint32(21, true); return { b: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { return { b: v.getUint16(i + 7), h: v.getUint16(i + 5) }; }
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
      i += 2 + v.getUint16(i + 2);
    }
  }
  return null;
}

const entity = (s: string) => s.replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').replace(/&quot;/g, '"');
/** Absolute Adresse; Wix und Framer liefern im HTML kleine Vorschauen, dort das Original nehmen */
function absolut(u: string, basis: string): string | null { try { const x = new URL(entity(u.trim()), basis); if (x.hostname === 'static.wixstatic.com') { x.pathname = x.pathname.replace(/\/v1\/.*$/, ''); } if (x.hostname === 'framerusercontent.com') { x.search = ''; } return /^https?:$/.test(x.protocol) ? x.toString() : null; } catch { return null; } }
function attribut(tag: string, name: string): string | null { const m = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(tag); return m !== null ? (m[1] !== undefined ? m[1] : m[2]) : null; }
/** Grösstes Bild aus srcset */
function ausSrcset(s: string): string | null {
  let best: string | null = null; let w = -1;
  for (const teil of s.split(/,\s+/)) { const [u, g] = teil.trim().split(/\s+/); const n = g !== undefined ? parseFloat(g) : 0; if (u && n > w) { w = n; best = u; } }
  return best;
}

/** Alles nach "Weitere Projekte" zeigt andere Bauten desselben Anbieters */
function ohneWeitereProjekte(html: string): string {
  const m = /<h[1-6]\b[^>]*>(?:\s|<[^>]+>)*(weitere|andere|ähnliche|&auml;hnliche)\s+(projekte|immobilien|objekte|neubauprojekte|angebote|referenzen)/i.exec(html);
  return m !== null ? html.slice(0, m.index) : html;
}
/** Vergleich ohne Grössenparameter in der Adresse */
function schluessel(u: string): string { try { const x = new URL(u); return x.hostname + (x.search.includes('id=') ? x.pathname + x.search : x.pathname); } catch { return u; } }

/** Bildkandidaten einer Seite: Vorschaubild (og:image) zuerst, dann vielversprechende Namen, dann der Reihe nach */
function kandidaten(roh: string, basis: string): string[] {
  const html = ohneWeitereProjekte(roh);
  const meta: string[] = []; const rest: string[] = [];
  for (const t of html.match(/<meta\b[^>]*>/gi) || []) {
    const p = attribut(t, 'property') || attribut(t, 'name') || '';
    if (/^(og:image(:secure_url|:url)?|twitter:image(:src)?)$/i.test(p)) { const c = attribut(t, 'content'); if (c) { meta.push(c); } }
  }
  for (const t of html.match(/<(?:img|source)\b[^>]*>/gi) || []) {
    if (KEIN_FOTO.test(attribut(t, 'alt') || '') || KEIN_FOTO.test(attribut(t, 'class') || '')) { continue; }
    const satz = attribut(t, 'data-srcset') || attribut(t, 'srcset');
    const u = (satz !== null ? ausSrcset(satz) : null) || attribut(t, 'data-src') || attribut(t, 'data-image') || attribut(t, 'data-lazy-src') || attribut(t, 'src');
    if (u) { rest.push(u); }
  }
  for (const m of html.matchAll(/background(?:-image)?\s*:[^;"'}]*url\((?:&quot;|["'])?([^"')]+?)(?:&quot;|["'])?\)/gi)) { rest.push(m[1]); }
  const rang = (u: string) => (INNEN.test(u) ? 2 : GUTES_FOTO.test(u) ? 0 : 1);
  const geordnet = [0, 1, 2].flatMap((n) => rest.filter((u) => rang(u) === n));
  const alle = [...meta.filter((u) => !INNEN.test(u)), ...geordnet, ...meta].map((u) => absolut(u, basis)).filter((u): u is string => u !== null && !STOCK.test(u) && !KEIN_FOTO.test(u.split('/').pop() || ''));
  return Array.from(new Set(alle)).slice(0, 14);
}

/** Gehört die Domain zum Projekt (ursinia-uster.ch) oder einer Firma mit mehreren Projekten (casavent.ch)? */
function projektDomain(url: string, name: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/é/g, 'e').split(/[^a-z0-9]+/).some((w) => w.length >= 4 && host.includes(w));
}
/** Vorschaubild der Startseite einer Firmen-Website: allgemeines Firmenbild, kein Projektbild */
async function firmenbilder(seite: string, name: string): Promise<string[]> {
  const u = new URL(seite);
  if (u.pathname === '/' || projektDomain(seite, name)) { return []; }
  try { const r = await holen(u.origin + '/', null, 8000); return r.ok ? kandidaten(await r.text(), u.origin + '/').slice(0, 4) : []; } catch { return []; }
}

function endung(typ: string): string { return typ.includes('png') ? 'png' : typ.includes('webp') ? 'webp' : typ.includes('gif') ? 'gif' : 'jpg'; }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') { return new Response('ok', { headers: cors }); }
  const a = admin();
  const ber = await berechtigt(req, a);
  if (!ber.ok) { return json({ error: 'nicht berechtigt' }, 401); }
  const body = await leseBody(req);
  const ids = Array.isArray(body.ids) ? (body.ids as string[]) : null;
  const limit = Math.min(Math.max(Number(body.limit) || 24, 1), 40);

  let q = a.from('neubauprojekte').select('id, name, website, quelle_url, bild_url, bild_fehler, bild_geprueft_am, bild_verworfen').is('bild_pfad', null).neq('phase', 'uninteressant');
  if (ids !== null) { q = q.in('id', ids); }
  const { data, error } = await q;
  if (error) { return json({ error: error.message }, 500); }
  const vorTag = new Date(Date.now() - 20 * 3600000).toISOString();
  const vorWoche = new Date(Date.now() - 7 * 86400000).toISOString();
  const seitenVon = (p: Projekt) => Array.from(new Set([p.website, p.quelle_url].filter((u): u is string => u !== null && /^https?:\/\/[^/]+/i.test(u) && !KEINE_PROJEKTSEITE.test(u))))
    .filter((u, i) => i === 0 && u === p.website ? true : new URL(u).pathname.replace(/\/(de|en)?\/?$/, '') !== '');
  const offen = ((data || []) as Projekt[]).filter((p) => p.bild_url !== null || seitenVon(p).length > 0)
    .filter((p) => ids !== null || body.neu === true || p.bild_geprueft_am === null || p.bild_geprueft_am < vorWoche || ((p.bild_fehler || '').includes('Seite 429') && p.bild_geprueft_am < vorTag)).slice(0, limit);

  // Dasselbe Bild bei zwei Projekten ist ein allgemeines Firmenbild, kein Projektbild
  const { data: benutzt } = await a.from('neubauprojekte').select('id, bild_url').not('bild_pfad', 'is', null);
  const vergeben = new Set(((benutzt || []) as { bild_url: string | null }[]).map((x) => (x.bild_url !== null ? schluessel(x.bild_url) : null)));
  // Gleiche Datei unter anderer Adresse (Platzhalter wie "Projektankündigung"): an der Dateigrösse erkennen
  const { data: dateien } = await a.storage.from('objektbilder').list('projekte', { limit: 1000 });
  const groessen = new Map<number, string>();
  for (const d of dateien || []) { const n = d.metadata !== null && d.metadata !== undefined ? Number(d.metadata.size) : NaN; if (n > 0) { groessen.set(n, d.name.split('.')[0]); } }

  async function pruefe(p: Projekt) {
    const fehler: string[] = [];
    const verworfen = new Set((p.bild_verworfen || []).map(schluessel));
    const sichern = async (bild: string, seite: string | null): Promise<string | null> => {
      try {
        const r = await holen(bild, seite, 10000);
        const typ = (r.headers.get('content-type') || '').split(';')[0];
        if (!r.ok || !/^image\/(jpeg|jpg|png|webp|gif)$/.test(typ)) { fehler.push(r.status + ' ' + typ + ' ' + bild.slice(-60)); return null; }
        const bytes = new Uint8Array(await r.arrayBuffer());
        const m = masse(bytes);
        if (m === null || m.b < MIN_B || m.h < MIN_H || m.b / m.h > 3.2 || m.b / m.h < 0.7 || bytes.byteLength > 10 * 1024 * 1024) { fehler.push((m !== null ? m.b + 'x' + m.h : 'Masse unbekannt') + ' ' + bild.slice(-60)); return null; }
        if (bytes.byteLength / (m.b * m.h) < MIN_DICHTE) { fehler.push('nur Grafik oder Logo ' + bild.slice(-60)); return null; }
        const gleich = groessen.get(bytes.byteLength);
        if (gleich !== undefined && gleich !== p.id) { fehler.push('gleiche Datei wie bei anderem Projekt ' + bild.slice(-40)); return null; }
        groessen.set(bytes.byteLength, p.id);
        const pfad = 'projekte/' + p.id + '.' + endung(typ);
        const up = await a.storage.from('objektbilder').upload(pfad, bytes, { contentType: typ, upsert: true });
        if (up.error) { fehler.push('Upload ' + up.error.message); return null; }
        return pfad;
      } catch (e) { fehler.push('nicht erreichbar ' + bild.slice(-60) + ' (' + String(e).slice(0, 60) + ')'); return null; }
    };
    let pfad: string | null = null; let quelle: string | null = null;
    if (p.bild_url !== null && !verworfen.has(schluessel(p.bild_url))) { pfad = await sichern(p.bild_url, p.website); quelle = p.bild_url; }
    for (const seite of seitenVon(p)) {
      if (pfad !== null) { break; }
      try {
        const r = await holen(seite, null);
        if (!r.ok) { fehler.push('Seite ' + r.status + ' ' + seite); continue; }
        const firma = await firmenbilder(seite, p.name);
        const liste = kandidaten(await r.text(), r.url || seite).filter((x) => !firma.some((f) => schluessel(f) === schluessel(x)) && !verworfen.has(schluessel(x)));
        if (liste.length === 0) { fehler.push('keine Bilder ' + seite); }
        for (const bild of liste) { if (vergeben.has(schluessel(bild))) { fehler.push('schon bei anderem Projekt ' + bild.slice(-40)); continue; } vergeben.add(schluessel(bild)); pfad = await sichern(bild, seite); if (pfad !== null) { quelle = bild; break; } }
      } catch (e) { fehler.push('Seite nicht erreichbar ' + seite + ' (' + String(e).slice(0, 80) + ')'); }
    }
    const jetzt = new Date().toISOString();
    await a.from('neubauprojekte').update(pfad !== null ? { bild_pfad: pfad, bild_url: quelle, bild_fehler: null, bild_geprueft_am: jetzt } : { bild_fehler: fehler.join('; ').slice(0, 900), bild_geprueft_am: jetzt }).eq('id', p.id).is('bild_pfad', null);
    return { id: p.id, name: p.name, ok: pfad !== null, info: pfad !== null ? quelle : fehler.join('; ').slice(0, 300) };
  }

  const ergebnis: { id: string; name: string; ok: boolean; info: string | null }[] = [];
  for (let i = 0; i < offen.length; i += 6) { ergebnis.push(...await Promise.all(offen.slice(i, i + 6).map(pruefe))); }
  return json({ geprueft: ergebnis.length, gesichert: ergebnis.filter((e) => e.ok).length, ergebnis });
});
