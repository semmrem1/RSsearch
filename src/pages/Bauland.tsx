import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { chf } from '../lib/format';
import { BAULAND, BAULAND_ANGEBOTE, BAULAND_STAND, KANTON_ZH_M2 } from '../data/bauland';
import { baulandFarbe, baulandWerte, baulandWertVon, formatBauland, legendeBauland, m2, type BaulandMass, type BaulandWert } from '../lib/baulandkarte';
import { anzeigeName } from '../lib/steuerkarte';
import type { GemeindeProps, SteuerGeo } from '../components/SteuerKarte';

// Leaflet erst laden, wenn die Karte gebraucht wird
const GemeindeKarte = lazy(() => import('../components/GemeindeKarte'));

const MASSE: { id: BaulandMass; label: string; hinweis: string }[] = [
  { id: 'mittel', label: 'Ø 3 Jahre', hinweis: 'Mittel der letzten drei Jahre, gewichtet nach Anzahl Verkäufen. Robuster als ein einzelnes Jahr, weil pro Gemeinde nur wenige Parzellen pro Jahr verkauft werden. Bei sehr wenigen Verkäufen gilt der Median über 3 bzw. 5 Jahre zusammen (gepoolt, Statistik Kanton Zürich).' },
  { id: 'aktuell', label: 'Neustes Jahr', hinweis: 'Median der effektiv bezahlten Preise im neusten Jahr der Statistik (ZH: 2025, provisorisch). Bei wenigen Verkäufen stark zufallsabhängig.' },
  { id: 'parzelle', label: 'Landpreis Parzelle', hinweis: 'Landpreis für die eingegebene Parzellengrösse (Basis Ø 3 Jahre) und was vom Budget für Bau, Umgebung und Nebenkosten bleibt.' },
];

const SPEICHER = 'primmo.bauland';

function laden(): { m2: number; budget: number } {
  try {
    const roh = window.localStorage.getItem(SPEICHER);
    if (roh !== null) {
      const d = JSON.parse(roh) as { m2?: number; budget?: number };
      return { m2: typeof d.m2 === 'number' && d.m2 > 0 ? d.m2 : 400, budget: typeof d.budget === 'number' && d.budget > 0 ? d.budget : 2250000 };
    }
  } catch { /* Speicher nicht verfügbar */ }
  return { m2: 400, budget: 2250000 };
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export default function Bauland() {
  const start = useMemo(() => laden(), []);
  const [geo, setGeo] = useState<SteuerGeo | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [mass, setMass] = useState<BaulandMass>('mittel');
  const [flaeche, setFlaeche] = useState<number>(start.m2);
  const [budget, setBudget] = useState<number>(start.budget);
  const [markiert, setMarkiert] = useState<number | null>(null);
  const kartenBox = useRef<HTMLElement | null>(null);

  useEffect(() => {
    fetch(import.meta.env.BASE_URL + 'geo/steuern-region.json')
      .then((r) => { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.json(); })
      .then((d) => setGeo(d as SteuerGeo))
      .catch(() => setFehler('Gemeindegrenzen konnten nicht geladen werden.'));
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(SPEICHER, JSON.stringify({ m2: flaeche, budget })); } catch { /* egal */ }
  }, [flaeche, budget]);

  const qm = flaeche > 0 ? flaeche : 0;
  const werte = useMemo(() => baulandWerte(qm), [qm]);
  const werteMap = useMemo(() => new Map(werte.map((w) => [w.bfs, w])), [werte]);
  const fokus = useMemo(() => werte.map((w) => w.bfs), [werte]);
  const hinweis = MASSE.find((m) => m.id === mass) as { hinweis: string };
  const legende = legendeBauland(mass, qm);
  const sortiert = werte.slice().sort((a, b) => baulandWertVon(a, mass) - baulandWertVon(b, mass));

  const farbe = useCallback((bfs: number) => {
    const w = werteMap.get(bfs);
    return w === undefined ? '#D9DBD6' : baulandFarbe(baulandWertVon(w, mass), mass, qm);
  }, [werteMap, mass, qm]);

  const tooltip = useCallback((p: GemeindeProps) => {
    const name = escape(anzeigeName(p.name));
    const w = werteMap.get(p.bfs);
    if (w === undefined) { return '<b>' + name + '</b>: nicht recherchiert<div class="xs muted">' + escape(p.kanton + ', ' + p.bezirk) + '</div>'; }
    let html = '<b>' + name + ':</b> ' + escape(formatBauland(w, mass));
    if (mass === 'parzelle') { html += '<div class="xs">' + escape(qm + ' m² × ' + m2(w.mittel)) + '</div>'; }
    if (w.art === 'statistik') {
      html += '<div class="xs">' + escape('Median ' + w.aktuellJahr + ': ' + m2(w.aktuell) + ' (' + w.aktuellFaelle + ' Verkäufe)') + '</div>';
      html += '<div class="xs">' + escape(w.mittelText + ': ' + m2(w.mittel)) + '</div>';
    } else {
      html += '<div class="xs">' + escape('Spanne ' + chf(w.von) + ' bis ' + chf(w.bis) + ' CHF/m²') + '</div>';
    }
    html += '<div class="xs muted">' + escape(p.kanton + ', ' + p.bezirk) + '</div>';
    return html;
  }, [werteMap, mass, qm]);

  const zeigen = (bfs: number) => {
    setMarkiert(bfs);
    const el = kartenBox.current;
    if (el !== null) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
  };

  const rest = (w: BaulandWert): number => budget - w.parzelle;
  const reiheJahre = Array.from(new Set(BAULAND.flatMap((g) => g.reihe.map((j) => j.jahr)))).sort((a, b) => a - b);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Bauland</h1>
          <p className="sub">Preise pro m² Grundstück für unüberbautes Wohnbauland in den Gemeinden des Parzellen-Radars (Uster, Pfäffikon ZH, Meilen bis Rapperswil-Jona ohne Hombrechtikon, Oberrieden bis Lachen SZ). Hell = günstig, dunkel = teuer. Über eine Gemeinde fahren (auf dem Handy antippen) zeigt den genauen Wert.</p>
        </div>
        <nav className="seg" aria-label="Gemeindevergleich">
          <NavLink to="/steuern">Steuern</NavLink>
          <NavLink to="/bauland">Bauland</NavLink>
        </nav>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <div className="seg" role="tablist" aria-label="Wert auf der Karte" style={{ flexWrap: 'wrap' }}>
          {MASSE.map((m) => (
            <button key={m.id} type="button" role="tab" aria-pressed={mass === m.id} aria-selected={mass === m.id} onClick={() => setMass(m.id)}>{m.label}</button>
          ))}
        </div>
        <label className="small bauland-eingabe">Parzelle
          <input className="input" type="number" inputMode="numeric" min={50} step={10} value={flaeche || ''} onChange={(e) => setFlaeche(Number(e.target.value))} aria-label="Parzellengrösse in m²" />m²
        </label>
        <label className="small bauland-eingabe">Budget total CHF
          <input className="input" type="number" inputMode="numeric" min={0} step={50000} value={budget || ''} onChange={(e) => setBudget(Number(e.target.value))} aria-label="Gesamtbudget in CHF" style={{ width: 130 }} />
        </label>
      </div>

      <section className="card" ref={kartenBox}>
        <p className="small muted" style={{ padding: '14px 22px 12px', margin: 0 }}>{hinweis.hinweis}</p>
        {fehler !== null ? <div className="empty">{fehler}</div> : null}
        {geo !== null ? (
          <Suspense fallback={<div className="karte" style={{ height: 'var(--karte-hoehe)' }} />}>
            <GemeindeKarte geo={geo} farbe={farbe} tooltip={tooltip} fokus={fokus} hoehe="var(--karte-hoehe)" markiert={markiert} version={mass + '|' + qm} onWaehlen={setMarkiert} />
          </Suspense>
        ) : fehler === null ? <div className="karte" style={{ height: 'var(--karte-hoehe)' }} /> : null}
        <div className="karte-legende steuer-legende">
          {legende.map((l) => <span key={l.text}><i style={{ background: l.farbe }} />{l.text}</span>)}
          <span><i style={{ background: '#D9DBD6' }} />nicht recherchiert</span>
        </div>
      </section>

      <section className="card">
        <div className="card-head" style={{ padding: '16px 22px 10px' }}>
          <h2>Vergleich</h2>
          <span className="small muted">Kanton Zürich gesamt: {m2(KANTON_ZH_M2)}</span>
        </div>
        <div className="steuer-tabelle-wrap">
          <table className="fin-tabelle steuer-tabelle bauland-tabelle">
            <thead>
              <tr>
                <th>Gemeinde</th>
                <th>Kt.</th>
                <th className="r">Neustes Jahr</th>
                <th className="r">25 % bis 75 %</th>
                <th className="r">Ø 3 Jahre</th>
                <th className="r" title="Ø 3 Jahre gegenüber Ø 2016 bis 2018">Veränderung seit 2016/18</th>
                <th className="r">Land {qm} m²</th>
                <th className="r">Rest Budget</th>
              </tr>
            </thead>
            <tbody>
              {sortiert.map((w) => (
                <tr key={w.bfs} className={markiert === w.bfs ? 'aktiv' : ''} onClick={() => zeigen(w.bfs)} title="Auf der Karte zeigen">
                  <td><i className="steuer-punkt" style={{ background: baulandFarbe(baulandWertVon(w, mass), mass, qm) }} />{w.name}{w.art === 'schaetzung' ? <span className="chip neutral bauland-chip">Schätzung</span> : null}</td>
                  <td>{w.kanton}</td>
                  <td className="r tnum">{chf(w.aktuell)}{w.aktuellJahr !== null ? <span className="xs muted"> {w.aktuellJahr}, {w.aktuellFaelle} Verk.</span> : null}</td>
                  <td className="r tnum">{w.von !== null && w.bis !== null ? chf(w.von) + ' bis ' + chf(w.bis) : '–'}</td>
                  <td className="r tnum"><b>{chf(w.mittel)}</b></td>
                  <td className="r tnum">{w.trend !== null ? (w.trend > 0 ? '+' : '') + w.trend + ' %' : '–'}</td>
                  <td className="r tnum">{chf(w.parzelle, true)}</td>
                  <td className={'r tnum' + (rest(w) < 0 ? ' neg' : '')}>{chf(rest(w), true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="xs muted" style={{ padding: '12px 22px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span>Werte in CHF pro m² Grundstück. «Rest Budget» = Budget minus Landpreis; davon gehen noch Baukosten, Umgebung, Anschlussgebühren, Notar und Grundbuch ab.</span>
          {werte.map((w) => <span key={w.bfs}><b>{w.name}:</b> {w.herleitung}</span>)}
        </div>
      </section>

      <section className="card">
        <div className="card-head" style={{ padding: '16px 22px 10px' }}>
          <h2>Verlauf <span className="muted">(Median CHF/m², Anzahl Verkäufe)</span></h2>
        </div>
        <div className="steuer-tabelle-wrap">
          <table className="fin-tabelle bauland-verlauf">
            <thead>
              <tr>
                <th>Jahr</th>
                {BAULAND.filter((g) => g.reihe.length > 0).map((g) => <th key={g.bfs} className="r">{g.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {reiheJahre.slice().reverse().map((j) => (
                <tr key={j}>
                  <td>{j}{j >= 2023 ? <span className="xs muted"> prov.</span> : null}</td>
                  {BAULAND.filter((g) => g.reihe.length > 0).map((g) => {
                    const e = g.reihe.find((x) => x.jahr === j);
                    return <td key={g.bfs} className="r tnum">{e !== undefined ? <>{chf(e.median)} <span className="xs muted">({e.faelle})</span></> : '–'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="xs muted" style={{ padding: '12px 22px 16px', margin: 0 }}>Für Rapperswil-Jona und die Schwyzer Gemeinden gibt es keine öffentliche Zeitreihe (St. Gallen und Schwyz publizieren keine Verkaufspreise pro Gemeinde; Schwyz: Richtwerte der Steuerverwaltung). «–» = weniger als 4 Verkäufe, aus Datenschutzgründen nicht ausgewiesen.</p>
      </section>

      <section className="card">
        <div className="card-head" style={{ padding: '16px 22px 10px' }}>
          <h2>Aktuelle Angebote <span className="muted">({BAULAND_ANGEBOTE.length})</span></h2>
          <span className="small muted">Angebotspreise, Stand {BAULAND_STAND}</span>
        </div>
        <div className="steuer-tabelle-wrap">
          <table className="fin-tabelle bauland-angebote">
            <thead>
              <tr>
                <th>Ort</th>
                <th className="r">Fläche</th>
                <th className="r">Preis</th>
                <th className="r">CHF/m²</th>
                <th>Hinweis</th>
              </tr>
            </thead>
            <tbody>
              {BAULAND_ANGEBOTE.map((a) => (
                <tr key={a.url + a.adresse}>
                  <td><a href={a.url} target="_blank" rel="noopener">{a.adresse}</a>{a.anbieter !== null ? <div className="xs muted">{a.anbieter}</div> : null}</td>
                  <td className="r tnum">{a.flaeche !== null ? chf(a.flaeche) + ' m²' : '–'}</td>
                  <td className="r tnum">{chf(a.preis, true)}{a.preis_vorher !== undefined ? <div className="xs muted">vorher {chf(a.preis_vorher)}</div> : null}</td>
                  <td className="r tnum"><b>{a.preis !== null && a.flaeche !== null ? chf(a.preis / a.flaeche) : '–'}</b></td>
                  <td className="small">{a.hinweis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="xs muted" style={{ padding: '12px 22px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Quellen: {Array.from(new Set(BAULAND.map((g) => g.quelle))).join('; ')}. Angebote: homegate.ch. Gemeindegrenzen: BFS, Stand 2026.</span>
          <span>Statistik ZH: nur Freihandverkäufe in Wohn- und Mischzonen, ohne Erbgänge und Schenkungen; Werte der letzten drei Jahre sind provisorisch.</span>
        </div>
      </section>
    </>
  );
}
