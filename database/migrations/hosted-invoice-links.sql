CREATE TABLE IF NOT EXISTS wgos.hosted_invoice_links (
  id text PRIMARY KEY,
  brand_id text NOT NULL REFERENCES wgos.brands(id),
  issued_by text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('paypal','stripe')),
  total_usd_cents integer NOT NULL CHECK (total_usd_cents > 0),
  hosted_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
