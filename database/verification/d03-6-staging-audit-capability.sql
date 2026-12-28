-- Candidate only. Staging-only, not a production migration.
-- Requires separately verified isolated branch, synthetic fixtures and approval.
-- Leaves writer NOLOGIN and approved principal empty. Do not enable login or
-- populate the principal before secure staging enrollment and a reviewed release.
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'wgos_staging' OR current_user<>'wgos_staging_owner'
 OR NOT EXISTS(SELECT 1 FROM wgos.genesis_automation_control)
 OR EXISTS(SELECT 1 FROM wgos.genesis_automation_control WHERE NOT paused)
 OR EXISTS(SELECT 1 FROM wgos.genesis_recovery_grants WHERE active)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='wgos_stage_audit_writer')
 OR to_regclass('wgos.genesis_staging_audit_principal') IS NOT NULL
 OR to_regclass('wgos.genesis_staging_audit_owner') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_trigger t ON t.tgrelid=c.oid WHERE n.nspname='wgos' AND c.relname='genesis_master_audit' AND c.relrowsecurity AND c.relforcerowsecurity AND t.tgname='genesis_append_only' AND t.tgenabled='A')
 THEN RAISE EXCEPTION 'staging audit preconditions failed';
 END IF;
END $guard$;
CREATE ROLE wgos_stage_audit_writer NOLOGIN NOINHERIT NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE TABLE wgos.genesis_staging_audit_principal(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 actor_id text NOT NULL UNIQUE REFERENCES wgos.app_users(auth_user_id)
);
ALTER TABLE wgos.genesis_staging_audit_principal ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_staging_audit_principal FORCE ROW LEVEL SECURITY;
REVOKE ALL ON wgos.genesis_staging_audit_principal FROM PUBLIC,wgos_stage_reader;
CREATE VIEW wgos.genesis_staging_audit_owner WITH (security_barrier=true) AS
 SELECT u.auth_user_id FROM wgos.app_users u JOIN wgos.genesis_staging_audit_principal p ON p.actor_id=u.auth_user_id WHERE u.active AND u.role='OWNER';
REVOKE ALL ON wgos.genesis_staging_audit_owner FROM PUBLIC,wgos_stage_reader;
GRANT USAGE ON SCHEMA wgos TO wgos_stage_audit_writer;
GRANT SELECT ON wgos.genesis_staging_audit_owner TO wgos_stage_audit_writer;
GRANT INSERT(actor_id,action),SELECT(id) ON wgos.genesis_master_audit TO wgos_stage_audit_writer;
CREATE POLICY staging_audit_append ON wgos.genesis_master_audit FOR INSERT TO wgos_stage_audit_writer WITH CHECK(action='DIRECTORY_READ' AND EXISTS(SELECT 1 FROM wgos.genesis_staging_audit_owner v WHERE v.auth_user_id=actor_id));
CREATE POLICY staging_audit_receipt ON wgos.genesis_master_audit FOR SELECT TO wgos_stage_audit_writer USING(action='DIRECTORY_READ' AND EXISTS(SELECT 1 FROM wgos.genesis_staging_audit_owner v WHERE v.auth_user_id=actor_id));
-- These are for the designated synthetic master inspection server only,
-- not the general scoped application or production roles.
CREATE POLICY staging_master_inspection ON wgos.genesis_brand_scope FOR SELECT TO wgos_stage_reader USING(true);
CREATE POLICY staging_master_inspection ON wgos.genesis_scopes FOR SELECT TO wgos_stage_reader USING(true);
CREATE POLICY staging_master_inspection ON wgos.genesis_scope_ownership FOR SELECT TO wgos_stage_reader USING(true);
CREATE POLICY staging_master_inspection ON wgos.genesis_scope_display FOR SELECT TO wgos_stage_reader USING(true);
CREATE POLICY staging_master_inspection ON wgos.genesis_recovery_health FOR SELECT TO wgos_stage_reader USING(true);
COMMIT;
