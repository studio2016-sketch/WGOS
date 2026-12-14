const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");
function load(path,deps={}){
 const out={};
 const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 new Function("exports","require",code.outputText)(out,name=>deps[name]??require(name));
 return out;
}
const schedule=load("lib/agent-schedule.ts");
const profiles=[...schedule.monitored].map(([brand_id,public_domain])=>({brand_id,public_domain}));
const success={audit:{review:{complete:true}}};
test("one key per approved site per UTC day, no expansion to other brands",async()=>{
 const seen=new Set();
 const run=async(id,domain,actor,key)=>{
  assert.equal(actor,null);
  assert.equal(schedule.monitored.get(id),domain);
  if(seen.has(key))return null;
  seen.add(key);
  return success;
 };
 const all=[...profiles,{brand_id:"extra",public_domain:"example.org"}];
 const day="2026-12-15";
 assert.equal((await schedule.runDailyAudits(all,day,run)).completed,7);
 assert.equal((await schedule.runDailyAudits(all,day,run)).duplicates,7);
 assert.equal((await schedule.runDailyAudits(all,"2026-12-16",run)).completed,7);
});
test("unavailable and changed domains do not stop other inspections",async()=>{
 const changed=profiles.map((p,i)=>i===0?{...p,public_domain:"example.org"}:p);
 const result=await schedule.runDailyAudits(changed,"2026-12-15",async id=>{
  if(id==="charmin")throw new Error("Unavailable");
  return id==="studio2016"?{audit:{review:{complete:false}}}:success;
 });
 assert.deepEqual(result,{completed:4,duplicates:0,failed:3});
});
test("cron requires a configured secret and an exact match",async()=>{
 const prefix="../../../../lib/";
 const {GET}=load("app/api/cron/agent-audits/route.ts",{
  [prefix+"db"]:{db:()=>async()=>profiles},[prefix+"agent-schedule"]:schedule,
  [prefix+"run-website-audit"]:{runWebsiteAudit:async()=>success}
 });
 const send=token=>GET(new Request("https://example.org",{headers:{authorization:"Bearer "+token}}));
 delete process.env.CRON_SECRET;
 assert.equal((await send("undefined")).status,401);
 process.env.CRON_SECRET="fixture";
 assert.equal((await send("other")).status,401);
 assert.equal((await (await send("fixture")).json()).completed,7);
});
test("review requires the owner, matching suggestion and a stored unresolved issue",async()=>{
 const prefix="../../../../../lib/";
 const proposals=load("lib/agent-proposals.ts");
 let role="ADMIN",writes=0;
 const {POST}=load("app/api/admin/agents/decision/route.ts",{
  [prefix+"authz"]:{requireApiUser:async()=>({ok:true,identity:{role,auth_user_id:"test"}})},
  [prefix+"db"]:{db:()=>async()=>++writes===1?[{id:1}]:[]},[prefix+"agent-proposals"]:proposals
 });
 const body={runId:"11111111-1111-1111-1111-111111111111",check:"Layout stability",decision:"APPROVE",suggestion:proposals.proposal("Layout stability")};
 const send=overrides=>POST(new Request("https://example.org",{method:"POST",headers:{"x-wgos-audit":"1"},body:JSON.stringify({...body,...overrides})}));
 assert.equal((await send()).status,403);
 role="OWNER";
 assert.equal((await send({suggestion:"changed"})).status,400);
 assert.equal((await send({decision:"PUBLISH"})).status,400);
 assert.equal(writes,0);
 assert.equal((await send()).status,200);
 assert.equal((await send({decision:"REJECT"})).status,409);
});
