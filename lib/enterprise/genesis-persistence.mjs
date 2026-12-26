import {reviewExecutivePacket} from "./executive-packet.mjs";
import {reviewEvolutionQueue} from "./evolution-queue.mjs";

// Server-only caller contract: SQL, session identity and SHA-256 are trusted dependencies.
export async function reviewPersistedGenesis({sql,getOwner,sha256},request,now){
 const denied=()=>({status:"UNAVAILABLE",executionAuthorized:false,externalExecution:false});
 const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
 const iso=v=>new Date(v).toISOString();
 const window=r=>({active:r.active,validFrom:iso(r.valid_from),validThrough:iso(r.valid_through)});
 try{
 const owner=await getOwner();
 if(!owner?.actorId)return denied();
 let policyRow,evidenceRow,grantRow;
 const deps={
 getIdentity:async()=>({actorId:owner.actorId,active:true}),
 getGrant:async(actor,scope,op)=>{
 const r=one(await sql`SELECT g.* FROM wgos.genesis_grants g JOIN wgos.genesis_scopes s USING(scope_id) JOIN wgos.app_users u ON u.auth_user_id=g.actor_id WHERE g.actor_id=${actor} AND g.scope_id=${scope} AND g.operation=${op} AND g.permission='ADVISORY_REVIEW' AND s.active AND u.active AND u.role='OWNER'`);
 if(!r)return null;grantRow=r;
 return {...window(r),actorId:r.actor_id,scopeId:r.scope_id,operation:r.operation,permission:r.permission,revision:r.revision};
 },
 getPolicy:async(scope,op)=>{
 const r=one(await sql`SELECT p.*,s.scope_class FROM wgos.genesis_policies p JOIN wgos.genesis_scopes s USING(scope_id) WHERE p.scope_id=${scope} AND p.operation=${op} AND p.active AND s.active`);
 if(!r||sha256(r.configuration_text)!==r.digest)return null;
 const configuration=JSON.parse(r.configuration_text);
 if(configuration.scopeClass!==r.scope_class||r.scope_class==='CHARITABLE')return null;
 policyRow=r;
 return {...window(r),scopeId:r.scope_id,operation:r.operation,version:r.version,digest:r.digest,approved:r.approved,configuration};
 },
 getEvidence:async(scope,op,record,revision)=>{
 const r=one(await sql`SELECT e.* FROM wgos.genesis_evidence e JOIN wgos.app_users u ON u.auth_user_id=e.reviewer_id JOIN wgos.genesis_grants g ON g.actor_id=e.reviewer_id AND g.scope_id=e.scope_id AND g.operation=e.operation AND g.permission='EVIDENCE_REVIEW' WHERE e.scope_id=${scope} AND e.operation=${op} AND e.record_ref=${record} AND e.revision=${revision} AND u.active AND g.active AND g.valid_from<=now() AND g.valid_through>now()`);
 if(!r||sha256(r.payload_text)!==r.digest)return null;evidenceRow=r;
 return {...window(r),scopeId:r.scope_id,operation:r.operation,recordRef:r.record_ref,revision:r.revision,policyVersion:r.policy_version,policyDigest:r.policy_digest,digest:r.digest,revoked:r.revoked,reviewerRef:r.reviewer_id,payload:JSON.parse(r.payload_text)};
 },
 verifyEvidence:async({policy,evidence})=>!!policyRow&&!!evidenceRow&&sha256(policyRow.configuration_text)===policy.digest&&sha256(evidenceRow.payload_text)===evidence.digest
 };
 const result=await (request?.operation==="EVOLUTION"?reviewEvolutionQueue:reviewExecutivePacket)(deps,request,now);
 if(result.status!=="ADVISORY_REVIEW_COMPLETE"||!grantRow||!policyRow||!evidenceRow)return denied();
 // Recheck the exact reviewed versions and current authorization in the audit insert statement.
 const audit=one(await sql`INSERT INTO wgos.genesis_review_audit(actor_id,scope_id,operation,record_ref,revision,policy_version,evidence_digest,outcome)
 SELECT g.actor_id,e.scope_id,e.operation,e.record_ref,e.revision,e.policy_version,e.digest,'ADVISORY_REVIEW_COMPLETE'
 FROM wgos.genesis_evidence e JOIN wgos.genesis_policies p ON (p.scope_id,p.operation,p.version,p.digest)=(e.scope_id,e.operation,e.policy_version,e.policy_digest)
 JOIN wgos.genesis_scopes s ON s.scope_id=e.scope_id
 JOIN wgos.genesis_grants g ON g.scope_id=e.scope_id AND g.operation=e.operation AND g.permission='ADVISORY_REVIEW'
 JOIN wgos.app_users u ON u.auth_user_id=g.actor_id
 JOIN wgos.genesis_grants v ON v.actor_id=e.reviewer_id AND v.scope_id=e.scope_id AND v.operation=e.operation AND v.permission='EVIDENCE_REVIEW'
 JOIN wgos.app_users reviewer ON reviewer.auth_user_id=e.reviewer_id
 WHERE g.actor_id=${owner.actorId} AND g.revision=${grantRow.revision} AND e.scope_id=${request.scopeId} AND e.operation=${request.operation} AND e.record_ref=${request.recordRef} AND e.revision=${request.revision}
 AND e.digest=${evidenceRow.digest} AND e.payload_text=${evidenceRow.payload_text} AND e.reviewer_id=${evidenceRow.reviewer_id} AND e.reviewer_id<>g.actor_id
 AND p.version=${policyRow.version} AND p.digest=${policyRow.digest} AND p.configuration_text=${policyRow.configuration_text} AND s.scope_class=${policyRow.scope_class}
 AND s.active AND u.active AND u.role='OWNER' AND reviewer.active AND g.active AND v.active AND p.active AND p.approved AND e.active AND NOT e.revoked
 AND g.valid_from<=now() AND g.valid_through>now() AND v.valid_from<=now() AND v.valid_through>now() AND p.valid_from<=now() AND p.valid_through>now() AND e.valid_from<=now() AND e.valid_through>now()
 RETURNING id`);
 if(!audit)return denied();
 return {...result,auditRef:String(audit.id)};
 }catch{return denied();}
}
