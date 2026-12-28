# D03.6 — hosted commissioning and acceptance checklist

Verified deployed revision 2c4dff3 in the isolated staging project, prior CI run 52231381851 (676 regressions). Configuration inspection found the staging master actor matches exactly one active reserved-domain synthetic owner. No actual owner enrollment choice is recorded. Staging signup is disabled, password setup and OTP proxy routes remain blocked, and the audit principal table is empty with the dedicated writer NOLOGIN. Automation remains paused with zero active recovery grants, merchant profiles or enabled owner routes. No secrets were retrieved or credentials copied.

## Required commissioning

1. Obtain the owner's explicit choice of staging sign-in email and authorization for the provider-supported enrollment flow. Do not reuse a live password or infer an OWNER role from an email. Confirm a trusted, verified staging origin and review an invite-only enrollment path before enabling any additional authentication endpoints; keep general signup disabled.
2. Once identity is established and independently verified, reconcile the exact staged owner actor against the approved principal and staging master configuration. Provision a new narrowly scoped audit service credential through the approved secret-management path, not source code, chat, logs or public configuration. Verify an actual direct-session writer receipt and denial of unrelated access; retain all existing operational holds.
3. Check Vercel deployment metadata and the exact isolated project/revision before giving any sign-in instructions. The URL pattern check in the runner is a guard, not independent proof of project ownership. Never enter credentials on an unverified origin.
4. From a trusted operator workstation with Playwright installed and interactive access to the verified deployment, use:
   `node scripts/hosted-staging-acceptance.cjs <verified-staging-deployment-origin> <independently-verified-business-count>`.
   The runner uses genuine interactive sign-in, tests master inventory, ownership filters, scoped reports, forbidden routes and logout. It does not use fixture cookies, save session state, or automatically enter credentials. Verify each group's expected membership and receipt counts separately against Neon, and repeat unauthorized-identity and mobile acceptance before certification. The runner does not commission identity or audit service.
5. Certify only after authenticated hosted results and database receipts are verified. No payment, email, autonomous workflow or production release is authorized by this inspection.

Current checkpoint: the runner's origin/count argument tests and Node syntax check passed locally. The headed browser flow has not been executed against the hosted deployment because the identity and audit commissioning gates are still open. No deployment or configuration changes in this candidate.
