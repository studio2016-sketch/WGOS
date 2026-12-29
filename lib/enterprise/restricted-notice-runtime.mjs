// Execute-only runtime; no direct business-table queries or owner fallback.
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function runRestrictedNoticeRecovery(sql,{enabled=false,limit=20}={}){
 const unavailable=()=>({status:"UNAVAILABLE",examined:0,restored:0,held:0,externalExecution:false});
 if(enabled!==true)return {...unavailable(),status:"DISABLED"};
 if(!Number.isInteger(limit)||limit<1||limit>50)return unavailable();
 let rows;
 try{
 const role=await sql`SELECT current_user::text AS identity FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
 AND current_user='wgos_genesis_recovery_caller' AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb
 AND NOT pg_catalog.pg_has_role(current_user,'wgos_genesis_notice_recovery','MEMBER')`;
 if(!Array.isArray(role)||role.length!==1||role[0].identity!=="wgos_genesis_recovery_caller")return unavailable();
 rows=await sql`SELECT id,brand_id FROM wgos.recovery_discover(${limit}::int)`;
 }catch{return unavailable()}
 if(!Array.isArray(rows)||rows.length>limit||new Set(rows.map(r=>r?.id)).size!==rows.length||rows.some(r=>!uuid(r?.id)||typeof r.brand_id!=="string"||!r.brand_id.trim()))return unavailable();
 let examined=0,restored=0,held=0;
 for(const row of rows){
 examined++;
 try{
 const result=await sql`SELECT id FROM wgos.recovery_restore(${row.id}::uuid,${row.brand_id}::text)`;
 if(!Array.isArray(result)||result.length>1||(result.length===1&&!uuid(result[0]?.id)))throw Error("RECOVERY_RESULT_UNCONFIRMED");
 if(result.length===1)restored++;else held++;
 }catch{return {status:"RECONCILIATION_REQUIRED",examined,restored,held,uncertain:1,externalExecution:false}}
 }
 return {status:"COMPLETE",examined,restored,held,externalExecution:false};
}
