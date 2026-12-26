import {reviewOwnership} from "./ownership-review.mjs";
import {reviewFamilyFinancing} from "./family-financing-review.mjs";
import {reviewEndowment} from "./endowment-review.mjs";
import {reviewVaultPreservation} from "./vault-preservation-review.mjs";
import {simulateGenerationalResilience} from "./generational-resilience.mjs";
// G09.4B private scope advisory composition; trusted server packets only.
export function composeFamilySustainability(scopeId,policy,x,asOf){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const kinds=["ownership","financing","endowment","vault","resilience"];
 if(!id(scopeId)||!date(asOf)||!policy||policy.scopeId!==scopeId||policy.approved!==true||!id(policy.version)||!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||!id(x.packetRef)||!id(x.revision)||!x.records||typeof x.records!=="object"||Array.isArray(x.records)||Object.keys(x.records).some(k=>!kinds.includes(k)))throw Error("INVALID_SUSTAINABILITY_PACKET");
 for(const k of kinds.slice(1)){const p=policy[k];if(!p||p.scopeId!==scopeId||p.version!==policy.version||p.approved!==true)throw Error("INVALID_POLICY_LINK");}
 const sections={},reasons=[];
 for(const k of kinds){
 const r=x.records[k];
 if(!r){reasons.push(k.toUpperCase()+"_MISSING");continue;}
 if(r.scopeId!==scopeId||r.packetRef!==x.packetRef||r.packetRevision!==x.revision||!id(r.evidenceRef)||r.linkageReviewed!==true)throw Error("INVALID_RECORD_LINK");
 if(k==="ownership"){
 if(!Array.isArray(r.rows)||!r.rows.length)throw Error("EMPTY_OWNERSHIP");
 if(r.rows.some(a=>a?.ownershipClass==="CHARITABLE"||a?.use==="INDEPENDENT_CHARITY"||a?.titleholderType==="CHARITY"))throw Error("PRIVATE_CHARITABLE_BOUNDARY");
 const rows=reviewOwnership(scopeId,r.rows);sections[k]={rows};if(rows.some(a=>a.status==="HOLD"))reasons.push("OWNERSHIP_HOLD");
 }else{
 if(!r.input||r.input.scopeId!==scopeId||r.input.policyVersion!==policy.version)throw Error("INVALID_INPUT_LINK");
 if(k==="financing")sections[k]=reviewFamilyFinancing(scopeId,policy[k],r.input);
 if(k==="endowment"){if(r.input.fundClass!=="PRIVATE")throw Error("PRIVATE_CHARITABLE_BOUNDARY");sections[k]=reviewEndowment(scopeId,policy[k],r.input);}
 if(k==="vault")sections[k]=reviewVaultPreservation(scopeId,policy[k],r.input,asOf);
 if(k==="resilience"){
 const s=simulateGenerationalResilience(scopeId,policy[k],r.input);sections[k]=s;
 if(s.firstFundingGapYear!==null||!s.realPerBeneficiaryPreserved)reasons.push("RESILIENCE_HOLD");
 }
 if(sections[k].status==="HOLD")reasons.push(k.toUpperCase()+"_HOLD");
 }}
 if(x.protectedCapitalExposure!==false||x.separateAuthorityReviewed!==true||x.capitalOverlapReviewed!==true||x.scenarioOpeningBalancesReviewed!==true)reasons.push("CAPITAL_BOUNDARY_REQUIRED");
 return {scopeId,packetRef:x.packetRef,revision:x.revision,status:reasons.length?"HOLD":"FORMAL_HUMAN_REVIEW",reasons,sections,consolidatedNetAssetsCents:null,distributableCashCents:null,loanApproved:false,distributionApproved:false,executionAuthorized:false,externalExecution:false};
}
