import CoreLocation
import Foundation

enum Geo {
    /// Luftbild-Kachel (SWISSIMAGE) an der Position, gleich wie luftbildUrl() in src/lib/geo.ts
    static func luftbild(_ lat: Double, _ lng: Double, zoom: Int = 18) -> URL {
        let n = pow(2, Double(zoom))
        let x = Int((lng + 180) / 360 * n)
        let rad = lat * .pi / 180
        let y = Int((1 - log(tan(rad) + 1 / cos(rad)) / .pi) / 2 * n)
        return URL(string: "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/\(zoom)/\(x)/\(y).jpeg")!
    }

    /// Fester Versatz für Einträge, die nur auf Ortsebene bekannt sind, damit sich Pins nicht überdecken
    static func versatz(_ id: String, _ lat: Double, _ lng: Double) -> CLLocationCoordinate2D {
        var h: UInt32 = 0
        for c in id.utf16 { h = h &* 31 &+ UInt32(c) }
        let winkel = Double(h % 360) * .pi / 180
        let radius = 0.002 + Double((h >> 9) % 100) / 100 * 0.004
        return CLLocationCoordinate2D(latitude: lat + sin(winkel) * radius, longitude: lng + cos(winkel) * radius * 1.45)
    }

    static func position(_ id: String, _ lat: Double?, _ lng: Double?, genau: Bool) -> CLLocationCoordinate2D? {
        guard let lat, let lng else { return nil }
        return genau ? CLLocationCoordinate2D(latitude: lat, longitude: lng) : versatz(id, lat, lng)
    }
}
