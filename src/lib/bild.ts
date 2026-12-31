import { supabase } from './supabase';
import { luftbildUrl } from './geo';
import type { Neubauprojekt, Objekt } from './types';

export type BildObjekt = Pick<Objekt, 'id' | 'bild_pfad' | 'bild_url' | 'lat' | 'lng'> & { geo_genauigkeit: string | null; ortsbild?: boolean };

/**
 * Bild eines Neubauprojekts: eigenes Bild (Website oder hochgeladen), sonst Bild eines verknüpften Inserats, sonst Luftbild der Adresse, ohne genaue Adresse Luftbild des Orts.
 */
export function projektBild(p: Neubauprojekt, inserate: { bild_pfad?: string | null; bild_url?: string | null }[]): BildObjekt {
  const eigen = p.bild_pfad !== undefined && p.bild_pfad !== null;
  const ins = eigen ? undefined : inserate.find((o) => o.bild_pfad);
  return {
    id: p.id, bild_pfad: eigen ? (p.bild_pfad as string) : ins !== undefined && ins.bild_pfad ? ins.bild_pfad : null, bild_url: p.bild_url,
    lat: p.lat !== undefined ? p.lat : null, lng: p.lng !== undefined ? p.lng : null, geo_genauigkeit: p.geo_genauigkeit !== undefined ? p.geo_genauigkeit : null,
    ortsbild: true,
  };
}

export interface Kandidat { src: string; art: 'foto' | 'luftbild' | 'ortsbild' }

export function bildKandidaten(o: BildObjekt): Kandidat[] {
  const k: Kandidat[] = [];
  if (o.bild_pfad) {
    k.push({ src: supabase.storage.from('objektbilder').getPublicUrl(o.bild_pfad).data.publicUrl, art: 'foto' });
  }
  if (o.bild_url) { k.push({ src: o.bild_url, art: 'foto' }); }
  if (o.lat !== null && o.lng !== null && o.geo_genauigkeit !== null && o.geo_genauigkeit !== 'ort') {
    k.push({ src: luftbildUrl(o.lat, o.lng), art: 'luftbild' });
  }
  if (o.ortsbild === true && o.lat !== null && o.lng !== null && o.geo_genauigkeit === 'ort') {
    k.push({ src: luftbildUrl(o.lat, o.lng, 15), art: 'ortsbild' });
  }
  return k;
}
