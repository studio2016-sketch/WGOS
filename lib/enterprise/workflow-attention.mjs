import {resolveMasterAuthority} from "./master-authority.mjs";
export async function masterWorkflowAttention({getOwner,configuredActorId,sql,auditRead}){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false});
 try{
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master)return denied();
 const rows=await sql`SELECT b.id AS brand_id, count(e.id) FILTER(WHERE e.status='PENDING')::text AS pending,
 count(e.id) FILTER(WHERE e.status='PROCESSING')::text AS processing,
 count(e.id) FILTER(WHERE e.status='FAILED')::text AS failed,
 count(e.id) FILTER(WHERE e.status='PROCESSED')::text AS processed
 FROM wgos.brands b LEFT JOIN wgos.outbox_events e ON e.brand_id=b.id AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 WHERE EXISTS(SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active AND u.role='OWNER')
 GROUP BY b.id ORDER BY b.id LIMIT 10001`;
 if(!Array.isArray(rows)||rows.length>10000)return denied();
 const seen=new Set();
 const businesses=rows.map(r=>{
 if(typeof r.brand_id!=="string"||!r.brand_id||seen.has(r.brand_id))throw Error("INVALID_BRAND");
 seen.add(r.brand_id);
 const counts={};for(const k of ["pending","processing","failed","processed"]){if(typeof r[k]!=="string"||!/^\d+$/.test(r[k])||!Number.isSafeInteger(Number(r[k])))throw Error("INVALID_COUNT");counts[k]=Number(r[k]);}
 const attention=counts.failed>0?"RECONCILE_FAILURES":counts.processing>0?"CHECK_IN_FLIGHT":counts.pending>0?"CHECK_QUEUE":"NO_RECORDED_EXCEPTION";
 return {brandId:r.brand_id,...counts,attention};
 });
 const audit=auditRead?await auditRead(owner.actorId):await sql`INSERT INTO wgos.genesis_master_audit(actor_id,action) SELECT auth_user_id,'DIRECTORY_READ' FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND active AND role='OWNER' RETURNING id`;
 if(!Array.isArray(audit)||audit.length!==1||!audit[0]?.id)return denied();
 return {status:"WORKFLOW_ATTENTION_READY",businesses,auditRef:String(audit[0].id),externalExecution:false};
 }catch{return denied();}
}
