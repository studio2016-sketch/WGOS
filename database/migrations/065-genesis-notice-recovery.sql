-- Explicit opt-in recovery receipt; no default grants.
CREATE TABLE IF NOT EXISTS wgos.genesis_notice_recovery(event_id uuid PRIMARY KEY REFERENCES wgos.outbox_events(id),brand_id text NOT NULL REFERENCES wgos.brands(id),actor_subject text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON wgos.genesis_notice_recovery FROM PUBLIC;
ALTER TABLE wgos.genesis_notice_recovery ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_notice_recovery FORCE ROW LEVEL SECURITY;
CREATE TRIGGER genesis_notice_recovery_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_notice_recovery FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
ALTER TABLE wgos.genesis_notice_recovery ENABLE ALWAYS TRIGGER genesis_notice_recovery_immutable;
