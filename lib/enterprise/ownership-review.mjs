// G07 advisory-only; trusted server records, not client assertions. No title or tax execution.
export function reviewOwnership(scope,records){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const money=v=>typeof v==="string"&&v.length<=30&&/^(0|[1-9][0-9]*)$/.test(v);
 if(!id(scope)||!Array.isArray(records)||records.length>500)throw Error("INVALID_SCOPE_OR_BATCH");
 const seen=new Set(),titles=new Map();
 for(const r of records){
 if(!r||r.scopeId!==scope||!id(r.assetId)||seen.has(r.assetId))throw Error("INVALID_OR_CROSS_SCOPE_ASSET");
 seen.add(r.assetId);
 if(id(r.titleholderId))titles.set(r.titleholderId,(titles.get(r.titleholderId)||0)+1);
 }
 return records.map(r=>{
 const reasons=[];
 const use=["PRIMARY_RESIDENCE","SECONDARY_RESIDENCE","MIXED_USE","RENTAL","COMMERCIAL","FAMILY_ASSISTANCE","INDEPENDENT_CHARITY"];
 const ownership=["INDIVIDUAL","LIFETIME_USE","GENERATIONAL","CHARITABLE"];
 if(!use.includes(r.use)||!ownership.includes(r.ownershipClass)||!["TRUST","PROPERTY_LLC","CHARITY","INDIVIDUAL"].includes(r.titleholderType))reasons.push("CLASSIFICATION_REQUIRED");
 if(!id(r.titleholderId)||!id(r.taxpayerId)||!id(r.beneficialOwnerRef)||!id(r.evidenceRef)||r.legalReview!==true||r.taxReview!==true||r.insuranceReview!==true||r.ownershipEvidenceVerified!==true)reasons.push("OWNERSHIP_REVIEW_REQUIRED");
 if(r.use==="PRIMARY_RESIDENCE"&&r.homesteadReview!==true)reasons.push("HOMESTEAD_REVIEW_REQUIRED");
 if(r.use==="PRIMARY_RESIDENCE"&&r.titleholderType!=="TRUST"&&r.titleExceptionApproved!==true)reasons.push("PRIMARY_TITLE_EXCEPTION_REQUIRED");
 if(["SECONDARY_RESIDENCE","MIXED_USE","RENTAL","COMMERCIAL","FAMILY_ASSISTANCE"].includes(r.use)&&(r.titleholderType!=="PROPERTY_LLC"||titles.get(r.titleholderId)>1)&&r.titleExceptionApproved!==true)reasons.push("DEDICATED_PROPERTY_TITLE_REQUIRED");
 if(["PRIMARY_RESIDENCE","SECONDARY_RESIDENCE","MIXED_USE"].includes(r.use)&&r.commercialHoldingExposure!==false)reasons.push("PRIVATE_COMMERCIAL_SEPARATION_REQUIRED");
 if(r.use==="INDEPENDENT_CHARITY"&&r.ownershipClass!=="CHARITABLE"||r.use!=="INDEPENDENT_CHARITY"&&r.ownershipClass==="CHARITABLE")reasons.push("CHARITABLE_CLASSIFICATION_MISMATCH");
 if(r.ownershipClass==="GENERATIONAL"&&r.successionReview!==true)reasons.push("SUCCESSION_REVIEW_REQUIRED");
 if(r.use==="MIXED_USE"&&r.useAllocationReviewed!==true)reasons.push("MIXED_USE_REVIEW_REQUIRED");
 if(!money(r.marketValueCents)||!money(r.debtCents)||r.valuationVerified!==true)reasons.push("VALUATION_EVIDENCE_REQUIRED");
 if(["PRIMARY_RESIDENCE","SECONDARY_RESIDENCE","MIXED_USE"].includes(r.use)&&money(r.debtCents)&&BigInt(r.debtCents)>0n&&r.securedDebtExceptionApproved!==true)reasons.push("PRIVATE_DEBT_EXCEPTION_REQUIRED");
 if(r.sharedManager===true&&r.managementAgreementReviewed!==true)reasons.push("MANAGEMENT_AGREEMENT_REQUIRED");
 const privateEquity=reasons.length||r.ownershipClass==="CHARITABLE"?null:String(BigInt(r.marketValueCents)-BigInt(r.debtCents));
 return {assetId:r.assetId,status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",reasons,privateEquityCents:privateEquity,excludedFromPrivateWealth:r.ownershipClass==="CHARITABLE",basis:"ADVISORY_OWNERSHIP_REVIEW",taxBenefitCents:null,externalExecution:false};
 });
}
