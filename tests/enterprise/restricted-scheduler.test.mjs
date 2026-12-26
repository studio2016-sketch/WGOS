import test from "node:test";
import assert from "node:assert/strict";
import {restrictedOperationsGate} from "../../lib/enterprise/restricted-scheduler.mjs";
for(const [name,rows,allowed,mode] of [["paused",[{"paused":true,"revision":1}],false,"PAUSED"],["enabled",[{"paused":false,"revision":2}],true,"ENABLED"],["wrong role or no policy",[],false,"UNAVAILABLE"],["invalid",[{"paused":"false","revision":1}],false,"UNAVAILABLE"],["missing connection",null,false,"UNAVAILABLE"]])test(name,async()=>{const r=await restrictedOperationsGate(async parts=>{const q=parts.join("");assert.ok(q.includes("NOT r.rolbypassrls"));assert.ok(q.includes("current_user='wgos_genesis_scheduler'"));if(rows===null)throw Error("db");return rows});assert.equal(r.allowed,allowed);assert.equal(r.mode,mode);});
