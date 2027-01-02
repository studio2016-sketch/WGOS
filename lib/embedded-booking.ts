import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { stripeForEnv } from "./stripe";
import { assertRemoteBassQuote, bookingInstallment, januaryBassOffer, remoteBassOffer, remoteBassPriceUsd } from "./booking-installment";

const brand = "jermaine";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function issueEmbeddedBooking(input: { agreementId: string; actor: string; balance?: boolean }) {
  const sql = db();
  const [row] = await sql`
    SELECT a.status, a.id, a.proposal_version, s.id AS snapshot_id, s.proposal_id, s.client_email,
           s.one_time_total, s.monthly_total, s.deposit_amount, s.snapshot->>'offerCode' AS snapshot_offer,
           (s.snapshot->>'offerCode' IN (${remoteBassOffer},${januaryBassOffer}) OR o.discovery->>'inquiryEntry'='remote-bass') AS remote_bass, COALESCE(s.snapshot->>'currency',p.currency) AS currency,
           b.name AS brand_name, x.public_domain, pp.secret_env_var, pp.webhook_secret_env_var, pp.complete_for_payment, pp.payment_mode
    FROM wgos.agreements a JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=a.proposal_id
    JOIN wgos.proposals p ON p.id=s.proposal_id JOIN wgos.brands b ON b.id=p.brand_id
    LEFT JOIN wgos.opportunities o ON o.id=p.opportunity_id
    JOIN wgos.brand_experience_profiles x ON x.brand_id=b.id JOIN wgos.brand_payment_profiles pp ON pp.brand_id=b.id
    WHERE a.id=${input.agreementId}::uuid AND b.id=${brand}`;
  if (!row || row.status !== "SIGNED") throw new Error("A signed booking agreement is required.");
  if (!row.complete_for_payment || row.payment_mode !== "DIRECT_STRIPE_ACCOUNT" || !process.env[String(row.webhook_secret_env_var)])
    throw new Error("Booking payments are not commissioned for this business.");
  const key = process.env.STRIPE_PUBLISHABLE_KEY_JERMAINE || "";
  const secret = process.env[String(row.secret_env_var)] || "";
  const mode = secret.startsWith("sk_live_") ? "live" : secret.startsWith("sk_test_") ? "test" : "";
  if (!mode || !key.startsWith("pk_" + mode + "_")) throw new Error("Configure matching booking payment keys.");
  const host = String(row.public_domain || "").toLowerCase();
  if (!["jermainewilliams.com", "www.jermainewilliams.com"].includes(host)) throw new Error("Review the booking domain.");
  let base = "https://" + host;
  if (mode === "test") {
    const origin = process.env.WGOS_BOOKING_TEST_SITE_ORIGIN_JERMAINE;
    if (!origin) throw new Error("Configure the test booking site before issuing a test payment link.");
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.origin !== origin || ["jermainewilliams.com","www.jermainewilliams.com"].includes(url.hostname))
      throw new Error("Use a dedicated HTTPS test booking origin.");
    base = url.origin;
  }
  const [payments] = await sql`SELECT COALESCE(sum(amount),0) AS paid FROM wgos.payments
    WHERE snapshot_id=${row.snapshot_id}::uuid AND proposal_id=${row.proposal_id}::uuid AND currency=${row.currency}
      AND provider IS NOT NULL AND provider_external_id IS NOT NULL AND paid_at IS NOT NULL AND status IN ('PAID','SUCCEEDED')`;
  if (row.remote_bass) {
    assertRemoteBassQuote(Number(row.one_time_total), Number(row.monthly_total), Number(row.deposit_amount), String(row.currency), row.snapshot_offer);
    if (input.balance || Number(payments.paid) > 0) throw new Error("This session requires a single full payment. Review any existing payment before collecting.");
  }
  const unit = bookingInstallment(Number(row.one_time_total), row.remote_bass ? 0 : Number(row.deposit_amount), Number(payments.paid), Boolean(input.balance));
  const currency = String(row.currency).toLowerCase();
  // Existing booking prices use decimal US dollars. Do not reinterpret a different currency's minor units.
  if (currency !== "usd") throw new Error("Embedded booking collection currently supports USD.");
  const client = stripeForEnv(String(row.secret_env_var));
  const [last] = await sql`SELECT metadata->>'sessionId' AS id FROM wgos.audit_events
    WHERE entity_type='agreement' AND entity_id=${input.agreementId} AND action='STRIPE_CHECKOUT_CREATED'
      AND metadata->>'sessionId' IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1`;
  const previous = last ? await client.checkout.sessions.retrieve(String(last.id)) : null;
  if (previous && (previous.metadata?.wgos_snapshot_id !== row.snapshot_id || previous.metadata?.wgos_brand_id !== brand))
    throw new Error("The previous session needs reconciliation.");
  if (previous?.status === "complete" && (!input.balance || previous.metadata?.wgos_payment_kind !== "DEPOSIT" || previous.payment_status !== "paid"))
    throw new Error("A payment is complete or processing. Check WGOS before collecting again.");
  if (previous?.status === "open" && (previous.amount_total !== unit.cents || previous.currency !== currency || previous.metadata?.wgos_payment_kind !== unit.kind))
    throw new Error("An open payment link has different terms. Reconcile it before issuing a new link.");
  const metadata = { wgos_agreement_id: input.agreementId, wgos_proposal_id: String(row.proposal_id),
    wgos_snapshot_id: String(row.snapshot_id), wgos_brand_id: brand, wgos_payment_kind: unit.kind, wgos_booking_flow: "embedded_v1" };
  const session = previous?.status === "open" ? previous : await client.checkout.sessions.create({
    mode: "payment", ui_mode: "embedded_page", customer_email: row.client_email || undefined,
    return_url: base + "/pay/complete?session_id={CHECKOUT_SESSION_ID}",
    redirect_on_completion: "if_required", metadata, payment_intent_data: { metadata },
    line_items: [{ price_data: { currency, unit_amount: unit.cents, product_data: {
      name: row.brand_name + " — " + unit.kind.replaceAll("_", " ").toLowerCase(),
    } }, quantity: 1 }],
  }, { idempotencyKey: ["booking", row.snapshot_id, unit.kind, unit.cents, previous?.id || "first"].join(":") });
  if (!previous || previous.id !== session.id) {
    await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
      VALUES (${input.actor},'STRIPE_CHECKOUT_CREATED','agreement',${input.agreementId},
      ${JSON.stringify({ proposalId: row.proposal_id, sessionId: session.id, amount: unit.cents / 100 })}::jsonb)`;
  }
  const link = new URL("/pay/" + input.agreementId, base);
  link.searchParams.set("session_id", session.id);
  if (session.ui_mode === "embedded_page") {
    const token = randomBytes(32).toString("base64url");
    await sql`INSERT INTO wgos.proposal_access_tokens(proposal_id,proposal_version,token_hash,purpose)
      VALUES(${row.proposal_id}::uuid,${row.proposal_version},${hash(token)},${"CLIENT_PAYMENT:" + session.id})`;
    link.searchParams.set("access", token);
  }
  return { url: link.href, clientUrl: link.href, sessionId: session.id, amount: unit.cents / 100, currency: currency.toUpperCase() };
}

export async function openEmbeddedBooking(agreementId: string, sessionId: string, token: string) {
  if (!/^[0-9a-f-]{36}$/i.test(agreementId) || !/^cs_[a-zA-Z0-9_]{1,235}$/.test(sessionId) || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const sql = db();
  const [row] = await sql`SELECT a.snapshot_id, pp.secret_env_var, snap.snapshot->>'offerCode' AS snapshot_offer,
    (snap.snapshot->>'offerCode' IN (${remoteBassOffer},${januaryBassOffer}) OR o.discovery->>'inquiryEntry'='remote-bass') AS remote_bass
    FROM wgos.agreements a
    JOIN wgos.proposals p ON p.id=a.proposal_id JOIN wgos.brand_payment_profiles pp ON pp.brand_id=p.brand_id
    JOIN wgos.accepted_snapshots snap ON snap.id=a.snapshot_id AND snap.proposal_id=p.id
    LEFT JOIN wgos.opportunities o ON o.id=p.opportunity_id
    JOIN wgos.proposal_access_tokens t ON t.proposal_id=p.id AND t.proposal_version=a.proposal_version
    WHERE a.id=${agreementId}::uuid AND p.brand_id=${brand} AND a.status='SIGNED' AND pp.complete_for_payment
    AND pp.payment_mode='DIRECT_STRIPE_ACCOUNT' AND t.token_hash=${hash(token)} AND t.revoked_at IS NULL
    AND (t.purpose=${"CLIENT_PAYMENT:" + sessionId} OR t.purpose='CLIENT_AGREEMENT') LIMIT 1`;
  if (!row) return null;
  const s = await stripeForEnv(String(row.secret_env_var)).checkout.sessions.retrieve(sessionId);
  const key = process.env.STRIPE_PUBLISHABLE_KEY_JERMAINE || "";
  if (s.status !== "open" || s.ui_mode !== "embedded_page" || !s.client_secret ||
      s.metadata?.wgos_agreement_id !== agreementId || s.metadata?.wgos_brand_id !== brand ||
      s.metadata?.wgos_snapshot_id !== row.snapshot_id || !key.startsWith(s.livemode ? "pk_live_" : "pk_test_")) return null;
  if (row.remote_bass && (s.metadata?.wgos_payment_kind !== "FULL_PAYMENT" ||
      s.currency !== "usd" || s.amount_total !== remoteBassPriceUsd(row.snapshot_offer) * 100)) return null;
  return { publishableKey: key, clientSecret: s.client_secret };
}

export async function recordEmbeddedReceipt(session: {
  id: string; amount_total: number | null; currency: string | null; metadata: Record<string, string> | null;
}) {
  const meta = session.metadata || {};
  const amount = Number(session.amount_total || 0) / 100;
  const currency = String(session.currency || "").toUpperCase();
  if (amount <= 0 || meta.wgos_brand_id !== brand || currency !== "USD" ||
      !["DEPOSIT","FULL_PAYMENT","BALANCE"].includes(meta.wgos_payment_kind))
    throw new Error("Payment does not match the booking.");
  const sql = db();
  // The ledger, owner notification and outbox event commit together, including on webhook retry.
  const receipt = await sql`
    WITH contract AS (
      SELECT p.id AS proposal_id, s.id AS snapshot_id FROM wgos.agreements a
      JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=a.proposal_id
      JOIN wgos.proposals p ON p.id=a.proposal_id
      WHERE p.brand_id=${brand} AND a.id=${meta.wgos_agreement_id}::uuid AND a.status='SIGNED'
      AND p.id=${meta.wgos_proposal_id}::uuid AND s.id=${meta.wgos_snapshot_id}::uuid
      AND upper(COALESCE(s.snapshot->>'currency',p.currency))=${currency}
      AND EXISTS (SELECT 1 FROM wgos.audit_events ev WHERE ev.action='STRIPE_CHECKOUT_CREATED'
        AND ev.entity_type='agreement' AND ev.entity_id=a.id::text
        AND ev.metadata->>'sessionId'=${session.id} AND (ev.metadata->>'amount')::numeric=${amount})
    ), payment AS (
      INSERT INTO wgos.payments(proposal_id,snapshot_id,kind,amount,currency,status,provider,provider_external_id,paid_at)
      SELECT proposal_id,snapshot_id,${meta.wgos_payment_kind},${amount},${currency},'PAID','STRIPE',${session.id},now() FROM contract
      ON CONFLICT(snapshot_id,kind) DO NOTHING RETURNING id,proposal_id
    ), audit AS (
      INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
      SELECT 'service:stripe','PAYMENT_CONFIRMED','payment',id::text,${JSON.stringify({ sessionId: session.id, amount, proposalId: meta.wgos_proposal_id })}::jsonb FROM payment
    ), queued AS (
      INSERT INTO wgos.outbox_events(brand_id,topic,dedupe_key,payload,status)
      SELECT ${brand},'PAYMENT_CONFIRMED',${"payment-confirmed:" + session.id},
        jsonb_build_object('payment_id',id,'proposal_id',proposal_id,'amount',${amount}::numeric),'PENDING' FROM payment
    ), notice AS (
      INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
      SELECT ${brand},'OWNER','IN_APP','PAYMENT_CONFIRMED','PENDING',jsonb_build_object('payment_id',id,'proposal_id',proposal_id,'amount',${amount}::numeric) FROM payment
    ) SELECT id FROM payment`;
  if (receipt[0]) return { recorded: true, paymentId: String(receipt[0].id) };
  const duplicate = await sql`SELECT id FROM wgos.payments WHERE snapshot_id=${meta.wgos_snapshot_id}::uuid
    AND provider_external_id=${session.id} AND kind=${meta.wgos_payment_kind} AND amount=${amount} AND status='PAID'`;
  if (!duplicate.length) throw new Error("Payment needs reconciliation with the signed booking.");
  return { recorded: false, duplicate: true };
}
