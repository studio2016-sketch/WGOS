// Receipt-only write path for the separately commissioned synthetic staging audit role.
// Deny if the expected read policies have not been installed. Never replace missing
// evidence with an unassigned business or return an unaudited master result.
export async function appendStagingMasterRead(sql,actorId,configuredActorId){
 if(typeof actorId!=="string"||!actorId||actorId.length>256||actorId.trim()!==actorId||actorId!==configuredActorId)return [];
 try{
  const rows=await sql`INSERT INTO wgos.genesis_master_audit(actor_id,action)
    SELECT v.auth_user_id,'DIRECTORY_READ' FROM wgos.genesis_staging_audit_owner v
    WHERE v.auth_user_id=${actorId}
      AND current_database()='wgos_staging' AND current_user='wgos_stage_audit_writer' AND session_user=current_user
      AND EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication)
      AND NOT EXISTS(SELECT 1 FROM pg_roles x WHERE x.rolname<>current_user AND pg_has_role(current_user,x.oid,'MEMBER'))
      AND NOT has_schema_privilege(current_user,'wgos','CREATE')
      AND NOT has_table_privilege(current_user,'wgos.genesis_master_audit','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
      AND NOT has_any_column_privilege(current_user,'wgos.genesis_master_audit','UPDATE,REFERENCES')
      AND NOT has_column_privilege(current_user,'wgos.genesis_master_audit','id','INSERT')
      AND NOT has_column_privilege(current_user,'wgos.genesis_master_audit','recorded_at','INSERT')
      AND EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_trigger t ON t.tgrelid=c.oid WHERE n.nspname='wgos' AND c.relname='genesis_master_audit' AND c.relrowsecurity AND c.relforcerowsecurity AND t.tgname='genesis_append_only' AND t.tgenabled='A')
      AND 5=(SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='wgos' AND c.relname IN ('genesis_brand_scope','genesis_scopes','genesis_scope_ownership','genesis_scope_display','genesis_recovery_health')
        AND c.relrowsecurity AND c.relforcerowsecurity AND p.polname='staging_master_inspection' AND p.polcmd='r' AND p.polpermissive
        AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='wgos_stage_reader')]
        AND pg_get_expr(p.polqual,p.polrelid)='true' AND has_table_privilege('wgos_stage_reader',c.oid,'SELECT'))
    RETURNING id`;
  if(!Array.isArray(rows)||rows.length!==1||typeof rows[0]?.id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rows[0].id))return [];
  return [{id:rows[0].id}];
 }catch{return []}
}
