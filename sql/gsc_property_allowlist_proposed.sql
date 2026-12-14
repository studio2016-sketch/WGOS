-- Owner-approved exact property bindings; no automatic domain guessing.
CREATE TABLE IF NOT EXISTS wgos.gsc_property_allowlist (
 brand_id uuid NOT NULL REFERENCES wgos.brands(id) ON DELETE CASCADE,
 property_url text NOT NULL CHECK (length(trim(property_url)) > 0),
 PRIMARY KEY (brand_id, property_url),
 UNIQUE (property_url)
);
REVOKE ALL ON wgos.gsc_property_allowlist FROM PUBLIC;
-- Populate only after owner verifies the brand/property assignment.
ALTER TABLE wgos.gsc_oauth_attempts ADD COLUMN IF NOT EXISTS property_url text;
