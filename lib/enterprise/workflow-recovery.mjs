import {resolveMasterAuthority} from "./master-authority.mjs";
// Read-only exception diagnosis. Never replays a business operation.
export async function inspectWorkflowRecovery({getOwner,configuredActorId,sql},eventId,brandId){
 const denied=()=>({status:"UNAVAILABLE",replayAuthorized:false,externalExecution:false});
 try{
 const owner=await getOwner();
 if(!resolveMasterAuthority(owner,configuredActorId).master||typeof eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId)||typeof brandId!=="string"||!brandId.trim())return denied();
 const rows=await sql`SELECT e.id,e.brand_id,e.status,e.topic,
 (SELECT count(*)::text FROM wgos.dead_letter_events d WHERE d.outbox_event_id=e.id AND d.resolved_at IS NULL) AS dead_count,
 (SELECT count(*)::text FROM wgos.notification_events n WHERE n.brand_id=e.brand_id AND n.event_type='WORKFLOW_FAILED' AND n.channel='IN_APP' AND n.recipient_subject='OWNER' AND n.payload->>'outbox_event_id'=e.id::text) AS notice_count
 FROM wgos.outbox_events e WHERE e.id=${eventId}::uuid AND e.brand_id=${brandId}
 AND e.status IN ('FAILED','PROCESSING')
 AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active AND u.role='OWNER')`;
 if(!Array.isArray(rows)||rows.length!==1)return denied();
 const r=rows[0];
 if(String(r.id)!==eventId||r.brand_id!==brandId||!["FAILED","PROCESSING"].includes(r.status)||![r.dead_count,r.notice_count].every(v=>typeof v==="string"&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))))return denied();
 const dead=Number(r.dead_count),notices=Number(r.notice_count);
 const recommendation=r.status==="PROCESSING"?"VERIFY_IN_FLIGHT_OUTCOME":dead>1||notices>1?"RECONCILE_DUPLICATE_EXCEPTION_RECORDS":dead===0||notices===0?"REVIEW_MISSING_EXCEPTION_RECORDS":"RECONCILE_BUSINESS_OUTCOME";
 return {status:"RECOVERY_REVIEW_REQUIRED",eventId,brandId,recordedState:r.status,deadLetters:dead,notifications:notices,recommendation,replayAuthorized:false,externalExecution:false};
 }catch{return denied()}
}
