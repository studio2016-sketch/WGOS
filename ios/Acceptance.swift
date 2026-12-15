import Foundation

@main struct Acceptance {
  static func main() async throws {
    let client = Client()
    let brands = try await client.login("owner@example.test", "fixture")
    precondition(brands.map(\.id) == ["a", "empty"])
    let snapshot = try await client.report("a")
    precondition(snapshot.report.coverage.matched == "1")
    precondition(amount("9007199254740993") == "$90071992547409.93")
    let reply = try await client.ask("How many projects?", brand: "a", previous: nil)
    precondition(reply.topic == "operations")
    precondition(reply.mode == "local" && reply.brandId == "a")
    let summary = try await client.ask("Give me an overview", brand: "a", previous: nil)
    precondition(summary.text.contains("Payment comparison"))
    let empty = try await client.report("empty")
    precondition(empty.reviews.isEmpty && empty.grants.isEmpty)
    await client.logout()
    print("PASS: Swift sign-in, scope, evidence, precise cents, briefing and assistant")
  }
}
