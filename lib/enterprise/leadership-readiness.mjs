// G07.3: generic private-policy qualification review, not appointment or beneficiary determination.
export function reviewLeadershipReadiness(scopeId,policy,candidate,asOf){
 const id=x=>typeof x==="string"&&x.length>0&&x.length<=256&&x.trim()===x;
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 const validList=a=>Array.isArray(a)&&a.length>0&&a.length<=100&&a.every(id)&&new Set(a).size===a.length;
 if(!id(scopeId)||!date(asOf)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!validList(policy.commonCompetencies)||!Array.isArray(policy.roles)||!policy.roles.length||policy.roles.length>50||!policy.roles.every(r=>r&&id(r.roleId)&&validList(r.competencies))||new Set(policy.roles.map(r=>r.roleId)).size!==policy.roles.length)throw Error("INVALID_POLICY");
 if(!candidate||candidate.scopeId!==scopeId||candidate.policyVersion!==policy.version||!id(candidate.candidateRef)||!Array.isArray(candidate.assessments)||candidate.assessments.length>200)throw Error("INVALID_CANDIDATE_SCOPE");
 const role=policy.roles.find(r=>r.roleId===candidate.roleId);
 if(!role)throw Error("UNKNOWN_ROLE");
 const required=[...new Set([...policy.commonCompetencies,...role.competencies])];
 const byCompetency=new Map();
 for(const a of candidate.assessments){if(!a||a.scopeId!==scopeId||a.candidateRef!==candidate.candidateRef||a.policyVersion!==policy.version||!required.includes(a.competencyId)||byCompetency.has(a.competencyId))throw Error("INVALID_OR_DUPLICATE_ASSESSMENT");byCompetency.set(a.competencyId,a);}
 const gaps=[];
 if(candidate.eligibilityVerified!==true||!id(candidate.eligibilityEvidenceRef))gaps.push("ELIGIBILITY_REVIEW_REQUIRED");
 if(candidate.integrityReviewPassed!==true||!id(candidate.integrityEvidenceRef))gaps.push("INTEGRITY_REVIEW_REQUIRED");
 if(candidate.conflictsReviewed!==true||!id(candidate.conflictEvidenceRef))gaps.push("CONFLICT_REVIEW_REQUIRED");
 const competencies=required.map(competencyId=>{
 const a=byCompetency.get(competencyId);
 const verified=!!a&&a.outcome==="PASS"&&id(a.evidenceRef)&&id(a.assessorRef)&&a.assessorRef!==candidate.candidateRef&&a.independentReview===true&&date(a.assessedOn)&&date(a.validThrough)&&a.assessedOn<=asOf&&asOf<=a.validThrough;
 return {competencyId,verified};
 });
 if(competencies.some(c=>!c.verified))gaps.push("COMPETENCY_EVIDENCE_REQUIRED");
 return {candidateRef:candidate.candidateRef,roleId:role.roleId,policyVersion:policy.version,asOf,status:gaps.length?"HOLD":"HUMAN_NOMINATION_REVIEW",gaps,competencies,verifiedCompetencies:competencies.filter(c=>c.verified).length,requiredCompetencies:required.length,appointmentGranted:false,votingAuthorityGranted:false,beneficiaryRightsAffected:false,externalExecution:false};
}
