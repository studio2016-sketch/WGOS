import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {recordWorkflowFailure} from "../../lib/enterprise/atomic-workflow-failure.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("atomic failure recording rolls back and does not repeat notification",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.outbox_events(id uuid PRIMARY KEY,brand_id text,status text,last_error text,topic text,payload jsonb);
 CREATE TABLE wgos.dead_letter_events(outbox_event_id uuid,topic text,payload jsonb,error text,resolved_at timestamptz);
 CREATE TABLE wgos.notification_events(id uuid DEFAULT gen_random_uuid(),brand_id text,recipient_subject text,channel text,event_type text,status text,payload jsonb CHECK(payload IS NULL));
 INSERT INTO wgos.outbox_events VALUES('${id}','a','PROCESSING',NULL,'PAYMENT_CONFIRMED','{}');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const record=(brand="a")=>recordWorkflowFailure(sql,id,brand,"private provider error");
 await assert.rejects(()=>record());
 assert.equal((await pg.query("SELECT status FROM wgos.outbox_events")).rows[0].status,"PROCESSING");
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.dead_letter_events")).rows[0].n,0);
 await pg.exec("ALTER TABLE wgos.notification_events DROP CONSTRAINT notification_events_payload_check");
 assert.equal(await record("b"),false);
 assert.equal(await record(),true);
 assert.equal(await record(),false);
 for(const table of ["dead_letter_events","notification_events"])assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos."+table)).rows[0].n,1);
 const row=(await pg.query("SELECT status,last_error FROM wgos.outbox_events")).rows[0];
 assert.deepEqual(row,{status:"FAILED",last_error:"WORKFLOW_RECONCILIATION_REQUIRED"});
 assert.equal((await pg.query("SELECT payload FROM wgos.notification_events")).rows[0].payload.error,row.last_error);
 }finally{await pg.close()}
});
