// Reject malformed or cross-brand event targets before any lifecycle action.
export async function verifyWorkflowTarget(sql,event){
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 if(!event||typeof event.brand_id!=="string"||!event.brand_id.trim()||!event.payload||typeof event.payload!=="object"||Array.isArray(event.payload))throw Error("WORKFLOW_SCOPE_REQUIRED");
 const p=event.payload,b=event.brand_id;
 let rows;
 if(event.topic==="PROPOSAL_ACCEPTED"||event.topic==="PAYMENT_CONFIRMED"){
 if(!uuid(p.proposal_id))throw Error("WORKFLOW_TARGET_REQUIRED");
 rows=await sql`SELECT id FROM wgos.proposals WHERE id=${p.proposal_id}::uuid AND brand_id=${b}`;
 }else if(event.topic==="AGREEMENT_SIGNED"){
 if(!uuid(p.agreement_id))throw Error("WORKFLOW_TARGET_REQUIRED");
 rows=await sql`SELECT a.id FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id WHERE a.id=${p.agreement_id}::uuid AND p.brand_id=${b}`;
 }else if(event.topic==="CLIENT_DECISION"&&p.entity_type==="task"&&p.decision==="APPROVED"){
 if(!uuid(p.entity_id))throw Error("WORKFLOW_TARGET_REQUIRED");
 rows=await sql`SELECT t.id FROM wgos.tasks t JOIN wgos.projects p ON p.id=t.project_id WHERE t.id=${p.entity_id}::uuid AND p.brand_id=${b}`;
 }else if(event.topic==="CLIENT_DECISION")return;
 else throw Error("WORKFLOW_TOPIC_REQUIRED");
 if(!Array.isArray(rows)||rows.length!==1)throw Error("WORKFLOW_TARGET_SCOPE_MISMATCH");
}
