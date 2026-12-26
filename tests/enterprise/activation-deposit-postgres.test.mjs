import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {verifyActivationDeposit} from "../../lib/enterprise/activation-deposit.mjs";
const agreement="00000000-0000-0000-0000-000000000001";
test("actual SQL deposit gate rejects unsafe financial evidence",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.proposals(id uuid PRIMARY KEY,brand_id text,version int,deposit_amount numeric,currency char(3));
 CREATE TABLE wgos.accepted_snapshots(id uuid PRIMARY KEY,proposal_id uuid,proposal_version int,deposit_amount numeric,snapshot jsonb);
 CREATE TABLE wgos.agreements(id uuid PRIMARY KEY,proposal_id uuid,snapshot_id uuid,proposal_version int,status text);
 CREATE TABLE wgos.payments(id uuid PRIMARY KEY,proposal_id uuid,snapshot_id uuid,amount numeric,currency char(3),status text,provider text,provider_external_id text,paid_at timestamptz);
 CREATE TABLE wgos.refund_events(payment_id uuid);
 INSERT INTO wgos.proposals VALUES('00000000-0000-0000-0000-000000000002','a',1,100,'USD');
 INSERT INTO wgos.accepted_snapshots VALUES('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002',1,100,'{"brandId":"a","currency":"USD"}');
 INSERT INTO wgos.agreements VALUES('${agreement}','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003',1,'SIGNED');
 INSERT INTO wgos.payments VALUES('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003',100,'USD','PAID','stripe','ref',now());`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const check=(brand="a")=>verifyActivationDeposit(sql,agreement,brand);
 assert.equal(await check(),true);
 assert.equal(await check("b"),false);
 for(const mutation of [
 "UPDATE wgos.payments SET currency='EUR'",
 "UPDATE wgos.payments SET amount=99.99",
 "UPDATE wgos.payments SET snapshot_id=gen_random_uuid()",
 "UPDATE wgos.payments SET provider_external_id=''",
 "UPDATE wgos.payments SET paid_at=NULL",
 "UPDATE wgos.agreements SET status='DRAFT'",
 "UPDATE wgos.proposals SET version=2",
 "UPDATE wgos.accepted_snapshots SET snapshot=snapshot-'currency'",
 "UPDATE wgos.proposals SET currency='EUR'; UPDATE wgos.payments SET currency='EUR'",
 "INSERT INTO wgos.refund_events SELECT id FROM wgos.payments",
 "INSERT INTO wgos.payments SELECT gen_random_uuid(),proposal_id,gen_random_uuid(),amount,currency,status,provider,provider_external_id,paid_at FROM wgos.payments",
 "INSERT INTO wgos.payments SELECT gen_random_uuid(),proposal_id,snapshot_id,amount,currency,status,provider,provider_external_id,paid_at FROM wgos.payments"
 ]){
 await pg.exec("BEGIN;"+mutation);
 try{assert.equal(await check(),false,mutation)}finally{await pg.exec("ROLLBACK")}
 }
 assert.equal(await check(),true);
 }finally{await pg.close()}
});
