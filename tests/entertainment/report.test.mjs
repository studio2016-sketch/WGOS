import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {entertainmentReportSql} from "../../lib/entertainment-report-query.ts";

test("R18: authorization, cohort, deduplication, privacy and empty-state boundaries",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`
 CREATE SCHEMA wgos;
 CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,active boolean,role text);
 CREATE TABLE wgos.brand_memberships(auth_user_id text,brand_id text,active boolean,revoked_at timestamptz,membership_role text);
 CREATE TABLE wgos.opportunities(id text PRIMARY KEY,brand_id text,stage text,discovery jsonb,source text,archived_at timestamptz,created_at timestamptz);
 CREATE TABLE wgos.proposals(id text PRIMARY KEY,brand_id text,opportunity_id text,sent_at timestamptz);
 CREATE TABLE wgos.agreements(proposal_id text,status text,signed_at timestamptz);
 CREATE TABLE wgos.payments(proposal_id text,status text,provider text,provider_external_id text,paid_at timestamptz,amount numeric);
 INSERT INTO wgos.app_users VALUES ('owner',true,'OWNER'),('manager',true,'TEAM'),('other-brand',true,'TEAM'),('viewer',true,'TEAM'),('revoked',true,'TEAM'),('inactive',false,'OWNER'),('admin',true,'ADMIN');
 INSERT INTO wgos.brand_memberships VALUES ('manager','jermaine',true,null,'MANAGER'),('other-brand','charmin',true,null,'MANAGER'),('viewer','jermaine',true,null,'VIEWER'),('revoked','jermaine',true,now(),'MANAGER');
 `);
 const read=async(id,strict=false,master=null)=> (await pg.query(entertainmentReportSql,[id,strict,master])).rows;
 const zero=await read("owner"); assert.equal(zero.length,1);assert.equal(zero[0].dimension,"Total");assert.equal(zero[0].inquiries,0);
 for(const id of ["missing","other-brand","viewer","revoked","inactive"]) assert.deepEqual(await read(id),[]);
 await pg.exec(`
 INSERT INTO wgos.opportunities VALUES
 ('jw1','jermaine','WON','{"searchAttribution":{"channel":"Organic search","landingPath":"/experiences/solo-bass"},"experienceSlug":"solo-bass","inquiryEntry":"artist-productions"}','PUBLIC_WEB_INQUIRY',null,now()-interval '1 day'),
 ('jw2','jermaine','NEW','{"searchAttribution":{"channel":"secret@example.invalid","landingPath":"/client/private-secret"},"experienceSlug":"private-secret","inquiryEntry":"private-secret"}','PUBLIC_WEB_INQUIRY',null,now()-interval '2 days'),
 ('jw3','jermaine','DISCOVERY','{"experience":"Jermaine Williams Orchestra","plannerReferral":"event-planners"}','PUBLIC_WEB_INQUIRY',null,now()-interval '89 days'),
 ('old','jermaine','WON','{}','PUBLIC_WEB_INQUIRY',null,now()-interval '91 days'),
 ('future','jermaine','WON','{}','PUBLIC_WEB_INQUIRY',null,now()+interval '1 day'),
 ('archived','jermaine','WON','{}','PUBLIC_WEB_INQUIRY',now(),now()-interval '2 days'),
 ('offline','jermaine','WON','{}','MANUAL',null,now()-interval '2 days'),
 ('other','charmin','WON','{}','PUBLIC_WEB_INQUIRY',null,now()-interval '2 days');
 INSERT INTO wgos.proposals VALUES ('p1','jermaine','jw1',now()),('p2','jermaine','jw1',now()),('wrong','charmin','jw2',now()),('draft','jermaine','jw3',null);
 INSERT INTO wgos.agreements VALUES ('p1','SIGNED',now()),('p2','SIGNED',now()),('wrong','SIGNED',now()),('draft','DRAFT',null);
 INSERT INTO wgos.payments VALUES ('p1','PAID','STRIPE','stripe-1',now(),100),('p2','PAID','STRIPE','stripe-2',now(),200),('wrong','PAID','STRIPE','cross-brand',now(),100),('draft','PAID','STRIPE',null,now(),100),('draft','PAID','STRIPE','zero',now(),0),('draft','PAID','OTHER','other',now(),100);
 `);
 const rows=await read("manager"), total=rows.find(r=>r.dimension==="Total");
 assert.deepEqual([total.inquiries,total.new_count,total.in_progress,total.proposals_sent,total.crm_won,total.crm_lost,total.signed_agreements,total.recorded_payments],[3,1,1,1,1,0,1,1]);
 for(const d of ["Channel","Landing page","Experience","Inquiry entry"]){
  assert.equal(rows.filter(r=>r.dimension===d).reduce((s,r)=>s+r.inquiries,0),3);
 }
 assert.ok(rows.some(r=>r.dimension==="Experience"&&r.label==="orchestra"));
 assert.ok(rows.some(r=>r.dimension==="Inquiry entry"&&r.label==="Event planners"));
 assert.ok(rows.some(r=>r.dimension==="Landing page"&&r.label==="Other / unknown"));
 assert.doesNotMatch(JSON.stringify(rows),/private-secret|secret@example/);
 assert.equal((await read("owner",true,"owner"))[0].inquiries,3);
 assert.equal((await read("manager",true,"owner"))[0].inquiries,3);
 for(const id of ["admin","other-brand","viewer","revoked","inactive"])assert.deepEqual(await read(id,true,"owner"),[]);
 assert.deepEqual(await read("owner",true,"another-owner"),[]);
 assert.deepEqual(await read("owner",true,null),[]);
 for(const id of ["owner","admin"]){const a=await read(id);assert.equal(a.find(r=>r.dimension==="Total").inquiries,3)}
 for(const id of ["missing","other-brand","viewer","revoked","inactive"]) assert.deepEqual(await read(id),[]);
 } finally { await pg.close(); }
});
