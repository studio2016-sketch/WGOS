import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {deliverOwnerAlerts} from "../../lib/owner-inbound.mjs";
const tid="00000000-0000-4000-8000-000000000001",mid="00000000-0000-4000-8000-000000000002",later="00000000-0000-4000-8000-000000000003";
const opts={enabled:true,origin:"https://wgos.app",authorizeSend:async()=>true,messageId:mid};
async function fixture(fn){
 const pg=new PGlite();try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.brands(id text PRIMARY KEY,name text);
 CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,email text,active boolean,role text);
 CREATE TABLE wgos.brand_memberships(brand_id text,auth_user_id text,active boolean,membership_role text);
 CREATE TABLE wgos.communication_threads(id uuid PRIMARY KEY,brand_id text,status text);
 CREATE TABLE wgos.communication_messages(id uuid PRIMARY KEY,thread_id uuid,direction text,occurred_at timestamptz DEFAULT now());
 INSERT INTO wgos.brands VALUES('a','A'),('b','B');
 INSERT INTO wgos.app_users VALUES('owner','owner@example.test',true,'OWNER');
 INSERT INTO wgos.communication_threads VALUES('${tid}','a','OPEN');`);
 await pg.exec(readFileSync(new URL("../../database/migrations/069-owner-inbound-response.sql",import.meta.url),"utf8"));
 await pg.exec(`INSERT INTO wgos.owner_inbound_routes VALUES('a','owner','owner@example.test',true,'approval-1');
 INSERT INTO wgos.communication_messages VALUES('${mid}','${tid}','INBOUND',now()-interval '1 minute');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const status=async()=> (await pg.query("SELECT status FROM wgos.owner_inbound_deliveries WHERE message_id=$1",[mid])).rows[0]?.status;
 await fn({pg,sql,status});
 }finally{await pg.close()}
}
test("notifications fail closed without an enabled central control plane",async()=>{
 let queries=0,sends=0;
 for(const patch of [{authorizeSend:undefined},{authorizeSend:async()=>false},{authorizeSend:async()=>{throw Error("db unavailable")}},{enabled:false},{origin:"https://other.example.test"},{messageId:"bad"}]){
  assert.deepEqual(await deliverOwnerAlerts(async()=>{queries++;return []},async()=>{sends++},{...opts,...patch}),{sent:0,uncertain:0});
 }
 assert.equal(queries,0);assert.equal(sends,0);
});
for(const [name,change] of [
 ["closed thread","UPDATE wgos.communication_threads SET status='DELETED'"],
 ["superseded inquiry",`INSERT INTO wgos.communication_messages VALUES('${later}','${tid}','OUTBOUND',now())`],
 ["decided inquiry","UPDATE wgos.owner_inbound_events SET response_mode='PERSONAL'"],
 ["revoked route","UPDATE wgos.owner_inbound_routes SET active=false"],
 ["inactive recipient","UPDATE wgos.app_users SET active=false"]
])test(name+" is never dispatched",()=>fixture(async({pg,sql,status})=>{
 await pg.exec(change);let sends=0;
 assert.deepEqual(await deliverOwnerAlerts(sql,async()=>{sends++;return {messageId:"fixture"}},opts),{sent:0,uncertain:0});
 assert.equal(sends,0);assert.equal(await status(),"PENDING");
}));
for(const [name,change] of [
 ["approval changed after claim","UPDATE wgos.owner_inbound_routes SET approval_ref='approval-2'"],
 ["route revoked after claim","UPDATE wgos.owner_inbound_routes SET active=false"],
 ["recipient changed after claim","UPDATE wgos.owner_inbound_routes SET verified_email='different@example.test';UPDATE wgos.app_users SET email='different@example.test'"],
 ["conversation closed after claim","UPDATE wgos.communication_threads SET status='DELETED'"]
])test(name+" is held rather than sent or retried",()=>fixture(async({pg,sql,status})=>{
 let checks=0,sends=0;
 const authorizeSend=async()=>{if(++checks===2)await pg.exec(change);return true};
 const send=async()=>{sends++;return {messageId:"fixture"}};
 assert.deepEqual(await deliverOwnerAlerts(sql,send,{...opts,authorizeSend}),{sent:0,uncertain:1});
 assert.equal(await status(),"RECONCILIATION_REQUIRED");
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:0,uncertain:0});assert.equal(sends,0);
}));
test("pause asserted after claim prevents provider dispatch",()=>fixture(async({sql,status})=>{
 let checks=0,sends=0;
 assert.deepEqual(await deliverOwnerAlerts(sql,async()=>{sends++;return {messageId:"fixture"}},{...opts,authorizeSend:async()=>++checks===1}),{sent:0,uncertain:1});
 assert.equal(sends,0);assert.equal(await status(),"RECONCILIATION_REQUIRED");
}));
test("expired claims become reconciliation holds; recent claims are never retried",()=>fixture(async({pg,sql,status})=>{
 let sends=0;const send=async()=>{sends++;return {messageId:"fixture"}};
 await pg.exec("UPDATE wgos.owner_inbound_deliveries SET status='SENDING',updated_at=now()");
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:0,uncertain:0});assert.equal(await status(),"SENDING");
 await pg.exec("UPDATE wgos.owner_inbound_deliveries SET updated_at=now()-interval '31 minutes'");
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:0,uncertain:1});assert.equal(await status(),"RECONCILIATION_REQUIRED");
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:0,uncertain:0});assert.equal(sends,0);
}));
test("successful acceptance is recorded once with no customer content in the alert",()=>fixture(async({sql,status})=>{
 let sends=0;
 const send=async x=>{sends++;assert.equal(x.to,"owner@example.test");assert.ok(x.body.includes(tid));assert.ok(x.body.includes("No customer content"));return {messageId:"fixture"}};
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:1,uncertain:0});assert.equal(await status(),"SENT");
 assert.deepEqual(await deliverOwnerAlerts(sql,send,opts),{sent:0,uncertain:0});assert.equal(sends,1);
}));
