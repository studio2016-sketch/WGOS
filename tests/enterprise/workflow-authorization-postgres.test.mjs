import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {claimAuthorizedWorkflowEvent} from "../../lib/enterprise/workflow-authorization.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("persistent workflow authorization and single claim in actual SQL",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.outbox_events(id uuid PRIMARY KEY,brand_id text,topic text,payload jsonb,status text,attempt_count int,next_attempt_at timestamptz,last_error text);
 CREATE TABLE wgos.genesis_automation_control(control_id text,paused boolean);
 CREATE TABLE wgos.genesis_workflow_grants(brand_id text,topic text,active boolean,valid_from timestamptz,valid_through timestamptz,approved_by text);
 CREATE TABLE wgos.app_users(auth_user_id text,active boolean,role text);
 CREATE TABLE wgos.genesis_brand_scope(brand_id text,scope_id text);
 CREATE TABLE wgos.genesis_scopes(scope_id text,active boolean,scope_class text);
 INSERT INTO wgos.outbox_events VALUES('${id}','a','PROPOSAL_ACCEPTED','{}','PENDING',0,now()-interval '1 minute',NULL);
 INSERT INTO wgos.genesis_automation_control VALUES('OPERATIONS_CRON',false);
 INSERT INTO wgos.genesis_workflow_grants VALUES('a','PROPOSAL_ACCEPTED',true,now()-interval '1 hour',now()+interval '1 hour','owner');
 INSERT INTO wgos.app_users VALUES('owner',true,'OWNER');
 INSERT INTO wgos.genesis_brand_scope VALUES('a','scope');
 INSERT INTO wgos.genesis_scopes VALUES('scope',true,'COMMERCIAL');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 for(const mutation of [
 "UPDATE wgos.genesis_automation_control SET paused=true",
 "UPDATE wgos.genesis_workflow_grants SET active=false",
 "UPDATE wgos.genesis_workflow_grants SET valid_through=now()-interval '1 second'",
 "UPDATE wgos.genesis_workflow_grants SET brand_id='b'",
 "UPDATE wgos.genesis_workflow_grants SET topic='PAYMENT_CONFIRMED'",
 "UPDATE wgos.app_users SET active=false",
 "UPDATE wgos.genesis_scopes SET scope_class='CHARITABLE'",
 "UPDATE wgos.genesis_scopes SET active=false",
 "UPDATE wgos.outbox_events SET next_attempt_at=now()+interval '1 hour'"
 ]){
 await pg.exec("BEGIN;"+mutation);
 try{assert.equal(await claimAuthorizedWorkflowEvent(sql,id),null,mutation);
 assert.equal((await pg.query("SELECT attempt_count FROM wgos.outbox_events")).rows[0].attempt_count,0)}
 finally{await pg.exec("ROLLBACK")}
 }
 const results=await Promise.all([claimAuthorizedWorkflowEvent(sql,id),claimAuthorizedWorkflowEvent(sql,id)]);
 assert.equal(results.filter(Boolean).length,1);
 assert.deepEqual((await pg.query("SELECT status,attempt_count FROM wgos.outbox_events")).rows,[{status:"PROCESSING",attempt_count:1}]);
 }finally{await pg.close()}
});
