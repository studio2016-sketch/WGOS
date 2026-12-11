// Scenario-based launch screening, not an investment or spending authorization.
const uint=n=>Number.isSafeInteger(n)&&n>=0;
export function reviewVenture(x,brand) {
 if (!brand || x.brandId!==brand) throw Error("BRAND_SCOPE_REQUIRED");
 if (!uint(x.capitalCents)||x.capitalCents===0||!uint(x.availableCapitalCents)||!uint(x.reserveCents)||!uint(x.capCents)||!Array.isArray(x.annualCashCents)||x.annualCashCents.length<10||!x.annualCashCents.every(Number.isSafeInteger)||!Array.isArray(x.downsideAnnualCashCents)||x.downsideAnnualCashCents.length!==x.annualCashCents.length||!x.downsideAnnualCashCents.every(Number.isSafeInteger)) throw Error("INVALID_VENTURE_INPUT");
 const reasons=[];
 if(x.capitalClass!=="COMMERCIAL") reasons.push("RESTRICTED_OR_UNKNOWN_CAPITAL");
 if(x.capitalCents>Math.min(x.capCents,700000000)) reasons.push("CAP_EXCEEDED");
 if(x.availableCapitalCents-x.reserveCents<x.capitalCents) reasons.push("INSUFFICIENT_UNRESTRICTED_CAPITAL");
 if(x.demandVerified!==true||x.financialsReconciled!==true||typeof x.evidenceRef!=="string"||!x.evidenceRef.trim()) reasons.push("EVIDENCE_INCOMPLETE");
 if(x.dueDiligenceApproved!==true) reasons.push("DUE_DILIGENCE_REQUIRED");
 let cumulative=-x.capitalCents, recovery=null;
 for(let i=0;i<7;i++){ cumulative+=x.annualCashCents[i]; if(!Number.isSafeInteger(cumulative))throw Error("OVERFLOW"); if(cumulative>=0&&recovery===null)recovery=i+1; }
 if(recovery===null||cumulative<0) reasons.push("SEVEN_YEAR_RECOVERY_FAILED");
 if(x.annualCashCents.slice(7).some(n=>n<Math.ceil(x.capitalCents/10))) reasons.push("POST_RECOVERY_RETURN_FAILED");
 let downside=-x.capitalCents; for(const n of x.downsideAnnualCashCents){downside+=n;if(!Number.isSafeInteger(downside))throw Error("OVERFLOW");}
 if(downside<0) reasons.push("DOWNSIDE_CAPITAL_LOSS");
 return {recoveryYear:recovery,sevenYearNetCashCents:cumulative,downsideNetCashCents:downside,reasons,status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",externalExecution:false};
}
