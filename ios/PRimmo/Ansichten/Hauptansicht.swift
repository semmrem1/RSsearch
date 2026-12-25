import SwiftUI

enum Ziel: Hashable {
    case objekt(String), projekt(String), gesuch(String), parzelle(String), pipeline
}

struct Hauptansicht: View {
    enum Reiter: Hashable { case uebersicht, inserate, karte, radar, mehr }
    @State private var reiter = Reiter.uebersicht

    var body: some View {
        TabView(selection: $reiter) {
            Tab("Übersicht", systemImage: "square.grid.2x2", value: .uebersicht) { Stapel { UebersichtAnsicht() } }
            Tab("Inserate", systemImage: "house", value: .inserate) { Stapel { InserateAnsicht() } }
            Tab("Karte", systemImage: "map", value: .karte) { Stapel { KartenAnsicht() } }
            Tab("Radar", systemImage: "dot.radiowaves.left.and.right", value: .radar) { Stapel { RadarAnsicht() } }
            Tab("Mehr", systemImage: "ellipsis", value: .mehr) { Stapel { MehrAnsicht() } }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
    }
}

/// Navigationsstapel mit allen Zielen und Zoom-Übergang von der Karte ins Detail
struct Stapel<Inhalt: View>: View {
    @Namespace private var raum
    @ViewBuilder let inhalt: Inhalt
    init(@ViewBuilder inhalt: () -> Inhalt) { self.inhalt = inhalt() }

    var body: some View {
        NavigationStack {
            inhalt.navigationDestination(for: Ziel.self) { ziel in
                switch ziel {
                case .objekt(let id): ObjektDetail(id: id).navigationTransition(.zoom(sourceID: ziel, in: raum))
                case .projekt(let id): ProjektDetail(id: id)
                case .gesuch(let id): GesuchDetail(id: id)
                case .parzelle(let id): ParzellenDetailAnsicht(id: id)
                case .pipeline: PipelineAnsicht()
                }
            }
        }
        .environment(\.zoomRaum, raum)
    }
}

extension EnvironmentValues {
    @Entry var zoomRaum: Namespace.ID?
}

struct ZoomQuelle: ViewModifier {
    let ziel: Ziel
    @Environment(\.zoomRaum) private var raum
    func body(content: Content) -> some View {
        if let raum { content.matchedTransitionSource(id: ziel, in: raum) } else { content }
    }
}
