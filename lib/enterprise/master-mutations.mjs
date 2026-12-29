import {resolveMasterAuthority} from "./master-authority.mjs";
// Internal adapter only. No public endpoint until strong authentication is integrated.
export async function setMasterScopeLabel({getOwner,configuredActorId,verifyStepUp,sql},request){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false});
 const valid=(v,max)=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
 try{
 if(!request||Object.keys(request).sort().join(",")!=="expectedRevision,label,reason,scopeId"||!valid(request.scopeId,256)||!valid(request.label,120)||!valid(request.reason,500)||!Number.isInteger(request.expectedRevision)||request.expectedRevision<0||request.expectedRevision>=2147483647)return denied();
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master||await verifyStepUp({actorId:owner.actorId,action:"SET_DISPLAY_LABEL",request})!==true)return denied();
 const {scopeId,label,reason,expectedRevision}=request;
 // Insert or update and append audit in one SQL statement. No changes to legal ownership.
 const rows=await sql`WITH authorized AS (
 SELECT s.scope_id FROM wgos.genesis_scopes s JOIN wgos.app_users u ON u.auth_user_id=${owner.actorId} WHERE s.scope_id=${scopeId} AND u.active AND u.role='OWNER'
 ), changed AS (
 INSERT INTO wgos.genesis_scope_display(scope_id,display_label,revision)
 SELECT scope_id,${label},1 FROM authorized WHERE ${expectedRevision}::integer=0
 ON CONFLICT(scope_id) DO NOTHING RETURNING scope_id,display_label,revision
 ), updated AS (
 UPDATE wgos.genesis_scope_display d SET display_label=${label},revision=d.revision+1,updated_at=now()
 FROM authorized a WHERE d.scope_id=a.scope_id AND ${expectedRevision}::integer>0 AND d.revision=${expectedRevision}::integer
 RETURNING d.scope_id,d.display_label,d.revision
 ), combined AS (SELECT * FROM changed UNION ALL SELECT * FROM updated),
 audited AS (
 INSERT INTO wgos.genesis_master_changes(actor_id,scope_id,action,previous_revision,new_revision,new_label,reason)
 SELECT ${owner.actorId},scope_id,'SET_DISPLAY_LABEL',revision-1,revision,display_label,${reason} FROM combined RETURNING id,scope_id,new_revision
 ) SELECT id,scope_id,new_revision FROM audited`;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].scope_id!==scopeId||Number(rows[0].new_revision)!==expectedRevision+1||!rows[0].id)return denied();
 return {status:"UPDATED",scopeId,revision:expectedRevision+1,auditRef:String(rows[0].id),externalExecution:false};
 }catch{return denied();}
}
