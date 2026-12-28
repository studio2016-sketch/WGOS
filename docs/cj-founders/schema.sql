-- Charmin & Jermaine Founders Collection / Inner Circle
-- REVIEW AND APPLY through the existing WGOS migration process; do not execute automatically.
BEGIN;
CREATE TABLE IF NOT EXISTS wgos.cj_founders_products(
 sku text PRIMARY KEY, name text NOT NULL, category text NOT NULL, description text NOT NULL,
 art text NOT NULL, price_cents integer NOT NULL CHECK(price_cents>0), members_only boolean NOT NULL DEFAULT false,
 physical boolean NOT NULL DEFAULT true, enabled boolean NOT NULL DEFAULT false,
 image_path text, stripe_tax_code text, sort_order integer NOT NULL UNIQUE,
 CHECK(sku ~ '^[a-z0-9_-]{1,50}$')
);
CREATE TABLE IF NOT EXISTS wgos.cj_founders_inventory(
 sku text NOT NULL REFERENCES wgos.cj_founders_products(sku), variant text NOT NULL DEFAULT '',
 stripe_mode text NOT NULL CHECK(stripe_mode IN ('TEST','LIVE')),
 available_units integer NOT NULL DEFAULT 0 CHECK(available_units>=0), enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(sku,variant,stripe_mode)
);
INSERT INTO wgos.cj_founders_products(sku,name,category,description,art,price_cents,members_only,physical,sort_order) VALUES
 ('tee','Signature T-shirt','Apparel','Premium cotton with official artist artwork.','tee',3500,false,true,1),
 ('poster','Signed, numbered collector poster','Art','Limited-edition concert and album artwork.','poster',4000,false,true,2),
 ('mug','Signature mug','Lifestyle','A signature keepsake for everyday rituals.','mug',2500,false,true,3),
 ('hoodie','Premium hoodie','Apparel','Heavyweight comfort and signature branding.','hoodie',6500,false,true,4),
 ('hat','Embroidered signature hat','Apparel','A classic adjustable cap.','hat',3500,false,true,5),
 ('vinyl','Limited-edition colored vinyl album','Music','Numbered collector pressings and exclusive cover artwork.','vinyl',5500,false,true,6),
 ('digital','Digital collectible / NFT','Digital','Exclusive digital art and music experiences; format and terms subject to approval.','digital',1500,false,false,7),
 ('bottle','Insulated signature bottle','Lifestyle','Insulated drinkware with the official brand mark.','bottle',3900,false,true,8),
 ('calendar','2027 collector calendar','Art','A year of images and musical moments.','calendar',2900,false,true,9),
 ('designer-duo','Designer vinyl figure duo','Private Collectors','Numbered miniature designer figures of Charmin and Jermaine.','figure',9900,true,true,10),
 ('action-duo','Articulated action figure duo','Private Collectors','Collector-grade poseable figures and instrument accessories.','action',24900,true,true,11),
 ('diorama','Illuminated miniature diorama','Private Collectors','A limited-edition miniature performance environment.','diorama',39900,true,true,12)
 ON CONFLICT(sku) DO NOTHING;
INSERT INTO wgos.cj_founders_inventory(sku,variant,stripe_mode)
 SELECT sku,variant,mode FROM (VALUES ('tee'),('hoodie')) AS s(sku)
 CROSS JOIN (VALUES ('S'),('M'),('L'),('XL'),('2XL'),('3XL')) AS v(variant) CROSS JOIN (VALUES ('TEST'),('LIVE')) AS m(mode)
 ON CONFLICT DO NOTHING;
INSERT INTO wgos.cj_founders_inventory(sku,variant,stripe_mode)
 SELECT sku,'',mode FROM wgos.cj_founders_products CROSS JOIN (VALUES ('TEST'),('LIVE')) AS m(mode) WHERE sku NOT IN ('tee','hoodie') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS wgos.cj_fan_challenges(
 token_hash text PRIMARY KEY, email text NOT NULL, ip_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes', used_at timestamptz
);
CREATE INDEX IF NOT EXISTS cj_fan_challenge_email_time ON wgos.cj_fan_challenges(email,created_at);
CREATE INDEX IF NOT EXISTS cj_fan_challenge_ip_time ON wgos.cj_fan_challenges(ip_hash,created_at);
CREATE TABLE IF NOT EXISTS wgos.cj_fan_sessions(
 token_hash text PRIMARY KEY, email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days', revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS wgos.cj_fan_members(
 email text NOT NULL, stripe_mode text NOT NULL CHECK(stripe_mode IN ('TEST','LIVE')),
 stripe_customer_id text, checkout_claim text, checkout_expires_at timestamptz, checkout_session_id text,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(email,stripe_mode),
 UNIQUE(stripe_mode,stripe_customer_id)
);
CREATE TABLE IF NOT EXISTS wgos.cj_fan_media(
 id text PRIMARY KEY CHECK(id ~ '^[a-zA-Z0-9_-]{1,80}$'), title text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('image','video')), object_path text NOT NULL,
 published boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS wgos.cj_founders_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, member_verified boolean NOT NULL DEFAULT false,
 stripe_mode text NOT NULL CHECK(stripe_mode IN ('TEST','LIVE')), cart jsonb NOT NULL,
 subtotal_cents integer NOT NULL CHECK(subtotal_cents>0), physical boolean NOT NULL,
 state text NOT NULL DEFAULT 'RESERVED' CHECK(state IN ('RESERVED','CHECKOUT_OPEN','PAID','EXPIRED','REVIEW')),
 stripe_session_id text UNIQUE, total_cents integer, customer_email text, shipping_details jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz, fulfillment_state text NOT NULL DEFAULT 'PENDING'
);
-- Serialize issue requests; rate limits count successful issuance, not claimed identity.
CREATE OR REPLACE FUNCTION wgos.cj_issue_challenge(p_hash text,p_email text,p_ip_hash text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('wgos.cj_fan_challenges'));
 IF (SELECT count(*) FROM wgos.cj_fan_challenges WHERE created_at>now()-interval '15 minutes' AND email=p_email)>=3
 OR (SELECT count(*) FROM wgos.cj_fan_challenges WHERE created_at>now()-interval '15 minutes' AND ip_hash=p_ip_hash)>=12
 OR (SELECT count(*) FROM wgos.cj_fan_challenges WHERE created_at>now()-interval '1 minute')>=40 THEN RETURN false; END IF;
 INSERT INTO wgos.cj_fan_challenges(token_hash,email,ip_hash) VALUES(p_hash,p_email,p_ip_hash);
 RETURN true;
END $$;
-- Row locks in stable order; order and stock reservations commit atomically.
CREATE OR REPLACE FUNCTION wgos.cj_reserve_order(p_cart jsonb,p_email text,p_member boolean,p_mode text) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE item jsonb; product record; stock record; quantity integer; total integer:=0; contents jsonb:='[]'::jsonb;
 physical_order boolean:=false; order_id uuid;
BEGIN
 IF p_mode NOT IN ('TEST','LIVE') OR jsonb_typeof(p_cart)<>'array' OR jsonb_array_length(p_cart) NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'INVALID_CART'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_cart) ORDER BY value->>'sku',COALESCE(value->>'size','') LOOP
  quantity := (item->>'quantity')::integer;
  IF quantity NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'INVALID_CART'; END IF;
  SELECT * INTO product FROM wgos.cj_founders_products WHERE sku=item->>'sku' FOR SHARE;
  IF NOT FOUND OR NOT product.enabled OR (product.members_only AND NOT p_member) OR product.stripe_tax_code IS NULL THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  SELECT * INTO stock FROM wgos.cj_founders_inventory WHERE sku=product.sku AND variant=COALESCE(item->>'size','') AND stripe_mode=p_mode FOR UPDATE;
  IF NOT FOUND OR NOT stock.enabled OR stock.available_units<quantity THEN RAISE EXCEPTION 'PRODUCT_UNAVAILABLE'; END IF;
  UPDATE wgos.cj_founders_inventory SET available_units=available_units-quantity WHERE sku=product.sku AND variant=stock.variant AND stripe_mode=p_mode;
  total:=total+product.price_cents*quantity; physical_order:=physical_order OR product.physical;
  contents:=contents||jsonb_build_array(jsonb_build_object('sku',product.sku,'name',product.name,'size',stock.variant,'quantity',quantity,'priceCents',product.price_cents,'taxCode',product.stripe_tax_code,'membersOnly',product.members_only,'physical',product.physical));
 END LOOP;
 INSERT INTO wgos.cj_founders_orders(email,member_verified,stripe_mode,cart,subtotal_cents,physical)
 VALUES(p_email,p_member,p_mode,contents,total,physical_order) RETURNING id INTO order_id;
 RETURN order_id;
END $$;
-- Only call after verifying the matching Stripe checkout session really expired.
CREATE OR REPLACE FUNCTION wgos.cj_expire_order(p_id uuid,p_session text,p_mode text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE ord record; item jsonb;
BEGIN
 SELECT * INTO ord FROM wgos.cj_founders_orders WHERE id=p_id AND stripe_session_id=p_session AND stripe_mode=p_mode FOR UPDATE;
 IF NOT FOUND OR ord.state NOT IN ('RESERVED','CHECKOUT_OPEN','REVIEW') THEN RETURN false; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(ord.cart) ORDER BY value->>'sku',COALESCE(value->>'size','') LOOP
  UPDATE wgos.cj_founders_inventory SET available_units=available_units+(item->>'quantity')::integer
  WHERE sku=item->>'sku' AND variant=COALESCE(item->>'size','') AND stripe_mode=p_mode;
 END LOOP;
 UPDATE wgos.cj_founders_orders SET state='EXPIRED' WHERE id=p_id;
 RETURN true;
END $$;
CREATE TABLE IF NOT EXISTS wgos.cj_checkout_attempts(actor_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cj_checkout_actor_time ON wgos.cj_checkout_attempts(actor_hash,created_at);
CREATE OR REPLACE FUNCTION wgos.cj_allow_checkout(p_actor text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('wgos.cj_checkout_attempts'));
 IF (SELECT count(*) FROM wgos.cj_checkout_attempts WHERE actor_hash=p_actor AND created_at>now()-interval '15 minutes')>=4
 OR (SELECT count(*) FROM wgos.cj_checkout_attempts WHERE created_at>now()-interval '1 minute')>=30 THEN RETURN false; END IF;
 INSERT INTO wgos.cj_checkout_attempts(actor_hash) VALUES(p_actor);
 RETURN true;
END $$;
COMMIT;
