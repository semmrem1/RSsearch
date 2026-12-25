/** Farbschema: folgt dem Gerät oder ist fest hell bzw. dunkel. Gilt pro Gerät (localStorage). */
export type Thema = 'system' | 'hell' | 'dunkel';
const KEY = 'primmo.thema';

export function themaLesen(): Thema {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'hell' || v === 'dunkel' ? v : 'system';
  } catch { return 'system'; }
}

/** Setzt data-thema auf <html>. index.html macht dasselbe vor dem ersten Rendern, damit nichts aufblitzt. */
export function themaSetzen(t: Thema): void {
  try { window.localStorage.setItem(KEY, t); } catch { /* privat: gilt nur für diese Sitzung */ }
  document.documentElement.dataset.thema = t;
  leistenfarbe();
}

/** Farbe der Browser- bzw. Statusleiste an das aktive Schema anpassen */
export function leistenfarbe(): void {
  const t = document.documentElement.dataset.thema;
  const dunkel = t === 'dunkel' || (t !== 'hell' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta !== null) { meta.setAttribute('content', dunkel ? '#0B1214' : '#F3F6F6'); }
}

/** Personenfarbe für beide Schemas: im Dunkelmodus aufgehellt, damit Namen und Sterne lesbar bleiben. */
export function personenFarbe(farbe: string): string {
  if (!CSS.supports('color', 'light-dark(#000, color-mix(in oklab, #000 50%, #fff))')) { return farbe; }
  return 'light-dark(' + farbe + ', color-mix(in oklab, ' + farbe + ' 45%, #fff))';
}
