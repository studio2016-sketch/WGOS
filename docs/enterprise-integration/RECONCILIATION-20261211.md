# R1–R160 source reconciliation and local integration

This development branch preserves the distinction between recovered history, implemented reference behavior, local verification and production acceptance. No production merge, migration, deployment, payment, message or scheduled automation is authorized or performed by this work.

## Changes

- Reconciled the 160-entry register against recovered R1–R83 artifacts and original conversation evidence. Planning messages are specifications, not executable releases.
- Recovered and independently tested the R84, R90 and R100 original archives. R85–R89 are implemented in cumulative R90; R91–R100 in cumulative R100. R100 is an offline SQLite reference, not a replacement for the live schema.
- Audited 54 original Python release archives in 61 isolated suite runs. There were 6,517 inherited test executions, including repeated cases across releases. Original R63 omitted its finance dependency; restoring the byte-identical R62/R64 finance files in a disposable candidate made all 266 R63 tests pass. Originals remain unchanged. Detailed evidence belongs to the private master recovery archive.
- Replaced sequential executive report queries with one authorized SQL statement. Counts and currency buckets now use one database snapshot. Unsupported currency amounts remain withheld, big integers stay decimal strings, and recorded invoices remain distinct from receivables, settlement and actual profit.
- Fixed the personnel directory's membership column (`membership_role`) and filtered shared personnel memberships to the viewer's permitted businesses. Authorization and the selected business are rechecked within the SQL statement.
- Added an exact decimal forecast contract that converts dollars, thousands and cents conservatively. Cash distributions are not counted twice as profit; hypothetical forecasts cannot become verified business evidence or investment authorization. All 24 recovered R80 scenarios passed the private Python-to-JavaScript unit/parity check.

## Verification

- `npm run test:enterprise`: 114 passed, including eight in-memory PostgreSQL integration cases and eight forecast contract cases. PostgreSQL tests execute the real tagged SQL against synthetic schema fixtures; they do not use a production database or authenticate a live Neon session.
- `node --test scripts/integration-release-gate.test.cjs`: nine passed.
- `node --test tests/festival-access.cjs tests/workspace-links.cjs tests/retail-order-queue.cjs`: three existing script suites passed.
- `npm run build`: full Next.js 16.0.10/Turbopack and TypeScript build passed with a credential-free local environment. Build output is not deployed.
- Runtime: Node 24.24.0 and Python 3.12. Inherited package/module-type warnings remain; no broad dependency upgrade was undertaken.

## Remaining implementation and acceptance

R101–R160 were proposed milestones. Partial implementations on existing development branches do not establish complete releases. The register retains remaining API/UI, evidence adapters, workforce, revenue automation, marketing, operations, venture and native iOS work. A directory, read-only report or scenario calculator is not the entire corresponding milestone.

Authenticated staging, complete role/tenant tests against the real application schema, payment/signature sandbox acceptance, genuine financial evidence, independent security review and production release approval remain open. Read-only provider metadata showed only the production Neon branch ready; prior QA branches were archived. No cloud resource was created or reactivated.

The hosted nonproduction release hold remains in place. Keep this branch out of production until resource isolation and the remaining acceptance gates are satisfied. Do not treat local tests as live acceptance or reactivate paused hourly development.
