import SwiftUI

struct MehrAnsicht: View {
    @Environment(AppModell.self) private var modell
    @AppStorage("darstellung") private var darstellung = Darstellung.system
    @State private var abmeldenFragen = false

    private var version: String {
        let i = Bundle.main.infoDictionary
        return "\(i?["CFBundleShortVersionString"] as? String ?? "?") (\(i?["CFBundleVersion"] as? String ?? "?"))"
    }

    var body: some View {
        List {
            if let ich = modell.ich {
                Section {
                    HStack(spacing: 14) {
                        Text(ich.kuerzel).font(.headline).foregroundStyle(.white)
                            .frame(width: 52, height: 52).background(Color(person: ich.farbe).gradient, in: .circle)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading) {
                            Text(ich.name).font(.headline)
                            Text(ich.istLeser ? "Nur Lesen" : "Mitglied").font(.subheadline).foregroundStyle(Farbe.text2)
                        }
                    }
                }
            }
            Section {
                NavigationLink(value: Ziel.pipeline) { Label("Pipeline", systemImage: "arrow.triangle.branch") }
            }
            Section("Darstellung") {
                Picker("Farbschema", selection: $darstellung) { ForEach(Darstellung.allCases) { Text($0.name) } }.pickerStyle(.segmented)
            }
            if let letzter = modell.laeufe.first {
                let tag = modell.laeufe.filter { $0.gestartetAm.prefix(10) == letzter.gestartetAm.prefix(10) }
                Section("Täglicher Lauf") {
                    LabeledContent("Letzter Lauf", value: Format.mitZeit(letzter.gestartetAm))
                    LabeledContent("Makler geprüft", value: "\(tag.filter(\.geprueft).count) von \(tag.count)")
                    ForEach(tag.filter { $0.fehler != nil }) { l in
                        VStack(alignment: .leading) {
                            Text(l.makler).foregroundStyle(Farbe.warm)
                            Text(l.fehler ?? "").font(.footnote).foregroundStyle(Farbe.text2)
                        }
                    }
                }
            }
            Section {
                Button("Abmelden", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) { abmeldenFragen = true }
                    .confirmationDialog("Auf diesem Gerät abmelden?", isPresented: $abmeldenFragen, titleVisibility: .visible) {
                        Button("Abmelden", role: .destructive) { Task { await modell.abmelden() } }
                    }
            } footer: {
                Text("PRimmo \(version). Bauland, Steuern, Dokumenten-Upload und Einstellungen findest du in der Web-App.")
            }
        }
        .scrollContentBackground(.hidden)
        .background { Hintergrund() }
        .navigationTitle("Mehr")
    }
}
