// Deterministic review-only response preparation. No network, model, provider,
// attachment processing, raw email body or arbitrary customer instructions.
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const actorOk=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v===v.trim();
const artistBrands=new Set(["charmin","charminJermaine","jermaine"]);
export function validOwnerResponseRequest(threadId,input){
 return uuid(threadId)&&input!==null&&typeof input==="object"&&!Array.isArray(input)&&Object.keys(input).length===2&&uuid(input.messageId)&&["PERSONAL","AI_DRAFT"].includes(input.mode);
}
export function buildReviewDraft({brandId,brandName,inquirySource}={}){
 const name=typeof brandName==="string"&&brandName.length<=120&&/^[\p{L}\p{N}][\p{L}\p{N} .&'’(),\-]*$/u.test(brandName)&&brandName===brandName.trim()?brandName:"our team";
 const artist=artistBrands.has(brandId);
 const web=inquirySource==="PUBLIC_WEB_INQUIRY";
 const greeting=web?"Thank you for submitting your inquiry":"Thank you for reaching out";
 const request=artist
 ? "If any of these details have not already been provided, please share the event date, location, occasion, performance requirements, approximate audience size, budget range and any travel or lodging arrangements."
 : "If any of these details have not already been provided, please share the project scope, preferred dates, location, budget range and any important requirements.";
 return {body:"Hello,\n\n"+greeting+" to "+name+". We appreciate your interest and would be happy to review your request.\n\n"+request+"\n\nOur team will review the details before confirming availability, pricing or next steps.\n\nBest regards,\n"+(name==="our team"?"The team":name),
 reviewChecks:["Review the original inquiry and remove any unnecessary questions.","Confirm availability, scope and budget with the authorized business owner.","Verify the business sending identity and recipient before any approved delivery.","Do not promise a price, reservation, contract or date before authorization."],
 draftKind:"RULES_BASED",reviewRequired:true,externalExecution:false};
}
export async function prepareOwnerResponseDraft(sql,{threadId,messageId,actorId}={}){
 if(!uuid(threadId)||!uuid(messageId)||!actorOk(actorId))return null;
 // The decision and evidence lookup share one statement. An identical request
 // from the deciding owner may regenerate the same review draft without changing
 // the original decision timestamp. A different actor or mode cannot replace it.
 const rows=await sql`UPDATE wgos.owner_inbound_events e
 SET response_mode='AI_DRAFT',decided_by=${actorId},
 decided_at=CASE WHEN e.response_mode='UNDECIDED' THEN now() ELSE e.decided_at END
 FROM wgos.communication_threads t,wgos.communication_messages original,wgos.brands b
 WHERE e.message_id=${messageId}::uuid AND e.thread_id=${threadId}::uuid
 AND (e.response_mode='UNDECIDED' OR (e.response_mode='AI_DRAFT' AND e.decided_by=${actorId} AND e.decided_at IS NOT NULL))
 AND t.id=e.thread_id AND t.brand_id=e.brand_id AND t.status='OPEN'
 AND original.id=e.message_id AND original.thread_id=t.id AND original.direction='INBOUND'
 AND b.id=e.brand_id
 AND NOT EXISTS(SELECT 1 FROM wgos.communication_messages m WHERE m.thread_id=t.id AND (m.occurred_at,m.id)>(original.occurred_at,original.id))
 AND EXISTS(SELECT 1 FROM wgos.owner_inbound_routes r JOIN wgos.app_users u ON u.auth_user_id=r.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
 WHERE r.brand_id=e.brand_id AND r.actor_id=${actorId} AND r.active AND length(trim(r.approval_ref))>0
 AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=e.brand_id AND m.auth_user_id=u.auth_user_id AND m.active AND m.membership_role='BRAND_ADMIN')))
 RETURNING e.message_id,e.thread_id,e.brand_id,b.name AS brand_name,original.metadata->>'source' AS inquiry_source`;
 if(!Array.isArray(rows)||rows.length!==1||rows[0]?.message_id!==messageId||rows[0]?.thread_id!==threadId||typeof rows[0]?.brand_id!=="string"||!rows[0].brand_id)return null;
 const row=rows[0];
 return {messageId,threadId,...buildReviewDraft({brandId:row.brand_id,brandName:row.brand_name,inquirySource:row.inquiry_source})};
}
