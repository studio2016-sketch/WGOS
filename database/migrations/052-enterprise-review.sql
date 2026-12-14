-- Apply to an isolated database first. Internal evidence only, no outbound triggers.
CREATE TABLE IF NOT EXISTS wgos.enterprise_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 brand_id text NOT NULL REFERENCES wgos.brands(id),
 actor text NOT NULL REFERENCES wgos.app_users(auth_user_id),
 adapter text NOT NULL CHECK(adapter IN ('finance','operations','pipeline')),
 digest text NOT NULL CHECK(length(digest)=64),
 evidence jsonb NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT now(),
 decision text CHECK(decision IN ('ACCEPT','REJECT')),
 decided_at timestamptz,
 CHECK ((decision IS NULL) = (decided_at IS NULL)),
 UNIQUE(brand_id,actor,adapter,digest)
);
REVOKE ALL ON wgos.enterprise_reviews FROM PUBLIC;
