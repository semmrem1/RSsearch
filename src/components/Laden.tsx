/** Platzhalter beim Laden: hält den Platz der späteren Zeilen frei, damit nichts springt. */
export default function Laden({ zeilen = 6 }: { zeilen?: number }) {
  return (
    <div className="laden" role="status" aria-busy="true">
      <span className="sr-only">Lade …</span>
      {Array.from({ length: zeilen }, (_, i) => (
        <div key={i} className="laden-zeile" aria-hidden="true"><i className="laden-bild" /><span><i /><i /></span></div>
      ))}
    </div>
  );
}
