import Foundation

struct Sitzung: Codable, Sendable {
    let accessToken: String
    let refreshToken: String
    let laeuftAb: Date
    let userId: String
}

enum DatenFehler: LocalizedError {
    case abgemeldet
    case offline
    case server(Int, String)

    var errorDescription: String? {
        switch self {
        case .abgemeldet: "Die Anmeldung ist abgelaufen. Bitte neu anmelden."
        case .offline: "Keine Verbindung zum Server."
        case .server(400, let text) where text.localizedCaseInsensitiveContains("invalid login"): "E-Mail oder Passwort stimmt nicht."
        case .server(let code, let text): text.isEmpty ? "Serverfehler \(code)" : text
        }
    }
}

/// Resultat einer Abfrage. `stand` ist gesetzt, wenn die Daten mangels Verbindung aus dem Cache kommen.
struct Antwort<T: Sendable>: Sendable {
    let wert: T
    let stand: Date?
}

/// Schlanker Client für Supabase Auth, PostgREST und Storage. Gleiche Datenbank und gleiche Rechte wie die Web-App.
actor Supabase {
    /// Öffentliche Werte wie in .env.example. Den Zugriff regeln Anmeldung und RLS.
    static let basis = URL(string: "https://xnziilsffwdbvqxipxov.supabase.co")!
    static let schluessel = "sb_publishable_U4k0QfUlSOJbBbvROrK0vg_xIHU0jCM"

    private(set) var sitzung: Sitzung?
    private var erneuerung: Task<Sitzung, Error>?
    private let netz: URLSession
    #if DEBUG
    private let demo: DemoDaten?
    #endif

    init(demo aktiv: Bool = false) {
        let k = URLSessionConfiguration.default
        k.timeoutIntervalForRequest = 20
        k.urlCache = nil
        netz = URLSession(configuration: k)
        #if DEBUG
        demo = aktiv ? DemoDaten() : nil
        if aktiv {
            sitzung = Sitzung(accessToken: "", refreshToken: "", laeuftAb: .distantFuture, userId: DemoDaten.ich)
            return
        }
        #endif
        sitzung = Schluesselbund.lesen().flatMap { try? JSONDecoder().decode(Sitzung.self, from: $0) }
    }

    static func decoder() -> JSONDecoder {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }

    // MARK: Anmeldung

    private struct TokenAntwort: Decodable {
        struct Nutzer: Decodable { let id: String }
        let accessToken: String
        let refreshToken: String
        let expiresIn: Double
        let user: Nutzer
    }

    func anmelden(email: String, passwort: String) async throws {
        speichern(try await token("password", ["email": .text(email), "password": .text(passwort)]))
    }

    func abmelden() async {
        if let s = sitzung, var r = try? anfrage("auth/v1/logout", [URLQueryItem(name: "scope", value: "local")], methode: "POST") {
            r.setValue("Bearer " + s.accessToken, forHTTPHeaderField: "Authorization")
            _ = try? await senden(r)
        }
        sitzungVerwerfen()
        Zwischenspeicher.leeren()
    }

    private func sitzungVerwerfen() {
        sitzung = nil
        Schluesselbund.loeschen()
    }

    private func token(_ art: String, _ inhalt: Zeile) async throws -> Sitzung {
        var r = try anfrage("auth/v1/token", [URLQueryItem(name: "grant_type", value: art)], methode: "POST")
        r.httpBody = try JSONEncoder().encode(inhalt)
        let t = try Self.decoder().decode(TokenAntwort.self, from: try await senden(r))
        return Sitzung(accessToken: t.accessToken, refreshToken: t.refreshToken, laeuftAb: Date(timeIntervalSinceNow: t.expiresIn), userId: t.user.id)
    }

    private func speichern(_ s: Sitzung) {
        sitzung = s
        if let d = try? JSONEncoder().encode(s) { Schluesselbund.schreiben(d) }
    }

    /// Gültiges Token. Parallele Abfragen teilen sich eine Erneuerung, weil ein Refresh-Token nur einmal gilt.
    private func gueltigesToken(erzwingen: Bool = false) async throws -> String {
        guard let s = sitzung else { throw DatenFehler.abgemeldet }
        if !erzwingen, s.laeuftAb.timeIntervalSinceNow > 60 { return s.accessToken }
        if let laufend = erneuerung { return try await laufend.value.accessToken }
        let aufgabe = Task { try await token("refresh_token", ["refresh_token": .text(s.refreshToken)]) }
        erneuerung = aufgabe
        defer { erneuerung = nil }
        do {
            let neu = try await aufgabe.value
            speichern(neu)
            return neu.accessToken
        } catch DatenFehler.server(let code, _) where (400..<404).contains(code) {
            sitzungVerwerfen()
            throw DatenFehler.abgemeldet
        }
    }

    // MARK: Lesen und Schreiben

    /// Liest Zeilen. Mit `cache` bleibt die letzte Antwort auf dem Gerät und dient ohne Verbindung als Ersatz.
    func lesen<T: Decodable & Sendable>(_ tabelle: String, _ filter: [String: String] = [:], cache: Bool = false) async throws -> Antwort<[T]> {
        #if DEBUG
        if let demo { return Antwort(wert: try Self.decoder().decode([T].self, from: demo.lesen(tabelle, filter)), stand: nil) }
        #endif
        let query = filter.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        do {
            let daten = try await mitToken(try anfrage("rest/v1/" + tabelle, query, methode: "GET"))
            let wert = try Self.decoder().decode([T].self, from: daten)
            if cache { Zwischenspeicher.schreiben(tabelle, daten) }
            return Antwort(wert: wert, stand: nil)
        } catch DatenFehler.offline where cache {
            guard let (daten, stand) = Zwischenspeicher.lesen(tabelle) else { throw DatenFehler.offline }
            return Antwort(wert: try Self.decoder().decode([T].self, from: daten), stand: stand)
        }
    }

    /// PostgREST liefert höchstens 1000 Zeilen pro Abfrage
    func alleLesen<T: Decodable & Sendable>(_ tabelle: String, _ filter: [String: String]) async throws -> [T] {
        var alle: [T] = []
        while true {
            var f = filter
            f["limit"] = "1000"
            f["offset"] = String(alle.count)
            let seite: [T] = try await lesen(tabelle, f).wert
            alle += seite
            if seite.count < 1000 { return alle }
        }
    }

    func einfuegen(_ tabelle: String, _ zeile: Zeile) async throws {
        try await schreiben(tabelle, [:], "POST", zeile, prefer: "return=minimal")
    }
    func upsert(_ tabelle: String, _ zeile: Zeile, konflikt: String) async throws {
        try await schreiben(tabelle, ["on_conflict": konflikt], "POST", zeile, prefer: "resolution=merge-duplicates,return=minimal")
    }
    func aendern(_ tabelle: String, id: String, _ zeile: Zeile) async throws {
        try await schreiben(tabelle, ["id": "eq." + id], "PATCH", zeile, prefer: "return=minimal")
    }
    func loeschen(_ tabelle: String, _ filter: [String: String]) async throws {
        precondition(!filter.isEmpty, "Löschen nur mit Filter")
        try await schreiben(tabelle, filter, "DELETE", nil, prefer: "return=minimal")
    }
    func rpc(_ name: String, _ parameter: Zeile) async throws {
        try await schreiben("rpc/" + name, [:], "POST", parameter, prefer: "return=minimal")
    }

    private func schreiben(_ pfad: String, _ filter: [String: String], _ methode: String, _ zeile: Zeile?, prefer: String) async throws {
        #if DEBUG
        if let demo { return try demo.schreiben(pfad, filter, methode, zeile) }
        #endif
        var r = try anfrage("rest/v1/" + pfad, filter.map { URLQueryItem(name: $0.key, value: $0.value) }, methode: methode)
        r.setValue(prefer, forHTTPHeaderField: "Prefer")
        if let zeile { r.httpBody = try JSONEncoder().encode(zeile) }
        _ = try await mitToken(r)
    }

    /// Zeitlich begrenzter Link auf ein privates Dokument
    func dokumentLink(_ pfad: String) async throws -> URL {
        struct Signiert: Decodable { let signedURL: String }
        var r = try anfrage("storage/v1/object/sign/dokumente/" + pfad, [], methode: "POST")
        r.httpBody = Data(#"{"expiresIn":600}"#.utf8)
        let s = try JSONDecoder().decode(Signiert.self, from: try await mitToken(r))
        guard let url = URL(string: Self.basis.absoluteString + "/storage/v1" + s.signedURL) else { throw DatenFehler.server(0, "Ungültiger Link") }
        return url
    }

    static func bildURL(_ pfad: String) -> URL { basis.appending(path: "storage/v1/object/public/objektbilder/" + pfad) }

    // MARK: HTTP

    private func anfrage(_ pfad: String, _ query: [URLQueryItem], methode: String) throws -> URLRequest {
        var url = Self.basis.appending(path: pfad)
        if !query.isEmpty { url.append(queryItems: query) }
        var r = URLRequest(url: url)
        r.httpMethod = methode
        r.setValue(Self.schluessel, forHTTPHeaderField: "apikey")
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return r
    }

    private func mitToken(_ anfrage: URLRequest) async throws -> Data {
        var r = anfrage
        r.setValue("Bearer " + (try await gueltigesToken()), forHTTPHeaderField: "Authorization")
        do {
            return try await senden(r)
        } catch DatenFehler.server(401, _) {
            r.setValue("Bearer " + (try await gueltigesToken(erzwingen: true)), forHTTPHeaderField: "Authorization")
            return try await senden(r)
        }
    }

    private func senden(_ r: URLRequest) async throws -> Data {
        let daten: Data, antwort: URLResponse
        do {
            (daten, antwort) = try await netz.data(for: r)
        } catch let e as URLError where e.code != .cancelled {
            throw DatenFehler.offline
        }
        let code = (antwort as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let j = (try? JSONSerialization.jsonObject(with: daten)) as? [String: Any]
            let text = ["message", "msg", "error_description", "error"].compactMap { j?[$0] as? String }.first ?? ""
            throw DatenFehler.server(code, text)
        }
        return daten
    }
}

/// Letzter Stand für unterwegs. Verschlüsselt, solange das Gerät gesperrt ist, und nicht im Backup.
enum Zwischenspeicher {
    private static var ordner: URL { URL.cachesDirectory.appending(path: "daten", directoryHint: .isDirectory) }

    static func schreiben(_ name: String, _ daten: Data) {
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        try? daten.write(to: ordner.appending(path: name + ".json"), options: [.atomic, .completeFileProtection])
    }
    static func lesen(_ name: String) -> (Data, Date)? {
        let url = ordner.appending(path: name + ".json")
        guard let daten = try? Data(contentsOf: url) else { return nil }
        let stand = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
        return (daten, stand)
    }
    static func leeren() { try? FileManager.default.removeItem(at: ordner) }
}
