import {rankRevenueCandidates} from "./revenue-priority.mjs";
import {reviewProjectEconomics,minimumQuoteCents} from "./profit-review.mjs";
import {reviewMakeBuy} from "./manufacturing-review.mjs";
import {underwriteAcquisition} from "./acquisition-review.mjs";
import {compareDepreciation} from "./tax-timing.mjs";
// G09.3 advisory composition; only trusted, scope-bound evidence packets.
export function composeEconomicReview(scopeId,x){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const kinds=["revenue","profit","manufacturing","acquisition","tax"];
 if(!id(scopeId)||!x||x.scopeId!==scopeId||!id(x.packetRef)||!id(x.revision)||!Array.isArray(x.required)||!x.required.length||x.required.some(k=>!kinds.includes(k))||new Set(x.required).size!==x.required.length||!x.records||typeof x.records!=="object"||Object.keys(x.records).some(k=>!x.required.includes(k)))throw Error("INVALID_ECONOMIC_PACKET");
 const sections={},reasons=[];
 for(const k of x.required){
 const r=x.records[k];
 if(!r){reasons.push(k.toUpperCase()+"_MISSING");continue;}
 if(r.scopeId!==scopeId||r.packetRef!==x.packetRef||r.packetRevision!==x.revision||!id(r.evidenceRef)||r.linkageReviewed!==true)throw Error("INVALID_PACKET_LINKAGE");
 if(k==="revenue"||k==="profit"){
 if(!Array.isArray(r.rows)||!r.rows.length)throw Error("EMPTY_ECONOMIC_RECORDS");
 const rows=k==="revenue"?rankRevenueCandidates(scopeId,r.rows):reviewProjectEconomics(scopeId,r.rows);
 sections[k]={rows};if(rows.some(v=>v.status==="HOLD"))reasons.push(k.toUpperCase()+"_HOLD");
 if(k==="profit"&&rows.some(v=>v.alerts?.includes("NEGATIVE_CASH_CONTRIBUTION")))reasons.push("NEGATIVE_PROJECT_CONTRIBUTION");
 }else if(k==="manufacturing"){
 const result=reviewMakeBuy(r.input,scopeId);sections[k]=result;if(result.status==="HOLD")reasons.push("MANUFACTURING_HOLD");
 }else if(k==="acquisition"){
 const result=underwriteAcquisition(r.input,scopeId);sections[k]=result;if(result.status==="HOLD")reasons.push("ACQUISITION_HOLD");
 }else{
 // No inferred relationship between a brand and a distinct taxpayer.
 if(r.taxpayerId!==scopeId||r.input?.taxpayerId!==scopeId)throw Error("TAX_SCOPE_REQUIRED");
 sections[k]=compareDepreciation(r.input,scopeId);
 }
 }
 if(x.costOverlapReviewed!==true||x.externalRevenueBoundaryReviewed!==true||x.protectedCapitalExposure!==false)reasons.push("ECONOMIC_BOUNDARY_REQUIRED");
 // Never add modeled tax, make/buy advantage, acquisition forecasts or pipeline to actual cash contribution.
 return {scopeId,packetRef:x.packetRef,revision:x.revision,status:reasons.length?"HOLD":"EXECUTIVE_REVIEW",reasons,sections,consolidatedProfitCents:null,distributableCashCents:null,realizedSynergyCents:null,executionAuthorized:false,externalExecution:false};
}
