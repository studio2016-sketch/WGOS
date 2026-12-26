import {resolveMasterAuthority} from "./master-authority.mjs";
export async function operationsGate(sql,enabled){
 if(enabled!==true)return {allowed:true,mode:"LEGACY"};
 try{
 const rows=await sql`SELECT paused,revision FROM wgos.genesis_automation_control WHERE control_id='OPERATIONS_CRON'`;
 if(!Array.isArray(rows)||rows.length!==1||typeof rows[0].paused!=="boolean"||!Number.isInteger(rows[0].revision)||rows[0].revision<1)return {allowed:false,mode:"UNAVAILABLE"};
 return {allowed:!rows[0].paused,mode:rows[0].paused?"PAUSED":"ENABLED",revision:rows[0].revision};
 }catch{return {allowed:false,mode:"UNAVAILABLE"};}
}
export async function setOperationsPause({getOwner,configuredActorId,verifyStepUp,sql},request){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false});
 try{
 if(!request||Object.keys(request).sort().join(",")!=="expectedRevision,paused,reason"||typeof request.paused!=="boolean"||!Number.isInteger(request.expectedRevision)||request.expectedRevision<1||request.expectedRevision>=2147483647||typeof request.reason!=="string"||!request.reason.trim()||request.reason.length>500)return denied();
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master||await verifyStepUp({actorId:owner.actorId,action:"SET_OPERATIONS_PAUSE",request})!==true)return denied();
 const rows=await sql`WITH changed AS (
 UPDATE wgos.genesis_automation_control SET paused=${request.paused},revision=revision+1,updated_at=now()
 WHERE control_id='OPERATIONS_CRON' AND revision=${request.expectedRevision} AND EXISTS(SELECT 1 FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND active AND role='OWNER')
 RETURNING control_id,paused,revision
 ), audited AS (
 INSERT INTO wgos.genesis_automation_audit(actor_id,control_id,paused,revision,reason)
 SELECT ${owner.actorId},control_id,paused,revision,${request.reason} FROM changed RETURNING id,paused,revision
 ) SELECT * FROM audited`;
 if(!Array.isArray(rows)||rows.length!==1||!rows[0].id||rows[0].paused!==request.paused||rows[0].revision!==request.expectedRevision+1)return denied();
 return {status:"UPDATED",paused:rows[0].paused,revision:rows[0].revision,auditRef:String(rows[0].id),externalExecution:false};
 }catch{return denied();}
}
