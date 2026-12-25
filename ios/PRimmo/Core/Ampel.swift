import Foundation

/// Einschätzung aus acht Prüfungen, gleich wie src/lib/ampel.ts. Rot schlägt Gelb, Gelb schlägt Grün.
struct Ampel: Sendable {
    enum Stufe: String, Sendable, CaseIterable, Codable {
        case gruen, gelb, rot, grau
        var name: String {
            switch self {
            case .gruen: "Passt"
            case .gelb: "Prüfen"
            case .rot: "Eher nicht"
            case .grau: "Offen"
            }
        }
        var symbol: String {
            switch self {
            case .gruen: "checkmark.circle.fill"
            case .gelb: "exclamationmark.circle.fill"
            case .rot: "xmark.circle.fill"
            case .grau: "circle.dashed"
            }
        }
    }
    struct Pruefung: Identifiable, Sendable {
        let name: String
        let stufe: Ergebnis
        let text: String
        var id: String { name }
    }
    enum Ergebnis: String, Sendable { case ok, gelb, rot, offen }

    let stufe: Stufe
    let pruefungen: [Pruefung]
}

/// Alles, was Ampel und Budget neben dem Objekt brauchen
struct Rechenbasis: Sendable {
    var haushalt = Haushalt.standard
    var profile: [Profil] = []
    var posten: [BudgetPosten] = []
}

extension Objekt {
    /// Beide haben bewertet und liegen deutlich auseinander (Score ab 1.5 oder Sterne ab 2)
    var uneinig: Bool {
        let s = (kriterienScores ?? [:]).values
        if s.count >= 2, let a = s.max(), let b = s.min(), a - b >= 1.5 { return true }
        let sterne = (bewertungen ?? [:]).values.map(\.sterne).filter { $0 > 0 }
        if sterne.count >= 2, let a = sterne.max(), let b = sterne.min(), a - b >= 2 { return true }
        return false
    }

    func ampel(_ basis: Rechenbasis, _ daten: ObjektBudgetDaten? = nil) -> Ampel {
        let h = basis.haushalt
        let z = Format.zahl
        var p: [Ampel.Pruefung] = []
        func melde(_ name: String, _ stufe: Ampel.Ergebnis, _ text: String) { p.append(.init(name: name, stufe: stufe, text: text)) }

        // 1. Markt
        switch marktStatus {
        case "verkauft": melde("Markt", .rot, "verkauft")
        case "offline":
            let seit = offlineSeit.map { " seit " + $0.dropFirst(8).prefix(2) + "." + $0.dropFirst(5).prefix(2) + "." } ?? ""
            melde("Markt", .rot, "offline genommen" + seit)
        case "reserviert": melde("Markt", .gelb, "beim Makler reserviert")
        default: melde("Markt", .ok, "aktiv, \(tageAmMarkt ?? 0) Tage am Markt")
        }

        // 2. Eigenkapital, 3. Tragbarkeit
        if let t = Finanzen.tragbarkeit(preis: preisChf, h, basis.profile, daten) {
            if h.eigenkapital == nil {
                melde("Eigenkapital", .offen, "Eigenkapital in den Einstellungen fehlt")
            } else if t.ekZuTief {
                melde("Eigenkapital", .rot, "Belehnung \(Format.prozent(t.belehnung)), max. \(z(h.belehnungMax)) %: es fehlen CHF \(Format.chf(t.ekMindest - t.ekEingesetzt))")
            } else {
                let mit3a = Finanzen.eigenkapital(h, basis.profile, daten).saeule3a.values.contains { $0 > 0 }
                melde("Eigenkapital", .ok, "Belehnung \(Format.prozent(t.belehnung)) bei CHF \(Format.chf(t.ekEingesetzt)) Eigenkapital\(mit3a ? " (inkl. Säule 3a)" : ""), Mittelbedarf CHF \(Format.chf(t.mittelbedarf))")
            }
            if let q = t.bank.quote {
                let text = "\(Format.prozent(q)) vom Einkommen bei \(z(h.zinsKalk)) % kalk. Zins (max. \(z(h.tragbarkeitMax)) %), Kosten CHF \(Format.chf(t.bank.kosten / 12))/Mt"
                switch t.bank.stufe {
                case .ok: melde("Tragbarkeit", .ok, text)
                case .knapp: melde("Tragbarkeit", .gelb, "knapp: " + text)
                default: melde("Tragbarkeit", .rot, text)
                }
            } else {
                melde("Tragbarkeit", .offen, "Einkommen in den Einstellungen fehlt")
            }
        } else {
            melde("Eigenkapital", .offen, "kein Preis bekannt")
            melde("Tragbarkeit", .offen, "kein Preis bekannt")
        }

        // 4. Budget
        let b = Finanzen.budget(preis: preisChf, h, basis.profile, basis.posten, daten, gemeindeSteuer)
        if preisChf == nil {
            melde("Budget", .offen, "kein Preis bekannt")
        } else if !b.vollstaendig {
            melde("Budget", .offen, "Nettolöhne und Pensen in den Einstellungen fehlen")
        } else {
            let sq = b.sparquote.map { ", Sparquote " + Format.prozent($0) } ?? ""
            if b.ueberschuss < 0 {
                melde("Budget", .rot, "Fehlbetrag CHF \(Format.chf(abs(b.ueberschuss)))/Mt bei \(z(b.zinsEffektiv)) % effektivem Zins")
            } else if let q = b.sparquote, q < 0.1 {
                melde("Budget", .gelb, "Überschuss CHF \(Format.chf(b.ueberschuss))/Mt\(sq) (unter 10 %)")
            } else {
                let st = b.steuer.map { ", Steuern geschätzt CHF " + Format.chf($0.monat) + "/Mt" } ?? ""
                melde("Budget", .ok, "Überschuss CHF \(Format.chf(b.ueberschuss))/Mt\(sq) bei \(z(b.zinsEffektiv)) % effektivem Zins\(st)")
            }
        }

        // 5. Automatischer Score
        if let s = scoreAuto {
            let schwach = (scoreAutoDetail?.faktoren ?? []).filter { $0.max > 0 && $0.punkte / $0.max < 0.4 }.map(\.name)
            let text = "\(z(s)) von 100" + (schwach.isEmpty ? "" : ", schwach: " + schwach.joined(separator: ", "))
            melde("Score", s < 35 ? .rot : s < 55 ? .gelb : .ok, text)
        } else {
            melde("Score", .offen, "noch nicht gerechnet (kein Preis)")
        }

        // 6. Objektbewertung, 7. Einigkeit
        let scores = basis.profile.compactMap { pr in kriterienScores?[pr.id].map { pr.kuerzel + " " + String(format: "%.1f", $0) } }
        let scoreText = scores.joined(separator: " · ")
        if let s = scoreGesamt {
            let text = String(format: "%.1f", s) + " von 5 gemeinsam (" + scoreText + ")"
            if s < 2.5 { melde("Objektbewertung", .rot, text + ", unter 2.5") }
            else if s < 3.5 { melde("Objektbewertung", .gelb, text + ", unter 3.5") }
            else { melde("Objektbewertung", .ok, text) }
        } else {
            melde("Objektbewertung", .offen, "noch keine Kriterien bewertet")
        }
        let sterne = basis.profile.compactMap { pr -> String? in
            guard let n = bewertungen?[pr.id]?.sterne, n > 0 else { return nil }
            return "\(pr.kuerzel) \(n)★"
        }
        let sterneText = sterne.joined(separator: " · ")
        if uneinig {
            melde("Einigkeit", .gelb, "ihr liegt deutlich auseinander: " + [scoreText, sterneText].filter { !$0.isEmpty }.joined(separator: " · Gefühl "))
        } else if scores.count >= 2 || sterne.count >= 2 {
            melde("Einigkeit", .ok, "ähnliche Einschätzung" + (sterne.isEmpty ? "" : ", Gefühl " + sterneText))
        } else {
            melde("Einigkeit", .offen, scores.isEmpty && sterne.isEmpty ? "noch niemand hat bewertet" : "erst eine Person hat bewertet")
        }

        // 8. Markierung
        let unint = basis.profile.filter { bewertungen?[$0.id]?.uninteressant == true }.map(\.kuerzel)
        let fav = basis.profile.filter { bewertungen?[$0.id]?.favorit == true }.map(\.kuerzel)
        if !unint.isEmpty { melde("Markierung", .rot, "als uninteressant markiert von " + unint.joined(separator: ", ")) }
        else if !fav.isEmpty { melde("Markierung", .ok, "Favorit von " + fav.joined(separator: ", ")) }
        else { melde("Markierung", .offen, "kein Favorit, nicht als uninteressant markiert") }

        let bekannt = p.contains { $0.stufe != .offen && !($0.name == "Markt" && $0.stufe == .ok) && $0.name != "Markierung" }
        let stufe: Ampel.Stufe
        if p.contains(where: { $0.stufe == .rot }) { stufe = .rot }
        else if p.contains(where: { $0.stufe == .gelb }) { stufe = .gelb }
        else { stufe = bekannt ? .gruen : .grau }
        return Ampel(stufe: stufe, pruefungen: p)
    }
}
