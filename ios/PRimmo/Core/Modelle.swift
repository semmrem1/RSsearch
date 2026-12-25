import Foundation

// Spiegelbild von src/lib/types.ts. Der Decoder wandelt snake_case in camelCase um (siehe Supabase.decoder).
// Datumsfelder bleiben Text, weil die Datenbank date und timestamptz mischt. Umwandlung in Format.swift.

enum Angebot: String, Codable, Sendable { case kauf, miete }

struct Profil: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let name: String
    let kuerzel: String
    let farbe: String
    let rolle: String
    let nettolohn100Monat: Double?
    let pensumPct: Double?
    let saeule3a: Double?

    var istLeser: Bool { rolle == "leser" }
    var vorname: String { name.split(separator: " ").first.map(String.init) ?? name }
}

struct Haushalt: Codable, Sendable {
    var eigenkapital: Double?
    var einkommenJahr: Double?
    var zinsKalk: Double
    var nebenkostenPct: Double
    var amortisationJahre: Double
    var belehnungMax: Double
    var tragbarkeitMax: Double
    var zinsEffektiv: Double
    var weitereEinkuenfteMonat: Double?
    var kaufnebenkostenPct: Double?
    var ekErweitert: Double?
    var kinder: Double?
    var unterhaltEffektivPct: Double?

    static let standard = Haushalt(
        eigenkapital: nil, einkommenJahr: nil, zinsKalk: 5, nebenkostenPct: 1, amortisationJahre: 15,
        belehnungMax: 80, tragbarkeitMax: 33, zinsEffektiv: 1.5, weitereEinkuenfteMonat: 0,
        kaufnebenkostenPct: 1.5, ekErweitert: 0, kinder: 2, unterhaltEffektivPct: 0.6
    )
}

struct BudgetPosten: Codable, Identifiable, Sendable {
    let id: String
    let name: String
    let betragMonat: Double
    let sort: Double
}

/// Überschreibungen pro Objekt (objekt_budget.daten)
struct ObjektBudgetDaten: Codable, Sendable {
    struct Extra: Codable, Sendable { let name: String; let betrag: Double }
    struct Eigenmittel: Codable, Sendable {
        var basis: Double?
        var erweitert: Double?
        var saeule3a: [String: Double]?
    }
    var pensum: [String: Double]?
    var posten: [String: Double]?
    var extra: [Extra]?
    var zinsEffektiv: Double?
    var unterhaltEffektiv: Double?
    var weitereEinkuenfte: Double?
    var ek: Eigenmittel?
}
struct ObjektBudgetZeile: Codable, Sendable { let daten: ObjektBudgetDaten }

struct Stufe: Codable, Identifiable, Sendable, Hashable {
    let code: String
    let name: String
    let phase: Int
    let phaseName: String
    let sort: Int
    let hinweis: String?
    var id: String { code }
}

struct ScoreFaktor: Codable, Sendable, Hashable {
    let name: String
    let punkte: Double
    let max: Double
    let text: String?
}
struct ScoreDetail: Codable, Sendable, Hashable {
    let faktoren: [ScoreFaktor]?
    let hinweise: [String]?
    let fazit: String?
    let manuell: Bool?
    let scoreBerechnet: Double?
}

struct Quelle: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let makler: String
    let externeId: String?
    let url: String?
    let urlDirekt: Bool?
    let offlineSeit: String?
    let status: String
    let preisChf: Double?
    let kontakt: String?
    let erstmalsGesehen: String?
    let zuletztGesehen: String?
}

struct BewertungKurz: Codable, Sendable, Hashable {
    let sterne: Int
    let favorit: Bool
    let uninteressant: Bool
}

struct Pendelzeit: Codable, Sendable, Hashable {
    let minuten: Int
    let nach: String?
}

/// Zeile aus v_objekte_uebersicht
struct Objekt: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let titel: String?
    let ort: String
    let plz: String?
    let kanton: String?
    let adresse: String?
    let typ: String
    let zimmer: Double?
    let flaecheM2: Double?
    let grundstueckM2: Double?
    let baujahr: Int?
    let preisChf: Double?
    let marktStatus: String
    var stufeCode: String
    let stufeGeaendertAm: String?
    let erstmalsGesehen: String
    let zuletztGesehen: String
    let notizen: String?
    let lageHinweis: String?
    let lat: Double?
    let lng: Double?
    let geoGenauigkeit: String?
    let bildUrl: String?
    let bildPfad: String?
    let offlineSeit: String?
    let zusammengefuehrtIn: String?
    let heizung: String?
    let angebot: Angebot?
    let verfuegbarAb: String?
    let nebenkostenChf: Double?
    var stufeName: String
    var stufePhase: Int
    var stufePhaseName: String
    let quellen: [Quelle]?
    var bewertungen: [String: BewertungKurz]?
    let preisVorherChf: Double?
    let kriterienScores: [String: Double]?
    let scoreGesamt: Double?
    let pendelzeiten: [String: Pendelzeit]?
    let letzteAktivitaetAm: String?
    let letzteAktivitaetUser: String?
    var meinBesuchAm: String?
    let gemeinde: String?
    let gemeindeKanton: String?
    let steuerfuss: Double?
    let steuerfussJahr: Int?
    let steuerfussKanton: Double?
    let steuerfussBezirk: Double?
    let tageAmMarkt: Int?
    let scoreAuto: Double?
    let scoreAutoDetail: ScoreDetail?

    var istMiete: Bool { angebot == .miete }
    var preisGesenkt: Bool {
        guard let alt = preisVorherChf, let neu = preisChf else { return false }
        return neu < alt
    }
    var ortUndAdresse: String { adresse.map { ort + ", " + $0 } ?? ort }
    var typName: String {
        switch typ {
        case "haus": "Haus"
        case "wohnung": "Wohnung"
        default: "Objekt"
        }
    }
    /// Von uns abgesagt oder zusammengeführte Dublette: standardmässig ausgeblendet
    var istAbgesagtOderDublette: Bool { zusammengefuehrtIn != nil || stufeCode == "abgesagt" }
    /// Erste Quelle mit Direktlink, bevorzugt eine aktive
    var direktQuelle: Quelle? {
        let direkt = (quellen ?? []).filter { $0.urlDirekt == true && $0.url != nil }
        return direkt.first { $0.status == "aktiv" } ?? direkt.first
    }
}

struct Snapshot: Codable, Identifiable, Sendable {
    let id: Int
    let objektId: String
    let datum: String
    let typ: String
    let alt: String?
    let neu: String?
    let kommentar: String?
}

struct Aktivitaet: Codable, Identifiable, Sendable {
    let id: Int
    let objektId: String
    let userId: String?
    let typ: String
    let titel: String
    let text: String?
    let datum: String
    let faelligAm: String?
    var erledigt: Bool
}

struct Bewertung: Codable, Sendable {
    let objektId: String
    let userId: String
    var sterne: Int
    var favorit: Bool
    var uninteressant: Bool
    var kommentar: String?
    var tags: [String]?
}

struct Kriterium: Codable, Identifiable, Sendable {
    let code: String
    let name: String
    let beschreibung: String?
    var id: String { code }
}
struct KriterienBewertung: Codable, Sendable {
    let userId: String
    let kriterium: String
    let wert: Int
}
struct KriteriumGewicht: Codable, Sendable {
    let userId: String
    let kriterium: String
    let gewicht: Double
}

struct ObjektBild: Codable, Identifiable, Sendable {
    let id: String
    let quelleUrl: String
    let pfad: String?
}
struct Dokument: Codable, Identifiable, Sendable {
    let id: String
    let name: String
    let storagePath: String
    let groesseBytes: Double?
    let createdAt: String
}
struct Standortfaktor: Codable, Identifiable, Sendable {
    let id: Int
    let titel: String
    let text: String?
    let bewertung: String
}
struct LaufProtokoll: Codable, Identifiable, Sendable {
    let id: Int
    let gestartetAm: String
    let makler: String
    let geprueft: Bool
    let fehler: String?
}

// MARK: Radar

struct Neubauprojekt: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let name: String
    let gemeinde: String?
    let kanton: String?
    let adresse: String?
    let phase: String
    let typ: String?
    let einheiten: Int?
    let zimmerVon: Double?
    let zimmerBis: Double?
    let flaecheVon: Double?
    let flaecheBis: Double?
    let preisAb: Double?
    let preisBis: Double?
    let bezug: String?
    let bauherr: String?
    let vermarkter: String?
    let kontakt: String?
    let website: String?
    let quelleUrl: String?
    let bildUrl: String?
    let notiz: String?
    let aktualisiertAm: String?
    let claudeScore: Double?
    let claudeScoreDetail: ScoreDetail?
    let claudeFazit: String?
    let lat: Double?
    let lng: Double?
    let geoGenauigkeit: String?
    let gwrStatus: Int?
    let kontaktSinnvollSeit: String?
    let kontaktGrund: String?
    let kontaktiertAm: String?
    let kurznotiz: String?

    static let phasen: [(code: String, name: String)] = [
        ("verkauf", "Im Verkauf"), ("vormerkung", "Vormerkung"), ("geplant", "Geplant"),
        ("ausverkauft", "Ausverkauft"), ("miete", "Nur Miete"), ("uninteressant", "Uninteressant"),
    ]
    var phaseName: String { Self.phasen.first { $0.code == phase }?.name ?? phase }
    var istAktiv: Bool { ["verkauf", "vormerkung", "geplant"].contains(phase) }
    var kontaktSinnvoll: Bool { phase == "geplant" && kontaktSinnvollSeit != nil }
    var schonKontaktiert: Bool {
        guard let k = kontaktiertAm else { return false }
        guard let s = kontaktSinnvollSeit else { return true }
        return k >= s
    }
    var gwrText: String? {
        guard let s = gwrStatus else { return nil }
        return [1001: "projektiert", 1002: "bewilligt", 1003: "im Bau", 1004: "fertig", 1007: "abgebrochen", 1008: "nicht realisiert"][s]
    }
}
struct NeubauBewertung: Codable, Sendable {
    let neubauprojektId: String
    let userId: String
    var sterne: Int?
    var gemerkt: Bool?
}

struct Baugesuch: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let publiziertAm: String?
    let fristBis: String?
    let gemeinde: String?
    let kanton: String?
    let adresse: String?
    let beschreibung: String?
    let bauherr: String?
    let projektverfasser: String?
    let url: String?
    let relevanz: String
    let wohnungen: Int?
    var status: String
    let neubauprojektId: String?
    let kategorie: String?
    let einstufung: String?
    let begruendung: String?

    static let spalten = "id,publiziert_am,frist_bis,gemeinde,kanton,adresse,beschreibung,bauherr,projektverfasser,url,relevanz,wohnungen,status,neubauprojekt_id,kategorie,einstufung,begruendung"
    var einstufungEffektiv: String { einstufung ?? (relevanz == "hoch" ? "pruefen" : "irrelevant") }
    var istRelevant: Bool { einstufungEffektiv != "irrelevant" && status != "irrelevant" }
    var kategorieName: String? {
        guard let k = kategorie else { return nil }
        return ["mfh": "Mehrfamilienhaus", "reihen": "Reihen-/Doppelhäuser", "mehrere_efh": "Mehrere EFH/ZFH", "efh": "Einfamilienhaus",
                "ueberbauung": "Überbauung", "umbau": "Umbau/Sanierung", "nebenbau": "Nebenbau/Technik", "nicht_wohnen": "Kein Wohnbau"][k]
    }
}

// MARK: Parzellen

struct Parzelle: Codable, Identifiable, Sendable, Hashable {
    let id: String
    let egrid: String?
    let typ: String
    let gemeinde: String
    let ortschaft: String?
    let nummer: String?
    let adresse: String?
    let strassen: [String]?
    let flaeche: Double?
    let teilflaeche: Double?
    let zone: String?
    let az: Double?
    let bmz: Double?
    let lat: Double?
    let lng: Double?
    let landwert: Double?
    let budget: String?
    let score: Double?
    var status: String
    let aktiv: Bool
    var kurznotiz: String?
    let nachfassenAm: String?
    let gefundenAm: String?

    /// Ohne Umriss und Score-Details, die sind pro Zeile gross und werden erst im Detail geladen
    static let spalten = "id,egrid,typ,gemeinde,ortschaft,nummer,adresse,strassen,flaeche,teilflaeche,zone,az,bmz,lat,lng,landwert,budget,score,status,aktiv,kurznotiz,nachfassen_am,gefunden_am"

    static let typen: [(code: String, name: String)] = [("unbebaut", "Unbebaut"), ("abbruch", "Abbruchobjekt"), ("abparzellierung", "Abparzellierung")]
    static let statusListe: [(code: String, name: String)] = [
        ("neu", "Neu"), ("pruefen", "Prüfen"), ("eigentuemer", "Eigentümer abgeklärt"), ("brief", "Brief verschickt"),
        ("antwort", "Antwort erhalten"), ("besichtigung", "Besichtigung"), ("verhandlung", "Verhandlung"),
        ("gekauft", "Gekauft"), ("absage", "Absage"), ("uninteressant", "Uninteressant"),
    ]
    var typName: String { Self.typen.first { $0.code == typ }?.name ?? typ }
    var statusName: String { Self.statusListe.first { $0.code == status }?.name ?? status }
    var ausgeschieden: Bool { status == "absage" || status == "uninteressant" }
    var budgetName: String? {
        guard let b = budget else { return nil }
        return ["im_budget": "Im Budget", "knapp": "Knapp", "darueber": "Über Budget"][b]
    }
    /// Unbebaute Parzellen haben keine eigene Adresse, daher "Neben <nächste Adresse>"
    var name: String {
        guard let a = adresse else { return "Parzelle " + (nummer ?? "") }
        let sauber = a.replacing(#/^bei /#, with: "").replacing(/(\s[0-9]+[a-zA-Z]?)\.[0-9]+$/) { String($0.output.1) }
        return typ == "unbebaut" ? "Neben " + sauber : sauber
    }
    var ortText: String {
        let o = ortschaft.map { $0 != gemeinde ? $0 + " (" + gemeinde + ")" : gemeinde } ?? gemeinde
        return o + (nummer.map { ", Parzelle " + $0 } ?? "")
    }
}
struct ParzellenBewertung: Codable, Sendable {
    let parzelleId: String
    let userId: String
    var sterne: Int?
    var gemerkt: Bool?
}
struct ParzellenDetail: Codable, Sendable {
    let umriss: Geometrie?
    let scoreDetail: ScoreDetail?
}

/// GeoJSON Polygon oder MultiPolygon, reduziert auf die Aussenringe
struct Geometrie: Codable, Sendable {
    let ringe: [[[Double]]]
    enum CodingKeys: String, CodingKey { case type, coordinates }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .type) {
        case "Polygon":
            ringe = try c.decode([[[Double]]].self, forKey: .coordinates).first.map { [$0] } ?? []
        case "MultiPolygon":
            ringe = try c.decode([[[[Double]]]].self, forKey: .coordinates).compactMap(\.first)
        default:
            ringe = []
        }
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode("MultiPolygon", forKey: .type)
        try c.encode(ringe.map { [$0] }, forKey: .coordinates)
    }
}
