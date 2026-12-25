#if DEBUG
import Foundation

/// Erfundene Beispieldaten für UI-Tests und Screenshots (Startargument -demo).
/// Nur in Debug-Builds enthalten, spricht nie mit dem Server.
final class DemoDaten: @unchecked Sendable {
    static let ich = "p1"
    private var tabellen: [String: [[String: Any]]]
    private let sperre = NSLock()

    init() {
        let url = Bundle.main.url(forResource: "Demo", withExtension: "json")!
        // "@-3" ist ein Kalendertag, "@-3T" ein Zeitpunkt relativ zu heute
        let text = try! String(contentsOf: url, encoding: .utf8).replacing(/"@(-?[0-9]+)(T?)"/) { t in
            let iso = Format.iso(Date(timeIntervalSinceNow: Double(t.output.1)! * 86400))
            return "\"" + (t.output.2.isEmpty ? String(iso.prefix(10)) : iso) + "\""
        }
        tabellen = try! JSONSerialization.jsonObject(with: Data(text.utf8)) as! [String: [[String: Any]]]
    }

    private func passt(_ zeile: [String: Any], _ filter: [String: String]) -> Bool {
        filter.allSatisfy { feld, wert in
            guard wert.hasPrefix("eq.") else { return true }
            guard let w = zeile[feld] else { return false }
            let text = w is NSNull ? "null" : (w as? Bool).map { CFGetTypeID(w as CFTypeRef) == CFBooleanGetTypeID() ? String($0) : "\(w)" } ?? "\(w)"
            return text == wert.dropFirst(3)
        }
    }

    func lesen(_ tabelle: String, _ filter: [String: String]) throws -> Data {
        sperre.lock(); defer { sperre.unlock() }
        return try JSONSerialization.data(withJSONObject: (tabellen[tabelle] ?? []).filter { passt($0, filter) })
    }

    func schreiben(_ pfad: String, _ filter: [String: String], _ methode: String, _ zeile: Zeile?) throws {
        sperre.lock(); defer { sperre.unlock() }
        guard !pfad.hasPrefix("rpc/") else { return }
        let neu = try zeile.map { try JSONSerialization.jsonObject(with: JSONEncoder().encode($0)) as! [String: Any] } ?? [:]
        var t = tabellen[pfad] ?? []
        switch methode {
        case "DELETE":
            t.removeAll { passt($0, filter) }
        case "PATCH":
            for i in t.indices where passt(t[i], filter) { t[i].merge(neu) { $1 } }
        default:
            let schluessel = (filter["on_conflict"] ?? "").split(separator: ",").map(String.init)
            if !schluessel.isEmpty, let i = t.firstIndex(where: { z in schluessel.allSatisfy { "\(z[$0] ?? "")" == "\(neu[$0] ?? "")" } }) {
                t[i].merge(neu) { $1 }
            } else {
                var z = neu
                if z["id"] == nil { z["id"] = 1000 + t.count }
                if z["datum"] == nil { z["datum"] = Format.iso(.now) }
                if z["erledigt"] == nil { z["erledigt"] = false }
                t.insert(z, at: 0)
            }
        }
        tabellen[pfad] = t
    }
}
#endif
