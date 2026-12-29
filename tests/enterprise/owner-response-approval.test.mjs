import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {recordResponseApproval,validApprovalRequest} from "../../lib/owner-response-approval.mjs";
const threadId="00000000-0000-4000-8000-000000000001",messageId="00000000-0000-4000-8000-000000000002";
const body="Hello,\n\nThank you for the inquiry. We will review availability.";
const preview={action:"PREVIEW",messageId,body};
test("approval request requires exact explicit confirmation and bounded body",()=>{
 assert.equal(validApprovalRequest(threadId,preview),true);
 assert.equal(validApprovalRequest(threadId,{...preview,action:"APPROVE",confirmed:true,reviewHash:"a".repeat(64)}),true);
 for(const p of [{...preview,body:""},{...preview,body:"bad\u0000"},{...preview,body:"x".repeat(12001)},{...preview,action:"APPROVE",confirmed:false,reviewHash:"a".repeat(64)},{...preview,action:"APPROVE",confirmed:true,reviewHash:"bad"},{...preview,to:"other@example.test"}])assert.equal(validApprovalRequest(threadId,p),false);
});
async function fixture(fn){
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE ROLE wgos_stage_reader NOLOGIN;
 CREATE TABLE wgos.brands(id text PRIMARY KEY,name text);
 CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,email text,active boolean,role text);
 CREATE TABLE wgos.brand_memberships(brand_id text,auth_user_id text,active boolean,membership_role text);
 CREATE TABLE wgos.brand_experience_profiles(brand_id text PRIMARY KEY,sender_email text,sender_name text,reply_to_email text);
 CREATE TABLE wgos.communication_threads(id uuid PRIMARY KEY,brand_id text,status text,channel text,subject text,contact_id uuid,external_thread_ref text);
 CREATE TABLE wgos.communication_messages(id uuid PRIMARY KEY,thread_id uuid,direction text,occurred_at timestamptz DEFAULT now(),metadata jsonb NOT NULL DEFAULT '{}'::jsonb,body_ref text,sender_ref text,external_message_ref text);
 CREATE FUNCTION wgos.genesis_reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN RAISE EXCEPTION 'APPEND_ONLY' USING ERRCODE='42501';END$$;
 INSERT INTO wgos.brands VALUES('charmin','Charmin Greene'),('other','Other Business');
 INSERT INTO wgos.app_users VALUES('owner','owner@example.test',true,'OWNER'),('other','other@example.test',true,'OWNER');
 INSERT INTO wgos.communication_threads(id,brand_id,status,channel,subject) VALUES('${threadId}','charmin','OPEN','EMAIL','Performance inquiry');`);
 await pg.exec(readFileSync(new URL("../../database/migrations/069-owner-inbound-response.sql",import.meta.url),"utf8"));
 await pg.exec(`INSERT INTO wgos.owner_inbound_routes VALUES('charmin','owner','owner@example.test',true,'route-1'),('other','other','other@example.test',true,'route-2');
 INSERT INTO wgos.communication_messages(id,thread_id,direction,metadata,body_ref,sender_ref) VALUES('${messageId}','${threadId}','INBOUND','{"source":"PUBLIC_WEB_INQUIRY","inquiryContact":{"email":"customer@example.test"}}','Untrusted inquiry','customer@example.test');
 UPDATE wgos.owner_inbound_events SET response_mode='AI_DRAFT',decided_by='owner',decided_at=now();`);
 const ddl=readFileSync(new URL("../../database/verification/d03-7-staging-response-approvals.sql",import.meta.url),"utf8");
 await pg.exec(ddl.slice(ddl.indexOf("CREATE TABLE wgos.owner_response_approvals")).replace(/COMMIT;\s*$/,""));
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const perform=(request,actorId="owner")=>recordResponseApproval(sql,{threadId,actorId,request});
 const count=async()=>Number((await pg.query("SELECT count(*) FROM wgos.owner_response_approvals")).rows[0].count);
 await fn({pg,perform,count});
 }finally{await pg.close()}
}
test("preview has no writes; exact approval persists once and retries return the same immutable id",()=>fixture(async({pg,perform,count})=>{
 const review=await perform(preview);assert.ok(review);assert.equal(review.to,"customer@example.test");assert.equal(review.fromAddress,"booking@charmingreene.com");assert.equal(review.providerVerified,false);assert.equal(review.approvalId,null);assert.equal(await count(),0);
 const request={...preview,action:"APPROVE",confirmed:true,reviewHash:review.reviewHash};
 assert.equal(await perform({...request,body:"Changed body"}),null);
 const approved=await perform(request);assert.ok(approved?.approvalId);assert.equal(approved.body,body);assert.equal(approved.externalExecution,false);assert.equal(await count(),1);
 assert.deepEqual(await perform(request),approved);assert.equal(await count(),1);
 assert.equal(await perform({...preview,body:"Different version"}),null);
 await assert.rejects(pg.exec("UPDATE wgos.owner_response_approvals SET body='changed'"),/APPEND_ONLY/);
 await assert.rejects(pg.exec("DELETE FROM wgos.owner_response_approvals"),/APPEND_ONLY/);
 await assert.rejects(pg.exec("TRUNCATE wgos.owner_response_approvals"),/APPEND_ONLY/);
 assert.equal(Number((await pg.query("SELECT count(*) FROM wgos.communication_messages WHERE direction='OUTBOUND'")).rows[0].count),0);
}));
for(const [name,change] of [
 ["changed route","UPDATE wgos.owner_inbound_routes SET approval_ref='route-new' WHERE actor_id='owner'"],
 ["revoked route","UPDATE wgos.owner_inbound_routes SET active=false WHERE actor_id='owner'"],
 ["changed original body","UPDATE wgos.communication_messages SET body_ref='changed'"],
 ["changed recipient","UPDATE wgos.communication_messages SET sender_ref='changed@example.test'"],
 ["changed subject","UPDATE wgos.communication_threads SET subject='Changed subject'"],
 ["existing provider thread","UPDATE wgos.communication_threads SET external_thread_ref='remote'"],
 ["newer message", "INSERT INTO wgos.communication_messages(id,thread_id,direction) VALUES('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','INBOUND')"],
 ["conflicting sender","INSERT INTO wgos.brand_experience_profiles VALUES('charmin','other@example.test','Other',NULL)"]
])test(name+" prevents use of a reviewed snapshot",()=>fixture(async({pg,perform,count})=>{
 const r=await perform(preview);assert.ok(r);
 await pg.exec(change);
 assert.equal(await perform({...preview,action:"APPROVE",confirmed:true,reviewHash:r.reviewHash}),null);
 assert.equal(await count(),0);
}));
test("another owner and client-selected address cannot record approval",()=>fixture(async({perform,count})=>{
 assert.equal(await perform(preview,"other"),null);
 assert.equal(await perform({...preview,to:"other@example.test"}),null);
 assert.equal(await count(),0);
}));
