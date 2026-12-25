import MapKit
import SwiftUI

struct RadarAnsicht: View {
    enum Teil: String, CaseIterable { case projekte = "Projekte", gesuche = "Baugesuche", parzellen = "Parzellen" }
    @Environment(AppModell.self) private var modell
    @State private var teil = Teil.projekte
    @State private var suche = ""
    @State private var nurGemerkt = false
    @State private var typ: String?
    @State private var auchTeure = false

    private func passt(_ felder: [String?]) -> Bool {
        let s = suche.trimmingCharacters(in: .whitespaces)
        return s.isEmpty || felder.compactMap { $0 }.joined(separator: " ").localizedStandardContains(s)
    }
    private var projekte: [Neubauprojekt] {
        let gemerkt = Set(modell.projektBewertungen.filter { $0.gemerkt == true }.map(\.neubauprojektId))
        let rang = ["verkauf": 0, "vormerkung": 1, "geplant": 2]
        return modell.projekte.filter { $0.istAktiv && (!nurGemerkt || gemerkt.contains($0.id)) && passt([$0.name, $0.gemeinde, $0.adresse, $0.vermarkter, $0.bauherr]) }
            .sorted {
                let a = ($0.kontaktSinnvoll && !$0.schonKontaktiert ? -1 : rang[$0.phase] ?? 9), b = ($1.kontaktSinnvoll && !$1.schonKontaktiert ? -1 : rang[$1.phase] ?? 9)
                return a != b ? a < b : ($0.claudeScore ?? -1) > ($1.claudeScore ?? -1)
            }
    }
    /// Offene, relevante Gesuche: Fokus zuerst, dann nach Publikation (Reihenfolge vom Server)
    private var gesuche: [Baugesuch] {
        let offen = modell.gesuche.filter { $0.istRelevant && $0.status != "gesichtet" && $0.neubauprojektId == nil && passt([$0.adresse, $0.beschreibung, $0.bauherr, $0.projektverfasser, $0.gemeinde]) }
        return offen.filter { $0.einstufungEffektiv == "fokus" } + offen.filter { $0.einstufungEffektiv != "fokus" }
    }
    private var parzellen: [Parzelle] {
        let gemerkt = Set(modell.parzellenBewertungen.filter { $0.gemerkt == true }.map(\.parzelleId))
        return modell.parzellen.filter {
            !$0.ausgeschieden && ($0.aktiv || $0.status != "neu") && (auchTeure || $0.budget != "darueber") && (typ == nil || $0.typ == typ)
                && (!nurGemerkt || gemerkt.contains($0.id)) && passt([$0.adresse, $0.nummer, $0.gemeinde, $0.ortschaft, $0.zone, $0.kurznotiz] + ($0.strassen ?? []))
        }
    }

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 12) {
                Picker("Bereich", selection: $teil) { ForEach(Teil.allCases, id: \.self) { Text($0.rawValue) } }
                    .pickerStyle(.segmented).padding(.bottom, 4)
                switch teil {
                case .projekte: liste(projekte, geladen: modell.radarGeladen) { p in NavigationLink(value: Ziel.projekt(p.id)) { ProjektZeile(p: p) } }
                case .gesuche: liste(gesuche, geladen: modell.radarGeladen) { g in NavigationLink(value: Ziel.gesuch(g.id)) { GesuchZeile(g: g) } }
                case .parzellen: liste(parzellen, geladen: modell.parzellenGeladen) { p in NavigationLink(value: Ziel.parzelle(p.id)) { ParzellenZeile(p: p) } }
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .background { Hintergrund() }
        .navigationTitle("Radar")
        .searchable(text: $suche, prompt: "Gemeinde, Strasse, Projekt")
        .refreshable { if teil == .parzellen { await modell.parzellenLaden() } else { await modell.radarLaden() } }
        .toolbar {
            if teil != .gesuche {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu("Filter", systemImage: "line.3.horizontal.decrease") {
                        Toggle("Nur gemerkte", isOn: $nurGemerkt)
                        if teil == .parzellen {
                            Toggle("Auch über Budget", isOn: $auchTeure)
                            Picker("Typ", selection: $typ) {
                                Text("Alle Typen").tag(String?.none)
                                ForEach(Parzelle.typen, id: \.code) { Text($0.name).tag(Optional($0.code)) }
                            }
                        }
                    }
                }
            }
        }
        .task(id: teil) {
            if teil == .parzellen { if !modell.parzellenGeladen { await modell.parzellenLaden() } }
            else if !modell.radarGeladen { await modell.radarLaden() }
        }
    }

    @ViewBuilder
    private func liste<E: Identifiable, Z: View>(_ eintraege: [E], geladen: Bool, @ViewBuilder zeile: @escaping (E) -> Z) -> some View {
        if !geladen { ProgressView().frame(minHeight: 240) }
        else if eintraege.isEmpty { ContentUnavailableView("Keine Einträge", systemImage: "dot.radiowaves.left.and.right", description: Text("Im Moment ist hier nichts offen, oder Suche und Filter sind zu eng.")) }
        else {
            HStack { Text(eintraege.count == 1 ? "1 Eintrag" : "\(eintraege.count) Einträge").font(.subheadline).monospacedDigit().foregroundStyle(Farbe.text2); Spacer() }
            ForEach(eintraege) { zeile($0).buttonStyle(.plain) }
        }
    }
}

extension Neubauprojekt {
    private static func spanne(_ a: Double?, _ b: Double?, _ f: (Double) -> String) -> String? {
        switch (a, b) {
        case (nil, nil): nil
        case let (a?, b?) where a != b: f(a) + " bis " + f(b)
        default: f((a ?? b)!)
        }
    }
    var preisSpanne: String? { Self.spanne(preisAb, preisBis) { Format.chf($0) }.map { "CHF " + $0 } }
    var zimmerSpanne: String? { Self.spanne(zimmerVon, zimmerBis, Format.zahl).map { $0 + " Zi" } }
    var flaechenSpanne: String? { Self.spanne(flaecheVon, flaecheBis, Format.zahl).map { $0 + " m²" } }
    var kurzfakten: String { [einheiten.map { "\($0) Einheiten" }, zimmerSpanne, bezug.map { "Bezug " + $0 }].compactMap { $0 }.joined(separator: " · ") }
}
extension Parzelle {
    var kurzfakten: String { [flaeche.map { Format.chf($0) + " m²" }, zone, landwert.map { "Land ca. " + Format.mio($0) }].compactMap { $0 }.joined(separator: " · ") }
}

private struct ProjektZeile: View {
    @Environment(AppModell.self) private var modell
    let p: Neubauprojekt
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Marke(p.phaseName, farbe: p.phase == "verkauf" ? Farbe.gruen : p.phase == "vormerkung" ? Farbe.akzent : Farbe.text2)
                    if p.kontaktSinnvoll, !p.schonKontaktiert { Marke("Kontakt sinnvoll", symbol: "phone.fill", farbe: Farbe.warm) }
                }
                Text(p.name).font(.headline)
                Text([p.gemeinde, p.adresse].compactMap { $0 }.joined(separator: ", ")).font(.subheadline).foregroundStyle(Farbe.text2)
                if let preis = p.preisSpanne { Text(preis).font(.subheadline.weight(.medium)).monospacedDigit() }
                if !p.kurzfakten.isEmpty { Text(p.kurzfakten).font(.footnote).foregroundStyle(Farbe.text2) }
            }
            Spacer(minLength: 0)
            VStack(spacing: 10) {
                ScoreRing(score: p.claudeScore)
                if modell.projektBewertungen.contains(where: { $0.neubauprojektId == p.id && $0.gemerkt == true }) {
                    Image(systemName: "bookmark.fill").foregroundStyle(Farbe.akzent).accessibilityLabel("Gemerkt")
                }
            }
        }
        .modifier(Zeilenkarte())
    }
}
private struct GesuchZeile: View {
    let g: Baugesuch
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Marke(g.einstufungEffektiv == "fokus" ? "Fokus" : "Prüfen", farbe: g.einstufungEffektiv == "fokus" ? Farbe.gruen : Farbe.gelb)
                if g.status == "beobachten" { Marke("Beobachtet", symbol: "eye.fill", farbe: Farbe.akzent) }
                Spacer()
                Text(Format.kurz(g.publiziertAm)).font(.footnote).monospacedDigit().foregroundStyle(Farbe.text2)
            }
            Text([g.gemeinde, g.adresse].compactMap { $0 }.joined(separator: ", ")).font(.headline)
            if let b = g.beschreibung { Text(b).font(.subheadline).foregroundStyle(Farbe.text2).lineLimit(3) }
            Text([g.kategorieName, g.wohnungen.map { "\($0) Wohnungen" }].compactMap { $0 }.joined(separator: " · ")).font(.footnote).foregroundStyle(Farbe.text2)
        }
        .modifier(Zeilenkarte())
    }
}
private struct ParzellenZeile: View {
    @Environment(AppModell.self) private var modell
    let p: Parzelle
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Marke(p.typName, farbe: p.typ == "unbebaut" ? Farbe.gruen : p.typ == "abbruch" ? Farbe.warm : Farbe.blau)
                    if p.status != "neu" { Marke(p.statusName) }
                }
                Text(p.name).font(.headline)
                Text(p.ortText).font(.subheadline).foregroundStyle(Farbe.text2)
                Text(p.kurzfakten).font(.footnote).monospacedDigit().foregroundStyle(Farbe.text2)
            }
            Spacer(minLength: 0)
            VStack(spacing: 10) {
                ScoreRing(score: p.score)
                if modell.parzellenBewertungen.contains(where: { $0.parzelleId == p.id && $0.gemerkt == true }) {
                    Image(systemName: "bookmark.fill").foregroundStyle(Farbe.akzent).accessibilityLabel("Gemerkt")
                }
            }
        }
        .modifier(Zeilenkarte())
    }
}
private struct Zeilenkarte: ViewModifier {
    func body(content: Content) -> some View {
        content.frame(maxWidth: .infinity, alignment: .leading).multilineTextAlignment(.leading)
            .padding(16).background(Farbe.karte, in: .rect(cornerRadius: 24)).contentShape(.rect)
            .accessibilityElement(children: .combine)
    }
}

// MARK: Details

/// Sterne pro Person, die eigenen sind antippbar
private struct PersonenSterne: View {
    @Environment(AppModell.self) private var modell
    let wert: (String) -> Int
    let setzen: (Int) -> Void
    var body: some View {
        ForEach(modell.profile) { p in
            HStack {
                Text(p.vorname).fontWeight(.medium).foregroundStyle(Color(person: p.farbe))
                Spacer()
                Sterne(wert: wert(p.id), farbe: Color(person: p.farbe), setzen: p.id == modell.userId && modell.darfSchreiben ? setzen : nil)
            }
            .frame(minHeight: 44)
        }
    }
}

private struct MerkenKnopf: ToolbarContent {
    let gemerkt: Bool
    let setzen: (Bool) -> Void
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Button(gemerkt ? "Nicht mehr merken" : "Merken", systemImage: gemerkt ? "bookmark.fill" : "bookmark") { setzen(!gemerkt) }
                .sensoryFeedback(.success, trigger: gemerkt)
        }
    }
}

struct ProjektDetail: View {
    @Environment(AppModell.self) private var modell
    let id: String
    var body: some View {
        ScrollView {
            if let p = modell.projekte.first(where: { $0.id == id }) {
                VStack(spacing: 16) {
                    Karte {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 6) {
                                Marke(p.phaseName, farbe: Farbe.akzent)
                                Text(p.name).font(.title2.bold())
                                Text([p.adresse, p.gemeinde].compactMap { $0 }.joined(separator: ", ")).foregroundStyle(Farbe.text2)
                            }
                            Spacer()
                            ScoreRing(score: p.claudeScore, groesse: 60)
                        }
                        if let f = p.claudeFazit { Text(f).font(.subheadline) }
                    }
                    if p.kontaktSinnvoll {
                        Karte(p.schonKontaktiert ? "Bereits kontaktiert" : "Kontaktaufnahme sinnvoll") {
                            Text([p.kontaktGrund, p.kontaktSinnvollSeit.map { "seit " + Format.lang($0) }].compactMap { $0 }.joined(separator: ", ")).font(.subheadline)
                        }
                    }
                    Karte("Eckdaten") {
                        ForEach(eckdaten(p), id: \.0) { Wertzeile(name: $0.0, wert: $0.1) }
                        if let u = (p.website ?? p.quelleUrl).flatMap(URL.init(string:)) { Link(destination: u) { Label("Website öffnen", systemImage: "safari") } }
                    }
                    Karte("Eure Bewertung") {
                        PersonenSterne(wert: { modell.projektBewertung(id, $0)?.sterne ?? 0 }) { n in Task { await modell.projektBewerten(id, sterne: n) } }
                        if let k = p.kurznotiz { Label(k, systemImage: "note.text").font(.subheadline) }
                        if let n = p.notiz { Text(n).font(.subheadline).foregroundStyle(Farbe.text2) }
                    }
                    ScoreKarte(titel: "Passt zu uns", detail: p.claudeScoreDetail)
                }
                .padding(16)
            }
        }
        .background { Hintergrund() }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if modell.darfSchreiben {
                MerkenKnopf(gemerkt: modell.projektBewertung(id, modell.userId)?.gemerkt ?? false) { g in Task { await modell.projektBewerten(id, gemerkt: g) } }
            }
        }
    }
    private func eckdaten(_ p: Neubauprojekt) -> [(String, String)] {
        let alle: [(String, String?)] = [
            ("Preis", p.preisSpanne), ("Zimmer", p.zimmerSpanne), ("Wohnfläche", p.flaechenSpanne), ("Einheiten", p.einheiten.map(String.init)),
            ("Bauart", p.typ), ("Bezug", p.bezug), ("Gebäuderegister", p.gwrText), ("Bauherr", p.bauherr), ("Vermarkter", p.vermarkter), ("Kontakt", p.kontakt),
        ]
        return alle.compactMap { n, w in w.map { (n, $0) } }
    }
}

struct GesuchDetail: View {
    @Environment(AppModell.self) private var modell
    let id: String
    var body: some View {
        ScrollView {
            if let g = modell.gesuche.first(where: { $0.id == id }) {
                VStack(spacing: 16) {
                    Karte {
                        Text([g.gemeinde, g.adresse].compactMap { $0 }.joined(separator: ", ")).font(.title2.bold())
                        if let b = g.beschreibung { Text(b) }
                        if let b = g.begruendung { Text(b).font(.subheadline).foregroundStyle(Farbe.text2) }
                    }
                    Karte("Publikation") {
                        let zeilen: [(String, String?)] = [
                            ("Art", g.kategorieName), ("Wohnungen", g.wohnungen.map(String.init)), ("Publiziert", g.publiziertAm.map(Format.lang)), ("Einsprache bis", g.fristBis.map(Format.lang)),
                            ("Bauherr", g.bauherr), ("Projektverfasser", g.projektverfasser),
                        ]
                        ForEach(zeilen.filter { $0.1 != nil }, id: \.0) { Wertzeile(name: $0.0, wert: $0.1 ?? "") }
                        if let u = g.url.flatMap(URL.init(string:)) { Link(destination: u) { Label("Amtliche Publikation", systemImage: "doc.text") } }
                    }
                    if modell.darfSchreiben {
                        Karte("Status") {
                            Picker("Status", selection: Binding(get: { g.status }, set: { s in Task { await modell.gesuchStatus(g, s) } })) {
                                Text("Neu").tag("neu"); Text("Gesichtet").tag("gesichtet"); Text("Beobachten").tag("beobachten"); Text("Irrelevant").tag("irrelevant")
                            }
                            .pickerStyle(.segmented)
                        }
                    }
                }
                .padding(16)
            }
        }
        .background { Hintergrund() }
        .navigationTitle("Baugesuch")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct ParzellenDetailAnsicht: View {
    @Environment(AppModell.self) private var modell
    let id: String
    @State private var detail: ParzellenDetail?

    var body: some View {
        ScrollView {
            if let p = modell.parzellen.first(where: { $0.id == id }) {
                VStack(spacing: 16) {
                    if let lat = p.lat, let lng = p.lng { karte(p, CLLocationCoordinate2D(latitude: lat, longitude: lng)) }
                    Karte {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 6) {
                                HStack { Marke(p.typName, farbe: Farbe.akzent); if let b = p.budgetName { Marke(b) } }
                                Text(p.name).font(.title2.bold())
                                Text(p.ortText).foregroundStyle(Farbe.text2)
                            }
                            Spacer()
                            ScoreRing(score: p.score, groesse: 60)
                        }
                        let zeilen: [(String, String?)] = [
                            ("Grundstück", p.flaeche.map { Format.chf($0) + " m²" }), ("Abtrennbar ca.", p.typ == "abparzellierung" ? p.teilflaeche.map { Format.chf($0) + " m²" } : nil),
                            ("Landwert ca.", p.landwert.map { Format.chf($0, praefix: true) }), ("Zone", p.zone),
                            ("Ausnützung", p.az.map { "AZ " + Format.zahl($0) + " %" } ?? p.bmz.map { "BMZ " + Format.zahl($0) }), ("Gefunden", p.gefundenAm.map(Format.lang)),
                        ]
                        ForEach(zeilen.filter { $0.1 != nil }, id: \.0) { Wertzeile(name: $0.0, wert: $0.1 ?? "") }
                        if let k = p.kurznotiz { Label(k, systemImage: "note.text").font(.subheadline) }
                    }
                    if modell.darfSchreiben {
                        Karte("Status") {
                            Picker("Status", selection: Binding(get: { p.status }, set: { s in Task { await modell.parzelleStatus(p, s) } })) {
                                ForEach(Parzelle.statusListe, id: \.code) { Text($0.name).tag($0.code) }
                            }
                            .buttonStyle(.glass)
                        }
                    }
                    Karte("Eure Bewertung") {
                        PersonenSterne(wert: { modell.parzellenBewertung(id, $0)?.sterne ?? 0 }) { n in Task { await modell.parzelleBewerten(id, sterne: n) } }
                    }
                    ScoreKarte(titel: "Passt zu uns", detail: detail?.scoreDetail)
                }
                .padding(16)
            }
        }
        .background { Hintergrund() }
        .navigationTitle("Parzelle")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if modell.darfSchreiben {
                MerkenKnopf(gemerkt: modell.parzellenBewertung(id, modell.userId)?.gemerkt ?? false) { g in Task { await modell.parzelleBewerten(id, gemerkt: g) } }
            }
        }
        .task {
            do {
                let a: Antwort<[ParzellenDetail]> = try await modell.db.lesen("parzellen", ["select": "umriss,score_detail", "id": "eq." + id])
                detail = a.wert.first
            } catch { modell.melden(error) }
        }
    }

    private func karte(_ p: Parzelle, _ mitte: CLLocationCoordinate2D) -> some View {
        Map(initialPosition: .region(MKCoordinateRegion(center: mitte, latitudinalMeters: 160, longitudinalMeters: 160))) {
            if let ringe = detail?.umriss?.ringe, !ringe.isEmpty {
                ForEach(ringe.indices, id: \.self) { i in
                    MapPolygon(coordinates: ringe[i].filter { $0.count >= 2 }.map { CLLocationCoordinate2D(latitude: $0[1], longitude: $0[0]) })
                        .foregroundStyle(Farbe.akzent.opacity(0.3)).stroke(Farbe.akzent, lineWidth: 3)
                }
            } else {
                Marker(p.name, coordinate: mitte)
            }
        }
        .mapStyle(.hybrid)
        .frame(height: 280)
        .clipShape(.rect(cornerRadius: 28))
    }
}
