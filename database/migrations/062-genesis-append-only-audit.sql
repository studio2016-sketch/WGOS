CREATE FUNCTION wgos.genesis_reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'GENESIS_AUDIT_APPEND_ONLY' USING ERRCODE='42501'; END; $$;
CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_master_audit FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_master_changes FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_review_audit FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_automation_audit FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
ALTER TABLE wgos.genesis_master_audit ENABLE ALWAYS TRIGGER genesis_append_only;
ALTER TABLE wgos.genesis_master_changes ENABLE ALWAYS TRIGGER genesis_append_only;
ALTER TABLE wgos.genesis_review_audit ENABLE ALWAYS TRIGGER genesis_append_only;
ALTER TABLE wgos.genesis_automation_audit ENABLE ALWAYS TRIGGER genesis_append_only;
