// Hosted inspection must fail closed if the connected database role is privileged.
// This check does not confer access or replace per-business authorization.
export async function attestStagingReader(sql) {
 try {
  const rows=await sql`SELECT current_database()='wgos_staging' AND current_user='wgos_stage_reader' AND session_user=current_user
   AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication
   AND NOT EXISTS (SELECT 1 FROM pg_roles x WHERE x.rolname<>current_user AND pg_has_role(current_user,x.oid,'MEMBER'))
   AND NOT has_schema_privilege(current_user,'wgos','CREATE') AND NOT has_database_privilege(current_user,current_database(),'CREATE')
   AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='wgos' AND c.relkind IN ('r','p','v','m','f','S')
     AND (pg_has_role(current_user,c.relowner,'MEMBER') OR CASE WHEN c.relkind='S'
      THEN has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE')
      ELSE (has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')) END))
   AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='wgos' AND p.prosecdef AND has_function_privilege(current_user,p.oid,'EXECUTE')
     AND NOT COALESCE((
      p.oid IS NOT DISTINCT FROM to_regprocedure('wgos.genesis_append_staging_receipt(text)')
      AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname='wgos_stage_audit_writer' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
      AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
      AND p.prokind='f' AND p.provolatile='v' AND p.proretset AND p.prorettype='uuid'::regtype
      AND p.proconfig=ARRAY['search_path=pg_catalog']::text[]
      AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='599062328fdca9f4227ef0f5739823fd27e02a5632b5dbf08aa4897f5be20d82'
      AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.privilege_type='EXECUTE' AND (a.grantee NOT IN(p.proowner,r.oid) OR (a.grantee<>p.proowner AND a.is_grantable)))
     ),false)) AS eligible
   FROM pg_roles r WHERE r.rolname=current_user`;
  return Array.isArray(rows)&&rows.length===1&&rows[0]?.eligible===true;
 } catch { return false; }
}
