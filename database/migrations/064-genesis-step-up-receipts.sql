CREATE TABLE wgos.genesis_step_up_receipts (proof_id text PRIMARY KEY CHECK(length(proof_id) BETWEEN 1 AND 256), actor_id text NOT NULL REFERENCES wgos.app_users(auth_user_id), session_digest text NOT NULL CHECK(session_digest ~ '^[0-9a-f]{64}$'), action text NOT NULL CHECK(action IN ('SET_DISPLAY_LABEL','SET_OPERATIONS_PAUSE')), request_digest text NOT NULL CHECK(request_digest ~ '^[0-9a-f]{64}$'), verified_at timestamptz NOT NULL, expires_at timestamptz NOT NULL CHECK(expires_at>verified_at AND expires_at<=verified_at+interval '5 minutes'), consumed_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE wgos.genesis_step_up_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_step_up_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON wgos.genesis_step_up_receipts FROM PUBLIC;
CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_step_up_receipts FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
ALTER TABLE wgos.genesis_step_up_receipts ENABLE ALWAYS TRIGGER genesis_append_only;
