import SwiftUI

struct InserateAnsicht: View {
    @Environment(AppModell.self) private var modell
    @State private var angebot = Angebot.kauf
    @State private var suche = ""
    @State private var filter = ObjektFilter()
    @State private var filterOffen = false
    @AppStorage("inserate.filter") private var gespeichert = Data()

    private var alle: [Objekt] { modell.objekte.filter { $0.istMiete == (angebot == .miete) } }

    var body: some View {
        let treffer = filter.anwenden(alle, suche: suche) { modell.ampel($0).stufe }
        List {
            Section {
                ForEach(treffer) { o in
                    // Der Link liegt unsichtbar darunter, damit List keinen Pfeil in die Karte zeichnet
                    ObjektZeile(o: o)
                        .background { NavigationLink(value: Ziel.objekt(o.id)) { EmptyView() }.opacity(0) }
                        .modifier(ZoomQuelle(ziel: .objekt(o.id)))
                        .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                        .swipeActions(edge: .leading) { if modell.darfSchreiben { favoritKnopf(o) } }
                        .swipeActions(edge: .trailing) { if modell.darfSchreiben { uninteressantKnopf(o) } }
                }
            } header: {
                HStack {
                    Text(treffer.count == 1 ? "1 Objekt" : "\(treffer.count) Objekte").monospacedDigit()
                    Spacer()
                    if filter.aktiv > 0 { Button("Filter zurücksetzen") { withAnimation { filter = ObjektFilter(sortierung: filter.sortierung) } } }
                }
                .font(.subheadline).textCase(nil)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background { Hintergrund() }
        .overlay {
            if !modell.geladen { ProgressView() }
            else if treffer.isEmpty {
                ContentUnavailableView(alle.isEmpty ? "Noch keine Objekte" : "Keine Treffer", systemImage: "house", description: Text(alle.isEmpty ? "Der tägliche Lauf trägt neue Inserate hier ein." : "Suche oder Filter anpassen."))
            }
        }
        .navigationTitle(angebot == .miete ? "Mietobjekte" : "Inserate")
        .searchable(text: $suche, prompt: "Ort, Adresse, Makler")
        .refreshable { await modell.objekteAuffrischen() }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Picker("Angebot", selection: $angebot) {
                    Text("Kauf").tag(Angebot.kauf)
                    Text("Miete").tag(Angebot.miete)
                }
                .pickerStyle(.segmented).fixedSize()
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button("Filter", systemImage: "line.3.horizontal.decrease") { filterOffen = true }
                    .badge(filter.aktiv)
            }
        }
        .sheet(isPresented: $filterOffen) { FilterBlatt(filter: $filter, objekte: alle, miete: angebot == .miete) }
        .onAppear { if let f = try? JSONDecoder().decode(ObjektFilter.self, from: gespeichert) { filter = f } }
        .onChange(of: filter) { gespeichert = (try? JSONEncoder().encode(filter)) ?? Data() }
    }

    private func favoritKnopf(_ o: Objekt) -> some View {
        let an = o.bewertungen?[modell.userId ?? ""]?.favorit ?? false
        return Button(an ? "Kein Favorit" : "Favorit", systemImage: an ? "heart.slash" : "heart") { Task { await modell.favorit(o, !an) } }.tint(Farbe.akzent)
    }
    private func uninteressantKnopf(_ o: Objekt) -> some View {
        let an = o.bewertungen?[modell.userId ?? ""]?.uninteressant ?? false
        return Button(an ? "Doch interessant" : "Uninteressant", systemImage: an ? "hand.thumbsup" : "hand.thumbsdown") { Task { await modell.uninteressant(o, !an) } }.tint(Farbe.warm)
    }
}

struct ObjektZeile: View {
    @Environment(AppModell.self) private var modell
    let o: Objekt

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Bild(o).frame(width: 104, height: 118).clipShape(.rect(cornerRadius: 18))
                .overlay(alignment: .topLeading) {
                    if modell.ungelesen(o) {
                        Circle().fill(Farbe.blau).frame(width: 11, height: 11).overlay { Circle().stroke(.white, lineWidth: 2) }.padding(8)
                            .accessibilityLabel("Noch nicht angesehen")
                    }
                }
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(o.preisText).font(.headline).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                            if o.preisGesenkt { Image(systemName: "arrow.down.right").font(.caption.bold()).foregroundStyle(Farbe.gruen).accessibilityLabel("Preis gesenkt") }
                        }
                        Text(o.ortUndAdresse).font(.subheadline.weight(.medium)).lineLimit(1)
                        Text(o.fakten).font(.footnote).foregroundStyle(Farbe.text2).lineLimit(2)
                    }
                    Spacer(minLength: 0)
                    if !o.istMiete { ScoreRing(score: o.scoreAuto, groesse: 40) }
                }
                Spacer(minLength: 0)
                HStack(spacing: 6) {
                    Group {
                        if o.marktStatus != "aktiv" {
                            Marke(Format.markt(o.marktStatus, miete: o.istMiete), farbe: Farbe.warm)
                        } else if !o.istMiete {
                            let a = modell.ampel(o).stufe
                            Marke(a.name, symbol: a.symbol, farbe: a.farbe)
                        }
                    }
                    .fixedSize()
                    if modell.neuFuerMich(o) { Marke("Neu", symbol: "bubble.left.fill", farbe: Farbe.akzent) }
                    else { Marke(o.stufeName) }
                    Spacer(minLength: 0)
                    if (o.bewertungen ?? [:]).values.contains(where: \.favorit) {
                        Image(systemName: "heart.fill").foregroundStyle(Farbe.akzent).accessibilityLabel("Favorit")
                    }
                }
            }
        }
        .frame(minHeight: 118)
        .padding(12)
        .background(Farbe.karte, in: .rect(cornerRadius: 28))
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }
}

struct FilterBlatt: View {
    @Environment(AppModell.self) private var modell
    @Environment(\.dismiss) private var schliessen
    @Binding var filter: ObjektFilter
    let objekte: [Objekt]
    let miete: Bool

    private var orte: [(ort: String, n: Int)] {
        Dictionary(grouping: objekte.filter { !$0.istAbgesagtOderDublette }, by: \.ort)
            .map { ($0.key, $0.value.count) }
            .sorted { $0.0.localizedStandardCompare($1.0) == .orderedAscending }
    }
    private var phasen: [(Int, String)] {
        Dictionary(modell.stufen.map { ($0.phase, $0.phaseName) }, uniquingKeysWith: { a, _ in a }).sorted { $0.key < $1.key }.map { ($0.key, $0.value) }
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker("Sortierung", selection: $filter.sortierung) {
                    ForEach(ObjektFilter.Sortierung.allCases, id: \.self) { Text($0.name) }
                }
                Section {
                    Picker("Markt", selection: $filter.markt) {
                        Text("Alle").tag(String?.none)
                        ForEach(["aktiv", "reserviert", "verkauft", "offline"], id: \.self) { Text(Format.markt($0, miete: miete)).tag(Optional($0)) }
                    }
                    Picker("Phase", selection: $filter.phase) {
                        Text("Alle").tag(Int?.none)
                        ForEach(phasen, id: \.0) { Text($0.1).tag(Optional($0.0)) }
                    }
                    if !miete {
                        Picker("Einschätzung", selection: $filter.ampel) {
                            Text("Alle").tag(Ampel.Stufe?.none)
                            ForEach(Ampel.Stufe.allCases, id: \.self) { Text($0.name).tag(Optional($0)) }
                        }
                        VStack(alignment: .leading) {
                            Text(filter.scoreMin > 0 ? "Score ab \(Int(filter.scoreMin))" : "Score: alle")
                            Slider(value: $filter.scoreMin, in: 0...90, step: 5) { Text("Mindest-Score") }
                        }
                    }
                    Toggle("Nur Favoriten (ab 4 Sternen)", isOn: $filter.nurFavoriten)
                    Toggle("Nur uneinige", isOn: $filter.nurUneinig)
                }
                Section("Ortschaft") {
                    ForEach(orte, id: \.ort) { eintrag in
                        let an = filter.orte.contains(eintrag.ort)
                        Button {
                            if an { filter.orte.remove(eintrag.ort) } else { filter.orte.insert(eintrag.ort) }
                        } label: {
                            HStack {
                                Text(eintrag.ort).foregroundStyle(.primary)
                                Spacer()
                                Text(String(eintrag.n)).monospacedDigit().foregroundStyle(Farbe.text2)
                                Image(systemName: "checkmark").foregroundStyle(Farbe.akzent).opacity(an ? 1 : 0)
                            }
                        }
                        .accessibilityAddTraits(an ? .isSelected : [])
                    }
                }
            }
            .navigationTitle("Filter")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zurücksetzen") { filter = ObjektFilter() }.disabled(filter == ObjektFilter())
                }
                ToolbarItem(placement: .confirmationAction) { Button("Fertig", systemImage: "checkmark") { schliessen() } }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
