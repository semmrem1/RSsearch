import Foundation
import Security

/// Anmeldung im Keychain, nur auf diesem Gerät und nur nach dem ersten Entsperren lesbar
enum Schluesselbund {
    private static var basis: [String: Any] { [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ch.primmo.app",
        kSecAttrAccount as String: "sitzung",
    ] }

    static func lesen() -> Data? {
        var suche = basis
        suche[kSecReturnData as String] = true
        var resultat: CFTypeRef?
        guard SecItemCopyMatching(suche as CFDictionary, &resultat) == errSecSuccess else { return nil }
        return resultat as? Data
    }

    static func schreiben(_ daten: Data) {
        SecItemDelete(basis as CFDictionary)
        var neu = basis
        neu[kSecValueData as String] = daten
        neu[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(neu as CFDictionary, nil)
    }

    static func loeschen() { SecItemDelete(basis as CFDictionary) }
}
