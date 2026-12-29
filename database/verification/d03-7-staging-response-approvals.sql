-- Staging only; not a production migration. No delivery execution is granted.
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'wgos_staging' OR current_user<>'wgos_staging_owner'
 OR NOT EXISTS(SELECT 1 FROM wgos.genesis_automation_control)
 OR EXISTS(SELECT 1 FROM wgos.genesis_automation_control WHERE NOT paused)
 OR EXISTS(SELECT 1 FROM wgos.genesis_recovery_grants WHERE active)
 OR EXISTS(SELECT 1 FROM wgos.brand_payment_profiles)
 OR EXISTS(SELECT 1 FROM wgos.owner_inbound_routes WHERE active)
 OR to_regclass('wgos.owner_response_approvals') IS NOT NULL
 OR to_regprocedure('wgos.genesis_reject_audit_mutation()') IS NULL
 THEN RAISE EXCEPTION 'staging approval schema preconditions failed'; END IF;
END $guard$;
CREATE TABLE wgos.owner_response_approvals(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 message_id uuid NOT NULL UNIQUE REFERENCES wgos.owner_inbound_events(message_id),
 thread_id uuid NOT NULL REFERENCES wgos.communication_threads(id),
 brand_id text NOT NULL REFERENCES wgos.brands(id),
 actor_id text NOT NULL REFERENCES wgos.app_users(auth_user_id),
 route_approval_ref text NOT NULL CHECK(length(trim(route_approval_ref))>0),
 recipient text NOT NULL CHECK(length(recipient) BETWEEN 1 AND 254),
 from_address text NOT NULL CHECK(length(from_address) BETWEEN 1 AND 254),
 from_name text NOT NULL CHECK(length(from_name) BETWEEN 1 AND 120),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 240),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 12000 AND length(trim(body))>0),
 evidence_hash text NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
 review_hash text NOT NULL CHECK(review_hash ~ '^[a-f0-9]{64}$'),
 approved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wgos.owner_response_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_response_approvals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON wgos.owner_response_approvals FROM PUBLIC,wgos_stage_reader;
CREATE TRIGGER owner_response_approval_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.owner_response_approvals FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
ALTER TABLE wgos.owner_response_approvals ENABLE ALWAYS TRIGGER owner_response_approval_append_only;
COMMIT;
