import test from "node:test";
import assert from "node:assert/strict";
import {claimWorkflowEvent} from "../../lib/workflow-claim.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("overlapping workers",async()=>{let state="PENDING";const sql=async(parts,...args)=>{assert.ok(parts.join("").includes("status='PENDING'"));assert.equal(args[0],id);if(state!=="PENDING")return [];state="PROCESSING";return [{id}]};assert.equal((await Promise.all([claimWorkflowEvent(sql,id),claimWorkflowEvent(sql,id)])).filter(Boolean).length,1);});
for(const [name,rows,ok] of [["empty",[],true],["one",[{id}],true],["wrong",[{id:"wrong"}],false],["multiple",[{id},{id}],false]])test(name,async()=>{const run=()=>claimWorkflowEvent(async()=>rows,id);if(ok)await run();else await assert.rejects(run);});
test("invalid ID",()=>assert.rejects(()=>claimWorkflowEvent(async()=>{throw Error("unexpected")},"bad"),/INVALID_EVENT_ID/));
