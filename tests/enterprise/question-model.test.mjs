import {test} from "node:test";
import assert from "node:assert/strict";
import {classify,modelAvailable} from "../../lib/enterprise/question-model.ts";
import {answer} from "../../lib/enterprise/briefing.ts";

const report={
 operations:{counts:{project_records:"3",workflow_run_records:"8",approval_records:"2",non_archived_opportunities:"5",invoice_records:"9"}},
 invoices:{groups:[]},coverage:{matched:"6",different:"1",unverified:"2"}
};
test("overview combines authorized facts and explains attention counts",()=>{
 const result=answer(report,"Give me a summary");
 for(const item of ["5 non-archived","3 projects","2 approval","8 workflow","9 invoice","6 matched"])
  assert.ok(result.text.includes(item));
 const attention=answer(report,"What needs attention?");
 assert.match(attention.text,/3 invoices need/);
 assert.match(answer(report,"Why?",attention.topic).text,/ambiguous/);
 assert.match(answer(report,"What about deals?","finance").text,/5 non-archived/);
});
test("safety and scope limits take precedence over a selected model topic",()=>{
 for(const [q,pattern] of [
  ["Approve the invoice",/cannot carry/],["What was our income?",/no verified/],
  ["Show all brands",/selected business only/],["Projects last month",/snapshot/]
 ])assert.match(answer(report,q,undefined,"overview").text,pattern);
});
test("question classifier accepts only a single validated topic and sends no report",async t=>{
 const key="WGOS_ENTERPRISE_OPENAI_KEY",flag="WGOS_ENTERPRISE_AI_ENABLED";
 const initial={[key]:process.env[key],[flag]:process.env[flag]};
 t.after(()=>{for(const [k,v] of Object.entries(initial))if(v===undefined)delete process.env[k];else process.env[k]=v});
 process.env[key]="test-only";
 delete process.env[flag];
 const calls=[];
 let payload;
 t.mock.method(globalThis,"fetch",async(url,init)=>{
  calls.push([url,init]);
  if(payload===null)throw Error("network unavailable");
  return Response.json(payload);
 });
 assert.equal(modelAvailable(),false);
 assert.equal(await classify("test"),undefined);
 assert.equal(calls.length,0);
 process.env[flag]="true";
 const completed=text=>({status:"completed",output:[{type:"message",content:[{type:"output_text",text}]}]});
 payload=completed('{"topic":"attention"}');
 const question="Where should I focus?";
 const topic=await classify(question,"operations");
 assert.equal(topic,"attention");
 assert.match(answer(report,question,undefined,topic).text,/3 invoices/);
 const [url,init]=calls[0];
 assert.equal(url,"https://api.openai.com/v1/responses");
 const body=JSON.parse(init.body);
 assert.deepEqual(JSON.parse(body.input),{question,previous:"operations"});
 assert.equal(body.store,false);
 assert.equal(body.tools,undefined);
 assert.equal(init.redirect,"error");
 for(payload of [completed('{"topic":"ACCEPT"}'),completed('{"topic":"finance","text":"invented"}'),
  completed("invalid"),{status:"incomplete"},null])assert.equal(await classify("Question"),undefined);
});
