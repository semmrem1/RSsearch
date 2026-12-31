import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { budget, ueberschussFarbe } from '../lib/budget';
import { chf } from '../lib/format';
import type { Gemeinde, ObjektBudgetDaten } from '../lib/types';
import type { SteuerSchaetzung } from '../lib/steuern';
import HoverPop from './HoverPop';

/** Erklärung der groben Steuerschätzung beim Überfahren. */
function SteuerInfo({ s }: { s: SteuerSchaetzung }) {
  const inhalt = (
    <>
      <div className="ampel-pop-kopf"><strong>Steuern geschätzt: CHF {chf(s.total)} pro Jahr</strong><span className="xs muted" style={{ marginLeft: 'auto' }}>{s.gemeinde} {s.kanton}</span></div>
      <table className="fin-tabelle" style={{ marginTop: 6 }}>
        <tbody>
          <tr><td>Einkommen <span className="xs muted">Nettolöhne nach Pensum + weitere Einkünfte, {s.personen} erwerbstätig, {s.kinder} Kinder</span></td><td className="r">{chf(s.einkommen)}</td></tr>
          <tr><td>Steuerbar Kanton <span className="xs muted">nach Pauschalabzügen (Berufskosten, 3a, Versicherungen, Kinder, Zweiverdiener)</span></td><td className="r">{chf(s.steuerbarKanton)}</td></tr>
          <tr><td>Einfache Steuer {s.kanton} <span className="xs muted">Verheiratetentarif 2026</span></td><td className="r">{chf(s.einfacheSteuer)}</td></tr>
          <tr><td>× Steuerfuss gesamt <span className="xs muted">Kanton + Bezirk + Gemeinde, ohne Kirche</span></td><td className="r">{s.steuerfussGesamt} %</td></tr>
          <tr className="fin-summe"><td>Kanton und Gemeinde</td><td className="r">{chf(s.kantonGemeinde)}</td></tr>
          <tr><td>Direkte Bundessteuer <span className="xs muted">auf {chf(s.steuerbarBund)} steuerbar, abzüglich 263 pro Kind</span></td><td className="r">{chf(s.bund)}</td></tr>
          <tr className="fin-summe"><td>Total pro Jahr / pro Monat</td><td className="r">{chf(s.total)} / {chf(s.monat)}</td></tr>
        </tbody>
      </table>
      <div className="xs muted ampel-pop-fuss">Grobe Schätzung ohne Eigenmietwert, Schuldzinsen, Unterhalt, Vermögenssteuer und Kirchensteuer. Kinder und Nettolöhne unter Einstellungen. Betrag hier pro Objekt überschreibbar.</div>
    </>
  );
  return <HoverPop inhalt={inhalt} label="Steuerschätzung anzeigen" className="xs" style={{ color: 'var(--accent)', fontWeight: 600, cursor: 'help' }} breite={520}>geschätzt für {s.gemeinde} ⓘ</HoverPop>;
}

function Betrag({ wert, onChange, breit, aria }: { wert: number; onChange: (v: number) => void; breit?: boolean; aria: string }) {
  const [text, setText] = useState(String(wert));
  useEffect(() => { setText(String(wert)); }, [wert]);
  return (
    <input
      className="input budget-input" inputMode="numeric" aria-label={aria} value={text}
      style={breit ? { width: 110 } : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const v = Number(text.replace(/[^0-9.-]/g, '')); if (!isNaN(v) && v !== wert) { onChange(Math.round(v)); } else { setText(String(wert)); } }}
      onKeyDown={(e) => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); } }}
    />
  );
}

/** Monatsbudget pro Objekt: Standardwerte aus den Einstellungen, Überschreibungen in objekt_budget. */
export default function BudgetKarte({ preis, daten, speichern, gemeinde, miete = false }: { miete?: boolean; preis: number | null; daten: ObjektBudgetDaten | null; speichern: (d: ObjektBudgetDaten) => void; gemeinde: Gemeinde | null }) {
  const { haushalt, profiles, budgetPosten, leser } = useApp();
  const [extraName, setExtraName] = useState('');
  const [extraBetrag, setExtraBetrag] = useState('');

  if (daten === null) { return <div className="small muted">Lade Budget …</div>; }
  const gs = gemeinde !== null ? { name: gemeinde.name, kanton: gemeinde.kanton, steuerfuss: gemeinde.steuerfuss, steuerfuss_kanton: gemeinde.steuerfuss_kanton !== undefined ? gemeinde.steuerfuss_kanton : null, steuerfuss_bezirk: gemeinde.steuerfuss_bezirk !== undefined ? gemeinde.steuerfuss_bezirk : null } : null;
  const b = budget(preis, haushalt, profiles, budgetPosten, daten, gs, miete);
  const ov = daten;
  const istStandard = Object.keys(ov).length === 0;
  const steuerText = gemeinde !== null && gemeinde.steuerfuss !== null ? 'Steuerfuss ' + gemeinde.name + ' ' + gemeinde.steuerfuss + ' %' + (gemeinde.steuerfuss_jahr ? ' (' + gemeinde.steuerfuss_jahr + ')' : '') : null;
  const steuerPosten = b.ausgaben.some((z) => /steuer/i.test(z.name));

  const setPensum = (userId: string, v: number) => {
    const pensum = { ...(ov.pensum || {}) };
    const p = b.personen.find((x) => x.id === userId);
    if (p !== undefined && v === p.standardPensum) { delete pensum[userId]; } else { pensum[userId] = v; }
    const neu: ObjektBudgetDaten = { ...ov, pensum };
    if (Object.keys(pensum).length === 0) { delete neu.pensum; }
    speichern(neu);
  };
  const setPosten = (id: string, v: number) => {
    const posten = { ...(ov.posten || {}) };
    const z = b.ausgaben.find((x) => x.id === id);
    if (z !== undefined && v === z.standard) { delete posten[id]; } else { posten[id] = v; }
    const neu: ObjektBudgetDaten = { ...ov, posten };
    if (Object.keys(posten).length === 0) { delete neu.posten; }
    speichern(neu);
  };
  const setExtra = (i: number, betrag: number | null) => {
    const extra = (ov.extra || []).slice();
    if (betrag === null) { extra.splice(i, 1); } else { extra[i] = { ...extra[i], betrag }; }
    const neu: ObjektBudgetDaten = { ...ov, extra };
    if (extra.length === 0) { delete neu.extra; }
    speichern(neu);
  };
  const extraHinzu = () => {
    const betrag = Number(extraBetrag.replace(/[^0-9.-]/g, ''));
    if (extraName.trim() === '' || isNaN(betrag)) { return; }
    speichern({ ...ov, extra: [...(ov.extra || []), { name: extraName.trim(), betrag: Math.round(betrag) }] });
    setExtraName(''); setExtraBetrag('');
  };

  return (
    <div className="budget">
      {!b.vollstaendig ? (
        <div className="notice" style={{ marginBottom: 12 }}>{leser ? 'Nettolohn und Pensum sind noch nicht hinterlegt.' : <>Nettolohn und Pensum unter <Link to="/einstellungen">Einstellungen › Budget</Link> hinterlegen, dann rechnet die Tabelle mit euren Zahlen. Ausgaben kannst du hier trotzdem schon erfassen.</>}</div>
      ) : null}

      <div className="budget-block">
        <div className="budget-kopf"><span>Einkommen pro Monat</span><span className="tnum">CHF {chf(b.einkommen)}</span></div>
        {b.personen.map((p) => (
          <div key={p.id} className="budget-zeile">
            <span><span style={{ color: p.farbe, fontWeight: 600 }}>{p.name}</span> <span className="xs muted">netto {chf(p.nettolohn100)} bei 100 %</span></span>
            <span className="budget-pensum">
              {leser ? <span className="tnum">{p.pensum} %</span> : (
                <>
                  <Betrag wert={p.pensum} onChange={(v) => setPensum(p.id, Math.max(0, Math.min(100, v)))} aria={'Pensum ' + p.name} />
                  <span className="xs muted">%</span>
                  {p.pensum !== p.standardPensum ? <button type="button" className="linkbtn xs" onClick={() => setPensum(p.id, p.standardPensum)} title="Zurück auf Standard">↺</button> : null}
                </>
              )}
            </span>
            <span className="tnum">{chf(p.betrag)}</span>
          </div>
        ))}
        {b.weitereEinkuenfte !== 0 ? <div className="budget-zeile"><span>Weitere Einkünfte</span><span /><span className="tnum">{chf(b.weitereEinkuenfte)}</span></div> : null}
      </div>

      <div className="budget-block">
        <div className="budget-kopf"><span>Wohnkosten dieses Objekts</span><span className="tnum">− CHF {chf(b.wohnen.total)}</span></div>
        {miete ? <div className="budget-zeile"><span>Bruttomiete <span className="xs muted">inkl. Nebenkosten</span></span><span /><span className="tnum">{chf(b.wohnen.miete)}</span></div> : (
          <>
            <div className="budget-zeile"><span>Hypozins {b.zinsEffektiv} % effektiv <span className="xs muted">auf CHF {chf(b.hypothek)} (Eigenkapital {chf(b.ek.total)}){leser ? '' : ' · Zins und Eigenkapital bei «Finanzierung» anpassbar'}</span></span><span /><span className="tnum">{chf(b.wohnen.zins)}</span></div>
            <div className="budget-zeile"><span>Nebenkosten, Unterhalt <span className="xs muted">{b.unterhaltPct} % vom Preis (effektiv)</span></span><span /><span className="tnum">{chf(b.wohnen.nebenkosten)}</span></div>
            <div className="budget-zeile"><span>Amortisation 2. Hypothek <span className="xs muted">auf 2/3 Belehnung in {haushalt.amortisation_jahre} Jahren</span></span><span /><span className="tnum">{chf(b.wohnen.amortisation)}</span></div>
          </>
        )}
      </div>

      <div className="budget-block">
        <div className="budget-kopf"><span>Ausgaben</span><span className="tnum">− CHF {chf(b.ausgabenTotal)}</span></div>
        {b.ausgaben.map((z, i) => (
          <div key={z.id} className="budget-zeile">
            <span>{z.name}{z.ueberschrieben && z.id.indexOf('extra-') !== 0 ? <span className="xs muted"> · {z.geschaetzt || (b.steuer !== null && /steuer/i.test(z.name)) ? 'Schätzung' : 'Standard'} {chf(z.standard)}</span> : null}{z.geschaetzt && b.steuer !== null ? <> · <SteuerInfo s={b.steuer} /></> : null}{steuerText !== null && /steuer/i.test(z.name) && b.steuer === null ? <span className="xs muted"> · {steuerText}, Betrag für diese Gemeinde hier anpassen</span> : null}</span>
            <span className="budget-pensum">
              {leser ? null : z.id.indexOf('extra-') === 0
                ? <button type="button" className="linkbtn xs" onClick={() => setExtra(Number(z.id.slice(6)), null)} title="Entfernen">✕</button>
                : (z.ueberschrieben ? <button type="button" className="linkbtn xs" onClick={() => setPosten(z.id, z.standard)} title={b.steuer !== null && /steuer/i.test(z.name) ? 'Zurück auf die Schätzung' : 'Zurück auf Standard'}>↺</button> : null)}
            </span>
            {leser ? <span className="tnum">{chf(z.betrag)}</span> : <Betrag wert={z.betrag} breit aria={z.name} onChange={(v) => (z.id.indexOf('extra-') === 0 ? setExtra(i - budgetPosten.length, v) : setPosten(z.id, v))} />}
          </div>
        ))}
        {!steuerPosten && steuerText !== null ? <div className="budget-zeile"><span className="xs muted">{steuerText}.{!leser ? ' Posten «Steuern» unter Einstellungen › Budget erfassen, dann lässt er sich hier pro Gemeinde anpassen.' : ''}</span><span /><span /></div> : null}
        {!leser ? <div className="budget-zeile budget-neu">
          <input className="input" placeholder="Weiterer Posten für dieses Objekt" aria-label="Posten" value={extraName} onChange={(e) => setExtraName(e.target.value)} />
          <span />
          <span style={{ display: 'flex', gap: 6 }}>
            <input className="input budget-input" style={{ width: 110 }} inputMode="numeric" placeholder="CHF" aria-label="Betrag" value={extraBetrag} onChange={(e) => setExtraBetrag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { extraHinzu(); } }} />
            <button type="button" className="btn sm" onClick={extraHinzu} disabled={extraName.trim() === '' || extraBetrag.trim() === ''}>+</button>
          </span>
        </div> : null}
      </div>

      <div className="budget-summe" style={{ color: ueberschussFarbe(b) }}>
        <span>{b.ueberschuss >= 0 ? 'Überschuss pro Monat' : 'Fehlbetrag pro Monat'}</span>
        <span className="tnum">{b.ueberschuss < 0 ? '−' : ''}CHF {chf(Math.abs(b.ueberschuss))}{b.sparquote !== null ? <span className="xs" style={{ fontWeight: 400, marginLeft: 8 }}>{(b.sparquote * 100).toFixed(0)} % vom Einkommen</span> : null}</span>
      </div>
      <div className="xs muted" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span>{istStandard ? 'Standardwerte aus den Einstellungen' : 'Für dieses Objekt angepasste Werte' + (leser ? '' : ' (per ↺ zurück)')}</span>
        {!leser ? <span style={{ display: 'flex', gap: 12 }}>
          {!istStandard ? <button type="button" className="linkbtn xs" onClick={() => speichern({})}>Alles auf Standard</button> : null}
          <Link to="/einstellungen">Standardwerte ändern</Link>
        </span> : null}
      </div>
    </div>
  );
}
