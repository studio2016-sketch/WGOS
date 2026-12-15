# R101–R110 development candidate

This branch integrates selected modules from draft #63 (c282b51) with main at 91e070a. The [earlier ledger](R101-R110.md) is historical. The web release was merged in #73 at bdb7168. Production migration 052 and owner-only access for six commercial businesses were approved and activated on 2026-12-14. Hosted previews remain on hold.

## Acceptance record

The temporary Neon migration branch and production schema checks passed. Read-only database checks returned all six scoped reports with balanced invoice coverage counts. Signed-out requests to the report API returned 403. Following #74, production owner requests succeeded. Aggregated request logs do not establish which businesses returned an answer because questions and reviews use the same endpoint.

For the owner walkthrough, start at /enterprise. If sign-in is required, the fixed return destination sends an authenticated owner back to the briefing. Confirm that all six approved businesses are listed. Expand **Verify business reports** and choose **Check all 6 businesses**. The check runs sequentially for the current list, using the existing report and ASK requests. It compares the report and answer business IDs, the invoice count against the payment comparison buckets, and the pipeline answer against the opportunity count. A count change between reads can cause a mismatch. Retry before investigating a discrepancy. Stop cancels the remaining checks. Only the current tab displays the results, and reloading clears them. A pass applies to the displayed list only. It does not certify the source transactions or bank settlement.

For the separate UI walkthrough, switch businesses, ask a pipeline question and check for the three internal review controls without creating a review. Verify that switching businesses clears the conversation. Record the result without including account or financial data. The synthetic browser suite covers this flow separately.

| Revision | Implementation | Remaining evidence |
| --- | --- | --- |
| R101 | Next.js App Router, Neon Auth session, existing text brand IDs, governance checks and hosted preview hold | Independent role, dependency and resource isolation review including #43 |
| R102 | One PostgreSQL report statement checks owner and brand and reads operations and invoices. The people directory scopes memberships in SQL. | Isolated Neon integration with real session expiry and revocation |
| R103 | Group invoice records by currency and compare eligible USD records through agreements, proposals and payments. Withhold unsupported totals. Ambiguous links and refund activity remain unverified. | Finance review of edge cases and provider sandbox comparison |
| R104 | GET /api/enterprise lists available brands. A single brand query parameter selects the report. JSON POST requires the x-wgos-enterprise header set to 1. | Verify proxy origin, cookies, CORS and denial cases under real Auth |
| R105 | /enterprise provides business selection, operational counts, recorded invoice totals, comparison coverage, Q&A and reviews | Owner accessibility and usability sign-off |
| R106 | OPEN stores an internal evidence snapshot. ACCEPT and REJECT are terminal for that owner, business, adapter and digest. The server regenerates evidence and checks access on write. | Audit migration privileges, retention and concurrency under load |
| R107 | Per-business grants for finance, operations and pipeline reviews | External execution is outside these grants |
| R108 | ASK supports local summaries, exception review and follow-ups. Optional OpenAI classification selects a report topic. | Live provider acceptance and spending controls before enabling classification |
| R109 | iOS 17 SwiftUI app with ephemeral sessions and confirmation for internal decisions | Xcode build, simulator, signed device and authentication acceptance |
| R110 | Local PostgreSQL, Next.js HTTP, Chromium and Swift client acceptance harnesses | Real-service and production acceptance remain open |

## Access and data boundaries

- The feature is off unless WGOS_ENTERPRISE_ENABLED equals true. An existing active OWNER is required. Missing, inactive and other users are denied. The enterprise lookup never provisions or reactivates an identity.
- WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS is a server-managed JSON array of approved commercial IDs. Only include reviewed commercial entities. Exclude private trading, nonprofit and third-party entities. The database additionally requires CONTROLLED and claimed ownership. Unlisted businesses are unavailable. Commercial classification depends on the configured list.
- Owners can read scoped reports and ask questions. Review history and decisions require separate WGOS_ENTERPRISE_REVIEW_GRANTS, a JSON object mapping approved IDs to arrays of adapter names. Omit grants for read-only access. Reviews are personal to the actor. A decision records the displayed evidence and cannot cause payments, publication, messages or provider changes.
- Use an exact trusted WGOS_ENTERPRISE_ORIGIN including scheme and any port behind a reverse proxy. Use separate DATABASE_URL and NEON_AUTH_BASE_URL for isolated integration. Apply database/migrations/052-enterprise-review.sql there before granting reviews. Restrict the application role to required reads, inserts and decision updates.
- Invoice values cover recorded statuses. A match is an internal comparison only. Bank settlement, profit and cash flow cannot be inferred.

## Executive questions

Questions use the selected report. Try “Give me a briefing”, “What needs attention?” and “Why?” to explain invoice comparisons. Pipeline counts include unarchived closed opportunities. Review priorities are based on recorded comparison differences and verification gaps. An answer cannot establish actual profit, settlement, trends or results for an arbitrary date range. The assistant cannot record decisions.

The default path is local. Optional topic classification requires both WGOS_ENTERPRISE_AI_ENABLED=true and a dedicated WGOS_ENTERPRISE_OPENAI_KEY in the server environment. Keep it off until provider use, data handling and billing are approved. Never place the key in a client bundle. Removing the flag and redeploying restores local-only operation.

When enabled, the owner must select the OpenAI option for each question. The web and iOS clients clear the selection on submission. The server sends the current question verbatim and the previous validated topic, if any, to the OpenAI Responses API with storage disabled. Anything typed into the question can be transmitted. Do not include private information. The server does not append report data, account IDs, conversation transcripts or business names. Provider retention policies still apply.

The model can select one of six predefined topics. WGOS generates the final text and figures locally. Invalid or unavailable responses fall back to local matching. The automated portfolio check never opts in. Synthetic HTTP and browser fixtures simulate provider success and failure without a live API key. They do not measure real model accuracy.

## Reproduce locally

Use Node 24 in a credential-free checkout with no environment files. The fixture launcher binds loopback and supplies synthetic identity and SQL providers with fresh PGlite databases. It rejects unexpected fetch destinations.

```sh
npm ci
npm run test:enterprise
node --test --test-isolation=none scripts/integration-release-gate.test.cjs
npm run build -- --webpack
npx tsc --noEmit --incremental false
npx playwright install chromium
npm run acceptance:enterprise
```

Alternatively set CHROMIUM_PATH to an installed Chromium executable. The acceptance runner uses ports 3491, 3492 and 3493. The portfolio test submits the actual login form against synthetic Auth, checks that the owner returns to the requested briefing and opens six business reports in a second tab. For the Linux Swift 6.1 client check, start node tests/enterprise/local-server.cjs on its default port in a separate terminal.

```sh
swiftc -frontend -parse ios/WGOS/*.swift
swiftc ios/WGOS/Client.swift ios/Acceptance.swift -o /tmp/wgos-native
/tmp/wgos-native
```

On macOS run XcodeGen from ios and build the WGOS scheme for an iOS simulator as in .github/workflows/enterprise-ios.yml. Set WGOS_HOST to the approved isolated HTTPS host before any interactive testing. The default host is wgos.app.

## Release hold and rollback

Local checks use synthetic records. A read-only EXPLAIN against the existing schema checked the report plan without executing the report. The migration was exercised only in local fixtures. No hosted preview is authorized. Isolate database, Auth, Blob storage and provider credentials, disable outbound integrations and review the build hold before staging. Verify revoked sessions, tenant isolation, actual provider sandbox evidence, financial exceptions, migration rollback and device behavior. Require independent security review and owner sign-off before deployment.

To suspend enterprise access, disable the feature and remove grants in the affected environment, restart the app and verify the API returns 404. Preserve review records for audit. Revert the application release separately if needed. Review the global people-directory and currency checks separately because the enterprise switch does not disable them.
