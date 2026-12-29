import test from "node:test";
import assert from "node:assert/strict";
import {handleNoticeRecoveryCron} from "../../lib/enterprise/notice-recovery-cron.mjs";
const secret="fixture-only-32-character-secret-0000";
const request=(token=secret,method="GET")=>new Request("https://fixture.example.test/api/cron/notice-recovery",{method,headers:{authorization:"Bearer "+token}});
const complete={status:"COMPLETE",examined:1,restored:1,held:0,externalExecution:false};
test("dedicated recovery scheduler authenticates and fails closed",async()=>{
 let calls=0;
 const deps={secret,enabled:true,invoke:async()=>{calls++;return complete}};
 for(const [req,d,status] of [[request("wrong"),deps,401],[request(),{...deps,secret:undefined},401],[request(),{...deps,secret:"short"},401],[request(secret,"POST"),deps,405],[request(),{...deps,enabled:false},200]]){
 const r=await handleNoticeRecoveryCron(req,d);assert.equal(r.status,status);assert.equal((await r.json()).ran,false);
 }
 assert.equal(calls,0);
 const r=await handleNoticeRecoveryCron(request(),deps);assert.equal(r.status,200);assert.equal((await r.json()).restored,1);assert.equal(calls,1);assert.equal(r.headers.get("cache-control"),"private, no-store");
 for(const result of [{...complete,status:"RECONCILIATION_REQUIRED",restored:0},{...complete,status:"UNAVAILABLE"},{...complete,externalExecution:true},{...complete,restored:21}]){
 const r=await handleNoticeRecoveryCron(request(),{...deps,invoke:async()=>result});assert.equal(r.status,503);
 }
 const failed=await handleNoticeRecoveryCron(request(),{...deps,invoke:async()=>{throw Error("private credential")}});assert.equal(failed.status,503);assert.ok(!(await failed.text()).includes("private credential"));
});
