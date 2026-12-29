CREATE TABLE IF NOT EXISTS wgos.hosted_invoice_links (
  id text PRIMARY KEY,
  brand_id text NOT NULL REFERENCES wgos.brands(id),
  issued_by text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('paypal','stripe')),
  total_usd_cents integer NOT NULL CHECK (total_usd_cents > 0),
  hosted_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Durable claim; no automatic release on ambiguous provider outcomes.
CREATE TABLE IF NOT EXISTS wgos.hosted_invoice_attempts (
 id text PRIMARY KEY, brand_id text NOT NULL REFERENCES wgos.brands(id),
 issued_by text NOT NULL, provider text NOT NULL CHECK(provider IN ('stripe','paypal')),
 total_usd_cents integer NOT NULL CHECK(total_usd_cents BETWEEN 1 AND 99999999),
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON wgos.hosted_invoice_links,wgos.hosted_invoice_attempts FROM PUBLIC;
ALTER TABLE wgos.hosted_invoice_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.hosted_invoice_links FORCE ROW LEVEL SECURITY;
ALTER TABLE wgos.hosted_invoice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.hosted_invoice_attempts FORCE ROW LEVEL SECURITY;
