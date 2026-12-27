import {handleNoticeRecoveryCron} from "../../../../lib/enterprise/notice-recovery-cron.mjs";
import {invokeGenesisNoticeRecovery} from "../../../../lib/enterprise/notice-recovery-server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(req:Request){
 return handleNoticeRecoveryCron(req,{secret:process.env.WGOS_GENESIS_RECOVERY_CRON_SECRET,enabled:process.env.WGOS_GENESIS_NOTICE_RECOVERY_ENABLED==="true",invoke:invokeGenesisNoticeRecovery,observe:record=>{console.info(JSON.stringify(record))}});
}
