-- Staging-only receipt capability. Never apply to production.
-- Leaves the approved principal unchanged; separate verified enrollment is required.
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'wgos_staging' OR current_user<>'wgos_staging_owner'
 OR NOT EXISTS(SELECT 1 FROM wgos.genesis_automation_control)
 OR EXISTS(SELECT 1 FROM wgos.genesis_automation_control WHERE NOT paused)
 OR EXISTS(SELECT 1 FROM wgos.genesis_recovery_grants WHERE active)
 OR EXISTS(SELECT 1 FROM wgos.brand_payment_profiles)
 OR EXISTS(SELECT 1 FROM wgos.owner_inbound_routes WHERE active)
 OR EXISTS(SELECT 1 FROM wgos.genesis_staging_audit_principal)
 OR to_regprocedure('wgos.genesis_append_staging_receipt(text)') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='wgos_stage_audit_writer' AND NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication AND NOT EXISTS(SELECT 1 FROM pg_roles x WHERE x.oid<>r.oid AND pg_has_role(r.oid,x.oid,'MEMBER')))
 OR has_schema_privilege('wgos_stage_audit_writer','wgos','CREATE')
 OR NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='wgos_stage_audit_writer'::regrole AND member=current_user::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 THEN RAISE EXCEPTION 'staging receipt preconditions failed'; END IF;
END $guard$;
-- Temporary ownership-transfer permissions are restored within this transaction.
GRANT wgos_stage_audit_writer TO wgos_staging_owner WITH SET TRUE;
GRANT CREATE ON SCHEMA wgos TO wgos_stage_audit_writer;
CREATE FUNCTION wgos.genesis_append_staging_receipt(text) RETURNS SETOF uuid
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $receipt$INSERT INTO wgos.genesis_master_audit(actor_id,action)
    SELECT v.auth_user_id,'DIRECTORY_READ' FROM wgos.genesis_staging_audit_owner v
    WHERE v.auth_user_id=$1
      AND current_database()='wgos_staging' AND current_user='wgos_stage_audit_writer' AND session_user='wgos_stage_reader'
      AND EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication)
      AND NOT EXISTS(SELECT 1 FROM pg_roles x WHERE x.rolname<>current_user AND pg_has_role(current_user,x.oid,'MEMBER'))
      AND NOT has_schema_privilege(current_user,'wgos','CREATE') AND NOT has_database_privilege(current_user,current_database(),'CREATE')
      AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='wgos' AND c.relkind IN ('r','p','v','m','f','S') AND
        (pg_has_role(current_user,c.relowner,'MEMBER') OR CASE WHEN c.relkind='S'
         THEN has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE,SELECT')
         ELSE has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
          OR has_any_column_privilege(current_user,c.oid,'UPDATE,REFERENCES')
          OR (c.relname<>'genesis_master_audit' AND has_any_column_privilege(current_user,c.oid,'INSERT'))
          OR (c.relname NOT IN ('genesis_master_audit','genesis_staging_audit_owner') AND has_any_column_privilege(current_user,c.oid,'SELECT')) END))
      AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='wgos' AND p.prosecdef AND p.oid IS DISTINCT FROM to_regprocedure('wgos.genesis_append_staging_receipt(text)') AND has_function_privilege(current_user,p.oid,'EXECUTE'))
      AND NOT has_table_privilege(current_user,'wgos.genesis_master_audit','SELECT')
      AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid='wgos.genesis_master_audit'::regclass
        AND a.attnum>0 AND NOT a.attisdropped
        AND ((a.attname<>'id' AND has_column_privilege(current_user,a.attrelid,a.attnum,'SELECT'))
          OR (a.attname NOT IN ('actor_id','action') AND has_column_privilege(current_user,a.attrelid,a.attnum,'INSERT'))))
      AND NOT has_table_privilege(current_user,'wgos.genesis_master_audit','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      AND NOT has_any_column_privilege(current_user,'wgos.genesis_master_audit','UPDATE,REFERENCES')
      AND NOT has_column_privilege(current_user,'wgos.genesis_master_audit','id','INSERT')
      AND NOT has_column_privilege(current_user,'wgos.genesis_master_audit','recorded_at','INSERT')
      AND EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_trigger t ON t.tgrelid=c.oid WHERE n.nspname='wgos' AND c.relname='genesis_master_audit' AND c.relrowsecurity AND c.relforcerowsecurity AND t.tgname='genesis_append_only' AND t.tgenabled='A')
      AND 5=(SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='wgos' AND c.relname IN ('genesis_brand_scope','genesis_scopes','genesis_scope_ownership','genesis_scope_display','genesis_recovery_health')
        AND c.relrowsecurity AND c.relforcerowsecurity AND p.polname='staging_master_inspection' AND p.polcmd='r' AND p.polpermissive
        AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='wgos_stage_reader')]
        AND pg_get_expr(p.polqual,p.polrelid)='true' AND has_table_privilege('wgos_stage_reader',c.oid,'SELECT')
        AND NOT EXISTS (SELECT 1 FROM pg_policy q WHERE q.polrelid=c.oid AND q.polcmd IN ('r','*') AND NOT q.polpermissive
          AND (0=ANY(q.polroles) OR (SELECT oid FROM pg_roles WHERE rolname='wgos_stage_reader')=ANY(q.polroles))))
    RETURNING wgos.genesis_master_audit.id$receipt$;
ALTER FUNCTION wgos.genesis_append_staging_receipt(text) OWNER TO wgos_stage_audit_writer;
REVOKE CREATE ON SCHEMA wgos FROM wgos_stage_audit_writer;
REVOKE ALL ON FUNCTION wgos.genesis_append_staging_receipt(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wgos.genesis_append_staging_receipt(text) TO wgos_stage_reader;
GRANT wgos_stage_audit_writer TO wgos_staging_owner WITH SET FALSE;
DO $verify$
BEGIN
 IF has_schema_privilege('wgos_stage_audit_writer','wgos','CREATE')
 OR NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='wgos_stage_audit_writer'::regrole AND member=current_user::regrole AND admin_option AND NOT inherit_option AND NOT set_option)
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('wgos.genesis_append_staging_receipt(text)') AND p.prosecdef AND p.proowner='wgos_stage_audit_writer'::regrole AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='599062328fdca9f4227ef0f5739823fd27e02a5632b5dbf08aa4897f5be20d82')
 OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=to_regprocedure('wgos.genesis_append_staging_receipt(text)') AND a.privilege_type='EXECUTE' AND (a.grantee NOT IN(p.proowner,'wgos_stage_reader'::regrole) OR (a.grantee<>p.proowner AND a.is_grantable)))
 THEN RAISE EXCEPTION 'staging receipt privilege verification failed'; END IF;
END $verify$;
COMMIT;
