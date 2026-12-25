import XCTest

/// Rundgang durch alle Bereiche mit Demodaten. Die Screenshots landen als Anhänge im Testresultat.
@MainActor
final class RundgangTests: XCTestCase {
    private func starten(_ argumente: [String]) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = argumente
        app.launch()
        return app
    }
    private func foto(_ name: String, warten sekunden: TimeInterval = 2) {
        Thread.sleep(forTimeInterval: sekunden)
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    func testLogin() {
        let app = starten([])
        XCTAssertTrue(app.buttons["Anmelden"].waitForExistence(timeout: 20))
        XCTAssertFalse(app.buttons["Anmelden"].isEnabled)
        foto("01-login")
    }

    func testRundgangHell() { rundgang(schema: "hell") }
    func testRundgangDunkel() { rundgang(schema: "dunkel") }

    private func rundgang(schema: String) {
        let app = starten(["-demo", "-darstellung", schema])
        let reiter = app.tabBars.buttons
        XCTAssertTrue(app.staticTexts["Top-Treffer"].waitForExistence(timeout: 20))
        foto("\(schema)-02-uebersicht", warten: 5)
        app.swipeUp()
        foto("\(schema)-03-uebersicht-unten")

        // Beim Runterscrollen klappt die Tab-Leiste zusammen, beim Hochscrollen kommt sie zurück
        app.swipeDown()
        XCTAssertTrue(reiter["Inserate"].waitForExistence(timeout: 5))
        reiter["Inserate"].tap()
        let zeile = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Musterweg 4'")).firstMatch
        XCTAssertTrue(zeile.waitForExistence(timeout: 10))
        foto("\(schema)-04-inserate", warten: 3)
        zeile.tap()
        XCTAssertTrue(app.staticTexts["Uster, Musterweg 4"].exists || app.staticTexts["CHF 1'390'000"].waitForExistence(timeout: 10))
        foto("\(schema)-05-detail", warten: 3)
        app.swipeUp()
        foto("\(schema)-06-detail-finanzen")
        app.swipeUp()
        foto("\(schema)-07-detail-bewertung")
        app.buttons["Bewerten"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Lage"].waitForExistence(timeout: 10))
        foto("\(schema)-08-bewerten")
        app.buttons["Fertig"].tap()
        app.navigationBars.buttons.firstMatch.tap()

        XCTAssertTrue(reiter["Karte"].waitForExistence(timeout: 10))
        reiter["Karte"].tap()
        foto("\(schema)-09-karte", warten: 6)
        app.buttons["1.28 M"].firstMatch.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Rapperswil-Jona, Seeblick 8'")).firstMatch.waitForExistence(timeout: 5))
        foto("\(schema)-09-karte-auswahl")
        reiter["Radar"].tap()
        XCTAssertTrue(app.staticTexts["Wohnen am Aabach"].waitForExistence(timeout: 10) || app.buttons.matching(NSPredicate(format: "label CONTAINS 'Wohnen am Aabach'")).firstMatch.exists)
        foto("\(schema)-10-radar")
        app.buttons["Parzellen"].firstMatch.tap()
        let parzelle = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Neben Musterweg 12'")).firstMatch
        XCTAssertTrue(parzelle.waitForExistence(timeout: 10))
        parzelle.tap()
        foto("\(schema)-11-parzelle", warten: 5)
        reiter["Mehr"].tap()
        XCTAssertTrue(app.staticTexts["Anna Muster"].waitForExistence(timeout: 10))
        foto("\(schema)-12-mehr")
        app.buttons["Pipeline"].firstMatch.tap()
        foto("\(schema)-13-pipeline")
    }
}
