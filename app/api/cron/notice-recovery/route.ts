import {handleNoticeRecoveryCron} from "../../../../lib/enterprise/notice-recovery-cron.mjs";
import {invokeGenesisNoticeRecovery} from "../../../../lib/enterprise/notice-recovery-server";
import {genesisNoticeRecoveryDb} from "../../../../lib/db";
import {persistRecoveryHealth} from "../../../../lib/enterprise/recovery-health.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(req:Request){
 return handleNoticeRecoveryCron(req,{secret:process.env.WGOS_GENESIS_RECOVERY_CRON_SECRET,enabled:process.env.WGOS_GENESIS_NOTICE_RECOVERY_ENABLED==="true",invoke:invokeGenesisNoticeRecovery,observe:async record=>{await persistRecoveryHealth(genesisNoticeRecoveryDb(),record);console.info(JSON.stringify(record))}});
}
