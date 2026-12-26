// G08 advisory opportunity screening; trusted server evidence only, never execution authorization.
export function reviewEvolutionOpportunity(scopeId,policy,x){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const money=v=>typeof v==="string"&&v.length<=24&&/^(0|[1-9][0-9]*)$/.test(v);
 const domains=["COMMERCIAL","OPERATIONS","MANUFACTURING","FINANCE","TECHNOLOGY","SECURITY","EDUCATION","GOVERNANCE"];
 const protectedFields=["money","contracts","permissions","credentials","destructiveData","productionSecurity","personnel","legal","investment"];
 if(!id(scopeId)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!Number.isInteger(policy.maxPaybackMonths)||policy.maxPaybackMonths<1||policy.maxPaybackMonths>120)throw Error("INVALID_POLICY");
 if(!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||!id(x.opportunityId)||!id(x.revision)||!domains.includes(x.domain)||!["OBSERVE","SANDBOX_PROPOSAL","BUSINESS_CHANGE","PROTECTED_CHANGE"].includes(x.requestedMode)||x.currency!=="USD")throw Error("INVALID_OPPORTUNITY");
 const fields=["annualIncrementalContributionCents","annualAvoidableCashCostCents","annualRecurringCostCents","annualOverlapCents","annualDownsideBenefitCents","annualDownsideCostCents","oneTimeCostCents"];
 if(!fields.every(k=>money(x[k]))||!Number.isSafeInteger(x.annualMinutesSaved)||x.annualMinutesSaved<0||!x.impact||!protectedFields.every(k=>typeof x.impact[k]==="boolean"))throw Error("INVALID_ECONOMICS_OR_IMPACT");
 const n=k=>BigInt(x[k]),reasons=[];
 const benefit=n("annualIncrementalContributionCents")+n("annualAvoidableCashCostCents")-n("annualOverlapCents")-n("annualRecurringCostCents");
 const downside=n("annualDownsideBenefitCents")-n("annualDownsideCostCents");
 const cost=n("oneTimeCostCents");
 const payback=benefit>0n?(cost*12n+benefit-1n)/benefit:null;
 if(!id(x.baselineEvidenceRef)||!id(x.estimateEvidenceRef)||x.baselineReconciled!==true||x.overlapReviewed!==true||x.cashSavingsVerifiedAsAvoidable!==true||x.downsideReviewed!==true||x.impactReviewed!==true)reasons.push("EVIDENCE_REQUIRED");
 if(x.protectedCapitalExposure!==false)reasons.push("PROTECTED_CAPITAL_HOLD");
 const protectedImpact=protectedFields.some(k=>x.impact[k]);
 const mode=protectedImpact||x.requestedMode==="PROTECTED_CHANGE"?"PROTECTED_CHANGE":x.requestedMode;
 if(mode!=="OBSERVE"&&(x.isolatedTestPassed!==true||!id(x.testEvidenceRef)||x.rollbackReviewed!==true||x.securityReviewed!==true||x.acceptanceCriteriaDefined!==true||x.ownerIdentified!==true))reasons.push("VALIDATION_REQUIRED");
 if(benefit<=0n||downside<0n||payback===null||payback>BigInt(policy.maxPaybackMonths))reasons.push("ECONOMIC_REVIEW_REQUIRED");
 const status=reasons.length?"HOLD":mode==="OBSERVE"?"OBSERVATION_REVIEW":mode==="SANDBOX_PROPOSAL"?"SANDBOX_PROPOSAL_REVIEW":mode==="PROTECTED_CHANGE"?"EXPLICIT_AUTHORIZATION_REQUIRED":"OWNER_AUTHORIZATION_REQUIRED";
 return {opportunityId:x.opportunityId,revision:x.revision,mode,status,reasons,estimatedAnnualNetBenefitCents:String(benefit),estimatedDownsideNetBenefitCents:String(downside),estimatedPaybackMonths:payback===null?null:String(payback),annualMinutesSaved:x.annualMinutesSaved,actualBenefitCents:null,executionAuthorized:false,productionChangeAuthorized:false,externalExecution:false};
}
