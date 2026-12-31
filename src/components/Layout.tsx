import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/AppContext';
import { dateTime } from '../lib/format';
import { themaLesen, themaSetzen, type Thema } from '../lib/thema';
import type { LaufProtokoll } from '../lib/types';
import Icon, { Logo, type IconName } from './Icon';

export function Avatar({ id, size }: { id: string | null; size?: 'sm' }) {
  const { profileById } = useApp();
  const p = profileById(id);
  const cls = 'avatar' + (size === 'sm' ? ' sm' : '');
  if (p === null) {
    return <span className={cls} style={{ background: 'var(--neutral-soft)', color: 'var(--ink-2)' }} title="System"><Icon name="einstellungen" size={16} /></span>;
  }
  return <span className={cls} style={{ background: p.farbe }} title={p.name}>{p.kuerzel}</span>;
}

interface Ziel { pfad: string; name: string; icon: IconName }
const GRUPPEN: { name: string; ziele: Ziel[] }[] = [
  { name: 'Suche', ziele: [
    { pfad: '/', name: 'Übersicht', icon: 'uebersicht' },
    { pfad: '/inserate', name: 'Inserate', icon: 'haus' },
    { pfad: '/miete', name: 'Miete', icon: 'miete' },
    { pfad: '/karte', name: 'Karte', icon: 'karte' },
    { pfad: '/pipeline', name: 'Pipeline', icon: 'pipeline' },
  ] },
  { name: 'Neubau und Land', ziele: [
    { pfad: '/projekte', name: 'Projekte', icon: 'projekte' },
    { pfad: '/radar', name: 'Baugesuche', icon: 'radar' },
    { pfad: '/parzellen', name: 'Parzellen', icon: 'parzellen' },
    { pfad: '/bauland', name: 'Bauland', icon: 'bauland' },
  ] },
  { name: 'Grundlagen', ziele: [
    { pfad: '/steuern', name: 'Steuern', icon: 'steuern' },
    { pfad: '/dokumente', name: 'Dokumente', icon: 'dokumente' },
  ] },
];
/** Handy: vier Haupttabs, alles Weitere unter «Mehr» */
const TABS = ['/', '/inserate', '/karte', '/projekte'];
const ALLE_ZIELE = GRUPPEN.flatMap((g) => g.ziele);

const THEMEN: { wert: Thema; name: string; icon: IconName }[] = [
  { wert: 'system', name: 'Automatisch', icon: 'system' },
  { wert: 'hell', name: 'Hell', icon: 'hell' },
  { wert: 'dunkel', name: 'Dunkel', icon: 'dunkel' },
];

const LEISTE_KEY = 'primmo.leiste';
function leisteLesen(): boolean {
  try {
    const v = window.localStorage.getItem(LEISTE_KEY);
    if (v !== null) { return v === 'offen'; }
  } catch { /* privat */ }
  return window.innerWidth >= 1600; // darunter braucht die Inserateliste den Platz
}

export default function Layout() {
  const { me, profiles, leser } = useApp();
  const ort = useLocation();
  const [lastRun, setLastRun] = useState<LaufProtokoll[] | null>(null);
  const [offen, setOffen] = useState(leisteLesen);
  const [thema, setThema] = useState<Thema>(themaLesen);
  const mehr = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    supabase.from('lauf_protokoll').select('*').order('gestartet_am', { ascending: false }).limit(20)
      .then(({ data }) => { if (data) { setLastRun(data as LaufProtokoll[]); } });
  }, []);

  useEffect(() => { if (mehr.current !== null) { mehr.current.close(); } }, [ort.pathname]);

  let runText = 'Noch kein Lauf protokolliert';
  let runKurz = 'Kein Lauf';
  let runOk = false;
  if (lastRun !== null && lastRun.length > 0) {
    const latestDay = lastRun[0].gestartet_am.slice(0, 10);
    const sameDay = lastRun.filter((r) => r.gestartet_am.slice(0, 10) === latestDay);
    const checked = sameDay.filter((r) => r.geprueft).length;
    runOk = sameDay.every((r) => r.fehler === null);
    runText = 'Letzter Lauf ' + dateTime(lastRun[0].gestartet_am) + ' · ' + checked + ' von ' + sameDay.length + ' Maklern geprüft';
    runKurz = 'Lauf ' + dateTime(lastRun[0].gestartet_am);
  }

  function leisteUmschalten() {
    const neu = !offen;
    setOffen(neu);
    try { window.localStorage.setItem(LEISTE_KEY, neu ? 'offen' : 'schmal'); } catch { /* privat */ }
  }
  function themaWaehlen(t: Thema) { setThema(t); themaSetzen(t); }
  const themaNr = THEMEN.findIndex((t) => t.wert === thema);
  const abmelden = () => { supabase.auth.signOut(); };
  const abmeldenTitel = me !== null ? 'Abmelden (' + me.name + ')' : 'Abmelden';

  const themaWahl = (
    <div className="thema-wahl" role="group" aria-label="Farbschema">
      {THEMEN.map((t) => (
        <button key={t.wert} type="button" aria-pressed={thema === t.wert} aria-label={'Farbschema ' + t.name} title={t.name} onClick={() => themaWaehlen(t.wert)}><Icon name={t.icon} size={18} /></button>
      ))}
    </div>
  );
  const laufPunkt = <span className="lauf-punkt"><span className="dot" style={{ background: runOk ? 'var(--green)' : 'var(--amber)' }} /></span>;
  const inMehr = TABS.every((t) => (t === '/' ? ort.pathname !== '/' : ort.pathname !== t && !ort.pathname.startsWith(t + '/')));

  return (
    <div className={'shell' + (offen ? ' leiste-offen' : '')}>
      <a href="#inhalt" className="sprungmarke">Zum Inhalt springen</a>

      <aside className="leiste">
        <Link to="/" className="brand" aria-label="PRimmo, zur Übersicht"><Logo /><span className="leiste-text">PRimmo</span></Link>
        <nav className="leiste-nav" aria-label="Hauptnavigation">
          {GRUPPEN.map((g) => (
            <div key={g.name} className="leiste-gruppe" role="group" aria-label={g.name}>
              <span className="leiste-titel" aria-hidden="true">{g.name}</span>
              {g.ziele.map((z) => (
                <NavLink key={z.pfad} to={z.pfad} end={z.pfad === '/'} className="leiste-link leiste-ziel">
                  <Icon name={z.icon} /><span>{z.name}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="leiste-fuss">
          <NavLink to="/lauf" className="leiste-link" title={'Lauf-Protokoll: ' + runText}>{laufPunkt}<span className="leiste-text">{runKurz}</span></NavLink>
          {!leser ? <NavLink to="/einstellungen" className="leiste-link" title={offen ? undefined : 'Einstellungen'}><Icon name="einstellungen" /><span className="leiste-text">Einstellungen</span></NavLink> : null}
          <button type="button" className="leiste-link" onClick={abmelden} title={abmeldenTitel}><Icon name="abmelden" /><span className="leiste-text">Abmelden</span></button>
          {themaWahl}
          <button type="button" className="leiste-knopf thema-zyklus" onClick={() => themaWaehlen(THEMEN[(themaNr + 1) % THEMEN.length].wert)} aria-label={'Farbschema: ' + THEMEN[themaNr].name + ', wechseln'} title={'Farbschema: ' + THEMEN[themaNr].name}><Icon name={THEMEN[themaNr].icon} /></button>
          <div className="leiste-konto">
            {leser ? <span className="chip neutral" title="Dieses Konto darf nur lesen">Nur Lesen</span> : <div className="avatars">{profiles.map((p) => <Avatar key={p.id} id={p.id} size="sm" />)}</div>}
            <button type="button" className="leiste-knopf" onClick={leisteUmschalten} aria-expanded={offen} aria-label={offen ? 'Navigation einklappen' : 'Navigation ausklappen'} title={offen ? 'Einklappen' : 'Ausklappen'}><Icon name="leiste" /></button>
          </div>
        </div>
      </aside>

      <header className="kopf-mobil">
        <Link to="/" className="brand"><Logo size={28} />PRimmo</Link>
        <div className="kopf-rechts">
          {leser ? <span className="chip neutral">Nur Lesen</span> : null}
          <Link to="/lauf" className="kopf-lauf" aria-label={'Lauf-Protokoll: ' + runText}>{laufPunkt}</Link>
          <div className="avatars">{profiles.map((p) => <Avatar key={p.id} id={p.id} size="sm" />)}</div>
        </div>
      </header>

      <main id="inhalt" tabIndex={-1}>
        <Outlet />
      </main>

      <nav className="tabs-mobil" aria-label="Tabs">
        {TABS.map((t) => {
          const z = ALLE_ZIELE.find((x) => x.pfad === t) as Ziel;
          return <NavLink key={t} to={t} end={t === '/'}><span className="tab-icon"><Icon name={z.icon} size={22} /></span>{z.name}</NavLink>;
        })}
        <button type="button" className={inMehr ? 'active' : ''} aria-haspopup="dialog" onClick={() => { if (mehr.current !== null) { mehr.current.showModal(); } }}><span className="tab-icon"><Icon name="mehr" size={22} /></span>Mehr</button>
      </nav>

      {/* <dialog>: Fokusfalle, Escape und Hintergrund liefert der Browser */}
      <dialog ref={mehr} className="mehr" aria-labelledby="mehr-h" onClick={(e: MouseEvent<HTMLDialogElement>) => { if (e.target === e.currentTarget) { e.currentTarget.close(); } }}>
        <div className="mehr-inhalt">
          <div className="card-head">
            <h2 id="mehr-h">Mehr</h2>
            <button type="button" className="leiste-knopf" aria-label="Schliessen" onClick={() => { if (mehr.current !== null) { mehr.current.close(); } }}><Icon name="schliessen" /></button>
          </div>
          <div className="mehr-gitter">
            {ALLE_ZIELE.filter((z) => TABS.indexOf(z.pfad) === -1).map((z) => <NavLink key={z.pfad} to={z.pfad}><Icon name={z.icon} size={24} />{z.name}</NavLink>)}
          </div>
          <div className="mehr-liste">
            {!leser ? <NavLink to="/einstellungen" className="leiste-link"><Icon name="einstellungen" />Einstellungen</NavLink> : null}
            <NavLink to="/lauf" className="leiste-link">{laufPunkt}<span className="mehr-lauf">Lauf-Protokoll<span className="xs muted">{runText}</span></span></NavLink>
            <div className="mehr-thema"><span>Farbschema</span>{themaWahl}</div>
            <button type="button" className="leiste-link" onClick={abmelden}><Icon name="abmelden" />{abmeldenTitel}</button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
