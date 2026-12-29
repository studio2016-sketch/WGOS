import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {masterRecoveryHealth} from "../../lib/enterprise/master-recovery-health.mjs";
test("master recovery health counts overlapping unfinished runs and denies unauthorized reads",async()=>{
 const pg=new PGlite();try{
 await pg.exec(`CREATE SCHEMA wgos;CREATE TABLE wgos.app_users(auth_user_id text,active boolean,role text);
 CREATE TABLE wgos.genesis_master_audit(id uuid DEFAULT gen_random_uuid(),actor_id text,action text);
 CREATE TABLE wgos.genesis_recovery_health(run_id text,phase text,status text,recorded_at timestamptz,restored int);
 INSERT INTO wgos.app_users VALUES('owner',true,'OWNER');
 INSERT INTO wgos.genesis_recovery_health VALUES('old','STARTED','STARTED',now()-interval '1 hour',NULL),('new','STARTED','STARTED',now()-interval '1 minute',NULL),('new','FINISHED','COMPLETE',now(),1);`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const deps={getOwner:async()=>({actorId:"owner"}),configuredActorId:"owner",sql};
 assert.equal((await masterRecoveryHealth({...deps,configuredActorId:"other"})).status,"UNAVAILABLE");
 const result=await masterRecoveryHealth(deps);assert.equal(result.status,"RECOVERY_HEALTH_READY");assert.equal(result.started,2);assert.equal(result.finished,1);assert.equal(result.overdue,1);assert.equal(result.restored,1);
 await pg.exec("UPDATE wgos.app_users SET active=false");assert.equal((await masterRecoveryHealth(deps)).status,"UNAVAILABLE");
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.genesis_master_audit")).rows[0].n,1);
 }finally{await pg.close()}
});
