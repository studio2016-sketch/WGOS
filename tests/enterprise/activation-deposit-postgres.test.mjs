import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {verifyActivationDeposit} from "../../lib/enterprise/activation-deposit.mjs";
import {activateProjectAtomically} from "../../lib/enterprise/atomic-activation.mjs";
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
 await pg.exec(`ALTER TABLE wgos.proposals ADD COLUMN organization_id uuid, ADD COLUMN opportunity_id uuid;
 CREATE TABLE wgos.opportunities(id uuid PRIMARY KEY,brand_id text,title text,owner_subject text,stage text,updated_at timestamptz);
 CREATE TABLE wgos.projects(id uuid DEFAULT gen_random_uuid(),brand_id text,organization_id uuid,opportunity_id uuid,proposal_id uuid,title text,status text,owner_subject text);
 CREATE UNIQUE INDEX project_proposal ON wgos.projects(proposal_id) WHERE proposal_id IS NOT NULL;
 CREATE TABLE wgos.audit_events(actor_subject text,action text,entity_type text,entity_id text,metadata jsonb CHECK(metadata IS NULL));
 INSERT INTO wgos.opportunities VALUES('00000000-0000-0000-0000-000000000005','a','Test','owner','OPEN',now());
 UPDATE wgos.proposals SET opportunity_id='00000000-0000-0000-0000-000000000005';`);
 const activate=()=>activateProjectAtomically(sql,agreement,"a","fixture");
 await assert.rejects(activate);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.projects")).rows[0].n,0);
 assert.equal((await pg.query("SELECT stage FROM wgos.opportunities")).rows[0].stage,"OPEN");
 await pg.exec("ALTER TABLE wgos.audit_events DROP CONSTRAINT audit_events_metadata_check");
 await pg.exec("UPDATE wgos.opportunities SET brand_id='b'");
 await assert.rejects(activate);
 await pg.exec("UPDATE wgos.opportunities SET brand_id='a'");
 const first=await activate(),second=await activate();
 assert.equal(first.id,second.id);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.projects")).rows[0].n,1);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.audit_events")).rows[0].n,1);
 assert.equal((await pg.query("SELECT stage FROM wgos.opportunities")).rows[0].stage,"WON");
 }finally{await pg.close()}
});
