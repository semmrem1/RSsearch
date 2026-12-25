import Charts
import MapKit
import SwiftUI

struct ObjektDetail: View {
    @Environment(AppModell.self) private var modell
    @Environment(\.openURL) private var oeffnen
    let id: String

    @State private var budgetDaten: ObjektBudgetDaten?
    @State private var bilder: [ObjektBild] = []
    @State private var snapshots: [Snapshot] = []
    @State private var aktivitaeten: [Aktivitaet] = []
    @State private var dokumente: [Dokument] = []
    @State private var faktoren: [Standortfaktor] = []
    @State private var erfassen = false
    @State private var bewerten = false

    var body: some View {
        Group {
            if let o = modell.objekt(id) { inhalt(o) }
            else { ContentUnavailableView("Objekt nicht gefunden", systemImage: "house.slash", description: Text("Es wurde zusammengeführt oder gelöscht.")) }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await laden()
            await modell.besuchMerken(id)
        }
    }

    private func inhalt(_ o: Objekt) -> some View {
        ScrollView {
            VStack(spacing: 16) {
                Galerie(urls: bilder.isEmpty ? [] : bilder.compactMap { $0.pfad.map(Supabase.bildURL) ?? URL(string: $0.quelleUrl) }, ersatz: o)
                VStack(spacing: 16) {
                    kopf(o)
                    if !o.istMiete { AmpelKarte(ampel: o.ampel(modell.basis, budgetDaten)) }
                    eckdaten(o)
                    if !o.istMiete, let t = Finanzen.tragbarkeit(preis: o.preisChf, modell.basis.haushalt, modell.profile, budgetDaten) {
                        FinanzKarte(t: t, haushalt: modell.basis.haushalt)
                        BudgetKarte(b: Finanzen.budget(preis: o.preisChf, modell.basis.haushalt, modell.profile, modell.basis.posten, budgetDaten, o.gemeindeSteuer))
                    }
                    BewertungsKarte(o: o, offen: $bewerten)
                    if !o.istMiete { ScoreKarte(titel: "Score im Detail", detail: o.scoreAutoDetail) }
                    lage(o)
                    verlauf(o)
                    aktivitaetenKarte(o)
                    quellen(o)
                    if !dokumente.isEmpty { dokumenteKarte }
                    if !faktoren.isEmpty { faktorenKarte }
                }
                .padding(.horizontal, 16)
            }
            .padding(.bottom, 24)
        }
        .ignoresSafeArea(edges: .top)
        .background { Farbe.grund.ignoresSafeArea() }
        .refreshable { await modell.objekteAuffrischen(); await laden() }
        .toolbar { werkzeuge(o) }
        .toolbarVisibility(.hidden, for: .tabBar)
        .sheet(isPresented: $erfassen) { AktivitaetBlatt(o: o) { await laden() } }
        .sheet(isPresented: $bewerten) { BewertungsBlatt(o: o) }
    }

    @ToolbarContentBuilder
    private func werkzeuge(_ o: Objekt) -> some ToolbarContent {
        let meine = o.bewertungen?[modell.userId ?? ""]
        ToolbarItemGroup(placement: .topBarTrailing) {
            if let u = o.direktQuelle?.url.flatMap(URL.init(string:)) {
                ShareLink(item: u, subject: Text(o.ortUndAdresse), message: Text("\(o.ortUndAdresse), \(o.preisText)"))
            }
            if modell.darfSchreiben {
                Menu("Stufe wechseln", systemImage: "arrow.triangle.branch") { StufenMenue(o: o) }
            }
        }
        if modell.darfSchreiben {
            ToolbarItemGroup(placement: .bottomBar) {
                let fav = meine?.favorit ?? false
                Button(fav ? "Kein Favorit" : "Favorit", systemImage: fav ? "heart.fill" : "heart") { Task { await modell.favorit(o, !fav) } }
                    .sensoryFeedback(.success, trigger: fav)
                let un = meine?.uninteressant ?? false
                Button(un ? "Doch interessant" : "Uninteressant", systemImage: un ? "hand.thumbsdown.fill" : "hand.thumbsdown") { Task { await modell.uninteressant(o, !un) } }
                Button("Bewerten", systemImage: "star") { bewerten = true }
                Button("Notiz", systemImage: "square.and.pencil") { erfassen = true }
            }
            ToolbarSpacer(.flexible, placement: .bottomBar)
        }
        if let q = o.direktQuelle, let u = q.url.flatMap(URL.init(string:)) {
            ToolbarItem(placement: .bottomBar) {
                Button { oeffnen(u) } label: { Text("Inserat").fontWeight(.semibold).padding(.horizontal, 6) }
                    .buttonStyle(.glassProminent)
                    .accessibilityHint("Öffnet das Inserat bei \(q.makler)")
            }
        }
    }

    private func kopf(_ o: Objekt) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Marke(o.stufeName, farbe: Farbe.akzent)
                Marke(Format.markt(o.marktStatus, seit: o.offlineSeit, miete: o.istMiete), farbe: o.marktStatus == "aktiv" ? Farbe.gruen : Farbe.warm)
            }
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(o.preisText).font(.system(.largeTitle, design: .rounded, weight: .bold)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
                    if o.preisGesenkt, let alt = o.preisVorherChf, let neu = o.preisChf {
                        Text("Vorher \(Format.chf(alt)) (\(Format.veraenderung(neu - alt, alt)))").font(.subheadline).monospacedDigit().foregroundStyle(Farbe.gruen)
                    }
                }
                Spacer(minLength: 8)
                if !o.istMiete { ScoreRing(score: o.scoreAuto, groesse: 64) }
            }
            Text(o.titel ?? "\(o.zimmer.map { Format.zahl($0) + "-Zimmer-" } ?? "")\(o.typName)").font(.title3.weight(.semibold))
            Text([o.adresse ?? "Adresse noch nicht publiziert", [o.plz, o.ort].compactMap { $0 }.joined(separator: " "), o.lageHinweis].compactMap { $0 }.joined(separator: ", "))
                .foregroundStyle(Farbe.text2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func eckdaten(_ o: Objekt) -> some View {
        let m2 = o.preisChf.flatMap { p in o.flaecheM2.map { f in f > 0 ? (o.istMiete ? p * 12 : p) / f : 0 } }
        let pendeln = modell.profile.compactMap { p in o.pendelzeiten?[p.id].map { "\(p.vorname) \($0.minuten) Min." } }.joined(separator: ", ")
        let zeilen: [(String, String?)] = [
            ("Zimmer", o.zimmer.map(Format.zahl)), ("Wohnfläche", o.flaecheM2.map { Format.zahl($0) + " m²" }), ("Grundstück", o.grundstueckM2.map { Format.zahl($0) + " m²" }),
            (o.istMiete ? "Miete pro m² und Jahr" : "Preis pro m²", m2.map { Format.chf($0, praefix: true) }), ("Nebenkosten", o.nebenkostenChf.map { Format.chf($0, praefix: true) + " / Mt" }),
            ("Verfügbar ab", o.verfuegbarAb), ("Baujahr", o.baujahr.map(String.init)), ("Heizung", o.heizung), ("Am Markt", o.tageAmMarkt.map { $0 == 1 ? "1 Tag" : "\($0) Tage" }),
            ("Pendeln ÖV", pendeln.isEmpty ? nil : pendeln), ("Steuerfuss", o.steuerfuss.map { Format.zahl($0) + " %" + (o.gemeinde.map { " (" + $0 + ")" } ?? "") }),
        ]
        return Karte("Eckdaten") {
            ForEach(zeilen.filter { $0.1 != nil }, id: \.0) { Wertzeile(name: $0.0, wert: $0.1 ?? "") }
            if let n = o.notizen { Text(n).font(.subheadline) }
        }
    }

    @ViewBuilder private func lage(_ o: Objekt) -> some View {
        if let lat = o.lat, let lng = o.lng {
            let ort = CLLocationCoordinate2D(latitude: lat, longitude: lng)
            let genau = o.geoGenauigkeit != "ort"
            let weite: CLLocationDistance = genau ? 700 : 4000
            Karte("Lage") {
                Map(initialPosition: .region(MKCoordinateRegion(center: ort, latitudinalMeters: weite, longitudinalMeters: weite)), interactionModes: [.zoom, .pan]) {
                    if genau { Marker(o.adresse ?? o.ort, systemImage: "house.fill", coordinate: ort).tint(Farbe.akzent) }
                    else { MapCircle(center: ort, radius: 700).foregroundStyle(Farbe.akzent.opacity(0.2)).stroke(Farbe.akzent, lineWidth: 2) }
                }
                .frame(height: 220).clipShape(.rect(cornerRadius: 18))
                if !genau { Text("Nur der Ort ist bekannt, die Position ist ungefähr.").font(.footnote).foregroundStyle(Farbe.text2) }
                Button("In Karten öffnen", systemImage: "arrow.triangle.turn.up.right.diamond") {
                    let k = MKMapItem(location: CLLocation(latitude: lat, longitude: lng), address: nil)
                    k.name = o.ortUndAdresse
                    k.openInMaps()
                }
                .buttonStyle(.glass)
            }
        }
    }

    @ViewBuilder private func verlauf(_ o: Objekt) -> some View {
        let punkte = snapshots.reversed().compactMap { s -> (id: Int, tag: Date, wert: Double)? in
            guard s.typ == "preis" || s.typ == "erfasst", let w = s.neu.flatMap(Double.init), let d = Format.datum(s.datum) else { return nil }
            return (s.id, d, w)
        }
        if punkte.count >= 2, let letzter = punkte.last {
            let alle = punkte.map { ($0.tag, $0.wert) } + [(max(Date.now, letzter.tag), letzter.wert)]
            let tief = alle.map(\.1).min()! * 0.97, hoch = alle.map(\.1).max()! * 1.02
            Karte("Preisverlauf") {
                Chart {
                    ForEach(alle.indices, id: \.self) { i in
                        LineMark(x: .value("Datum", alle[i].0), y: .value("Preis", alle[i].1)).interpolationMethod(.stepEnd).foregroundStyle(Farbe.akzent).lineStyle(StrokeStyle(lineWidth: 2.5))
                    }
                    ForEach(punkte, id: \.id) { p in
                        PointMark(x: .value("Datum", p.tag), y: .value("Preis", p.wert)).foregroundStyle(Farbe.akzent)
                            .annotation(position: .top, overflowResolution: .init(x: .fit, y: .fit)) { Text(o.istMiete ? Format.chf(p.wert) : Format.mio(p.wert)).font(.caption).monospacedDigit() }
                    }
                }
                .chartYScale(domain: tief...hoch)
                .chartYAxis(.hidden)
                .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { AxisValueLabel(format: .dateTime.day().month(.abbreviated).locale(Locale(identifier: "de_CH"))) } }
                .frame(height: 170)
            }
        }
    }

    private func aktivitaetenKarte(_ o: Objekt) -> some View {
        Karte("Aktivitäten") {
            if aktivitaeten.isEmpty { Text("Noch keine Aktivitäten.").foregroundStyle(Farbe.text2) }
            ForEach(aktivitaeten.prefix(20)) { a in
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(a.titel).fontWeight(.medium)
                        Spacer()
                        Text([modell.profil(a.userId)?.vorname, Format.mitZeit(a.datum)].compactMap { $0 }.joined(separator: ", ")).font(.caption).monospacedDigit().foregroundStyle(Farbe.text2)
                    }
                    if let t = a.text { Text(t).font(.subheadline) }
                    if let f = a.faelligAm {
                        Button { erledigt(a) } label: {
                            Label(a.erledigt ? "Erledigt" : "Fällig " + Format.mitZeit(f), systemImage: a.erledigt ? "checkmark.circle.fill" : "circle").font(.subheadline)
                                .frame(minHeight: 44)
                        }
                        .buttonStyle(.plain).foregroundStyle(a.erledigt ? Farbe.text2 : Farbe.akzent)
                        .disabled(!modell.darfSchreiben)
                    }
                }
                Divider().opacity(a.id == aktivitaeten.prefix(20).last?.id ? 0 : 1)
            }
        }
    }

    private func quellen(_ o: Objekt) -> some View {
        Karte("Quellen und Makler") {
            ForEach(o.quellen ?? []) { q in
                VStack(alignment: .leading, spacing: 3) {
                    if q.urlDirekt == true, let u = q.url.flatMap(URL.init(string:)) { Link(destination: u) { Label(q.makler, systemImage: "arrow.up.right.square") }.fontWeight(.medium) }
                    else { Text(q.makler).fontWeight(.medium) }
                    if let k = q.kontakt { Text(k).font(.subheadline).textSelection(.enabled) }
                    Text([Format.markt(q.status, seit: q.offlineSeit, miete: o.istMiete), "zuletzt " + Format.kurz(q.zuletztGesehen)].joined(separator: " · ")).font(.footnote).foregroundStyle(Farbe.text2)
                }
            }
        }
    }

    private var dokumenteKarte: some View {
        Karte("Dokumente") {
            ForEach(dokumente) { d in
                Button {
                    Task { do { oeffnen(try await modell.db.dokumentLink(d.storagePath)) } catch { modell.melden(error) } }
                } label: {
                    HStack {
                        Label(d.name, systemImage: "doc.text").lineLimit(1)
                        Spacer()
                        Text(Format.kurz(d.createdAt)).font(.footnote).foregroundStyle(Farbe.text2)
                    }
                    .frame(minHeight: 36)
                }
            }
        }
    }

    private var faktorenKarte: some View {
        Karte("Standort") {
            ForEach(faktoren) { f in
                let farbe = f.bewertung == "positiv" ? Farbe.gruen : f.bewertung == "negativ" ? Farbe.warm : Farbe.text2
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: f.bewertung == "positiv" ? "plus.circle.fill" : f.bewertung == "negativ" ? "minus.circle.fill" : "circle").foregroundStyle(farbe).accessibilityLabel(f.bewertung)
                    VStack(alignment: .leading) {
                        Text(f.titel).fontWeight(.medium)
                        if let t = f.text { Text(t).font(.subheadline).foregroundStyle(Farbe.text2) }
                    }
                }
            }
        }
    }

    private func erledigt(_ a: Aktivitaet) {
        Task {
            if await modell.schreiben({ try await $0.aendern("aktivitaeten", id: String(a.id), ["erledigt": .bool(!a.erledigt)]) }) { await laden() }
        }
    }

    private func laden() async {
        let db = modell.db
        let f = ["objekt_id": "eq." + id]
        do {
            async let b: Antwort<[ObjektBudgetZeile]> = db.lesen("objekt_budget", f.merging(["select": "daten"]) { $1 })
            async let i: Antwort<[ObjektBild]> = db.lesen("objekt_bilder", f.merging(["fehler": "is.null", "order": "sort,created_at"]) { $1 })
            async let s: Antwort<[Snapshot]> = db.lesen("snapshots", f.merging(["order": "datum.desc"]) { $1 })
            async let a: Antwort<[Aktivitaet]> = db.lesen("aktivitaeten", f.merging(["order": "datum.desc"]) { $1 })
            async let d: Antwort<[Dokument]> = db.lesen("dokumente", f.merging(["order": "created_at.desc"]) { $1 })
            async let l: Antwort<[Standortfaktor]> = db.lesen("standortfaktoren", f.merging(["order": "id"]) { $1 })
            budgetDaten = try await b.wert.first?.daten
            bilder = try await i.wert
            snapshots = try await s.wert
            aktivitaeten = try await a.wert
            dokumente = try await d.wert
            faktoren = try await l.wert
        } catch { modell.melden(error) }
    }
}

// MARK: Bausteine

private struct Galerie: View {
    let urls: [URL]
    let ersatz: Objekt
    @State private var seite: Int? = 0
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                if urls.isEmpty { Bild(ersatz).containerRelativeFrame(.horizontal).id(0) }
                ForEach(urls.indices, id: \.self) { i in Bild([urls[i]]).containerRelativeFrame(.horizontal).id(i) }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $seite)
        .scrollIndicators(.hidden)
        .frame(height: 400)
        .overlay(alignment: .bottomTrailing) {
            if urls.count > 1 {
                Text("\((seite ?? 0) + 1) von \(urls.count)").font(.footnote.weight(.semibold)).monospacedDigit()
                    .padding(.horizontal, 12).padding(.vertical, 7).glassEffect(.regular, in: .capsule).padding(16)
            }
        }
    }
}

struct AmpelKarte: View {
    let ampel: Ampel
    @State private var offen = false
    var body: some View {
        Karte {
            Button { withAnimation(.snappy) { offen.toggle() } } label: {
                HStack(spacing: 14) {
                    Image(systemName: ampel.stufe.symbol).font(.largeTitle).foregroundStyle(ampel.stufe.farbe)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ampel.stufe.name).font(.title3.weight(.semibold))
                        Text(kurz).font(.subheadline).foregroundStyle(Farbe.text2)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down").rotationEffect(.degrees(offen ? 180 : 0)).foregroundStyle(Farbe.text2)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityHint(offen ? "Prüfungen ausblenden" : "Alle Prüfungen zeigen")
            if offen {
                ForEach(ampel.pruefungen) { p in
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: p.stufe.symbol).font(.caption.bold()).foregroundStyle(p.stufe.farbe)
                            .frame(width: 26, height: 26).background(p.stufe.farbe.opacity(0.14), in: .circle)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(p.name).font(.subheadline.weight(.semibold))
                            Text(p.text).font(.subheadline).foregroundStyle(Farbe.text2)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
    private var kurz: String {
        let kritisch = ampel.pruefungen.filter { $0.stufe == .rot || $0.stufe == .gelb }.map(\.name)
        if !kritisch.isEmpty { return kritisch.joined(separator: ", ") }
        return ampel.stufe == .gruen ? "Tragbar, Budget im Plus, keine Einwände" : "Noch keine Bewertung und kein Budget"
    }
}

private struct FinanzKarte: View {
    let t: Tragbarkeit
    let haushalt: Haushalt
    var body: some View {
        Karte("Finanzierung") {
            HStack(alignment: .top, spacing: 12) {
                sicht("Bank", t.bank, "kalk. \(Format.zahl(t.bank.zins))\u{00A0}%", farbe)
                sicht("Effektiv", t.effektiv, "Zins \(Format.zahl(t.effektiv.zins)) %", nil)
            }
            if let q = t.bank.quote {
                VStack(alignment: .leading, spacing: 6) {
                    ProgressView(value: min(q, 0.6), total: 0.6).tint(farbe)
                    Text("\(Format.prozent(q)) vom Einkommen, Grenze der Bank \(Format.zahl(haushalt.tragbarkeitMax)) %").font(.footnote).foregroundStyle(Farbe.text2)
                }
            }
            Divider()
            Wertzeile(name: "Eigenkapital", wert: Format.chf(t.ekEingesetzt, praefix: true), farbe: t.ekZuTief ? Farbe.warm : nil)
            Wertzeile(name: "Hypothek", wert: Format.chf(t.hypothek, praefix: true))
            Wertzeile(name: "Belehnung", wert: Format.prozent(t.belehnung), farbe: t.ekZuTief ? Farbe.warm : nil)
            Wertzeile(name: "Kaufnebenkosten", wert: Format.chf(t.kaufnebenkosten, praefix: true))
            Wertzeile(name: "Mittelbedarf beim Kauf", wert: Format.chf(t.mittelbedarf, praefix: true), fett: true)
        }
    }
    private var farbe: Color {
        switch t.bank.stufe {
        case .ok: Farbe.gruen
        case .knapp: Farbe.gelb
        case .nein: Farbe.warm
        case .unbekannt: Farbe.text2
        }
    }
    private func sicht(_ name: String, _ s: Sicht, _ zusatz: String, _ farbe: Color?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(name).font(.footnote.weight(.medium)).foregroundStyle(Farbe.text2)
            Text(Format.chf(s.kosten / 12)).font(.title2.bold()).monospacedDigit().foregroundStyle(farbe ?? .primary)
            Text("CHF pro Monat, " + zusatz).font(.caption).foregroundStyle(Farbe.text2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14).background(Farbe.flaeche.opacity(0.6), in: .rect(cornerRadius: 18))
        .accessibilityElement(children: .combine)
    }
}

private struct BudgetKarte: View {
    let b: Budget
    @State private var offen = false
    var body: some View {
        Karte("Budget pro Monat") {
            if !b.vollstaendig {
                Text("Nettolöhne und Pensen in den Einstellungen der Web-App erfassen.").font(.subheadline).foregroundStyle(Farbe.text2)
            } else {
                Wertzeile(name: "Einkommen", wert: Format.chf(b.einkommen))
                Wertzeile(name: "Wohnkosten", wert: "-" + Format.chf(b.wohnen))
                Wertzeile(name: "Ausgaben", wert: "-" + Format.chf(b.ausgabenTotal))
                if offen {
                    ForEach(b.ausgaben) { Wertzeile(name: $0.name + ($0.geschaetzt ? " (geschätzt)" : ""), wert: Format.chf($0.betrag)).padding(.leading, 14) }
                }
                Button(offen ? "Ausgaben ausblenden" : "Ausgaben zeigen") { withAnimation(.snappy) { offen.toggle() } }.font(.subheadline)
                Divider()
                Wertzeile(name: b.ueberschuss < 0 ? "Fehlbetrag" : "Überschuss", wert: Format.chf(abs(b.ueberschuss), praefix: true) + (b.sparquote.map { " (" + Format.prozent($0) + ")" } ?? ""),
                          farbe: b.ueberschuss < 0 ? Farbe.warm : (b.sparquote ?? 0) < 0.1 ? Farbe.gelb : Farbe.gruen, fett: true)
            }
        }
    }
}

struct ScoreKarte: View {
    let titel: String
    let detail: ScoreDetail?
    var body: some View {
        if let detail, let faktoren = detail.faktoren, !faktoren.isEmpty {
            Karte(titel) {
                if let f = detail.fazit { Text(f).font(.subheadline.weight(.medium)) }
                ForEach(faktoren, id: \.name) { f in
                    let anteil = f.max > 0 ? min(1, max(0, f.punkte / f.max)) : 0
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text(f.name).font(.subheadline.weight(.medium))
                            Spacer()
                            Text("\(Format.zahl(Format.runden(f.punkte * 10) / 10)) / \(Format.zahl(f.max))").font(.subheadline).monospacedDigit().foregroundStyle(Farbe.text2)
                        }
                        ProgressView(value: anteil).tint(anteil >= 0.7 ? Farbe.gruen : anteil >= 0.4 ? Farbe.gelb : Farbe.warm)
                        if let t = f.text { Text(t).font(.footnote).foregroundStyle(Farbe.text2) }
                    }
                    .accessibilityElement(children: .combine)
                }
                if let h = detail.hinweise, !h.isEmpty { Text(h.joined(separator: " · ")).font(.footnote.weight(.medium)).foregroundStyle(Farbe.warm) }
            }
        }
    }
}

private struct BewertungsKarte: View {
    @Environment(AppModell.self) private var modell
    let o: Objekt
    @Binding var offen: Bool
    var body: some View {
        Karte("Eure Bewertung") {
            ForEach(modell.profile) { p in
                HStack(spacing: 10) {
                    Text(p.vorname).fontWeight(.medium).foregroundStyle(Color(person: p.farbe))
                    let b = o.bewertungen?[p.id]
                    if b?.favorit == true { Image(systemName: "heart.fill").foregroundStyle(Farbe.akzent).accessibilityLabel("Favorit") }
                    if b?.uninteressant == true { Image(systemName: "hand.thumbsdown.fill").foregroundStyle(Farbe.warm).accessibilityLabel("Uninteressant") }
                    Spacer()
                    Sterne(wert: b?.sterne ?? 0, farbe: Color(person: p.farbe))
                    Text(o.kriterienScores?[p.id].map { String(format: "%.1f", $0) } ?? "–").font(.headline).monospacedDigit().frame(width: 34, alignment: .trailing)
                        .accessibilityLabel("Kriterien " + (o.kriterienScores?[p.id].map { String(format: "%.1f", $0) } ?? "offen"))
                }
            }
            if o.uneinig { Label("Ihr liegt deutlich auseinander. Dieses Objekt lohnt ein Gespräch.", systemImage: "bubble.left.and.bubble.right").font(.subheadline).foregroundStyle(Farbe.gelb) }
            Button(modell.darfSchreiben ? "Kriterien und Notiz bearbeiten" : "Kriterien ansehen", systemImage: "slider.horizontal.3") { offen = true }.buttonStyle(.glass)
        }
    }
}

struct BewertungsBlatt: View {
    @Environment(AppModell.self) private var modell
    @Environment(\.dismiss) private var schliessen
    let o: Objekt
    @State private var kriterien: [Kriterium] = []
    @State private var werte: [KriterienBewertung] = []
    @State private var gewichte: [KriteriumGewicht] = []
    @State private var bewertungen: [Bewertung] = []
    @State private var notiz = ""
    @State private var sterne = 0
    @State private var geladen = false

    private func wert(_ user: String, _ code: String) -> Int { werte.first { $0.userId == user && $0.kriterium == code }?.wert ?? 0 }
    /// Gewichteter Durchschnitt nach dem Score-Modell der Person, ohne Eintrag gilt Gewicht 5
    private func schnitt(_ user: String) -> Double? {
        let paare = werte.filter { $0.userId == user }.map { w in (Double(w.wert), gewichte.first { $0.userId == user && $0.kriterium == w.kriterium }?.gewicht ?? 5) }
        let summe = paare.reduce(0) { $0 + $1.1 }
        return summe > 0 ? paare.reduce(0) { $0 + $1.0 * $1.1 } / summe : nil
    }

    var body: some View {
        NavigationStack {
            Form {
                if !geladen { ProgressView().frame(maxWidth: .infinity) }
                else {
                    if modell.darfSchreiben {
                        Section("Dein Gefühl") {
                            Sterne(wert: sterne) { n in
                                let alt = sterne
                                sterne = n
                                Task { if !(await modell.bewerten(o.id, ["sterne": .ganz(n)])) { sterne = alt } }
                            }
                            TextField("Notiz, für beide sichtbar", text: $notiz, axis: .vertical).lineLimit(2...6)
                        }
                    }
                    Section {
                        ForEach(kriterien) { k in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(k.name).fontWeight(.medium)
                                if let b = k.beschreibung { Text(b).font(.footnote).foregroundStyle(Farbe.text2) }
                                ForEach(modell.profile) { p in
                                    if p.id == modell.userId, modell.darfSchreiben { Punkte(wert: wert(p.id, k.code), farbe: Color(person: p.farbe)) { setzen(k.code, $0) } }
                                    else { Text("\(p.vorname): \(wert(p.id, k.code) > 0 ? "\(wert(p.id, k.code)) von 5" : "offen")").font(.footnote).foregroundStyle(Color(person: p.farbe)) }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    } header: { Text("Kriterien, 1 schlecht bis 5 sehr gut") } footer: {
                        Text(modell.profile.map { "\($0.vorname) \(schnitt($0.id).map { String(format: "%.1f", $0) } ?? "–")" }.joined(separator: " · "))
                    }
                    ForEach(bewertungen.filter { $0.userId != modell.userId && !($0.kommentar ?? "").isEmpty }, id: \.userId) { b in
                        Section("Notiz von \(modell.profil(b.userId)?.vorname ?? "?")") { Text(b.kommentar ?? "") }
                    }
                }
            }
            .navigationTitle("Bewertung")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Fertig", systemImage: "checkmark") { fertig() } }
            }
            // Wischen würde eine getippte Notiz verlieren
            .interactiveDismissDisabled(geladen && notiz != meineNotiz)
        }
        .task {
            await laden()
            sterne = bewertungen.first { $0.userId == modell.userId }?.sterne ?? 0
            notiz = meineNotiz
        }
    }

    private var meineNotiz: String { bewertungen.first { $0.userId == modell.userId }?.kommentar ?? "" }

    private func fertig() {
        let neu = notiz.trimmingCharacters(in: .whitespacesAndNewlines)
        guard geladen, modell.darfSchreiben, neu != meineNotiz else { return schliessen() }
        Task { if await modell.bewerten(o.id, ["kommentar": JSONWert(neu.isEmpty ? nil : neu)]) { schliessen() } }
    }

    private func laden() async {
        let db = modell.db
        do {
            async let k: Antwort<[Kriterium]> = db.lesen("kriterien", ["order": "sort"])
            async let w: Antwort<[KriterienBewertung]> = db.lesen("kriterien_bewertungen", ["objekt_id": "eq." + o.id])
            async let g: Antwort<[KriteriumGewicht]> = db.lesen("kriterien_gewichte")
            async let b: Antwort<[Bewertung]> = db.lesen("bewertungen", ["objekt_id": "eq." + o.id])
            kriterien = try await k.wert
            werte = try await w.wert
            gewichte = try await g.wert
            bewertungen = try await b.wert
            geladen = true
        } catch { modell.melden(error) }
    }

    private func setzen(_ code: String, _ v: Int) {
        guard let ich = modell.userId else { return }
        let alt = werte
        werte.removeAll { $0.userId == ich && $0.kriterium == code }
        if v > 0 { werte.append(KriterienBewertung(userId: ich, kriterium: code, wert: v)) }
        Task {
            let ok = await modell.schreiben {
                if v == 0 { try await $0.loeschen("kriterien_bewertungen", ["objekt_id": "eq." + o.id, "user_id": "eq." + ich, "kriterium": "eq." + code]) }
                else { try await $0.upsert("kriterien_bewertungen", ["objekt_id": .text(o.id), "user_id": .text(ich), "kriterium": .text(code), "wert": .ganz(v), "updated_at": .text(Format.iso(.now))], konflikt: "objekt_id,user_id,kriterium") }
            }
            if ok { await modell.objekteAuffrischen() } else { werte = alt }
        }
    }
}

/// Auswahl 1 bis 5, nochmals tippen löscht den Wert
private struct Punkte: View {
    let wert: Int
    let farbe: Color
    let setzen: (Int) -> Void
    var body: some View {
        HStack(spacing: 8) {
            ForEach(1...5, id: \.self) { n in
                Button { setzen(n == wert ? 0 : n) } label: {
                    Text(String(n)).font(.headline).monospacedDigit()
                        .foregroundStyle(n <= wert ? Farbe.karte : .primary)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(n <= wert ? farbe : Farbe.flaeche, in: .rect(cornerRadius: 14))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(n) von 5")
                .accessibilityAddTraits(n == wert ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: wert)
    }
}

private struct AktivitaetBlatt: View {
    @Environment(AppModell.self) private var modell
    @Environment(\.dismiss) private var schliessen
    let o: Objekt
    let gespeichert: () async -> Void
    @State private var typ = "notiz"
    @State private var text = ""
    @State private var mitTermin = false
    @State private var termin = Date.now.addingTimeInterval(86400)
    @State private var laeuft = false

    var body: some View {
        NavigationStack {
            Form {
                Picker("Art", selection: $typ) { ForEach(AppModell.aktivitaetsTypen, id: \.code) { Text($0.name).tag($0.code) } }
                Section { TextField("Was ist passiert?", text: $text, axis: .vertical).lineLimit(4...10) } footer: { Text("Die andere Person erhält eine Push-Nachricht der Web-App. Mit @Name nur die erwähnte.") }
                Section {
                    Toggle("Fällig am", isOn: $mitTermin.animation())
                    if mitTermin { DatePicker("Datum", selection: $termin).environment(\.locale, Locale(identifier: "de_CH")) }
                }
            }
            .navigationTitle("Aktivität")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen", systemImage: "xmark") { schliessen() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern", systemImage: "checkmark") {
                        laeuft = true
                        Task {
                            if await modell.aktivitaetErfassen(o, typ: typ, text: text.trimmingCharacters(in: .whitespacesAndNewlines), faellig: mitTermin ? termin : nil) {
                                await gespeichert()
                                schliessen()
                            }
                            laeuft = false
                        }
                    }
                    .disabled(laeuft || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .interactiveDismissDisabled(!text.isEmpty)
        }
        .presentationDetents([.medium, .large])
    }
}
