import {resolveMasterAuthority} from "./master-authority.mjs";
// Internal master-only inventory. Does not infer ownership or grant operational authority.
export async function masterBusinessInventory({getOwner,configuredActorId,sql,auditRead}){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false});
 try{
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master)return denied();
 const rows=await sql`SELECT b.id AS brand_id,b.name,g.relationship_type,g.ownership_claimed,m.scope_id,s.scope_class,o.group_ref,d.display_label,d.revision
 FROM wgos.brands b LEFT JOIN wgos.brand_governance g ON g.brand_id=b.id
 LEFT JOIN wgos.genesis_brand_scope m ON m.brand_id=b.id
 LEFT JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 LEFT JOIN wgos.genesis_scope_ownership o ON o.scope_id=s.scope_id
 LEFT JOIN wgos.genesis_scope_display d ON d.scope_id=s.scope_id
 WHERE EXISTS(SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active AND u.role='OWNER')
 ORDER BY b.name,b.id LIMIT 10001`;
 if(!Array.isArray(rows)||rows.length>10000)return denied();
 const groups=["GROUP_1","GROUP_2","GROUP_3","GROUP_4"],seen=new Set();
 const businesses=rows.map(r=>{
 if(!r||typeof r.brand_id!=="string"||!r.brand_id||seen.has(r.brand_id)||typeof r.name!=="string"||!r.name||!(r.group_ref===null||groups.includes(r.group_ref))||(r.group_ref!==null&&!r.scope_id))throw Error("INVALID_INVENTORY");
 seen.add(r.brand_id);
 return {brandId:r.brand_id,name:r.name,relationshipType:r.relationship_type??null,ownershipClaimed:r.ownership_claimed===true,scopeId:r.scope_id??null,scopeClass:r.scope_class??null,groupRef:r.group_ref,displayLabel:r.display_label??null,displayRevision:r.revision??null};
 });
 const audit=auditRead?await auditRead(owner.actorId):await sql`INSERT INTO wgos.genesis_master_audit(actor_id,action) SELECT auth_user_id,'DIRECTORY_READ' FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND active AND role='OWNER' RETURNING id`;
 if(!Array.isArray(audit)||audit.length!==1||!audit[0]?.id)return denied();
 return {status:"MASTER_INVENTORY_READY",groups:groups.map(groupRef=>({groupRef,businesses:businesses.filter(b=>b.groupRef===groupRef)})),unassigned:businesses.filter(b=>b.groupRef===null),total:businesses.length,auditRef:String(audit[0].id),externalExecution:false};
 }catch{return denied();}
}
