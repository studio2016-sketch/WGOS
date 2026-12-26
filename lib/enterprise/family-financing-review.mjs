// G07.2 generic private financing screening. Trusted server inputs only; no credit decision or funds movement.
export function reviewFamilyFinancing(scopeId,policy,x){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const money=v=>typeof v==="string"&&v.length<=24&&/^(0|[1-9][0-9]*)$/.test(v);
 const bps=v=>Number.isInteger(v)&&v>=0&&v<=10000;
 if(!id(scopeId)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!bps(policy.maxBorrowerExposureBps)||policy.maxBorrowerExposureBps===0||!Number.isInteger(policy.minStressCoverageBps)||policy.minStressCoverageBps<10000||policy.minStressCoverageBps>100000||!money(policy.minimumLiquidityCents)||!policy.maxCombinedLtvByPurpose||!["RESIDENTIAL","ENTERPRISE","ASSET","EDUCATION","ESTATE"].every(k=>Object.hasOwn(policy.maxCombinedLtvByPurpose,k)&&bps(policy.maxCombinedLtvByPurpose[k])))throw Error("INVALID_POLICY");
 if(!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||!id(x.requestId)||!id(x.revision)||!id(x.borrowerRef)||x.currency!=="USD"||!["RESIDENTIAL","ENTERPRISE","ASSET","EDUCATION","ESTATE"].includes(x.purpose))throw Error("INVALID_REQUEST");
 const fields=["principalCents","eligiblePoolEquityCents","unrestrictedCashCents","committedCashCents","existingBorrowerExposureCents","annualDebtServiceCents","stressedAnnualAvailableCashCents","collateralValueCents","seniorLiensCents"];
 if(!fields.every(k=>money(x[k]))||BigInt(x.principalCents)===0n||BigInt(x.annualDebtServiceCents)===0n||BigInt(x.eligiblePoolEquityCents)===0n||!bps(x.maxCombinedLtvBps))throw Error("INVALID_AMOUNTS");
 const n=k=>BigInt(x[k]),reasons=[];
 if(x.fundingClass!=="DESIGNATED_LENDING_CAPITAL"||x.protectedCapitalExposure!==false||x.crossCollateralExposure!==false)reasons.push("FUNDING_PROHIBITED");
 if(!id(x.evidenceRef)||x.poolReconciled!==true||x.borrowerGroupExposureVerified!==true||x.repaymentScheduleReviewed!==true||x.stressReviewed!==true||x.costAndTermsReviewed!==true)reasons.push("FINANCIAL_EVIDENCE_REQUIRED");
 if(x.lendingAuthorityReviewed!==true||x.taxTermsReviewed!==true||x.conflictsReviewed!==true||x.independentUnderwriting!==true)reasons.push("PROFESSIONAL_REVIEW_REQUIRED");
 if(n("unrestrictedCashCents")>n("eligiblePoolEquityCents"))reasons.push("POOL_BALANCE_REVIEW_REQUIRED");
 const liquidity=n("unrestrictedCashCents")-n("committedCashCents")-n("principalCents");
 if(liquidity<BigInt(policy.minimumLiquidityCents))reasons.push("LIQUIDITY_FLOOR");
 const exposure=n("existingBorrowerExposureCents")+n("principalCents");
 if(exposure*10000n>n("eligiblePoolEquityCents")*BigInt(policy.maxBorrowerExposureBps))reasons.push("BORROWER_CONCENTRATION");
 if(n("stressedAnnualAvailableCashCents")*10000n<n("annualDebtServiceCents")*BigInt(policy.minStressCoverageBps))reasons.push("STRESSED_REPAYMENT_CAPACITY");
 if(x.secured===true){if(x.collateralVerified!==true||x.lienPriorityReviewed!==true||n("collateralValueCents")===0n|| (n("principalCents")+n("seniorLiensCents"))*10000n>n("collateralValueCents")*BigInt(Math.min(x.maxCombinedLtvBps,policy.maxCombinedLtvByPurpose[x.purpose])))reasons.push("COLLATERAL_REVIEW_REQUIRED");}
 else if(x.secured!==false||x.unsecuredExceptionReviewed!==true)reasons.push("UNSECURED_REVIEW_REQUIRED");
 return {requestId:x.requestId,revision:x.revision,status:reasons.length?"HOLD":"GOVERNANCE_REVIEW_REQUIRED",reasons,postFundingLiquidityCents:String(liquidity),borrowerExposureBps:String(exposure*10000n/n("eligiblePoolEquityCents")),stressCoverageBps:String(n("stressedAnnualAvailableCashCents")*10000n/n("annualDebtServiceCents")),loanApproved:false,externalExecution:false,consolidatedProfitCents:null};
}
