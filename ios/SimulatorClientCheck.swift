#if os(Linux)
import Foundation
@main struct SessionCheck {
 static func main() async throws {
   let client = Client()
   do {
     _ = try await client.login("owner@example.test","invalid")
     fatalError("Expected synthetic denial")
   } catch Client.Failure.denied {}
   let brands = try await client.login("owner@example.test","fixture-demo")
   precondition(brands.map(\.name) == ["Alpha", "Beta"])
   for (brand,expected) in zip(brands,["5","2"]) {
     let data = try await client.report(brand.id)
     precondition(data.report.operations.counts["non_archived_opportunities"] == expected)
     precondition(data.grants.isEmpty && data.reviews.isEmpty && data.modelAvailable == false)
     let a = try await client.ask("Pipeline",brand:brand.id,previous:nil)
     precondition(a.text.hasPrefix(expected+" ") && a.topic == "pipeline")
   }
   await client.logout()
   let next = Client()
   do {
      _ = try await next.report("a")
      fatalError("A fresh client must have no session")
   } catch Client.Failure.denied {}
   print("PASS native Swift synthetic invalid login, owner access, two scoped answers and session isolation")
 }
}
#endif
