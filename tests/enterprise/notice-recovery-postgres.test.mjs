import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {restoreMissingFailureNotice} from "../../lib/enterprise/notice-recovery.mjs";
import {runNoticeRecoveryBatch} from "../../lib/enterprise/notice-recovery-service.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("narrow notice recovery is gated, atomic and repeat safe",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.outbox_events(id uuid PRIMARY KEY,brand_id text,status text,topic text);
 CREATE TABLE wgos.dead_letter_events(outbox_event_id uuid,resolved_at timestamptz);
 CREATE TABLE wgos.notification_events(id uuid DEFAULT gen_random_uuid(),brand_id text,recipient_subject text,channel text,event_type text,status text,payload jsonb CHECK(payload IS NULL));
 CREATE TABLE wgos.genesis_notice_recovery(event_id uuid PRIMARY KEY,brand_id text,actor_subject text,grant_revision bigint);
 CREATE TABLE wgos.genesis_recovery_grants(brand_id text,operation text,revision bigint,active boolean,valid_from timestamptz,valid_through timestamptz,approved_by text,PRIMARY KEY(brand_id,operation));
 CREATE TABLE wgos.genesis_automation_control(control_id text,paused boolean);
 CREATE TABLE wgos.genesis_workflow_grants(brand_id text,topic text,active boolean,valid_from timestamptz,valid_through timestamptz,approved_by text);
 CREATE TABLE wgos.app_users(auth_user_id text,active boolean,role text);
 CREATE TABLE wgos.genesis_brand_scope(brand_id text,scope_id text);
 CREATE TABLE wgos.genesis_scopes(scope_id text,active boolean,scope_class text);
 INSERT INTO wgos.outbox_events VALUES('${id}','a','FAILED','PAYMENT_CONFIRMED');
 INSERT INTO wgos.dead_letter_events VALUES('${id}',NULL);
 INSERT INTO wgos.genesis_automation_control VALUES('OPERATIONS_CRON',false);
 INSERT INTO wgos.genesis_workflow_grants VALUES('a','PAYMENT_CONFIRMED',true,now()-interval '1 hour',now()+interval '1 hour','owner');
 INSERT INTO wgos.app_users VALUES('owner',true,'OWNER');
 INSERT INTO wgos.genesis_recovery_grants VALUES('a','RESTORE_FAILURE_NOTICE',1,true,now()-interval '1 hour',now()+interval '1 hour','owner');
 CREATE ROLE wgos_genesis_notice_recovery;
 GRANT USAGE ON SCHEMA wgos TO wgos_genesis_notice_recovery;
 GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA wgos TO wgos_genesis_notice_recovery;
 INSERT INTO wgos.genesis_brand_scope VALUES('a','scope');
 INSERT INTO wgos.genesis_scopes VALUES('scope',true,'COMMERCIAL');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const restore=async(brand="a",enabled=true)=>{
 await pg.exec("SET ROLE wgos_genesis_notice_recovery");
 try{return await restoreMissingFailureNotice(sql,id,brand,"system:notice-recovery",enabled)}
 finally{await pg.exec("RESET ROLE")}
 };
 assert.equal(await restoreMissingFailureNotice(sql,id,"a","system:notice-recovery",true),false);
 assert.equal(await restoreMissingFailureNotice(sql,id,"a","system:fixture",true),false);
 assert.equal(await restore("a",false),false);
 assert.equal(await restore("b"),false);
 await assert.rejects(()=>restore());
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.genesis_notice_recovery")).rows[0].n,0);
 await pg.exec("ALTER TABLE wgos.notification_events DROP CONSTRAINT notification_events_payload_check");
 for(const mutation of ["DELETE FROM wgos.genesis_recovery_grants","UPDATE wgos.genesis_recovery_grants SET active=false","UPDATE wgos.genesis_recovery_grants SET valid_through=now()-interval '1 second'","UPDATE wgos.genesis_recovery_grants SET brand_id='b'","UPDATE wgos.genesis_recovery_grants SET approved_by='missing'","UPDATE wgos.genesis_automation_control SET paused=true","UPDATE wgos.genesis_workflow_grants SET active=false","UPDATE wgos.genesis_scopes SET scope_class='CHARITABLE'","UPDATE wgos.outbox_events SET status='PROCESSING'","DELETE FROM wgos.dead_letter_events","INSERT INTO wgos.dead_letter_events SELECT * FROM wgos.dead_letter_events"]){
 await pg.exec("BEGIN;"+mutation);try{assert.equal(await restore(),false,mutation)}finally{await pg.exec("ROLLBACK")}
 }
 assert.equal((await runNoticeRecoveryBatch(sql,{enabled:false})).status,"DISABLED");
 await pg.exec("SET ROLE wgos_genesis_notice_recovery");
 try{
 assert.deepEqual(await runNoticeRecoveryBatch(sql,{enabled:true,limit:1}),{status:"COMPLETE",examined:1,restored:1,held:0,externalExecution:false});
 assert.deepEqual(await runNoticeRecoveryBatch(sql,{enabled:true,limit:1}),{status:"COMPLETE",examined:0,restored:0,held:0,externalExecution:false});
 }finally{await pg.exec("RESET ROLE")}
 assert.equal(await restore(),false);
 for(const table of ["notification_events","genesis_notice_recovery"])assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos."+table)).rows[0].n,1);
 assert.equal((await pg.query("SELECT status FROM wgos.outbox_events")).rows[0].status,"FAILED");
 assert.equal(String((await pg.query("SELECT grant_revision FROM wgos.genesis_notice_recovery")).rows[0].grant_revision),"1");
 }finally{await pg.close()}
});
