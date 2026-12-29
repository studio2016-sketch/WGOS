import {NextResponse} from "next/server";
import {randomUUID} from "crypto";
import {dispatchOwnerAlerts} from "../../../../lib/owner-inbound-server";
import {genesisSchedulerDb} from "../../../../lib/db";
import {restrictedOperationsGate} from "../../../../lib/enterprise/restricted-scheduler.mjs";
import {runDueRecurringTasks} from "../../../../lib/operations-board";
import {processClientDecisionEvents} from "../../../../lib/workflow-engine";
import {syncGmailReplies} from "../../../../lib/communications";
import {recordSystemHealth} from "../../../../lib/system-health";
import {observeOperationalExceptions} from "../../../../lib/automation-exception-watch";
import {observeDepositExceptions} from "../../../../lib/automation-financial-exceptions";
import {observeProjectDeadlines} from "../../../../lib/automation-deadline-watch";
import {processDiscoveryAutomation} from "../../../../lib/discovery";
import {ensureReadyDiscoveryProposalDrafts} from "../../../../lib/documents";

export async function GET(req:Request){
 const secret=process.env.CRON_SECRET;
 const auth=req.headers.get("authorization")||"";
 if(!secret||auth!=="Bearer "+secret)
  return NextResponse.json({ran:false,error:"UNAUTHORIZED"},{status:401});
 const gate=process.env.WGOS_OPERATIONS_CONTROL_ENABLED==="true"?await restrictedOperationsGate((parts:TemplateStringsArray,...params:any[])=>genesisSchedulerDb()(parts,...params)):{allowed:true,mode:"LEGACY"};
 if(!gate.allowed)return NextResponse.json({ran:false,reason:gate.mode},{status:gate.mode==="PAUSED"?200:503,headers:{"Cache-Control":"no-store, private"}});
 const correlationId=randomUUID();
 const jobs=[
  ["recurring",()=>runDueRecurringTasks({actor:null,limit:200})],
  ["decisions",()=>processClientDecisionEvents({limit:100})],
  ["discovery",()=>processDiscoveryAutomation({limit:60})],
  ["proposalDrafts",()=>ensureReadyDiscoveryProposalDrafts({limit:20})],
  ["gmail",()=>syncGmailReplies({limit:50})],
  ...(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED==="true"?[["ownerInboundAlerts",()=>dispatchOwnerAlerts()] as const]:[]),
  ...(process.env.WGOS_EXCEPTION_AUTOMATIONS_ENABLED==="true"
   ?[["exceptionWatch",()=>observeOperationalExceptions({limit:100})] as const]
   :[]),
  ...(process.env.WGOS_FINANCIAL_EXCEPTION_AUTOMATIONS_ENABLED==="true"
   ?[["depositReview",()=>observeDepositExceptions({limit:50})] as const]
   :[]),
  ...(process.env.WGOS_DEADLINE_AUTOMATIONS_ENABLED==="true"
   ?[["deadlineWatch",()=>observeProjectDeadlines({limit:50})] as const]
   :[])
 ] as const;
 const settled=await Promise.allSettled(jobs.map(([,fn])=>fn()));
 const result:any={ran:true,correlationId};
 let failed=0;
 for(let i=0;i<jobs.length;i++){
  const name=jobs[i][0],x=settled[i];
  if(x.status==="fulfilled")result[name]=x.value;
  else{failed++;result[name]={ok:false,error:x.reason instanceof Error?x.reason.message:"JOB_FAILED"};}
 }
 try{await recordSystemHealth({component:"operations_cron",status:failed?"DEGRADED":"OK",correlationId,details:{failed,total:jobs.length,jobs:Object.fromEntries(jobs.map(([name],i)=>[name,settled[i].status]))}});}catch{}
 if(failed)console.error("WGOS_OPERATIONS_CRON_DEGRADED",JSON.stringify(result));
 else console.log("WGOS_OPERATIONS_CRON_OK",JSON.stringify(result));
 return NextResponse.json(result,{status:failed?500:200,headers:{"Cache-Control":"no-store, private"}});
}
