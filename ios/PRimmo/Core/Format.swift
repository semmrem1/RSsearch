import Foundation

/// Schweizer Zahlen- und Datumsformate, gleich wie src/lib/format.ts
enum Format {
    static func runden(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

    /// 1250000 → 1'250'000
    static func chf(_ n: Double?, praefix: Bool = false) -> String {
        guard let n else { return praefix ? "Preis auf Anfrage" : "auf Anfrage" }
        let ganz = Int(runden(n))
        var ziffern = String(abs(ganz))
        var teile: [String] = []
        while ziffern.count > 3 {
            teile.insert(String(ziffern.suffix(3)), at: 0)
            ziffern.removeLast(3)
        }
        teile.insert(ziffern, at: 0)
        return (praefix ? "CHF " : "") + (ganz < 0 ? "-" : "") + teile.joined(separator: "'")
    }

    /// Kurzform für Karten-Pins, z.B. 1.85 M
    static func mio(_ n: Double?) -> String {
        guard let n else { return "?" }
        return n >= 100_000 ? String(format: "%.2f M", n / 1_000_000) : chf(n)
    }

    /// Zahl ohne überflüssige Nachkommastellen: 5.0 → 5, 4.5 → 4.5
    static func zahl(_ x: Double) -> String {
        x == x.rounded() && abs(x) < 1e15 ? String(Int(x)) : String(x)
    }

    static func prozent(_ quote: Double) -> String { Format.zahl(runden(quote * 100)) + " %" }

    static func veraenderung(_ diff: Double, _ basis: Double) -> String {
        guard basis != 0 else { return "" }
        let p = diff / basis * 100
        return (p > 0 ? "+" : "") + String(format: "%.1f", p) + " %"
    }

    // MARK: Datum

    /// Versteht "2026-12-25" (Kalendertag) und "2026-12-25T09:32:51.114367+00:00"
    static func datum(_ iso: String?) -> Date? {
        guard let iso, iso.count >= 10 else { return nil }
        if iso.count == 10 {
            let t = iso.split(separator: "-").compactMap { Int($0) }
            guard t.count == 3 else { return nil }
            return Calendar.current.date(from: DateComponents(year: t[0], month: t[1], day: t[2]))
        }
        let ohneBruchteil = iso.replacing(/\.[0-9]+/, with: "").replacing(" ", with: "T")
        return try? Date(ohneBruchteil, strategy: .iso8601)
    }

    static func iso(_ d: Date) -> String { d.formatted(.iso8601) }

    private static let schweiz = Locale(identifier: "de_CH")
    static func kurz(_ iso: String?) -> String {
        datum(iso)?.formatted(.verbatim("\(day: .twoDigits).\(month: .twoDigits).", timeZone: .current, calendar: .current)) ?? ""
    }
    static func lang(_ iso: String?) -> String {
        datum(iso)?.formatted(.verbatim("\(day: .twoDigits).\(month: .twoDigits).\(year: .defaultDigits)", timeZone: .current, calendar: .current)) ?? ""
    }
    static func zeit(_ d: Date) -> String {
        d.formatted(.verbatim("\(hour: .twoDigits(clock: .twentyFourHour, hourCycle: .zeroBased)):\(minute: .twoDigits)", timeZone: .current, calendar: .current))
    }
    static func mitZeit(_ iso: String?) -> String {
        guard let d = datum(iso) else { return "" }
        return kurz(iso) + " " + zeit(d)
    }
    static func wochentag(_ d: Date) -> String {
        d.formatted(Date.FormatStyle(locale: schweiz).weekday(.abbreviated)).replacing(".", with: "")
    }
    static func istHeute(_ iso: String?) -> Bool { datum(iso).map(Calendar.current.isDateInToday) ?? false }

    static func markt(_ status: String, seit: String? = nil, miete: Bool = false) -> String {
        let zusatz = seit.map { " seit " + lang($0) } ?? ""
        switch status {
        case "aktiv": return "Aktiv am Markt"
        case "reserviert": return "Reserviert"
        case "verkauft": return (miete ? "Vermietet" : "Verkauft") + zusatz
        case "offline": return "Offline" + zusatz
        default: return "Status unbekannt"
        }
    }
}

extension Objekt {
    /// z.B. "4.5 Zi · 128 m² · Baujahr 1998"
    var fakten: String {
        [zimmer.map { Format.zahl($0) + " Zi" }, flaecheM2.map { Format.zahl($0) + " m²" }, baujahr.map { "Baujahr \($0)" }]
            .compactMap { $0 }.joined(separator: " · ")
    }
    var preisText: String { Format.chf(preisChf, praefix: true) + (istMiete && preisChf != nil ? " / Mt" : "") }
}
