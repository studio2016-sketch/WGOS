// Advisory policy only. No authorization, I/O, or transaction execution.
export const missionPolicy=Object.freeze({...{"version":"G01.1","mode":"advisory_only","objectives":["external_revenue","verified_profit","cash_preservation","founder_independence","retained_ownership","continuous_improvement"],"rules":{"propertyMaxDebtBps":5000,"businessMaxDebtBps":2500,"normalLifestyleMaxDebtBps":0,"protectedSavingsExposureCents":0,"minimumRecoveryYears":7,"minimumPostRecoveryReturnBps":1000,"enhancedRecoveryBps":12000},"privateTargets":"AUTHORIZED_PRIVATE_CONFIGURATION_ONLY"},rules:Object.freeze({"propertyMaxDebtBps":5000,"businessMaxDebtBps":2500,"normalLifestyleMaxDebtBps":0,"protectedSavingsExposureCents":0,"minimumRecoveryYears":7,"minimumPostRecoveryReturnBps":1000,"enhancedRecoveryBps":12000}),objectives:Object.freeze(["external_revenue","verified_profit","cash_preservation","founder_independence","retained_ownership","continuous_improvement"])});
export function assessMissionCandidate(input,policy=missionPolicy){
 const reasons=[];
 if(!input||typeof input!=="object"||Array.isArray(input))return {status:"HOLD",reasons:["INVALID_INPUT"],externalExecution:false};
 const uint=n=>Number.isSafeInteger(n)&&n>=0;
 const {capitalClass,assetClass,capitalCents,availableCents,reserveCents,protectedExposureCents,debtBps}=input;
 if(!["INVESTMENT","BUSINESSES"].includes(capitalClass))reasons.push("RESTRICTED_CAPITAL");
 if(!["PROPERTY","BUSINESS"].includes(assetClass))reasons.push("UNSUPPORTED_ASSET_CLASS");
 if(![capitalCents,availableCents,reserveCents,protectedExposureCents,debtBps].every(uint)||capitalCents===0)reasons.push("INVALID_FINANCIAL_INPUT");
 else{
 if(availableCents-reserveCents<capitalCents)reasons.push("RESERVE_BREACH");
 if(protectedExposureCents!==0)reasons.push("PROTECTED_SAVINGS_EXPOSURE");
 const key=assetClass==="PROPERTY"?"propertyMaxDebtBps":"businessMaxDebtBps";
 const limit=policy?.rules?.[key];
 if(!uint(limit)||limit>missionPolicy.rules[key])reasons.push("INVALID_OR_WEAKENED_POLICY");
 if(debtBps>missionPolicy.rules[key]||(uint(limit)&&debtBps>limit))reasons.push("LEVERAGE_LIMIT");
 }
 if(input.ventureStatus!=="EXECUTIVE_REVIEW"||input.independentQualification!==true)reasons.push("INDEPENDENT_QUALIFICATION_REQUIRED");
 if(input.taxPlanReviewed!==true)reasons.push("PRE_CLOSING_TAX_REVIEW_REQUIRED");
 if(input.stressLiquidityVerified!==true)reasons.push("STRESS_LIQUIDITY_REQUIRED");
 if(input.executionCapacityVerified!==true)reasons.push("EXECUTION_CAPACITY_REQUIRED");
 if(typeof input.evidenceRef!=="string"||!input.evidenceRef.trim())reasons.push("EVIDENCE_REQUIRED");
 return {status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",reasons,externalExecution:false};
}
