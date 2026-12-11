// Pure review-only calculations; never writes inventory, orders, or payment records.
const uint = n => Number.isSafeInteger(n) && n >= 0;
export function reviewStock(x, brand) {
 if (!brand || x.brandId !== brand) throw Error("BRAND_SCOPE_REQUIRED");
 if (![x.onHand,x.reserved,x.inboundConfirmed,x.dailyDemand,x.leadDays,x.safetyUnits,x.unitCostCents].every(uint)) throw Error("INVALID_STOCK_INPUT");
 const target=x.dailyDemand*x.leadDays+x.safetyUnits;
 const available=x.onHand-x.reserved;
 const order=Math.max(0,target-available-x.inboundConfirmed);
 const cost=order*x.unitCostCents;
 if (![target,available,order,cost].every(Number.isSafeInteger)) throw Error("OVERFLOW");
 const ready=x.reconciled===true && typeof x.evidenceRef==="string" && x.evidenceRef.trim().length>0;
 return {available, shortage:Math.max(0,-available), target, suggestedUnits:ready?order:null, estimatedCostCents:ready?cost:null, status:ready?"REVIEW_REQUIRED":"RECONCILE_FIRST", externalExecution:false};
}
export function reviewProject(x, brand) {
 if (!brand || x.brandId!==brand) throw Error("BRAND_SCOPE_REQUIRED");
 if (!/^[A-Z]{3}$/.test(x.currency) || ![x.contractCents,x.incurredCents,x.remainingCommittedCents,x.remainingUncommittedCents].every(uint)) throw Error("INVALID_COST_INPUT");
 const cost=x.incurredCents+x.remainingCommittedCents+x.remainingUncommittedCents;
 if (!Number.isSafeInteger(cost)) throw Error("OVERFLOW");
 const ready=x.reconciled===true && x.nonOverlappingCosts===true && typeof x.evidenceRef==="string" && !!x.evidenceRef.trim();
 return {currency:x.currency,forecastCostCents:ready?cost:null,forecastContributionCents:ready?x.contractCents-cost:null,margin:ready&&x.contractCents>0?(x.contractCents-cost)/x.contractCents:null,status:ready?"REVIEW_REQUIRED":"RECONCILE_FIRST",externalExecution:false};
}
