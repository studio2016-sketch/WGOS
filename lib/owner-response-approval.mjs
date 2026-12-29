// Review and immutable approval only. No provider or delivery capability.
// Initial scope: first reply to a public website inquiry, never an external thread.
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const validBody=v=>typeof v==="string"&&v.length>0&&v.length<=12000&&v.trim().length>0&&!/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(v);
const actorOk=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v===v.trim();
export function validApprovalRequest(threadId,input){
 if(!uuid(threadId)||!input||typeof input!=="object"||Array.isArray(input)||!uuid(input.messageId)||!validBody(input.body))return false;
 if(input.action==="PREVIEW")return Object.keys(input).length===3;
 return input.action==="APPROVE"&&Object.keys(input).length===5&&input.confirmed===true&&hash(input.reviewHash);
}
// Explicit shape check avoids accepting unknown client-controlled sender/recipient fields.
function checkedRequest(threadId,input){
 if(!validApprovalRequest(threadId,input))return false;
 const keys=input.action==="PREVIEW"?["action","messageId","body"]:["action","messageId","body","confirmed","reviewHash"];
 return Object.keys(input).every(k=>keys.includes(k));
}
export async function recordResponseApproval(sql,{threadId,actorId,request}={}){
 if(!actorOk(actorId)||!checkedRequest(threadId,request))return null;
 const {messageId,body,action}=request,expectedHash=request.reviewHash??null;
 const rows=await sql`WITH context AS (
  SELECT e.message_id,e.thread_id,e.brand_id,e.decided_by AS actor_id,r.approval_ref,
   lower(original.metadata#>>'{inquiryContact,email}') AS recipient,
   CASE WHEN e.brand_id='charmin' THEN 'booking@charmingreene.com' ELSE lower(x.sender_email) END AS from_address,
   coalesce(nullif(x.sender_name,''),b.name) AS from_name,
   coalesce(nullif(t.subject,''),'Message from '||b.name) AS subject,
   encode(sha256(convert_to(jsonb_build_array(original.metadata,original.sender_ref,original.body_ref,original.occurred_at,t.contact_id,e.decided_at)::text,'UTF8')),'hex') AS evidence_hash
  FROM wgos.owner_inbound_events e
  JOIN wgos.communication_threads t ON t.id=e.thread_id AND t.brand_id=e.brand_id AND t.channel='EMAIL' AND t.status='OPEN'
  JOIN wgos.communication_messages original ON original.id=e.message_id AND original.thread_id=t.id AND original.direction='INBOUND'
  JOIN wgos.brands b ON b.id=e.brand_id
  LEFT JOIN wgos.brand_experience_profiles x ON x.brand_id=e.brand_id
  JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id AND r.actor_id=e.decided_by AND r.active
  JOIN wgos.app_users u ON u.auth_user_id=r.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
  WHERE e.message_id=${messageId}::uuid AND e.thread_id=${threadId}::uuid
  AND e.response_mode='AI_DRAFT' AND e.decided_by=${actorId} AND e.decided_at IS NOT NULL AND length(trim(r.approval_ref))>0
  AND t.external_thread_ref IS NULL AND original.external_message_ref IS NULL AND original.metadata->>'source'='PUBLIC_WEB_INQUIRY'
  AND jsonb_typeof(original.metadata#>'{inquiryContact,email}')='string'
  AND lower(original.sender_ref)=lower(original.metadata#>>'{inquiryContact,email}')
  AND NOT EXISTS(SELECT 1 FROM wgos.communication_messages other WHERE other.thread_id=t.id AND other.id<>original.id)
  AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=u.auth_user_id AND m.active AND m.membership_role='BRAND_ADMIN'))
  AND (e.brand_id<>'charmin' OR x.sender_email IS NULL OR x.sender_email='' OR lower(x.sender_email)='booking@charmingreene.com')
  AND (x.reply_to_email IS NULL OR x.reply_to_email='' OR lower(x.reply_to_email)=CASE WHEN e.brand_id='charmin' THEN 'booking@charmingreene.com' ELSE lower(x.sender_email) END)
 ), valid AS (
  SELECT *,${body}::text AS body FROM context
  WHERE length(recipient)<=254 AND recipient ~ '^[a-z0-9.!#$%&''*+/=?^_{|}~-]+@[a-z0-9-]+([.][a-z0-9-]+)+$'
  AND length(from_address)<=254 AND from_address ~ '^[a-z0-9.!#$%&''*+/=?^_{|}~-]+@[a-z0-9-]+([.][a-z0-9-]+)+$'
  AND length(from_name) BETWEEN 1 AND 120 AND from_name !~ '[[:cntrl:]]'
  AND length(subject) BETWEEN 1 AND 240 AND subject !~ '[[:cntrl:]]'
 ), snapshot AS (
  SELECT *,encode(sha256(convert_to(jsonb_build_array('OWNER_RESPONSE_V1',message_id,thread_id,brand_id,actor_id,approval_ref,recipient,from_address,from_name,subject,body,evidence_hash)::text,'UTF8')),'hex') AS review_hash
  FROM valid
 ), inserted AS (
  INSERT INTO wgos.owner_response_approvals(message_id,thread_id,brand_id,actor_id,route_approval_ref,recipient,from_address,from_name,subject,body,evidence_hash,review_hash)
  SELECT message_id,thread_id,brand_id,actor_id,approval_ref,recipient,from_address,from_name,subject,body,evidence_hash,review_hash FROM snapshot
  WHERE ${action}='APPROVE' AND review_hash=${expectedHash}::text
  ON CONFLICT(message_id) DO NOTHING RETURNING id,message_id,review_hash
 )
 SELECT s.message_id,s.thread_id,s.brand_id,s.recipient,s.from_address,s.from_name,s.subject,s.body,s.review_hash,
  coalesce(i.id,a.id) AS approval_id
 FROM snapshot s LEFT JOIN inserted i ON i.message_id=s.message_id AND i.review_hash=s.review_hash
 LEFT JOIN wgos.owner_response_approvals a ON a.message_id=s.message_id AND a.actor_id=s.actor_id AND a.review_hash=s.review_hash
 WHERE (${action}='PREVIEW' AND NOT EXISTS(SELECT 1 FROM wgos.owner_response_approvals prior WHERE prior.message_id=s.message_id AND prior.review_hash<>s.review_hash))
 OR (${action}='APPROVE' AND s.review_hash=${expectedHash}::text AND coalesce(i.id,a.id) IS NOT NULL)`;
 if(!Array.isArray(rows)||rows.length!==1)return null;
 const r=rows[0];
 if(r?.message_id!==messageId||r.thread_id!==threadId||r.body!==body||!hash(r.review_hash)||typeof r.recipient!=="string"||typeof r.from_address!=="string"||typeof r.from_name!=="string"||typeof r.subject!=="string"||typeof r.brand_id!=="string"||(action==="APPROVE"&&(!uuid(r.approval_id)||r.review_hash!==expectedHash)))return null;
 return {messageId,threadId,brandId:r.brand_id,to:r.recipient,fromAddress:r.from_address,fromName:r.from_name,subject:r.subject,body:r.body,reviewHash:r.review_hash,approvalId:r.approval_id??null,externalExecution:false,providerVerified:false};
}
