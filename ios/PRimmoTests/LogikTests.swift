import Foundation
import Testing
@testable import PRimmo

/// Vergleicht die Swift-Portierung mit den Resultaten der Web-App (scripts/ios/golden.mts)
struct GoldenTests {
    struct Datei: Decodable {
        struct Fall: Decodable {
            struct Pruefung: Decodable { let name, stufe, text: String }
            struct Trag: Decodable { let hypothek, belehnung, mittelbedarf, bank, effektiv: Double; let quote: Double?; let stufe: String }
            struct Bud: Decodable { let einkommen, wohnen, ausgaben, ueberschuss: Double; let steuer: Double? }
            let objekt: String
            let haushalt, daten: Int
            let stufe: String
            let pruefungen: [Pruefung]
            let tragbarkeit: Trag?
            let budget: Bud
        }
        struct Steuer: Decodable { let kanton: String; let steuerfuss, steuerfussKanton, steuerfussBezirk: Double; let netto: [Double]; let kinder, total: Double }
        let profile: [Profil]
        let posten: [BudgetPosten]
        let objekte: [Objekt]
        let haushalte: [Haushalt]
        let datenVarianten: [ObjektBudgetDaten]
        let faelle: [Fall]
        let steuern: [Steuer]
    }
    private final class Anker {}
    let g: Datei

    init() throws {
        let url = try #require(Bundle(for: Anker.self).url(forResource: "Golden", withExtension: "json"))
        g = try Supabase.decoder().decode(Datei.self, from: Data(contentsOf: url))
    }

    private func nah(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 0.001 }

    @Test func finanzenUndAmpel() throws {
        #expect(!g.faelle.isEmpty)
        for f in g.faelle {
            let o = try #require(g.objekte.first { $0.id == f.objekt })
            let h = g.haushalte[f.haushalt], d = g.datenVarianten[f.daten]
            let ort = Comment(rawValue: "\(f.objekt), Haushalt \(f.haushalt), Daten \(f.daten)")

            let t = Finanzen.tragbarkeit(preis: o.preisChf, h, g.profile, d)
            #expect((t == nil) == (f.tragbarkeit == nil), ort)
            if let t, let e = f.tragbarkeit {
                #expect(nah(t.hypothek, e.hypothek) && nah(t.belehnung, e.belehnung) && nah(t.mittelbedarf, e.mittelbedarf), ort)
                #expect(nah(t.bank.kosten, e.bank) && nah(t.effektiv.kosten, e.effektiv), ort)
                #expect(nah(t.bank.quote ?? -1, e.quote ?? -1) && t.bank.stufe.rawValue == e.stufe, ort)
            }
            let b = Finanzen.budget(preis: o.preisChf, h, g.profile, g.posten, d, o.gemeindeSteuer)
            #expect(nah(b.einkommen, f.budget.einkommen) && nah(b.wohnen, f.budget.wohnen), ort)
            #expect(nah(b.ausgabenTotal, f.budget.ausgaben) && nah(b.ueberschuss, f.budget.ueberschuss), ort)
            #expect(b.steuer?.monat == f.budget.steuer, ort)

            let a = o.ampel(Rechenbasis(haushalt: h, profile: g.profile, posten: g.posten), d)
            #expect(a.stufe.rawValue == f.stufe, ort)
            #expect(a.pruefungen.map { "\($0.name)|\($0.stufe.rawValue)|\($0.text)" } == f.pruefungen.map { "\($0.name)|\($0.stufe)|\($0.text)" }, ort)
        }
    }

    @Test func steuern() {
        #expect(!g.steuern.isEmpty)
        for s in g.steuern {
            let r = Steuern.schaetzung(GemeindeSteuer(name: "", kanton: s.kanton, steuerfuss: s.steuerfuss, steuerfussKanton: s.steuerfussKanton, steuerfussBezirk: s.steuerfussBezirk), nettoJahr: s.netto, weitereJahr: 5000, kinder: s.kinder)
            #expect(r?.total == s.total, "\(s.kanton) \(s.netto) \(s.kinder)")
        }
    }

    @Test func filterUndSortierung() {
        var f = ObjektFilter()
        let grau: (Objekt) -> Ampel.Stufe = { _ in .grau }
        f.sortierung = .preisAuf
        let preise = f.anwenden(g.objekte, suche: "", ampel: grau).map(\.preisChf)
        #expect(preise.last == .some(nil), "Ohne Preis ans Ende")
        #expect(preise.compactMap { $0 } == preise.compactMap { $0 }.sorted())
        f.orte = ["Uster"]
        #expect(f.anwenden(g.objekte, suche: "", ampel: grau).allSatisfy { $0.ort == "Uster" })
        #expect(f.anwenden(g.objekte, suche: "musterweg", ampel: grau).map(\.id) == ["o1"])
        #expect(f.aktiv == 1)
    }
}

struct FormatTests {
    @Test func zahlen() {
        #expect(Format.chf(1_250_000) == "1'250'000")
        #expect(Format.chf(950) == "950")
        #expect(Format.chf(-12_500) == "-12'500")
        #expect(Format.chf(nil, praefix: true) == "Preis auf Anfrage")
        #expect(Format.zahl(4.5) == "4.5" && Format.zahl(5) == "5")
        #expect(Format.mio(1_850_000) == "1.85 M")
    }

    @Test func datum() throws {
        let tag = try #require(Format.datum("2026-12-25"))
        #expect(Calendar.current.component(.day, from: tag) == 25)
        let genau = try #require(Format.datum("2026-12-25T09:32:51.114367+00:00"))
        #expect(genau == Format.datum("2026-12-25T10:32:51+01:00"))
        #expect(genau == Format.datum("2026-12-25T09:32:51Z"))
        #expect(Format.lang("2026-12-05") == "05.12.2026")
        #expect(Format.datum(nil) == nil && Format.datum("kaputt") == nil)
    }

    @Test func schreibwerte() throws {
        let zeile: Zeile = ["kommentar": nil, "sterne": 4, "favorit": true]
        let e = JSONEncoder()
        e.outputFormatting = .sortedKeys
        #expect(String(decoding: try e.encode(zeile), as: UTF8.self) == #"{"favorit":true,"kommentar":null,"sterne":4}"#)
    }

    @Test func geometrie() throws {
        let j = #"{"type":"MultiPolygon","coordinates":[[[[8.1,47.1],[8.2,47.1],[8.2,47.2]]],[[[8.3,47.3]]]]}"#
        #expect(try JSONDecoder().decode(Geometrie.self, from: Data(j.utf8)).ringe.count == 2)
    }
}
