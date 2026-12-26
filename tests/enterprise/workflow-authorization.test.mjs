import test from "node:test";
import assert from "node:assert/strict";
import {claimAuthorizedWorkflowEvent} from "../../lib/enterprise/workflow-authorization.mjs";
const id="00000000-0000-0000-0000-000000000001";
for(const [name,rows,ok] of [["authorized",[{"id":"00000000-0000-0000-0000-000000000001","brand_id":"fixture","topic":"PROPOSAL_ACCEPTED"}],true],["no grant",[],true],["wrong id",[{"id":"wrong"}],false],["duplicate",[{"id":"00000000-0000-0000-0000-000000000001"},{"id":"00000000-0000-0000-0000-000000000001"}],false]])test(name,async()=>{const run=()=>claimAuthorizedWorkflowEvent(async(parts,...args)=>{const q=parts.join("?");for(const s of ["g.brand_id=e.brand_id","g.topic=e.topic","NOT c.paused","g.valid_through>now()","s.scope_class='COMMERCIAL'","e.status='PENDING'"])assert.ok(q.includes(s));assert.equal(args[0],id);return rows},id);if(ok){const r=await run();if(!rows.length)assert.equal(r,null);}else await assert.rejects(run);});
test("invalid id",()=>assert.rejects(()=>claimAuthorizedWorkflowEvent(async()=>{throw Error("SQL called")},"bad"),/INVALID_EVENT_ID/));
test("database unavailable",()=>assert.rejects(()=>claimAuthorizedWorkflowEvent(async()=>{throw Error("DB unavailable")},id),/DB unavailable/));
