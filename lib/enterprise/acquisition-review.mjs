import {reviewVenture} from "./venture-review.mjs";
import {assessMissionCandidate} from "./mission-policy.mjs";
// Advisory only. Cash schedules must exclude unverified tax benefits and synergies.
export function underwriteAcquisition(x,brandId){
 const uint=n=>Number.isSafeInteger(n)&&n>=0;
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 if(!x||!id(brandId)||x.brandId!==brandId)throw Error("BRAND_SCOPE_REQUIRED");
 if(x.currency!=="USD"||!["PROPERTY","BUSINESS"].includes(x.assetClass)||!["INVESTMENT","BUSINESSES"].includes(x.capitalClass)||!["purchaseCents","closingCents","transformationCents","workingCapitalCents","contingencyCents","availableCents","reserveCents","protectedExposureCents","debtBps"].every(k=>uint(x[k]))||x.purchaseCents===0||x.debtBps!==0)throw Error("INVALID_OR_LEVERAGED_ACQUISITION");
 if(!Array.isArray(x.annualCashCents)||x.annualCashCents.length!==10||!x.annualCashCents.every(Number.isSafeInteger)||!Array.isArray(x.downsideAnnualCashCents)||x.downsideAnnualCashCents.length!==10||!x.downsideAnnualCashCents.every(Number.isSafeInteger)||!Array.isArray(x.stressedMonthlyCashCents)||x.stressedMonthlyCashCents.length!==12||!x.stressedMonthlyCashCents.every(Number.isSafeInteger))throw Error("INVALID_CASH_SCHEDULE");
 const sum=a=>a.reduce((s,n)=>s+BigInt(n),0n);
 const other=sum([x.closingCents,x.transformationCents,x.workingCapitalCents,x.contingencyCents]);
 const allIn=other+BigInt(x.purchaseCents);
 let running=0n,low=0n;
 for(const n of x.stressedMonthlyCashCents){running+=BigInt(n);if(running<low)low=running;}
 const stressNeed=-low;
 const normal7=sum(x.annualCashCents.slice(0,7)),down7=sum(x.downsideAnnualCashCents.slice(0,7));
 const later=x.annualCashCents.slice(7).map(n=>BigInt(n)*10n);
 const min=a=>a.reduce((m,n)=>n<m?n:m);
 const cap=min([700000000n,normal7,down7,...later,BigInt(x.availableCents)-BigInt(x.reserveCents)-stressNeed]);
 const maxPurchase=cap>other?cap-other:0n;
 const enhancedCap=min([cap,normal7*100n/120n]);
 const enhancedPurchase=enhancedCap>other?enhancedCap-other:0n;
 const reasons=[];
 if(allIn>BigInt(Number.MAX_SAFE_INTEGER))throw Error("OVERFLOW");
 if(!id(x.evidenceRef)||x.financialsReconciled!==true||x.demandVerified!==true||x.dueDiligenceApproved!==true||x.independentCashScheduleReviewed!==true||x.stressScheduleReviewed!==true||x.executionCapacityVerified!==true||x.taxPlanReviewed!==true)reasons.push("EVIDENCE_OR_REVIEW_INCOMPLETE");
 if(x.protectedExposureCents!==0)reasons.push("PROTECTED_SAVINGS_EXPOSURE");
 if(allIn>cap)reasons.push("PRICE_EXCEEDS_QUALIFYING_CAP");
 // Reuse canonical venture and mission gates; no tax or synergy credit in these schedules.
 const venture=reviewVenture({brandId,capitalClass:"COMMERCIAL",capitalCents:Number(allIn),availableCapitalCents:x.availableCents,reserveCents:x.reserveCents,capCents:700000000,annualCashCents:x.annualCashCents,downsideAnnualCashCents:x.downsideAnnualCashCents,demandVerified:x.demandVerified,financialsReconciled:x.financialsReconciled,evidenceRef:x.evidenceRef,dueDiligenceApproved:x.dueDiligenceApproved},brandId);
 const mission=assessMissionCandidate({capitalClass:x.capitalClass,assetClass:x.assetClass,capitalCents:Number(allIn),availableCents:x.availableCents,reserveCents:x.reserveCents,protectedExposureCents:x.protectedExposureCents,debtBps:0,ventureStatus:venture.status,independentQualification:x.independentCashScheduleReviewed,taxPlanReviewed:x.taxPlanReviewed,stressLiquidityVerified:x.stressScheduleReviewed&&allIn+stressNeed+BigInt(x.reserveCents)<=BigInt(x.availableCents),executionCapacityVerified:x.executionCapacityVerified,evidenceRef:x.evidenceRef});
 reasons.push(...venture.reasons,...mission.reasons);
 return {brandId,status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",reasons:[...new Set(reasons)],allInCents:String(allIn),normalSevenYearCashCents:String(normal7),downsideSevenYearCashCents:String(down7),additionalStressLiquidityCents:String(stressNeed),maximumPurchaseCents:String(maxPurchase),enhancedMaximumPurchaseCents:String(enhancedPurchase),basis:"UNLEVERAGED_SCENARIO_NOT_VALUATION",taxBenefitCreditedCents:"0",synergyCreditedCents:"0",externalExecution:false};
}
