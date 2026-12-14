import {auditPublicSite} from "./agent-audits";
import {agentSchemaReady,startAgentRun,addAgentEvent,addAgentMetric,finishAgentRun} from "./agent-runs";

export async function runWebsiteAudit(brandId:string,domain:string,requestedBy:string|null,runId?:string){
 let run:any=null;
 try{
  const durable=await agentSchemaReady();
  if(runId&&!durable)throw new Error("AUDIT_HISTORY_UNAVAILABLE");
  if(durable)run=await startAgentRun({agentId:"web-director",brandId,requestedBy,runId,objective:runId?"Scheduled homepage audit":"Read-only public-site audit and owner review"});
  if(durable&&!run)return null;
  const audit=await auditPublicSite(domain);
  if(run){
   await addAgentEvent(run.id,"AUDIT_RESULT","AGENT","web-director",{url:audit.url,httpStatus:audit.httpStatus,latencyMs:audit.latencyMs,review:audit.review,findings:audit.findings});
   await addAgentMetric(run.id,"response_latency_ms",audit.latencyMs,"ms");
   await addAgentMetric(run.id,"failed_checks",audit.review.failures,"checks");
   await addAgentMetric(run.id,"warning_checks",audit.review.warnings,"checks");
   await finishAgentRun(run.id,audit.review.complete?"SUCCEEDED":"FAILED",{findingCount:audit.findings.length});
  }
  return {audit,runId:run?.id||null,durable};
 }catch(e){
  if(run)await finishAgentRun(run.id,"FAILED",{error:"AUDIT_FAILED"});
  throw e;
 }
}
