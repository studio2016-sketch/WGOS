import {resolveMasterAuthority} from "./master-authority.mjs";
export async function masterRecoveryHealth({getOwner,configuredActorId,sql,auditRead}){
 const unavailable=()=>({status:"UNAVAILABLE",externalExecution:false});
 try{
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master)return unavailable();
 const rows=await sql`SELECT
 count(*) FILTER(WHERE h.phase='STARTED')::text AS started,
 count(*) FILTER(WHERE h.phase='FINISHED')::text AS finished,
 count(*) FILTER(WHERE h.phase='FINISHED' AND h.status='COMPLETE')::text AS completed,
 count(*) FILTER(WHERE h.phase='FINISHED' AND h.status IN ('UNAVAILABLE','RECONCILIATION_REQUIRED'))::text AS attention,
 count(*) FILTER(WHERE h.phase='STARTED' AND h.recorded_at<now()-interval '15 minutes' AND NOT EXISTS(SELECT 1 FROM wgos.genesis_recovery_health f WHERE f.run_id=h.run_id AND f.phase='FINISHED'))::text AS overdue,
 coalesce(sum(h.restored) FILTER(WHERE h.phase='FINISHED'),0)::text AS restored
 FROM wgos.genesis_recovery_health h WHERE EXISTS(SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active AND u.role='OWNER')`;
 if(!Array.isArray(rows)||rows.length!==1)return unavailable();
 const counts={};for(const k of ["started","finished","completed","attention","overdue","restored"]){const v=rows[0][k];if(typeof v!=="string"||!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v)))return unavailable();counts[k]=Number(v)}
 if(counts.finished>counts.started||counts.completed+counts.attention>counts.finished||counts.overdue>counts.started-counts.finished)return unavailable();
 const audit=auditRead?await auditRead(owner.actorId):await sql`INSERT INTO wgos.genesis_master_audit(actor_id,action) SELECT auth_user_id,'DIRECTORY_READ' FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND active AND role='OWNER' RETURNING id`;
 if(!Array.isArray(audit)||audit.length!==1||!audit[0]?.id)return unavailable();
 return {status:"RECOVERY_HEALTH_READY",...counts,auditRef:String(audit[0].id),externalExecution:false};
 }catch{return unavailable()}
}
