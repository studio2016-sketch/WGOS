import "server-only";
import {genesisNoticeRecoveryDb} from "../db";
import {runRestrictedNoticeRecovery} from "./restricted-notice-runtime.mjs";
export async function invokeGenesisNoticeRecovery(){
 if(process.env.WGOS_GENESIS_NOTICE_RECOVERY_ENABLED!=="true")return {status:"DISABLED",examined:0,restored:0,held:0,externalExecution:false};
 try{return await runRestrictedNoticeRecovery(genesisNoticeRecoveryDb(),{enabled:true,limit:20})}
 catch{return {status:"UNAVAILABLE",examined:0,restored:0,held:0,externalExecution:false}}
}
