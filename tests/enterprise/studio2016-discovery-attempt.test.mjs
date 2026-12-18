import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {reserveStudioDelivery,holdStudioDelivery,acceptStudioDelivery,alertStaleStudioDelivery,deliverySlot,validStudioRecipient,safeStudioDeliveryCode,STUDIO_REVIEW_EVENT} from "../../lib/studio2016-discovery-attempt.ts";

// Real local PostgreSQL-compatible transactions; no production credentials,
// network requests, email provider, or actual customer records.
const id="00000000-0000-4000-8000-000000000001";
const fixture=async (brand="studio2016",email="artist@example.test")=>{
 const pg=new PGlite();
 await pg.exec("CREATE SCHEMA wgos; CREATE TABLE wgos.opportunities(id uuid PRIMARY KEY, brand_id text NOT NULL, source text NOT NULL, stage text NOT NULL, archived_at timestamptz, contact_email text, discovery jsonb NOT NULL DEFAULT '{}', updated_at timestamptz DEFAULT now()); CREATE TABLE wgos.audit_events(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, actor_subject text, action text NOT NULL, entity_type text NOT NULL, entity_id text NOT NULL, metadata jsonb NOT NULL, created_at timestamptz DEFAULT now()); CREATE TABLE wgos.notification_events(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,brand_id text,recipient_subject text,channel text,event_type text,status text,payload jsonb NOT NULL,created_at timestamptz DEFAULT now());");
 await pg.query("INSERT INTO wgos.opportunities(id,brand_id,source,stage,contact_email) VALUES($1,$2,'PUBLIC_WEB_INQUIRY','NEW',$3)",[id,brand,email]);
 const tag=(parts,...values)=>({query:parts.reduce((q,p,i)=>q+(i?"$"+i:"")+p,""),values});
 const sql={transaction:fn=>pg.transaction(async tx=>{
  const results=[];
  for(const q of fn(tag))results.push((await tx.query(q.query,q.values)).rows);
  return results;
 })};
 return {pg,sql,row:async()=>(await pg.query("SELECT * FROM wgos.opportunities WHERE id=$1",[id])).rows[0],count:async(table)=>(await pg.query("SELECT count(*)::int n FROM wgos."+table)).rows[0].n};
};

test("recipient validation and error codes exclude raw contact data",()=>{
 assert.equal(validStudioRecipient("artist+tag@example.test"),true);
 for(const email of ["artist..x@example.test"," x@example.test","x@example","x@@example.test","a@bad_domain.test",null])assert.equal(validStudioRecipient(email),false);
 assert.equal(safeStudioDeliveryCode(new Error("private@example.test secret=sample")),"DELIVERY_STATE_REVIEW_REQUIRED");
 assert.equal(safeStudioDeliveryCode(new Error("EMAIL_PROVIDER_RATE_LIMITED")),"EMAIL_PROVIDER_RATE_LIMITED");
 assert.deepEqual([deliverySlot("initial",0),deliverySlot("reminder",0),deliverySlot("reminder",1),deliverySlot("reminder",2)],[0,1,2,null]);
});

test("competing workers reserve an initial slot only once",async()=>{
 const f=await fixture();try{
  const row=await f.row();
  const results=await Promise.all([reserveStudioDelivery(f.sql,row,0),reserveStudioDelivery(f.sql,row,0)]);
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(await f.count("audit_events"),1);
  assert.equal(await reserveStudioDelivery(f.sql,row,0),null);
 }finally{await f.pg.close();}
});

test("brand mismatch, stale input and archived opportunities cannot reserve",async()=>{
 const f=await fixture("charmin");try{
  const row=await f.row();
  assert.equal(await reserveStudioDelivery(f.sql,row,0),null);
  assert.equal(await reserveStudioDelivery(f.sql,{...row,brand_id:"studio2016"},0),null);
  await f.pg.query("UPDATE wgos.opportunities SET brand_id='studio2016',discovery='{\"answers\":{\"x\":\"new\"}}'");
  assert.equal(await reserveStudioDelivery(f.sql,{...row,brand_id:"studio2016"},0),null);
  await f.pg.query("UPDATE wgos.opportunities SET archived_at=now()");
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
  assert.equal(await f.count("audit_events"),0);
 }finally{await f.pg.close();}
});

test("invalid local address creates one owner alert and permits correction only",async()=>{
 const f=await fixture("studio2016","artist..x@example.test");try{
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  await holdStudioDelivery(f.sql,a,"INVALID_CONTACT_EMAIL",true);
  await holdStudioDelivery(f.sql,a,"INVALID_CONTACT_EMAIL",true);
  assert.equal(await f.count("notification_events"),1);
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
  await f.pg.query("UPDATE wgos.opportunities SET contact_email='artist@example.test'");
  const corrected=await reserveStudioDelivery(f.sql,await f.row(),0);
  assert.ok(corrected);assert.notEqual(corrected.attemptId,a.attemptId);
 }finally{await f.pg.close();}
});

test("ambiguous failure stays held even after a contact edit",async()=>{
 const f=await fixture();try{
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  await holdStudioDelivery(f.sql,a,new Error("private@example.test token=sample"));
  await f.pg.query("UPDATE wgos.opportunities SET contact_email='corrected@example.test'");
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
  const alerts=(await f.pg.query("SELECT payload FROM wgos.notification_events")).rows;
  assert.equal(alerts[0].payload.error,"DELIVERY_STATE_REVIEW_REQUIRED");
  assert.doesNotMatch(JSON.stringify(alerts),/@example|token=sample/);
 }finally{await f.pg.close();}
});

test("a stale unresolved reservation alerts once, never reopens its slot",async()=>{
 const f=await fixture();try{
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  await f.pg.query("UPDATE wgos.audit_events SET created_at=now()-interval '16 minutes'");
  await alertStaleStudioDelivery(f.sql,id);await alertStaleStudioDelivery(f.sql,id);
  assert.equal(await f.count("notification_events"),1);
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
  await acceptStudioDelivery(f.sql,a,"provider-fixture");
  assert.ok((await f.row()).discovery._discovery.email_sent_at);
 }finally{await f.pg.close();}
});

test("acceptance preserves new customer answers and prevents repeat after metadata loss",async()=>{
 const f=await fixture();try{
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  await f.pg.query("UPDATE wgos.opportunities SET stage='PROPOSAL',discovery='{\"answers\":{\"scope\":\"new\"}}'");
  await acceptStudioDelivery(f.sql,a,"provider-fixture");
  const row=await f.row();
  assert.equal(row.stage,"PROPOSAL");assert.equal(row.discovery.answers.scope,"new");
  assert.ok(row.discovery._discovery.email_sent_at);
  await holdStudioDelivery(f.sql,a,"DELIVERY_STATE_REVIEW_REQUIRED");
  assert.equal(await f.count("notification_events"),0);
  await f.pg.query("UPDATE wgos.opportunities SET stage='DISCOVERY',discovery='{}'");
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
 }finally{await f.pg.close();}
});

test("legacy failures are identified for manual review, not a blind resend",async()=>{
 const f=await fixture();try{
  await f.pg.query("INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload) VALUES('studio2016','OWNER','IN_APP','DISCOVERY_AUTOMATION_FAILED','PENDING',jsonb_build_object('opportunity_id',$1::text))",[id]);
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  assert.equal(a.legacyFailure,true);
  await holdStudioDelivery(f.sql,a,"HISTORICAL_DELIVERY_REVIEW_REQUIRED");
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
 }finally{await f.pg.close();}
});

test("missing provider receipt does not mark delivery accepted",async()=>{
 const f=await fixture();try{
  const a=await reserveStudioDelivery(f.sql,await f.row(),0);
  await assert.rejects(acceptStudioDelivery(f.sql,a,null),/DELIVERY_RECEIPT_REVIEW_REQUIRED/);
  assert.equal((await f.row()).discovery._discovery,undefined);
  assert.equal(await reserveStudioDelivery(f.sql,await f.row(),0),null);
 }finally{await f.pg.close();}
});
