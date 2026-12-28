-- Isolated staging-only schema reconciliation. No production migration or data copy.
-- Keeps the legacy nullable person_id while adding the reconciled contact reference.
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'wgos_staging' OR current_user<>'wgos_staging_owner'
 OR NOT EXISTS(SELECT 1 FROM wgos.genesis_automation_control)
 OR EXISTS(SELECT 1 FROM wgos.genesis_automation_control WHERE NOT paused)
 OR EXISTS(SELECT 1 FROM wgos.genesis_recovery_grants WHERE active)
 OR EXISTS(SELECT 1 FROM wgos.brand_payment_profiles)
 OR EXISTS(SELECT 1 FROM wgos.owner_inbound_routes WHERE active)
 OR to_regclass('wgos.contacts') IS NOT NULL
 OR to_regclass('wgos.brand_experience_profiles') IS NOT NULL
 OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='wgos' AND table_name='communication_threads' AND column_name='contact_id')
 OR EXISTS(SELECT 1 FROM wgos.communication_threads WHERE person_id IS NOT NULL)
 THEN RAISE EXCEPTION 'staging communications schema preconditions failed'; END IF;
END $guard$;
CREATE TABLE wgos.contacts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid REFERENCES wgos.organizations(id) ON DELETE SET NULL,
 first_name text NOT NULL,last_name text NOT NULL,email text,phone text,role text,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),archived_at timestamptz,
 CONSTRAINT contacts_required_identity CHECK(archived_at IS NOT NULL OR (length(btrim(coalesce(first_name,'')))>0 AND length(btrim(coalesce(last_name,'')))>0 AND coalesce(email,'') ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
);
CREATE TABLE wgos.brand_experience_profiles(
 brand_id text PRIMARY KEY REFERENCES wgos.brands(id) ON DELETE CASCADE,
 public_domain text,logo_ref text,primary_color text,accent_color text,
 sender_name text,sender_email text,reply_to_email text,
 proposal_path_prefix text NOT NULL DEFAULT '/proposal',
 contract_path_prefix text NOT NULL DEFAULT '/sign',
 portal_path_prefix text NOT NULL DEFAULT '/client',
 payment_path_prefix text NOT NULL DEFAULT '/pay',
 theme jsonb NOT NULL DEFAULT '{}'::jsonb,updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wgos.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.contacts FORCE ROW LEVEL SECURITY;
ALTER TABLE wgos.brand_experience_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.brand_experience_profiles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON wgos.contacts,wgos.brand_experience_profiles FROM PUBLIC,wgos_stage_reader;
ALTER TABLE wgos.communication_threads ADD COLUMN contact_id uuid REFERENCES wgos.contacts(id);
COMMIT;
