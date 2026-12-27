const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const email=v=>typeof v==="string"&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v);
export async function deliverOwnerAlerts(sql,send,{messageId=null,enabled=false,origin}={}){
 if(enabled!==true||origin!=="https://wgos.app"||(messageId!==null&&!uuid(messageId)))return {sent:0,uncertain:0};
 const rows=await sql`WITH eligible AS (
 SELECT d.message_id,d.actor_id FROM wgos.owner_inbound_deliveries d JOIN wgos.owner_inbound_events e ON e.message_id=d.message_id
 JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id AND r.actor_id=d.actor_id AND r.active
 JOIN wgos.app_users u ON u.auth_user_id=d.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
 WHERE d.status='PENDING' AND (${messageId}::uuid IS NULL OR d.message_id=${messageId}::uuid)
 AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=d.actor_id AND m.active AND m.membership_role='BRAND_ADMIN'))
 ORDER BY e.created_at,d.actor_id LIMIT 20 FOR UPDATE OF d SKIP LOCKED
 ), claimed AS (
 UPDATE wgos.owner_inbound_deliveries d SET status='SENDING',updated_at=now() FROM eligible q WHERE d.message_id=q.message_id AND d.actor_id=q.actor_id RETURNING d.message_id,d.actor_id
 ) SELECT c.message_id,c.actor_id,r.verified_email,e.thread_id,b.name AS brand_name FROM claimed c JOIN wgos.owner_inbound_events e ON e.message_id=c.message_id JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id AND r.actor_id=c.actor_id JOIN wgos.brands b ON b.id=e.brand_id`;
 let sent=0,uncertain=0;
 for(const row of rows){
 try{
 if(!email(row.verified_email)||!uuid(row.thread_id))throw Error("INVALID_ROUTE");
 const link=origin+"/admin/communications?thread="+encodeURIComponent(row.thread_id);
 const result=await send({to:row.verified_email,subject:"WGOS: New communication — "+String(row.brand_name).replace(/[\r\n]/g," ").slice(0,100),body:"A new communication is waiting in your WGOS inbox.\n\nOpen the conversation to respond personally or request an AI draft for review:\n"+link+"\n\nSign in to WGOS to view the message. No customer content is included in this alert.",fromName:"WGOS"});
 if(typeof result?.messageId!=="string"||!result.messageId)throw Error("UNCONFIRMED");
 const updated=await sql`UPDATE wgos.owner_inbound_deliveries SET status='SENT',provider_ref=${result.messageId},updated_at=now() WHERE message_id=${row.message_id}::uuid AND actor_id=${row.actor_id} AND status='SENDING' RETURNING message_id`;
 if(updated.length!==1)throw Error("UNCONFIRMED");sent++;
 }catch{uncertain++;try{await sql`UPDATE wgos.owner_inbound_deliveries SET status='RECONCILIATION_REQUIRED',updated_at=now() WHERE message_id=${row.message_id}::uuid AND actor_id=${row.actor_id} AND status='SENDING'`}catch{}}
 }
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
