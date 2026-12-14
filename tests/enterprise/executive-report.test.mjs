import test from "node:test";
import assert from "node:assert/strict";
import {composeExecutiveReport} from "../../lib/enterprise/executive-report.mjs";
const operation={brand_id:"a",project_records:"2",non_archived_opportunities:"3",approval_records:"1",workflow_run_records:"0",invoice_records:"2"};
const invoice={brand_id:"a",currency:"USD",invoice_records:"2",anomalous_records:"0",recorded_total_cents:"10000",recorded_due_cents:"5000"};
function fixture({owner={actorId:"owner"},scope='["a"]',ops=[operation],money=[invoice]}={}){
 let calls=0;
 const deps={getOwner:async()=>owner,configuredScope:scope,sql:async(parts,...args)=>{assert.deepEqual(args,["a","owner"]);assert.match(parts.join("?"),/^\s*WITH\b/i);calls++;return ops.map(row=>({...row,matched:"0",different:"0",unverified:row.invoice_records,invoice_groups:money}));}};
 return {run:()=>composeExecutiveReport(deps,"a"),calls:()=>calls};
}
test("combined authorized report preserves labels and exact amounts in one statement",async()=>{const x=fixture();const r=await x.run();assert.equal(r.operations.counts.invoice_records,"2");assert.equal(r.invoices.groups[0].recordedDueCents,"5000");assert.equal(r.actualProfitCents,null);assert.equal(r.externalExecution,false);assert.equal(r.consistency,"SINGLE_STATEMENT_SNAPSHOT");assert.equal(x.calls(),1)});
test("unapproved brand denied without queries",async()=>{const x=fixture({scope:'["b"]'});assert.equal(await x.run(),null);assert.equal(x.calls(),0)});
test("missing owner denied without queries",async()=>{const x=fixture({owner:null});assert.equal(await x.run(),null);assert.equal(x.calls(),0)});
test("first authorization denial halts report",async()=>{const x=fixture({ops:[]});assert.equal(await x.run(),null);assert.equal(x.calls(),1)});
test("missing currency evidence for counted invoices fails closed",async()=>assert.rejects(fixture({money:[]}).run(),/REPORT_CHANGED_RETRY/));
test("cross brand finance rejected",async()=>assert.rejects(fixture({money:[{...invoice,brand_id:"b"}]}).run(),/INVALID_INVOICE_EVIDENCE/));
test("concurrent invoice count change rejected",async()=>assert.rejects(fixture({money:[{...invoice,invoice_records:"1"}]}).run(),/REPORT_CHANGED_RETRY/));
test("empty authorized records distinct from denial",async()=>{const r=await fixture({ops:[{...operation,invoice_records:"0"}],money:[]}).run();assert.deepEqual(r.invoices.groups,[])});
test("unsupported currency amounts withheld",async()=>{const r=await fixture({money:[{...invoice,currency:"EUR",recorded_total_cents:null,recorded_due_cents:null}]}).run();assert.equal(r.invoices.groups[0].recordedTotalCents,null)});
test("financial anomaly withholds money",async()=>{const r=await fixture({money:[{...invoice,anomalous_records:"1"}]}).run();assert.equal(r.invoices.groups[0].recordedDueCents,null)});
test("database failure does not fabricate report",async()=>assert.rejects(composeExecutiveReport({getOwner:async()=>({actorId:"owner"}),configuredScope:'["a"]',sql:async()=>{throw Error("offline")}},"a"),/offline/));
