import "server-only";
import {currentExistingOwner} from "../authz";
import {db} from "../db";
import {masterDirectory} from "./master-authority.mjs";
export async function genesisMasterDirectory(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterDirectory({getOwner:currentExistingOwner,configuredActorId:process.env.WGOS_MASTER_ACTOR_ID,sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params)});
}

import {masterBusinessInventory} from "./master-inventory.mjs";
export async function genesisMasterInventory(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterBusinessInventory({getOwner:currentExistingOwner,configuredActorId:process.env.WGOS_MASTER_ACTOR_ID,sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params)});
}

import {masterWorkflowAttention} from "./workflow-attention.mjs";
export async function genesisWorkflowAttention(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterWorkflowAttention({getOwner:currentExistingOwner,configuredActorId:process.env.WGOS_MASTER_ACTOR_ID,sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params)});
}

import {masterRecoveryHealth} from "./master-recovery-health.mjs";
export async function genesisRecoveryHealth(){
 if(process.env.WGOS_GENESIS_ENABLED!=="true"||process.env.WGOS_GENESIS_RECOVERY_HEALTH_ENABLED!=="true")return {status:"UNAVAILABLE",externalExecution:false} as const;
 return masterRecoveryHealth({getOwner:currentExistingOwner,configuredActorId:process.env.WGOS_MASTER_ACTOR_ID,sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params)});
}
