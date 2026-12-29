# Jermaine Williams — entertainment intelligence (R18)
Location: /admin/seo?brand=jermaine#entertainment-intelligence; also linked from the Marketing workspace for permitted users.
A server-rendered, dynamic extension to the existing Search & Sales workspace. Global owner/admin and active, non-revoked Jermaine brand admin/manager memberships only. The SQL repeats the authorization check before returning rows. No public endpoint, schema migration, or report mutation. The underlying WGOS session/identity provisioning behavior is unchanged.

## Metric definitions
- Cohort: active (not archived), PUBLIC_WEB_INQUIRY records for brand jermaine, created during the most recent 90 days through the query timestamp. Not all website visitors or all bookings.
- In progress: current QUALIFYING/DISCOVERY/PROPOSAL/NEGOTIATION state, not certified qualification or historical stage transition.
- Sent proposals: distinct cohort inquiries with at least one same-brand proposal with a recorded sent_at.
- CRM won: current WON state. Win share is undefined when no recorded inquiries exist; not a booking rate per visitor.
- Signed agreement: distinct inquiries with linked same-brand proposal and a SIGNED-status agreement with signed_at. Not independent proof of contract enforceability.
- Recorded payment: distinct inquiries linked to a positive Stripe PAID payment record with a provider external ID and paid_at. Not settled revenue or net profit. Payment mode/refunds/receipts remain separate reconciliation requirements.
- Dimensions: channel, allowlisted public landing page, recognized experience slug/legacy name and allowlisted inquiry entry. Unrecognized values become Other/Unknown/Unspecified; no raw client fields or arbitrary paths are exposed by the report.
- Unavailable read/authorization change is never zero. Empty authorized cohort returns an explicit zero total. All counts are current-state evidence, not chronological funnel stages.

## Verification
Run node --experimental-strip-types --test tests/entertainment/report.test.mjs (Node 22, PGlite). Fixture test uses the exact production SQL and exercises permission denials, brand scope, missing and empty data, 90-day window, archive exclusion, cross-brand joins, duplicate proposals/payment evidence and classification privacy. No synthetic data is written to production. Validate signed-in layout, permissions and actual receipt flow separately in authorized sessions; unauthenticated redirects alone do not certify the signed-in UI.

Genesis integration: strict mode requires the configured active OWNER for global access; scoped active non-revoked Jermaine managers retain access. Blank provider references do not count as payment evidence. Legacy mode unchanged. No external action or production deployment.
