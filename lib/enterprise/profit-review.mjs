// G03 pure advisory calculations. Trusted server evidence only; no accounting certification or execution.
export function reviewProjectEconomics(brandId,rows){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const uint=v=>typeof v==="string"&&v.length<=30&&/^(0|[1-9][0-9]*)$/.test(v);
 if(!id(brandId)||!Array.isArray(rows)||rows.length>500)throw Error("INVALID_SCOPE_OR_BATCH");
 const seen=new Set();
 return rows.map(r=>{
 if(!r||!id(r.id)||r.brandId!==brandId||seen.has(r.id))throw Error("INVALID_OR_CROSS_BRAND_RECORD");
 seen.add(r.id);
 const reasons=[];
 const money=["externalCollectedCents","refundsCents","directPaidCents","allocatedOverheadPaidCents","plannedCashContributionCents"];
 if(r.currency!=="USD")reasons.push("UNSUPPORTED_CURRENCY");
 if(!money.every(k=>uint(r[k]))||!uint(r.laborMinutes)||!uint(r.equipmentMinutes))reasons.push("INVALID_OR_MISSING_AMOUNTS");
 if(!id(r.evidenceRef)||r.settlementReconciled!==true||r.costCoverageVerified!==true||r.externalRevenueVerified!==true||r.periodClosed!==true||r.duplicateCostsExcluded!==true)reasons.push("INCOMPLETE_EVIDENCE");
 if(reasons.length)return {id:r.id,status:"HOLD",reasons,cashContributionCents:null,accountingProfitCents:null,externalExecution:false};
 const net=BigInt(r.externalCollectedCents)-BigInt(r.refundsCents);
 if(net<0n)return {id:r.id,status:"HOLD",reasons:["REFUNDS_EXCEED_COLLECTIONS"],cashContributionCents:null,accountingProfitCents:null,externalExecution:false};
 const contribution=net-BigInt(r.directPaidCents)-BigInt(r.allocatedOverheadPaidCents);
 const plan=BigInt(r.plannedCashContributionCents);
 const perHour=m=>BigInt(m)>0n?String(contribution*60n/BigInt(m)):null;
 const alerts=[];
 if(contribution<0n)alerts.push("NEGATIVE_CASH_CONTRIBUTION");
 if(plan>0n&&contribution*100n<plan*90n)alerts.push("BELOW_PLAN_90_PERCENT");
 return {id:r.id,status:"REVIEW",basis:"RECONCILED_PROJECT_CASH_CONTRIBUTION",netCollectionsCents:String(net),cashContributionCents:String(contribution),cashMarginBps:net>0n?String(contribution*10000n/net):null,cashPerLaborHourCents:perHour(r.laborMinutes),cashPerEquipmentHourCents:perHour(r.equipmentMinutes),varianceCents:String(contribution-plan),alerts,accountingProfitCents:null,distributableCashCents:null,externalExecution:false};
 });
}
export function minimumQuoteCents(input){
 const uint=v=>typeof v==="string"&&v.length<=30&&/^(0|[1-9][0-9]*)$/.test(v);
 if(!input||!uint(input.costCents)||!Number.isInteger(input.targetMarginBps)||input.targetMarginBps<0||input.targetMarginBps>=10000||!Number.isInteger(input.variableFeeBps)||input.variableFeeBps<0||input.variableFeeBps+input.targetMarginBps>=10000||input.costCoverageVerified!==true||input.currency!=="USD")throw Error("INVALID_PRICING_INPUT");
 const d=BigInt(10000-input.targetMarginBps-input.variableFeeBps);
 return {minimumQuoteCents:String((BigInt(input.costCents)*10000n+d-1n)/d),basis:"ESTIMATED_PRICE_FLOOR_EXCLUDING_SALES_TAX",externalExecution:false};
}
