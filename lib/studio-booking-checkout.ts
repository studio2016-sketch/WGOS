import "server-only";
import type Stripe from "stripe";
import {bookingMinorAmount} from "./stripe-amount";
import {db} from "./db";

export const studioBrand = "studio2016";

type StudioBooking = {
  agreement_id: string; proposal_id: string; snapshot_id: string; proposal_title: string;
  client_email: string | null; deposit_amount: string; one_time_total: string; currency: string;
  public_domain: string; webhook_secret_env_var: string;
};

export function studioPublishableKey(live: boolean) {
  const key = process.env.STRIPE_PUBLISHABLE_KEY_STUDIO2016 || "";
  if (!key.startsWith(live ? "pk_live_" : "pk_test_")) {
    throw new Error("Studio2016 checkout needs a publishable key for the same Stripe mode.");
  }
  return key;
}

export async function latestStudioSession(agreementId: string) {
  const sql = db();
  const [event] = await sql`SELECT metadata->>'sessionId' AS id FROM wgos.audit_events
    WHERE entity_type='agreement' AND entity_id=${agreementId} AND action='STRIPE_CHECKOUT_CREATED'
    ORDER BY created_at DESC LIMIT 1`;
  return event?.id ? String(event.id) : null;
}

export async function createStudioCheckout(row: StudioBooking, client: Stripe, live: boolean, actor: string) {
  const sql = db();
  if ((live && process.env.WGOS_ENVIRONMENT === "staging") || (!live && process.env.VERCEL_ENV === "production")) {
    throw new Error("The Studio2016 Stripe mode does not match the WGOS environment.");
  }
  const domain = String(row.public_domain).toLowerCase();
  if (!["studio2016.com", "www.studio2016.com"].includes(domain)) {
    throw new Error("Configure the Studio2016 payment domain before issuing a checkout.");
  }
  const base = new URL(process.env.STUDIO2016_CHECKOUT_ORIGIN || `https://${domain}`);
  if (base.protocol !== "https:" || (live && base.hostname !== domain && base.hostname !== "www.studio2016.com")) {
    throw new Error("Invalid Studio2016 checkout origin.");
  }
  const deposit = Number(row.deposit_amount);
  const amount = deposit > 0 ? deposit : Number(row.one_time_total);
  const currency = String(row.currency || "").trim().toUpperCase();
  const minorAmount = bookingMinorAmount(amount, currency);
  const kind = deposit > 0 ? "DEPOSIT" : "FULL_PAYMENT";
  const link = (sessionId: string) => {
    const clientUrl = `${base.origin}/pay/${row.agreement_id}?session_id=${encodeURIComponent(sessionId)}`;
    return {url: clientUrl, clientUrl, sessionId, amount, currency};
  };

  const [paid] = await sql`SELECT provider, provider_external_id FROM wgos.payments
    WHERE snapshot_id=${row.snapshot_id}::uuid AND status IN ('PAID','SUCCEEDED') LIMIT 1`;
  if (paid) {
    if (paid.provider === "STRIPE" && String(paid.provider_external_id).startsWith("cs_")) return link(String(paid.provider_external_id));
    throw new Error("A payment is already recorded for this booking.");
  }

  const priorId = await latestStudioSession(row.agreement_id);
  if (priorId) {
    const prior = await client.checkout.sessions.retrieve(priorId, {expand: ["payment_intent"]});
    if (prior.metadata?.wgos_agreement_id !== row.agreement_id || prior.metadata?.wgos_brand_id !== studioBrand) {
      throw new Error("The prior checkout does not match this agreement.");
    }
    const intent = typeof prior.payment_intent === "object" ? prior.payment_intent : null;
    const failed = prior.status === "complete" && prior.payment_status === "unpaid" && intent?.status === "requires_payment_method";
    if (prior.status !== "expired" && !failed) return link(prior.id);
  }

  studioPublishableKey(live);
  if (!process.env[row.webhook_secret_env_var]) throw new Error("Configure the Studio2016 payment webhook first.");
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment", ui_mode: "embedded_page",
    return_url: `${base.origin}/pay/complete?session_id={CHECKOUT_SESSION_ID}`,
    redirect_on_completion: "if_required",
    branding_settings: {display_name: "STUDIO2016", background_color: "#ffffff", button_color: "#715324", border_style: "rounded", font_family: "inter"},
    adaptive_pricing: {enabled: false},
    customer_email: row.client_email || undefined,
    line_items: [{quantity: 1, price_data: {currency: currency.toLowerCase(), unit_amount: minorAmount, product_data: {
      name: deposit > 0 ? "Studio2016 booking deposit" : "Studio2016 booking payment",
      description: row.proposal_title || "Production agreement",
    }}}],
    metadata: {wgos_agreement_id: row.agreement_id, wgos_proposal_id: row.proposal_id, wgos_snapshot_id: row.snapshot_id, wgos_brand_id: studioBrand, wgos_payment_kind: kind},
    payment_intent_data: {metadata: {wgos_agreement_id: row.agreement_id, wgos_proposal_id: row.proposal_id, wgos_brand_id: studioBrand}},
    integration_identifier: "studio2016_booking_gxmprwkd",
  };
  const scope = "studio2016-booking-checkout";
  const key = `${row.snapshot_id}:${priorId || "first"}`;
  // Freeze the request before contacting Stripe. Concurrent issuers retry the same operation.
  await sql`INSERT INTO wgos.idempotency_keys(scope,key,request_hash,response_body)
    VALUES(${scope},${key},${key},${JSON.stringify({params})}::jsonb) ON CONFLICT DO NOTHING`;
  const [op] = await sql`SELECT response_body, created_at FROM wgos.idempotency_keys WHERE scope=${scope} AND key=${key}`;
  if (op.response_body.sessionId) return link(op.response_body.sessionId);
  if (Date.now() - new Date(op.created_at).getTime() >= 23 * 3600_000) {
    throw new Error("Review the unresolved Stripe attempt before issuing another payment.");
  }
  const session = await client.checkout.sessions.create(op.response_body.params, {idempotencyKey: scope + ":" + key});
  await sql`WITH saved AS (
    UPDATE wgos.idempotency_keys SET response_body=response_body || jsonb_build_object('sessionId',${session.id}::text)
    WHERE scope=${scope} AND key=${key} AND NOT (response_body ? 'sessionId') RETURNING key
  ) INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
    SELECT ${actor},'STRIPE_CHECKOUT_CREATED','agreement',${row.agreement_id},
      jsonb_build_object('proposalId',${row.proposal_id}::text,'sessionId',${session.id}::text,'amount',${amount}::numeric) FROM saved`;
  return link(session.id);
}
