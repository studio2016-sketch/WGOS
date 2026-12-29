import {reviewGovernanceResolution} from "./governance-review.mjs";
import {reviewLeadershipReadiness} from "./leadership-readiness.mjs";
import {reviewSuccession} from "./succession-review.mjs";
import {reviewInstitutionReadiness} from "./institution-readiness.mjs";
// G09.4 advisory governance composition, trusted server packets only.
export function composeFamilyGovernance(scopeId,policy,x,asOf){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!id(scopeId)||!date(asOf)||!policy||policy.scopeId!==scopeId||policy.approved!==true||!id(policy.version)||!x||x.scopeId!==scopeId||x.policyVersion!==policy.version||!id(x.packetRef)||!id(x.revision)||!["SUCCESSION","RESOLUTION","INSTITUTION"].includes(x.kind))throw Error("INVALID_FAMILY_PACKET");
 for(const p of [policy.governance,policy.leadership,policy.succession,policy.institution])if(!p||p.scopeId!==scopeId||p.version!==policy.version||p.approved!==true)throw Error("INVALID_POLICY_LINK");
 const seats=policy.succession.seats,gov=policy.governance.seats;
 if(!Array.isArray(seats)||!Array.isArray(gov)||seats.length!==gov.length||new Set(seats.map(s=>s.seatId)).size!==seats.length||new Set(gov.map(s=>s.id)).size!==gov.length||seats.some(s=>!gov.some(g=>g.id===s.seatId&&g.weightBps===s.weightBps))||seats.reduce((a,s)=>a+s.weightBps,0)!==10000)throw Error("CONSTITUTIONAL_SEAT_MISMATCH");
 if(!x.records||typeof x.records!=="object"||Array.isArray(x.records))throw Error("INVALID_RECORDS");
 const required=x.kind==="SUCCESSION"?["leadership","succession"]:x.kind==="RESOLUTION"?["governance"]:["institution"];
 if(Object.keys(x.records).some(k=>!required.includes(k)))throw Error("UNEXPECTED_RECORD");
 const sections={},reasons=[];
 for(const k of required){const r=x.records[k];if(!r){reasons.push(k.toUpperCase()+"_MISSING");continue;}if(r.scopeId!==scopeId||r.packetRef!==x.packetRef||r.packetRevision!==x.revision||!id(r.evidenceRef)||r.linkageReviewed!==true)throw Error("INVALID_RECORD_LINK");}
 if(!reasons.length){
 if(x.kind==="SUCCESSION"){
 const l=x.records.leadership,s=x.records.succession;
 if(!l.candidate||!s.request||l.candidate.candidateRef!==s.request.candidateRef||s.request.revision!==x.revision||!seats.some(v=>v.seatId===s.request.seatId&&v.roleId===l.candidate.roleId)||Object.hasOwn(s.request,"qualification"))throw Error("INVALID_CANDIDATE_LINK");
 const qualification=reviewLeadershipReadiness(scopeId,policy.leadership,l.candidate,asOf);
 sections.leadership=qualification;
 if(qualification.status!=="HUMAN_NOMINATION_REVIEW"||l.revocationChecked!==true)reasons.push("LEADERSHIP_HOLD");
 else{
 const validThrough=l.candidate.assessments.map(a=>a.validThrough).sort()[0];
 const result=reviewSuccession(scopeId,policy.succession,s.seat,{...s.request,qualification:{scopeId,policyVersion:policy.version,candidateRef:qualification.candidateRef,roleId:qualification.roleId,status:qualification.status,evidenceRef:l.evidenceRef,validThrough,revocationChecked:true}},asOf);
 sections.succession=result;if(result.status==="HOLD")reasons.push("SUCCESSION_HOLD");
 }
 }else if(x.kind==="RESOLUTION"){
 const r=x.records.governance.resolution;if(!r||r.revision!==x.revision)throw Error("INVALID_RESOLUTION_LINK");
 sections.governance=reviewGovernanceResolution(policy.governance,r);if(sections.governance.status==="HOLD")reasons.push("GOVERNANCE_HOLD");
 }else{
 sections.institution=reviewInstitutionReadiness(scopeId,policy.institution,x.records.institution.rows);if(sections.institution.status==="HOLD")reasons.push("INSTITUTION_HOLD");
 }}
 if(x.protectedCapitalExposure!==false||x.separateAuthorityReviewed!==true)reasons.push("FAMILY_BOUNDARY_REQUIRED");
 return {scopeId,packetRef:x.packetRef,revision:x.revision,status:reasons.length?"HOLD":"FORMAL_HUMAN_REVIEW",reasons,sections,appointmentGranted:false,votingAuthorityGranted:false,binding:false,executionAuthorized:false,externalExecution:false};
}
