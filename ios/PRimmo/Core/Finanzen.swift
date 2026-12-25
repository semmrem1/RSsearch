import Foundation

// Portierung von src/lib/finanz.ts, budget.ts und steuern.ts.
// Die Werte werden in PRimmoTests gegen Resultate der Web-App geprüft (scripts/ios/golden.mts).

struct Sicht: Sendable {
    enum Stufe: String, Sendable { case ok, knapp, nein, unbekannt }
    let zins, zinsen, nebenkosten, amortisation, kosten: Double
    let quote: Double?
    let stufe: Stufe
}

struct Tragbarkeit: Sendable {
    let hypothek, belehnung, ekEingesetzt, ekMindest, kaufnebenkosten, mittelbedarf: Double
    let ekZuTief: Bool
    /// Kalkulatorisch, so rechnet die Bank
    let bank: Sicht
    /// Mit realem Zins, die monatliche Belastung
    let effektiv: Sicht
}

struct Eigenkapital: Sendable {
    let basis, erweitert: Double
    let saeule3a: [String: Double]
    var total: Double { basis + erweitert + saeule3a.values.reduce(0, +) }
}

struct GemeindeSteuer: Sendable {
    let name, kanton: String
    let steuerfuss, steuerfussKanton, steuerfussBezirk: Double?
}
struct SteuerSchaetzung: Sendable { let total, monat: Double }

struct Budget: Sendable {
    struct Zeile: Identifiable, Sendable { let id, name: String; let betrag: Double; let geschaetzt: Bool }
    struct Person: Identifiable, Sendable { let id, name: String; let pensum, betrag: Double }
    let personen: [Person]
    let weitereEinkuenfte, einkommen, zinsEffektiv: Double
    let zins, nebenkosten, amortisation: Double
    var wohnen: Double { zins + nebenkosten + amortisation }
    let ausgaben: [Zeile]
    var ausgabenTotal: Double { ausgaben.reduce(0) { $0 + $1.betrag } }
    var ueberschuss: Double { einkommen - wohnen - ausgabenTotal }
    var sparquote: Double? { einkommen > 0 ? ueberschuss / einkommen : nil }
    var vollstaendig: Bool { einkommen > 0 }
    let steuer: SteuerSchaetzung?
}

enum Finanzen {
    /// 2. Hypothek über 2/3 des Kaufpreises innert der Amortisationsdauer abbauen
    static func amortisationJahr(preis: Double, hypothek: Double, jahre: Double) -> Double {
        let ueber = hypothek - 2.0 / 3.0 * preis
        return ueber > 0.5 ? ueber / max(1, jahre) : 0
    }

    static func unterhaltPct(_ h: Haushalt, _ d: ObjektBudgetDaten?) -> Double {
        d?.unterhaltEffektiv ?? h.unterhaltEffektivPct ?? h.nebenkostenPct
    }

    static func eigenkapital(_ h: Haushalt, _ profile: [Profil], _ d: ObjektBudgetDaten?) -> Eigenkapital {
        var s3a: [String: Double] = [:]
        for p in profile { s3a[p.id] = d?.ek?.saeule3a?[p.id] ?? p.saeule3a ?? 0 }
        return Eigenkapital(basis: d?.ek?.basis ?? h.eigenkapital ?? 0, erweitert: d?.ek?.erweitert ?? h.ekErweitert ?? 0, saeule3a: s3a)
    }

    private static func sicht(_ preis: Double, _ hypothek: Double, zins: Double, unterhalt: Double, _ h: Haushalt, _ ekZuTief: Bool) -> Sicht {
        let zinsen = hypothek * (zins / 100)
        let nebenkosten = preis * (unterhalt / 100)
        let amortisation = amortisationJahr(preis: preis, hypothek: hypothek, jahre: h.amortisationJahre)
        let kosten = zinsen + nebenkosten + amortisation
        var quote: Double?
        if let e = h.einkommenJahr, e > 0 { quote = kosten / e }
        let stufe: Sicht.Stufe
        if let q = quote {
            let grenze = h.tragbarkeitMax / 100
            stufe = ekZuTief || q > grenze + 0.05 ? .nein : q > grenze ? .knapp : .ok
        } else {
            stufe = ekZuTief ? .nein : .unbekannt
        }
        return Sicht(zins: zins, zinsen: zinsen, nebenkosten: nebenkosten, amortisation: amortisation, kosten: kosten, quote: quote, stufe: stufe)
    }

    static func tragbarkeit(preis: Double?, _ h: Haushalt, _ profile: [Profil], _ d: ObjektBudgetDaten?) -> Tragbarkeit? {
        guard let preis, preis > 0 else { return nil }
        let hypothek = max(0, preis - eigenkapital(h, profile, d).total)
        let belehnung = hypothek / preis
        let zuTief = belehnung > h.belehnungMax / 100 + 1e-9
        let kaufnebenkosten = preis * ((h.kaufnebenkostenPct ?? 1.5) / 100)
        return Tragbarkeit(
            hypothek: hypothek, belehnung: belehnung, ekEingesetzt: preis - hypothek, ekMindest: preis * 0.2,
            kaufnebenkosten: kaufnebenkosten, mittelbedarf: preis - hypothek + kaufnebenkosten, ekZuTief: zuTief,
            bank: sicht(preis, hypothek, zins: h.zinsKalk, unterhalt: h.nebenkostenPct, h, zuTief),
            effektiv: sicht(preis, hypothek, zins: d?.zinsEffektiv ?? h.zinsEffektiv, unterhalt: unterhaltPct(h, d), h, zuTief)
        )
    }

    static func budget(preis: Double?, _ h: Haushalt, _ profile: [Profil], _ posten: [BudgetPosten], _ d: ObjektBudgetDaten?, _ gemeinde: GemeindeSteuer?) -> Budget {
        let r = Format.runden
        let personen = profile.map { p in
            let pensum = d?.pensum?[p.id] ?? p.pensumPct ?? 100
            return Budget.Person(id: p.id, name: p.vorname, pensum: pensum, betrag: r((p.nettolohn100Monat ?? 0) * pensum / 100))
        }
        let weitere = d?.weitereEinkuenfte ?? h.weitereEinkuenfteMonat ?? 0
        let einkommen = personen.reduce(0) { $0 + $1.betrag } + weitere
        let zins = d?.zinsEffektiv ?? h.zinsEffektiv
        let p = preis ?? 0
        let hypothek = max(0, p - eigenkapital(h, profile, d).total)
        let steuer = einkommen > 0 ? Steuern.schaetzung(gemeinde, nettoJahr: personen.map { $0.betrag * 12 }, weitereJahr: weitere * 12, kinder: h.kinder ?? 0) : nil

        var ausgaben = posten.sorted { $0.sort < $1.sort }.map { x in
            let eigener = d?.posten?[x.id]
            let schaetzung = x.name.localizedCaseInsensitiveContains("steuer") ? steuer?.monat : nil
            return Budget.Zeile(id: x.id, name: x.name, betrag: eigener ?? schaetzung ?? x.betragMonat, geschaetzt: eigener == nil && schaetzung != nil)
        }
        for (i, e) in (d?.extra ?? []).enumerated() {
            ausgaben.append(Budget.Zeile(id: "extra-\(i)", name: e.name, betrag: e.betrag, geschaetzt: false))
        }
        return Budget(
            personen: personen, weitereEinkuenfte: weitere, einkommen: einkommen, zinsEffektiv: zins,
            zins: r(hypothek * zins / 100 / 12), nebenkosten: r(p * unterhaltPct(h, d) / 100 / 12),
            amortisation: r(amortisationJahr(preis: p, hypothek: hypothek, jahre: h.amortisationJahre) / 12),
            ausgaben: ausgaben, steuer: steuer
        )
    }
}

/// Grobe Steuerschätzung, gemeinsame Veranlagung, Tarife 2026 (Bund, ZH, SZ, SG)
enum Steuern {
    private static func stufen(_ e: Double, _ grenzen: [Double], _ saetze: [Double]) -> Double {
        guard e > 0 else { return 0 }
        var s = 0.0, u = 0.0
        for (i, satz) in saetze.enumerated() {
            guard i < grenzen.count, e > grenzen[i] else { return s + (e - u) * satz / 100 }
            s += (grenzen[i] - u) * satz / 100
            u = grenzen[i]
        }
        return s
    }

    static func einfacheSteuer(_ kanton: String, _ e: Double) -> Double? {
        guard e > 0 else { return 0 }
        switch kanton {
        case "ZH":
            return stufen(e, [14100, 20500, 28600, 38400, 49600, 64100, 96300, 128700, 177200, 235100, 298000, 370600], [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
        case "SG":
            let h = e / 2
            return h > 264500 ? e * 8.5 / 100 : 2 * stufen(h, [11600, 15800, 33800, 60300, 98400, 264500], [0, 4, 6, 8, 9.2, 9.4])
        case "SZ":
            let grenzen: [Double] = [0, 1000, 5000, 10000, 50000, 100000, 150000, 230400]
            let steuer: [Double] = [0, 2.5, 29.75, 114.25, 1335.25, 3252.80, 5202.80, 8409.60]
            let h = e / 1.9
            guard h < 230400, let i = grenzen.indices.dropFirst().first(where: { h <= grenzen[$0] }) else { return e * 3.65 / 100 }
            return 1.9 * (steuer[i - 1] + (h - grenzen[i - 1]) * (steuer[i] - steuer[i - 1]) / (grenzen[i] - grenzen[i - 1]))
        default:
            return nil
        }
    }

    static func bundessteuer(_ e: Double, kinder: Double) -> Double {
        guard e > 0 else { return 0 }
        let s = e > 941400 ? e * 11.5 / 100
            : stufen(e, [29700, 53400, 61300, 79200, 94900, 108700, 120600, 130600, 138500, 144300, 148300, 150300, 152400, 941400], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
        return max(0, s - 263 * kinder)
    }

    private struct Abzuege { let kind, vers, versKind, zwei, beruf: Double }
    private static let abzuege: [String: Abzuege] = [
        "ZH": Abzuege(kind: 9300, vers: 5400, versKind: 1400, zwei: 6100, beruf: 7500),
        "SG": Abzuege(kind: 10800, vers: 6800, versKind: 1100, zwei: 500, beruf: 7000),
        "SZ": Abzuege(kind: 9000, vers: 6400, versKind: 1000, zwei: 2100, beruf: 7000),
    ]

    static func schaetzung(_ g: GemeindeSteuer?, nettoJahr: [Double], weitereJahr: Double, kinder k: Double) -> SteuerSchaetzung? {
        guard let g, let fuss = g.steuerfuss, let fussKanton = g.steuerfussKanton, let a = abzuege[g.kanton] else { return nil }
        let erwerb = nettoJahr.filter { $0 > 0 }
        let n = Double(erwerb.count)
        let brutto = erwerb.reduce(0, +) + weitereJahr
        guard brutto > 0 else { return nil }
        let tief = erwerb.min() ?? 0
        var abzugKanton = n * (a.beruf + 7258) + a.vers
        abzugKanton += a.versKind * k + a.kind * k + (n >= 2 ? a.zwei : 0)
        var abzugBund = n * (8000 + 7258) + 3700
        abzugBund += 700 * k + 6800 * k + (n >= 2 ? min(14100, max(8600, tief * 0.5)) : 0)
        let steuerbarKanton = max(0, Format.runden((brutto - abzugKanton) / 100) * 100)
        let steuerbarBund = max(0, Format.runden((brutto - abzugBund) / 100) * 100)
        guard let einfach = einfacheSteuer(g.kanton, steuerbarKanton) else { return nil }
        let summe = einfach * (fuss + fussKanton + (g.steuerfussBezirk ?? 0)) / 100 + bundessteuer(steuerbarBund, kinder: k)
        return SteuerSchaetzung(total: Format.runden(summe), monat: Format.runden(summe / 12))
    }
}

extension Objekt {
    var gemeindeSteuer: GemeindeSteuer? {
        guard let gemeinde, let gemeindeKanton else { return nil }
        return GemeindeSteuer(name: gemeinde, kanton: gemeindeKanton, steuerfuss: steuerfuss, steuerfussKanton: steuerfussKanton, steuerfussBezirk: steuerfussBezirk)
    }
}
