import test from "node:test";
import assert from "node:assert/strict";
import {appendStagingMasterRead} from "../../lib/enterprise/staging-master-audit.mjs";
import {masterDirectory} from "../../lib/enterprise/master-authority.mjs";
import {masterBusinessInventory} from "../../lib/enterprise/master-inventory.mjs";
import {masterWorkflowAttention} from "../../lib/enterprise/workflow-attention.mjs";
import {masterRecoveryHealth} from "../../lib/enterprise/master-recovery-health.mjs";
const id="00000000-0000-4000-8000-000000000001";
test("receipt query pins the actor, exact writer, forced RLS and required mapping policies",async()=>{
 assert.deepEqual(await appendStagingMasterRead(async(parts,...params)=>{
  assert.deepEqual(params,["fixture-master"]);
  const q=parts.join("");
  for(const token of ["current_user='wgos_stage_audit_writer'","session_user=current_user","current_database()='wgos_staging'","genesis_staging_audit_owner","genesis_append_only","staging_master_inspection","c.relforcerowsecurity","pg_get_expr","has_column_privilege","has_any_column_privilege","has_database_privilege","has_sequence_privilege","has_function_privilege","pg_attribute","NOT q.polpermissive","RETURNING id"])assert.ok(q.includes(token),token);
  return [{id}];
 },"fixture-master","fixture-master"),[{id}]);
});
test("wrong actor never queries writer",async()=>{
 let calls=0;
 assert.deepEqual(await appendStagingMasterRead(async()=>{calls++;return [{id}]},"other","fixture-master"),[]);
 assert.deepEqual(await appendStagingMasterRead(async()=>{calls++;return [{id}]},"",""),[]);
 assert.equal(calls,0);
});
test("missing, malformed or multiple receipts and errors fail closed",async()=>{
 for(const rows of [[],[{}],[{id:"invalid"}],[{id},{id}],null])assert.deepEqual(await appendStagingMasterRead(async()=>rows,"master","master"),[]);
 assert.deepEqual(await appendStagingMasterRead(async()=>{throw Error("fixture")},"master","master"),[]);
});
const health=[{started:"0",finished:"0",completed:"0",attention:"0",overdue:"0",restored:"0"}];
for(const [name,fn,rows,status] of [
 ["directory",masterDirectory,[],"MASTER_DIRECTORY_READY"],
 ["inventory",masterBusinessInventory,[],"MASTER_INVENTORY_READY"],
 ["attention",masterWorkflowAttention,[],"WORKFLOW_ATTENTION_READY"],
 ["health",masterRecoveryHealth,health,"RECOVERY_HEALTH_READY"]
]){
 test(name+" uses a separate receipt service without reader writes",async()=>{
  let reads=0,writes=0;
  const result=await fn({getOwner:async()=>({actorId:"master"}),configuredActorId:"master",sql:async(parts)=>{reads++;assert.ok(!parts.join("").includes("INSERT"));return rows;},auditRead:async(actor)=>{writes++;assert.equal(actor,"master");return [{id}];}});
  assert.equal(result.status,status);assert.equal(result.auditRef,id);assert.equal(reads,1);assert.equal(writes,1);
 });
 test(name+" withholds data if receipt cannot be recorded",async()=>{
  const result=await fn({getOwner:async()=>({actorId:"master"}),configuredActorId:"master",sql:async()=>rows,auditRead:async()=>[]});
  assert.equal(result.status,"UNAVAILABLE");
 });
 test(name+" rejects other owners before reading or auditing",async()=>{
  let calls=0;const result=await fn({getOwner:async()=>({actorId:"other"}),configuredActorId:"master",sql:async()=>{calls++;return rows;},auditRead:async()=>{calls++;return [{id}];}});
  assert.equal(result.status,"UNAVAILABLE");assert.equal(calls,0);
 });
}
