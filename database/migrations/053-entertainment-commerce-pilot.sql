-- Entertainment storefront pilot. Apply ONLY to isolated staging database after review.
-- No rows are seeded and no production payment path is enabled by this migration.
CREATE SCHEMA IF NOT EXISTS wgos;
CREATE TABLE IF NOT EXISTS wgos.entertainment_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 brand_id text NOT NULL CHECK (brand_id IN ('jermaine','charminJermaine')),
 sku text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('TICKET','DIGITAL','PHYSICAL')),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
 description text NOT NULL DEFAULT '',
 price_cents integer NOT NULL CHECK (price_cents BETWEEN 50 AND 10000000),
 stock_limit integer CHECK (stock_limit >= 0),
 held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
 sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0),
 event_key text,
 event_at timestamptz,
 venue text,
 asset_key text,
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(brand_id,sku),
 CHECK (stock_limit IS NULL OR held+sold<=stock_limit),
 CHECK (kind='DIGITAL' OR stock_limit IS NOT NULL),
 CHECK (kind<>'TICKET' OR (event_key IS NOT NULL AND event_at IS NOT NULL AND venue IS NOT NULL)),
 CHECK (kind<>'DIGITAL' OR asset_key IS NOT NULL)
);
-- MVP: one canonical seller and one capacity bucket per performance.
CREATE UNIQUE INDEX IF NOT EXISTS entertainment_event_unique ON wgos.entertainment_products(event_key) WHERE kind='TICKET';
CREATE TABLE IF NOT EXISTS wgos.entertainment_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 brand_id text NOT NULL,
 product_id uuid NOT NULL REFERENCES wgos.entertainment_products(id),
 kind text NOT NULL CHECK (kind IN ('TICKET','DIGITAL','PHYSICAL')),
 title text NOT NULL,
 quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 8),
 unit_cents integer NOT NULL CHECK(unit_cents>0),
 event_at timestamptz, venue text, asset_key text,
 receipt_hash text NOT NULL CHECK (length(receipt_hash)=64),
 state text NOT NULL DEFAULT 'HELD' CHECK (state IN ('HELD','PAID','RELEASED')),
 stripe_session_id text UNIQUE,
 customer_email text, shipping jsonb,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '45 minutes',
 created_at timestamptz NOT NULL DEFAULT now(),
 paid_at timestamptz
);
CREATE TABLE IF NOT EXISTS wgos.entertainment_tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES wgos.entertainment_orders(id),
 sequence integer NOT NULL,
 redeemed_at timestamptz,
 UNIQUE(order_id,sequence)
);
CREATE OR REPLACE FUNCTION wgos.entertainment_reserve(p_brand text,p_product uuid,p_quantity integer,p_request uuid,p_hash text)
RETURNS wgos.entertainment_orders LANGUAGE plpgsql AS $$
DECLARE p wgos.entertainment_products; o wgos.entertainment_orders;
BEGIN
 IF p_request IS NULL OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}
 OR (p.kind='DIGITAL' AND p_quantity<>1) OR (p.kind='TICKET' AND p.event_at<=now())
 OR (p.stock_limit IS NOT NULL AND p.held+p.sold+p_quantity>p.stock_limit)
 THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 INSERT INTO wgos.entertainment_orders(request_id,brand_id,product_id,kind,title,quantity,unit_cents,event_at,venue,asset_key,receipt_hash)
 VALUES(p_request,p_brand,p.id,p.kind,p.title,p_quantity,p.price_cents,p.event_at,p.venue,p.asset_key,p_hash) RETURNING * INTO o;
 UPDATE wgos.entertainment_products SET held=held+p_quantity WHERE id=p.id;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION wgos.entertainment_settle(p_order uuid,p_brand text,p_session text,p_state text,p_amount integer,p_email text,p_shipping jsonb)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders;
BEGIN
 SELECT * INTO o FROM wgos.entertainment_orders WHERE id=p_order AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND OR p_session IS NULL OR p_session !~ '^cs_test_[A-Za-z0-9]+
 OR (o.stripe_session_id IS NOT NULL AND o.stripe_session_id<>p_session)
 OR p_state NOT IN ('PAID','RELEASED') THEN RAISE EXCEPTION 'Session mismatch'; END IF;
 IF p_state='PAID' AND p_amount IS DISTINCT FROM o.unit_cents*o.quantity THEN RAISE EXCEPTION 'Amount mismatch'; END IF;
 IF o.state=p_state THEN RETURN o.state; END IF;
 IF o.state<>'HELD' THEN RAISE EXCEPTION 'Invalid state transition'; END IF;
 UPDATE wgos.entertainment_orders SET state=p_state,stripe_session_id=p_session,customer_email=CASE WHEN p_state='PAID' THEN p_email END,
 shipping=CASE WHEN p_state='PAID' THEN p_shipping END,paid_at=CASE WHEN p_state='PAID' THEN now() END WHERE id=o.id;
 UPDATE wgos.entertainment_products SET held=held-o.quantity,sold=sold+CASE WHEN p_state='PAID' THEN o.quantity ELSE 0 END WHERE id=o.product_id;
 IF p_state='PAID' AND o.kind='TICKET' THEN
 INSERT INTO wgos.entertainment_tickets(order_id,sequence) SELECT o.id,generate_series(1,o.quantity) ON CONFLICT DO NOTHING;
 END IF;
 RETURN p_state;
END $$;
 OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 8
 THEN RAISE EXCEPTION 'Invalid reservation'; END IF;
 SELECT * INTO p FROM wgos.entertainment_products WHERE id=p_product AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 -- A retry must prove possession of the same receipt secret and repeat the original request.
 SELECT * INTO o FROM wgos.entertainment_orders WHERE request_id=p_request;
 IF FOUND THEN
  IF o.brand_id<>p_brand OR o.product_id<>p_product OR o.quantity<>p_quantity OR o.receipt_hash<>p_hash
  THEN RAISE EXCEPTION 'Request mismatch'; END IF;
  RETURN o;
 END IF;
 IF NOT p.active
 OR (p.kind='DIGITAL' AND p_quantity<>1) OR (p.kind='TICKET' AND p.event_at<=now())
 OR (p.stock_limit IS NOT NULL AND p.held+p.sold+p_quantity>p.stock_limit)
 THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 INSERT INTO wgos.entertainment_orders(request_id,brand_id,product_id,kind,title,quantity,unit_cents,event_at,venue,asset_key,receipt_hash)
 VALUES(p_request,p_brand,p.id,p.kind,p.title,p_quantity,p.price_cents,p.event_at,p.venue,p.asset_key,p_hash) RETURNING * INTO o;
 UPDATE wgos.entertainment_products SET held=held+p_quantity WHERE id=p.id;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION wgos.entertainment_settle(p_order uuid,p_brand text,p_session text,p_state text,p_amount integer,p_email text,p_shipping jsonb)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders;
BEGIN
 SELECT * INTO o FROM wgos.entertainment_orders WHERE id=p_order AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND OR p_session IS NULL OR p_session NOT LIKE 'cs_test_%'
 OR (o.stripe_session_id IS NOT NULL AND o.stripe_session_id<>p_session)
 OR p_state NOT IN ('PAID','RELEASED') THEN RAISE EXCEPTION 'Session mismatch'; END IF;
 IF p_state='PAID' AND p_amount<>o.unit_cents*o.quantity THEN RAISE EXCEPTION 'Amount mismatch'; END IF;
 IF o.state=p_state THEN RETURN o.state; END IF;
 IF o.state<>'HELD' THEN RAISE EXCEPTION 'Invalid state transition'; END IF;
 UPDATE wgos.entertainment_orders SET state=p_state,stripe_session_id=p_session,customer_email=CASE WHEN p_state='PAID' THEN p_email END,
 shipping=CASE WHEN p_state='PAID' THEN p_shipping END,paid_at=CASE WHEN p_state='PAID' THEN now() END WHERE id=o.id;
 UPDATE wgos.entertainment_products SET held=held-o.quantity,sold=sold+CASE WHEN p_state='PAID' THEN o.quantity ELSE 0 END WHERE id=o.product_id;
 IF p_state='PAID' AND o.kind='TICKET' THEN
 INSERT INTO wgos.entertainment_tickets(order_id,sequence) SELECT o.id,generate_series(1,o.quantity) ON CONFLICT DO NOTHING;
 END IF;
 RETURN p_state;
END $$;

 OR (o.stripe_session_id IS NOT NULL AND o.stripe_session_id<>p_session)
 OR p_state NOT IN ('PAID','RELEASED') THEN RAISE EXCEPTION 'Session mismatch'; END IF;
 IF p_state='PAID' AND p_amount<>o.unit_cents*o.quantity THEN RAISE EXCEPTION 'Amount mismatch'; END IF;
 IF o.state=p_state THEN RETURN o.state; END IF;
 IF o.state<>'HELD' THEN RAISE EXCEPTION 'Invalid state transition'; END IF;
 UPDATE wgos.entertainment_orders SET state=p_state,stripe_session_id=p_session,customer_email=CASE WHEN p_state='PAID' THEN p_email END,
 shipping=CASE WHEN p_state='PAID' THEN p_shipping END,paid_at=CASE WHEN p_state='PAID' THEN now() END WHERE id=o.id;
 UPDATE wgos.entertainment_products SET held=held-o.quantity,sold=sold+CASE WHEN p_state='PAID' THEN o.quantity ELSE 0 END WHERE id=o.product_id;
 IF p_state='PAID' AND o.kind='TICKET' THEN
 INSERT INTO wgos.entertainment_tickets(order_id,sequence) SELECT o.id,generate_series(1,o.quantity) ON CONFLICT DO NOTHING;
 END IF;
 RETURN p_state;
END $$;
 OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 8
 THEN RAISE EXCEPTION 'Invalid reservation'; END IF;
 SELECT * INTO p FROM wgos.entertainment_products WHERE id=p_product AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 -- A retry must prove possession of the same receipt secret and repeat the original request.
 SELECT * INTO o FROM wgos.entertainment_orders WHERE request_id=p_request;
 IF FOUND THEN
  IF o.brand_id<>p_brand OR o.product_id<>p_product OR o.quantity<>p_quantity OR o.receipt_hash<>p_hash
  THEN RAISE EXCEPTION 'Request mismatch'; END IF;
  RETURN o;
 END IF;
 IF NOT p.active
 OR (p.kind='DIGITAL' AND p_quantity<>1) OR (p.kind='TICKET' AND p.event_at<=now())
 OR (p.stock_limit IS NOT NULL AND p.held+p.sold+p_quantity>p.stock_limit)
 THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 INSERT INTO wgos.entertainment_orders(request_id,brand_id,product_id,kind,title,quantity,unit_cents,event_at,venue,asset_key,receipt_hash)
 VALUES(p_request,p_brand,p.id,p.kind,p.title,p_quantity,p.price_cents,p.event_at,p.venue,p.asset_key,p_hash) RETURNING * INTO o;
 UPDATE wgos.entertainment_products SET held=held+p_quantity WHERE id=p.id;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION wgos.entertainment_settle(p_order uuid,p_brand text,p_session text,p_state text,p_amount integer,p_email text,p_shipping jsonb)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders;
BEGIN
 SELECT * INTO o FROM wgos.entertainment_orders WHERE id=p_order AND brand_id=p_brand FOR UPDATE;
 IF NOT FOUND OR p_session IS NULL OR p_session NOT LIKE 'cs_test_%'
 OR (o.stripe_session_id IS NOT NULL AND o.stripe_session_id<>p_session)
 OR p_state NOT IN ('PAID','RELEASED') THEN RAISE EXCEPTION 'Session mismatch'; END IF;
 IF p_state='PAID' AND p_amount<>o.unit_cents*o.quantity THEN RAISE EXCEPTION 'Amount mismatch'; END IF;
 IF o.state=p_state THEN RETURN o.state; END IF;
 IF o.state<>'HELD' THEN RAISE EXCEPTION 'Invalid state transition'; END IF;
 UPDATE wgos.entertainment_orders SET state=p_state,stripe_session_id=p_session,customer_email=CASE WHEN p_state='PAID' THEN p_email END,
 shipping=CASE WHEN p_state='PAID' THEN p_shipping END,paid_at=CASE WHEN p_state='PAID' THEN now() END WHERE id=o.id;
 UPDATE wgos.entertainment_products SET held=held-o.quantity,sold=sold+CASE WHEN p_state='PAID' THEN o.quantity ELSE 0 END WHERE id=o.product_id;
 IF p_state='PAID' AND o.kind='TICKET' THEN
 INSERT INTO wgos.entertainment_tickets(order_id,sequence) SELECT o.id,generate_series(1,o.quantity) ON CONFLICT DO NOTHING;
 END IF;
 RETURN p_state;
END $$;

-- Lock the order before changing a ticket; never permit another brand/event to check it in.
CREATE OR REPLACE FUNCTION wgos.entertainment_redeem(p_brand text,p_event text,p_code uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE o wgos.entertainment_orders; changed integer;
BEGIN
 SELECT ord.* INTO o FROM wgos.entertainment_orders ord
 JOIN wgos.entertainment_products p ON p.id=ord.product_id
 JOIN wgos.entertainment_tickets t ON t.order_id=ord.id
 WHERE t.id=p_code AND ord.brand_id=p_brand AND p.event_key=p_event AND ord.kind='TICKET'
 FOR UPDATE OF ord;
 IF NOT FOUND OR o.state<>'PAID' THEN RETURN false; END IF;
 UPDATE wgos.entertainment_tickets SET redeemed_at=now()
 WHERE id=p_code AND order_id=o.id AND redeemed_at IS NULL;
 GET DIAGNOSTICS changed=ROW_COUNT;
 RETURN changed=1;
END $$;
