import "server-only";
import type Stripe from "stripe";
import {stripeScale} from "./stripe-amount";
import {db} from "./db";

export async function recordStudioPayment(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return {recorded: false, reason: "PAYMENT_NOT_PAID"};
  const sql = db();
  const meta = session.metadata || {};
  const currency = String(session.currency || "").toUpperCase();
  // One statement commits the receipt and downstream events together, including on webhook retries.
  const [receipt] = await sql`WITH booking AS (
    SELECT s.id snapshot_id, p.id proposal_id,
      CASE WHEN s.deposit_amount>0 THEN 'DEPOSIT' ELSE 'FULL_PAYMENT' END AS kind,
      CASE WHEN s.deposit_amount>0 THEN s.deposit_amount ELSE s.one_time_total END AS amount
    FROM wgos.agreements a JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id
    JOIN wgos.proposals p ON p.id=s.proposal_id AND p.id=a.proposal_id
    WHERE a.id=${meta.wgos_agreement_id || null}::uuid AND a.status='SIGNED' AND p.brand_id='studio2016'
      AND s.id=${meta.wgos_snapshot_id || null}::uuid AND p.id=${meta.wgos_proposal_id || null}::uuid
      AND upper(trim(COALESCE(s.snapshot->>'currency', CASE WHEN p.version=a.proposal_version THEN p.currency END)))=${currency}
  ), saved AS (
    INSERT INTO wgos.payments(proposal_id,snapshot_id,kind,amount,currency,status,provider,provider_external_id,paid_at)
    SELECT proposal_id,snapshot_id,kind,amount,${currency},'PAID','STRIPE',${session.id},now() FROM booking
    WHERE amount>0 AND amount*${stripeScale(currency)}::int=${session.amount_total}::bigint AND kind=${meta.wgos_payment_kind || ""}
    ON CONFLICT (snapshot_id,kind) DO NOTHING RETURNING id,proposal_id,amount
  ), audit AS (
    INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
    SELECT 'service:stripe','PAYMENT_CONFIRMED','payment',id::text,
      jsonb_build_object('sessionId',${session.id}::text,'proposalId',proposal_id,'amount',amount) FROM saved
  ), outbox AS (
    INSERT INTO wgos.outbox_events(brand_id,topic,dedupe_key,payload,status)
    SELECT 'studio2016','PAYMENT_CONFIRMED',${"payment-confirmed:"+session.id},
      jsonb_build_object('payment_id',id,'proposal_id',proposal_id,'amount',amount),'PENDING' FROM saved
  ), notification AS (
    INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
    SELECT 'studio2016','OWNER','IN_APP','PAYMENT_CONFIRMED','PENDING',
      jsonb_build_object('payment_id',id,'proposal_id',proposal_id,'amount',amount) FROM saved
  ) SELECT id FROM saved`;
  if (receipt) return {recorded: true, paymentId: String(receipt.id)};
  const [prior] = await sql`SELECT id FROM wgos.payments WHERE snapshot_id=${meta.wgos_snapshot_id || null}::uuid
    AND proposal_id=${meta.wgos_proposal_id || null}::uuid AND provider='STRIPE' AND provider_external_id=${session.id} AND status='PAID'`;
  if (prior) return {recorded: false, duplicate: true};
  throw new Error("Payment could not be reconciled to the signed Studio2016 booking.");
}
