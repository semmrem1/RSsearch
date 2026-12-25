import MapKit
import SwiftUI

struct KartenAnsicht: View {
    enum Ebene: String, CaseIterable { case inserate = "Inserate", neubau = "Neubau", parzellen = "Parzellen" }
    struct Pin: Identifiable {
        let ziel: Ziel
        let ort: CLLocationCoordinate2D
        let text: String
        let farbe: Color
        var id: Ziel { ziel }
    }
    static let hoechstensParzellen = 150

    @Environment(AppModell.self) private var modell
    @State private var ebene = Ebene.inserate
    @State private var auswahl: Ziel?
    @State private var kamera = MapCameraPosition.automatic
    @State private var luftbild = false
    @Namespace private var glas

    private var pins: [Pin] {
        switch ebene {
        case .inserate:
            modell.kaufobjekte.filter { !$0.istAbgesagtOderDublette && $0.stufePhase != 9 && $0.marktStatus != "offline" && $0.marktStatus != "verkauft" }.compactMap { o in
                Geo.position(o.id, o.lat, o.lng, genau: o.geoGenauigkeit != "ort").map { Pin(ziel: .objekt(o.id), ort: $0, text: Format.mio(o.preisChf), farbe: modell.ampel(o).stufe.farbe) }
            }
        case .neubau:
            modell.projekte.filter(\.istAktiv).compactMap { p in
                Geo.position(p.id, p.lat, p.lng, genau: p.geoGenauigkeit != "ort").map { Pin(ziel: .projekt(p.id), ort: $0, text: p.preisAb.map { "ab " + Format.mio($0) } ?? p.phaseName, farbe: p.kontaktSinnvoll ? Farbe.warm : p.phase == "verkauf" ? Farbe.gruen : Farbe.blau) }
            }
        case .parzellen:
            modell.parzellen.filter { $0.aktiv && !$0.ausgeschieden && $0.budget != "darueber" }.prefix(Self.hoechstensParzellen).compactMap { p in
                Geo.position(p.id, p.lat, p.lng, genau: true).map { Pin(ziel: .parzelle(p.id), ort: $0, text: p.score.map { Format.zahl($0) } ?? "–", farbe: Farbe.score(p.score)) }
            }
        }
    }

    var body: some View {
        let pins = pins
        Map(position: $kamera) {
            ForEach(pins) { pin in
                Annotation(pin.text, coordinate: pin.ort, anchor: .bottom) {
                    PinKnopf(pin: pin, gewaehlt: auswahl == pin.ziel) { withAnimation(.snappy) { auswahl = auswahl == pin.ziel ? nil : pin.ziel } }
                }
                .annotationTitles(.hidden)
            }
        }
        .mapStyle(luftbild ? .hybrid(pointsOfInterest: .excludingAll) : .standard(emphasis: .muted, pointsOfInterest: .including([.publicTransport, .school])))
        .mapControls { MapCompass(); MapScaleView() }
        .safeAreaInset(edge: .bottom) {
            GlassEffectContainer(spacing: 12) {
                VStack(spacing: 10) {
                    if let auswahl { AuswahlKarte(ziel: auswahl).glassEffectID("auswahl", in: glas) }
                    if ebene == .parzellen, pins.count == Self.hoechstensParzellen {
                        Text("Die \(Self.hoechstensParzellen) besten Parzellen, alle unter Radar").font(.footnote)
                            .padding(.horizontal, 14).padding(.vertical, 8).glassEffect(.regular, in: .capsule)
                    }
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 10)
        }
        .navigationTitle("Karte")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Picker("Ebene", selection: $ebene) { ForEach(Ebene.allCases, id: \.self) { Text($0.rawValue) } }
                    .pickerStyle(.segmented)
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button(luftbild ? "Kartenansicht" : "Luftbild", systemImage: luftbild ? "map" : "globe.europe.africa") { luftbild.toggle() }
            }
        }
        .onChange(of: ebene) { auswahl = nil; withAnimation { kamera = .automatic } }
        .task(id: ebene) {
            if ebene == .neubau, !modell.radarGeladen { await modell.radarLaden() }
            if ebene == .parzellen, !modell.parzellenGeladen { await modell.parzellenLaden() }
            kamera = .automatic
        }
    }
}

private struct PinKnopf: View {
    let pin: KartenAnsicht.Pin
    let gewaehlt: Bool
    let tippen: () -> Void
    var body: some View {
        Button(action: tippen) {
            Text(pin.text)
                .font(.caption.weight(.bold)).monospacedDigit()
                .foregroundStyle(gewaehlt ? Farbe.karte : .primary)
                .padding(.horizontal, 9).padding(.vertical, 6)
                .background(gewaehlt ? pin.farbe : Farbe.karte, in: .capsule)
                .overlay { Capsule().strokeBorder(pin.farbe, lineWidth: 2) }
                .shadow(color: .black.opacity(0.18), radius: 4, y: 2)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .scaleEffect(gewaehlt ? 1.15 : 1)
        .accessibilityAddTraits(gewaehlt ? .isSelected : [])
    }
}

private struct AuswahlKarte: View {
    @Environment(AppModell.self) private var modell
    let ziel: Ziel
    var body: some View {
        NavigationLink(value: ziel) {
            HStack(spacing: 14) {
                switch ziel {
                case .objekt(let id):
                    if let o = modell.objekt(id) {
                        Bild(o).frame(width: 84, height: 84).clipShape(.rect(cornerRadius: 18))
                        text(o.preisText, o.ortUndAdresse, o.fakten)
                        ScoreRing(score: o.scoreAuto)
                    }
                case .projekt(let id):
                    if let p = modell.projekte.first(where: { $0.id == id }) {
                        text(p.name, p.gemeinde ?? "", p.kurzfakten)
                        ScoreRing(score: p.claudeScore)
                    }
                case .parzelle(let id):
                    if let p = modell.parzellen.first(where: { $0.id == id }) {
                        text(p.name, p.ortText, p.kurzfakten)
                        ScoreRing(score: p.score)
                    }
                default: EmptyView()
                }
            }
            .padding(12)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 28))
    }
    private func text(_ a: String, _ b: String, _ c: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(a).font(.headline).monospacedDigit().lineLimit(2)
            Text(b).font(.subheadline).lineLimit(1)
            Text(c).font(.footnote).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
