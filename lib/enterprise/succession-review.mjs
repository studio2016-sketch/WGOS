// G07.5 generic succession evidence review; no appointment or voting authority.
export function reviewSuccession(scopeId,policy,seat,request,asOf){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!id(scopeId)||!date(asOf)||!policy||policy.scopeId!==scopeId||policy.approved!==true||!id(policy.version)||!Array.isArray(policy.seats)||policy.seats.length<1||policy.seats.length>100)throw Error("INVALID_POLICY");
 const ids=new Set();let total=0;
 for(const s of policy.seats){if(!s||!id(s.seatId)||ids.has(s.seatId)||!id(s.roleId)||!["DESIGNATION","ELECTION"].includes(s.method)||!Number.isInteger(s.weightBps)||s.weightBps<=0||s.weightBps>10000)throw Error("INVALID_SEAT_POLICY");ids.add(s.seatId);total+=s.weightBps;}
 if(total!==10000)throw Error("INVALID_WEIGHT_TOTAL");
 const s=policy.seats.find(p=>p.seatId===seat?.seatId);
 if(!s||seat.scopeId!==scopeId||seat.policyVersion!==policy.version||!id(seat.revision)||!["ACTIVE","VACANT","INCAPACITY_REVIEW"].includes(seat.status)||!(seat.incumbentRef===null||id(seat.incumbentRef))||(seat.status==="ACTIVE"&&!id(seat.incumbentRef)))throw Error("INVALID_SEAT_RECORD");
 if(!request||request.scopeId!==scopeId||request.policyVersion!==policy.version||request.seatId!==s.seatId||request.seatRevision!==seat.revision||!id(request.revision)||!id(request.candidateRef)||request.candidateRef===seat.incumbentRef||request.method!==s.method)throw Error("INVALID_SUCCESSION_REQUEST");
 const reasons=[];
 if(request.triggerVerified!==true||!id(request.triggerEvidenceRef)||request.transitionAuthorityReviewed!==true||request.conflictsReviewed!==true||request.candidateConsentVerified!==true||request.noConcurrentSeatVerified!==true)reasons.push("TRANSITION_EVIDENCE_REQUIRED");
 const q=request.qualification;
 if(!q||q.scopeId!==scopeId||q.policyVersion!==policy.version||q.candidateRef!==request.candidateRef||q.roleId!==s.roleId||q.status!=="HUMAN_NOMINATION_REVIEW"||!id(q.evidenceRef)||!date(q.validThrough)||q.validThrough<asOf||q.revocationChecked!==true)reasons.push("QUALIFICATION_REQUIRED");
 const a=request.selection;
 if(!a||a.revision!==request.revision||a.candidateRef!==request.candidateRef||a.seatId!==s.seatId||!id(a.evidenceRef)||a.verified!==true||(s.method==="DESIGNATION"?(a.designatorAuthorityVerified!==true||a.latestDesignationVerified!==true):(a.electorateVerified!==true||a.resultCertified!==true||a.challengeResolved!==true)))reasons.push("SELECTION_EVIDENCE_REQUIRED");
 for(const role of ["LEGAL","FINANCIAL"]){const v=request.advice?.[role];if(!v||v.revision!==request.revision||v.independent!==true||v.collectivelyProvided!==true||v.reviewComplete!==true||v.unresolvedMaterialObjection!==false||!id(v.evidenceRef))reasons.push(role+"_CONSULTATION_REQUIRED");}
 return {seatId:s.seatId,roleId:s.roleId,requestRevision:request.revision,status:reasons.length?"HOLD":"FORMAL_SUCCESSION_REVIEW",reasons,constitutionalWeightBps:s.weightBps,appointmentGranted:false,votingAuthorityGranted:false,weightRedistributed:false,externalExecution:false};
}
