# Williams Travel on Vercel

Use this directory as the root of a **separate** Vercel project for the agency. The private WGOS operator application stays in the repository root. The tracked `site-source.json` pins the QA'd visual Site revision. The packager reads committed assets from that revision, even if the source checkout contains additional working-tree edits.

## Stage the frontend

1. Obtain an authorized Git checkout of the Site containing the pinned commit. Run its model and UI checks on that revision. Keep the Site's default `dist/deployment.json` as `{"supplierSearch":false,"referrals":false,"privatePreview":true}` in owner-private previews.
2. From this agency directory run `node scripts/stage-site.mjs /path/to/authorized-site-checkout https://agency.example`, substituting the actual HTTPS agency origin. The command stages a fresh `public/`, rewrites the private origin in canonical links and Open Graph URLs/images to the supplied origin, and writes the deployment toggles. Defaults leave supplier searches and attribution disabled, with private preview copy visible. Set `TRAVEL_ENABLE_REFERRALS=true` only after configuring and checking the agency's marketing campaigns. Set `TRAVEL_ENABLE_SUPPLIER_SEARCH=true` only after supplier production access and quotas are approved. Set `TRAVEL_PUBLIC_AUDIENCE=true` only for an approved public audience. `privatePreview` controls copy and does not provide hosting access control.
3. Set matching `TRAVEL_ENABLE_REFERRALS` and `TRAVEL_ENABLE_SUPPLIER_SEARCH` on the Vercel functions as runtime variables. The default handlers use neither visitor telemetry nor production supplier credentials while their respective flags are disabled.
4. Use a clean isolated agency deployment branch containing the staged `public/` and this app. Import with Vercel framework **Other**, output `public`, and root `apps/williams-travel`. Alternatively deploy the staged agency directory using the CLI against its separate project. Configure the agency production hostname, preview protection, provider request quotas and rate limits before public access. Verify that the production hostname matches both canonical metadata and the configured referral origin. Keep the staging and public URLs, Site commit and Vercel version in the release record.

## Consented referral collection

`POST /api/travel-referral` accepts `{ "consent": true, "event": "provider-click", "source": "shared-trip" }`. Use `landing` for a guide or shared-trip arrival. The client sends only after opt-in and must allow travel planning and provider handoffs when collection is unavailable. Responses include a `recorded` boolean. An unconfigured source, missing consent or direct landing returns `false`. Do not retry an ambiguous failure automatically; the existing telemetry API has no event-idempotency key.

Configure these on the agency project when a WGOS travel brand and its campaigns have been approved:

- `TRAVEL_SITE_ORIGIN` is the exact browser origin, including `https://`, with no trailing slash. Use the correct origin for each deployment environment.
- `WGOS_TRAVEL_BRAND_ID` is the approved agency brand ID. It needs a WGOS brand experience profile.
- `WGOS_TRAVEL_CAMPAIGNS` is a JSON object mapping selected keys `guide-lisbon`, `guide-tokyo`, `guide-san-juan`, `guide-amalfi`, `shared-trip`, `direct` to approved WGOS campaign UUIDs belonging to that brand. Unmapped traffic is skipped. Give each source its own campaign to report separately.

The adapter forwards only to the fixed WGOS public growth-event endpoint and transmits no identity, itinerary or money fields. Browser `provider-click` events become zero-value `CLICK` entries. Attributed `landing` events become `WEBSITE_VISIT`. Collection is anonymous, unauthenticated telemetry and provides directional counts. The WGOS management report uses operator-reviewed settlement records for financial decisions.

The campaign report nominates `REVIEW_FOR_REPEAT` only when a campaign has recorded commission receipts, recorded direct expenses, positive net commission after reversals and positive cash contribution after costs. A review signal authorizes no spending. Operators should check cost completeness and timing, especially on organic channels. An empty cost basis or high click count alone cannot qualify a campaign.


## Supplier search

Configure `DUFFEL_ACCESS_TOKEN` only for an authorized live Duffel flight account. The flight adapter handles adult round-trip economy searches between airport codes, requires a live USD offer and excludes expired offers. Configure `BOOKING_DEMAND_TOKEN` and `BOOKING_AFFILIATE_ID` on an approved Booking.com Demand account for the stay and car adapters. Car availability requires car-search access, a destination airport, trip dates and driver age. Same-airport pickup and return reference rates use noon local time and one vehicle. Its supported destinations and occupancy limits are enforced before provider lookup. Displayed lodging rates are U.S. desktop reference rates for the full stay. Confirm mandatory fees, eligibility, availability and final terms on the supplier's site. The search endpoints do not place a reservation or charge a traveler.

Check provider-side limits and apply Vercel deployment rate limits before enabling public access. Instance-local limits do not bound total requests across serverless instances. Test both the first authorized production search and exhausted-quota behavior on a protected preview before publishing. Keep credentials in the separate project's server environment.

Run `npm test` in this deployment root for supplier-contract and disabled-function tests. Run `npm run test:enterprise` from the WGOS root for the settlement, campaign, referral and packaging tests. Both suites use local fixtures.
