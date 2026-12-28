# Williams Travel on Vercel

This is an independent deployment root for the traveler-facing agency. The published Site is the source of the static frontend. To stage the same build on Vercel, check out the accepted Site source commit, copy the **contents** of its `dist/` into this directory’s `public/` (including guides and assets), then import this directory as a separate Vercel project with framework **Other** and output `public`. Run `node --test tests/model.test.mjs` in the Site checkout before copying. Keep the WGOS operator API on its existing deployment. Record the Site commit and Vercel preview URL together when verifying the deployment.

`POST /api/travel-referral` accepts `{ "consent": true, "event": "provider-click", "source": "shared-trip" }`. Use `landing` for a guide or shared-trip arrival. The client sends only after opt-in and must allow travel planning and provider handoffs when collection is unavailable. Responses include a `recorded` boolean. An unconfigured source, missing consent or direct landing returns `false`. Do not retry an ambiguous failure automatically; the existing telemetry API has no event-idempotency key.

Configure these on the agency project when a WGOS travel brand and its campaigns have been approved:

- `TRAVEL_SITE_ORIGIN` is the exact browser origin, including `https://`, with no trailing slash. Use the correct origin for each deployment environment.
- `WGOS_TRAVEL_BRAND_ID` is the approved agency brand ID. It needs a WGOS brand experience profile.
- `WGOS_TRAVEL_CAMPAIGNS` is a JSON object mapping selected keys `guide-lisbon`, `guide-tokyo`, `guide-san-juan`, `guide-amalfi`, `shared-trip`, `direct` to approved WGOS campaign UUIDs belonging to that brand. Unmapped traffic is skipped. Give each source its own campaign to report separately.

The adapter forwards only to the fixed WGOS public growth-event endpoint and transmits no identity, itinerary or money fields. Browser `provider-click` events become zero-value `CLICK` entries. Attributed `landing` events become `WEBSITE_VISIT`. Collection is anonymous, unauthenticated telemetry and provides directional counts. The WGOS management report uses operator-reviewed settlement records for financial decisions.
