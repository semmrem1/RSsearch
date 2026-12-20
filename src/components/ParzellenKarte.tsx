import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Parzelle } from '../lib/types';
import { parzellenName, typInfo, weitereStrassen } from '../lib/parzellen';
import { chf } from '../lib/format';

interface Props {
  parzellen: Parzelle[];
  hoehe: number | string;
  markiert: string | null;
  gemerkt: Set<string>;
  onWaehlen: (id: string) => void;
}

const ATTRIBUTION = '© <a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener">swisstopo</a>, amtliche Vermessung';

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function popup(p: Parzelle): string {
  const t = typInfo(p.typ);
  const zeilen = [
    '<b>' + escape(p.adresse !== null ? parzellenName(p) : p.gemeinde) + '</b>' + (weitereStrassen(p).length > 0 ? '<br><span style="color:#666">im Bereich ' + escape(weitereStrassen(p).join(', ')) + '</span>' : ''),
    '<span style="color:' + t.farbe + ';font-weight:600">' + escape(t.name) + '</span> · Score ' + (p.score !== null ? p.score : '–'),
    escape((p.flaeche !== null ? p.flaeche + ' m²' : '') + (p.teilflaeche !== null ? ', teilbar ca. ' + p.teilflaeche + ' m²' : '') + (p.zone !== null ? ' · ' + p.zone : '')),
    p.score_detail !== null && p.score_detail.haus !== undefined && p.score_detail.fazit !== undefined ? escape(p.score_detail.fazit) : '',
    p.landwert !== null ? 'Landwert ca. ' + escape(chf(p.landwert, true)) : '',
    '<button type="button" class="linkbtn small" data-parzelle="' + escape(p.id) + '">Zur Parzelle</button>',
  ];
  return zeilen.filter((z) => z !== '').join('<br>');
}

export default function ParzellenKarte({ parzellen, hoehe, markiert, gemerkt, onWaehlen }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const karte = useRef<L.Map | null>(null);
  const ebene = useRef<L.LayerGroup | null>(null);
  const formen = useRef<Map<string, L.Layer>>(new Map());
  const grenzenRef = useRef<L.LatLngBounds | null>(null);
  const benutzt = useRef(false);
  const waehlenRef = useRef(onWaehlen);
  useEffect(() => { waehlenRef.current = onWaehlen; });

  useEffect(() => {
    if (box.current === null) { return; }
    const m = L.map(box.current, { center: [47.27, 8.77], zoom: 11, scrollWheelZoom: true });
    const grau = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-grau/default/current/3857/{z}/{x}/{y}.jpeg', { attribution: ATTRIBUTION, maxNativeZoom: 18, maxZoom: 20, opacity: 0.7 });
    const luft = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { attribution: ATTRIBUTION, maxNativeZoom: 20, maxZoom: 20 });
    const kataster = L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.kantone.cadastralwebmap-farbe/default/current/3857/{z}/{x}/{y}.png', { attribution: ATTRIBUTION, maxNativeZoom: 20, maxZoom: 20, minZoom: 15, opacity: 0.8 });
    grau.addTo(m);
    kataster.addTo(m);
    L.control.layers({ 'Karte grau': grau, Luftbild: luft }, { 'Grundstücke (ab Zoom 15)': kataster }, { position: 'topright' }).addTo(m);
    ebene.current = L.layerGroup().addTo(m);
    m.getContainer().addEventListener('click', (e) => {
      const ziel = e.target as HTMLElement;
      const id = ziel.getAttribute('data-parzelle');
      if (id !== null) { waehlenRef.current(id); }
    });
    karte.current = m;
    // Erst wenn der Container seine Höhe hat, stimmt fitBounds: bei jeder Grössenänderung neu einpassen,
    // solange niemand die Karte selbst verschoben oder gezoomt hat
    m.on('dragstart', () => { benutzt.current = true; });
    m.getContainer().addEventListener('wheel', () => { benutzt.current = true; }, { passive: true });
    const el = box.current;
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
      if (!benutzt.current && grenzenRef.current !== null) { m.fitBounds(grenzenRef.current, { padding: [16, 16] }); }
    });
    ro.observe(el);
    return () => { ro.disconnect(); m.remove(); karte.current = null; ebene.current = null; };
  }, []);

  // Parzellen zeichnen: Umriss plus Punkt, damit sie auch weit herausgezoomt sichtbar sind
  useEffect(() => {
    const g = ebene.current;
    const m = karte.current;
    if (g === null || m === null) { return; }
    g.clearLayers();
    formen.current = new Map();
    const grenzen: L.LatLng[] = [];
    for (const p of parzellen) {
      if (p.lat === null || p.lng === null) { continue; }
      const t = typInfo(p.typ);
      const merk = gemerkt.has(p.id);
      const gruppe = L.featureGroup();
      if (p.umriss !== null) {
        L.geoJSON(p.umriss as GeoJSON.GeoJsonObject, { style: { color: t.farbe, weight: 2, fillColor: t.farbe, fillOpacity: 0.25 } }).addTo(gruppe);
      }
      const haus = p.score_detail !== null && p.typ === 'unbebaut' ? p.score_detail.haus : undefined;
      if (haus !== undefined && haus.bereich !== null) {
        L.geoJSON(haus.bereich, { style: { color: '#0097B5', weight: 1, dashArray: '4 3', fillColor: '#00B7DB', fillOpacity: 0.2 } }).addTo(gruppe);
      }
      if (haus !== undefined && haus.form !== null) {
        L.geoJSON(haus.form, { style: { color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 0.85 } }).addTo(gruppe);
      }
      L.circleMarker([p.lat, p.lng], { radius: merk ? 8 : 6, color: '#fff', weight: merk ? 2.5 : 1.5, fillColor: t.farbe, fillOpacity: 1 }).addTo(gruppe);
      gruppe.bindPopup(popup(p));
      gruppe.addTo(g);
      formen.current.set(p.id, gruppe);
      grenzen.push(L.latLng(p.lat, p.lng));
    }
    grenzenRef.current = grenzen.length > 0 ? L.latLngBounds(grenzen).pad(0.05) : null;
    if (grenzenRef.current !== null && markiert === null) {
      m.invalidateSize();
      m.fitBounds(grenzenRef.current, { padding: [16, 16] });
      const b = grenzenRef.current;
      window.setTimeout(() => { if (karte.current !== null && !benutzt.current) { karte.current.invalidateSize(); karte.current.fitBounds(b, { padding: [16, 16] }); } }, 150);
    }
  }, [parzellen, gemerkt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = karte.current;
    if (markiert === null || m === null) { return; }
    const p = parzellen.find((x) => x.id === markiert);
    const f = formen.current.get(markiert);
    if (p === undefined || p.lat === null || p.lng === null || f === undefined) { return; }
    benutzt.current = true;
    m.invalidateSize();
    m.setView([p.lat, p.lng], Math.max(m.getZoom(), 17));
    (f as L.FeatureGroup).openPopup([p.lat, p.lng]);
  }, [markiert]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="karte" style={{ height: hoehe }} />;
}
