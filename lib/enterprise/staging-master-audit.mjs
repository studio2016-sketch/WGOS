import {attestStagingReader} from "./staging-db-role.mjs";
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
        WHERE n.nspname='wgos' AND p.prosecdef AND has_function_privilege(current_user,p.oid,'EXECUTE'))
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
    RETURNING id`;
  if(!Array.isArray(rows)||rows.length!==1||typeof rows[0]?.id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rows[0].id))return [];
  return [{id:rows[0].id}];
 }catch{return []}
}

 // Fixed staging receipt capability; no direct table write or second secret.
export async function appendStagingMasterReadViaCapability(sql,actorId,configuredActorId){
 if(typeof actorId!=="string"||!actorId||actorId.length>256||actorId.trim()!==actorId||actorId!==configuredActorId)return [];
 try{
  if(!await attestStagingReader(sql))return [];
  const rows=await sql`SELECT wgos.genesis_append_staging_receipt(${actorId}::text) AS id`;
  if(!Array.isArray(rows)||rows.length!==1||typeof rows[0]?.id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rows[0].id))return [];
  return [{id:rows[0].id}];
 }catch{return []}
}
