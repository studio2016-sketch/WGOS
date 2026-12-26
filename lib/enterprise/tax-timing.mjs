// G05 advisory comparison only. No statutory schedule generation, filing or execution.
export function compareDepreciation(x,scope){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const money=v=>typeof v==="string"&&v.length<=30&&/^(0|[1-9][0-9]*)$/.test(v);
 if(!x||!id(scope)||x.taxpayerId!==scope)throw Error("TAXPAYER_SCOPE_REQUIRED");
 if(x.currency!=="USD"||!money(x.eligibleBasisCents)||BigInt(x.eligibleBasisCents)===0n||!id(x.evidenceRef)||x.scheduleReviewed!==true||x.basisReviewed!==true||!Number.isInteger(x.placedInServiceYear)||x.placedInServiceYear<1900||x.placedInServiceYear>2200)throw Error("TAX_PLAN_INCOMPLETE");
 if(!Array.isArray(x.years)||x.years.length<1||x.years.length>50)throw Error("INVALID_SCHEDULE");
 let ord=0n,acc=0n,total=0n;
 const rows=x.years.map((r,i)=>{
 if(!r||r.year!==x.placedInServiceYear+i||!["ordinaryCents","acceleratedCents","preDeductionTaxableCents","ordinaryUsableLimitCents","acceleratedUsableLimitCents"].every(k=>money(r[k]))||!Number.isInteger(r.taxRateBps)||r.taxRateBps<0||r.taxRateBps>10000)throw Error("INVALID_TAX_YEAR");
 const o=BigInt(r.ordinaryCents),a=BigInt(r.acceleratedCents),income=BigInt(r.preDeductionTaxableCents);
 ord+=o;acc+=a;
 const min=(...n)=>n.reduce((m,v)=>v<m?v:m);
 const ou=min(o,income,BigInt(r.ordinaryUsableLimitCents)),au=min(a,income,BigInt(r.acceleratedUsableLimitCents));
 const tax=n=>(income-n)*BigInt(r.taxRateBps)/10000n;
 const ot=tax(ou),at=tax(au),delta=ot-at;total+=delta;
 return {year:r.year,ordinaryUsedCents:String(ou),acceleratedUsedCents:String(au),ordinaryUnusedCents:String(o-ou),acceleratedUnusedCents:String(a-au),ordinaryModeledTaxCents:String(ot),acceleratedModeledTaxCents:String(at),incrementalModeledTaxCashCents:String(delta)};
 });
 if(ord!==BigInt(x.eligibleBasisCents)||acc!==ord)throw Error("BASIS_SCHEDULE_MISMATCH");
 return {taxpayerId:scope,basis:"ILLUSTRATIVE_TAX_TIMING_NOT_TAX_RETURN",rows,cumulativeModeledTaxCashCents:String(total),realizedTaxSavingsCents:null,authorizedReinvestmentCents:null,carryforwardModeled:false,recaptureModeled:false,externalExecution:false};
}
