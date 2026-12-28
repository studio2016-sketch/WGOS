import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {deliverOwnerAlerts,chooseOwnerResponse} from "../../lib/owner-inbound.mjs";
test("owner inbound capture and dispatch isolate brands and hold uncertain sends",async()=>{
 const pg=new PGlite();try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.brands(id text PRIMARY KEY,name text);
 CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,email text,active boolean,role text);
 CREATE TABLE wgos.brand_memberships(brand_id text,auth_user_id text,active boolean,membership_role text);
 CREATE TABLE wgos.communication_threads(id uuid PRIMARY KEY,brand_id text,status text);
 CREATE TABLE wgos.communication_messages(id uuid PRIMARY KEY,thread_id uuid,direction text,occurred_at timestamptz DEFAULT now());
 INSERT INTO wgos.brands VALUES('a','A'),('b','B');
 INSERT INTO wgos.app_users VALUES('a-owner','a@example.test',true,'OWNER'),('b-owner','b@example.test',true,'OWNER'),('inactive','inactive@example.test',false,'OWNER');
 INSERT INTO wgos.communication_threads VALUES('00000000-0000-4000-8000-000000000001','a','OPEN');`);
 await pg.exec(readFileSync("database/migrations/069-owner-inbound-response.sql","utf8"));
 await pg.exec(`INSERT INTO wgos.owner_inbound_routes VALUES('a','a-owner','a@example.test',true,'fixture'),('b','b-owner','b@example.test',true,'fixture'),('a','inactive','inactive@example.test',true,'fixture');
 INSERT INTO wgos.communication_messages(id,thread_id,direction) VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','INBOUND');`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const id="00000000-0000-4000-8000-000000000002",thread="00000000-0000-4000-8000-000000000001";
 const calls=[];const send=async x=>{calls.push(x);return {messageId:"provider-1"}};
 assert.deepEqual(await deliverOwnerAlerts(sql,send,{enabled:true,origin:"https://wgos.app",authorizeSend:async()=>true,messageId:id}),{sent:1,uncertain:0});
 assert.equal(calls[0].to,"a@example.test");assert.ok(calls[0].body.includes(thread));
 assert.deepEqual(await deliverOwnerAlerts(sql,send,{enabled:true,origin:"https://wgos.app",authorizeSend:async()=>true,messageId:id}),{sent:0,uncertain:0});
 assert.equal(await chooseOwnerResponse(sql,{threadId:thread,messageId:id,actorId:"b-owner",mode:"AI_DRAFT"}),false);
 assert.equal(await chooseOwnerResponse(sql,{threadId:thread,messageId:id,actorId:"a-owner",mode:"AI_DRAFT"}),true);
 assert.equal(await chooseOwnerResponse(sql,{threadId:thread,messageId:id,actorId:"a-owner",mode:"PERSONAL"}),false);
 await pg.exec(`INSERT INTO wgos.communication_messages(id,thread_id,direction) VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','INBOUND');`);
 assert.deepEqual(await deliverOwnerAlerts(sql,async()=>{throw Error("provider uncertain")},{enabled:true,origin:"https://wgos.app",authorizeSend:async()=>true}),{sent:0,uncertain:1});
 assert.deepEqual(await deliverOwnerAlerts(sql,send,{enabled:true,origin:"https://wgos.app",authorizeSend:async()=>true}),{sent:0,uncertain:0});
 }finally{await pg.close()}
});
