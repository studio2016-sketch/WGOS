import {reviewThroughAuthority} from "./central-authority.mjs";
import {composeEconomicReview} from "./economic-compose.mjs";
import {composeFamilyGovernance} from "./family-governance-compose.mjs";
import {composeFamilySustainability} from "./family-sustainability-compose.mjs";
// G09.6A authority-gated executive summary, not a public route.
export async function reviewExecutivePacket(deps,request,now){
 const denied=()=>({status:"UNAVAILABLE",externalExecution:false,executionAuthorized:false});
 const ops=["ECONOMIC_PACKET","FAMILY_GOVERNANCE_PACKET","FAMILY_SUSTAINABILITY_PACKET"];
 if(!request||!ops.includes(request.operation))return denied();
 return reviewThroughAuthority({...deps,runReview:({scopeId,operation,policy,evidence})=>{
 const x=evidence.payload,c=policy.configuration;
 if(!c||c.scopeId!==scopeId||c.version!==policy.version||c.approved!==true||!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||x.packetRef!==evidence.recordRef||x.revision!==evidence.revision)throw Error("PACKET_LINK");
 let result;
 if(operation==="ECONOMIC_PACKET"){
 if(c.scopeClass!=="COMMERCIAL"||!Array.isArray(c.requiredSections)||!Array.isArray(x.required)||c.requiredSections.length!==x.required.length||new Set(c.requiredSections).size!==c.requiredSections.length||c.requiredSections.some(k=>!x.required.includes(k)))throw Error("ECONOMIC_POLICY_LINK");
 result=composeEconomicReview(scopeId,x);
 }else{
 if(c.scopeClass!=="PRIVATE_FAMILY")throw Error("PRIVATE_SCOPE_REQUIRED");
 if(operation==="FAMILY_GOVERNANCE_PACKET"){
 if(!Array.isArray(c.allowedKinds)||!c.allowedKinds.includes(x.kind))throw Error("GOVERNANCE_KIND_REQUIRED");
 result=composeFamilyGovernance(scopeId,c,x,now.slice(0,10));
 }else result=composeFamilySustainability(scopeId,c,x,now.slice(0,10));
 }
 if(result.externalExecution!==false||result.executionAuthorized!==false||!["HOLD","EXECUTIVE_REVIEW","FORMAL_HUMAN_REVIEW"].includes(result.status))throw Error("UNSAFE_RESULT");
 // Executive summary deliberately excludes underlying private records and financial figures.
 return {status:result.status,exceptionCount:result.reasons.length,sectionsReviewed:Object.keys(result.sections).length,externalExecution:false,executionAuthorized:false};
 }},request,now);
}
