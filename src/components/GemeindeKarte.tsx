import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { GemeindeProps, SteuerGeo } from './SteuerKarte';

/**
 * Gemeindekarte im Stil der Steuern-Karte, aber mit frei wählbarer Färbung und Tooltip.
 * Genutzt vom Reiter «Bauland». Gemeinden ohne Wert erscheinen grau.
 */
interface Props {
  geo: SteuerGeo;
  /** Füllfarbe pro BFS-Nummer */
  farbe: (bfs: number) => string;
  /** Tooltip-HTML pro Gemeinde (Werte vorher escapen) */
  tooltip: (p: GemeindeProps) => string;
  /** Diese Gemeinden werden umrandet und beim Start ins Bild gerückt */
  fokus: number[];
  hoehe: number | string;
  markiert: number | null;
  /** Ändert sich der Schlüssel, werden Farben und Tooltips neu gesetzt */
  version: string;
  onWaehlen?: (bfs: number) => void;
}

const ATTRIBUTION = '© <a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener">swisstopo</a>, BFS';

export default function GemeindeKarte({ geo, farbe, tooltip, fokus, hoehe, markiert, version, onWaehlen }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const karte = useRef<L.Map | null>(null);
  const ebene = useRef<L.GeoJSON | null>(null);
  const hover = useRef<number | null>(null);
  const aktuell = useRef({ farbe, tooltip, fokus, markiert });
  const waehlenRef = useRef(onWaehlen);
  useEffect(() => { waehlenRef.current = onWaehlen; });

  const stil = (f: Feature<Geometry, GemeindeProps> | undefined): L.PathOptions => {
    if (f === undefined) { return {}; }
    const a = aktuell.current;
    const bfs = f.properties.bfs;
    const imFokus = a.fokus.includes(bfs);
    const hervor = hover.current === bfs || a.markiert === bfs;
    return {
      fillColor: a.farbe(bfs),
      fillOpacity: imFokus ? 0.9 : 0.55,
      color: hervor ? '#15181C' : imFokus ? '#3E454C' : '#FFFFFF',
      weight: hervor ? 3 : imFokus ? 1.8 : 0.8,
      opacity: 1,
    };
  };

  useEffect(() => {
    if (box.current === null) { return; }
    const b = geo.bounds;
    const grenzen = L.latLngBounds([[b[1], b[0]], [b[3], b[2]]]);
    const m = L.map(box.current, { scrollWheelZoom: true, zoomSnap: 0.25, maxBounds: grenzen.pad(0.6) });
    m.createPane('gk-gemeinden').style.zIndex = '410';
    m.createPane('gk-seen').style.zIndex = '420';
    m.createPane('gk-kantone').style.zIndex = '430';
    for (const n of ['gk-seen', 'gk-kantone']) { (m.getPane(n) as HTMLElement).style.pointerEvents = 'none'; }
    L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-grau/default/current/3857/{z}/{x}/{y}.jpeg', { attribution: ATTRIBUTION, maxNativeZoom: 18, maxZoom: 18, minZoom: 8, opacity: 0.55 }).addTo(m);

    const g = L.geoJSON(geo.gemeinden as FeatureCollection, {
      pane: 'gk-gemeinden',
      style: (f) => stil(f as Feature<Geometry, GemeindeProps>),
      onEachFeature: (f, layer) => {
        const p = (f as Feature<Geometry, GemeindeProps>).properties;
        layer.bindTooltip(aktuell.current.tooltip(p), { sticky: true, direction: 'auto', offset: [12, 0], className: 'steuer-tip', opacity: 1 });
        layer.on('mouseover', () => {
          hover.current = p.bfs;
          (layer as L.Path).setStyle(stil(f as Feature<Geometry, GemeindeProps>));
          (layer as L.Path).bringToFront();
        });
        layer.on('mouseout', () => {
          hover.current = null;
          (layer as L.Path).setStyle(stil(f as Feature<Geometry, GemeindeProps>));
        });
        layer.on('click', (e: L.LeafletMouseEvent) => {
          layer.openTooltip(e.latlng);
          if (waehlenRef.current !== undefined) { waehlenRef.current(p.bfs); }
        });
      },
    }).addTo(m);
    ebene.current = g;
    L.geoJSON(geo.seen, { pane: 'gk-seen', interactive: false, style: { fillColor: '#CFE0EC', fillOpacity: 1, color: '#A9C7DC', weight: 0.6 } }).addTo(m);
    L.geoJSON(geo.kantone, { pane: 'gk-kantone', interactive: false, style: { color: '#FFFFFF', weight: 3.5, opacity: 1, fill: false } }).addTo(m);

    // Start: die Fokus-Gemeinden ins Bild rücken, sonst die ganze Region
    const fg: { b: L.LatLngBounds | null } = { b: null };
    g.eachLayer((layer) => {
      const f = (layer as L.Polygon).feature as Feature<Geometry, GemeindeProps> | undefined;
      if (f !== undefined && aktuell.current.fokus.includes(f.properties.bfs)) {
        const bb = (layer as L.Polygon).getBounds();
        fg.b = fg.b === null ? L.latLngBounds(bb.getSouthWest(), bb.getNorthEast()) : fg.b.extend(bb);
        (layer as L.Path).bringToFront();
      }
    });
    const einpassen = () => { if (fg.b !== null) { m.fitBounds(fg.b.pad(0.12), { padding: [12, 12] }); } else { m.fitBounds(grenzen, { padding: [12, 12] }); } };
    einpassen();
    karte.current = m;

    // Solange die Seite noch aufbaut (Höhe ändert sich), nach jeder Grössenänderung neu einpassen
    const gestartet = Date.now();
    const el = box.current;
    const ro = new ResizeObserver(() => { m.invalidateSize(); if (Date.now() - gestartet < 1500) { einpassen(); } });
    ro.observe(el);
    return () => { ro.disconnect(); m.remove(); karte.current = null; ebene.current = null; };
  }, [geo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    aktuell.current = { farbe, tooltip, fokus, markiert };
    const g = ebene.current;
    if (g === null) { return; }
    g.eachLayer((layer) => {
      const f = (layer as L.Polygon).feature as Feature<Geometry, GemeindeProps> | undefined;
      if (f === undefined) { return; }
      (layer as L.Path).setStyle(stil(f));
      layer.setTooltipContent(tooltip(f.properties));
      if (fokus.includes(f.properties.bfs) || markiert === f.properties.bfs) { (layer as L.Path).bringToFront(); }
    });
    if (markiert !== null && karte.current !== null) {
      g.eachLayer((layer) => {
        const f = (layer as L.Polygon).feature as Feature<Geometry, GemeindeProps> | undefined;
        if (f !== undefined && f.properties.bfs === markiert && karte.current !== null) {
          const bb = (layer as L.Polygon).getBounds();
          if (!karte.current.getBounds().contains(bb)) { karte.current.fitBounds(bb, { maxZoom: 12, padding: [40, 40] }); }
          layer.openTooltip(bb.getCenter());
        }
      });
    }
  }, [version, markiert]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="karte steuer-karte" style={{ height: hoehe }} />;
}
