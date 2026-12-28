-- Staging-only provisioning receipt: NOT a production migration.
-- Requires an independently confirmed isolated staging project and branch.
-- Already applied in the D03.6 staging environment. Do not rerun there.
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'wgos_staging' OR current_user <> 'wgos_staging_owner'
 OR NOT EXISTS (SELECT 1 FROM wgos.genesis_automation_control)
 OR EXISTS (SELECT 1 FROM wgos.genesis_automation_control WHERE NOT paused)
 OR EXISTS (SELECT 1 FROM wgos.genesis_recovery_grants WHERE active)
 OR to_regclass('wgos.brand_payment_profiles') IS NOT NULL THEN
  RAISE EXCEPTION 'staging merchant schema preconditions failed';
 END IF;
END $guard$;
CREATE TABLE wgos.brand_payment_profiles (
 brand_id text PRIMARY KEY REFERENCES wgos.brands(id) ON DELETE CASCADE,
 payment_mode text NOT NULL DEFAULT 'DISABLED' CHECK (payment_mode IN ('DIRECT_STRIPE_ACCOUNT','STRIPE_CONNECT','EXTERNAL','DISABLED')),
 currency text NOT NULL DEFAULT 'USD',
 stripe_account_id text,
 secret_env_var text,
 webhook_secret_env_var text,
 statement_descriptor text,
 complete_for_payment boolean NOT NULL DEFAULT false,
 governance_notes text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE wgos.brand_payment_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.brand_payment_profiles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON wgos.brand_payment_profiles FROM PUBLIC;
REVOKE ALL ON wgos.brand_payment_profiles FROM wgos_stage_reader;
COMMIT;
