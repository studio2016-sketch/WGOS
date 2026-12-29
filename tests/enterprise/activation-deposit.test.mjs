import test from "node:test";
import assert from "node:assert/strict";
import {verifyActivationDeposit} from "../../lib/enterprise/activation-deposit.mjs";
const id="00000000-0000-0000-0000-000000000001";
for(const [name,rows,expected] of [["ready",[{"id":"00000000-0000-0000-0000-000000000001","ready":true}],true],["hold",[{"id":"00000000-0000-0000-0000-000000000001","ready":false}],false],["null",[{"id":"00000000-0000-0000-0000-000000000001","ready":null}],false],["missing",[],false],["wrong id",[{"id":"other","ready":true}],false],["duplicate",[{"id":"00000000-0000-0000-0000-000000000001","ready":true},{"id":"00000000-0000-0000-0000-000000000001","ready":true}],false]])test(name,async()=>assert.equal(await verifyActivationDeposit(async(parts,...args)=>{const q=parts.join("?");for(const s of ["x.snapshot_id=s.id","trim(x.currency)=trim(p.currency)","HAVING count(*)>1","p.deposit_amount=s.deposit_amount","p.brand_id=?"])assert.ok(q.includes(s));assert.deepEqual(args,[id,"fixture"]);return rows},id,"fixture"),expected));
test("invalid id",async()=>assert.equal(await verifyActivationDeposit(async()=>{throw Error("unexpected")},"bad","fixture"),false));
