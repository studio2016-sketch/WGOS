// G06 advisory batch economics; no machinery control or procurement authorization.
export function reviewMakeBuy(x,brandId){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const uint=v=>typeof v==="string"&&v.length<=24&&/^(0|[1-9][0-9]*)$/.test(v);
 if(!x||!id(brandId)||x.brandId!==brandId)throw Error("BRAND_SCOPE_REQUIRED");
 const keys=["units","minutesPerUnit","availableMinutes","committedMinutes","maintenanceMinutes","materialCentsPerUnit","laborCentsPerUnit","machineCentsPerUnit","qualityCentsPerUnit","setupCents","incrementalFixedCents","displacedContributionCents","supplierCentsPerUnit","supplierFreightCents","supplierQualityCents","supplierTransitionCents"];
 if(x.currency!=="USD"||!keys.every(k=>uint(x[k]))||BigInt(x.units)===0n||BigInt(x.minutesPerUnit)===0n)throw Error("INVALID_MANUFACTURING_INPUT");
 const reasons=[];
 if(!id(x.evidenceRef)||x.demandVerified!==true||x.costCoverageReviewed!==true||x.capacityReviewed!==true||x.comparableSpecificationReviewed!==true||x.displacementReviewed!==true)reasons.push("EVIDENCE_REQUIRED");
 if(x.internalSafetyApproved!==true)reasons.push("INTERNAL_SAFETY_REVIEW_REQUIRED");
 if(x.internalQualityApproved!==true)reasons.push("INTERNAL_QUALITY_REVIEW_REQUIRED");
 if(x.supplierQualified!==true)reasons.push("SUPPLIER_REVIEW_REQUIRED");
 if(x.internalDeliveryFeasible!==true||x.supplierDeliveryFeasible!==true)reasons.push("DELIVERY_REVIEW_REQUIRED");
 const n=k=>BigInt(x[k]);
 const free=n("availableMinutes")-n("committedMinutes")-n("maintenanceMinutes");
 const needed=n("units")*n("minutesPerUnit");
 if(free<needed)reasons.push("INSUFFICIENT_INTERNAL_CAPACITY");
 const make=n("units")*(n("materialCentsPerUnit")+n("laborCentsPerUnit")+n("machineCentsPerUnit")+n("qualityCentsPerUnit"))+n("setupCents")+n("incrementalFixedCents")+n("displacedContributionCents");
 const buy=n("units")*n("supplierCentsPerUnit")+n("supplierFreightCents")+n("supplierQualityCents")+n("supplierTransitionCents");
 return {brandId,status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",reasons,recommendation:reasons.length?null:make<buy?"MAKE":make>buy?"BUY":"COST_TIE",makeEconomicCostCents:String(make),buyEconomicCostCents:String(buy),modeledMakeAdvantageCents:String(buy-make),requiredMinutes:String(needed),uncommittedMinutes:String(free),realizedSavingsCents:null,externalExecution:false,machineControl:false,basis:"COMPARABLE_BATCH_INCREMENTAL_ECONOMICS"};
}
