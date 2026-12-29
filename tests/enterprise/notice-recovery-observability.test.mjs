import test from "node:test";
import assert from "node:assert/strict";
import {handleNoticeRecoveryCron} from "../../lib/enterprise/notice-recovery-cron.mjs";
const secret="fixture-only-32-character-secret-0000";
const request=(token=secret)=>new Request("https://fixture.example.test/api/cron/notice-recovery",{headers:{authorization:"Bearer "+token}});
test("recovery telemetry correlates attempts and outcomes without leaking private errors",async()=>{
 const records=[];let calls=0;
 const deps={secret,enabled:true,observe:r=>records.push(r),invoke:async()=>{calls++;return {status:"COMPLETE",examined:2,restored:1,held:1,externalExecution:false}}};
 assert.equal((await handleNoticeRecoveryCron(request("bad"),deps)).status,401);assert.equal(records.length,0);
 const r=await handleNoticeRecoveryCron(request(),deps),body=await r.json();
 assert.equal(r.status,200);assert.equal(body.telemetry,"EMITTED");assert.equal(records.length,2);
 assert.equal(records[0].phase,"STARTED");assert.equal(records[1].phase,"FINISHED");assert.equal(records[0].runId,body.runId);assert.equal(records[1].runId,body.runId);assert.equal(records[1].restored,1);
 const failed=await handleNoticeRecoveryCron(request(),{...deps,invoke:async()=>{throw Error("private secret")}});
 assert.equal(failed.status,503);assert.equal(records.at(-1).status,"UNAVAILABLE");assert.ok(!JSON.stringify(records).includes("private secret"));
 const noStart=await handleNoticeRecoveryCron(request(),{...deps,observe:()=>{throw Error("sink")}});
 assert.equal(noStart.status,503);assert.equal(calls,1);
 const noFinish=await handleNoticeRecoveryCron(request(),{...deps,observe:r=>{if(r.phase==="FINISHED")throw Error("sink")}});
 assert.equal(noFinish.status,503);assert.equal((await noFinish.json()).telemetry,"UNCONFIRMED");assert.equal(calls,2);
});
