import SwiftUI

@main struct WGOSApp: App {
  @Environment(\.scenePhase) private var phase
  var body: some Scene {
    WindowGroup {
      Home().privacySensitive().overlay {
        if phase != .active { Color(uiColor: .systemBackground).ignoresSafeArea() }
      }
    }
  }
}

struct Home: View {
  @State private var client = Client()
  @State private var email = ""
  @State private var password = ""
  @State private var brands: [Brand]?
  @State private var busy = false
  @State private var failed = false
  var body: some View {
    NavigationStack {
      if let brands {
        List {
          if brands.isEmpty { Text("No businesses available.") }
          ForEach(brands) { brand in
            NavigationLink(brand.name) { Business(client: client, brand: brand) }
          }
        }.navigationTitle("Businesses").toolbar {
          Button("Sign out") {
            let old = client
            self.brands = nil
            client = Client()
            email = ""
            Task { await old.logout() }
          }
        }
      } else {
        Form {
          TextField("Email", text: $email).accessibilityIdentifier("email").textContentType(.username)
            .textInputAutocapitalization(.never).keyboardType(.emailAddress)
          SecureField("Password", text: $password).accessibilityIdentifier("password").textContentType(.password)
          Button("Sign in") {
            busy = true
            failed = false
            Task {
              defer {
                password = ""
                busy = false
              }
              do { brands = try await client.login(email, password) } catch {
                failed = true
                client = Client()
              }
            }
          }.disabled(email.isEmpty || password.isEmpty || busy)
          if failed { Text("Unable to load the owner workspace. Check access and connectivity.") }
        }
        #if targetEnvironment(simulator) && WGOS_UI_TEST
          .navigationTitle("WGOS Fixture")
        #else
          .navigationTitle("WGOS")
        #endif
      }
    }
  }
}

struct Business: View {
  let client: Client
  let brand: Brand
  @State private var data: Briefing?
  @State private var question = ""
  @State private var useModel = false
  @State private var reply: Reply?
  @State private var status = ""
  @State private var busy = false
  @State private var pending: Review?
  @State private var action = ""

  private func load() async {
    do {
      data = try await client.report(brand.id)
      status = ""
    } catch {
      data = nil
      reply = nil
      status = "Unable to load report. Refresh or sign in again."
    }
  }
  var body: some View {
    List {
      if !status.isEmpty { Text(status) }
      if let data {
        let report = data.report
        Section("Operations") {
          ForEach(report.operations.counts.keys.sorted(), id: \.self) { key in
            LabeledContent(
              key.replacingOccurrences(of: "_", with: " ").capitalized,
              value: report.operations.counts[key] ?? "—")
          }
        }
        Section("All invoices") {
          ForEach(report.invoices.groups, id: \.currency) { group in
            Text("\(group.currency) · \(group.invoiceRecords) records")
            LabeledContent("Recorded", value: amount(group.recordedTotalCents))
            LabeledContent("Due", value: amount(group.recordedDueCents))
          }
          Text(
            "\(report.coverage.matched) matched · \(report.coverage.different) different · \(report.coverage.unverified) unverified"
          )
          Text("Settlement and profit remain unverified.").font(.caption)
        }
        Section("Ask about this business") {
          TextField("Question", text: $question).accessibilityIdentifier("question").disabled(busy)
          if data.modelAvailable == true {
            Toggle("Send this question and the previous topic to OpenAI. Leave out sensitive details.", isOn: $useModel).disabled(busy)
          }
          Button("Ask") {
            let requested = useModel && data.modelAvailable == true
            useModel = false
            busy = true
            Task {
              defer { busy = false }
              do {
                reply = try await client.ask(question, brand: brand.id, previous: reply?.topic, useModel: requested)
                question = ""
                status = ""
              } catch {
                reply = nil
                status = "Question unavailable. Refresh the report."
              }
            }
          }.disabled(question.isEmpty || question.count > 500 || busy)
          if let reply {
            Text(reply.text).accessibilityIdentifier("reply")
            if reply.mode == "model" { Text("Topic interpreted by OpenAI").font(.caption) }
            if reply.mode == "fallback" { Text("Model unavailable. Answered locally.").font(.caption) }
          }
        }
        ForEach(data.grants, id: \.self) { adapter in
          Section(adapter.capitalized + " review") {
            if let digest = data.digests[adapter] {
              if let record = data.reviews.first(where: {
                $0.adapter == adapter && $0.digest == digest
              }) {
                if let decision = record.decision {
                  Text(decision)
                } else {
                  Button("Accept") {
                    action = "ACCEPT"
                    pending = record
                  }
                  Button("Reject") {
                    action = "REJECT"
                    pending = record
                  }
                }
              } else {
                Button("Start review") {
                  action = "OPEN"
                  pending = Review(id: "", adapter: adapter, digest: digest, decision: nil)
                }
              }
            }
          }.disabled(busy)
        }
      } else if status.isEmpty {
        ProgressView()
      }
    }.navigationTitle(brand.name).task { await load() }.refreshable { await load() }
      .alert(
        "Record internal review?",
        isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } }),
        presenting: pending
      ) { item in
        Button(action) {
          busy = true
          Task {
            defer { busy = false }
            do {
              try await client.review(
                brand: brand.id, adapter: item.adapter, digest: item.digest, id: item.id,
                action: action)
              await load()
            } catch { status = "Review unavailable. Refresh before retrying." }
          }
        }
        Button("Cancel", role: .cancel) {}
      } message: { item in
        Text(
          "\(brand.name) · \(item.adapter). Decisions are final for this snapshot. No external action."
        )
      }
  }
}
