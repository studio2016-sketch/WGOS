CREATE TABLE IF NOT EXISTS wgos.genesis_brand_scope (brand_id text PRIMARY KEY REFERENCES wgos.brands(id), scope_id text NOT NULL REFERENCES wgos.genesis_scopes(scope_id), evidence_ref text NOT NULL CHECK(length(btrim(evidence_ref))>0));
REVOKE ALL ON wgos.genesis_brand_scope FROM PUBLIC;
