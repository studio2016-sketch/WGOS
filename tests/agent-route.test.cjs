const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");

// Exercise the route with synthetic sessions, without credentials or network access.
function endpoint({authenticated=true,allowed=true,durable=true}={}){
 const calls=[];
 const sql=async()=>[{id:"studio",name:"Studio",public_domain:"example.org"}];
 const deps={
  "next/server":{NextResponse:Response},
  "../../../../../lib/authz":{
   requireApiUser:async()=>authenticated?{ok:true,identity:{auth_user_id:"user"}}:{ok:false,status:401},
   canAccessBrand:async(_,brand)=>allowed&&brand==="studio"
  },
  "../../../../../lib/db":{db:()=>sql},
  "../../../../../lib/agent-audits":{auditPublicSite:async domain=>{
   calls.push(domain);
   return {review:{complete:true,failures:0,warnings:0},findings:[]};
  }},
  "../../../../../lib/agent-runs":{
   agentSchemaReady:async()=>durable,
   startAgentRun:async input=>{calls.push(input.brandId);return {id:"run"};},
   addAgentEvent:async(_,event)=>calls.push(event),
   addAgentMetric:async(_,name)=>calls.push(name),
   finishAgentRun:async(_,status)=>calls.push(status)
  }
 };
 const runner={};
 const runnerCode=ts.transpileModule(fs.readFileSync("lib/run-website-audit.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 new Function("exports","require",runnerCode.outputText)(runner,name=>deps[name.replace("./","../../../../../lib/")]);
 deps["../../../../../lib/run-website-audit"]=runner;
 const source=fs.readFileSync("app/api/admin/agents/site-audit/route.ts","utf8");
 const result={};
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 new Function("exports","require",compiled.outputText)(result,name=>deps[name]);
 const post=(brand="studio",headers={"x-wgos-audit":"1"})=>result.POST(new Request("https://example.org/api/admin/agents/site-audit?brand="+brand,{method:"POST",headers}));
 return {post,calls};
}

test("rejects invalid requests and unauthorized brands before a run",async()=>{
 for (const [opts,brand,headers,status] of [[{}, "studio",{},400],[{authenticated:false},"studio",undefined,401],[{},"",undefined,400],[{},"other",undefined,403]]){
  const {post,calls}=endpoint(opts);
  assert.equal((await post(brand,headers)).status,status);
  assert.deepEqual(calls,[]);
 }
});
test("brand-scoped run saves an event and three metrics when available",async()=>{
 for(const durable of [true,false]){
  const {post,calls}=endpoint({durable});
  const response=await post();
  assert.equal(response.status,200);
  assert.equal((await response.json()).durable,durable);
  assert.deepEqual(calls,durable?["studio","example.org","AUDIT_RESULT","response_latency_ms","failed_checks","warning_checks","SUCCEEDED"]:["example.org"]);
 }
});
