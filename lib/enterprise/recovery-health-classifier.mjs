// Independent read-only classification; caller must supply trusted database timestamps and expected schedule.
export function classifyRecoveryHealth({expected,nowMs,lastStartedMs,lastFinishedMs,lastStatus,graceMs=900000}){
 if(expected===false)return "NOT_EXPECTED";
 if(expected!==true||!Number.isSafeInteger(nowMs)||!Number.isSafeInteger(graceMs)||graceMs<60000)return "UNKNOWN";
 if([lastStartedMs,lastFinishedMs].some(v=>v!==null&&(!Number.isSafeInteger(v)||v>nowMs||v<0)))return "UNKNOWN";
 if(lastStartedMs===null)return lastFinishedMs===null?"NO_EVIDENCE":"UNKNOWN";
 if(lastFinishedMs===null||lastStartedMs>lastFinishedMs)return nowMs-lastStartedMs>graceMs?"INCOMPLETE_RUN":"IN_FLIGHT";
 if(nowMs-lastStartedMs>graceMs)return "MISSED_RUN";
 return lastStatus==="COMPLETE"?"RECENT_COMPLETION":lastStatus==="DISABLED"?"DISABLED":lastStatus==="UNAVAILABLE"||lastStatus==="RECONCILIATION_REQUIRED"?"ATTENTION_REQUIRED":"UNKNOWN";
}
