// Generic governance screening. Policy and evidence MUST originate from authenticated private server records, never request payloads. Not legal authorization.
export function reviewGovernanceResolution(policy,resolution){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const bps=v=>Number.isInteger(v)&&v>=0&&v<=10000;
 if(!policy||!id(policy.scopeId)||!id(policy.version)||!Array.isArray(policy.seats)||policy.seats.length<1||policy.seats.length>100||!policy.thresholds||!resolution||resolution.scopeId!==policy.scopeId||resolution.policyVersion!==policy.version||!id(resolution.id)||!id(resolution.revision))throw Error("INVALID_GOVERNANCE_SCOPE");
 const seats=new Map();
 for(const s of policy.seats){if(!s||!id(s.id)||seats.has(s.id)||!bps(s.weightBps)||s.weightBps===0)throw Error("INVALID_SEAT");seats.set(s.id,s.weightBps);}
 if([...seats.values()].reduce((a,b)=>a+b,0)!==10000)throw Error("INVALID_VOTING_WEIGHT");
 if(!Object.hasOwn(policy.thresholds,resolution.kind)||!bps(policy.thresholds[resolution.kind])||policy.thresholds[resolution.kind]<=5000||!Array.isArray(resolution.ballots)||resolution.ballots.length>seats.size)throw Error("INVALID_RESOLUTION");
 let yes=0;const seen=new Set();
 for(const b of resolution.ballots){if(!b||!seats.has(b.seatId)||seen.has(b.seatId)||!["YES","NO","ABSTAIN","RECUSED"].includes(b.vote)||b.authenticated!==true||b.revision!==resolution.revision)throw Error("INVALID_BALLOT");seen.add(b.seatId);if(b.vote==="YES")yes+=seats.get(b.seatId);}
 const reasons=[];
 if(resolution.protectedCapitalExposure!==false)reasons.push("PROTECTED_CAPITAL_HOLD");
 if(resolution.conflictsReviewed!==true||resolution.quorumVerified!==true)reasons.push("GOVERNANCE_REVIEW_REQUIRED");
 for(const role of ["LEGAL","FINANCIAL"]){const a=resolution.advice?.[role];if(!a||a.revision!==resolution.revision||a.independent!==true||a.collectivelyProvided!==true||a.reviewComplete!==true||a.unresolvedMaterialObjection!==false||!id(a.evidenceRef))reasons.push(role+"_CONSULTATION_REQUIRED");}
 if(yes<policy.thresholds[resolution.kind])reasons.push("INSUFFICIENT_AFFIRMATIVE_WEIGHT");
 return {status:reasons.length?"HOLD":"ELIGIBLE_FOR_FORMAL_AUTHORIZATION",reasons,affirmativeBps:yes,requiredBps:policy.thresholds[resolution.kind],binding:false,externalExecution:false};
}
