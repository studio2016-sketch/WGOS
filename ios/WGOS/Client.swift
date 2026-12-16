import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

struct Brand: Decodable, Identifiable { let id, name: String }
struct Directory: Decodable { let brands: [Brand] }
struct Bucket: Decodable {
  let currency, invoiceRecords, amountStatus: String
  let recordedTotalCents, recordedDueCents: String?
}
struct Report: Decodable {
  struct Operations: Decodable { let counts: [String: String] }
  struct Invoices: Decodable { let groups: [Bucket] }
  struct Coverage: Decodable { let matched, different, unverified: String }
  let brandId: String
  let operations: Operations
  let invoices: Invoices
  let coverage: Coverage
}
struct Review: Decodable, Identifiable {
  let id, adapter, digest: String
  let decision: String?
}
struct Briefing: Decodable {
  let modelAvailable: Bool?
  let report: Report
  let reviews: [Review]
  let grants: [String]
  let digests: [String: String]
}
struct Reply: Decodable {
  let brandId: String
  let mode: String?
  let text: String
  let topic: String?
}

func amount(_ cents: String?) -> String {
  guard let cents, !cents.isEmpty, cents.utf8.allSatisfy({ (48...57).contains($0) }) else {
    return "Withheld"
  }
  let s = String(repeating: "0", count: max(0, 3 - cents.count)) + cents
  return "$" + s.dropLast(2) + "." + s.suffix(2)
}

private final class SameHost: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

final class Client {
  enum Failure: Error { case denied, stale, invalid }
  private let base: URL
  private let session: URLSession
  init() {
    #if os(Linux) || (targetEnvironment(simulator) && WGOS_UI_TEST)
      base = URL(string: "http://127.0.0.1:3489")!
    #else
      let host = Bundle.main.object(forInfoDictionaryKey: "WGOSHost") as? String ?? "wgos.app"
      precondition(host.range(of: "^[a-zA-Z0-9.-]+$", options: .regularExpression) != nil)
      base = URL(string: "https://" + host)!
    #endif
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.httpCookieAcceptPolicy = .always
    config.httpShouldSetCookies = true
    config.timeoutIntervalForRequest = 20
    session = URLSession(configuration: config, delegate: SameHost(), delegateQueue: nil)
  }
  deinit { session.invalidateAndCancel() }

  private func request(_ path: String, brand: String? = nil, body: [String: Any]? = nil)
    async throws -> Data
  {
    var url = base.appendingPathComponent(path)
    if let brand { url.append(queryItems: [URLQueryItem(name: "brand", value: brand)]) }
    var req = URLRequest(url: url)
    if let body {
      req.httpMethod = "POST"
      req.setValue("application/json", forHTTPHeaderField: "Content-Type")
      req.setValue("1", forHTTPHeaderField: "x-wgos-enterprise")
      req.httpBody = try JSONSerialization.data(withJSONObject: body)
    }
    let (data, response) = try await session.data(for: req)
    guard let http = response as? HTTPURLResponse else { throw Failure.invalid }
    if http.statusCode == 409 { throw Failure.stale }
    #if os(Linux)
      // FoundationNetworking may skip session cookies for numeric loopback hosts.
      if let cookie = http.value(forHTTPHeaderField: "Set-Cookie") {
        for item in HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": cookie], for: url) {
          session.configuration.httpCookieStorage?.setCookie(item)
        }
      }
    #endif
    guard http.statusCode == 200 else { throw Failure.denied }
    return data
  }
  func login(_ email: String, _ password: String) async throws -> [Brand] {
    _ = try await request(
      "api/auth/sign-in/email", body: ["email": email, "password": password, "rememberMe": false])
    let data = try await request("api/enterprise")
    return try JSONDecoder().decode(Directory.self, from: data).brands
  }
  func report(_ id: String) async throws -> Briefing {
    let data = try await request("api/enterprise", brand: id)
    let result = try JSONDecoder().decode(Briefing.self, from: data)
    guard result.report.brandId == id else { throw Failure.invalid }
    return result
  }
  func ask(_ question: String, brand: String, previous: String?, useModel: Bool = false) async throws -> Reply {
    let data = try await request(
      "api/enterprise", brand: brand,
      body: ["action": "ASK", "question": question, "previous": previous ?? "", "useModel": useModel])
    let reply = try JSONDecoder().decode(Reply.self, from: data)
    guard reply.brandId == brand else { throw Failure.invalid }
    return reply
  }
  func review(brand: String, adapter: String, digest: String, id: String, action: String)
    async throws
  {
    _ = try await request(
      "api/enterprise", brand: brand,
      body: ["adapter": adapter, "digest": digest, "id": id, "action": action])
  }
  func logout() async {
    _ = try? await request("api/auth/sign-out", body: [:])
    session.invalidateAndCancel()
  }
}
