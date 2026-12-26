// G07.4 advisory endowment distribution screening. Trusted server records only.
export function reviewEndowment(scopeId,policy,x){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const money=v=>typeof v==="string"&&v.length<=24&&/^(0|[1-9][0-9]*)$/.test(v);
 const bps=v=>Number.isInteger(v)&&v>=0&&v<=10000;
 if(!id(scopeId)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!bps(policy.payoutBps)||policy.payoutBps===0||!Number.isInteger(policy.historyQuarters)||policy.historyQuarters<4||policy.historyQuarters>40||!Number.isInteger(policy.reserveMonths)||policy.reserveMonths<12||policy.reserveMonths>60)throw Error("INVALID_POLICY");
 if(!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||!id(x.fundRef)||!id(x.revision)||x.currency!=="USD"||!["PRIVATE","CHARITABLE"].includes(x.fundClass))throw Error("INVALID_SCOPE");
 const fields=["currentEligibleEquityCents","liquidAssetsCents","committedCashCents","annualEssentialCostCents","annualOtherCostCents","verifiedExternalSupportCents","requestedDistributionCents","priorPaidDistributionCents","priorCommittedDistributionCents","stressedLiquidAssetsCents","realCapitalFloorCents","stressedEquityBeforeDistributionCents"];
 if(!fields.every(k=>money(x[k]))||!Array.isArray(x.quarterlyEquityCents)||x.quarterlyEquityCents.length!==policy.historyQuarters||!x.quarterlyEquityCents.every(money))throw Error("INVALID_AMOUNTS");
 const n=k=>BigInt(x[k]),min=(...a)=>a.reduce((m,v)=>v<m?v:m),max0=v=>v>0n?v:0n;
 const reasons=[];
 if(!id(x.evidenceRef)||x.valuationsReconciled!==true||x.historyConsecutiveVerified!==true||x.budgetReconciled!==true||x.supportVerified!==true||x.stressReviewed!==true||x.realFloorReviewed!==true||x.commitmentsReconciled!==true||x.periodLedgerReconciled!==true||!id(x.periodRef))reasons.push("EVIDENCE_REQUIRED");
 if(x.protectedSavingsExposure!==false||x.restrictedAssetsExcluded!==true||x.fundSeparationReviewed!==true||x.duplicateFundingExcluded!==true||x.fundPurposeReviewed!==true)reasons.push("FUND_BOUNDARY_REQUIRED");
 if(x.liquidAssetsCents&& (n("liquidAssetsCents")>n("currentEligibleEquityCents")||n("stressedLiquidAssetsCents")>n("stressedEquityBeforeDistributionCents")))reasons.push("INCONSISTENT_LIQUIDITY");
 const avg=x.quarterlyEquityCents.reduce((s,v)=>s+BigInt(v),0n)/BigInt(policy.historyQuarters);
 const payout=min(avg,n("currentEligibleEquityCents"))*BigInt(policy.payoutBps)/10000n;
 const reserve=(n("annualEssentialCostCents")*BigInt(policy.reserveMonths)+11n)/12n;
 const cashHeadroom=max0(min(n("liquidAssetsCents"),n("stressedLiquidAssetsCents"))-n("committedCashCents")-reserve);
 const realHeadroom=max0(min(n("currentEligibleEquityCents"),n("stressedEquityBeforeDistributionCents"))-n("realCapitalFloorCents"));
 const need=max0(n("annualEssentialCostCents")+n("annualOtherCostCents")-n("verifiedExternalSupportCents"));
 const prior=n("priorPaidDistributionCents")+n("priorCommittedDistributionCents");
 const remainingPayout=max0(payout-prior);
 const remainingNeed=max0(need-prior);
 // Current balances reflect paid amounts; commitments include unpaid prior distributions.
 if(n("priorCommittedDistributionCents")>n("committedCashCents"))reasons.push("COMMITMENT_LEDGER_MISMATCH");
 if(prior>payout)reasons.push("ANNUAL_PAYOUT_ALREADY_EXCEEDED");
 const ceiling=min(remainingPayout,cashHeadroom,max0(realHeadroom-n("priorCommittedDistributionCents")),remainingNeed);
 if(n("requestedDistributionCents")>ceiling)reasons.push("DISTRIBUTION_EXCEEDS_CEILING");
 if(min(n("liquidAssetsCents"),n("stressedLiquidAssetsCents"))-n("committedCashCents")<reserve)reasons.push("RESERVE_SHORTFALL");
 if(min(n("currentEligibleEquityCents"),n("stressedEquityBeforeDistributionCents"))<n("realCapitalFloorCents"))reasons.push("REAL_CAPITAL_SHORTFALL");
 return {fundRef:x.fundRef,revision:x.revision,status:reasons.length?"HOLD":"GOVERNANCE_REVIEW_REQUIRED",reasons,annualPolicyPayoutCents:String(payout),reserveTargetCents:String(reserve),unfundedAnnualNeedCents:String(need),modeledDistributionCeilingCents:String(ceiling),remainingAnnualPayoutCents:String(remainingPayout),fundingGapAtCeilingCents:String(remainingNeed-ceiling),distributionApproved:false,externalExecution:false,perpetuityGuaranteed:false};
}
