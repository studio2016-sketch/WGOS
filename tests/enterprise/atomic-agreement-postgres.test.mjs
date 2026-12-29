import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {prepareAgreementAtomically} from "../../lib/enterprise/atomic-agreement.mjs";
const id="00000000-0000-0000-0000-000000000001";
test("atomic agreement preparation, rollback and repeat",async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.proposals(id uuid PRIMARY KEY,version int,brand_id text,status text,opportunity_id uuid);
 CREATE TABLE wgos.accepted_snapshots(id uuid PRIMARY KEY,proposal_id uuid,proposal_version int,content_hash text,snapshot jsonb);
 CREATE TABLE wgos.agreement_terms(id uuid PRIMARY KEY,brand_id text,terms_version text,body text,status text,approved_at timestamptz);
 CREATE TABLE wgos.opportunities(id uuid,brand_id text,title text);
 CREATE TABLE wgos.agreements(id uuid DEFAULT gen_random_uuid(),proposal_id uuid,snapshot_id uuid,snapshot_hash text,proposal_version int,terms_version text,terms_id uuid,content_hash text UNIQUE,title text,status text,provider text);
 CREATE TABLE wgos.signature_envelopes(agreement_id uuid,provider text,status text);
 CREATE TABLE wgos.audit_events(actor_subject text,action text,entity_type text,entity_id text,metadata jsonb CHECK(metadata IS NULL));
 INSERT INTO wgos.proposals VALUES('${id}',1,'a','ACCEPTED',NULL);
 INSERT INTO wgos.accepted_snapshots VALUES(gen_random_uuid(),'${id}',1,'hash','{"brandId":"a"}');
 INSERT INTO wgos.agreement_terms VALUES(gen_random_uuid(),'a','v1','terms','APPROVED',now());`);
 const sql=async(parts,...params)=>(await pg.query(parts.reduce((s,p,i)=>s+(i?"$"+i:"")+p,""),params)).rows;
 const prepare=()=>prepareAgreementAtomically(sql,id,"fixture");
 await assert.rejects(prepare);
 for(const table of ["agreements","signature_envelopes","audit_events"])assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos."+table)).rows[0].n,0);
 await pg.exec("ALTER TABLE wgos.audit_events DROP CONSTRAINT audit_events_metadata_check");
 for(const mutation of ["UPDATE wgos.agreement_terms SET status='DRAFT'","UPDATE wgos.agreement_terms SET brand_id='b'","UPDATE wgos.proposals SET status='SENT'","INSERT INTO wgos.accepted_snapshots SELECT gen_random_uuid(),proposal_id,proposal_version,content_hash,snapshot FROM wgos.accepted_snapshots"]){
 await pg.exec("BEGIN;"+mutation);try{await assert.rejects(prepare)}finally{await pg.exec("ROLLBACK")}
 }
 const first=await prepare(),second=await prepare();assert.equal(first.id,second.id);
 for(const table of ["agreements","signature_envelopes","audit_events"])assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos."+table)).rows[0].n,1);
 }finally{await pg.close()}
});
