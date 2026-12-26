// G09.2 advisory-only authority boundary. Dependencies must be trusted server adapters; never expose this as a direct request handler.
export async function reviewThroughAuthority(deps,request,now){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const timestamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 const digest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false,executionAuthorized:false});
 const live=(r)=>r&&r.active===true&&timestamp(r.validFrom)&&timestamp(r.validThrough)&&r.validFrom<=now&&now<r.validThrough;
 const operations=["MISSION","REVENUE","PROFIT","ACQUISITION","TAX","MANUFACTURING","OWNERSHIP","GOVERNANCE","FINANCING","LEADERSHIP","ENDOWMENT","SUCCESSION","VAULT","RESILIENCE","INSTITUTION","EVOLUTION","ECONOMIC_PACKET","FAMILY_GOVERNANCE_PACKET","FAMILY_SUSTAINABILITY_PACKET"];
 if(!request||typeof request!=="object"||Array.isArray(request)||Object.keys(request).sort().join(",")!=="operation,recordRef,revision,scopeId"||![request.scopeId,request.recordRef,request.revision].every(id)||!operations.includes(request.operation)||!timestamp(now))return denied();
 if(!deps||!["getIdentity","getGrant","getPolicy","getEvidence","verifyEvidence","runReview"].every(k=>typeof deps[k]==="function"))return denied();
 const {scopeId,operation,recordRef,revision}=request;
 try{
 const actor=await deps.getIdentity();
 if(!actor||actor.active!==true||!id(actor.actorId))return denied();
 const grant=await deps.getGrant(actor.actorId,scopeId,operation);
 if(!live(grant)||grant.actorId!==actor.actorId||grant.scopeId!==scopeId||grant.operation!==operation||grant.permission!=="ADVISORY_REVIEW"||!id(grant.revision))return denied();
 const policy=await deps.getPolicy(scopeId,operation);
 if(!live(policy)||policy.approved!==true||policy.scopeId!==scopeId||policy.operation!==operation||!id(policy.version)||!digest(policy.digest))return denied();
 const evidence=await deps.getEvidence(scopeId,operation,recordRef,revision);
 if(!live(evidence)||evidence.scopeId!==scopeId||evidence.operation!==operation||evidence.recordRef!==recordRef||evidence.revision!==revision||evidence.policyVersion!==policy.version||evidence.policyDigest!==policy.digest||!digest(evidence.digest)||evidence.revoked!==false||!id(evidence.reviewerRef)||evidence.reviewerRef===actor.actorId||!evidence.payload||typeof evidence.payload!=="object"||Array.isArray(evidence.payload))return denied();
 if(await deps.verifyEvidence({policy,evidence})!==true)return denied();
 // Re-read authorization immediately before advisory dispatch; not a transactional execution grant.
 const latest=await deps.getGrant(actor.actorId,scopeId,operation);
 if(!live(latest)||latest.actorId!==actor.actorId||latest.scopeId!==scopeId||latest.operation!==operation||latest.permission!=="ADVISORY_REVIEW"||latest.revision!==grant.revision)return denied();
 const result=await deps.runReview({scopeId,operation,policy,evidence});
 if(!result||typeof result!=="object"||Array.isArray(result)||result.externalExecution!==false||result.executionAuthorized===true||result.productionChangeAuthorized===true||result.loanApproved===true||result.distributionApproved===true||result.appointmentGranted===true||result.votingAuthorityGranted===true||result.accessGranted===true||result.deletionAuthorized===true||result.binding===true||result.legalAuthorityGranted===true)return denied();
 return {status:"ADVISORY_REVIEW_COMPLETE",scopeId,operation,recordRef,revision,policyVersion:policy.version,evidenceDigest:evidence.digest,externalExecution:false,executionAuthorized:false,result};
 }catch{return denied();}
}
