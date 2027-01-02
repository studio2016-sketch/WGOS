-- Draft pilot: isolated synthetic QA only. No automatic refunds, restocks or live payments.
ALTER TABLE wgos.entertainment_products ADD COLUMN IF NOT EXISTS cancelled_at timestamptz
 CHECK(cancelled_at IS NULL OR (kind='TICKET' AND NOT active));
ALTER TABLE wgos.entertainment_orders ADD COLUMN IF NOT EXISTS entitlement_state text NOT NULL DEFAULT 'UNVERIFIED'
 CHECK(entitlement_state IN ('UNVERIFIED','ACTIVE','REVIEW','REVOKED'));
ALTER TABLE wgos.entertainment_orders ADD COLUMN IF NOT EXISTS refunded_cents integer NOT NULL DEFAULT 0
 CHECK(refunded_cents>=0 AND refunded_cents<=unit_cents*quantity);
ALTER TABLE wgos.entertainment_orders ADD COLUMN IF NOT EXISTS payment_intent_id text;
ALTER TABLE wgos.entertainment_orders ADD COLUMN IF NOT EXISTS provider_review_reason text;
CREATE UNIQUE INDEX IF NOT EXISTS entertainment_payment_intent_unique ON wgos.entertainment_orders(brand_id,payment_intent_id) WHERE payment_intent_id IS NOT NULL;

-- This function is invoked only after the server retrieves and validates the current Stripe objects.
-- A review is sticky: an older clean snapshot cannot reinstate an entitlement.
CREATE OR REPLACE FUNCTION wgos.entertainment_paid_review(p_order uuid,p_brand text,p_session text,p_amount integer,p_email text,p_shipping jsonb,p_intent text,p_refunded integer,p_risk boolean)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders; next_state text; next_refunded integer;
BEGIN
 SELECT * INTO o FROM wgos.entertainment_orders WHERE id=p_order AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND OR p_intent IS NULL OR p_intent !~ '^pi_[A-Za-z0-9]+$'
 OR (o.payment_intent_id IS NOT NULL AND o.payment_intent_id<>p_intent)
 OR p_amount IS DISTINCT FROM o.unit_cents*o.quantity OR p_refunded IS NULL OR p_refunded<0 OR p_refunded>p_amount OR p_risk IS NULL
 THEN RAISE EXCEPTION 'Invalid provider review'; END IF;
 PERFORM wgos.entertainment_settle(p_order,p_brand,p_session,'PAID',p_amount,p_email,p_shipping);
 next_refunded:=greatest(o.refunded_cents,p_refunded);
 next_state:=CASE WHEN o.entitlement_state='REVOKED' OR next_refunded=p_amount THEN 'REVOKED'
 WHEN o.entitlement_state='REVIEW' OR next_refunded>0 OR p_risk THEN 'REVIEW' ELSE 'ACTIVE' END;
 UPDATE wgos.entertainment_orders SET payment_intent_id=p_intent,refunded_cents=next_refunded,entitlement_state=next_state,
 provider_review_reason=CASE WHEN next_state='REVOKED' THEN 'FULL_REFUND'
 WHEN next_state='REVIEW' THEN 'PAYMENT_REVIEW_REQUIRED' ELSE NULL END WHERE id=p_order;
 RETURN next_state;
END $$;

CREATE OR REPLACE FUNCTION wgos.entertainment_cancel_event(p_brand text,p_product uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE changed integer;
BEGIN
 UPDATE wgos.entertainment_products SET active=false,cancelled_at=coalesce(cancelled_at,now())
 WHERE id=p_product AND brand_id=p_brand AND kind='TICKET';
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;

CREATE OR REPLACE FUNCTION wgos.entertainment_redeem(p_brand text,p_event text,p_code uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders; cancellation timestamptz; changed integer;
BEGIN
 SELECT ord.* INTO o FROM wgos.entertainment_orders ord
 JOIN wgos.entertainment_products p ON p.id=ord.product_id
 JOIN wgos.entertainment_tickets t ON t.order_id=ord.id
 WHERE t.id=p_code AND ord.brand_id=p_brand AND p.event_key=p_event AND ord.kind='TICKET'
 FOR UPDATE OF ord;
 IF NOT FOUND OR o.state<>'PAID' OR o.entitlement_state<>'ACTIVE' THEN RETURN false; END IF;
 SELECT cancelled_at INTO cancellation FROM wgos.entertainment_products WHERE id=o.product_id FOR SHARE;
 IF NOT FOUND OR cancellation IS NOT NULL THEN RETURN false; END IF;
 UPDATE wgos.entertainment_tickets SET redeemed_at=now()
 WHERE id=p_code AND order_id=o.id AND redeemed_at IS NULL;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;
