import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {runRestrictedNoticeRecovery} from "../../lib/enterprise/restricted-notice-runtime.mjs";
import {persistRecoveryHealth} from "../../lib/enterprise/recovery-health.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("restricted recovery caller can execute only controlled functions",async()=>{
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

 INSERT INTO wgos.genesis_brand_scope VALUES('a','scope');
 INSERT INTO wgos.genesis_scopes VALUES('scope',true,'COMMERCIAL');`);

 await pg.exec("ALTER TABLE wgos.notification_events DROP CONSTRAINT notification_events_payload_check");
 await pg.exec(readFileSync("database/security/067-genesis-recovery-service.sql","utf8"));
 await pg.exec("CREATE FUNCTION wgos.genesis_reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $body$ BEGIN RAISE EXCEPTION 'immutable'; END; $body$");
 await pg.exec(readFileSync("database/security/068-genesis-recovery-health.sql","utf8"));
 for(const table of ["genesis_automation_control","genesis_workflow_grants","genesis_brand_scope","genesis_scopes","genesis_recovery_grants","genesis_notice_recovery"]){
 await pg.exec("ALTER TABLE wgos."+table+" ENABLE ROW LEVEL SECURITY; ALTER TABLE wgos."+table+" FORCE ROW LEVEL SECURITY");
 }
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 assert.equal((await runRestrictedNoticeRecovery(sql,{enabled:true})).status,"UNAVAILABLE");
 await pg.exec("SET ROLE wgos_genesis_recovery_caller");
 try{
 await assert.rejects(()=>pg.query("SELECT * FROM wgos.genesis_recovery_health"));
 const start={component:"genesis_notice_recovery",runId:id,phase:"STARTED",status:"STARTED"};
 const finish={...start,phase:"FINISHED",status:"COMPLETE",durationMs:5,examined:1,restored:1,held:0,httpStatus:200};
 await assert.rejects(()=>persistRecoveryHealth(sql,finish));
 await persistRecoveryHealth(sql,start);
 await assert.rejects(()=>persistRecoveryHealth(sql,start));
 await persistRecoveryHealth(sql,finish);
 await assert.rejects(()=>persistRecoveryHealth(sql,finish));
 await assert.rejects(()=>pg.query("SELECT * FROM wgos.outbox_events"));
 await assert.rejects(()=>pg.query("INSERT INTO wgos.notification_events(brand_id) VALUES('a')"));
 assert.equal((await pg.query("SELECT * FROM wgos.recovery_discover(51)")).rows.length,0);
 assert.equal((await pg.query("SELECT * FROM wgos.recovery_discover(1)")).rows.length,1);
 assert.equal((await pg.query("SELECT * FROM wgos.recovery_restore($1,'b')",[id])).rows.length,0);
 assert.deepEqual(await runRestrictedNoticeRecovery(sql,{enabled:true,limit:1}),{status:"COMPLETE",examined:1,restored:1,held:0,externalExecution:false});
 assert.equal((await pg.query("SELECT * FROM wgos.recovery_restore($1,'a')",[id])).rows.length,0);
 assert.deepEqual(await runRestrictedNoticeRecovery(sql,{enabled:true,limit:1}),{status:"COMPLETE",examined:0,restored:0,held:0,externalExecution:false});
 }finally{await pg.exec("RESET ROLE")}
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.notification_events")).rows[0].n,1);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.genesis_recovery_health")).rows[0].n,2);
 await assert.rejects(()=>pg.query("UPDATE wgos.genesis_recovery_health SET status='STARTED'"));
 }finally{await pg.close()}
});
