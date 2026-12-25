import SwiftUI

struct PipelineAnsicht: View {
    @Environment(AppModell.self) private var modell
    @State private var phase = 1

    private var phasen: [(nr: Int, name: String)] {
        Dictionary(modell.stufen.map { ($0.phase, $0.phaseName) }, uniquingKeysWith: { a, _ in a }).sorted { $0.key < $1.key }.map { ($0.key, $0.value) }
    }
    private func objekte(_ s: Stufe) -> [Objekt] { modell.kaufobjekte.filter { $0.stufeCode == s.code && $0.zusammengefuehrtIn == nil } }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                ForEach(modell.stufen.filter { $0.phase == phase }) { s in
                    let liste = objekte(s)
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(s.name).font(.headline)
                            Spacer()
                            Text(String(liste.count)).monospacedDigit().foregroundStyle(Farbe.text2)
                        }
                        if liste.isEmpty, let h = s.hinweis { Text(h).font(.footnote).foregroundStyle(Farbe.text2) }
                        ForEach(liste) { o in
                            NavigationLink(value: Ziel.objekt(o.id)) { ObjektZeile(o: o) }
                                .buttonStyle(.plain)
                                .contextMenu { if modell.darfSchreiben { StufenMenue(o: o) } }
                        }
                    }
                }
            }
            .padding(16)
        }
        .safeAreaInset(edge: .top) {
            ScrollView(.horizontal) {
                GlassEffectContainer(spacing: 8) {
                    HStack(spacing: 8) {
                        ForEach(phasen, id: \.nr) { p in
                            let n = modell.stufen.filter { $0.phase == p.nr }.reduce(0) { $0 + objekte($1).count }
                            let an = phase == p.nr
                            Button { withAnimation(.snappy) { phase = p.nr } } label: {
                                Text("\(p.name) \(n)").font(.subheadline.weight(.semibold)).monospacedDigit()
                                    .foregroundStyle(an ? Farbe.karte : .primary)
                                    .padding(.horizontal, 16).frame(minHeight: 44)
                            }
                            .buttonStyle(.plain)
                            .glassEffect(an ? .regular.tint(Farbe.akzent).interactive() : .regular.interactive(), in: .capsule)
                            .accessibilityAddTraits(an ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 6)
                }
            }
            .scrollIndicators(.hidden)
        }
        .background { Hintergrund() }
        .navigationTitle("Pipeline")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await modell.objekteAuffrischen() }
    }
}

/// Alle Stufen, nach Phase gruppiert
struct StufenMenue: View {
    @Environment(AppModell.self) private var modell
    let o: Objekt
    var body: some View {
        Picker("Stufe", selection: Binding(get: { o.stufeCode }, set: { code in
            if let s = modell.stufen.first(where: { $0.code == code }) { Task { await modell.stufeSetzen(o, s) } }
        })) {
            ForEach(modell.stufen) { Text($0.name).tag($0.code) }
        }
        .pickerStyle(.inline)
    }
}
