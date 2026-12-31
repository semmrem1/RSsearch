export type MarktStatus = 'aktiv' | 'reserviert' | 'verkauft' | 'offline' | 'unbekannt';
export type ObjektTyp = 'wohnung' | 'haus' | 'andere';
/** Kauf- oder Mietobjekt. Bei 'miete' ist preis_chf die Bruttomiete pro Monat. */
export type Angebot = 'kauf' | 'miete';

export type Rolle = 'mitglied' | 'leser';

export interface Profile {
  id: string;
  name: string;
  kuerzel: string;
  farbe: string;
  rolle: Rolle;
  arbeitsort?: string | null;
  arbeitsort_lat?: number | null;
  arbeitsort_lng?: number | null;
  arbeitsort_station?: string | null;
  nettolohn_100_monat?: number | null;
  pensum_pct?: number | null;
  saeule3a?: number | null;
}

export interface Haushalt {
  id: number;
  eigenkapital: number | null;
  einkommen_jahr: number | null;
  zins_kalk: number;
  nebenkosten_pct: number;
  amortisation_jahre: number;
  belehnung_max: number;
  tragbarkeit_max: number;
  zins_effektiv: number;
  weitere_einkuenfte_monat: number;
  kaufnebenkosten_pct: number;
  ek_erweitert: number; // z.B. Darlehen Götti, standardmässig als Eigenkapital eingesetzt
  kinder: number; // für die Steuerschätzung (gemeinsame Veranlagung)
  unterhalt_effektiv_pct: number; // realer Unterhalt in % des Preises (Effektiv-Sicht und Budget); nebenkosten_pct bleibt für die Bank-Sicht
}

export interface BudgetPosten { id: string; name: string; betrag_monat: number; kategorie: 'fix' | 'variabel' | 'sparen'; sort: number }
export interface ObjektBudgetDaten {
  pensum?: Record<string, number>;
  posten?: Record<string, number>;
  extra?: { name: string; betrag: number }[];
  zins_effektiv?: number;
  /** Unterhalt effektiv in % des Preises für dieses Objekt (fehlt = haushalt.unterhalt_effektiv_pct) */
  unterhalt_effektiv?: number;
  weitere_einkuenfte?: number;
  /** Eigenkapital-Bausteine für dieses Objekt (fehlt = Standard aus Haushalt und Profilen) */
  ek?: { basis?: number; erweitert?: number; saeule3a?: Record<string, number> };
}

export interface Gemeinde {
  name: string;
  kanton: string;
  steuerfuss: number | null;
  steuerfuss_jahr: number | null;
  steuerfuss_hinweis: string | null;
  steuer_index: number | null;
  steuer_index_hinweis: string | null;
  steuer_beispiel_chf: number | null;
  steuer_beispiel_hinweis: string | null;
  quelle_url: string | null;
  steuerfuss_kanton?: number | null;
  steuerfuss_bezirk?: number | null;
}

export interface KriteriumGewicht { user_id: string; kriterium: string; gewicht: number }

/** Automatischer Score 0..100 (objekte.score_auto_detail, gerechnet in der DB) */
export interface ScoreFaktor { name: string; punkte: number; max: number; text: string }
/** Baucheck einer unbebauten Parzelle: Beispielhaus und Baubereich (GeoJSON, WGS84) */
export interface BaucheckHaus { breite: number | null; tiefe: number | null; max_geschoss: number; baubereich: number; klein: number; gross: number; belegt: boolean; grenzfall: boolean; form: GeoJSON.Geometry | null; bereich: GeoJSON.Geometry | null }
export interface ScoreDetail { haus?: BaucheckHaus; score: number | null; punkte_roh?: number; max?: number; faktoren: ScoreFaktor[]; hinweise: string[]; steuer?: Record<string, number | string> | null; fazit?: string; stand: string; manuell?: boolean; score_berechnet?: number | null; manuell_grund?: string | null }

export interface Kriterium { code: string; name: string; beschreibung: string | null; sort: number }
export interface KriterienBewertung { objekt_id: string; user_id: string; kriterium: string; wert: number }
export interface ObjektBildRow { id: string; objekt_id: string; quelle_url: string; pfad: string | null; sort: number; fehler: string | null }
export interface ExposeExtrakt { dokument_id: string; objekt_id: string; daten: Record<string, unknown>; zusammenfassung: string | null; modell: string | null; erstellt_am: string }
export interface Pendelzeit { minuten: number; umstiege: number | null; von: string | null; nach: string | null }

export interface Stufe {
  code: string;
  name: string;
  phase: number;
  phase_name: string;
  sort: number;
  terminal: boolean;
  hinweis: string | null;
}

export interface Quelle {
  id: string;
  makler: string;
  externe_id: string | null;
  url: string | null;
  url_direkt?: boolean;
  offline_seit?: string | null;
  spiegel_von?: string | null;
  status: MarktStatus;
  preis_chf: number | null;
  kontakt?: string | null;
  erstmals_gesehen?: string;
  zuletzt_gesehen?: string;
}

export interface BewertungKurz {
  sterne: number;
  favorit: boolean;
  uninteressant: boolean;
}

export interface Objekt {
  id: string;
  titel: string | null;
  ort: string;
  plz: string | null;
  kanton: string | null;
  adresse: string | null;
  typ: ObjektTyp;
  zimmer: number | null;
  flaeche_m2: number | null;
  grundstueck_m2: number | null;
  baujahr: number | null;
  preis_chf: number | null;
  markt_status: MarktStatus;
  stufe_code: string;
  stufe_geaendert_am: string;
  erstmals_gesehen: string;
  zuletzt_gesehen: string;
  notizen: string | null;
  lage_hinweis: string | null;
  lat: number | null;
  lng: number | null;
  geo_genauigkeit: 'adresse' | 'ort' | 'manuell' | null;
  geo_suchtext: string | null;
  bild_url: string | null;
  bild_pfad: string | null;
  bild_fehler: string | null;
  offline_seit: string | null;
  zusammengefuehrt_in?: string | null;
  heizung?: string | null;
  score_auto?: number | null;
  score_auto_detail?: ScoreDetail | null;
  score_manuell?: number | null;
  score_manuell_grund?: string | null;
  score_manuell_von?: string | null;
  score_manuell_am?: string | null;
  /** fehlt bei alten Cache-Daten: dann Kauf */
  angebot?: Angebot;
  /** Mietobjekte: Bezugstermin laut Inserat */
  verfuegbar_ab?: string | null;
  /** Mietobjekte: Nebenkosten pro Monat (in preis_chf enthalten) */
  nebenkosten_chf?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ObjektUebersicht extends Objekt {
  stufe_name: string;
  stufe_phase: number;
  stufe_phase_name: string;
  stufe_sort: number;
  stufe_terminal: boolean;
  quellen: Quelle[];
  bewertungen: Record<string, BewertungKurz>;
  preis_vorher_chf: number | null;
  preis_geaendert_am: string | null;
  kriterien_scores: Record<string, number>;
  score_gesamt: number | null;
  pendelzeiten: Record<string, Pendelzeit>;
  bilder_anzahl: number;
  letzte_aktivitaet_am: string | null;
  letzte_aktivitaet_user: string | null;
  mein_besuch_am: string | null;
  gemeinde: string | null;
  gemeinde_kanton: string | null;
  steuerfuss: number | null;
  steuerfuss_jahr: number | null;
  steuer_index: number | null;
  steuer_beispiel_chf: number | null;
  tage_am_markt: number;
  steuerfuss_kanton: number | null;
  steuerfuss_bezirk: number | null;
  heizung: string | null;
  score_auto: number | null;
  score_auto_detail: ScoreDetail | null;
  score_auto_am: string | null;
}

export interface Snapshot {
  id: number;
  objekt_id: string;
  quelle_id: string | null;
  datum: string;
  typ: 'erfasst' | 'preis' | 'status' | 'flaeche' | 'zimmer' | 'bestaetigt' | 'neue_quelle' | 'dublette' | 'sonstiges';
  alt: string | null;
  neu: string | null;
  kommentar: string | null;
}

export type AktivitaetTyp = 'notiz' | 'mail' | 'telefon' | 'besichtigung' | 'termin' | 'stufe' | 'system' | 'dokument';

export interface Aktivitaet {
  id: number;
  objekt_id: string;
  user_id: string | null;
  typ: AktivitaetTyp;
  titel: string;
  text: string | null;
  datum: string;
  faellig_am: string | null;
  erledigt: boolean;
}

export interface Bewertung extends BewertungKurz {
  objekt_id: string;
  user_id: string;
  kommentar: string | null;
  tags: string[];
  updated_at: string;
}

export interface Dokument {
  id: string;
  objekt_id: string;
  user_id: string | null;
  name: string;
  storage_path: string;
  groesse_bytes: number | null;
  mime: string | null;
  kategorie: string | null;
  created_at: string;
}

export interface Standortfaktor {
  id: number;
  objekt_id: string;
  titel: string;
  text: string | null;
  bewertung: 'positiv' | 'neutral' | 'negativ';
  quelle_url: string | null;
  stand: string;
}

export interface LaufProtokoll {
  id: number;
  gestartet_am: string;
  beendet_am: string | null;
  makler: string;
  geprueft: boolean;
  anzahl_inserate: number | null;
  neue: number;
  geaendert: number;
  fehler: string | null;
}

// ---------- Neubau-Radar ----------
export type BaugesuchRelevanz = 'hoch' | 'mittel' | 'tief';
export type BaugesuchStatus = 'neu' | 'gesichtet' | 'beobachten' | 'irrelevant';
export interface Baugesuch {
  id: string;
  quelle: string;
  externe_id: string;
  publ_nr: string | null;
  publiziert_am: string | null;
  frist_bis: string | null;
  gemeinde: string | null;
  kanton: string | null;
  ortsteil: string | null;
  adresse: string | null;
  beschreibung: string | null;
  bauherr: string | null;
  projektverfasser: string | null;
  url: string | null;
  relevanz: BaugesuchRelevanz;
  wohnungen: number | null;
  status: BaugesuchStatus;
  notiz: string | null;
  neubauprojekt_id: string | null;
  erfasst_am: string;
  aktualisiert_am?: string | null;
  kategorie: BaugesuchKategorie | null;
  bauherr_typ: BauherrTyp | null;
  vermarktung: BaugesuchVermarktung | null;
  einstufung: BaugesuchEinstufung | null;
  begruendung: string | null;
  klassifiziert_von: 'regel' | 'claude' | 'manuell' | null;
  klassifiziert_am: string | null;
}
export type BaugesuchKategorie = 'mfh' | 'reihen' | 'mehrere_efh' | 'efh' | 'ueberbauung' | 'umbau' | 'nebenbau' | 'nicht_wohnen';
export type BauherrTyp = 'entwickler' | 'architekt' | 'privat' | 'oeffentlich' | 'gemeinnuetzig' | 'firma' | 'unbekannt';
export type BaugesuchVermarktung = 'verkauf' | 'offen' | 'miete' | 'eigenbedarf';
export type BaugesuchEinstufung = 'fokus' | 'pruefen' | 'irrelevant';

export type NeubauPhase = 'geplant' | 'vormerkung' | 'verkauf' | 'ausverkauft' | 'miete' | 'uninteressant';
export interface Neubauprojekt {
  id: string;
  name: string;
  gemeinde: string | null;
  kanton: string | null;
  adresse: string | null;
  phase: NeubauPhase;
  typ: string | null;
  einheiten: number | null;
  zimmer_von: number | null;
  zimmer_bis: number | null;
  flaeche_von: number | null;
  flaeche_bis: number | null;
  preis_ab: number | null;
  preis_bis: number | null;
  bezug: string | null;
  bauherr: string | null;
  vermarkter: string | null;
  kontakt: string | null;
  website: string | null;
  quelle_url: string | null;
  bild_url: string | null;
  interessent_seit: string | null;
  notiz: string | null;
  zuletzt_geprueft: string | null;
  erfasst_am: string;
  aktualisiert_am: string;
  /** Einschätzung von Claude «Passt zu uns» (0 bis 100), siehe Migration 20261028_radar_score_bewertung.sql */
  claude_score?: number | null;
  claude_score_detail?: ScoreDetail | null;
  claude_score_am?: string | null;
  claude_lage?: number | null;
  claude_fazit?: string | null;
  /** Karte und GWR-Überwachung, siehe Migration 20261101_radar_karte_gwr.sql */
  lat?: number | null;
  lng?: number | null;
  geo_genauigkeit?: 'gwr' | 'adresse' | 'ort' | 'manuell' | null;
  /** GWR-Gebäudestatus des Neubaus: 1001 projektiert, 1002 bewilligt, 1003 im Bau, 1004 fertig */
  gwr_status?: number | null;
  gwr_status_seit?: string | null;
  gwr_egid?: number | null;
  gwr_wohnungen?: number | null;
  gwr_geprueft_am?: string | null;
  kontakt_sinnvoll_seit?: string | null;
  kontakt_grund?: string | null;
  kontaktiert_am?: string | null;
  /** Gemeinsame Merkhilfe von Remo und Pascale, z.B. «Seeblick, nah Bahnhof» */
  kurznotiz?: string | null;
  kurznotiz_von?: string | null;
  kurznotiz_am?: string | null;
  /** Neubau-Frühwarnung, siehe Migration 20261126_neubau_fruehwarnung.sql */
  vermarktung_prognose?: string | null;
  pruefrhythmus?: 'taeglich' | 'woechentlich' | null;
  bauherr_projekte_url?: string | null;
  fruehwarnung_geprueft_am?: string | null;
  mail_entwurf_am?: string | null;
  /** Projektbild im Bucket objektbilder, siehe Migration 20261231_projekt_bilder.sql */
  bild_pfad?: string | null;
  bild_fehler?: string | null;
}
/** Sterne und Merken pro Person auf einem Neubauprojekt (0 = keine Bewertung, gemerkt false = nicht gemerkt) */
export interface NeubauBewertung { neubauprojekt_id: string; user_id: string; sterne: number; aktualisiert_am: string; gemerkt?: boolean; gemerkt_am?: string | null }
export interface NeubauEreignis { id: number; neubauprojekt_id: string; datum: string; typ: string; alt: string | null; neu: string | null; user_id: string | null }
export interface RadarGemeinde { name: string; kanton: string; bfs_nr: number | null; aktiv: boolean; hinweis: string | null; fruehwarnung?: boolean; domain_stichworte?: string[] | null }
/** Domain-Radar: neue .ch-Domain mit Ortsnamen aus den Zertifikatslogs */
export interface DomainFund {
  id: string; domain: string; stichwort: string | null; gemeinde: string | null; zertifikat_ab: string | null; erstmals_gesehen: string;
  quelle: string; status: 'neu' | 'neubau' | 'irrelevant'; neubauprojekt_id: string | null; notiz: string | null; geprueft_am: string | null;
}

// ---------- Parzellen-Radar (Migration 20261215_parzellen.sql) ----------
export type ParzellenTyp = 'unbebaut' | 'abbruch' | 'abparzellierung';
export type ParzellenStatus = 'neu' | 'pruefen' | 'eigentuemer' | 'brief' | 'antwort' | 'besichtigung' | 'verhandlung' | 'gekauft' | 'absage' | 'uninteressant';
export interface ParzellenGebaeude { egid: string | null; flaeche: number; baujahr: number | null; periode: number | null; wohnungen: number | null; klasse: number | null; kategorie: number | null; geschosse: number | null; adresse: string | null }
export interface Parzelle {
  id: string;
  egrid: string;
  typ: ParzellenTyp;
  bfs: number;
  gemeinde: string;
  ortschaft: string | null;
  plz: number | null;
  nummer: string | null;
  adresse: string | null;
  /** Strassen mit Gebäudeadressen bis 30 m um die Parzelle, nach Abstand sortiert */
  strassen: string[] | null;
  flaeche: number | null;
  teilflaeche: number | null;
  zone: string | null;
  zone_bez: string | null;
  az: number | null;
  bmz: number | null;
  geschosse: number | null;
  ueberbauung: string | null;
  gebaeude: ParzellenGebaeude[];
  lat: number | null;
  lng: number | null;
  umriss: { type: string; coordinates: unknown } | null;
  landwert: number | null;
  m2_preis: number | null;
  budget: 'im_budget' | 'knapp' | 'darueber' | null;
  score: number | null;
  score_detail: ScoreDetail | null;
  status: ParzellenStatus;
  aktiv: boolean;
  kurznotiz: string | null;
  kurznotiz_von: string | null;
  kurznotiz_am: string | null;
  kontakt_am: string | null;
  nachfassen_am: string | null;
  gefunden_am: string;
  zuletzt_gesehen_am: string;
  aktualisiert_am: string;
}
export interface ParzellenBewertung { parzelle_id: string; user_id: string; sterne: number; gemerkt: boolean; aktualisiert_am: string }
export interface ParzellenEigentuemer { parzelle_id: string; name: string | null; adresse: string | null; abgefragt_am: string | null; quelle: string | null; aktualisiert_von: string | null; aktualisiert_am: string }
export interface ParzellenVerlauf { id: number; parzelle_id: string; art: string; text: string | null; user_id: string | null; am: string }
