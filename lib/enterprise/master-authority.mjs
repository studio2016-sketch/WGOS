// Trusted server identity only. No role inferred from email, request or ordinary owner status.
export function resolveMasterAuthority(owner,configuredActorId){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 return {master:id(configuredActorId)&&id(owner?.actorId)&&owner.actorId===configuredActorId,externalExecution:false};
}
export async function masterDirectory({getOwner,configuredActorId,sql,auditRead}){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false});
 try{
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master)return denied();
 const rows=await sql`SELECT s.scope_id,s.scope_class,s.active,m.group_ref FROM wgos.genesis_scopes s LEFT JOIN wgos.genesis_scope_ownership m USING(scope_id) WHERE EXISTS (SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active AND u.role='OWNER') ORDER BY s.scope_id`;
 if(!Array.isArray(rows)||rows.length>10000)return denied();
 const groups=["GROUP_1","GROUP_2","GROUP_3","GROUP_4"];
 const seen=new Set();
 const scopes=rows.map(r=>{
 if(!r||typeof r.scope_id!=="string"||!r.scope_id||seen.has(r.scope_id)||!["COMMERCIAL","PRIVATE_FAMILY","CHARITABLE"].includes(r.scope_class)||typeof r.active!=="boolean"||(r.group_ref!==null&&!groups.includes(r.group_ref)))throw Error("INVALID_SCOPE");
 seen.add(r.scope_id);
 return {scopeId:r.scope_id,scopeClass:r.scope_class,active:r.active,groupRef:r.group_ref};
 });
 const audit=auditRead?await auditRead(owner.actorId):await sql`INSERT INTO wgos.genesis_master_audit(actor_id,action) SELECT auth_user_id,'DIRECTORY_READ' FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND active AND role='OWNER' RETURNING id`;
 if(!Array.isArray(audit)||audit.length!==1||!audit[0]?.id)return denied();
 return {status:"MASTER_DIRECTORY_READY",groups:groups.map(groupRef=>({groupRef,scopes:scopes.filter(s=>s.groupRef===groupRef)})),unassigned:scopes.filter(s=>s.groupRef===null),auditRef:String(audit[0].id),externalExecution:false};
 }catch{return denied();}
}
