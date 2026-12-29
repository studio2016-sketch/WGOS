// Narrow internal correction. No business replay, no external delivery.
export async function restoreMissingFailureNotice(sql,eventId,brandId,actor,enabled){
 if(enabled!==true||typeof eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId)||typeof brandId!=="string"||!brandId.trim()||actor!=="system:notice-recovery")return false;
 const rows=await sql`WITH eligible AS (
 SELECT e.id,e.brand_id,e.topic,r.revision FROM wgos.outbox_events e
 JOIN wgos.genesis_recovery_grants r ON r.brand_id=e.brand_id AND r.operation='RESTORE_FAILURE_NOTICE' AND r.active AND r.valid_from<=now() AND r.valid_through>now()
 JOIN wgos.app_users approver ON approver.auth_user_id=r.approved_by AND approver.active AND approver.role='OWNER'
 WHERE e.id=${eventId}::uuid AND e.brand_id=${brandId} AND e.status='FAILED'
 AND current_user='wgos_genesis_notice_recovery'
 AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.genesis_automation_control c WHERE c.control_id='OPERATIONS_CRON' AND NOT c.paused)
 AND EXISTS(SELECT 1 FROM wgos.genesis_workflow_grants g JOIN wgos.app_users u ON u.auth_user_id=g.approved_by
 JOIN wgos.genesis_brand_scope m ON m.brand_id=g.brand_id JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 WHERE g.brand_id=e.brand_id AND g.topic=e.topic AND g.active AND g.valid_from<=now() AND g.valid_through>now()
 AND u.active AND u.role='OWNER' AND s.active AND s.scope_class='COMMERCIAL')
 AND (SELECT count(*) FROM wgos.dead_letter_events d WHERE d.outbox_event_id=e.id AND d.resolved_at IS NULL)=1
 AND NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id=e.brand_id AND n.event_type='WORKFLOW_FAILED' AND n.channel='IN_APP' AND n.recipient_subject='OWNER' AND n.payload->>'outbox_event_id'=e.id::text)
 ), receipt AS (
 INSERT INTO wgos.genesis_notice_recovery(event_id,brand_id,actor_subject,grant_revision) SELECT id,brand_id,${actor}::text,revision FROM eligible
 ON CONFLICT(event_id) DO NOTHING RETURNING event_id
 ), notice AS (
 INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
 SELECT e.brand_id,'OWNER','IN_APP','WORKFLOW_FAILED','PENDING',jsonb_build_object('outbox_event_id',e.id::text,'topic',e.topic,'error','WORKFLOW_RECONCILIATION_REQUIRED','restored',true)
 FROM eligible e JOIN receipt r ON r.event_id=e.id RETURNING id
 ) SELECT id FROM notice`;
 if(!Array.isArray(rows)||rows.length>1)throw Error("NOTICE_RECOVERY_UNCONFIRMED");
 return rows.length===1;
}
