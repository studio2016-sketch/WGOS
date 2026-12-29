import test from "node:test";
import assert from "node:assert/strict";
import {classifyRecoveryHealth} from "../../lib/enterprise/recovery-health-classifier.mjs";
test("independent recovery health classification distinguishes missing and incomplete cycles",()=>{
 const base={expected:true,nowMs:2000000,lastStartedMs:1900000,lastFinishedMs:1950000,lastStatus:"COMPLETE"};
 for(const [change,want] of [[{},"RECENT_COMPLETION"],[{expected:false},"NOT_EXPECTED"],[{lastStartedMs:null,lastFinishedMs:null},"NO_EVIDENCE"],[{lastStartedMs:100000,lastFinishedMs:110000},"MISSED_RUN"],[{lastStartedMs:100000,lastFinishedMs:null},"INCOMPLETE_RUN"],[{lastFinishedMs:null},"IN_FLIGHT"],[{lastStatus:"UNAVAILABLE"},"ATTENTION_REQUIRED"],[{lastStartedMs:3000000},"UNKNOWN"]])assert.equal(classifyRecoveryHealth({...base,...change}),want);
});
