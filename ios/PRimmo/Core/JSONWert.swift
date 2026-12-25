import Foundation

/// Werte für Schreibzugriffe, inklusive explizitem null (Swift lässt nil sonst weg)
enum JSONWert: Encodable, Sendable, ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral, ExpressibleByNilLiteral {
    case text(String), zahl(Double), ganz(Int), bool(Bool), liste([JSONWert]), null

    init(stringLiteral v: String) { self = .text(v) }
    init(integerLiteral v: Int) { self = .ganz(v) }
    init(booleanLiteral v: Bool) { self = .bool(v) }
    init(nilLiteral: ()) { self = .null }
    init(_ v: String?) { self = v.map(JSONWert.text) ?? .null }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .text(let v): try c.encode(v)
        case .zahl(let v): try c.encode(v)
        case .ganz(let v): try c.encode(v)
        case .bool(let v): try c.encode(v)
        case .liste(let v): try c.encode(v)
        case .null: try c.encodeNil()
        }
    }
}
typealias Zeile = [String: JSONWert]
