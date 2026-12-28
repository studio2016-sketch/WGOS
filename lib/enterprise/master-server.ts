import "server-only";
import {currentExistingOwner} from "../authz";
import {db,stagingMasterAuditDb} from "../db";
import {appendStagingMasterRead,appendStagingMasterReadViaCapability} from "./staging-master-audit.mjs";
function masterDeps(){
 return {getOwner:currentExistingOwner,configuredActorId:process.env.WGOS_MASTER_ACTOR_ID,sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params),
  ...(process.env.WGOS_ENVIRONMENT==="staging"?{auditRead:async(actorId:string)=>{
   try{
    if(process.env.WGOS_STAGING_MASTER_AUDIT_DATABASE_URL){
     const writer=stagingMasterAuditDb();return await appendStagingMasterRead((parts,...params)=>writer(parts,...params),actorId,process.env.WGOS_MASTER_ACTOR_ID);
    }
    const reader=db();return await appendStagingMasterReadViaCapability((parts,...params)=>reader(parts,...params),actorId,process.env.WGOS_MASTER_ACTOR_ID);
   }catch{return []}
  }}:{})};
}
import {masterDirectory} from "./master-authority.mjs";
export async function genesisMasterDirectory(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterDirectory(masterDeps());
}

import {masterBusinessInventory} from "./master-inventory.mjs";
export async function genesisMasterInventory(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterBusinessInventory(masterDeps());
}

import {masterWorkflowAttention} from "./workflow-attention.mjs";
export async function genesisWorkflowAttention(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterWorkflowAttention(masterDeps());
}

import {masterRecoveryHealth} from "./master-recovery-health.mjs";
export async function genesisRecoveryHealth(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true"||process.env.WGOS_GENESIS_RECOVERY_HEALTH_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterRecoveryHealth(masterDeps());
}
