import {restoreMissingFailureNotice} from "./notice-recovery.mjs";
// Bounded service invocation, not a scheduler. No owner-connection fallback.
export async function runNoticeRecoveryBatch(sql,{enabled=false,limit=20}={}){
 const unavailable=()=>({status:"UNAVAILABLE",examined:0,restored:0,held:0,externalExecution:false});
 if(enabled!==true)return {...unavailable(),status:"DISABLED"};
 if(!Number.isInteger(limit)||limit<1||limit>50)return unavailable();
 let rows;
 try{
 rows=await sql`SELECT e.id,e.brand_id FROM wgos.outbox_events e
 JOIN pg_roles role ON role.rolname=current_user
 JOIN wgos.genesis_recovery_grants r ON r.brand_id=e.brand_id AND r.operation='RESTORE_FAILURE_NOTICE' AND r.active AND r.valid_from<=now() AND r.valid_through>now()
 JOIN wgos.app_users a ON a.auth_user_id=r.approved_by AND a.active AND a.role='OWNER'
 WHERE current_user='wgos_genesis_notice_recovery' AND NOT role.rolsuper AND NOT role.rolbypassrls AND NOT role.rolcreaterole AND NOT role.rolcreatedb
 AND e.status='FAILED' AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.genesis_automation_control c WHERE c.control_id='OPERATIONS_CRON' AND NOT c.paused)
 AND EXISTS(SELECT 1 FROM wgos.genesis_workflow_grants g JOIN wgos.app_users u ON u.auth_user_id=g.approved_by
 JOIN wgos.genesis_brand_scope m ON m.brand_id=g.brand_id JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 WHERE g.brand_id=e.brand_id AND g.topic=e.topic AND g.active AND g.valid_from<=now() AND g.valid_through>now()
 AND u.active AND u.role='OWNER' AND s.active AND s.scope_class='COMMERCIAL')
 AND (SELECT count(*) FROM wgos.dead_letter_events d WHERE d.outbox_event_id=e.id AND d.resolved_at IS NULL)=1
 AND NOT EXISTS(SELECT 1 FROM wgos.genesis_notice_recovery x WHERE x.event_id=e.id)
 AND NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id=e.brand_id AND n.event_type='WORKFLOW_FAILED' AND n.channel='IN_APP' AND n.recipient_subject='OWNER' AND n.payload->>'outbox_event_id'=e.id::text)
 ORDER BY e.id LIMIT ${limit}::int`;
 }catch{return unavailable()}
 if(!Array.isArray(rows)||rows.length>limit||new Set(rows.map(r=>r?.id)).size!==rows.length||rows.some(r=>typeof r?.id!=="string"||!/^[0-9a-f-]{36}$/i.test(r.id)||typeof r.brand_id!=="string"||!r.brand_id.trim()))return unavailable();
 let examined=0,restored=0,held=0;
 for(const row of rows){
 examined++;
 try{if(await restoreMissingFailureNotice(sql,row.id,row.brand_id,"system:notice-recovery",true))restored++;else held++}
 catch{return {status:"RECONCILIATION_REQUIRED",examined,restored,held,uncertain:1,externalExecution:false}}
 }
 return {status:"COMPLETE",examined,restored,held,externalExecution:false};
}
