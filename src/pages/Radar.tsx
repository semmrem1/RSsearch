import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, NavLink, useSearchParams } from 'react-router-dom';
import Karte from '../components/KarteLazy';
import type { KartenPunkt } from '../components/Karte';
import { GWR_TEXT, kontaktSinnvoll, schonKontaktiert, zuRadarPunkt } from '../lib/radarkarte';
import { AKTIVE_STUFEN, ANGEBOT_NAME, angebotArt, BAU_STAENDE, bauStand, bauStandText, mietbauRelevant, MIET_STAENDE, mietStand, notizMitStand, notizText, passtAngebot, projektStufe, STUFE_NAME, STUFEN } from '../lib/projektstufe';
import type { BauStand, MietStand, ProjektStufe } from '../lib/projektstufe';
import { supabase } from '../lib/supabase';
import Laden from '../components/Laden';
import { useApp } from '../state/AppContext';
import { chf, dateLong, dateShort } from '../lib/format';
import TeilenButton from '../components/TeilenButton';
import ObjektBild from '../components/ObjektBild';
import { projektBild } from '../lib/bild';
import { ScoreBadge } from '../components/ScoreInfo';
import { StarsInput, StarsText } from '../components/Stars';
import type { Baugesuch, BaugesuchEinstufung, BaugesuchKategorie, BaugesuchStatus, BauherrTyp, BaugesuchVermarktung, DomainFund, NeubauBewertung, NeubauEreignis, NeubauPhase, Neubauprojekt, Profile, RadarGemeinde } from '../lib/types';

type Tab = 'projekte' | 'karte' | 'baugesuche' | 'domains' | 'gemeinden';

const MONATE = ['Jan.', 'Feb.', 'März', 'April', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const monatJahr = (iso: string) => { const d = new Date(iso + 'T00:00:00'); return MONATE[d.getMonth()] + ' ' + d.getFullYear(); };
type ProjektFilter = 'alle' | 'gemerkt' | 'kontakt';
type AngebotFilter = '' | 'kauf' | 'miete';
type EinFilter = 'relevant' | 'fokus' | 'pruefen' | 'ausgeblendet';
type StatusFilter = 'offen' | 'beobachten' | 'alle';

// ---------- Sortierung und Zeitfilter (Projekte und Baugesuche) ----------
type ProjektSort = 'empfohlen' | 'erfasst_neu' | 'erfasst_alt' | 'geaendert_neu' | 'geaendert_alt' | 'ort' | 'score';
type Gruppierung = 'phase' | 'ort' | 'keine';
/** So viele reine Baugesuche zeigt die ungefilterte Liste, der Rest folgt auf Klick */
const BAUGESUCHE_KURZ = 6;
type GesuchSort = 'empfohlen' | 'publiziert_neu' | 'publiziert_alt' | 'erfasst_neu' | 'geaendert_neu' | 'ort';
type Zeitraum = '' | '1' | '7' | '30' | '90' | '365';
const PROJEKT_SORT: { code: ProjektSort; name: string }[] = [
  { code: 'empfohlen', name: 'Empfohlen (Kontakt, gemerkt)' },
  { code: 'erfasst_neu', name: 'Erfasst: neuste zuerst' },
  { code: 'erfasst_alt', name: 'Erfasst: älteste zuerst' },
  { code: 'geaendert_neu', name: 'Geändert: neuste zuerst' },
  { code: 'geaendert_alt', name: 'Geändert: älteste zuerst' },
  { code: 'ort', name: 'Ortschaft A–Z' },
  { code: 'score', name: 'Passt zu uns (Score)' },
];
const GESUCH_SORT: { code: GesuchSort; name: string }[] = [
  { code: 'empfohlen', name: 'Empfohlen (Fokus zuerst)' },
  { code: 'publiziert_neu', name: 'Publiziert: neuste zuerst' },
  { code: 'publiziert_alt', name: 'Publiziert: älteste zuerst' },
  { code: 'erfasst_neu', name: 'Erfasst: neuste zuerst' },
  { code: 'geaendert_neu', name: 'Geändert: neuste zuerst' },
  { code: 'ort', name: 'Ortschaft A–Z' },
];
const ZEITRAEUME: { code: Zeitraum; name: string }[] = [
  { code: '1', name: 'heute' }, { code: '7', name: '7 Tage' }, { code: '30', name: '30 Tage' },
  { code: '90', name: '3 Monate' }, { code: '365', name: '12 Monate' },
];
/** true, wenn iso innerhalb des Zeitraums liegt (heute zählt als Tag 1) */
function imZeitraum(iso: string | null | undefined, z: Zeitraum): boolean {
  if (z === '') { return true; }
  if (!iso) { return false; }
  const grenze = new Date(); grenze.setHours(0, 0, 0, 0); grenze.setDate(grenze.getDate() - (Number(z) - 1));
  return new Date(iso).getTime() >= grenze.getTime();
}
function spaeter(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) { return b || null; }
  if (!b) { return a; }
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}
const zeit = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() : 0);
const ortVergleich = (a: string | null | undefined, b: string | null | undefined): number => {
  if (!a && !b) { return 0; }
  if (!a) { return 1; }
  if (!b) { return -1; }
  return a.localeCompare(b, 'de-CH');
};
function lokal<T extends string>(key: string, erlaubt: readonly T[], standard: T): T {
  try { const v = localStorage.getItem(key); return v !== null && (erlaubt as readonly string[]).includes(v) ? (v as T) : standard; } catch { return standard; }
}

const BUDGET = 2500000;
/** Bruttomiete pro Monat, Entscheid Remo 29.12.2026 */
const BUDGET_MIETE = 4000;

interface ProjektInserat { bild_pfad?: string | null; bild_url?: string | null; id: string; zimmer: number | null; flaeche_m2: number | null; preis_chf: number | null; markt_status: string; neubauprojekt_id: string }

const PHASEN: { code: NeubauPhase; name: string; hinweis: string }[] = [
  { code: 'verkauf', name: 'Im Verkauf', hinweis: 'Preise publiziert, Reservation möglich' },
  { code: 'vormerkung', name: 'Vormerkung', hinweis: 'Interessentenliste offen, noch keine Preise' },
  { code: 'geplant', name: 'Geplant oder angekündigt', hinweis: 'Vermarktung noch nicht gestartet' },
  { code: 'ausverkauft', name: 'Ausverkauft', hinweis: '' },
  { code: 'miete', name: 'Miete', hinweis: '' },
  { code: 'uninteressant', name: 'Uninteressant', hinweis: '' },
];
const istAktiv = (p: Neubauprojekt): boolean => AKTIVE_STUFEN.includes(projektStufe(p));

function stufeChip(st: ProjektStufe): string {
  if (st === 'vermarktung') { return 'chip green'; }
  if (st === 'preise' || st === 'angekuendigt') { return 'chip accent'; }
  return st === 'baugesuch' ? 'chip outline' : 'chip neutral';
}
// ---------- Einstufung der Baugesuche ----------
const EINSTUFUNG: Record<BaugesuchEinstufung, { name: string; chip: string; hinweis: string }> = {
  fokus: { name: 'Fokus', chip: 'chip green', hinweis: 'Neubau mit Wohnraum, Verkauf oder Vermietung sehr wahrscheinlich' },
  pruefen: { name: 'Prüfen', chip: 'chip accent', hinweis: 'Neubau mit Wohnraum, Vermarktung noch unklar' },
  irrelevant: { name: 'Ausgeblendet', chip: 'chip neutral', hinweis: 'Umbau, Nebenbau, Eigenbedarf, Alters- und Notwohnungen oder kein Wohnbau' },
};
const KATEGORIE: Record<BaugesuchKategorie, string> = {
  mfh: 'Mehrfamilienhaus', reihen: 'Reihen-/Doppelhäuser', mehrere_efh: 'Mehrere EFH/ZFH', efh: 'Einfamilienhaus', ueberbauung: 'Überbauung',
  umbau: 'Umbau/Sanierung', nebenbau: 'Nebenbau/Technik', nicht_wohnen: 'Kein Wohnbau',
};
const BAUHERR: Record<BauherrTyp, string> = {
  entwickler: 'Entwickler/Baufirma', architekt: 'Architekturbüro', privat: 'Privatperson', oeffentlich: 'Öffentliche Hand',
  gemeinnuetzig: 'Genossenschaft/Stiftung/PK', firma: 'Andere Firma', unbekannt: 'Bauherr unbekannt',
};
const VERMARKTUNG: Record<BaugesuchVermarktung, string> = { verkauf: 'Verkauf wahrscheinlich', offen: 'Vermarktung offen', miete: 'Miete', eigenbedarf: 'Eigenbedarf' };
function einstufungVon(b: Baugesuch): BaugesuchEinstufung {
  // Mietwohnungsbau zählt gleich wie Verkauf (Entscheid Remo 29.12.2026), ausser ihr habt ihn selbst ausgeblendet
  if (b.einstufung === 'irrelevant' && b.klassifiziert_von !== 'manuell' && mietbauRelevant(b)) { return 'fokus'; }
  return b.einstufung !== null ? b.einstufung : b.relevanz === 'hoch' ? 'pruefen' : 'irrelevant';
}
function istRelevant(b: Baugesuch): boolean { return einstufungVon(b) !== 'irrelevant' && b.status !== 'irrelevant'; }
function spanne(a: number | null, b: number | null, fmt: (n: number) => string): string {
  if (a === null && b === null) { return ''; }
  if (a !== null && b !== null && a !== b) { return fmt(a) + ' – ' + fmt(b); }
  return fmt((a !== null ? a : b) as number);
}
function heuteIso(): string { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function fristOffen(b: Baugesuch): boolean { return b.frist_bis !== null && b.frist_bis >= heuteIso(); }

// ---------- Projekt-Formular ----------
const LEER: Partial<Neubauprojekt> = { name: '', phase: 'vormerkung' };

function ProjektModal({ start, gemeinden, onClose, onSaved }: { start: Partial<Neubauprojekt>; gemeinden: RadarGemeinde[]; onClose: () => void; onSaved: (id: string) => void }) {
  const [p, setP] = useState<Partial<Neubauprojekt>>(start);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const set = (k: keyof Neubauprojekt, v: unknown) => setP((x) => ({ ...x, [k]: v }));
  const zahl = (v: string): number | null => { const t = v.replace(/[^0-9.,]/g, '').replace(',', '.'); return t === '' ? null : Number(t); };
  const txt = (k: keyof Neubauprojekt) => (p[k] === null || p[k] === undefined ? '' : String(p[k]));

  async function speichern() {
    if (!p.name || p.name.trim() === '') { setFehler('Name fehlt'); return; }
    setLaeuft(true); setFehler(null);
    const g = gemeinden.find((x) => x.name === p.gemeinde);
    const leer = (v: unknown) => (v === '' || v === undefined ? null : v);
    const felder = {
      name: p.name.trim(), gemeinde: leer(p.gemeinde), kanton: leer(p.kanton) || (g ? g.kanton : null), adresse: leer(p.adresse), typ: leer(p.typ),
      einheiten: leer(p.einheiten), zimmer_von: leer(p.zimmer_von), zimmer_bis: leer(p.zimmer_bis), flaeche_von: leer(p.flaeche_von), flaeche_bis: leer(p.flaeche_bis),
      preis_ab: leer(p.preis_ab), preis_bis: leer(p.preis_bis), bezug: leer(p.bezug), bauherr: leer(p.bauherr), vermarkter: leer(p.vermarkter), kontakt: leer(p.kontakt),
      website: leer(p.website), interessent_seit: leer(p.interessent_seit), notiz: p.phase === 'miete' && !/^\[MIETE:/.test(p.notiz || '') ? notizMitStand(p.notiz || null, 'geplant') : leer(p.notiz),
    };
    let id = p.id || null;
    if (id === null) {
      // Neu: über die RPC (legt Ereignis «erfasst» an, findet Dubletten über Website oder Name + Gemeinde)
      const { data, error } = await supabase.rpc('neubauprojekt_melden', { p: { ...felder, phase: p.phase || 'vormerkung' } });
      if (error) { setFehler(error.message); setLaeuft(false); return; }
      id = data as string;
      await supabase.from('neubauprojekte').update({ interessent_seit: felder.interessent_seit, notiz: felder.notiz }).eq('id', id);
    } else {
      // Bearbeiten: direkt, damit Felder auch geleert werden können; Phase über die RPC (Verlauf)
      const { error } = await supabase.from('neubauprojekte').update({ ...felder, aktualisiert_am: new Date().toISOString() }).eq('id', id);
      if (error) { setFehler(error.message); setLaeuft(false); return; }
      if (p.phase && p.phase !== start.phase) { await supabase.rpc('neubauprojekt_melden', { p: { id, phase: p.phase } }); }
    }
    setLaeuft(false);
    onSaved(id);
  }

  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="np-h" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <h2 id="np-h">{p.id ? 'Projekt bearbeiten' : 'Neubauprojekt erfassen'}</h2>
        <div className="form-grid">
          <div className="field"><label htmlFor="np-name">Name</label><input id="np-name" className="input" value={txt('name')} onChange={(e) => set('name', e.target.value)} placeholder="z.B. Sonnhalden" /></div>
          <div className="field"><label htmlFor="np-gem">Gemeinde</label>
            <select id="np-gem" className="select" value={txt('gemeinde')} onChange={(e) => set('gemeinde', e.target.value || null)}>
              <option value="">–</option>
              {gemeinden.map((g) => <option key={g.name} value={g.name}>{g.name} ({g.kanton})</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="np-adr">Adresse</label><input id="np-adr" className="input" value={txt('adresse')} onChange={(e) => set('adresse', e.target.value)} /></div>
          <div className="field"><label htmlFor="np-phase">Phase</label>
            <select id="np-phase" className="select" value={txt('phase')} onChange={(e) => set('phase', e.target.value)}>
              {PHASEN.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="np-typ">Typ</label><input id="np-typ" className="input" value={txt('typ')} onChange={(e) => set('typ', e.target.value)} placeholder="Wohnungen, Reihenhäuser …" /></div>
          <div className="field"><label htmlFor="np-einh">Einheiten</label><input id="np-einh" className="input" inputMode="numeric" value={txt('einheiten')} onChange={(e) => set('einheiten', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-zv">Zimmer von</label><input id="np-zv" className="input" inputMode="decimal" value={txt('zimmer_von')} onChange={(e) => set('zimmer_von', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-zb">Zimmer bis</label><input id="np-zb" className="input" inputMode="decimal" value={txt('zimmer_bis')} onChange={(e) => set('zimmer_bis', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-fv">Fläche von (m²)</label><input id="np-fv" className="input" inputMode="numeric" value={txt('flaeche_von')} onChange={(e) => set('flaeche_von', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-fb">Fläche bis (m²)</label><input id="np-fb" className="input" inputMode="numeric" value={txt('flaeche_bis')} onChange={(e) => set('flaeche_bis', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-pa">{p.phase === 'miete' ? 'Bruttomiete ab (CHF pro Monat)' : 'Preis ab (CHF)'}</label><input id="np-pa" className="input" inputMode="numeric" value={txt('preis_ab')} onChange={(e) => set('preis_ab', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-pb">{p.phase === 'miete' ? 'Bruttomiete bis (CHF pro Monat)' : 'Preis bis (CHF)'}</label><input id="np-pb" className="input" inputMode="numeric" value={txt('preis_bis')} onChange={(e) => set('preis_bis', zahl(e.target.value))} /></div>
          <div className="field"><label htmlFor="np-bez">Bezug</label><input id="np-bez" className="input" value={txt('bezug')} onChange={(e) => set('bezug', e.target.value)} placeholder="z.B. Sommer 2028" /></div>
          <div className="field"><label htmlFor="np-bh">Bauherr</label><input id="np-bh" className="input" value={txt('bauherr')} onChange={(e) => set('bauherr', e.target.value)} /></div>
          <div className="field"><label htmlFor="np-vm">Vermarkter</label><input id="np-vm" className="input" value={txt('vermarkter')} onChange={(e) => set('vermarkter', e.target.value)} /></div>
          <div className="field"><label htmlFor="np-kt">Kontakt</label><input id="np-kt" className="input" value={txt('kontakt')} onChange={(e) => set('kontakt', e.target.value)} placeholder="Name, Telefon, E-Mail" /></div>
          <div className="field"><label htmlFor="np-web">Projekt-Website</label><input id="np-web" className="input" type="url" value={txt('website')} onChange={(e) => set('website', e.target.value)} placeholder="https://…" /></div>
          <div className="field"><label htmlFor="np-int">Auf Interessentenliste seit</label><input id="np-int" className="input" type="date" value={txt('interessent_seit')} onChange={(e) => set('interessent_seit', e.target.value || null)} /></div>
        </div>
        <div className="field"><label htmlFor="np-notiz">Notiz</label><textarea id="np-notiz" className="textarea" rows={3} value={txt('notiz')} onChange={(e) => set('notiz', e.target.value)} /></div>
        {fehler !== null ? <div className="notice">{fehler}</div> : null}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
          <button type="button" className="btn primary" disabled={laeuft} onClick={speichern}>{laeuft ? 'Speichert …' : 'Speichern'}</button>
        </div>
      </div>
    </div>
  );
}

const CLAUDE_FUSS = 'Einschätzung von Claude nach euren Kriterien: Budget bis CHF 2.5 Mio. (25), Zimmer mit 5.5 Zi ideal (12), Fläche ab 115 m² (13), Typ mit Haus leicht bevorzugt (10), Lage der Gemeinde (20), Phase (20). Wird bei jeder Änderung am Projekt neu gerechnet.';

const CLAUDE_FUSS_MIETE = 'Einschätzung von Claude nach euren Kriterien für Miete: Bruttomiete bis CHF 4\'000 (25), Zimmer mit 5.5 Zi ideal (12), Fläche ab 110 m² (13), Typ mit Haus leicht bevorzugt (10), Lage der Gemeinde (20), Stand der Vermietung (20). Wird bei jeder Änderung am Projekt neu gerechnet.';

// ---------- Bewertung auf der Karte: Claude-Score und Sterne pro Person ----------
function ProjektBewertung({ p, profiles, meId, leser, bewertungen, onSterne }: {
  p: Neubauprojekt; profiles: Profile[]; meId: string | null; leser: boolean; bewertungen: NeubauBewertung[]; onSterne: (n: number) => void;
}) {
  const score = p.claude_score !== undefined ? p.claude_score : null;
  const detail = p.claude_score_detail !== undefined ? p.claude_score_detail : null;
  return (
    <div className="radar-bewertung">
      <div className="radar-bewertung-feld">
        <span className="xs muted">Passt zu uns</span>
        <ScoreBadge score={score} detail={detail} titel="Claude" fuss={p.phase === 'miete' ? CLAUDE_FUSS_MIETE : CLAUDE_FUSS} className="score-trigger" />
      </div>
      {profiles.map((pr) => {
        const b = bewertungen.find((x) => x.user_id === pr.id);
        const n = b !== undefined ? b.sterne : 0;
        const ich = meId !== null && meId === pr.id && !leser;
        return (
          <div key={pr.id} className="radar-bewertung-feld">
            <span className="xs" style={{ color: pr.farbe, fontWeight: 600 }}>{pr.name.split(' ')[0]}{ich ? ' (ich)' : ''}</span>
            {ich
              ? <StarsInput value={n} onChange={onSterne} color={pr.farbe} kompakt label={'Meine Sterne für ' + p.name} />
              : <span className="radar-sterne-text" aria-label={n > 0 ? n + ' von 5 Sternen' : 'Noch nicht bewertet'}>{n > 0 ? <StarsText n={n} color={pr.farbe} /> : <span className="small muted">noch offen</span>}</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Merken pro Person und gemeinsame Kurznotiz ----------
function MerkenNotiz({ p, profiles, meId, leser, bewertungen, onMerken, onNotiz }: {
  p: Neubauprojekt; profiles: Profile[]; meId: string | null; leser: boolean; bewertungen: NeubauBewertung[];
  onMerken: (gemerkt: boolean) => void; onNotiz: (text: string) => Promise<boolean>;
}) {
  const [bearbeiten, setBearbeiten] = useState(false);
  const [text, setText] = useState(p.kurznotiz || '');
  const [speichert, setSpeichert] = useState(false);
  const ich = meId !== null && !leser;
  const meinGemerkt = bewertungen.some((b) => b.user_id === meId && b.gemerkt === true);
  const andere = bewertungen.filter((b) => b.user_id !== meId && b.gemerkt === true)
    .map((b) => profiles.find((x) => x.id === b.user_id)).filter((x): x is Profile => x !== undefined);
  const von = p.kurznotiz_von ? profiles.find((x) => x.id === p.kurznotiz_von) : undefined;

  async function speichern() {
    const neu = text.trim();
    if (neu === (p.kurznotiz || '')) { setBearbeiten(false); return; }
    setSpeichert(true);
    const ok = await onNotiz(neu);
    setSpeichert(false);
    if (ok) { setBearbeiten(false); }
  }

  return (
    <div className="radar-merken">
      <div className="radar-merken-zeile">
        {ich ? (
          <button type="button" className={'btn sm merken-btn' + (meinGemerkt ? ' an' : '')} aria-pressed={meinGemerkt} onClick={() => onMerken(!meinGemerkt)}
            title={meinGemerkt ? 'Nicht mehr merken' : 'Für mich merken'}>
            <span aria-hidden="true">{meinGemerkt ? '★' : '☆'}</span> {meinGemerkt ? 'Gemerkt' : 'Merken'}
          </button>
        ) : null}
        {andere.map((pr) => <span key={pr.id} className="chip outline" style={{ color: pr.farbe, borderColor: pr.farbe }}>★ {pr.name.split(' ')[0]} merkt</span>)}
        {!bearbeiten && p.kurznotiz ? (
          <span className="radar-kurznotiz" title={von ? 'Von ' + von.name.split(' ')[0] + (p.kurznotiz_am ? ', ' + dateShort(p.kurznotiz_am) : '') : undefined}>«{p.kurznotiz}»</span>
        ) : null}
        {!bearbeiten && ich ? (
          <button type="button" className="linkbtn small" onClick={() => { setText(p.kurznotiz || ''); setBearbeiten(true); }}>{p.kurznotiz ? 'Notiz ändern' : 'Kurznotiz'}</button>
        ) : null}
      </div>
      {bearbeiten ? (
        <div className="radar-merken-zeile">
          <input className="input radar-kurznotiz-input" autoFocus maxLength={120} value={text} aria-label={'Kurznotiz für ' + p.name}
            placeholder="z.B. Seeblick, nah Bahnhof, Velo-Runde"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); speichern(); } if (e.key === 'Escape') { setText(p.kurznotiz || ''); setBearbeiten(false); } }} />
          <button type="button" className="btn sm primary" disabled={speichert} onClick={speichern}>{speichert ? 'Speichert …' : 'Speichern'}</button>
          <button type="button" className="btn sm" onClick={() => { setText(p.kurznotiz || ''); setBearbeiten(false); }}>Abbrechen</button>
        </div>
      ) : null}
    </div>
  );
}

// ---------- Hinweis «Kontakt sinnvoll» (geplante Projekte) ----------
function KontaktHinweis({ p, gesuche, leser, onKontaktiert }: { p: Neubauprojekt; gesuche: Baugesuch[]; leser: boolean; onKontaktiert: () => void }) {
  if (!kontaktSinnvoll(p)) { return null; }
  const g = gesuche.find((x) => x.bauherr || x.projektverfasser);
  const wer = g !== undefined ? [g.bauherr ? 'Bauherr: ' + g.bauherr : null, g.projektverfasser ? 'Projektverfasser: ' + g.projektverfasser : null].filter(Boolean).join(' · ') : '';
  const kontaktiert = schonKontaktiert(p);
  return (
    <div className={'radar-kontakt' + (kontaktiert ? ' erledigt' : '')} role="note">
      <div><strong>{kontaktiert ? 'Kontaktiert am ' + dateShort(p.kontaktiert_am) : 'Kontaktaufnahme sinnvoll'}</strong> <span className="small">{p.kontakt_grund}{p.kontakt_sinnvoll_seit ? ' · seit ' + dateShort(p.kontakt_sinnvoll_seit) : ''}</span></div>
      {wer !== '' ? <div className="small">{wer}</div> : <div className="small muted">Bauherr ist eine Privatperson oder unbekannt: Kontakt über die Gemeinde (Bauamt) oder die Bautafel vor Ort.</div>}
      {!leser && !kontaktiert ? <div><button type="button" className="btn sm" onClick={onKontaktiert}>Als kontaktiert markieren</button></div> : null}
    </div>
  );
}

// ---------- Stufen: Baugesuch, Angekündigt, Preise bekannt, In Vermarktung ----------
function StufenLeiste({ stufe }: { stufe: ProjektStufe }) {
  const nr = STUFEN.findIndex((x) => x.code === stufe);
  return (
    <ol className="stufen-leiste" aria-label={'Stufe ' + (nr + 1) + ' von ' + STUFEN.length + ': ' + STUFE_NAME[stufe]}>
      {STUFEN.map((x, i) => <li key={x.code} className={i < nr ? 'war' : i === nr ? 'jetzt' : ''} aria-current={i === nr ? 'step' : undefined}>{x.code === 'vermarktung' ? 'Vermarktung' : x.code === 'preise' ? 'Preise' : x.name}</li>)}
    </ol>
  );
}

/** Lange Notizen des täglichen Laufs auf vier Zeilen kürzen */
function ProjektNotiz({ text }: { text: string }) {
  const [ganz, setGanz] = useState(false);
  const lang = text.length > 260;
  return (
    <div>
      <p className={'small radar-notiz' + (lang && !ganz ? ' kurz' : '')}>{text}</p>
      {lang ? <button type="button" className="linkbtn small" onClick={() => setGanz(!ganz)} aria-expanded={ganz}>{ganz ? 'Weniger anzeigen' : 'Ganze Notiz'}</button> : null}
    </div>
  );
}

// ---------- Projektkarte ----------
function ProjektKarte({ p, geaendert, gesuche, ereignisse, inserate, leser, hervorgehoben, profiles, meId, bewertungen, onSterne, onMerken, onNotiz, onKontaktiert, onEdit, onPhase, onMietStand, onInteressent, onBild }: {
  p: Neubauprojekt; geaendert: string | null; gesuche: Baugesuch[]; ereignisse: NeubauEreignis[]; inserate: ProjektInserat[]; leser: boolean; hervorgehoben: boolean;
  profiles: Profile[]; meId: string | null; bewertungen: NeubauBewertung[]; onSterne: (n: number) => void;
  onMerken: (gemerkt: boolean) => void; onNotiz: (text: string) => Promise<boolean>; onKontaktiert: () => void;
  onEdit: () => void; onPhase: (ph: NeubauPhase) => void; onMietStand: (s: MietStand) => void; onInteressent: () => void; onBild: (f: File) => Promise<void>;
}) {
  const [offen, setOffen] = useState(false);
  const [bildLaedt, setBildLaedt] = useState(false);
  const zimmer = spanne(p.zimmer_von, p.zimmer_bis, (n) => String(n));
  const flaeche = spanne(p.flaeche_von, p.flaeche_bis, (n) => String(n));
  const stufe = projektStufe(p);
  const art = angebotArt(p, gesuche);
  const bau = bauStand(p, gesuche, heuteIso());
  const proMonat = p.phase === 'miete' ? ' pro Monat' : '';
  const preis = p.preis_ab !== null ? (p.preis_bis !== null && p.preis_bis !== p.preis_ab ? chf(p.preis_ab, true) + ' – ' + chf(p.preis_bis) : 'ab ' + chf(p.preis_ab, true)) + proMonat : null;
  const imBudget = p.preis_ab !== null && p.preis_ab <= (p.phase === 'miete' ? BUDGET_MIETE : BUDGET);
  const notiz = notizText(p);
  const teilenInhalt = {
    titel: 'Neubauprojekt ' + p.name,
    text: [p.gemeinde, p.typ, preis, p.bezug ? 'Bezug ' + p.bezug : null].filter(Boolean).join(' · '),
    pfad: '/projekte?projekt=' + p.id,
  };
  return (
    <article id={'projekt-' + p.id} className={'card radar-projekt' + (hervorgehoben ? ' geteilt' : '')}>
      <div className="radar-bild">
        <ObjektBild o={projektBild(p, inserate)} label />
        {!leser ? (
          <label className="radar-bild-knopf">
            {bildLaedt ? 'Lädt …' : p.bild_pfad ? 'Bild ersetzen' : 'Bild hochladen'}
            <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={bildLaedt} aria-label={'Bild für ' + p.name + ' hochladen'}
              onChange={async (e) => { const f = e.target.files !== null ? e.target.files[0] : undefined; e.target.value = ''; if (f === undefined) { return; } setBildLaedt(true); await onBild(f); setBildLaedt(false); }} />
          </label>
        ) : null}
      </div>
      <div className="radar-projekt-kopf">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <span className={stufeChip(stufe)}>{stufe === 'abgeschlossen' ? (p.phase === 'miete' ? 'Vermietet' : 'Ausverkauft') : STUFE_NAME[stufe]}</span>
            <span className={art === 'offen' ? 'chip outline' : 'chip neutral'}>{ANGEBOT_NAME[art]}</span>
            {stufe === 'vermarktung' && p.preis_ab === null ? <span className="chip outline" title="Verkauf oder Vermietung läuft, uns fehlen aber noch die Preise">Preise fehlen</span> : null}
            {bau !== null ? (
              <span className="chip outline" title={'Gebäuderegister (GWR): ' + (p.gwr_status !== undefined && p.gwr_status !== null ? (GWR_TEXT[p.gwr_status] || p.gwr_status) : 'noch nicht erfasst') + (p.gwr_geprueft_am ? ', geprüft ' + dateShort(p.gwr_geprueft_am) : '') + (p.gwr_status_seit ? ', Status seit ' + dateShort(p.gwr_status_seit) : '')}>{bauStandText(bau, gesuche)}</span>
            ) : null}
            {p.interessent_seit ? <span className="chip green" title="Wir stehen auf der Interessentenliste">Vorgemerkt seit {dateShort(p.interessent_seit)}</span> : null}
            {p.preis_ab !== null ? <span className={imBudget ? 'chip green' : 'chip warm'}>{imBudget ? 'im Budget' : 'über Budget'}</span> : null}
            {kontaktSinnvoll(p) && !schonKontaktiert(p) ? <span className="chip warm" title={p.kontakt_grund || undefined}>Kontakt sinnvoll</span> : null}
            {stufe === 'baugesuch' && (p.vermarktung_prognose || p.pruefrhythmus) ? (
              <span className={p.pruefrhythmus === 'taeglich' ? 'chip accent' : 'chip outline'} title={'Neubau-Frühwarnung: erwarteter Vermarktungsstart = Baugesuch + 2 Monate' + (p.fruehwarnung_geprueft_am ? ', zuletzt geprüft ' + dateShort(p.fruehwarnung_geprueft_am) : '')}>
                {p.vermarktung_prognose ? (p.vermarktung_prognose <= new Date().toISOString().slice(0, 10) ? 'Vermarktung fällig seit ' : 'Vermarktung ab ca. ') + monatJahr(p.vermarktung_prognose) : 'Frühwarnung'}{p.pruefrhythmus === 'taeglich' ? ' · täglich geprüft' : p.pruefrhythmus === 'woechentlich' ? ' · wöchentlich' : ''}
              </span>
            ) : null}
          </div>
          <h3 className="radar-projekt-name">{p.name}</h3>
          <div className="muted small">{[p.gemeinde, p.adresse].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="radar-aktionen" style={{ flexShrink: 0 }}>
          {p.website ? <a className="btn sm" href={p.website} target="_blank" rel="noreferrer">Website</a> : null}
          <TeilenButton className="btn sm" nurIcon inhalt={teilenInhalt} />
        </div>
      </div>
      {AKTIVE_STUFEN.includes(stufe) ? <StufenLeiste stufe={stufe} /> : null}
      <ProjektBewertung p={p} profiles={profiles} meId={meId} leser={leser} bewertungen={bewertungen} onSterne={onSterne} />
      <MerkenNotiz p={p} profiles={profiles} meId={meId} leser={leser} bewertungen={bewertungen} onMerken={onMerken} onNotiz={onNotiz} />
      <KontaktHinweis p={p} gesuche={gesuche} leser={leser} onKontaktiert={onKontaktiert} />
      <dl className="radar-fakten">
        {p.typ ? <div><dt>Typ</dt><dd>{p.typ}{p.einheiten !== null ? ', ' + p.einheiten + ' Einheiten' : ''}</dd></div> : null}
        {zimmer !== '' ? <div><dt>Zimmer</dt><dd className="tnum">{zimmer}</dd></div> : null}
        {flaeche !== '' ? <div><dt>Fläche</dt><dd className="tnum">{flaeche} m²</dd></div> : null}
        {preis !== null ? <div><dt>{p.phase === 'miete' ? 'Miete' : 'Preis'}</dt><dd className="tnum">{preis}</dd></div> : null}
        {p.bezug ? <div><dt>Bezug</dt><dd>{p.bezug}</dd></div> : null}
        {p.vermarkter ? <div><dt>Vermarkter</dt><dd>{p.vermarkter}</dd></div> : null}
        {p.kontakt ? <div><dt>Kontakt</dt><dd>{p.kontakt}</dd></div> : null}
        {p.bauherr ? <div><dt>Bauherr</dt><dd>{p.bauherr}</dd></div> : null}
        {p.bauherr_projekte_url ? <div><dt>Projektseite</dt><dd><a href={p.bauherr_projekte_url} target="_blank" rel="noreferrer">{p.bauherr_projekte_url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}</a></dd></div> : null}
        {p.mail_entwurf_am ? <div><dt>Mail-Entwurf</dt><dd>in Gmail seit {dateShort(p.mail_entwurf_am)}</dd></div> : null}
      </dl>
      {notiz !== '' ? <ProjektNotiz text={notiz} /> : null}
      {inserate.length > 0 ? (
        <div className="radar-inserate">
          <span className="xs muted">Passende Einheiten in der App</span>
          {inserate.map((o) => (
            <Link key={o.id} to={'/inserate/' + o.id} className="chip accent" style={{ textDecoration: 'none' }}>
              {[o.zimmer !== null ? o.zimmer + ' Zi' : null, o.flaeche_m2 !== null ? o.flaeche_m2 + ' m²' : null, o.preis_chf !== null ? chf(o.preis_chf, true) : null].filter(Boolean).join(' · ')}{o.markt_status !== 'aktiv' ? ' (' + o.markt_status + ')' : ''}
            </Link>
          ))}
        </div>
      ) : null}
      <div className="radar-projekt-fuss">
        <button type="button" className="linkbtn small" onClick={() => setOffen(!offen)} aria-expanded={offen}>
          {offen ? 'Verlauf ausblenden' : 'Verlauf' + (gesuche.length > 0 ? ' · ' + gesuche.length + ' Baugesuch' + (gesuche.length > 1 ? 'e' : '') : '')}
        </button>
        <span className="muted xs">Erfasst {dateLong(p.erfasst_am)}{geaendert && dateLong(geaendert) !== dateLong(p.erfasst_am) ? ' · geändert ' + dateLong(geaendert) : ''}{p.zuletzt_geprueft ? ' · geprüft ' + dateShort(p.zuletzt_geprueft) : ''}</span>
        {!leser ? (
          <div className="radar-aktionen">
            {!p.interessent_seit && p.phase !== 'ausverkauft' && p.phase !== 'uninteressant' ? <button type="button" className="btn sm" onClick={onInteressent}>Vorgemerkt</button> : null}
            <select className="select radar-phase" aria-label="Phase ändern" value={p.phase} onChange={(e) => onPhase(e.target.value as NeubauPhase)}>
              {PHASEN.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
            </select>
            {p.phase === 'miete' ? (
              <select className="select radar-phase" aria-label="Stand der Vermietung ändern" value={mietStand(p)} onChange={(e) => onMietStand(e.target.value as MietStand)}>
                {MIET_STAENDE.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
              </select>
            ) : null}
            <button type="button" className="btn sm" onClick={onEdit}>Bearbeiten</button>
          </div>
        ) : null}
      </div>
      {offen ? (
        <div className="radar-verlauf">
          {gesuche.map((g) => (
            <div key={g.id} className="small"><span className="muted tnum">{dateShort(g.publiziert_am)}</span> Baugesuch {g.adresse}: {g.beschreibung} {g.url ? <a href={g.url} target="_blank" rel="noreferrer">Amtsblatt</a> : null}</div>
          ))}
          {ereignisse.map((e) => (
            <div key={e.id} className="small"><span className="muted tnum">{dateShort(e.datum)}</span> {e.typ === 'erfasst' ? 'Erfasst' : e.typ === 'phase' ? 'Phase: ' + (e.alt || '') + ' → ' + (e.neu || '') : e.typ === 'preis' ? 'Preis ab: ' + chf(Number(e.alt)) + ' → ' + chf(Number(e.neu)) : e.typ === 'baugesuch' ? 'Baugesuch verknüpft' : e.typ === 'gwr' ? 'GWR: ' + (e.alt || '') + ' → ' + (e.neu || '') : (e.neu || e.typ)}</div>
          ))}
          {gesuche.length === 0 && ereignisse.length === 0 ? <div className="muted small">Noch kein Verlauf.</div> : null}
        </div>
      ) : null}
    </article>
  );
}

// ---------- Seite ----------
/** Alte Links ins Radar (/radar?projekt=…, /radar?filter=kontakt aus Push und geteilten Links) führen zu den Projekten */
export default function Radar({ bereich }: { bereich: 'projekte' | 'baugesuche' }) {
  const [params] = useSearchParams();
  if (bereich === 'baugesuche' && (params.get('projekt') !== null || params.get('filter') === 'kontakt')) { return <Navigate to={'/projekte?' + params.toString()} replace />; }
  return <RadarSeite key={bereich} bereich={bereich} />;
}

function RadarSeite({ bereich }: { bereich: 'projekte' | 'baugesuche' }) {
  const { leser, profiles, me } = useApp();
  const [params, setParams] = useSearchParams();
  // Geteilte Links: /radar?projekt=<id> oder /radar?gesuch=<id>
  const geteiltProjekt = params.get('projekt');
  const geteiltGesuch = params.get('gesuch');
  const [tab, setTab] = useState<Tab>(() => {
    if (bereich === 'projekte') { return geteiltProjekt === null && params.get('filter') === null ? lokal('projekte-tab', ['projekte', 'karte'] as const, 'projekte') : 'projekte'; }
    return geteiltGesuch !== null ? 'baugesuche' : lokal('radar-tab', ['baugesuche', 'domains', 'gemeinden'] as const, 'baugesuche');
  });
  // Filter für Projekte und Karte: alle, nur von mir gemerkte, nur «Kontakt sinnvoll»; Suche auch in der Kurznotiz
  const [projFilter, setProjFilter] = useState<ProjektFilter>(() => (params.get('filter') === 'kontakt' ? 'kontakt' : 'alle'));
  const [projSuche, setProjSuche] = useState('');
  // Sortierung und Gruppierung werden gemerkt, Filter nicht (sonst fehlen später unbemerkt Projekte)
  const [projSort, setProjSort] = useState<ProjektSort>(() => lokal('radar-sort', PROJEKT_SORT.map((x) => x.code), 'empfohlen'));
  const [gruppierung, setGruppierung] = useState<Gruppierung>(() => lokal('radar-gruppierung', ['phase', 'ort', 'keine'] as const, 'phase'));
  const [projStufe, setProjStufe] = useState<'' | ProjektStufe>('');
  const [projBau, setProjBau] = useState<'' | BauStand>('');
  // Kauf und Miete gleichwertig: Standard ist immer beides, die Wahl wird bewusst nicht gemerkt
  const [angebot, setAngebot] = useState<AngebotFilter>('');
  const [projKanton, setProjKanton] = useState('');
  const [projGemeinde, setProjGemeinde] = useState('');
  const [projErfasst, setProjErfasst] = useState<Zeitraum>('');
  const [projGeaendert, setProjGeaendert] = useState<Zeitraum>('');
  const [gesuchSort, setGesuchSort] = useState<GesuchSort>(() => lokal('radar-gesuch-sort', GESUCH_SORT.map((x) => x.code), 'empfohlen'));
  const [gesuchErfasst, setGesuchErfasst] = useState<Zeitraum>('');
  const [projekte, setProjekte] = useState<Neubauprojekt[]>([]);
  const [gesuche, setGesuche] = useState<Baugesuch[]>([]);
  const [ereignisse, setEreignisse] = useState<NeubauEreignis[]>([]);
  const [gemeinden, setGemeinden] = useState<RadarGemeinde[]>([]);
  const [inserate, setInserate] = useState<ProjektInserat[]>([]);
  const [bewertungen, setBewertungen] = useState<NeubauBewertung[]>([]);
  const [domains, setDomains] = useState<DomainFund[]>([]);
  const [domainAlle, setDomainAlle] = useState(false);
  const [laden, setLaden] = useState(true);
  const [ein, setEin] = useState<EinFilter>('relevant');
  const [kat, setKat] = useState<string>('');
  const [typ, setTyp] = useState<string>('');
  const [stat, setStat] = useState<StatusFilter>('offen');
  const [kanton, setKanton] = useState<string>('');
  const [gemeinde, setGemeinde] = useState<string>('');
  const [suche, setSuche] = useState('');
  const [anzahl, setAnzahl] = useState(60);
  const [modal, setModal] = useState<{ start: Partial<Neubauprojekt>; gesuchId: string | null } | null>(null);
  const [zeigeAlte, setZeigeAlte] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [neueGemeinde, setNeueGemeinde] = useState({ name: '', kanton: 'ZH', bfs: '' });

  useEffect(() => { try { localStorage.setItem(bereich === 'projekte' ? 'projekte-tab' : 'radar-tab', tab); } catch { /* egal */ } }, [tab, bereich]);
  useEffect(() => { try { localStorage.setItem('radar-sort', projSort); localStorage.setItem('radar-gruppierung', gruppierung); localStorage.setItem('radar-gesuch-sort', gesuchSort); } catch { /* egal */ } }, [projSort, gruppierung, gesuchSort]);
  const projFilterZuruecksetzen = () => { setProjFilter('alle'); setProjSuche(''); setProjStufe(''); setProjBau(''); setAngebot(''); setProjKanton(''); setProjGemeinde(''); setProjErfasst(''); setProjGeaendert(''); };
  // Link aus dem Push «Kontakt sinnvoll»: /radar?filter=kontakt
  useEffect(() => {
    if (params.get('filter') === 'kontakt') { setTab('projekte'); setProjFilter('kontakt'); setParams({}, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  async function laden_() {
    const [p, g, e, gm, o, bw, dm] = await Promise.all([
      supabase.from('neubauprojekte').select('*').order('aktualisiert_am', { ascending: false }),
      supabase.from('baugesuche').select('*').order('publiziert_am', { ascending: false }).limit(3000),
      supabase.from('neubau_ereignisse').select('*').order('datum', { ascending: false }).limit(2000),
      supabase.from('radar_gemeinden').select('*').order('kanton').order('name'),
      supabase.from('objekte').select('id, zimmer, flaeche_m2, preis_chf, markt_status, neubauprojekt_id, bild_pfad, bild_url').not('neubauprojekt_id', 'is', null).is('zusammengefuehrt_in', null).order('preis_chf'),
      supabase.from('neubau_bewertungen').select('*'),
      supabase.from('domain_funde').select('*').order('erstmals_gesehen', { ascending: false }).limit(300),
    ]);
    if (dm.data) { setDomains(dm.data as DomainFund[]); }
    if (bw.data) { setBewertungen(bw.data as NeubauBewertung[]); }
    if (o.data) { setInserate(o.data as ProjektInserat[]); }
    if (p.data) { setProjekte(p.data as Neubauprojekt[]); }
    if (g.data) { setGesuche(g.data as Baugesuch[]); }
    if (e.data) { setEreignisse(e.data as NeubauEreignis[]); }
    if (gm.data) { setGemeinden(gm.data as RadarGemeinde[]); }
    setLaden(false);
  }
  useEffect(() => { laden_(); }, []);

  // Geteilter Eintrag: Tab wechseln, ausgeblendete Projekte einblenden, hinscrollen und kurz hervorheben
  useEffect(() => {
    if (laden) { return; }
    const ziel = geteiltProjekt !== null ? 'projekt-' + geteiltProjekt : geteiltGesuch !== null ? 'gesuch-' + geteiltGesuch : null;
    if (ziel === null) { return; }
    if (geteiltProjekt !== null) {
      setTab('projekte');
      projFilterZuruecksetzen();
      const p = projekte.find((x) => x.id === geteiltProjekt);
      if (p !== undefined && !istAktiv(p)) { setZeigeAlte(true); }
      if (p === undefined) { setMeldung('Das geteilte Projekt wurde nicht gefunden.'); }
    } else if (geteiltGesuch !== null) {
      setTab('baugesuche');
      if (gesuche.find((x) => x.id === geteiltGesuch) === undefined) { setMeldung('Das geteilte Baugesuch wurde nicht gefunden.'); }
    }
    const t = window.setTimeout(() => {
      const el = document.getElementById(ziel);
      if (el !== null) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }, 150);
    // Hervorhebung nach ein paar Sekunden aufheben und den Parameter aus der URL nehmen
    const t2 = window.setTimeout(() => { setParams({}, { replace: true }); }, 6000);
    return () => { window.clearTimeout(t); window.clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laden, geteiltProjekt, geteiltGesuch]);

  const gefiltert = useMemo(() => {
    const s = suche.trim().toLowerCase();
    return gesuche.filter((b) => {
      if (b.id === geteiltGesuch) { return true; } // geteiltes Gesuch immer zeigen
      const e = einstufungVon(b);
      if (ein === 'relevant' && !istRelevant(b)) { return false; }
      if (ein === 'fokus' && (e !== 'fokus' || b.status === 'irrelevant')) { return false; }
      if (ein === 'pruefen' && (e !== 'pruefen' || b.status === 'irrelevant')) { return false; }
      if (ein === 'ausgeblendet' && istRelevant(b)) { return false; }
      if (kat !== '' && b.kategorie !== kat) { return false; }
      if (typ !== '' && b.bauherr_typ !== typ) { return false; }
      if (angebot === 'kauf' && b.vermarktung === 'miete') { return false; }
      if (angebot === 'miete' && b.vermarktung !== 'miete' && b.vermarktung !== 'offen') { return false; }
      if (stat === 'offen' && ein !== 'ausgeblendet' && (b.status === 'irrelevant' || b.status === 'gesichtet' || b.neubauprojekt_id !== null)) { return false; }
      if (stat === 'beobachten' && b.status !== 'beobachten' && b.neubauprojekt_id === null) { return false; }
      if (kanton !== '' && b.kanton !== kanton) { return false; }
      if (gemeinde !== '' && b.gemeinde !== gemeinde) { return false; }
      if (!imZeitraum(b.erfasst_am, gesuchErfasst)) { return false; }
      if (s !== '' && ![b.adresse, b.beschreibung, b.bauherr, b.projektverfasser, b.gemeinde, b.ortsteil, b.begruendung].join(' ').toLowerCase().includes(s)) { return false; }
      return true;
    }).sort((x, y) => {
      // Geteiltes Gesuch immer zuoberst
      const g = (x.id === geteiltGesuch ? -1 : 0) - (y.id === geteiltGesuch ? -1 : 0);
      if (g !== 0) { return g; }
      const pub = String(y.publiziert_am || '').localeCompare(String(x.publiziert_am || ''));
      if (gesuchSort === 'publiziert_neu') { return pub; }
      if (gesuchSort === 'publiziert_alt') { return -pub; }
      if (gesuchSort === 'erfasst_neu') { return zeit(y.erfasst_am) - zeit(x.erfasst_am) || pub; }
      if (gesuchSort === 'geaendert_neu') { return zeit(spaeter(y.aktualisiert_am, y.erfasst_am)) - zeit(spaeter(x.aktualisiert_am, x.erfasst_am)) || pub; }
      if (gesuchSort === 'ort') { return ortVergleich(x.gemeinde, y.gemeinde) || pub; }
      // Empfohlen: Fokus vor Prüfen, innerhalb nach Publikationsdatum
      const r = (b: Baugesuch) => (einstufungVon(b) === 'fokus' ? 0 : einstufungVon(b) === 'pruefen' ? 1 : 2);
      return r(x) - r(y) || pub;
    });
  }, [gesuche, ein, kat, typ, stat, kanton, gemeinde, suche, geteiltGesuch, gesuchSort, gesuchErfasst, angebot]);

  const anzahlEin = useMemo(() => {
    const offenOk = (b: Baugesuch) => stat !== 'offen' || !(b.status === 'gesichtet' || b.neubauprojekt_id !== null);
    const artOk = (b: Baugesuch) => angebot === '' || (angebot === 'kauf' ? b.vermarktung !== 'miete' : b.vermarktung === 'miete' || b.vermarktung === 'offen');
    const basis = gesuche.filter((b) => offenOk(b) && artOk(b) && (kanton === '' || b.kanton === kanton) && (gemeinde === '' || b.gemeinde === gemeinde));
    return {
      relevant: basis.filter(istRelevant).length,
      fokus: basis.filter((b) => istRelevant(b) && einstufungVon(b) === 'fokus').length,
      pruefen: basis.filter((b) => istRelevant(b) && einstufungVon(b) === 'pruefen').length,
      ausgeblendet: gesuche.filter((b) => !istRelevant(b) && artOk(b) && (kanton === '' || b.kanton === kanton) && (gemeinde === '' || b.gemeinde === gemeinde)).length,
    };
  }, [gesuche, stat, kanton, gemeinde, angebot]);

  const kpiNeu = gesuche.filter((b) => einstufungVon(b) === 'fokus' && b.status === 'neu' && b.neubauprojekt_id === null).length;
  const kpiPruefen = gesuche.filter((b) => einstufungVon(b) === 'pruefen' && b.status === 'neu' && b.neubauprojekt_id === null).length;
  const kpiFrist = gesuche.filter((b) => istRelevant(b) && fristOffen(b)).length;
  const kpiMiete = gesuche.filter((b) => b.vermarktung === 'miete' && istRelevant(b) && b.status === 'neu' && b.neubauprojekt_id === null).length;
  const letzterAbruf = gesuche.length > 0 ? gesuche.reduce((m, b) => (b.erfasst_am > m ? b.erfasst_am : m), gesuche[0].erfasst_am) : null;

  async function gesuchStatus(b: Baugesuch, s: BaugesuchStatus) {
    setGesuche((xs) => xs.map((x) => (x.id === b.id ? { ...x, status: s } : x)));
    const { error } = await supabase.from('baugesuche').update({ status: s, aktualisiert_am: new Date().toISOString() }).eq('id', b.id);
    if (error) { setMeldung(error.message); laden_(); }
  }
  async function einstufen(b: Baugesuch, e: BaugesuchEinstufung) {
    const jetzt = new Date().toISOString();
    setGesuche((xs) => xs.map((x) => (x.id === b.id ? { ...x, einstufung: e, klassifiziert_von: 'manuell', klassifiziert_am: jetzt, status: x.status === 'irrelevant' && e !== 'irrelevant' ? 'neu' : x.status } : x)));
    const patch: Record<string, unknown> = { einstufung: e, klassifiziert_von: 'manuell', klassifiziert_am: jetzt, aktualisiert_am: jetzt };
    if (b.status === 'irrelevant' && e !== 'irrelevant') { patch.status = 'neu'; }
    const { error } = await supabase.from('baugesuche').update(patch).eq('id', b.id);
    if (error) { setMeldung(error.message); laden_(); }
  }
  async function sterneSetzen(p: Neubauprojekt, n: number) {
    if (me === null || leser) { return; }
    const jetzt = new Date().toISOString();
    const neu: NeubauBewertung = { neubauprojekt_id: p.id, user_id: me.id, sterne: n, aktualisiert_am: jetzt };
    setBewertungen((xs) => [...xs.filter((x) => !(x.neubauprojekt_id === p.id && x.user_id === me.id)), neu]);
    const { error } = await supabase.from('neubau_bewertungen').upsert(neu, { onConflict: 'neubauprojekt_id,user_id' });
    if (error) { setMeldung('Bewertung nicht gespeichert: ' + error.message); laden_(); }
  }
  async function merkenSetzen(p: Neubauprojekt, gemerkt: boolean) {
    if (me === null || leser) { return; }
    const jetzt = new Date().toISOString();
    const alt = bewertungen.find((x) => x.neubauprojekt_id === p.id && x.user_id === me.id);
    const neu: NeubauBewertung = { neubauprojekt_id: p.id, user_id: me.id, sterne: alt !== undefined ? alt.sterne : 0, aktualisiert_am: jetzt, gemerkt, gemerkt_am: gemerkt ? jetzt : null };
    setBewertungen((xs) => [...xs.filter((x) => !(x.neubauprojekt_id === p.id && x.user_id === me.id)), neu]);
    // Nur gemerkt schreiben, die Sterne bleiben unverändert
    const { error } = await supabase.from('neubau_bewertungen').upsert({ neubauprojekt_id: p.id, user_id: me.id, gemerkt, gemerkt_am: neu.gemerkt_am, aktualisiert_am: jetzt }, { onConflict: 'neubauprojekt_id,user_id' });
    if (error) { setMeldung('Merken nicht gespeichert: ' + error.message); laden_(); }
  }
  async function notizSetzen(p: Neubauprojekt, text: string): Promise<boolean> {
    if (me === null || leser) { return false; }
    const jetzt = new Date().toISOString();
    const patch = { kurznotiz: text === '' ? null : text, kurznotiz_von: text === '' ? null : me.id, kurznotiz_am: text === '' ? null : jetzt };
    const { error } = await supabase.from('neubauprojekte').update(patch).eq('id', p.id);
    if (error) { setMeldung('Kurznotiz nicht gespeichert: ' + error.message); return false; }
    setProjekte((xs) => xs.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
    return true;
  }
  async function kontaktiert(p: Neubauprojekt) {
    const heute = heuteIso();
    setProjekte((xs) => xs.map((x) => (x.id === p.id ? { ...x, kontaktiert_am: heute } : x)));
    const { error } = await supabase.from('neubauprojekte').update({ kontaktiert_am: heute }).eq('id', p.id);
    if (error) { setMeldung(error.message); laden_(); return; }
    await supabase.from('neubau_ereignisse').insert({ neubauprojekt_id: p.id, typ: 'kontakt', neu: 'Kontaktiert', user_id: me !== null ? me.id : null });
  }
  async function phaseSetzen(p: Neubauprojekt, ph: NeubauPhase) {
    const { error } = await supabase.rpc('neubauprojekt_melden', { p: { id: p.id, phase: ph } });
    if (error) { setMeldung(error.message); }
    // Mietprojekte brauchen die Markierung vorne in der Notiz, der tägliche Lauf liest sie
    else if (ph === 'miete' && !/^\[MIETE:/.test(p.notiz || '')) { await supabase.from('neubauprojekte').update({ notiz: notizMitStand(p.notiz, 'geplant') }).eq('id', p.id); }
    laden_();
  }
  async function mietStandSetzen(p: Neubauprojekt, stand: MietStand) {
    const alt = mietStand(p);
    if (alt === stand) { return; }
    const notiz = notizMitStand(p.notiz, stand);
    const { error } = await supabase.from('neubauprojekte').update({ notiz, aktualisiert_am: new Date().toISOString() }).eq('id', p.id);
    if (error) { setMeldung(error.message); return; }
    await supabase.from('neubau_ereignisse').insert({ neubauprojekt_id: p.id, typ: 'phase', alt: 'Miete ' + alt, neu: 'Miete ' + stand, user_id: me !== null ? me.id : null });
    laden_();
  }
  async function bildSetzen(p: Neubauprojekt, f: File) {
    const pfad = 'projekte/' + p.id + '/' + Date.now() + '_' + f.name.replace(/[^A-Za-z0-9._-]/g, '_');
    const { error } = await supabase.storage.from('objektbilder').upload(pfad, f, { contentType: f.type });
    if (error) { setMeldung('Bild nicht gespeichert: ' + error.message); return; }
    const { error: e2 } = await supabase.from('neubauprojekte').update({ bild_pfad: pfad, bild_fehler: null }).eq('id', p.id);
    if (e2) { setMeldung('Bild nicht gespeichert: ' + e2.message); return; }
    setProjekte((xs) => xs.map((x) => (x.id === p.id ? { ...x, bild_pfad: pfad, bild_fehler: null } : x)));
  }
  async function vorgemerkt(p: Neubauprojekt) {
    const { error } = await supabase.from('neubauprojekte').update({ interessent_seit: heuteIso(), phase: p.phase === 'geplant' ? 'vormerkung' : p.phase }).eq('id', p.id);
    if (error) { setMeldung(error.message); }
    laden_();
  }
  async function nachSpeichern(id: string) {
    if (modal !== null && modal.gesuchId !== null) {
      const { error } = await supabase.rpc('baugesuch_zuordnen', { p_baugesuch: modal.gesuchId, p_projekt: id });
      if (error) { setMeldung(error.message); }
    }
    setModal(null);
    laden_();
  }
  async function gemeindeFruehwarnung(g: RadarGemeinde, an: boolean) {
    setGemeinden((xs) => xs.map((x) => (x.name === g.name ? { ...x, fruehwarnung: an } : x)));
    const { error } = await supabase.from('radar_gemeinden').update({ fruehwarnung: an, updated_at: new Date().toISOString() }).eq('name', g.name);
    if (error) { setMeldung(error.message); laden_(); }
  }
  async function domainStatus(d: DomainFund, status: DomainFund['status']) {
    setDomains((xs) => xs.map((x) => (x.id === d.id ? { ...x, status, geprueft_am: new Date().toISOString() } : x)));
    const { error } = await supabase.from('domain_funde').update({ status, geprueft_am: new Date().toISOString() }).eq('id', d.id);
    if (error) { setMeldung(error.message); laden_(); }
  }
  async function gemeindeAktiv(g: RadarGemeinde, aktiv: boolean) {
    setGemeinden((xs) => xs.map((x) => (x.name === g.name ? { ...x, aktiv } : x)));
    const { error } = await supabase.from('radar_gemeinden').update({ aktiv, updated_at: new Date().toISOString() }).eq('name', g.name);
    if (error) { setMeldung(error.message); laden_(); }
  }
  async function gemeindeNeu() {
    const name = neueGemeinde.name.trim();
    if (name === '') { return; }
    const bfs = neueGemeinde.bfs.trim() === '' ? null : Number(neueGemeinde.bfs);
    const { error } = await supabase.from('radar_gemeinden').insert({ name, kanton: neueGemeinde.kanton, bfs_nr: bfs, aktiv: true });
    if (error) { setMeldung(error.message); return; }
    setNeueGemeinde({ name: '', kanton: neueGemeinde.kanton, bfs: '' });
    laden_();
  }
  async function jetztAbrufen() {
    setMeldung('Abruf läuft, das dauert rund eine Minute …');
    const { data, error } = await supabase.functions.invoke('baugesuche-abruf', { body: { push: true } });
    if (error) { setMeldung('Abruf fehlgeschlagen: ' + error.message); return; }
    const info = (data && Array.isArray((data as { info?: string[] }).info)) ? (data as { info: string[] }).info.join(' · ') : 'fertig';
    setMeldung(info);
    laden_();
  }

  const meId = me !== null ? me.id : null;
  const ichMerke = (p: Neubauprojekt) => bewertungen.some((b) => b.neubauprojekt_id === p.id && b.user_id === meId && b.gemerkt === true);
  const gesucheJe = useMemo(() => {
    const m = new Map<string, Baugesuch[]>();
    gesuche.forEach((g) => { if (g.neubauprojekt_id !== null) { const l = m.get(g.neubauprojekt_id); if (l !== undefined) { l.push(g); } else { m.set(g.neubauprojekt_id, [g]); } } });
    return m;
  }, [gesuche]);
  const gesucheVon = (p: Neubauprojekt): Baugesuch[] => gesucheJe.get(p.id) || [];
  // Geändert = letzte Änderung am Projekt selbst, an der Kurznotiz, «kontaktiert» oder ein Ereignis im Verlauf
  const geaendertAm = useMemo(() => {
    const m = new Map<string, string | null>();
    projekte.forEach((p) => { m.set(p.id, spaeter(spaeter(spaeter(p.aktualisiert_am, p.erfasst_am), p.kurznotiz_am), p.kontaktiert_am)); });
    ereignisse.forEach((e) => { if (m.has(e.neubauprojekt_id)) { m.set(e.neubauprojekt_id, spaeter(m.get(e.neubauprojekt_id), e.datum)); } });
    return m;
  }, [projekte, ereignisse]);
  const geaendert = (p: Neubauprojekt): string | null => { const g = geaendertAm.get(p.id); return g !== undefined ? g : p.aktualisiert_am; };
  /** Alle Filter ausser der Stufe, damit die Stufenleiste die passenden Zahlen zeigt */
  const passtFilter = (p: Neubauprojekt): boolean => {
    if (p.id === geteiltProjekt) { return true; }
    if (projFilter === 'gemerkt' && !ichMerke(p)) { return false; }
    if (projFilter === 'kontakt' && !kontaktSinnvoll(p)) { return false; }
    if (!passtAngebot(angebotArt(p, gesucheVon(p)), angebot)) { return false; }
    if (projBau !== '' && bauStand(p, gesucheVon(p), heuteIso()) !== projBau) { return false; }
    if (projKanton !== '' && p.kanton !== projKanton) { return false; }
    if (projGemeinde !== '' && p.gemeinde !== projGemeinde) { return false; }
    if (!imZeitraum(p.erfasst_am, projErfasst)) { return false; }
    if (!imZeitraum(geaendert(p), projGeaendert)) { return false; }
    const q = projSuche.trim().toLowerCase();
    if (q !== '' && ![p.name, p.gemeinde, p.adresse, p.kurznotiz, p.bauherr, p.vermarkter, p.notiz].join(' ').toLowerCase().includes(q)) { return false; }
    return true;
  };
  // Empfohlen: zuerst «Kontakt sinnvoll» (noch nicht kontaktiert), dann von mir gemerkte, dann zuletzt geändert
  const rang = (p: Neubauprojekt) => (kontaktSinnvoll(p) && !schonKontaktiert(p) ? 0 : ichMerke(p) ? 1 : 2);
  const sortieren = (a: Neubauprojekt, b: Neubauprojekt): number => {
    const ga = zeit(geaendert(a)); const gb = zeit(geaendert(b));
    switch (projSort) {
      case 'erfasst_neu': return zeit(b.erfasst_am) - zeit(a.erfasst_am);
      case 'erfasst_alt': return zeit(a.erfasst_am) - zeit(b.erfasst_am);
      case 'geaendert_neu': return gb - ga;
      case 'geaendert_alt': return ga - gb;
      case 'ort': return ortVergleich(a.gemeinde, b.gemeinde) || a.name.localeCompare(b.name, 'de-CH');
      case 'score': {
        const sa = a.claude_score !== undefined && a.claude_score !== null ? a.claude_score : -1;
        const sb = b.claude_score !== undefined && b.claude_score !== null ? b.claude_score : -1;
        return sb - sa || gb - ga;
      }
      default: return rang(a) - rang(b) || gb - ga;
    }
  };
  // Stufen-Filter: leer = alle aktiven (die übrigen unten einklappbar), sonst genau diese Stufe
  const passende = projekte.filter(passtFilter);
  const aktiv = passende.filter((p) => (projStufe === '' ? istAktiv(p) : projektStufe(p) === projStufe || p.id === geteiltProjekt)).sort(sortieren);
  const alt = projStufe === '' ? passende.filter((p) => !istAktiv(p)).sort(sortieren) : [];
  const anzahlStufe = (st: ProjektStufe) => passende.filter((p) => projektStufe(p) === st).length;
  const projFilterAktiv = projFilter !== 'alle' || projSuche.trim() !== '' || projStufe !== '' || projBau !== '' || angebot !== '' || projKanton !== '' || projGemeinde !== '' || projErfasst !== '' || projGeaendert !== '';
  const projektGemeinden = Array.from(new Set(projekte.filter((p) => projKanton === '' || p.kanton === projKanton).map((p) => p.gemeinde).filter(Boolean) as string[]))
    .sort((a, b) => a.localeCompare(b, 'de-CH'));
  const anzahlInGemeinde = (g: string) => projekte.filter((p) => p.gemeinde === g && (projStufe === '' ? istAktiv(p) : projektStufe(p) === projStufe)).length;
  // Gruppen für die Projektliste: nach Phase (wie bisher), nach Ortschaft oder eine einzige Liste
  const gruppen: { key: string; titel: string; hinweis: string; liste: Neubauprojekt[] }[] = (() => {
    if (gruppierung === 'phase') {
      const codes: ProjektStufe[] = projStufe === '' ? AKTIVE_STUFEN : [projStufe];
      return codes.map((c) => {
        const st = STUFEN.find((x) => x.code === c);
        return { key: c, titel: STUFE_NAME[c], hinweis: st !== undefined ? st.hinweis : '', liste: aktiv.filter((p) => projektStufe(p) === c || (projStufe !== '' && p.id === geteiltProjekt)) };
      });
    }
    if (gruppierung === 'ort') {
      const orte = Array.from(new Set(aktiv.map((p) => p.gemeinde || ''))).sort((a, b) => ortVergleich(a || null, b || null));
      return orte.map((o) => ({ key: 'ort-' + o, titel: o || 'Ohne Gemeinde', hinweis: '', liste: aktiv.filter((p) => (p.gemeinde || '') === o) }));
    }
    return [{ key: 'alle', titel: '', hinweis: '', liste: aktiv }];
  })();
  const anzahlAktiv = projekte.filter(istAktiv).length;
  const kpiKontakt = projekte.filter((p) => kontaktSinnvoll(p) && !schonKontaktiert(p)).length;
  const anzahlGemerkt = projekte.filter((p) => istAktiv(p) && ichMerke(p)).length;
  const anzahlKontakt = projekte.filter((p) => kontaktSinnvoll(p)).length;

  const kartenProjekte = aktiv.filter(istAktiv);
  const kartenPunkte: KartenPunkt[] = [];
  kartenProjekte.forEach((p) => { const k = zuRadarPunkt(p, gesuche, bewertungen, profiles); if (k !== null) { kartenPunkte.push(k); } });
  const ohnePosition = kartenProjekte.filter((p) => p.lat === undefined || p.lat === null);

  const karteFuer = (p: Neubauprojekt) => (
    <ProjektKarte key={p.id} p={p} geaendert={geaendert(p)} leser={leser} hervorgehoben={p.id === geteiltProjekt}
      gesuche={gesucheVon(p)}
      ereignisse={ereignisse.filter((e) => e.neubauprojekt_id === p.id)}
      inserate={inserate.filter((o) => o.neubauprojekt_id === p.id)}
      profiles={profiles} meId={meId}
      bewertungen={bewertungen.filter((b) => b.neubauprojekt_id === p.id)} onSterne={(n) => sterneSetzen(p, n)}
      onMerken={(g) => merkenSetzen(p, g)} onNotiz={(t) => notizSetzen(p, t)} onKontaktiert={() => kontaktiert(p)}
      onEdit={() => setModal({ start: { ...p }, gesuchId: null })}
      onPhase={(x) => phaseSetzen(p, x)} onMietStand={(x) => mietStandSetzen(p, x)} onInteressent={() => vorgemerkt(p)} onBild={(f) => bildSetzen(p, f)} />
  );

  const angebotWahl = (
    <div className="seg" role="group" aria-label="Kauf oder Miete">
      <button type="button" aria-pressed={angebot === ''} onClick={() => setAngebot('')}>Kauf und Miete</button>
      <button type="button" aria-pressed={angebot === 'kauf'} onClick={() => setAngebot('kauf')} title="Kauf und alles, bei dem es noch offen ist">Kauf</button>
      <button type="button" aria-pressed={angebot === 'miete'} onClick={() => setAngebot('miete')} title="Miete und alles, bei dem es noch offen ist">Miete</button>
    </div>
  );
  const stufenWahl = (
    <div className="stufen-wahl" role="group" aria-label="Nach Stufe filtern">
      {STUFEN.map((x, i) => (
        <button key={x.code} type="button" aria-pressed={projStufe === x.code} onClick={() => setProjStufe(projStufe === x.code ? '' : x.code)}>
          <span className="stufen-name"><span className="stufen-nr" aria-hidden="true">{i + 1}</span>{x.name}</span>
          <span className="v tnum">{anzahlStufe(x.code)}</span>
          <span className="xs muted">{x.hinweis}</span>
        </button>
      ))}
    </div>
  );
  const projektFilterLeiste = (
    <div className="radar-projektfilter">
      {angebotWahl}
      <div className="seg" aria-label="Projekte filtern">
        <button type="button" aria-pressed={projFilter === 'alle'} onClick={() => setProjFilter('alle')}>Alle</button>
        <button type="button" aria-pressed={projFilter === 'gemerkt'} onClick={() => setProjFilter('gemerkt')} title="Von mir gemerkte Projekte">★ Gemerkt <span className="tnum muted">{anzahlGemerkt}</span></button>
        <button type="button" aria-pressed={projFilter === 'kontakt'} onClick={() => setProjFilter('kontakt')} title="Bewilligt, im Bau oder Vermarkter gefunden">Kontakt sinnvoll <span className="tnum muted">{anzahlKontakt}</span></button>
      </div>
      <input className="input radar-suche" type="search" aria-label="Projekte durchsuchen" placeholder="Suche: Kurznotiz, Gemeinde, Strasse …" value={projSuche} onChange={(e) => setProjSuche(e.target.value)} />
      <div className="filter-felder radar-projektfelder">
        <select className="select" aria-label="Kanton" value={projKanton} onChange={(e) => { setProjKanton(e.target.value); setProjGemeinde(''); }}>
          <option value="">Alle Kantone</option><option value="ZH">ZH</option><option value="SZ">SZ</option><option value="SG">SG</option>
        </select>
        <select className="select" aria-label="Ortschaft" value={projGemeinde} onChange={(e) => setProjGemeinde(e.target.value)}>
          <option value="">Alle Ortschaften</option>
          {projektGemeinden.map((g) => <option key={g} value={g}>{g} ({anzahlInGemeinde(g)})</option>)}
        </select>
        <select className="select" aria-label="Stufe" value={projStufe} onChange={(e) => setProjStufe(e.target.value as '' | ProjektStufe)}>
          <option value="">Alle aktiven Stufen</option>
          {(Object.keys(STUFE_NAME) as ProjektStufe[]).map((c) => <option key={c} value={c}>{STUFE_NAME[c]}</option>)}
        </select>
        <select className="select" aria-label="Stand des Baugesuchs" value={projBau} onChange={(e) => setProjBau(e.target.value as '' | BauStand)}>
          <option value="">Baugesuch: jeder Stand</option>
          {BAU_STAENDE.map((x) => <option key={x.code} value={x.code}>Baugesuch: {x.name}</option>)}
        </select>
        <select className="select" aria-label="Erfasst" value={projErfasst} onChange={(e) => setProjErfasst(e.target.value as Zeitraum)}>
          <option value="">Erfasst: jederzeit</option>
          {ZEITRAEUME.map((z) => <option key={z.code} value={z.code}>Erfasst: {z.name}</option>)}
        </select>
        <select className="select" aria-label="Geändert" value={projGeaendert} onChange={(e) => setProjGeaendert(e.target.value as Zeitraum)}>
          <option value="">Geändert: jederzeit</option>
          {ZEITRAEUME.map((z) => <option key={z.code} value={z.code}>Geändert: {z.name}</option>)}
        </select>
        {tab === 'projekte' ? (
          <>
            <select className="select radar-breit" aria-label="Sortierung" value={projSort} onChange={(e) => setProjSort(e.target.value as ProjektSort)}>
              {PROJEKT_SORT.map((x) => <option key={x.code} value={x.code}>Sortierung: {x.name}</option>)}
            </select>
            <select className="select" aria-label="Gruppierung" value={gruppierung} onChange={(e) => setGruppierung(e.target.value as Gruppierung)}>
              <option value="phase">Gruppiert nach Stufe</option>
              <option value="ort">Gruppiert nach Ortschaft</option>
              <option value="keine">Ohne Gruppen</option>
            </select>
          </>
        ) : null}
        {projFilterAktiv ? <button type="button" className="linkbtn small" onClick={projFilterZuruecksetzen}>Filter zurücksetzen</button> : null}
      </div>
    </div>
  );
  const gemeindenMitGesuchen = Array.from(new Set(gesuche.map((b) => b.gemeinde).filter(Boolean) as string[])).sort();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{bereich === 'projekte' ? 'Projekte' : 'Baugesuche'}</h1>
          <p className="sub">{bereich === 'projekte'
            ? 'Neubauprojekte zum Kaufen und Mieten rund um den Zürichsee, vom Baugesuch bis zur Vermarktung. Funde der Neubau-Frühwarnung landen hier.'
            : 'Baugesuche aus den Amtsblättern ZH, SZ und SG, täglich um 07:15 geladen. Sobald daraus ein Projekt wird, steht es unter Projekte.'}</p>
        </div>
        <nav className="seg" aria-label="Neubau und Land">
          <NavLink to="/projekte">Projekte</NavLink>
          <NavLink to="/radar">Baugesuche</NavLink>
          <NavLink to="/parzellen">Parzellen</NavLink>
        </nav>
        {!leser ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {tab === 'baugesuche' ? <button type="button" className="btn" onClick={jetztAbrufen}>Jetzt abrufen</button> : null}
            <button type="button" className="btn primary" onClick={() => setModal({ start: { ...LEER }, gesuchId: null })}>Projekt erfassen</button>
          </div>
        ) : null}
      </div>

      {bereich === 'projekte' ? stufenWahl : (
        <div className="kpis">
          <div className="kpi"><span className="small muted">Baugesuche im Fokus</span><span className="v tnum">{kpiNeu}</span><span className="xs muted">neu, Verkauf oder Miete wahrscheinlich</span></div>
          <div className="kpi"><span className="small muted">Davon Miete</span><span className="v tnum">{kpiMiete}</span><span className="xs muted">neuer Mietwohnungsbau</span></div>
          <div className="kpi"><span className="small muted">Zu prüfen</span><span className="v tnum">{kpiPruefen}</span><span className="xs muted">neu, Vermarktung unklar</span></div>
          <div className="kpi"><span className="small muted">Auflage läuft</span><span className="v tnum">{kpiFrist}</span><span className="xs muted">relevante Gesuche mit offener Frist</span></div>
        </div>
      )}

      {meldung !== null ? <div className="notice" role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>{meldung}</span><button type="button" className="linkbtn" onClick={() => setMeldung(null)}>Schliessen</button></div> : null}

      <div className="seg" role="tablist" aria-label="Ansicht" style={{ alignSelf: 'flex-start' }}>
        {bereich === 'projekte' ? (
          <>
            <button type="button" role="tab" aria-pressed={tab === 'projekte'} aria-selected={tab === 'projekte'} onClick={() => setTab('projekte')}>Liste <span className="tnum muted">{anzahlAktiv}</span>{kpiKontakt > 0 ? <span className="chip warm" style={{ marginLeft: 6 }} title="Kontakt sinnvoll">{kpiKontakt}</span> : null}</button>
            <button type="button" role="tab" aria-pressed={tab === 'karte'} aria-selected={tab === 'karte'} onClick={() => setTab('karte')}>Karte</button>
          </>
        ) : (
          <>
            <button type="button" role="tab" aria-pressed={tab === 'baugesuche'} aria-selected={tab === 'baugesuche'} onClick={() => setTab('baugesuche')}>Baugesuche{kpiNeu > 0 ? <span className="chip warm" style={{ marginLeft: 6 }}>{kpiNeu}</span> : null}</button>
            <button type="button" role="tab" aria-pressed={tab === 'domains'} aria-selected={tab === 'domains'} onClick={() => setTab('domains')}>Domains{domains.filter((d) => d.status === 'neu').length > 0 ? <span className="chip warm" style={{ marginLeft: 6 }}>{domains.filter((d) => d.status === 'neu').length}</span> : null}</button>
            <button type="button" role="tab" aria-pressed={tab === 'gemeinden'} aria-selected={tab === 'gemeinden'} onClick={() => setTab('gemeinden')}>Gemeinden</button>
          </>
        )}
      </div>

      {laden ? <div className="card"><Laden /></div> : null}

      {!laden && tab === 'projekte' ? (
        <>
          {projektFilterLeiste}
          <div className="small muted">{aktiv.length} Projekte{projFilterAktiv ? ' (gefiltert)' : ''} · sortiert nach {(PROJEKT_SORT.find((x) => x.code === projSort) || PROJEKT_SORT[0]).name}</div>
          {gruppen.map((gr) => {
            if (gr.liste.length === 0) { return null; }
            // Reine Baugesuche sind mit Abstand am meisten: ohne Filter nur die ersten zeigen
            const kurz = gr.key === 'baugesuch' && !projFilterAktiv && gr.liste.length > BAUGESUCHE_KURZ;
            const liste = kurz ? gr.liste.filter((p, i) => i < BAUGESUCHE_KURZ || p.id === geteiltProjekt) : gr.liste;
            return (
              <section key={gr.key} className="radar-gruppe">
                {gr.titel !== '' ? <div className="radar-gruppe-kopf"><h2>{gr.titel} <span className="muted">({gr.liste.length})</span></h2>{gr.hinweis !== '' ? <span className="xs muted">{gr.hinweis}</span> : null}</div> : null}
                <div className="radar-projekte">
                  {liste.map(karteFuer)}
                </div>
                {kurz ? <button type="button" className="btn" style={{ alignSelf: 'center' }} onClick={() => { setProjStufe('baugesuch'); window.scrollTo({ top: 0 }); }}>Alle {gr.liste.length} Baugesuche anzeigen</button> : null}
              </section>
            );
          })}
          {aktiv.length === 0 && (anzahlAktiv > 0 || projStufe !== '') ? <div className="card empty">{angebot === 'miete' && passende.length === 0 ? 'Noch keine Mietprojekte erfasst.' : 'Keine Projekte für diesen Filter.'}{projFilterAktiv ? <> <button type="button" className="linkbtn" onClick={projFilterZuruecksetzen}>Filter zurücksetzen</button></> : null}</div> : null}
          {anzahlAktiv === 0 ? <div className="card empty">Noch keine aktiven Projekte. Der tägliche Lauf erfasst Neubauprojekte von Vermarktern und Banken, ihr könnt Projekte auch selbst erfassen oder aus einem Baugesuch anlegen.</div> : null}
          {alt.length > 0 ? (
            <section className="radar-gruppe">
              <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => setZeigeAlte(!zeigeAlte)} aria-expanded={zeigeAlte}>{zeigeAlte ? 'Abgeschlossene und uninteressante ausblenden' : 'Ausverkauft, vermietet, uninteressant (' + alt.length + ')'}</button>
              {zeigeAlte ? (
                <div className="radar-projekte">
                  {alt.map(karteFuer)}
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}

      {!laden && tab === 'karte' ? (
        <>
          {projektFilterLeiste}
          <section className="card">
            <div className="radar-karte-kopf">
              <span className="small muted">{kartenPunkte.length} Projekte auf der Karte</span>
            </div>
            <Karte punkte={kartenPunkte} hoehe="var(--karte-hoehe)" onNavigieren={(id) => setParams({ projekt: id })} />
            <div className="karte-legende">
              <span><i style={{ background: '#A4470B' }} />Kontakt sinnvoll</span>
              <span><i style={{ background: '#5E6670' }} />Baugesuch</span>
              <span><i style={{ background: '#1D5B84' }} />Angekündigt</span>
              <span><i style={{ background: '#0F766E' }} />Preise bekannt</span>
              <span><i className="neubau" />⌂ In Vermarktung (Preis oder Miete ab)</span>
              <span>★ gemerkt</span>
              <span><i className="ungenau" />Gestrichelt: nur Ort bekannt</span>
            </div>
          </section>
          {ohnePosition.length > 0 ? (
            <section className="card pad">
              <h2>Noch ohne Position ({ohnePosition.length})</h2>
              <p className="small muted" style={{ marginTop: 4 }}>Werden beim nächsten täglichen Abgleich (06:30) über das Gebäuderegister bzw. die Adresssuche verortet.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                {ohnePosition.map((p) => <button key={p.id} type="button" className="chip outline chip-x" onClick={() => setParams({ projekt: p.id })}>{p.name}</button>)}
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {!laden && tab === 'baugesuche' ? (
        <section className="card">
          <div className="filterbar">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="seg" aria-label="Einstufung">
                <button type="button" aria-pressed={ein === 'relevant'} onClick={() => setEin('relevant')} title="Fokus und Prüfen">Relevant <span className="tnum muted">{anzahlEin.relevant}</span></button>
                <button type="button" aria-pressed={ein === 'fokus'} onClick={() => setEin('fokus')} title={EINSTUFUNG.fokus.hinweis}>Fokus <span className="tnum muted">{anzahlEin.fokus}</span></button>
                <button type="button" aria-pressed={ein === 'pruefen'} onClick={() => setEin('pruefen')} title={EINSTUFUNG.pruefen.hinweis}>Prüfen <span className="tnum muted">{anzahlEin.pruefen}</span></button>
                <button type="button" aria-pressed={ein === 'ausgeblendet'} onClick={() => setEin('ausgeblendet')} title={EINSTUFUNG.irrelevant.hinweis}>Ausgeblendet <span className="tnum muted">{anzahlEin.ausgeblendet}</span></button>
              </div>
              {angebotWahl}
              <div className="seg" aria-label="Status">
                <button type="button" aria-pressed={stat === 'offen'} onClick={() => setStat('offen')}>Offen</button>
                <button type="button" aria-pressed={stat === 'beobachten'} onClick={() => setStat('beobachten')}>Beobachtet</button>
                <button type="button" aria-pressed={stat === 'alle'} onClick={() => setStat('alle')}>Alle</button>
              </div>
            </div>
            <div className="filter-felder">
              <select className="select" aria-label="Kanton" value={kanton} onChange={(e) => setKanton(e.target.value)}>
                <option value="">Alle Kantone</option><option value="ZH">ZH</option><option value="SZ">SZ</option><option value="SG">SG</option>
              </select>
              <select className="select" aria-label="Art" value={kat} onChange={(e) => setKat(e.target.value)}>
                <option value="">Alle Arten</option>
                {(Object.keys(KATEGORIE) as BaugesuchKategorie[]).map((k) => <option key={k} value={k}>{KATEGORIE[k]}</option>)}
              </select>
              <select className="select" aria-label="Bauherr" value={typ} onChange={(e) => setTyp(e.target.value)}>
                <option value="">Alle Bauherren</option>
                {(Object.keys(BAUHERR) as BauherrTyp[]).map((k) => <option key={k} value={k}>{BAUHERR[k]}</option>)}
              </select>
              <select className="select" aria-label="Gemeinde" value={gemeinde} onChange={(e) => setGemeinde(e.target.value)}>
                <option value="">Alle Gemeinden</option>
                {gemeindenMitGesuchen.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <select className="select" aria-label="Erfasst" value={gesuchErfasst} onChange={(e) => setGesuchErfasst(e.target.value as Zeitraum)}>
                <option value="">Erfasst: jederzeit</option>
                {ZEITRAEUME.map((z) => <option key={z.code} value={z.code}>Erfasst: {z.name}</option>)}
              </select>
              <select className="select radar-breit" aria-label="Sortierung" value={gesuchSort} onChange={(e) => setGesuchSort(e.target.value as GesuchSort)}>
                {GESUCH_SORT.map((x) => <option key={x.code} value={x.code}>Sortierung: {x.name}</option>)}
              </select>
              <input className="input radar-suche" type="search" aria-label="Suche" placeholder="Adresse, Bauherr, Architekt …" value={suche} onChange={(e) => setSuche(e.target.value)} />
            </div>
          </div>
          <div className="list-head small muted">{gefiltert.length} Baugesuche{letzterAbruf ? ' · zuletzt neu erfasst ' + dateLong(letzterAbruf) : ''} · Fokus: Entwickler, Architekten und Private, die mehrere Einheiten bauen, sowie Mietwohnungsbau. Prüfen: unklare Fälle. Ausgeblendet: Umbauten, Nebenbauten, ein EFH für den Eigenbedarf, Alters- und Notwohnungen.</div>
          <div className="radar-gesuche">
            {gefiltert.slice(0, anzahl).map((b) => {
              const projekt = b.neubauprojekt_id !== null ? projekte.find((p) => p.id === b.neubauprojekt_id) : undefined;
              return (
                <div key={b.id} id={'gesuch-' + b.id} className={'radar-gesuch' + (b.status === 'neu' && b.neubauprojekt_id === null && istRelevant(b) ? ' neu' : '') + (einstufungVon(b) === 'fokus' ? ' fokus' : '') + (!istRelevant(b) ? ' aus' : '') + (b.id === geteiltGesuch ? ' geteilt' : '')}>
                  <div className="radar-gesuch-kopf">
                    <span className="tnum small muted">{dateShort(b.publiziert_am)}</span>
                    <span className="radar-gesuch-ort">{b.gemeinde}{b.ortsteil && b.gemeinde && !b.gemeinde.toLowerCase().startsWith(b.ortsteil.toLowerCase().replace(/\s+(zh|sz|sg)$/, '')) ? ' (' + b.ortsteil + ')' : ''}</span>
                    <span className={EINSTUFUNG[einstufungVon(b)].chip} title={EINSTUFUNG[einstufungVon(b)].hinweis}>{EINSTUFUNG[einstufungVon(b)].name}</span>
                    {b.kategorie !== null ? <span className="chip outline">{KATEGORIE[b.kategorie]}</span> : null}
                    {b.wohnungen !== null ? <span className="chip outline">{b.wohnungen} Einheiten</span> : null}
                    {fristOffen(b) ? <span className="chip outline" title="Öffentliche Auflage läuft">Auflage bis {dateShort(b.frist_bis)}</span> : null}
                    {b.status === 'beobachten' && b.neubauprojekt_id === null ? <span className="chip accent">beobachtet</span> : null}
                    {projekt ? <span className="chip green">Projekt: {projekt.name}</span> : null}
                  </div>
                  <div className="radar-gesuch-adr">{b.adresse}</div>
                  <div className="small" style={{ color: 'var(--ink-2)' }}>{b.beschreibung}</div>
                  <div className="xs muted">
                    {[
                      'Bauherr: ' + (b.bauherr ? b.bauherr : b.bauherr_typ !== null ? BAUHERR[b.bauherr_typ] : 'unbekannt') + (b.bauherr && b.bauherr_typ !== null && b.bauherr_typ !== 'firma' && b.bauherr_typ !== 'unbekannt' ? ' (' + BAUHERR[b.bauherr_typ] + ')' : ''),
                      b.projektverfasser ? 'Projekt: ' + b.projektverfasser : null,
                      b.vermarktung !== null ? VERMARKTUNG[b.vermarktung] : null,
                      'erfasst ' + dateLong(b.erfasst_am),
                    ].filter(Boolean).join(' · ')}
                  </div>
                  {b.begruendung ? (
                    <div className="xs radar-begruendung">
                      {b.begruendung}
                      <span className="muted">{b.klassifiziert_von === 'manuell' ? ' · von euch gesetzt' : b.klassifiziert_von === 'regel' ? ' · vorläufig (Regel)' : ''}</span>
                    </div>
                  ) : null}
                  <div className="radar-gesuch-fuss">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {b.url ? <a className="small" href={b.url} target="_blank" rel="noreferrer">{b.quelle}</a> : <span className="small muted">{b.quelle}</span>}
                      <TeilenButton className="btn sm" nurIcon inhalt={{
                        titel: 'Baugesuch ' + (b.adresse || '') + (b.gemeinde ? ', ' + b.gemeinde : ''),
                        text: [b.beschreibung, b.bauherr ? 'Bauherr: ' + b.bauherr : null, projekt ? 'Projekt: ' + projekt.name : null].filter(Boolean).join(' · '),
                        pfad: '/radar?gesuch=' + b.id,
                      }} />
                    </div>
                    {!leser ? (
                      <div className="radar-aktionen">
                        {b.neubauprojekt_id === null ? <button type="button" className="btn sm" onClick={() => setModal({ start: { name: (b.adresse || 'Projekt') + ', ' + (b.gemeinde || ''), gemeinde: b.gemeinde, kanton: b.kanton, adresse: b.adresse, phase: b.vermarktung === 'miete' ? 'miete' : 'geplant', typ: b.vermarktung === 'miete' ? 'Mietwohnungen' : null, bauherr: b.bauherr, einheiten: b.wohnungen, notiz: b.vermarktung === 'miete' ? notizMitStand(b.beschreibung, 'geplant') : b.beschreibung }, gesuchId: b.id })}>Projekt anlegen</button> : null}
                        {b.neubauprojekt_id === null && projekte.length > 0 ? (
                          <select className="select radar-phase" aria-label="Bestehendem Projekt zuordnen" value="" onChange={async (e) => { if (e.target.value === '') { return; } const { error } = await supabase.rpc('baugesuch_zuordnen', { p_baugesuch: b.id, p_projekt: e.target.value }); if (error) { setMeldung(error.message); } laden_(); }}>
                            <option value="">Zuordnen …</option>
                            {projekte.filter((p) => p.gemeinde === b.gemeinde || p.gemeinde === null).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        ) : null}
                        {b.status !== 'beobachten' && b.neubauprojekt_id === null ? <button type="button" className="btn sm" onClick={() => gesuchStatus(b, 'beobachten')}>Beobachten</button> : null}
                        {b.status === 'neu' ? <button type="button" className="btn sm" onClick={() => gesuchStatus(b, 'gesichtet')}>Gesehen</button> : null}
                        <select className="select radar-phase" aria-label="Einstufung ändern" value={istRelevant(b) ? einstufungVon(b) : 'irrelevant'} onChange={(e) => einstufen(b, e.target.value as BaugesuchEinstufung)}>
                          <option value="fokus">Fokus</option>
                          <option value="pruefen">Prüfen</option>
                          <option value="irrelevant">Ausblenden</option>
                        </select>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {gefiltert.length === 0 ? <div className="empty">Keine Baugesuche für diesen Filter.</div> : null}
          </div>
          {gefiltert.length > anzahl ? <div style={{ padding: 16, textAlign: 'center' }}><button type="button" className="btn" onClick={() => setAnzahl(anzahl + 60)}>Weitere {Math.min(60, gefiltert.length - anzahl)} anzeigen</button></div> : null}
        </section>
      ) : null}

      {!laden && tab === 'domains' ? (
        <section className="card pad">
          <h2>Domain-Radar</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Neue .ch-Domains mit einem Ortsnamen der Frühwarnungs-Gemeinden, aus den öffentlichen Zertifikatslogs (täglich). Projekt-Websites wie ursinia-uster.ch tauchen hier auf, sobald sie ein Zertifikat haben, oft Wochen vor dem ersten Inserat. Der tägliche Frühwarnungs-Lauf öffnet jede neue Domain und ordnet sie zu.</p>
          <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', margin: '10px 0' }}>
            <input type="checkbox" checked={domainAlle} onChange={(e) => setDomainAlle(e.target.checked)} /> auch irrelevante zeigen
          </label>
          <div className="radar-domains">
            {domains.filter((d) => domainAlle || d.status !== 'irrelevant').map((d) => {
              const proj = d.neubauprojekt_id ? projekte.find((x) => x.id === d.neubauprojekt_id) : undefined;
              return (
                <div key={d.id} className="radar-domain" style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                  <span className={d.status === 'neubau' ? 'chip green' : d.status === 'neu' ? 'chip warm' : 'chip outline'}>{d.status === 'neubau' ? 'Neubau' : d.status === 'neu' ? 'neu' : 'irrelevant'}</span>
                  <a href={'https://' + d.domain} target="_blank" rel="noreferrer"><strong>{d.domain}</strong></a>
                  <span className="small muted">{[d.gemeinde, d.zertifikat_ab ? 'Zertifikat ' + dateShort(d.zertifikat_ab) : null, 'gefunden ' + dateShort(d.erstmals_gesehen)].filter(Boolean).join(' · ')}</span>
                  {proj ? <a className="small" href={'/radar?projekt=' + proj.id}>{proj.name}</a> : null}
                  {d.notiz ? <span className="small" style={{ flexBasis: '100%', color: 'var(--ink-2)' }}>{d.notiz}</span> : null}
                  {!leser && d.status === 'neu' ? (
                    <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button type="button" className="btn sm" onClick={() => domainStatus(d, 'neubau')}>Neubau</button>
                      <button type="button" className="btn sm" onClick={() => domainStatus(d, 'irrelevant')}>Irrelevant</button>
                    </span>
                  ) : null}
                </div>
              );
            })}
            {domains.filter((d) => domainAlle || d.status !== 'irrelevant').length === 0 ? <div className="empty">Noch keine Domains gefunden.</div> : null}
          </div>
        </section>
      ) : null}

      {!laden && tab === 'gemeinden' ? (
        <section className="card pad">
          <h2>Gemeinden im Radar</h2>
          <p className="small muted" style={{ marginTop: 4 }}>Baugesuche werden nur für aktive Gemeinden geladen. Weiter entfernte Orte in SZ und SG sind bewusst nicht dabei.</p>
          <div className="radar-gemeinden">
            {['ZH', 'SZ', 'SG'].map((k) => (
              <div key={k}>
                <h3 className="small" style={{ margin: '14px 0 6px' }}>{k === 'ZH' ? 'Kanton Zürich' : k === 'SZ' ? 'Kanton Schwyz' : 'Kanton St. Gallen'}</h3>
                {gemeinden.filter((g) => g.kanton === k).map((g) => (
                  <label key={g.name} className="radar-gemeinde">
                    <input type="checkbox" checked={g.aktiv} disabled={leser} onChange={(e) => gemeindeAktiv(g, e.target.checked)} />
                    <span>{g.name}</span>
                    <button type="button" className={g.fruehwarnung ? 'chip accent' : 'chip outline'} disabled={leser} title="Neubau-Frühwarnung: geplante Mehrfamilienbauten dieser Gemeinde täglich nach Website, Vermarkter und Bauherren-Projektseite durchsuchen" onClick={(e) => { e.preventDefault(); gemeindeFruehwarnung(g, !g.fruehwarnung); }}>{g.fruehwarnung ? 'täglich' : 'wöchentlich'}</button>
                    <span className="xs muted">{g.hinweis || ''}</span>
                    <span className="xs muted tnum">{gesuche.filter((b) => b.gemeinde === g.name && istRelevant(b)).length || ''}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          {!leser ? (
            <div className="form-grid" style={{ marginTop: 18, alignItems: 'end' }}>
              <div className="field"><label htmlFor="rg-name">Gemeinde hinzufügen</label><input id="rg-name" className="input" value={neueGemeinde.name} onChange={(e) => setNeueGemeinde({ ...neueGemeinde, name: e.target.value })} placeholder="Name wie im Amtsblatt" /></div>
              <div className="field"><label htmlFor="rg-k">Kanton</label><select id="rg-k" className="select" value={neueGemeinde.kanton} onChange={(e) => setNeueGemeinde({ ...neueGemeinde, kanton: e.target.value })}><option>ZH</option><option>SZ</option><option>SG</option></select></div>
              <div className="field"><label htmlFor="rg-bfs">BFS-Nr. (optional)</label><input id="rg-bfs" className="input" inputMode="numeric" value={neueGemeinde.bfs} onChange={(e) => setNeueGemeinde({ ...neueGemeinde, bfs: e.target.value.replace(/\D/g, '') })} /></div>
              <button type="button" className="btn" onClick={gemeindeNeu}>Hinzufügen</button>
            </div>
          ) : null}
          <p className="xs muted" style={{ marginTop: 14 }}>«täglich» = Neubau-Frühwarnung: geplante Mehrfamilienbauten werden ab dem Baugesuch täglich gesucht (Bauherren-Projektseiten, Websuche, Domain-Radar). Zahl rechts: relevante Baugesuche (Fokus und Prüfen) der letzten 12 Monate. Neue Gemeinden werden ab dem nächsten täglichen Abruf berücksichtigt (rückwirkend 3 Tage).</p>
        </section>
      ) : null}

      {modal !== null ? <ProjektModal start={modal.start} gemeinden={gemeinden} onClose={() => setModal(null)} onSaved={nachSpeichern} /> : null}
    </>
  );
}
