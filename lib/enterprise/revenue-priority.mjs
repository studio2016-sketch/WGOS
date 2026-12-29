// G02 advisory-only. Trusted server-derived inputs only; not an authorization or outreach service.
export function rankRevenueCandidates(brandId,rows){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const uint=v=>Number.isSafeInteger(v)&&v>=0;
 if(!id(brandId)||!Array.isArray(rows)||rows.length>500)throw Error("INVALID_SCOPE_OR_BATCH");
 const seen=new Set();
 const results=rows.map(r=>{
 if(!r||!id(r.id)||r.brandId!==brandId||seen.has(r.id))throw Error("INVALID_OR_CROSS_BRAND_RECORD");
 seen.add(r.id);
 const reasons=[];
 if(!["NEW","QUALIFYING","DISCOVERY","PROPOSAL","NEGOTIATION","WON","LOST"].includes(r.stage))reasons.push("UNKNOWN_STAGE");
 if(!uint(r.revenueCents)||!uint(r.directCostCents)||!uint(r.probabilityBps)||r.probabilityBps>10000||!uint(r.effortMinutes)||r.effortMinutes===0||r.revenueCents===0)reasons.push("ECONOMICS_INCOMPLETE");
 if(r.currency!=="USD")reasons.push("UNSUPPORTED_CURRENCY");
 if(!id(r.evidenceRef)||r.economicsReviewed!==true)reasons.push("EVIDENCE_REQUIRED");
 if(r.demandVerified!==true)reasons.push("DEMAND_UNVERIFIED");
 if(r.capacityVerified!==true)reasons.push("CAPACITY_UNVERIFIED");
 if(r.contactPermitted!==true)reasons.push("CONTACT_PERMISSION_REQUIRED");
 if(["WON","LOST"].includes(r.stage))reasons.push("CLOSED_OPPORTUNITY");
 if(!reasons.includes("ECONOMICS_INCOMPLETE")&&r.directCostCents>=r.revenueCents)reasons.push("NONPOSITIVE_CONTRIBUTION");
 if(reasons.length)return {id:r.id,status:"HOLD",reasons,expectedContributionCents:null,externalExecution:false};
 const contribution=r.revenueCents-r.directCostCents;
 const expected=Number(BigInt(contribution)*BigInt(r.probabilityBps)/10000n);
 const action={NEW:"PREPARE_QUALIFICATION",QUALIFYING:"PREPARE_DISCOVERY",DISCOVERY:"PREPARE_PROPOSAL",PROPOSAL:"PREPARE_FOLLOWUP",NEGOTIATION:"PREPARE_TERMS_REVIEW"}[r.stage];
 return {id:r.id,status:"REVIEW",reasons:[],contributionCents:contribution,expectedContributionCents:expected,effortMinutes:r.effortMinutes,action,externalExecution:false};
 });
 return results.sort((a,b)=>{
 if(a.status!==b.status)return a.status==="REVIEW"?-1:1;
 if(a.status==="REVIEW"){const d=BigInt(b.expectedContributionCents)*BigInt(a.effortMinutes)-BigInt(a.expectedContributionCents)*BigInt(b.effortMinutes);if(d!==0n)return d>0n?1:-1;}
 return a.id<b.id?-1:a.id>b.id?1:0;
 });
}
