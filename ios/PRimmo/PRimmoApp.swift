import SwiftUI

@main
struct PRimmoApp: App {
    @State private var modell: AppModell
    @AppStorage("darstellung") private var darstellung = Darstellung.system
    @Environment(\.scenePhase) private var phase

    init() {
        #if DEBUG
        let demo = ProcessInfo.processInfo.arguments.contains("-demo")
        #else
        let demo = false
        #endif
        _modell = State(initialValue: AppModell(demo: demo))
        // Objektfotos bleiben auf dem Gerät, damit Listen auch unterwegs sofort Bilder zeigen
        URLCache.shared = URLCache(memoryCapacity: 64 << 20, diskCapacity: 400 << 20)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                switch modell.zustand {
                case .angemeldet: Hauptansicht()
                case .abgemeldet: LoginAnsicht()
                }
            }
            .modifier(MeldungsBand())
            .environment(modell)
            .tint(Farbe.akzent)
            .preferredColorScheme(darstellung.schema)
            .task { await modell.starten() }
            .onChange(of: phase) { alt, neu in
                if neu == .active, alt == .inactive || alt == .background, modell.geladen { Task { await modell.objekteAuffrischen() } }
            }
        }
    }
}

enum Darstellung: String, CaseIterable, Identifiable {
    case system, hell, dunkel
    var id: Self { self }
    var name: String {
        switch self {
        case .system: "Automatisch"
        case .hell: "Hell"
        case .dunkel: "Dunkel"
        }
    }
    var schema: ColorScheme? {
        switch self {
        case .system: nil
        case .hell: .light
        case .dunkel: .dark
        }
    }
}
