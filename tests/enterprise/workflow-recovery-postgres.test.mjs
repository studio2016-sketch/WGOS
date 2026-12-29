import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {inspectWorkflowRecovery} from "../../lib/enterprise/workflow-recovery.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("recovery diagnosis reads actual SQL without replaying uncertain operations",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.app_users(auth_user_id text,active boolean,role text);
 CREATE TABLE wgos.outbox_events(id uuid,brand_id text,status text,topic text);
 CREATE TABLE wgos.dead_letter_events(outbox_event_id uuid,resolved_at timestamptz);
 CREATE TABLE wgos.notification_events(brand_id text,event_type text,channel text,recipient_subject text,payload jsonb);
 INSERT INTO wgos.app_users VALUES('owner',true,'OWNER');
 INSERT INTO wgos.outbox_events VALUES('${id}','a','FAILED','PAYMENT_CONFIRMED');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const deps={getOwner:async()=>({actorId:"owner"}),configuredActorId:"owner",sql};
 const review=(brand="a",d=deps)=>inspectWorkflowRecovery(d,id,brand);
 assert.equal((await review()).recommendation,"REVIEW_MISSING_EXCEPTION_RECORDS");
 assert.equal((await review("b")).status,"UNAVAILABLE");
 assert.equal((await review("a",{...deps,configuredActorId:"other"})).status,"UNAVAILABLE");
 await pg.exec(`INSERT INTO wgos.dead_letter_events VALUES('${id}',NULL);
 INSERT INTO wgos.notification_events VALUES('a','WORKFLOW_FAILED','IN_APP','OWNER','{"outbox_event_id":"${id}"}');`);
 assert.equal((await review()).recommendation,"RECONCILE_BUSINESS_OUTCOME");
 await pg.exec("INSERT INTO wgos.dead_letter_events SELECT * FROM wgos.dead_letter_events");
 assert.equal((await review()).recommendation,"RECONCILE_DUPLICATE_EXCEPTION_RECORDS");
 await pg.exec("UPDATE wgos.outbox_events SET status='PROCESSING'");
 const result=await review();assert.equal(result.recommendation,"VERIFY_IN_FLIGHT_OUTCOME");assert.equal(result.replayAuthorized,false);
 await pg.exec("UPDATE wgos.app_users SET active=false");
 assert.equal((await review()).status,"UNAVAILABLE");
 }finally{await pg.close()}
});
