import Foundation

struct ObjektFilter: Codable, Equatable, Sendable {
    enum Sortierung: String, Codable, CaseIterable, Sendable {
        case neu, score, preisAuf, preisAb, flaeche
        var name: String {
            switch self {
            case .neu: "Neuste zuerst"
            case .score: "Bester Score"
            case .preisAuf: "Preis aufsteigend"
            case .preisAb: "Preis absteigend"
            case .flaeche: "Grösste Fläche"
            }
        }
    }
    var orte: Set<String> = []
    var markt: String?
    var phase: Int?
    var ampel: Ampel.Stufe?
    var scoreMin = 0.0
    var nurFavoriten = false
    var nurUneinig = false
    var sortierung = Sortierung.neu

    /// Anzahl aktiver Einschränkungen, ohne Sortierung
    var aktiv: Int {
        [!orte.isEmpty, markt != nil, phase != nil, ampel != nil, scoreMin > 0, nurFavoriten, nurUneinig].filter { $0 }.count
    }

    func anwenden(_ objekte: [Objekt], suche: String, ampel ampelVon: (Objekt) -> Ampel.Stufe) -> [Objekt] {
        let nadel = suche.trimmingCharacters(in: .whitespaces)
        let treffer = objekte.filter { o in
            if o.istAbgesagtOderDublette { return false }
            if !orte.isEmpty, !orte.contains(o.ort) { return false }
            if let markt, o.marktStatus != markt { return false }
            if let phase, o.stufePhase != phase { return false }
            if scoreMin > 0, (o.scoreAuto ?? -1) < scoreMin { return false }
            if nurFavoriten, !(o.bewertungen ?? [:]).values.contains(where: { $0.favorit || $0.sterne >= 4 }) { return false }
            if nurUneinig, !o.uneinig { return false }
            if let ampel, ampelVon(o) != ampel { return false }
            if !nadel.isEmpty {
                let heu = ([o.ort, o.adresse, o.titel, o.plz] + (o.quellen ?? []).map { $0.makler + " " + ($0.externeId ?? "") }).compactMap { $0 }.joined(separator: " ")
                if !heu.localizedStandardContains(nadel) { return false }
            }
            return true
        }
        // Fehlende Werte immer ans Ende. Bei Gleichstand bleibt die Reihenfolge vom Server.
        func nach(_ wert: (Objekt) -> Double?, aufsteigend: Bool) -> [Objekt] {
            treffer.enumerated().sorted { a, b in
                switch (wert(a.element), wert(b.element)) {
                case let (x?, y?) where x != y: aufsteigend ? x < y : x > y
                case (_?, nil): true
                case (nil, _?): false
                default: a.offset < b.offset
                }
            }.map(\.element)
        }
        switch sortierung {
        case .neu: return treffer
        case .score: return nach(\.scoreAuto, aufsteigend: false)
        case .preisAuf: return nach(\.preisChf, aufsteigend: true)
        case .preisAb: return nach(\.preisChf, aufsteigend: false)
        case .flaeche: return nach(\.flaecheM2, aufsteigend: false)
        }
    }
}
