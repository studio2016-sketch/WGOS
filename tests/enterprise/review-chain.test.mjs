import test from "node:test";
import assert from "node:assert/strict";
import {readExistingOwner} from "../../lib/enterprise/existing-owner.mjs";
import {composeExecutiveSnapshot} from "../../lib/enterprise/executive-compose.mjs";
import {reviewScenario} from "../../lib/enterprise/review-scenarios.mjs";
import {assessCampaign} from "../../lib/enterprise/marketing-intelligence.ts";
const input={brandId:"a",onHand:20,reserved:5,inboundConfirmed:3,dailyDemand:4,leadDays:5,safetyUnits:10,unitCostCents:500};
const owner={auth_user_id:"actor",role:"OWNER",active:true};
const row={brand_id:"a",project_records:"1",non_archived_opportunities:"2",approval_records:"0",workflow_run_records:"0",invoice_records:"3"};
function chain({session={user:{id:"actor"}},ownerRows=[owner],snapshotRows=[row],scope='["a"]'}={}) {
 const calls=[];
 const sql=async(parts,...params)=>{
  const q=parts.join("?");assert.match(q,/^\s*SELECT\b/i);assert.doesNotMatch(q,/\b(INSERT|UPDATE|DELETE)\b/i);
  calls.push(params);
  if(calls.length===1){assert.deepEqual(params,["actor"]);return ownerRows;}
  if(calls.length===2){assert.deepEqual(params,["a","actor"]);return snapshotRows;}
  throw Error("unexpected query");
 };
 const getSnapshot=brandId=>composeExecutiveSnapshot({getOwner:()=>readExistingOwner(session,sql),sql,configuredScope:scope},brandId);
 return {calls,run:()=>reviewScenario({getSnapshot,assessCampaign},"a","inventory",input)};
}
test("complete owner-to-scenario chain is read-only",async()=>{const c=chain();const r=await c.run();assert.equal(r.metrics.estimatedReplenishmentUnits,12);assert.equal(r.evidenceVerified,false);assert.equal(c.calls.length,2)});
test("missing session stops chain before database",async()=>{const c=chain({session:null});assert.equal(await c.run(),null);assert.equal(c.calls.length,0)});
test("unknown owner stops before snapshot query",async()=>{const c=chain({ownerRows:[]});assert.equal(await c.run(),null);assert.equal(c.calls.length,1)});
test("unapproved brand stops before database",async()=>{const c=chain({scope:'["b"]'});assert.equal(await c.run(),null);assert.equal(c.calls.length,0)});
test("revoked owner or uncontrolled brand denied by snapshot",async()=>{const c=chain({snapshotRows:[]});assert.equal(await c.run(),null);assert.equal(c.calls.length,2)});
test("wrong brand in database response fails closed",async()=>{const c=chain({snapshotRows:[{...row,brand_id:"b"}]});await assert.rejects(c.run(),/INVALID_SNAPSHOT_RESULT/)});
