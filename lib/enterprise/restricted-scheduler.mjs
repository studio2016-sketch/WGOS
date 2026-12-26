// Restricted connection only; no fallback to database-owner credentials.
export async function restrictedOperationsGate(sql){
 try{
 const rows=await sql`SELECT c.paused,c.revision FROM wgos.genesis_automation_control c
 JOIN pg_roles r ON r.rolname=current_user
 WHERE c.control_id='OPERATIONS_CRON' AND current_user='wgos_genesis_scheduler'
 AND NOT r.rolbypassrls AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb
 AND NOT has_table_privilege(current_user,'wgos.genesis_automation_control','INSERT,UPDATE,DELETE,TRUNCATE')`;
 if(!Array.isArray(rows)||rows.length!==1||typeof rows[0].paused!=="boolean"||!Number.isInteger(rows[0].revision)||rows[0].revision<1)return {allowed:false,mode:"UNAVAILABLE"};
 return {allowed:!rows[0].paused,mode:rows[0].paused?"PAUSED":"ENABLED",revision:rows[0].revision};
 }catch{return {allowed:false,mode:"UNAVAILABLE"};}
}
