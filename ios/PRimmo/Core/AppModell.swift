import Foundation
import Observation

/// Zentraler Zustand der App
@MainActor @Observable
final class AppModell {
    enum Zustand { case abgemeldet, angemeldet }

    let db: Supabase
    private(set) var zustand = Zustand.abgemeldet
    private(set) var userId: String?
    var meldung: String?

    // Stammdaten
    private(set) var alleProfile: [Profil] = []
    private(set) var stufen: [Stufe] = []
    private(set) var basis = Rechenbasis()

    // Inserate
    private(set) var objekte: [Objekt] = []
    private(set) var ampeln: [String: Ampel] = [:]
    private(set) var snapshots: [Snapshot] = []
    private(set) var termine: [Aktivitaet] = []
    private(set) var laeufe: [LaufProtokoll] = []
    private(set) var geladen = false
    private(set) var offlineStand: Date?

    // Radar
    private(set) var projekte: [Neubauprojekt] = []
    private(set) var projektBewertungen: [NeubauBewertung] = []
    private(set) var gesuche: [Baugesuch] = []
    private(set) var radarGeladen = false
    private(set) var parzellen: [Parzelle] = []
    private(set) var parzellenBewertungen: [ParzellenBewertung] = []
    private(set) var parzellenGeladen = false

    init(demo: Bool = false) {
        db = Supabase(demo: demo)
    }

    var profile: [Profil] { basis.profile }
    var ich: Profil? { alleProfile.first { $0.id == userId } }
    /// Schreiben nur für Mitglieder. Solange das eigene Profil fehlt, gilt Nur Lesen.
    var darfSchreiben: Bool { ich.map { !$0.istLeser } ?? false }
    func profil(_ id: String?) -> Profil? { alleProfile.first { $0.id == id } }
    func objekt(_ id: String) -> Objekt? { objekte.first { $0.id == id } }
    func ampel(_ o: Objekt) -> Ampel { ampeln[o.id] ?? o.ampel(basis) }
    var kaufobjekte: [Objekt] { objekte.filter { !$0.istMiete } }

    func ungelesen(_ o: Objekt) -> Bool { darfSchreiben && o.meinBesuchAm == nil }
    /// Jemand anders hat seit meinem letzten Besuch etwas eingetragen
    func neuFuerMich(_ o: Objekt) -> Bool {
        guard let userId, let von = o.letzteAktivitaetUser, von != userId, let am = Format.datum(o.letzteAktivitaetAm) else { return false }
        guard let besuch = Format.datum(o.meinBesuchAm) else { return true }
        return am > besuch
    }

    // MARK: Anmeldung

    func starten() async {
        guard let s = await db.sitzung else { return }
        userId = s.userId
        zustand = .angemeldet
        await laden()
    }

    func anmelden(email: String, passwort: String) async throws {
        try await db.anmelden(email: email, passwort: passwort)
        await starten()
    }

    func abmelden() async {
        await db.abmelden()
        zuruecksetzen()
    }

    private func zuruecksetzen() {
        zustand = .abgemeldet
        userId = nil
        alleProfile = []; stufen = []; basis = Rechenbasis()
        objekte = []; ampeln = [:]; snapshots = []; termine = []; laeufe = []
        projekte = []; projektBewertungen = []; gesuche = []
        parzellen = []; parzellenBewertungen = []
        geladen = false; radarGeladen = false; parzellenGeladen = false
        offlineStand = nil
    }

    /// Fehler anzeigen. Eine abgelaufene Anmeldung führt zurück zum Login.
    func melden(_ fehler: Error) {
        if fehler is CancellationError || (fehler as? URLError)?.code == .cancelled { return }
        if case DatenFehler.abgemeldet = fehler { zuruecksetzen() }
        meldung = fehler is DecodingError ? "Die Daten vom Server haben ein unerwartetes Format. Bitte die App aktualisieren." : fehler.localizedDescription
    }

    // MARK: Laden

    func laden() async {
        do {
            async let p: Antwort<[Profil]> = db.lesen("profiles", ["order": "created_at"], cache: true)
            async let s: Antwort<[Stufe]> = db.lesen("pipeline_stufen", ["order": "sort"], cache: true)
            async let h: Antwort<[Haushalt]> = db.lesen("haushalt", ["id": "eq.1"], cache: true)
            async let b: Antwort<[BudgetPosten]> = db.lesen("budget_posten", ["order": "sort"], cache: true)
            alleProfile = try await p.wert
            stufen = try await s.wert
            basis = Rechenbasis(haushalt: try await h.wert.first ?? .standard, profile: alleProfile.filter { !$0.istLeser }, posten: try await b.wert)
            try await objekteLaden()

            async let sn: Antwort<[Snapshot]> = db.lesen("snapshots", ["order": "datum.desc", "limit": "40"], cache: true)
            async let t: Antwort<[Aktivitaet]> = db.lesen("aktivitaeten", ["erledigt": "eq.false", "faellig_am": "not.is.null", "order": "faellig_am", "limit": "6"], cache: true)
            async let l: Antwort<[LaufProtokoll]> = db.lesen("lauf_protokoll", ["order": "gestartet_am.desc", "limit": "20"], cache: true)
            snapshots = try await sn.wert
            termine = try await t.wert.filter { $0.faelligAm != nil }
            laeufe = try await l.wert
        } catch {
            melden(error)
        }
        geladen = true
    }

    func objekteLaden() async throws {
        let a: Antwort<[Objekt]> = try await db.lesen("v_objekte_uebersicht", ["order": "erstmals_gesehen.desc,created_at.desc,id"], cache: true)
        let basis = basis
        let liste = a.wert
        ampeln = await Task.detached { Dictionary(liste.map { ($0.id, $0.ampel(basis)) }, uniquingKeysWith: { $1 }) }.value
        objekte = liste
        offlineStand = a.stand
    }

    func radarLaden() async {
        do {
            async let p: Antwort<[Neubauprojekt]> = db.lesen("neubauprojekte", ["order": "aktualisiert_am.desc"], cache: true)
            async let b: Antwort<[NeubauBewertung]> = db.lesen("neubau_bewertungen", cache: true)
            async let g: Antwort<[Baugesuch]> = db.lesen("baugesuche", ["select": Baugesuch.spalten, "order": "publiziert_am.desc.nullslast", "limit": "1000"], cache: true)
            projekte = try await p.wert
            projektBewertungen = try await b.wert
            gesuche = try await g.wert
            radarGeladen = true
        } catch { melden(error) }
    }

    func parzellenLaden() async {
        do {
            async let p: [Parzelle] = db.alleLesen("parzellen", ["select": Parzelle.spalten, "or": "(aktiv.eq.true,status.neq.neu)", "order": "score.desc.nullslast,id"])
            async let b: Antwort<[ParzellenBewertung]> = db.lesen("parzellen_bewertungen")
            parzellen = try await p
            parzellenBewertungen = try await b.wert
            parzellenGeladen = true
        } catch { melden(error) }
    }

    // MARK: Schreiben

    /// Führt einen Schreibzugriff aus und meldet, ob er geklappt hat
    @discardableResult
    func schreiben(_ arbeit: (Supabase) async throws -> Void) async -> Bool {
        guard darfSchreiben else { return false }
        do {
            try await arbeit(db)
            return true
        } catch {
            melden(error)
            return false
        }
    }

    func objekteAuffrischen() async {
        do { try await objekteLaden() } catch { melden(error) }
    }

    /// Eigene Bewertung teilweise ändern. Es werden nur die übergebenen Felder geschrieben.
    @discardableResult
    func bewerten(_ objektId: String, _ felder: Zeile) async -> Bool {
        guard let userId else { return false }
        let ok = await schreiben {
            try await $0.upsert("bewertungen", felder.merging(["objekt_id": .text(objektId), "user_id": .text(userId), "updated_at": .text(Format.iso(.now))]) { $1 }, konflikt: "objekt_id,user_id")
        }
        if ok { await objekteAuffrischen() }
        return ok
    }

    func favorit(_ o: Objekt, _ an: Bool) async { await bewerten(o.id, an ? ["favorit": true, "uninteressant": false] : ["favorit": false]) }
    func uninteressant(_ o: Objekt, _ an: Bool) async { await bewerten(o.id, an ? ["uninteressant": true, "favorit": false] : ["uninteressant": false]) }

    func stufeSetzen(_ o: Objekt, _ s: Stufe) async {
        guard o.stufeCode != s.code else { return }
        if await schreiben({ try await $0.aendern("objekte", id: o.id, ["stufe_code": .text(s.code)]) }) { await objekteAuffrischen() }
    }

    func besuchMerken(_ objektId: String) async {
        guard let userId, darfSchreiben else { return }
        let jetzt = Format.iso(.now)
        // Nur Komfort: ein Fehler hier darf das Lesen nicht stören
        try? await db.upsert("objekt_besuche", ["objekt_id": .text(objektId), "user_id": .text(userId), "zuletzt": .text(jetzt)], konflikt: "objekt_id,user_id")
        if let i = objekte.firstIndex(where: { $0.id == objektId }) { objekte[i].meinBesuchAm = jetzt }
    }

    static let aktivitaetsTypen: [(code: String, name: String)] = [
        ("notiz", "Notiz"), ("mail", "Mail an Makler"), ("telefon", "Telefonat"), ("besichtigung", "Besichtigung"), ("termin", "Termin"),
    ]

    /// Aktivität speichern und wie in der Web-App die andere Person per Push informieren (bei @Name nur die Erwähnten)
    func aktivitaetErfassen(_ o: Objekt, typ: String, text: String, faellig: Date?) async -> Bool {
        guard let ich else { return false }
        let titel = Self.aktivitaetsTypen.first { $0.code == typ }?.name ?? typ
        let ok = await schreiben {
            try await $0.einfuegen("aktivitaeten", ["objekt_id": .text(o.id), "user_id": .text(ich.id), "typ": .text(typ), "titel": .text(titel), "text": .text(text), "faellig_am": JSONWert(faellig.map(Format.iso))])
        }
        guard ok else { return false }
        let andere = profile.filter { $0.id != ich.id }
        let erwaehnt = andere.filter { text.localizedCaseInsensitiveContains("@" + $0.vorname) }
        let empfaenger = erwaehnt.isEmpty ? andere : erwaehnt
        if !empfaenger.isEmpty {
            try? await db.rpc("push_senden", [
                "p_titel": .text("\(ich.vorname): \(titel) zu \(o.ortUndAdresse)"), "p_text": .text(String(text.prefix(160))),
                "p_url": .text("/inserate/" + o.id), "p_user_ids": .liste(empfaenger.map { .text($0.id) }),
            ])
        }
        return true
    }

    // Radar

    func projektBewertung(_ id: String, _ userId: String?) -> NeubauBewertung? {
        projektBewertungen.first { $0.neubauprojektId == id && $0.userId == userId }
    }
    func projektBewerten(_ id: String, sterne: Int? = nil, gemerkt: Bool? = nil) async {
        guard let userId else { return }
        let alt = projektBewertungen
        var neu = projektBewertung(id, userId) ?? NeubauBewertung(neubauprojektId: id, userId: userId)
        var zeile: Zeile = ["neubauprojekt_id": .text(id), "user_id": .text(userId), "aktualisiert_am": .text(Format.iso(.now))]
        if let sterne { neu.sterne = sterne; zeile["sterne"] = .ganz(sterne) }
        if let gemerkt {
            neu.gemerkt = gemerkt
            zeile["gemerkt"] = .bool(gemerkt)
            zeile["gemerkt_am"] = JSONWert(gemerkt ? Format.iso(.now) : nil)
        }
        projektBewertungen.removeAll { $0.neubauprojektId == id && $0.userId == userId }
        projektBewertungen.append(neu)
        if !(await schreiben { try await $0.upsert("neubau_bewertungen", zeile, konflikt: "neubauprojekt_id,user_id") }) { projektBewertungen = alt }
    }

    func gesuchStatus(_ g: Baugesuch, _ status: String) async {
        guard let i = gesuche.firstIndex(where: { $0.id == g.id }) else { return }
        gesuche[i].status = status
        let ok = await schreiben { try await $0.aendern("baugesuche", id: g.id, ["status": .text(status), "aktualisiert_am": .text(Format.iso(.now))]) }
        if !ok, let i = gesuche.firstIndex(where: { $0.id == g.id }) { gesuche[i].status = g.status }
    }

    func parzellenBewertung(_ id: String, _ userId: String?) -> ParzellenBewertung? {
        parzellenBewertungen.first { $0.parzelleId == id && $0.userId == userId }
    }
    func parzelleBewerten(_ id: String, sterne: Int? = nil, gemerkt: Bool? = nil) async {
        guard let userId else { return }
        let alt = parzellenBewertungen
        var neu = parzellenBewertung(id, userId) ?? ParzellenBewertung(parzelleId: id, userId: userId)
        var zeile: Zeile = ["parzelle_id": .text(id), "user_id": .text(userId), "aktualisiert_am": .text(Format.iso(.now))]
        if let sterne { neu.sterne = sterne; zeile["sterne"] = .ganz(sterne) }
        if let gemerkt { neu.gemerkt = gemerkt; zeile["gemerkt"] = .bool(gemerkt) }
        parzellenBewertungen.removeAll { $0.parzelleId == id && $0.userId == userId }
        parzellenBewertungen.append(neu)
        if !(await schreiben { try await $0.upsert("parzellen_bewertungen", zeile, konflikt: "parzelle_id,user_id") }) { parzellenBewertungen = alt }
    }
    func parzelleStatus(_ p: Parzelle, _ status: String) async {
        guard let i = parzellen.firstIndex(where: { $0.id == p.id }) else { return }
        parzellen[i].status = status
        let ok = await schreiben { try await $0.aendern("parzellen", id: p.id, ["status": .text(status)]) }
        if !ok, let i = parzellen.firstIndex(where: { $0.id == p.id }) { parzellen[i].status = p.status }
    }
}
