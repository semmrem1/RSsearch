import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useApp } from '../state/AppContext';
import { chf, dateLong, dateShort } from '../lib/format';
import type { Parzelle, ParzellenBewertung, ParzellenEigentuemer, ParzellenStatus, ParzellenTyp, ParzellenVerlauf, Profile } from '../lib/types';
import { ausgeschieden, baujahrText, BUDGET_TEXT, briefVorlage, eigentuemerAbfrage, inBearbeitung, kartenLink, nutzflaeche, parzellenName, STATUS, statusName, teilenText, titel, typInfo, TYPEN, weitereStrassen } from '../lib/parzellen';
import { ScoreBadge } from '../components/ScoreInfo';
import { StarsInput, StarsText } from '../components/Stars';
import TeilenButton from '../components/TeilenButton';

const ParzellenKarte = lazy(() => import('../components/ParzellenKarte'));

type TypFilter = 'alle' | ParzellenTyp;
type StatusFilter = 'offen' | 'bearbeitung' | 'gemerkt' | 'aus';
type BudgetFilter = 'alle' | 'bis_knapp' | 'im_budget';
type Sort = 'score' | 'landwert' | 'flaeche' | 'neu';

const SCORE_FUSS = 'Objektive Einschätzung aus den Geodaten: Budget (Landwert bis CHF 1 Mio. = volle Punkte), Grösse (380 bis 650 m² ideal für ein EFH mit 5.5 Zi), Typ (unbebaut vor Abbruch vor Abparzellierung), Zone (2-geschossig bevorzugt) und Form der Fläche. Landwert = Fläche × Ø-Landpreis der Gemeinde (Reiter Bauland).';

const BAUCHECK_FUSS = 'Baucheck: Auf die Parzelle wird rechnerisch ein EFH gesetzt, mit Grenzabständen der Gemeinde, Strassenabstand, Baulinien, Wald, Gewässern und Ausnützung. Unter 75 m² pro Geschoss oder bereits bebaut: Rating unter 10. Vorabklärung, verbindlich ist nur das Bauamt.';

function lokal<T extends string>(key: string, erlaubt: readonly T[], standard: T): T {
  try { const v = window.localStorage.getItem(key); if (v !== null && (erlaubt as readonly string[]).includes(v)) { return v as T; } } catch { /* egal */ }
  return standard;
}
function merke(key: string, v: string) { try { window.localStorage.setItem(key, v); } catch { /* egal */ } }
function heute(): string { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function inTagen(n: number): string { const d = new Date(Date.now() + n * 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

// ---------- Eigentümer, Brief und Verlauf (nur Mitglieder) ----------
function Kontakt({ p, eigentuemer, profiles, onEigentuemer, onBriefVerschickt }: {
  p: Parzelle; eigentuemer: ParzellenEigentuemer | undefined; profiles: Profile[];
  onEigentuemer: (e: { name: string; adresse: string; abgefragt_am: string | null }) => Promise<boolean>; onBriefVerschickt: () => void;
}) {
  const [name, setName] = useState(eigentuemer !== undefined && eigentuemer.name !== null ? eigentuemer.name : '');
  const [adresse, setAdresse] = useState(eigentuemer !== undefined && eigentuemer.adresse !== null ? eigentuemer.adresse : '');
  const [abgefragt, setAbgefragt] = useState(eigentuemer !== undefined && eigentuemer.abgefragt_am !== null ? eigentuemer.abgefragt_am : heute());
  const [gespeichert, setGespeichert] = useState(false);
  const [kopiert, setKopiert] = useState(false);
  const [verlauf, setVerlauf] = useState<ParzellenVerlauf[] | null>(null);
  const abfrage = eigentuemerAbfrage(p);
  const anrede = name.trim() !== '' ? name.trim().split('\n')[0] : '';
  const brief = briefVorlage(p, anrede, profiles.map((x) => x.name));

  useEffect(() => {
    supabase.from('parzellen_verlauf').select('*').eq('parzelle_id', p.id).order('am', { ascending: false }).then(({ data }) => setVerlauf((data || []) as ParzellenVerlauf[]));
  }, [p.id, p.status]);

  const speichern = async () => {
    const ok = await onEigentuemer({ name: name.trim(), adresse: adresse.trim(), abgefragt_am: abgefragt !== '' ? abgefragt : null });
    if (ok) { setGespeichert(true); window.setTimeout(() => setGespeichert(false), 2000); }
  };
  const kopieren = async () => {
    try { await navigator.clipboard.writeText(brief); setKopiert(true); window.setTimeout(() => setKopiert(false), 2000); } catch { /* Zwischenablage gesperrt */ }
  };

  return (
    <div className="parzelle-kontakt">
      <div className="small">
        <b>1. Eigentümer abfragen:</b> <a href={abfrage.url} target="_blank" rel="noreferrer">{abfrage.text}</a>. Nur diese Parzelle abfragen, keine Serienabfragen.
      </div>
      <div className="parzelle-eigentuemer">
        <label className="small">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="z.B. Frau Muster" /></label>
        <label className="small">Postadresse<textarea className="input" rows={2} value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder="Strasse, PLZ Ort" /></label>
        <label className="small">Abgefragt am<input className="input" type="date" value={abgefragt} onChange={(e) => setAbgefragt(e.target.value)} /></label>
        <div className="radar-aktionen">
          <button type="button" className="btn sm" onClick={speichern}>{gespeichert ? 'Gespeichert' : 'Speichern'}</button>
          <span className="xs muted">Nur für euch beide sichtbar, nicht für Leser. Bei Absage Name und Adresse wieder leeren.</span>
        </div>
      </div>
      <div className="small"><b>2. Brief:</b> Vorlage anpassen, ausdrucken und per Post schicken (persönlicher als ein Anruf).</div>
      <textarea className="input parzelle-brief" rows={12} readOnly value={brief} aria-label="Briefvorlage" />
      <div className="radar-aktionen">
        <button type="button" className="btn sm" onClick={kopieren}>{kopiert ? 'Kopiert' : 'Text kopieren'}</button>
        {p.status !== 'brief' ? <button type="button" className="btn sm primary" onClick={onBriefVerschickt}>Als verschickt markieren</button> : null}
        {p.kontakt_am !== null ? <span className="xs muted">Verschickt {dateLong(p.kontakt_am)}{p.nachfassen_am !== null ? ' · nachfassen ab ' + dateLong(p.nachfassen_am) : ''}</span> : null}
      </div>
      <div className="radar-verlauf">
        {verlauf === null ? <div className="muted small">Lade Verlauf …</div> : verlauf.length === 0 ? <div className="muted small">Noch kein Verlauf.</div> : verlauf.map((v) => (
          <div key={v.id} className="small"><span className="muted tnum">{dateShort(v.am)}</span> {v.art === 'status' ? 'Status: ' + (v.text || '').split(' › ').map((s) => statusName(s as ParzellenStatus)).join(' › ') : (v.text || v.art)}</div>
        ))}
      </div>
    </div>
  );
}

// ---------- Karte einer Parzelle ----------
function ParzelleKarte({ p, profiles, meId, leser, bewertungen, eigentuemer, hervorgehoben, onSterne, onMerken, onNotiz, onStatus, onEigentuemer, onBriefVerschickt, onAufKarte }: {
  p: Parzelle; profiles: Profile[]; meId: string | null; leser: boolean; bewertungen: ParzellenBewertung[]; eigentuemer: ParzellenEigentuemer | undefined; hervorgehoben: boolean;
  onSterne: (n: number) => void; onMerken: (g: boolean) => void; onNotiz: (t: string) => Promise<boolean>; onStatus: (s: ParzellenStatus) => void;
  onEigentuemer: (e: { name: string; adresse: string; abgefragt_am: string | null }) => Promise<boolean>; onBriefVerschickt: () => void; onAufKarte: () => void;
}) {
  const [offen, setOffen] = useState(false);
  const [notiz, setNotiz] = useState(p.kurznotiz !== null ? p.kurznotiz : '');
  const t = typInfo(p.typ);
  const b = p.budget !== null ? BUDGET_TEXT[p.budget] : undefined;
  const hg = p.gebaeude.length > 0 ? p.gebaeude[0] : null;
  const meine = bewertungen.find((x) => x.user_id === meId);
  const ichMerke = meine !== undefined && meine.gemerkt;
  const andereMerken = profiles.filter((pr) => pr.id !== meId && bewertungen.some((x) => x.user_id === pr.id && x.gemerkt));
  const karte = kartenLink(p);
  const notizVon = p.kurznotiz_von !== null ? profiles.find((x) => x.id === p.kurznotiz_von) : undefined;
  return (
    <article id={'parzelle-' + p.id} className={'card radar-projekt parzelle' + (hervorgehoben ? ' geteilt' : '') + (ausgeschieden(p) ? ' aus' : '')} style={{ borderTop: '3px solid ' + t.farbe }}>
      <div className="radar-projekt-kopf">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <span className="chip" style={{ background: t.farbe, color: '#fff' }}>{t.name}</span>
            {b !== undefined ? <span className={b.chip}>{b.name}</span> : null}
            {p.status !== 'neu' ? <span className="chip outline">{statusName(p.status)}</span> : null}
            {!p.aktiv ? <span className="chip warm" title="Beim letzten Abgleich nicht mehr als Kandidat gefunden (z.B. inzwischen überbaut)">nicht mehr gefunden</span> : null}
            {p.nachfassen_am !== null && p.status === 'brief' && p.nachfassen_am <= heute() ? <span className="chip warm">nachfassen</span> : null}
          </div>
          <h3 className="radar-projekt-name">{parzellenName(p)}</h3>
          <div className="muted small">{titel(p)}{weitereStrassen(p).length > 0 ? ' · im Bereich ' + weitereStrassen(p).join(', ') : ''}</div>
        </div>
        <div className="radar-aktionen" style={{ flexShrink: 0 }}>
          <button type="button" className="btn sm" onClick={onAufKarte} title="In der Karte zeigen">Karte</button>
          {karte !== null ? <a className="btn sm" href={karte} target="_blank" rel="noreferrer" title="Katasterplan und Luftbild auf map.geo.admin.ch">geo.admin</a> : null}
          <TeilenButton className="btn sm" nurIcon inhalt={{ titel: 'Parzelle ' + titel(p), text: teilenText(p), pfad: '/parzellen?parzelle=' + p.id }} />
        </div>
      </div>

      <div className="radar-bewertung">
        <div className="radar-bewertung-feld">
          <span className="xs muted">Passt zu uns</span>
          <ScoreBadge score={p.score} detail={p.score_detail} titel="Parzelle" fuss={p.score_detail !== null && p.score_detail.haus !== undefined ? BAUCHECK_FUSS : SCORE_FUSS} className="score-trigger" />
        </div>
        {profiles.map((pr) => {
          const bw = bewertungen.find((x) => x.user_id === pr.id);
          const n = bw !== undefined ? bw.sterne : 0;
          const ich = meId !== null && meId === pr.id && !leser;
          return (
            <div key={pr.id} className="radar-bewertung-feld">
              <span className="xs" style={{ color: pr.farbe, fontWeight: 600 }}>{pr.name.split(' ')[0]}{ich ? ' (ich)' : ''}</span>
              {ich
                ? <StarsInput value={n} onChange={onSterne} color={pr.farbe} kompakt label="Meine Sterne für diese Parzelle" />
                : <span className="radar-sterne-text">{n > 0 ? <StarsText n={n} color={pr.farbe} /> : <span className="small muted">noch offen</span>}</span>}
            </div>
          );
        })}
      </div>

      <div className="radar-merken">
        <div className="radar-merken-zeile">
          {!leser ? <button type="button" className={'btn sm' + (ichMerke ? ' primary' : '')} onClick={() => onMerken(!ichMerke)} aria-pressed={ichMerke}>{ichMerke ? '★ Gemerkt' : '☆ Merken'}</button> : null}
          {andereMerken.map((pr) => <span key={pr.id} className="chip outline" style={{ color: pr.farbe }}>★ {pr.name.split(' ')[0]} merkt</span>)}
        </div>
        {!leser ? (
          <div className="radar-merken-zeile">
            <input className="input radar-kurznotiz-input" maxLength={120} value={notiz} placeholder="Kurznotiz (für beide sichtbar)" aria-label="Kurznotiz"
              onChange={(e) => setNotiz(e.target.value)} onBlur={() => { if (notiz !== (p.kurznotiz || '')) { void onNotiz(notiz); } }}
              onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); } }} />
          </div>
        ) : p.kurznotiz !== null ? <div className="radar-kurznotiz small">{p.kurznotiz}</div> : null}
        {p.kurznotiz !== null && notizVon !== undefined && p.kurznotiz_am !== null ? <span className="xs muted">Notiz von {notizVon.name.split(' ')[0]}, {dateShort(p.kurznotiz_am)}</span> : null}
      </div>

      <dl className="radar-fakten">
        <div><dt>Grundstück</dt><dd className="tnum">{p.flaeche !== null ? chf(p.flaeche) + ' m²' : '–'}</dd></div>
        {p.typ === 'abparzellierung' ? <div><dt>Abtrennbar ca.</dt><dd className="tnum">{p.teilflaeche !== null ? chf(p.teilflaeche) + ' m²' : '–'}</dd></div> : null}
        <div><dt>Landwert ca.</dt><dd className="tnum">{p.landwert !== null ? chf(p.landwert, true) : '–'}</dd></div>
        <div><dt>Zone</dt><dd>{p.zone || '–'}{p.az !== null ? ' · AZ ' + p.az + ' %' : p.bmz !== null ? ' · BMZ ' + p.bmz : ''}</dd></div>
        {hg !== null ? <div><dt>Gebäude</dt><dd>{[baujahrText(hg.baujahr, hg.periode) !== null ? 'Baujahr ' + baujahrText(hg.baujahr, hg.periode) : null, hg.wohnungen !== null ? hg.wohnungen + ' Whg.' : null, hg.flaeche + ' m² Grundfläche'].filter(Boolean).join(', ')}</dd></div> : null}
        {p.score_detail !== null && p.score_detail.haus !== undefined ? <div><dt>Haus pro Geschoss</dt><dd>{p.score_detail.haus.form !== null ? p.score_detail.haus.breite + ' x ' + p.score_detail.haus.tiefe + ' m, max. ca. ' + p.score_detail.haus.max_geschoss + ' m²' : 'max. ca. ' + p.score_detail.haus.max_geschoss + ' m²'}{p.score_detail.haus.grenzfall ? ' (Grenzfall)' : ''}</dd></div> : null}
        {p.ueberbauung !== null && p.typ === 'unbebaut' ? <div><dt>Zonenplan</dt><dd>{p.ueberbauung === 'Ueberbaut' ? 'überbaut' : p.ueberbauung}</dd></div> : null}
      </dl>

      <div className="radar-projekt-fuss">
        {!leser ? <button type="button" className="linkbtn small" onClick={() => setOffen(!offen)} aria-expanded={offen}>{offen ? 'Kontakt ausblenden' : 'Eigentümer, Brief und Verlauf' + (eigentuemer !== undefined && eigentuemer.name ? ' · ' + eigentuemer.name.split('\n')[0] : '')}</button> : null}
        <span className="muted xs">Gefunden {dateLong(p.gefunden_am)}</span>
        {!leser ? (
          <div className="radar-aktionen">
            <select className="select radar-phase" aria-label="Status ändern" value={p.status} onChange={(e) => onStatus(e.target.value as ParzellenStatus)}>
              {STATUS.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </div>
        ) : null}
      </div>
      {offen && !leser ? <Kontakt p={p} eigentuemer={eigentuemer} profiles={profiles} onEigentuemer={onEigentuemer} onBriefVerschickt={onBriefVerschickt} /> : null}
    </article>
  );
}

export default function Parzellen() {
  const { leser, profiles, me } = useApp();
  const meId = me !== null ? me.id : null;
  const [params, setParams] = useSearchParams();
  const [parzellen, setParzellen] = useState<Parzelle[] | null>(null);
  const [bewertungen, setBewertungen] = useState<ParzellenBewertung[]>([]);
  const [eigentuemer, setEigentuemer] = useState<ParzellenEigentuemer[]>([]);
  const [fehler, setFehler] = useState<string | null>(null);
  const [typ, setTyp] = useState<TypFilter>(() => lokal('parz.typ', ['alle', 'unbebaut', 'abbruch', 'abparzellierung'] as const, 'alle'));
  const [statusF, setStatusF] = useState<StatusFilter>(() => lokal('parz.status', ['offen', 'bearbeitung', 'gemerkt', 'aus'] as const, 'offen'));
  const [budgetF, setBudgetF] = useState<BudgetFilter>(() => lokal('parz.budget', ['alle', 'bis_knapp', 'im_budget'] as const, 'bis_knapp'));
  const [gemeinde, setGemeinde] = useState<string>('alle');
  const [sort, setSort] = useState<Sort>(() => lokal('parz.sort', ['score', 'landwert', 'flaeche', 'neu'] as const, 'score'));
  const [ansicht, setAnsicht] = useState<'liste' | 'karte'>(() => lokal('parz.ansicht', ['liste', 'karte'] as const, 'liste'));
  const [suche, setSuche] = useState('');
  const [anzahl, setAnzahl] = useState(40);
  const [markiert, setMarkiert] = useState<string | null>(null);
  const [hervor, setHervor] = useState<string | null>(null);
  const kartenBox = useRef<HTMLElement | null>(null);

  const laden = useCallback(async () => {
    // PostgREST liefert höchstens 1000 Zeilen pro Abfrage: seitenweise laden, sonst fehlen Parzellen
    const alleParzellen = async (): Promise<{ data: Parzelle[]; error: { message: string } | null }> => {
      const seite = 1000;
      const daten: Parzelle[] = [];
      for (let von = 0; von < 20000; von += seite) {
        const r = await supabase.from('parzellen').select('*').or('aktiv.eq.true,status.neq.neu')
          .order('score', { ascending: false }).order('id', { ascending: true }).range(von, von + seite - 1);
        if (r.error) { return { data: daten, error: r.error }; }
        const zeilen = (r.data || []) as Parzelle[];
        daten.push(...zeilen);
        if (zeilen.length < seite) { break; }
      }
      return { data: daten, error: null };
    };
    const [pz, bw, ei] = await Promise.all([
      alleParzellen(),
      supabase.from('parzellen_bewertungen').select('*'),
      leser ? Promise.resolve({ data: [], error: null }) : supabase.from('parzellen_eigentuemer').select('*'),
    ]);
    if (pz.error) { setFehler(pz.error.message); return; }
    setParzellen(pz.data);
    setBewertungen((bw.data || []) as ParzellenBewertung[]);
    setEigentuemer((ei.data || []) as ParzellenEigentuemer[]);
  }, [leser]);
  useEffect(() => { void laden(); }, [laden]);

  // Geteilter Link /parzellen?parzelle=<id>
  useEffect(() => {
    const id = params.get('parzelle');
    if (id === null || parzellen === null) { return; }
    setStatusF('offen'); setTyp('alle'); setBudgetF('alle'); setAnsicht('liste'); setHervor(id);
    window.setTimeout(() => { const el = document.getElementById('parzelle-' + id); if (el !== null) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 150);
    window.setTimeout(() => setHervor(null), 6000);
    params.delete('parzelle'); setParams(params, { replace: true });
  }, [params, parzellen]); // eslint-disable-line react-hooks/exhaustive-deps

  const gemerktVonMir = useMemo(() => new Set(bewertungen.filter((b) => b.user_id === meId && b.gemerkt).map((b) => b.parzelle_id)), [bewertungen, meId]);
  const gemerktVonJemand = useMemo(() => new Set(bewertungen.filter((b) => b.gemerkt).map((b) => b.parzelle_id)), [bewertungen]);
  const gemeinden = useMemo(() => Array.from(new Set((parzellen || []).map((p) => p.gemeinde))).sort((a, b) => a.localeCompare(b, 'de')), [parzellen]);

  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase();
    const liste = (parzellen || []).filter((p) => {
      if (typ !== 'alle' && p.typ !== typ) { return false; }
      if (gemeinde !== 'alle' && p.gemeinde !== gemeinde) { return false; }
      if (budgetF === 'im_budget' && p.budget !== 'im_budget') { return false; }
      if (budgetF === 'bis_knapp' && p.budget === 'darueber') { return false; }
      if (statusF === 'offen' && (ausgeschieden(p) || (!p.aktiv && p.status === 'neu'))) { return false; }
      if (statusF === 'bearbeitung' && !inBearbeitung(p)) { return false; }
      if (statusF === 'gemerkt' && !gemerktVonJemand.has(p.id)) { return false; }
      if (statusF === 'aus' && !ausgeschieden(p)) { return false; }
      if (s !== '') {
        const text = [p.adresse, (p.strassen || []).join(' '), p.nummer, p.gemeinde, p.ortschaft, p.zone, p.kurznotiz, p.egrid].filter(Boolean).join(' ').toLowerCase();
        if (!text.includes(s)) { return false; }
      }
      return true;
    });
    const n = (v: number | null) => (v === null ? -1 : v);
    liste.sort((a, b) => {
      if (sort === 'landwert') { return n(a.landwert) - n(b.landwert); }
      if (sort === 'flaeche') { return n(nutzflaeche(a)) - n(nutzflaeche(b)); }
      if (sort === 'neu') { return b.gefunden_am.localeCompare(a.gefunden_am) || n(b.score) - n(a.score); }
      return n(b.score) - n(a.score) || n(a.landwert) - n(b.landwert);
    });
    return liste;
  }, [parzellen, typ, gemeinde, budgetF, statusF, suche, sort, gemerktVonJemand]);

  const zaehler = (t: ParzellenTyp) => {
    const alle = (parzellen || []).filter((p) => p.typ === t && p.aktiv && !ausgeschieden(p));
    return { total: alle.length, budget: alle.filter((p) => p.budget === 'im_budget').length };
  };
  const bearbeitet = (parzellen || []).filter(inBearbeitung).length;

  // ---------- Schreiben ----------
  const ersetze = (p: Parzelle) => setParzellen((alt) => (alt || []).map((x) => (x.id === p.id ? p : x)));
  const bewertungSetzen = async (p: Parzelle, patch: { sterne?: number; gemerkt?: boolean }) => {
    if (meId === null) { return; }
    const alt = bewertungen.find((x) => x.parzelle_id === p.id && x.user_id === meId);
    const neu: ParzellenBewertung = { parzelle_id: p.id, user_id: meId, sterne: alt !== undefined ? alt.sterne : 0, gemerkt: alt !== undefined ? alt.gemerkt : false, aktualisiert_am: new Date().toISOString(), ...patch };
    setBewertungen((liste) => [...liste.filter((x) => !(x.parzelle_id === p.id && x.user_id === meId)), neu]);
    const { error } = await supabase.from('parzellen_bewertungen').upsert({ parzelle_id: p.id, user_id: meId, ...patch, aktualisiert_am: neu.aktualisiert_am }, { onConflict: 'parzelle_id,user_id' });
    if (error) { setFehler('Speichern fehlgeschlagen: ' + error.message); void laden(); }
  };
  const aendern = async (p: Parzelle, patch: Partial<Parzelle>): Promise<boolean> => {
    ersetze({ ...p, ...patch });
    const { error } = await supabase.from('parzellen').update(patch).eq('id', p.id);
    if (error) { setFehler('Speichern fehlgeschlagen: ' + error.message); void laden(); return false; }
    return true;
  };
  const eigentuemerSpeichern = async (p: Parzelle, e: { name: string; adresse: string; abgefragt_am: string | null }): Promise<boolean> => {
    const zeile = { parzelle_id: p.id, name: e.name !== '' ? e.name : null, adresse: e.adresse !== '' ? e.adresse : null, abgefragt_am: e.abgefragt_am, quelle: eigentuemerAbfrage(p).text, aktualisiert_von: meId, aktualisiert_am: new Date().toISOString() };
    const { error } = await supabase.from('parzellen_eigentuemer').upsert(zeile, { onConflict: 'parzelle_id' });
    if (error) { setFehler('Speichern fehlgeschlagen: ' + error.message); return false; }
    setEigentuemer((alt) => [...alt.filter((x) => x.parzelle_id !== p.id), zeile]);
    if (zeile.name !== null && (p.status === 'neu' || p.status === 'pruefen')) { await aendern(p, { status: 'eigentuemer' }); }
    return true;
  };
  const briefVerschickt = async (p: Parzelle) => {
    const ok = await aendern(p, { status: 'brief', kontakt_am: heute(), nachfassen_am: inTagen(28) });
    if (ok) { await supabase.from('parzellen_verlauf').insert({ parzelle_id: p.id, art: 'brief', text: 'Brief verschickt, nachfassen ab ' + dateLong(inTagen(28)), user_id: meId }); }
  };
  const aufKarte = (id: string) => {
    setAnsicht('karte'); merke('parz.ansicht', 'karte'); setMarkiert(id);
    window.setTimeout(() => { const el = kartenBox.current; if (el !== null) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 50);
  };
  const zurParzelle = (id: string) => {
    setAnsicht('liste'); merke('parz.ansicht', 'liste'); setHervor(id);
    const idx = gefiltert.findIndex((x) => x.id === id);
    if (idx >= anzahl) { setAnzahl(idx + 10); }
    window.setTimeout(() => { const el = document.getElementById('parzelle-' + id); if (el !== null) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 120);
    window.setTimeout(() => setHervor(null), 6000);
  };

  const seg = <T extends string>(wert: T, setzen: (v: T) => void, key: string, optionen: { code: T; name: string }[], label: string) => (
    <div className="seg" role="tablist" aria-label={label} style={{ flexWrap: 'wrap' }}>
      {optionen.map((o) => <button key={o.code} type="button" role="tab" aria-pressed={wert === o.code} aria-selected={wert === o.code} onClick={() => { setzen(o.code); merke(key, o.code); setAnzahl(40); }}>{o.name}</button>)}
    </div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Parzellen</h1>
          <p className="sub">Bauland-Opportunitäten in Uster (ohne Nänikon und Wermatswil), Pfäffikon ZH, am rechten Ufer von Meilen bis Rapperswil-Jona (inkl. Uerikon, ohne Hombrechtikon) und am linken Ufer von Oberrieden bis Lachen SZ (ohne Hirzel, Hütten und Schönenberg), aus amtlicher Vermessung, Zonenplan und Gebäuderegister. Ziel: eine Parzelle für ein EFH mit 5.5 Zi für ca. CHF 1 Mio.</p>
        </div>
        <nav className="seg" aria-label="Radar">
          <NavLink to="/projekte">Projekte</NavLink>
          <NavLink to="/radar">Baugesuche</NavLink>
          <NavLink to="/parzellen">Parzellen</NavLink>
        </nav>
      </div>
      {fehler !== null ? <div className="notice">{fehler}</div> : null}

      <section className="kpis" aria-label="Kennzahlen">
        {TYPEN.map((t) => {
          const z = zaehler(t.code);
          return (
            <button key={t.code} type="button" className={'kpi parzelle-kpi' + (typ === t.code ? ' aktiv' : '')} title={t.hinweis}
              onClick={() => { const v: TypFilter = typ === t.code ? 'alle' : t.code; setTyp(v); merke('parz.typ', v); setAnzahl(40); }}>
              <span className="muted small"><i className="kpi-farbe" style={{ background: t.farbe }} aria-hidden="true" />{t.mehrzahl}</span>
              <span className="v tnum">{parzellen === null ? '…' : z.total}</span>
              <span className="muted small">{z.budget} im Budget (bis CHF 1.1 Mio.)</span>
            </button>
          );
        })}
        <button type="button" className={'kpi parzelle-kpi' + (statusF === 'bearbeitung' ? ' aktiv' : '')} onClick={() => { const v: StatusFilter = statusF === 'bearbeitung' ? 'offen' : 'bearbeitung'; setStatusF(v); merke('parz.status', v); }}>
          <span className="muted small">In Bearbeitung</span>
          <span className="v tnum">{bearbeitet}</span>
          <span className="muted small">Eigentümer, Brief, Antwort …</span>
        </button>
      </section>

      <section className="card parzellen-filter">
        {seg<TypFilter>(typ, setTyp, 'parz.typ', [{ code: 'alle', name: 'Alle Typen' }, ...TYPEN.map((t) => ({ code: t.code, name: t.name }))], 'Typ')}
        {seg<StatusFilter>(statusF, setStatusF, 'parz.status', [{ code: 'offen', name: 'Offen' }, { code: 'bearbeitung', name: 'In Bearbeitung' }, { code: 'gemerkt', name: '★ Gemerkt' }, { code: 'aus', name: 'Ausgeschieden' }], 'Status')}
        {seg<BudgetFilter>(budgetF, setBudgetF, 'parz.budget', [{ code: 'im_budget', name: 'Bis 1.1 Mio.' }, { code: 'bis_knapp', name: 'Bis 1.4 Mio.' }, { code: 'alle', name: 'Alle' }], 'Budget')}
        <div className="parzellen-filter-zeile">
          <select className="select" aria-label="Gemeinde" value={gemeinde} onChange={(e) => { setGemeinde(e.target.value); setAnzahl(40); }}>
            <option value="alle">Alle Gemeinden</option>
            {gemeinden.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className="select" aria-label="Sortierung" value={sort} onChange={(e) => { setSort(e.target.value as Sort); merke('parz.sort', e.target.value); }}>
            <option value="score">Beste zuerst (Score)</option>
            <option value="landwert">Günstigste zuerst</option>
            <option value="flaeche">Kleinste zuerst</option>
            <option value="neu">Neuste zuerst</option>
          </select>
          <input className="input" type="search" placeholder="Strasse, Parzelle, Notiz" aria-label="Suche" value={suche} onChange={(e) => { setSuche(e.target.value); setAnzahl(40); }} />
          <div className="seg" role="tablist" aria-label="Ansicht">
            <button type="button" role="tab" aria-pressed={ansicht === 'liste'} aria-selected={ansicht === 'liste'} onClick={() => { setAnsicht('liste'); merke('parz.ansicht', 'liste'); }}>Liste</button>
            <button type="button" role="tab" aria-pressed={ansicht === 'karte'} aria-selected={ansicht === 'karte'} onClick={() => { setAnsicht('karte'); merke('parz.ansicht', 'karte'); }}>Karte</button>
          </div>
          <span className="small muted">{gefiltert.length} Treffer</span>
        </div>
      </section>

      {parzellen === null ? <div className="empty">Lade Parzellen …</div> : parzellen.length === 0 ? (
        <div className="card empty">Noch keine Parzellen ausgewertet. Die Rohdaten werden geladen und danach mit <code>select public.parzellen_analysieren();</code> ausgewertet.</div>
      ) : ansicht === 'karte' ? (
        <section className="card" ref={kartenBox}>
          <Suspense fallback={<div className="karte" style={{ height: 'var(--karte-hoehe)' }} />}>
            <ParzellenKarte parzellen={gefiltert} hoehe="var(--karte-hoehe)" markiert={markiert} gemerkt={gemerktVonMir} onWaehlen={zurParzelle} />
          </Suspense>
          <div className="karte-legende">
            {TYPEN.map((t) => <span key={t.code}><i style={{ background: t.farbe, borderRadius: 999 }} />{t.name}</span>)}
            <span>Grösserer Punkt = von mir gemerkt · Hineinzoomen zeigt die Umrisse, ab Zoom 15 auch die Grundstücksgrenzen</span>
          </div>
        </section>
      ) : gefiltert.length === 0 ? <div className="card empty">Keine Parzellen für diese Filter.</div> : (
        <>
          <div className="radar-projekte">
            {gefiltert.slice(0, anzahl).map((p) => (
              <ParzelleKarte key={p.id} p={p} profiles={profiles} meId={meId} leser={leser}
                bewertungen={bewertungen.filter((b) => b.parzelle_id === p.id)} eigentuemer={eigentuemer.find((e) => e.parzelle_id === p.id)} hervorgehoben={hervor === p.id}
                onSterne={(n) => void bewertungSetzen(p, { sterne: n })} onMerken={(g) => void bewertungSetzen(p, { gemerkt: g })}
                onNotiz={(t) => aendern(p, { kurznotiz: t.trim() !== '' ? t.trim() : null, kurznotiz_von: meId, kurznotiz_am: new Date().toISOString() })}
                onStatus={(s) => void aendern(p, { status: s })} onEigentuemer={(e) => eigentuemerSpeichern(p, e)} onBriefVerschickt={() => void briefVerschickt(p)} onAufKarte={() => aufKarte(p.id)} />
            ))}
          </div>
          {gefiltert.length > anzahl ? <div style={{ textAlign: 'center' }}><button type="button" className="btn" onClick={() => setAnzahl(anzahl + 40)}>Weitere {Math.min(40, gefiltert.length - anzahl)} von {gefiltert.length - anzahl} zeigen</button></div> : null}
        </>
      )}

      <section className="card" style={{ padding: '14px 22px' }}>
        <div className="xs muted" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>{TYPEN.map((t) => t.name + ': ' + t.hinweis).join(' ')}</span>
          <span>Platz für ein EFH: Ausnützung × Fläche mind. 140 m² Geschossfläche (ZH mit AZ), Baumasse × Fläche mind. 600 m³ (ZH mit BMZ, z.B. Stäfa), sonst mind. 350 m² (Rapperswil-Jona, Kanton Schwyz). Nur Wohnzonen mit höchstens 3 Geschossen. Landwert = Fläche × Ø-Landpreis der Gemeinde, grobe Schätzung ohne Lage, Hang und Aussicht.</span>
          <span>Quellen: amtliche Vermessung (geodienste.ch), Zonenplan mit Überbauungsstand Kanton Zürich, Nutzungsplanung Kantone St. Gallen und Schwyz (geodienste.ch), Gebäude- und Wohnungsregister (BFS). Eigentümer stehen nicht in diesen Daten: pro Parzelle einzeln beim Grundbuch abfragen.</span>
        </div>
      </section>
    </>
  );
}
