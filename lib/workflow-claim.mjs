// Atomic claim. No automatic reclaim of uncertain in-flight work.
export async function claimWorkflowEvent(sql,eventId){
 if(typeof eventId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId))throw Error("INVALID_EVENT_ID");
 const rows=await sql`UPDATE wgos.outbox_events SET status='PROCESSING',attempt_count=attempt_count+1,last_error=NULL
 WHERE id=${eventId}::uuid AND status='PENDING' AND next_attempt_at<=now()
 AND topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 RETURNING id,brand_id,topic,payload`;
 if(!Array.isArray(rows)||rows.length>1||(rows.length===1&&String(rows[0].id)!==eventId))throw Error("INVALID_CLAIM_RESULT");
 return rows[0]??null;
}
