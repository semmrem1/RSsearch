import SwiftUI

// Farben aus docs/DESIGN.md. Liquid Glass nur für Navigation und Bedienelemente,
// Inhalte liegen auf ruhigen, deckenden Karten (Regel aus ui-ux-pro-max, Stil "Liquid Glass").

extension Color {
    init(hell: UInt32, dunkel: UInt32) {
        func ui(_ h: UInt32) -> UIColor {
            UIColor(red: CGFloat(h >> 16 & 0xFF) / 255, green: CGFloat(h >> 8 & 0xFF) / 255, blue: CGFloat(h & 0xFF) / 255, alpha: 1)
        }
        let a = ui(hell), b = ui(dunkel)
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? b : a })
    }
    /// Personenfarbe aus der Datenbank, im Dunkeln aufgehellt
    init(person hex: String) {
        let v = UInt32(hex.drop { $0 == "#" }, radix: 16) ?? 0x0F766E
        let heller = [16, 8, 0].reduce(UInt32(0)) { $0 | UInt32(Double(v >> $1 & 0xFF) * 0.45 + 255 * 0.55) << $1 }
        self.init(hell: v, dunkel: heller)
    }
}

enum Farbe {
    static let grund = Color(hell: 0xF3F6F6, dunkel: 0x0B1214)
    static let karte = Color(hell: 0xFFFFFF, dunkel: 0x131D20)
    static let flaeche = Color(hell: 0xE9EFEF, dunkel: 0x223035)
    static let linie = Color(hell: 0xDAE3E3, dunkel: 0x27363A)
    static let text2 = Color(hell: 0x4E6165, dunkel: 0x9BAEB1)
    static let akzent = Color(hell: 0x0F766E, dunkel: 0x2DD4BF)
    static let blau = Color(hell: 0x0369A1, dunkel: 0x38BDF8)
    static let gruen = Color(hell: 0x12703A, dunkel: 0x4ADE80)
    static let gelb = Color(hell: 0x8A5600, dunkel: 0xFACC15)
    static let warm = Color(hell: 0xB0450B, dunkel: 0xFB923C)

    static func score(_ s: Double?) -> Color {
        guard let s else { return text2 }
        return s >= 55 ? gruen : s >= 35 ? gelb : warm
    }
}

extension Ampel.Stufe {
    var farbe: Color {
        switch self {
        case .gruen: Farbe.gruen
        case .gelb: Farbe.gelb
        case .rot: Farbe.warm
        case .grau: Farbe.text2
        }
    }
}
extension Ampel.Ergebnis {
    var farbe: Color {
        switch self {
        case .ok: Farbe.gruen
        case .gelb: Farbe.gelb
        case .rot: Farbe.warm
        case .offen: Farbe.text2
        }
    }
    var symbol: String {
        switch self {
        case .ok: "checkmark"
        case .gelb: "exclamationmark"
        case .rot: "xmark"
        case .offen: "minus"
        }
    }
}

/// Ruhiger Farbverlauf am oberen Rand, damit das Glas etwas zum Brechen hat
struct Hintergrund: View {
    @Environment(\.colorScheme) private var schema
    var body: some View {
        ZStack(alignment: .top) {
            Farbe.grund
            MeshGradient(
                width: 3, height: 3,
                points: [[0, 0], [0.5, 0], [1, 0], [0, 0.45], [0.6, 0.5], [1, 0.4], [0, 1], [0.5, 1], [1, 1]],
                colors: [
                    Farbe.akzent.opacity(0.55), Farbe.akzent.opacity(0.30), Farbe.blau.opacity(0.45),
                    Farbe.akzent.opacity(0.22), Farbe.blau.opacity(0.14), Farbe.akzent.opacity(0.20),
                    .clear, .clear, .clear,
                ]
            )
            .frame(height: 420)
            .opacity(schema == .dark ? 0.55 : 0.7)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

struct Karte<Inhalt: View>: View {
    var titel: String?
    @ViewBuilder let inhalt: Inhalt
    init(_ titel: String? = nil, @ViewBuilder inhalt: () -> Inhalt) {
        self.titel = titel
        self.inhalt = inhalt()
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let titel { Text(titel).font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader) }
            inhalt
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
        .background(Farbe.karte, in: .rect(cornerRadius: 26))
    }
}

struct Marke: View {
    let text: String
    var symbol: String?
    var farbe: Color = Farbe.text2
    init(_ text: String, symbol: String? = nil, farbe: Color = Farbe.text2) {
        self.text = text
        self.symbol = symbol
        self.farbe = farbe
    }
    var body: some View {
        HStack(spacing: 4) {
            if let symbol { Image(systemName: symbol).imageScale(.small) }
            Text(text)
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(farbe)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(farbe.opacity(0.13), in: .capsule)
        .lineLimit(1)
    }
}

struct ScoreRing: View {
    let score: Double?
    var groesse: CGFloat = 44
    var body: some View {
        ZStack {
            Circle().stroke(Farbe.flaeche, lineWidth: groesse * 0.09)
            Circle().trim(from: 0, to: (score ?? 0) / 100)
                .stroke(Farbe.score(score), style: StrokeStyle(lineWidth: groesse * 0.09, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text(score.map { Format.zahl(Format.runden($0)) } ?? "–")
                .font(.system(size: groesse * 0.34, weight: .bold, design: .rounded)).monospacedDigit()
        }
        .frame(width: groesse, height: groesse)
        .accessibilityElement()
        .accessibilityLabel(score.map { "Score \(Format.zahl($0)) von 100" } ?? "Noch kein Score")
    }
}

/// Sterne 0 bis 5. Nochmals auf den gleichen Stern tippen setzt zurück.
struct Sterne: View {
    let wert: Int
    var farbe: Color = Farbe.akzent
    var setzen: ((Int) -> Void)?
    var body: some View {
        HStack(spacing: 0) {
            ForEach(1...5, id: \.self) { n in
                let bild = Image(systemName: n <= wert ? "star.fill" : "star")
                    .foregroundStyle(n <= wert ? farbe : Farbe.text2.opacity(0.7))
                if let setzen {
                    Button { setzen(n == wert ? 0 : n) } label: { bild.font(.title3).frame(width: 44, height: 44).contentShape(.rect) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(n) von 5 Sternen")
                        .accessibilityAddTraits(n == wert ? .isSelected : [])
                } else {
                    bild.font(.footnote).padding(.horizontal, 1)
                }
            }
        }
        .sensoryFeedback(.selection, trigger: wert)
        .accessibilityElement(children: setzen == nil ? .ignore : .contain)
        .accessibilityLabel(setzen == nil ? (wert > 0 ? "\(wert) von 5 Sternen" : "Noch nicht bewertet") : "Sterne")
    }
}

/// Zeile mit Bezeichnung links und Wert rechts
struct Wertzeile: View {
    let name: String
    let wert: String
    var farbe: Color?
    var fett = false
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(name).foregroundStyle(fett ? .primary : Farbe.text2)
            Spacer(minLength: 12)
            Text(wert).monospacedDigit().fontWeight(fett ? .semibold : .regular).foregroundStyle(farbe ?? .primary).multilineTextAlignment(.trailing)
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}

/// Bild mit Ausweichkette: gesichertes Foto, Originalfoto, Luftbild an der Adresse, Platzhalter
struct Bild: View {
    let quellen: [URL]
    @State private var index = 0

    init(_ quellen: [URL]) { self.quellen = quellen }
    init(_ o: Objekt) { quellen = o.bilder }

    var body: some View {
        Farbe.flaeche
            .overlay {
                if index < quellen.count {
                    AsyncImage(url: quellen[index], transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                        switch phase {
                        case .success(let bild): bild.resizable().scaledToFill()
                        case .failure(let fehler): Color.clear.onAppear { if (fehler as? URLError)?.code != .cancelled { index += 1 } }
                        default: Color.clear
                        }
                    }
                    .id(index)
                } else {
                    Image(systemName: "house").font(.title).foregroundStyle(Farbe.text2.opacity(0.6))
                }
            }
            .clipped()
            .contentShape(.rect)
            .accessibilityHidden(true)
    }
}

extension Objekt {
    var bilder: [URL] {
        var b: [URL] = []
        if let bildPfad { b.append(Supabase.bildURL(bildPfad)) }
        if let u = bildUrl.flatMap(URL.init(string:)) { b.append(u) }
        if let lat, let lng, let g = geoGenauigkeit, g != "ort" { b.append(Geo.luftbild(lat, lng)) }
        return b
    }
}

/// Wechselnde Meldung am unteren Rand
struct MeldungsBand: ViewModifier {
    @Environment(AppModell.self) private var modell
    func body(content: Content) -> some View {
        @Bindable var modell = modell
        content.alert("Hinweis", isPresented: Binding(get: { modell.meldung != nil }, set: { if !$0 { modell.meldung = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(modell.meldung ?? "")
        }
    }
}
