-- Dedicated recovery authority. No default permissions or grants.
CREATE TABLE IF NOT EXISTS wgos.genesis_recovery_grants(
 brand_id text NOT NULL REFERENCES wgos.brands(id),
 operation text NOT NULL CHECK(operation='RESTORE_FAILURE_NOTICE'),
 revision bigint NOT NULL CHECK(revision>0),
 active boolean NOT NULL DEFAULT false,
 valid_from timestamptz NOT NULL,
 valid_through timestamptz NOT NULL CHECK(valid_through>valid_from),
 approved_by text NOT NULL REFERENCES wgos.app_users(auth_user_id),
 approval_ref text NOT NULL CHECK(length(btrim(approval_ref))>0),
 PRIMARY KEY(brand_id,operation)
);
REVOKE ALL ON wgos.genesis_recovery_grants FROM PUBLIC;
ALTER TABLE wgos.genesis_recovery_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_recovery_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_notice_recovery ADD COLUMN grant_revision bigint CHECK(grant_revision>0);
