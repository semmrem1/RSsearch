/**
 * Erzeugt die Testdaten der iOS-App:
 *  - ios/PRimmo/Demo.json: erfundene Beispieldaten für UI-Tests und Screenshots (nur in Debug-Builds)
 *  - ios/PRimmoTests/Golden.json: Resultate der Web-Logik (ampel, budget, tragbarkeit, steuern), gegen die Swift geprüft wird
 * Aufruf nach jeder Änderung an src/lib/{ampel,budget,finanz,steuern}.ts: npx tsx scripts/ios/golden.mts
 */
import { writeFileSync } from 'node:fs';
import { ampel } from '../../src/lib/ampel';
import { budget } from '../../src/lib/budget';
import { eigenkapital, tragbarkeit, unterhaltEffektivPct } from '../../src/lib/finanz';
import { gemeindeAusZeile, steuerSchaetzung } from '../../src/lib/steuern';
import type { BudgetPosten, Haushalt, ObjektBudgetDaten, ObjektUebersicht, Profile } from '../../src/lib/types';

// Alles erfunden, keine echten Haushaltszahlen
const profile = [
  { id: 'p1', name: 'Anna Muster', kuerzel: 'AM', farbe: '#0F766E', rolle: 'mitglied', nettolohn_100_monat: 8200, pensum_pct: 80, saeule3a: 40000 },
  { id: 'p2', name: 'Ben Muster', kuerzel: 'BM', farbe: '#B0450B', rolle: 'mitglied', nettolohn_100_monat: 9100, pensum_pct: 90, saeule3a: 35000 },
] as Profile[];
const haushalt: Haushalt = { id: 1, eigenkapital: 420000, einkommen_jahr: 245000, zins_kalk: 5, nebenkosten_pct: 1, amortisation_jahre: 15, belehnung_max: 80, tragbarkeit_max: 33, zins_effektiv: 1.45, weitere_einkuenfte_monat: 430, kaufnebenkosten_pct: 1.5, ek_erweitert: 50000, kinder: 2, unterhalt_effektiv_pct: 0.6 };
const posten: BudgetPosten[] = [
  { id: 'k1', name: 'Krankenkasse', betrag_monat: 1150, kategorie: 'fix', sort: 1 },
  { id: 'k2', name: 'Steuern', betrag_monat: 1800, kategorie: 'fix', sort: 2 },
  { id: 'k3', name: 'Haushalt und Essen', betrag_monat: 1700, kategorie: 'variabel', sort: 3 },
  { id: 'k4', name: 'Kinderbetreuung', betrag_monat: 1200, kategorie: 'fix', sort: 4 },
  { id: 'k5', name: 'Mobilität', betrag_monat: 520, kategorie: 'variabel', sort: 5 },
];

const stufen = ([
  ['neu', 'Neu erfasst', 1, 'Entdecken', 'Vom täglichen Lauf eingespeist'], ['vorgemerkt', 'Vorgemerkt', 1, 'Entdecken', 'Mindestens eine Person interessiert'],
  ['doku_erhalten', 'Dokumentation erhalten', 2, 'Prüfen', 'Grundbuchauszug, Reglement, GEAK'], ['besichtigung_geplant', 'Besichtigung geplant', 3, 'Besichtigen', 'Termin fix'],
  ['besichtigt', 'Besichtigt', 3, 'Besichtigen', 'Beide bewerten getrennt'], ['angebot_abgegeben', 'Kaufangebot abgegeben', 4, 'Finanzierung & Angebot', 'Festpreis oder Gebot'],
  ['reservation', 'Reservation', 5, 'Abschluss', 'Reservationsvereinbarung und Anzahlung'], ['vom_markt', 'Vom Markt', 9, 'Ausgeschieden', 'Verkauft, reserviert oder offline'],
] as [string, string, number, string, string][]).map(([code, name, phase, phase_name, hinweis], i) => ({ code, name, phase, phase_name, sort: (i + 1) * 10, terminal: phase === 9, hinweis }));

const faktoren = (a: number, b: number, c: number, d: number) => ({
  score: null, hinweise: [], stand: '2026-12-20', faktoren: [
    { name: 'Tragbarkeit', punkte: a, max: 25, text: 'Bank-Sicht mit kalkulatorischem Zins' }, { name: 'Preis pro m²', punkte: b, max: 20, text: 'Verglichen mit der Gemeinde' },
    { name: 'Fläche und Zimmer', punkte: c, max: 20, text: 'Ab 4.5 Zimmer und 120 m²' }, { name: 'Pendeln', punkte: d, max: 15, text: 'ÖV zum Arbeitsort' },
  ],
});
const GEMEINDEN: Record<string, [string, number, number, number]> = { Uster: ['ZH', 109, 98, 0], Meilen: ['ZH', 79, 98, 0], 'Rapperswil-Jona': ['SG', 72, 105, 0], Wollerau: ['SZ', 55, 115, 15] };

let nr = 0;
function objekt(ort: string, x: Record<string, unknown>): ObjektUebersicht {
  nr++;
  const [kanton, fuss, fk, fb] = GEMEINDEN[ort];
  const s = stufen.find((y) => y.code === (x.stufe_code || 'neu'))!;
  return {
    id: 'o' + nr, titel: null, ort, plz: null, kanton, adresse: null, typ: 'wohnung', zimmer: 4.5, flaeche_m2: 125, grundstueck_m2: null, baujahr: 2004, preis_chf: 1450000, markt_status: 'aktiv',
    stufe_code: s.code, stufe_name: s.name, stufe_phase: s.phase, stufe_phase_name: s.phase_name, stufe_geaendert_am: '@-2T', erstmals_gesehen: '@-9', zuletzt_gesehen: '@0', notizen: null, lage_hinweis: null,
    lat: null, lng: null, geo_genauigkeit: 'adresse', bild_url: null, bild_pfad: null, offline_seit: null, zusammengefuehrt_in: null, heizung: 'Wärmepumpe', angebot: 'kauf', verfuegbar_ab: null, nebenkosten_chf: null,
    quellen: [{ id: 'q' + nr, makler: 'Beispiel Immobilien', externe_id: 'B-' + nr, url: 'https://example.com/inserat/' + nr, url_direkt: true, status: 'aktiv', preis_chf: null, kontakt: 'Frau Beispiel, 044 000 00 00', zuletzt_gesehen: '@0' }],
    bewertungen: {}, preis_vorher_chf: null, kriterien_scores: {}, score_gesamt: null, pendelzeiten: { p1: { minuten: 34, umstiege: 0, von: null, nach: 'Zürich HB' }, p2: { minuten: 41, umstiege: 1, von: null, nach: 'Winterthur' } },
    letzte_aktivitaet_am: null, letzte_aktivitaet_user: null, mein_besuch_am: '@-1T', gemeinde: ort, gemeinde_kanton: kanton, steuerfuss: fuss, steuerfuss_jahr: 2026, steuerfuss_kanton: fk, steuerfuss_bezirk: fb,
    tage_am_markt: 9, score_auto: 64, score_auto_detail: faktoren(16, 12, 15, 10), ...x,
  } as unknown as ObjektUebersicht;
}
const b = (sterne: number, favorit = false, uninteressant = false) => ({ sterne, favorit, uninteressant });
const objekte = [
  objekt('Uster', { adresse: 'Musterweg 4', preis_chf: 1390000, preis_vorher_chf: 1450000, flaeche_m2: 134, score_auto: 82, score_auto_detail: faktoren(22, 17, 18, 12), stufe_code: 'besichtigung_geplant', lat: 47.3479, lng: 8.7196, bewertungen: { p1: b(4, true), p2: b(4) }, kriterien_scores: { p1: 4.1, p2: 3.9 }, score_gesamt: 4, letzte_aktivitaet_am: '@0T', letzte_aktivitaet_user: 'p2' }),
  objekt('Meilen', { adresse: 'Beispielstrasse 21', typ: 'haus', zimmer: 5.5, flaeche_m2: 148, grundstueck_m2: 410, baujahr: 1987, preis_chf: 2380000, score_auto: 47, score_auto_detail: faktoren(4, 8, 19, 13), stufe_code: 'besichtigt', lat: 47.2705, lng: 8.6442, bewertungen: { p1: b(5, true), p2: b(2) }, kriterien_scores: { p1: 4.6, p2: 2.8 }, score_gesamt: 3.7, tage_am_markt: 41 }),
  objekt('Rapperswil-Jona', { adresse: 'Seeblick 8', preis_chf: 1280000, flaeche_m2: 122, baujahr: 2016, score_auto: 77, score_auto_detail: faktoren(24, 14, 13, 6), stufe_code: 'vorgemerkt', lat: 47.2298, lng: 8.8321, bewertungen: { p1: b(4) }, mein_besuch_am: null, erstmals_gesehen: '@0', tage_am_markt: 0 }),
  objekt('Wollerau', { adresse: 'Hangweg 3', zimmer: 5.5, flaeche_m2: 156, baujahr: 2011, preis_chf: 1990000, score_auto: 58, score_auto_detail: faktoren(9, 11, 19, 11), lat: 47.1945, lng: 8.7189 }),
  objekt('Uster', { titel: 'Attika im Park', zimmer: 4.5, flaeche_m2: 141, baujahr: 2024, preis_chf: 1690000, score_auto: 71, score_auto_detail: faktoren(14, 13, 17, 12), geo_genauigkeit: 'ort', lat: 47.351, lng: 8.721, bewertungen: { p1: b(3), p2: b(3) }, mein_besuch_am: null, erstmals_gesehen: '@0', tage_am_markt: 0 }),
  objekt('Meilen', { adresse: 'Dorfstrasse 12', preis_chf: null, score_auto: null, score_auto_detail: null, lat: 47.2731, lng: 8.6401 }),
  objekt('Uster', { adresse: 'Aabachweg 9', preis_chf: 1180000, flaeche_m2: 121, baujahr: 1979, markt_status: 'offline', offline_seit: '2026-12-18', stufe_code: 'vom_markt', lat: 47.3442, lng: 8.7233, score_auto: 33, score_auto_detail: faktoren(20, 6, 5, 2), bewertungen: { p2: b(1, false, true) }, kriterien_scores: { p2: 2.1 }, score_gesamt: 2.1 }),
  objekt('Rapperswil-Jona', { adresse: 'Rosenweg 5', preis_chf: 1150000, flaeche_m2: 120, markt_status: 'reserviert', score_auto: 69, lat: 47.2331, lng: 8.8274, bewertungen: { p1: b(4, true), p2: b(4, true) }, kriterien_scores: { p1: 3.8, p2: 3.6 }, score_gesamt: 3.7 }),
  objekt('Uster', { adresse: 'Mietgasse 2', angebot: 'miete', preis_chf: 3150, nebenkosten_chf: 280, verfuegbar_ab: '01.03.2027', score_auto: null, score_auto_detail: null, lat: 47.3491, lng: 8.7155 }),
];

const datenVarianten: (ObjektBudgetDaten | null)[] = [
  null,
  { zins_effektiv: 1.9, unterhalt_effektiv: 0.8, pensum: { p1: 60 }, posten: { k2: 2100 }, extra: [{ name: 'Garage', betrag: 140 }] },
  { ek: { basis: 300000, erweitert: 0, saeule3a: { p2: 0 } }, weitere_einkuenfte: 0 },
];
const haushalte: Haushalt[] = [haushalt, { ...haushalt, eigenkapital: null, einkommen_jahr: null }];

const faelle = objekte.filter((o) => o.angebot !== 'miete').flatMap((o) => haushalte.flatMap((h, hi) => datenVarianten.map((d, di) => {
  const t = tragbarkeit(o.preis_chf, h, d?.zins_effektiv ?? null, eigenkapital(h, profile, d).total, unterhaltEffektivPct(h, d));
  const bu = budget(o.preis_chf, h, profile, posten, d, gemeindeAusZeile(o));
  const a = ampel(o, h, profile, posten, d);
  return {
    objekt: o.id, haushalt: hi, daten: di, stufe: a.stufe, pruefungen: a.pruefungen,
    tragbarkeit: t === null ? null : { hypothek: t.hypothek, belehnung: t.belehnung, mittelbedarf: t.mittelbedarf, bank: t.bank.kosten, effektiv: t.effektiv.kosten, quote: t.bank.quote, stufe: t.bank.stufe },
    budget: { einkommen: bu.einkommen, wohnen: bu.wohnen.total, ausgaben: bu.ausgabenTotal, ueberschuss: bu.ueberschuss, steuer: bu.steuer === null ? null : bu.steuer.monat },
  };
})));
const steuern = Object.entries(GEMEINDEN).flatMap(([name, [kanton, steuerfuss, steuerfuss_kanton, steuerfuss_bezirk]]) =>
  [[42000], [96000, 0], [110000, 88000], [260000, 190000], [700000, 640000]].flatMap((netto) => [0, 3].map((kinder) => ({
    kanton, steuerfuss, steuerfuss_kanton, steuerfuss_bezirk, netto, kinder, total: steuerSchaetzung({ name, kanton, steuerfuss, steuerfuss_kanton, steuerfuss_bezirk }, netto, 5000, kinder)!.total,
  }))));

const score = faktoren(18, 15, 14, 9);
const parzelle = (id: string, x: object) => ({
  id, egrid: 'CH000000000000', typ: 'unbebaut', bfs: 198, gemeinde: 'Uster', ortschaft: null, nummer: '1234', adresse: 'bei Musterweg 12.1', strassen: ['Musterweg'], flaeche: 540, teilflaeche: null, zone: 'W2', az: 40, bmz: null,
  lat: 47.3512, lng: 8.7131, landwert: 890000, budget: 'im_budget', score: 78, status: 'neu', aktiv: true, kurznotiz: null, nachfassen_am: null, gefunden_am: '@-6', score_detail: score,
  umriss: { type: 'Polygon', coordinates: [[[8.7129, 47.3511], [8.7133, 47.3511], [8.7133, 47.3513], [8.7129, 47.3513], [8.7129, 47.3511]]] }, ...x,
});
const projekt = (id: string, name: string, x: object) => ({
  id, name, gemeinde: 'Uster', kanton: 'ZH', adresse: null, phase: 'verkauf', typ: 'Eigentumswohnungen', einheiten: 18, zimmer_von: 3.5, zimmer_bis: 5.5, flaeche_von: 98, flaeche_bis: 152, preis_ab: 1240000, preis_bis: 2050000, bezug: 'Herbst 2028',
  website: 'https://example.com', claude_score: 74, claude_score_detail: score, claude_fazit: 'Gute Lage, Grösse und Budget passen.', lat: 47.3466, lng: 8.7262, geo_genauigkeit: 'adresse', gwr_status: 1003, aktualisiert_am: '@-1T', ...x,
});
const demo = {
  profiles: profile, pipeline_stufen: stufen, haushalt: [haushalt], budget_posten: posten, v_objekte_uebersicht: objekte,
  snapshots: [
    { id: 1, objekt_id: 'o1', datum: '@0T', typ: 'preis', alt: '1450000', neu: '1390000', kommentar: null }, { id: 2, objekt_id: 'o3', datum: '@0T', typ: 'erfasst', alt: null, neu: '1280000', kommentar: null },
    { id: 3, objekt_id: 'o5', datum: '@0T', typ: 'erfasst', alt: null, neu: '1690000', kommentar: null }, { id: 4, objekt_id: 'o7', datum: '@-7T', typ: 'status', alt: 'aktiv', neu: 'offline', kommentar: null },
    { id: 5, objekt_id: 'o1', datum: '@-48T', typ: 'erfasst', alt: null, neu: '1450000', kommentar: null },
  ],
  aktivitaeten: [
    { id: 1, objekt_id: 'o1', user_id: 'p2', typ: 'besichtigung', titel: 'Besichtigung', text: 'Unterlagen und Fragenliste mitnehmen', datum: '@0T', faellig_am: '@3T', erledigt: false },
    { id: 2, objekt_id: 'o2', user_id: 'p1', typ: 'telefon', titel: 'Telefonat', text: 'Rückruf zum Erneuerungsfonds', datum: '@-1T', faellig_am: '@5T', erledigt: false },
  ],
  lauf_protokoll: [{ id: 1, gestartet_am: '@0T', makler: 'Beispiel Immobilien', geprueft: true, fehler: null }, { id: 2, gestartet_am: '@0T', makler: 'Muster Makler', geprueft: true, fehler: null }],
  kriterien: [{ code: 'lage', name: 'Lage', beschreibung: 'Quartier, Ruhe, Aussicht' }, { code: 'grundriss', name: 'Grundriss', beschreibung: 'Raumaufteilung und Licht' }, { code: 'aussen', name: 'Aussenraum', beschreibung: 'Garten, Balkon, Terrasse' }],
  kriterien_bewertungen: [{ objekt_id: 'o1', user_id: 'p1', kriterium: 'lage', wert: 4 }, { objekt_id: 'o1', user_id: 'p2', kriterium: 'lage', wert: 4 }],
  kriterien_gewichte: [{ user_id: 'p1', kriterium: 'lage', gewicht: 8 }],
  bewertungen: [{ objekt_id: 'o1', user_id: 'p1', sterne: 4, favorit: true, uninteressant: false, kommentar: 'Sehr hell, ruhige Strasse', tags: [] }, { objekt_id: 'o1', user_id: 'p2', sterne: 4, favorit: false, uninteressant: false, kommentar: 'Keller klein, sonst top', tags: [] }],
  standortfaktoren: [{ id: 1, objekt_id: 'o1', titel: 'Bahnhof in 9 Minuten', text: 'S5, S9 und S15', bewertung: 'positiv' }, { id: 2, objekt_id: 'o1', titel: 'Hauptstrasse', text: 'In 120 m Distanz', bewertung: 'negativ' }],
  neubauprojekte: [
    projekt('n1', 'Wohnen am Aabach', {}), projekt('n2', 'Seefeld Terrassen', { gemeinde: 'Meilen', phase: 'vormerkung', preis_ab: null, preis_bis: null, claude_score: 66, lat: 47.2712, lng: 8.6470 }),
    projekt('n3', 'Überbauung Lindenhof', { gemeinde: 'Rapperswil-Jona', phase: 'geplant', preis_ab: null, preis_bis: null, claude_score: 59, kontakt_sinnvoll_seit: '2026-12-15', kontakt_grund: 'Baubewilligung erteilt', gwr_status: 1002, lat: 47.2284, lng: 8.8350 }),
  ],
  neubau_bewertungen: [{ neubauprojekt_id: 'n1', user_id: 'p1', sterne: 4, gemerkt: true }],
  baugesuche: [{ id: 'g1', publiziert_am: '@-2', frist_bis: '@18', gemeinde: 'Uster', kanton: 'ZH', adresse: 'Musterweg 20', beschreibung: 'Neubau von drei Mehrfamilienhäusern mit Tiefgarage', bauherr: 'Beispiel Bau AG', projektverfasser: 'Muster Architekten', url: 'https://example.com', relevanz: 'hoch', wohnungen: 21, status: 'neu', neubauprojekt_id: null, kategorie: 'mfh', einstufung: 'fokus', begruendung: 'Entwickler, Verkauf wahrscheinlich' }],
  parzellen: [parzelle('z1', {}), parzelle('z2', { typ: 'abbruch', adresse: 'Beispielstrasse 7', nummer: '877', gemeinde: 'Meilen', flaeche: 610, landwert: 1420000, budget: 'knapp', score: 61, status: 'pruefen', lat: 47.2719, lng: 8.6431 })],
  parzellen_bewertungen: [{ parzelle_id: 'z1', user_id: 'p2', sterne: 5, gemerkt: true }],
};

writeFileSync('ios/PRimmo/Demo.json', JSON.stringify(demo, null, 1) + '\n');
writeFileSync('ios/PRimmoTests/Golden.json', JSON.stringify({ profile, posten, objekte, haushalte, daten_varianten: datenVarianten.map((d) => d ?? {}), faelle, steuern }, null, 1) + '\n');
console.log(faelle.length + ' Fälle, ' + steuern.length + ' Steuerfälle');
