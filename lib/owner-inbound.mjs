const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const email=v=>typeof v==="string"&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v);

async function dispatchAllowed(check){
 try{return typeof check==="function"&&(await check())===true}catch{return false}
}
// Expired claims are ambiguous, never automatically requeued.
async function holdExpiredClaims(sql,messageId){
 const rows=await sql`WITH expired AS (
  SELECT message_id,actor_id FROM wgos.owner_inbound_deliveries
  WHERE status='SENDING' AND updated_at<now()-interval '30 minutes'
  AND (${messageId}::uuid IS NULL OR message_id=${messageId}::uuid)
  ORDER BY updated_at,message_id,actor_id LIMIT 20 FOR UPDATE SKIP LOCKED
 ) UPDATE wgos.owner_inbound_deliveries d SET status='RECONCILIATION_REQUIRED',updated_at=now()
 FROM expired x WHERE d.message_id=x.message_id AND d.actor_id=x.actor_id AND d.status='SENDING'
 RETURNING d.message_id`;
 if(!Array.isArray(rows))throw Error("OWNER_ALERT_RECOVERY_UNAVAILABLE");
 return rows.length;
}
async function markReview(sql,row){
 try{await sql`UPDATE wgos.owner_inbound_deliveries SET status='RECONCILIATION_REQUIRED',updated_at=now()
 WHERE message_id=${row.message_id}::uuid AND actor_id=${row.actor_id} AND status='SENDING'`}catch{}
}
export async function deliverOwnerAlerts(sql,send,{messageId=null,enabled=false,origin,authorizeSend}={}){
 if(enabled!==true||origin!=="https://wgos.app"||(messageId!==null&&!uuid(messageId))||!await dispatchAllowed(authorizeSend))return {sent:0,uncertain:0};
 let sent=0,uncertain=await holdExpiredClaims(sql,messageId);
 const rows=await sql`WITH eligible AS (
 SELECT d.message_id,d.actor_id,r.verified_email,r.approval_ref,e.thread_id,e.brand_id,b.name AS brand_name
 FROM wgos.owner_inbound_deliveries d JOIN wgos.owner_inbound_events e ON e.message_id=d.message_id
 JOIN wgos.communication_threads t ON t.id=e.thread_id AND t.brand_id=e.brand_id AND t.status='OPEN'
 JOIN wgos.communication_messages original ON original.id=e.message_id AND original.thread_id=t.id AND original.direction='INBOUND'
 JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id AND r.actor_id=d.actor_id AND r.active
 JOIN wgos.app_users u ON u.auth_user_id=d.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
 JOIN wgos.brands b ON b.id=e.brand_id
 WHERE d.status='PENDING' AND e.response_mode='UNDECIDED' AND (${messageId}::uuid IS NULL OR d.message_id=${messageId}::uuid)
 AND length(trim(r.approval_ref))>0
 AND NOT EXISTS(SELECT 1 FROM wgos.communication_messages m WHERE m.thread_id=t.id AND (m.occurred_at,m.id)>(original.occurred_at,original.id))
 AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=d.actor_id AND m.active AND m.membership_role='BRAND_ADMIN'))
 ORDER BY e.created_at,d.actor_id LIMIT 20 FOR UPDATE OF d SKIP LOCKED
 ), claimed AS (
 UPDATE wgos.owner_inbound_deliveries d SET status='SENDING',updated_at=now() FROM eligible q
 WHERE d.message_id=q.message_id AND d.actor_id=q.actor_id AND d.status='PENDING'
 RETURNING d.message_id,d.actor_id
 ) SELECT q.* FROM claimed c JOIN eligible q USING(message_id,actor_id)`;
 if(!Array.isArray(rows))throw Error("OWNER_ALERT_CLAIM_UNAVAILABLE");
 for(const row of rows){
  try{
   if(!row||!uuid(row.message_id)||!uuid(row.thread_id)||!email(row.verified_email)||typeof row.actor_id!=="string"||!row.actor_id||typeof row.brand_id!=="string"||!row.brand_id||typeof row.approval_ref!=="string"||!row.approval_ref.trim())throw Error("INVALID_ROUTE");
   // Re-check control and exact claimed identity before contacting the provider.
   if(!await dispatchAllowed(authorizeSend))throw Error("OPERATIONS_HELD");
   const current=await sql`SELECT d.message_id
   FROM wgos.owner_inbound_deliveries d JOIN wgos.owner_inbound_events e ON e.message_id=d.message_id
   JOIN wgos.communication_threads t ON t.id=e.thread_id AND t.brand_id=e.brand_id AND t.status='OPEN'
   JOIN wgos.communication_messages original ON original.id=e.message_id AND original.thread_id=t.id AND original.direction='INBOUND'
   JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id AND r.actor_id=d.actor_id AND r.active
   JOIN wgos.app_users u ON u.auth_user_id=d.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
   JOIN wgos.brands b ON b.id=e.brand_id
   WHERE d.message_id=${row.message_id}::uuid AND d.actor_id=${row.actor_id}
   AND d.status='SENDING' AND d.updated_at>=now()-interval '30 minutes'
   AND e.thread_id=${row.thread_id}::uuid AND e.brand_id=${row.brand_id} AND e.response_mode='UNDECIDED'
   AND r.verified_email=${row.verified_email} AND r.approval_ref=${row.approval_ref} AND b.name=${row.brand_name}
   AND NOT EXISTS(SELECT 1 FROM wgos.communication_messages m WHERE m.thread_id=t.id AND (m.occurred_at,m.id)>(original.occurred_at,original.id))
   AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=d.actor_id AND m.active AND m.membership_role='BRAND_ADMIN'))`;
   if(!Array.isArray(current)||current.length!==1||current[0]?.message_id!==row.message_id)throw Error("ROUTE_CHANGED");
   const link=origin+"/admin/communications?thread="+encodeURIComponent(row.thread_id);
   const result=await send({to:row.verified_email,subject:"WGOS: New communication — "+String(row.brand_name).replace(/[\r\n]/g," ").slice(0,100),body:"A new communication is waiting in your WGOS inbox.\n\nOpen the conversation to respond personally or request an AI draft for review:\n"+link+"\n\nSign in to WGOS to view the message. No customer content is included in this alert.",fromName:"WGOS"});
   if(typeof result?.messageId!=="string"||!result.messageId.trim()||result.messageId.length>512||/[\r\n]/.test(result.messageId))throw Error("UNCONFIRMED");
   const updated=await sql`UPDATE wgos.owner_inbound_deliveries SET status='SENT',provider_ref=${result.messageId},updated_at=now()
   WHERE message_id=${row.message_id}::uuid AND actor_id=${row.actor_id} AND status='SENDING' RETURNING message_id`;
   if(!Array.isArray(updated)||updated.length!==1||updated[0]?.message_id!==row.message_id)throw Error("UNCONFIRMED");
   sent++;
  }catch{uncertain++;if(row&&uuid(row.message_id)&&typeof row.actor_id==="string"&&row.actor_id)await markReview(sql,row)}
 }
 // sent means provider acceptance recorded, not final mailbox delivery.
 // uncertain includes review holds as well as ambiguous provider attempts.
 return {sent,uncertain};
}
export async function chooseOwnerResponse(sql,{threadId,messageId,actorId,mode}){
 if(!uuid(threadId)||!uuid(messageId)||typeof actorId!=="string"||!actorId||!["PERSONAL","AI_DRAFT"].includes(mode))return false;
 const rows=await sql`UPDATE wgos.owner_inbound_events e SET response_mode=${mode},decided_by=${actorId},decided_at=now()
 WHERE e.message_id=${messageId}::uuid AND e.thread_id=${threadId}::uuid AND e.response_mode='UNDECIDED'
 AND EXISTS(SELECT 1 FROM wgos.communication_threads t WHERE t.id=e.thread_id AND t.brand_id=e.brand_id AND t.status='OPEN')
 AND NOT EXISTS(SELECT 1 FROM wgos.communication_messages m JOIN wgos.communication_messages original ON original.id=e.message_id WHERE m.thread_id=e.thread_id AND (m.occurred_at,m.id)>(original.occurred_at,original.id))
 AND EXISTS(SELECT 1 FROM wgos.owner_inbound_routes r JOIN wgos.app_users u ON u.auth_user_id=r.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
 WHERE r.brand_id=e.brand_id AND r.actor_id=${actorId} AND r.active AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=u.auth_user_id AND m.active AND m.membership_role='BRAND_ADMIN')))
 RETURNING message_id`;
 return rows.length===1;
}
