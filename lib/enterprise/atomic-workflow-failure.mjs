// Failure state, dead letter and owner notification commit together. No automatic replay.
export async function recordWorkflowFailure(sql,eventId,brandId,error){
 if(typeof eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId)||typeof brandId!=="string"||!brandId.trim()||typeof error!=="string")throw Error("FAILURE_INPUT_INVALID");
 // Do not persist raw provider errors in new executive notifications.
 const reason="WORKFLOW_RECONCILIATION_REQUIRED";
 const rows=await sql`WITH failed AS (
 UPDATE wgos.outbox_events SET status='FAILED',last_error=${reason}
 WHERE id=${eventId}::uuid AND brand_id=${brandId} AND status='PROCESSING'
 RETURNING id,brand_id,topic,payload
 ), dead AS (
 INSERT INTO wgos.dead_letter_events(outbox_event_id,topic,payload,error)
 SELECT f.id,f.topic,f.payload,${reason} FROM failed f
 WHERE NOT EXISTS(SELECT 1 FROM wgos.dead_letter_events d WHERE d.outbox_event_id=f.id AND d.resolved_at IS NULL)
 RETURNING outbox_event_id
 ), notice AS (
 INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
 SELECT f.brand_id,'OWNER','IN_APP','WORKFLOW_FAILED','PENDING',jsonb_build_object('outbox_event_id',f.id::text,'topic',f.topic,'error',${reason}::text)
 FROM failed f RETURNING id
 )
 SELECT f.id FROM failed f CROSS JOIN notice`;
 if(!Array.isArray(rows)||rows.length>1||(rows.length===1&&String(rows[0].id)!==eventId))throw Error("FAILURE_RECORD_UNCONFIRMED");
 return rows.length===1;
}
