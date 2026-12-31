import type { AngebotWahl } from '../hooks/useObjekte';

const WAHL: { code: AngebotWahl; name: string }[] = [{ code: 'alle', name: 'Kauf und Miete' }, { code: 'kauf', name: 'Kauf' }, { code: 'miete', name: 'Miete' }];

/** Umschalter Kauf und Miete, Kauf, Miete. Standard ist immer beides, die Wahl wird bewusst nicht gemerkt. */
export default function AngebotSchalter({ wert, onChange, ohneAlle }: { wert: AngebotWahl; onChange: (w: AngebotWahl) => void; ohneAlle?: boolean }) {
  return (
    <div className="seg" role="group" aria-label="Kauf oder Miete">
      {WAHL.filter((w) => !ohneAlle || w.code !== 'alle').map((w) => <button key={w.code} type="button" aria-pressed={wert === w.code} onClick={() => onChange(w.code)}>{w.name}</button>)}
    </div>
  );
}
