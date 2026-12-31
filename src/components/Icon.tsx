import type { CSSProperties } from 'react';

/** Einheitlicher Icon-Satz: 24er-Raster, Kontur 1.75, Farbe aus currentColor. */
const PFADE = {
  uebersicht: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  pipeline: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
  haus: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  miete: 'M14.5 9.5a5 5 0 1 0-4.6 5l1.6-1.5H14v-2.5zM6.7 9.5h.01M14 11l7 7v3h-4v-2h-2v-2h-2l-1.5-1.5',
  karte: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  radar: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l7-7',
  projekte: 'M4 20h16M6 20V5h8v15M14 10h4v10M9 9h2M9 13h2M9 17h2',
  parzellen: 'M4 5l7-1 9 3-1 12-8 1-7-3zM11 4l0 16M4.5 12l15-1',
  steuern: 'M19 5L5 19M7 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  bauland: 'M3 20h18M6 20V9M6 9l12-4M18 5v5M18 10a2 2 0 1 1-2 2M3 9h6M6 9V5',
  dokumente: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5',
  einstellungen: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  mehr: 'M4 7h16M4 12h16M4 17h16',
  lauf: 'M3 12h4l3-8 4 16 3-8h4',
  abmelden: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3',
  leiste: 'M4 4h16v16H4zM9 4v16M15 9l-2 3 2 3',
  hell: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  dunkel: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  system: 'M3 5h18v11H3zM9 20h6M12 16v4',
  zug: 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4',
  nachricht: 'M4 5h16v11H10l-5 4v-4H4z',
  neu: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  preis: 'M4 7l6 6 4-4 6 6M20 10v5h-5',
  plus: 'M12 5v14M5 12h14',
  schliessen: 'M6 6l12 12M18 6L6 18',
} as const;
export type IconName = keyof typeof PFADE;

export default function Icon({ name, size = 20, style }: { name: IconName; size?: number; style?: CSSProperties }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      <path d={PFADE[name]} />
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <rect width="26" height="26" rx="7" fill="#0F766E" />
      <path d="M7 18.5V11l6-4.5 6 4.5v7.5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M11 18.5v-4h4v4" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
