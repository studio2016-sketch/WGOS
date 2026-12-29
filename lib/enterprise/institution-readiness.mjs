// Generic institutional capability readiness; private approved role policy supplied by trusted server. Advisory only.
export function reviewInstitutionReadiness(scopeId,policy,records){
 const id=x=>typeof x==="string"&&x.length>0&&x.length<=256&&x.trim()===x;
 const dimensions=["governance","education","operations","sustainability","succession"];
 if(!id(scopeId)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!Array.isArray(policy.roleIds)||policy.roleIds.length<1||policy.roleIds.length>50||!policy.roleIds.every(id)||new Set(policy.roleIds).size!==policy.roleIds.length||!Array.isArray(records)||records.length>50)throw Error("INVALID_SCOPE_OR_POLICY");
 const byRole=new Map();
 for(const r of records){if(!r||r.scopeId!==scopeId||r.policyVersion!==policy.version||!policy.roleIds.includes(r.roleId)||byRole.has(r.roleId))throw Error("INVALID_OR_DUPLICATE_ROLE");byRole.set(r.roleId,r);}
 const roles=policy.roleIds.map(roleId=>{
 const r=byRole.get(roleId),gaps=[];
 if(!r)return {roleId,status:"HOLD",gaps:["ROLE_RECORD_MISSING"],verifiedDimensions:0};
 if(!id(r.accountableSeatRef)||r.assignmentVerified!==true)gaps.push("ACCOUNTABILITY_UNVERIFIED");
 let verifiedDimensions=0;
 for(const d of dimensions){const e=r.capabilities?.[d];if(e&&id(e.evidenceRef)&&e.independentReview===true&&e.current===true)verifiedDimensions++;else gaps.push(d.toUpperCase()+"_EVIDENCE_REQUIRED");}
 if(r.separateAuthorityReviewed!==true)gaps.push("AUTHORITY_BOUNDARY_REQUIRED");
 if(r.fundingSourceReviewed!==true||r.protectedCapitalExposure!==false)gaps.push("FUNDING_BOUNDARY_REQUIRED");
 return {roleId,status:gaps.length?"HOLD":"EXECUTIVE_REVIEW",gaps,verifiedDimensions};
 });
 return {scopeId,policyVersion:policy.version,roles,verifiedDimensions:roles.reduce((s,r)=>s+r.verifiedDimensions,0),expectedDimensions:roles.length*dimensions.length,status:roles.every(r=>r.status==="EXECUTIVE_REVIEW")?"EXECUTIVE_REVIEW":"HOLD",externalExecution:false,legalAuthorityGranted:false};
}
