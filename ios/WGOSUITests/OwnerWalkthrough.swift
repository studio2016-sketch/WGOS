import XCTest

final class OwnerWalkthrough: XCTestCase {
  @MainActor
  func testOwnerSession() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    // Never type a fixture credential into a build targeting real services.
    guard app.navigationBars["WGOS Fixture"].waitForExistence(timeout: 15) else {
      XCTFail("Requires the WGOS_UI_TEST simulator build")
      return
    }
    let email = app.textFields["email"]
    email.tap()
    email.typeText("owner@example.test")
    let password = app.secureTextFields["password"]
    password.tap()
    password.typeText("fixture-demo")
    app.buttons["Sign in"].tap()
    XCTAssertTrue(app.navigationBars["Businesses"].waitForExistence(timeout: 15))
    for name in ["Alpha", "Beta"] {
      app.buttons[name].tap()
      XCTAssertTrue(app.navigationBars[name].waitForExistence(timeout: 10))
      let question = app.textFields["question"]
      XCTAssertTrue(question.waitForExistence(timeout: 10))
      XCTAssertFalse(app.staticTexts["reply"].exists)
      if !question.isHittable { app.swipeUp() }
      question.tap()
      // Dismiss the keyboard before reaching for the next row on smaller viewports.
      question.typeText("Pipeline\n")
      XCTAssertEqual(question.value as? String, "Pipeline", app.debugDescription)
      let ask = app.buttons["Ask"]
      XCTAssertTrue(ask.wait(for: \.isEnabled, toEqual: true, timeout: 5))
      if !ask.isHittable { app.swipeUp() }
      ask.tap()
      let reply = app.staticTexts["reply"]
      XCTAssertTrue(reply.waitForExistence(timeout: 10))
      XCTAssertTrue(reply.label.hasPrefix(name == "Alpha" ? "5 " : "2 "))
      app.navigationBars[name].buttons.firstMatch.tap()
      XCTAssertTrue(app.navigationBars["Businesses"].waitForExistence(timeout: 10))
    }
    app.buttons["Sign out"].tap()
    XCTAssertTrue(email.waitForExistence(timeout: 10))
    XCTAssertFalse(app.buttons["Alpha"].exists)
  }
}
