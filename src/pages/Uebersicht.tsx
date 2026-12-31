import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/AppContext';
import { useObjekte, type AngebotWahl } from '../hooks/useObjekte';
import AngebotSchalter from '../components/AngebotSchalter';
import { dateTime, istMiete } from '../lib/format';
import ObjektTable from '../components/ObjektTable';
import ObjektBild from '../components/ObjektBild';
import ObjektForm from '../components/ObjektForm';
import Icon from '../components/Icon';
import Laden from '../components/Laden';
import FilterBar from '../components/FilterBar';
import { filtern, uneinig, useObjektFilter } from '../lib/filter';
import { chf, pct, dateShort, relative, dow, dayNum, isToday } from '../lib/format';
import type { Aktivitaet, ObjektUebersicht, Snapshot } from '../lib/types';

interface FeedItem { key: string; when: string; kind: string; cls: string; title: string; detail: string; objektId: string; objekt: ObjektUebersicht | null }

export default function Uebersicht() {
  const { profiles, me, haushalt, budgetPosten, leser } = useApp();
  // Kennzahlen, Feed und nächste Schritte zeigen Kauf und Miete; die Tabelle braucht je eigene Spalten
  const [angebot, setAngebot] = useState<AngebotWahl>('alle');
  const [liste, setListe] = useState<AngebotWahl>('kauf');
  const { objekte: alle, loading, reload, offlineStand } = useObjekte('alle');
  const objekte = useMemo(() => (angebot === 'alle' ? alle : alle.filter((o) => istMiete(o) === (angebot === 'miete'))), [alle, angebot]);
  const listenObjekte = useMemo(() => alle.filter((o) => istMiete(o) === (liste === 'miete')), [alle, liste]);
  const [snaps, setSnaps] = useState<Snapshot[]>([]);
  const [todos, setTodos] = useState<Aktivitaet[]>([]);
  const [filter, setFilter] = useObjektFilter('uebersicht');
  const [showForm, setShowForm] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    supabase.from('snapshots').select('*').order('datum', { ascending: false }).limit(40)
      .then(({ data }) => { if (data) { setSnaps(data as Snapshot[]); } });
    supabase.from('aktivitaeten').select('*').eq('erledigt', false).not('faellig_am', 'is', null).order('faellig_am').limit(6)
      .then(({ data }) => { if (data) { setTodos(data as Aktivitaet[]); } });
  }, []);

  const byId = useMemo(() => {
    const m = new Map<string, (typeof objekte)[number]>();
    objekte.forEach((o) => m.set(o.id, o));
    return m;
  }, [objekte]);

  const since = new Date(); since.setDate(since.getDate() - 7);
  const sinceIso = since.toISOString();
  const aktiv = objekte.filter((o) => o.markt_status === 'aktiv');
  const neuHeute = objekte.filter((o) => isToday(o.erstmals_gesehen)).length;
  const snapsHier = angebot === 'alle' ? snaps : snaps.filter((s) => byId.has(s.objekt_id));
  const preisAenderungen = snapsHier.filter((s) => s.typ === 'preis' && s.datum >= sinceIso);
  const imProzess = objekte.filter((o) => o.stufe_phase >= 2 && o.stufe_phase <= 5).length;
  const besichtigungen = objekte.filter((o) => o.stufe_code === 'besichtigung_geplant').length;

  const feed: FeedItem[] = snapsHier
    .filter((s) => s.typ !== 'bestaetigt')
    .slice(0, 8)
    .map((s) => {
      const o = byId.get(s.objekt_id);
      const name = (o && istMiete(o) ? 'Miete: ' : '') + (o ? o.ort + (o.adresse ? ', ' + o.adresse : '') : 'Objekt');
      const facts = o ? [o.zimmer !== null ? o.zimmer + ' Zi' : null, o.flaeche_m2 !== null ? o.flaeche_m2 + ' m²' : null].filter((x) => x !== null).join(' · ') : '';
      let kind = 'Update'; let cls = 'neutral'; let detail = s.kommentar || '';
      if (s.typ === 'erfasst') { kind = 'Neu'; cls = 'accent'; detail = facts + (s.neu ? ' · CHF ' + chf(Number(s.neu)) : ''); }
      else if (s.typ === 'preis') {
        const alt = Number(s.alt); const neu = Number(s.neu);
        kind = neu < alt ? 'Preis ↓' : 'Preis ↑'; cls = neu < alt ? 'accent' : 'warm';
        detail = 'CHF ' + chf(alt) + ' → ' + chf(neu) + ' (' + pct(neu - alt, alt) + ')';
      }
      else if (s.typ === 'status') {
        if (s.neu === 'offline') { kind = 'Offline'; cls = 'warm'; detail = 'Inserat nicht mehr online, offline genommen am ' + dateShort(s.datum); }
        else if (s.neu === 'aktiv') { kind = 'Wieder online'; cls = 'green'; detail = 'Inserat ist wieder beim Makler aufgeschaltet'; }
        else { kind = 'Markt'; cls = 'warm'; detail = (s.alt || '') + ' → ' + (s.neu || ''); }
      }
      else if (s.typ === 'neue_quelle') { kind = 'Neue Quelle'; cls = 'neutral'; detail = s.neu || detail; }
      else if (s.typ === 'dublette') { kind = 'Dublette'; cls = 'neutral'; }
      return { key: 'snap' + s.id, when: relative(s.datum) === 'heute' ? new Date(s.datum).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }) : dateShort(s.datum), kind, cls, title: name, detail, objektId: s.objekt_id, objekt: o !== undefined ? o : null };
    });

  const filtered = filtern(listenObjekte, filter, { me: me !== null ? me.id : null, haushalt, profiles, posten: budgetPosten });
  const uneinige = objekte.filter((o) => o.stufe_phase !== 9 && uneinig(o));

  return (
    <>
      {offlineStand !== null ? <div className="notice">Keine Verbindung. Daten vom Stand {dateTime(offlineStand)}.</div> : null}
      <div className="page-head">
        <div>
          <h1>Übersicht</h1>
          <p className="sub">Kauf bis CHF 2.5 Mio · Miete bis CHF 4'000 pro Monat · ab 4.5 Zimmer · Zürichsee, Obersee, Uster, Pfäffikon ZH</p>
        </div>
        <AngebotSchalter wert={angebot} onChange={(w) => { setAngebot(w); if (w !== 'alle') { setListe(w); } }} />
        {!leser ? <button type="button" className="btn primary" onClick={() => setShowForm(true)}><Icon name="plus" size={18} />{liste === 'miete' ? 'Mietobjekt erfassen' : 'Inserat erfassen'}</button> : null}
      </div>

      <section className="kpis" aria-label="Kennzahlen">
        <Link to={angebot === 'miete' ? '/miete' : '/inserate'} className="kpi"><span className="kpi-titel"><Icon name="haus" size={18} />Aktive Inserate</span><span className="v tnum">{aktiv.length}</span><span className="muted small">von {objekte.length} im Suchgebiet</span></Link>
        <div className="kpi accent"><span className="kpi-titel"><Icon name="neu" size={18} />Neu heute</span><span className="v tnum">{neuHeute}</span><span className="muted small">{feed.filter((f) => f.kind === 'Neu').length} im Feed</span></div>
        <div className="kpi"><span className="kpi-titel"><Icon name="preis" size={18} />Preisänderungen</span><span className="v tnum">{preisAenderungen.length}</span><span className="muted small">{preisAenderungen.filter((s) => Number(s.neu) < Number(s.alt)).length} gesenkt, letzte 7 Tage</span></div>
        <Link to="/pipeline" className="kpi"><span className="kpi-titel"><Icon name="pipeline" size={18} />Im Prozess</span><span className="v tnum">{imProzess}</span><span className="muted small">{besichtigungen} Besichtigung{besichtigungen === 1 ? '' : 'en'} geplant</span></Link>
      </section>

      <div className="two-col">
        <section className="card pad main" aria-labelledby="feed-h">
          <div className="card-head" style={{ paddingBottom: 8 }}>
            <h2 id="feed-h">Neu &amp; geändert</h2>
            <Link to={angebot === 'miete' ? '/miete' : '/inserate'} className="small">Alle Inserate</Link>
          </div>
          <div className="rows feed-gitter">
            {feed.length === 0 ? <div className="empty">Noch keine Ereignisse.</div> : null}
            {feed.map((f) => (
              <Link key={f.key} to={'/inserate/' + f.objektId} className="feed-zeile">
                {f.objekt !== null ? <ObjektBild o={f.objekt} className="thumb" /> : <span className="objbild thumb" />}
                <span className="feed-text">
                  <span className="feed-titel">{f.title}</span>
                  <span className="muted small tnum">{f.detail}</span>
                </span>
                <span className="feed-rechts">
                  <span className={'chip ' + f.cls}>{f.kind}</span>
                  <span className="muted xs tnum">{f.when}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="card pad side" aria-labelledby="next-h">
          <h2 id="next-h">Nächste Schritte</h2>
          <div className="rows">
            {todos.length === 0 ? <div className="empty">Keine offenen Termine. Im Inserat eine Aktivität mit Fälligkeit erfassen.</div> : null}
            {todos.map((t) => {
              const o = byId.get(t.objekt_id);
              const who = profiles.find((p) => p.id === t.user_id);
              return (
                <Link key={t.id} to={'/inserate/' + t.objekt_id} className="schritt-zeile">
                  <span className="schritt-datum">
                    <span className="xs">{dow(t.faellig_am as string)}</span>
                    <span className="tnum">{dayNum(t.faellig_am as string)}</span>
                  </span>
                  <span className="feed-text">
                    <span className="feed-titel">{t.titel}</span>
                    <span className="muted small">{o ? o.ort : ''}{who ? ' · ' + who.name.split(' ')[0] : ''}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      {uneinige.length > 0 ? (
        <section className="card pad" aria-labelledby="uneinig-h">
          <div className="card-head"><h2 id="uneinig-h">Uneinig ({uneinige.length})</h2><span className="small muted">Ihr bewertet diese Objekte deutlich unterschiedlich</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {uneinige.map((o) => (
              <Link key={o.id} to={'/inserate/' + o.id} className="chip outline" style={{ padding: '8px 10px' }}>
                {o.ort}{o.adresse ? ', ' + o.adresse : ''} · {profiles.map((p) => { const s = o.kriterien_scores[p.id]; const b = o.bewertungen[p.id]; return p.kuerzel + ' ' + (s !== undefined ? Number(s).toFixed(1) : b ? b.sterne + '★' : '–'); }).join(' / ')}
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card liste-voll" aria-labelledby="list-h">
        <div className="card-head list-head">
          <h2 id="list-h">{liste === 'miete' ? 'Alle Mietobjekte' : 'Alle Kaufobjekte'}</h2>
          <AngebotSchalter ohneAlle wert={liste} onChange={setListe} />
          <span className="small muted">Spaltentitel antippen zum Sortieren</span>
        </div>
        <FilterBar objekte={listenObjekte} wert={filter} onChange={setFilter} treffer={filtered.length} miete={liste === 'miete'} />
        {loading ? <Laden /> : <ObjektTable key={liste} rows={filtered} onBewertet={reload} miete={liste === 'miete'} />}
      </section>

      {showForm ? <ObjektForm angebot={liste === 'miete' ? 'miete' : 'kauf'} onClose={() => setShowForm(false)} onSaved={(id) => { setShowForm(false); reload(); nav('/inserate/' + id); }} /> : null}
    </>
  );
}
