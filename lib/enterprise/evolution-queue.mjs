import {reviewThroughAuthority} from "./central-authority.mjs";
import {reviewEvolutionOpportunity} from "./evolution-review.mjs";
// G09.5 scoped advisory queue; no execution or scheduling.
export async function reviewEvolutionQueue(deps,request,now){
 const denied=()=>({status:"UNAVAILABLE",executionAuthorized:false,externalExecution:false});
 if(!request||request.operation!=="EVOLUTION")return denied();
 return reviewThroughAuthority({...deps,runReview:({scopeId,policy,evidence})=>{
 const config=policy.configuration,packet=evidence.payload;
 if(!config||config.scopeId!==scopeId||config.version!==policy.version||config.approved!==true||!packet||packet.scopeId!==scopeId||packet.policyVersion!==policy.version||packet.packetRef!==evidence.recordRef||packet.revision!==evidence.revision||!Array.isArray(packet.opportunities)||packet.opportunities.length<1||packet.opportunities.length>100)throw Error("INVALID_EVOLUTION_PACKET");
 const seen=new Set(),benefits=new Set(),rows=[];
 for(const x of packet.opportunities){
 if(!x||seen.has(x.opportunityId)||x.revision!==packet.revision||typeof x.benefitGroupRef!=="string"||!x.benefitGroupRef.trim()||x.benefitGroupRef.length>256)throw Error("INVALID_OPPORTUNITY_LINK");
 seen.add(x.opportunityId);
 const r=reviewEvolutionOpportunity(scopeId,config,x);
 const duplicate=benefits.has(x.benefitGroupRef);benefits.add(x.benefitGroupRef);
 rows.push({opportunityId:r.opportunityId,revision:r.revision,mode:r.mode,status:r.status,reasons:r.reasons,estimatedAnnualNetBenefitCents:r.estimatedAnnualNetBenefitCents,estimatedDownsideNetBenefitCents:r.estimatedDownsideNetBenefitCents,estimatedPaybackMonths:r.estimatedPaybackMonths,annualMinutesSaved:r.annualMinutesSaved,benefitGroupRef:x.benefitGroupRef,duplicate});
 }
 const counts=new Map();for(const r of rows)counts.set(r.benefitGroupRef,(counts.get(r.benefitGroupRef)||0)+1);
 for(const r of rows){if(counts.get(r.benefitGroupRef)>1){r.status="HOLD";r.reasons=[...r.reasons,"OVERLAPPING_BENEFIT_GROUP"]; }delete r.duplicate;delete r.benefitGroupRef;}
 rows.sort((a,b)=>{const ah=a.status==="HOLD",bh=b.status==="HOLD";if(ah!==bh)return ah?1:-1;const d=BigInt(b.estimatedAnnualNetBenefitCents)-BigInt(a.estimatedAnnualNetBenefitCents);return d>0n?1:d<0n?-1:a.opportunityId.localeCompare(b.opportunityId);});
 return {status:rows.some(r=>r.status==="HOLD")?"REVIEW_WITH_EXCEPTIONS":"ADVISORY_QUEUE_READY",rows,heldCount:rows.filter(r=>r.status==="HOLD").length,actualBenefitCents:null,aggregateEstimatedBenefitCents:null,executionAuthorized:false,productionChangeAuthorized:false,externalExecution:false};
 }},request,now);
}
