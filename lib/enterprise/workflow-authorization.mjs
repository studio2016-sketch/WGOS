// Enforce persistent per-brand/topic delegation at the same statement as the event claim.
export async function claimAuthorizedWorkflowEvent(sql,eventId){
 if(typeof eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId))throw Error("INVALID_EVENT_ID");
 const rows=await sql`UPDATE wgos.outbox_events e SET status='PROCESSING',attempt_count=e.attempt_count+1,last_error=NULL
 WHERE e.id=${eventId}::uuid AND e.status='PENDING' AND e.next_attempt_at<=now()
 AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.genesis_automation_control c WHERE c.control_id='OPERATIONS_CRON' AND NOT c.paused)
 AND EXISTS(SELECT 1 FROM wgos.genesis_workflow_grants g JOIN wgos.app_users u ON u.auth_user_id=g.approved_by
 JOIN wgos.genesis_brand_scope m ON m.brand_id=g.brand_id JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 WHERE g.brand_id=e.brand_id AND g.topic=e.topic AND g.active AND g.valid_from<=now() AND g.valid_through>now()
 AND u.active AND u.role='OWNER' AND s.active AND s.scope_class='COMMERCIAL')
 RETURNING e.id,e.brand_id,e.topic,e.payload`;
 if(!Array.isArray(rows)||rows.length>1||(rows.length===1&&String(rows[0].id)!==eventId))throw Error("INVALID_CLAIM_RESULT");
 return rows[0]??null;
}
