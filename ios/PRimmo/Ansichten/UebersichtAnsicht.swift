import SwiftUI

struct UebersichtAnsicht: View {
    @Environment(AppModell.self) private var modell

    private var topTreffer: [Objekt] {
        modell.kaufobjekte
            .filter { $0.marktStatus == "aktiv" && $0.stufePhase != 9 && !$0.istAbgesagtOderDublette && $0.scoreAuto != nil }
            .sorted { ($0.scoreAuto ?? 0) > ($1.scoreAuto ?? 0) }
            .prefix(6).map { $0 }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                OfflineHinweis()
                if !modell.geladen {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 300)
                } else {
                    if !topTreffer.isEmpty { karussell }
                    kennzahlen
                    if !modell.termine.isEmpty { naechsteSchritte }
                    neuigkeiten
                    uneinig
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .background { Hintergrund() }
        .navigationTitle("Übersicht")
        .refreshable { await modell.laden() }
    }

    private var karussell: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Top-Treffer").font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
            ScrollView(.horizontal) {
                LazyHStack(spacing: 14) {
                    ForEach(topTreffer) { o in
                        NavigationLink(value: Ziel.objekt(o.id)) { TopKarte(o: o) }
                            .buttonStyle(.plain)
                            .containerRelativeFrame(.horizontal) { breite, _ in breite * 0.86 }
                            .scrollTransition(axis: .horizontal) { inhalt, phase in
                                inhalt.scaleEffect(phase.isIdentity ? 1 : 0.95)
                            }
                    }
                }
                .scrollTargetLayout()
            }
            .scrollIndicators(.hidden)
            .scrollTargetBehavior(.viewAligned)
            .scrollClipDisabled()
            .frame(height: 330)
        }
    }

    private var kennzahlen: some View {
        let kauf = modell.kaufobjekte
        let grenze = Date.now.addingTimeInterval(-7 * 86400)
        let preise = modell.snapshots.filter { $0.typ == "preis" && (Format.datum($0.datum) ?? .distantPast) >= grenze }
        let gesenkt = preise.filter { (Double($0.neu ?? "") ?? 0) < (Double($0.alt ?? "") ?? 0) }.count
        let besichtigungen = kauf.filter { $0.stufeCode == "besichtigung_geplant" }.count
        return LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], spacing: 12) {
            Kennzahl(name: "Aktive Inserate", symbol: "house", wert: kauf.filter { $0.marktStatus == "aktiv" }.count, zusatz: "von \(kauf.count) erfassten")
            Kennzahl(name: "Neu heute", symbol: "sparkles", wert: kauf.filter { Format.istHeute($0.erstmalsGesehen) }.count, zusatz: "vom täglichen Lauf")
            Kennzahl(name: "Preisänderungen", symbol: "chart.line.downtrend.xyaxis", wert: preise.count, zusatz: "\(gesenkt) gesenkt, 7 Tage")
            NavigationLink(value: Ziel.pipeline) {
                Kennzahl(name: "Im Prozess", symbol: "arrow.triangle.branch", wert: kauf.filter { (2...5).contains($0.stufePhase) }.count, zusatz: besichtigungen == 1 ? "1 Besichtigung geplant" : "\(besichtigungen) Besichtigungen geplant")
            }
            .buttonStyle(.plain)
        }
    }

    private var naechsteSchritte: some View {
        Karte("Nächste Schritte") {
            ForEach(modell.termine) { t in
                NavigationLink(value: Ziel.objekt(t.objektId)) {
                    HStack(spacing: 14) {
                        let d = Format.datum(t.faelligAm) ?? .now
                        VStack(spacing: 0) {
                            Text(Format.wochentag(d)).font(.caption).foregroundStyle(Farbe.text2)
                            Text(String(Calendar.current.component(.day, from: d))).font(.title3.bold()).monospacedDigit()
                        }
                        .frame(width: 48, height: 48)
                        .background(Farbe.akzent.opacity(0.12), in: .rect(cornerRadius: 14))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(t.titel).fontWeight(.medium)
                            Text([modell.objekt(t.objektId)?.ort, modell.profil(t.userId)?.vorname, Format.zeit(d)].compactMap { $0 }.joined(separator: " · "))
                                .font(.subheadline).foregroundStyle(Farbe.text2)
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var neuigkeiten: some View {
        let eintraege = modell.snapshots.filter { $0.typ != "bestaetigt" && modell.objekt($0.objektId) != nil }.prefix(8)
        return Karte("Neu und geändert") {
            if eintraege.isEmpty { Text("Noch keine Ereignisse.").foregroundStyle(Farbe.text2) }
            ForEach(eintraege) { s in
                if let o = modell.objekt(s.objektId) {
                    NavigationLink(value: Ziel.objekt(o.id)) { NeuigkeitZeile(s: s, o: o) }.buttonStyle(.plain)
                }
            }
        }
    }

    @ViewBuilder private var uneinig: some View {
        let liste = modell.kaufobjekte.filter { $0.stufePhase != 9 && $0.uneinig }
        if !liste.isEmpty {
            Karte("Ihr seid euch uneinig") {
                ForEach(liste) { o in
                    NavigationLink(value: Ziel.objekt(o.id)) {
                        HStack {
                            Text(o.ortUndAdresse).lineLimit(1)
                            Spacer(minLength: 12)
                            Text(modell.profile.map { p in
                                p.kuerzel + " " + (o.kriterienScores?[p.id].map { String(format: "%.1f", $0) } ?? o.bewertungen?[p.id].map { "\($0.sterne)★" } ?? "–")
                            }.joined(separator: " / "))
                            .monospacedDigit().foregroundStyle(Farbe.text2)
                        }
                        .font(.subheadline)
                        .frame(minHeight: 32)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

struct OfflineHinweis: View {
    @Environment(AppModell.self) private var modell
    var body: some View {
        if let stand = modell.offlineStand {
            Label("Keine Verbindung. Stand \(Format.mitZeit(Format.iso(stand)))", systemImage: "wifi.slash")
                .font(.subheadline).foregroundStyle(Farbe.gelb)
        }
    }
}

/// Grosse Bildkarte mit Glasleiste
struct TopKarte: View {
    @Environment(AppModell.self) private var modell
    let o: Objekt
    var body: some View {
        let ampel = modell.ampel(o).stufe
        Bild(o)
            .overlay(alignment: .topLeading) {
                Label(ampel.name, systemImage: ampel.symbol)
                    .font(.footnote.weight(.semibold)).foregroundStyle(ampel.farbe)
                    .padding(.horizontal, 12).padding(.vertical, 7)
                    .glassEffect(.regular, in: .capsule)
                    .padding(14)
            }
            .overlay(alignment: .bottom) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(o.preisText).font(.title3.bold()).monospacedDigit()
                        Text(o.ortUndAdresse).font(.subheadline.weight(.medium)).lineLimit(1)
                        Text(o.fakten).font(.footnote).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                    ScoreRing(score: o.scoreAuto, groesse: 48)
                }
                .padding(14)
                .glassEffect(.regular, in: .rect(cornerRadius: 22))
                .padding(10)
            }
            .clipShape(.rect(cornerRadius: 32))
            .modifier(ZoomQuelle(ziel: .objekt(o.id)))
            .accessibilityElement(children: .combine)
    }
}

private struct Kennzahl: View {
    let name: String
    let symbol: String
    let wert: Int
    let zusatz: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(name, systemImage: symbol).font(.footnote.weight(.medium)).foregroundStyle(Farbe.text2).lineLimit(1).minimumScaleFactor(0.8)
            Text(String(wert)).font(.system(.largeTitle, design: .rounded, weight: .bold)).monospacedDigit().contentTransition(.numericText())
            Text(zusatz).font(.caption).foregroundStyle(Farbe.text2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Farbe.karte, in: .rect(cornerRadius: 24))
        .accessibilityElement(children: .combine)
    }
}

private struct NeuigkeitZeile: View {
    let s: Snapshot
    let o: Objekt

    private var inhalt: (art: String, farbe: Color, text: String) {
        switch s.typ {
        case "erfasst":
            return ("Neu", Farbe.akzent, [o.fakten, s.neu.flatMap(Double.init).map { Format.chf($0, praefix: true) }].compactMap { $0 }.joined(separator: " · "))
        case "preis":
            let alt = Double(s.alt ?? "") ?? 0, neu = Double(s.neu ?? "") ?? 0
            return (neu < alt ? "Preis gesenkt" : "Preis erhöht", neu < alt ? Farbe.gruen : Farbe.warm,
                    "\(Format.chf(alt)) → \(Format.chf(neu)) (\(Format.veraenderung(neu - alt, alt)))")
        case "status":
            if s.neu == "aktiv" { return ("Wieder online", Farbe.gruen, "Das Inserat ist wieder aufgeschaltet") }
            return (s.neu == "offline" ? "Offline" : "Markt", Farbe.warm, Format.markt(s.neu ?? "", miete: o.istMiete))
        case "neue_quelle": return ("Neue Quelle", Farbe.text2, s.neu ?? s.kommentar ?? "")
        default: return ("Update", Farbe.text2, s.kommentar ?? "")
        }
    }

    var body: some View {
        let i = inhalt
        HStack(spacing: 12) {
            Bild(o).frame(width: 60, height: 60).clipShape(.rect(cornerRadius: 14))
            VStack(alignment: .leading, spacing: 4) {
                Text(o.ortUndAdresse).fontWeight(.medium).lineLimit(1)
                Text(i.text).font(.footnote).monospacedDigit().foregroundStyle(Farbe.text2).lineLimit(2)
                HStack {
                    Marke(i.art, farbe: i.farbe)
                    Text(Format.istHeute(s.datum) ? "heute" : Format.kurz(s.datum)).font(.caption).foregroundStyle(Farbe.text2)
                }
            }
            Spacer(minLength: 0)
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}
