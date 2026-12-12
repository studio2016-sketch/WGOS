import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {composeExecutiveReport} from '../../lib/enterprise/executive-report.mjs';
import {readExistingOwner} from '../../lib/enterprise/existing-owner.mjs';
import {readPeopleDirectory} from '../../lib/enterprise/people-evidence.mjs';
let pg;
const sql=async(parts,...params)=>{
 const text=parts.reduce((s,p,i)=>s+(i?`$${i}`:'')+p,'');
 assert.match(text,/^\s*(SELECT|WITH)\b/);
 assert.doesNotMatch(text,/\b(INSERT|UPDATE|DELETE|ALTER|DROP)\b/i);
 return (await pg.query(text,params)).rows;
};
before(async()=>{
 pg=new PGlite();
 // Synthetic fixture only. Columns match the recovered schema/migrations.
 await pg.exec(`CREATE SCHEMA wgos;
 CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,email text,display_name text,role text,active boolean);
 CREATE TABLE wgos.brands(id text PRIMARY KEY,name text);
 CREATE TABLE wgos.brand_memberships(auth_user_id text,brand_id text,membership_role text,active boolean);
 CREATE TABLE wgos.brand_governance(brand_id text,relationship_type text,ownership_claimed boolean);
 CREATE TABLE wgos.projects(id text,brand_id text);
 CREATE TABLE wgos.opportunities(id text,brand_id text,archived_at timestamptz);
 CREATE TABLE wgos.approval_requests(id text,brand_id text);
 CREATE TABLE wgos.workflow_runs(id text,brand_id text);
 CREATE TABLE wgos.invoices(id text,brand_id text,currency text,total_cents bigint,due_cents bigint);
 INSERT INTO wgos.app_users VALUES('owner','owner@example.test','Owner','OWNER',true),('member','member@example.test','Member','MEMBER',true),('shared','shared@example.test','Shared','MEMBER',true),('b-only','b@example.test','Other','MEMBER',true),('inactive','inactive@example.test','Inactive','OWNER',false);
 INSERT INTO wgos.brands VALUES('a','Brand A'),('b','Brand B'),('empty','Empty'),('uncontrolled','Uncontrolled');
 INSERT INTO wgos.brand_governance VALUES('a','CONTROLLED',true),('b','CONTROLLED',true),('empty','CONTROLLED',true),('uncontrolled','PARTNER',false);
 INSERT INTO wgos.brand_memberships VALUES('member','a','MANAGER',true),('member','b','MEMBER',false),('shared','a','MEMBER',true),('shared','b','BRAND_ADMIN',true),('b-only','b','MEMBER',true);
 INSERT INTO wgos.projects VALUES('pa','a'),('pb','b');
 INSERT INTO wgos.invoices VALUES('ia','a','USD',9007199254740993,5000),('ie','a','EUR',999,999),('ib','b','USD',777777,777777);`);
});
after(async()=>{await pg?.close()});
async function report(brand='a',subject='owner',scope='["a","empty","uncontrolled"]'){
 return composeExecutiveReport({sql,configuredScope:scope,getOwner:()=>readExistingOwner({user:{id:subject}},sql)},brand);
}
test('actual PostgreSQL owner-to-report chain keeps big integers and currency buckets exact',async()=>{
 const r=await report();assert.equal(r.consistency,'SINGLE_STATEMENT_SNAPSHOT');assert.equal(r.operations.counts.invoice_records,'2');
 assert.equal(r.invoices.groups.find(g=>g.currency==='USD').recordedTotalCents,'9007199254740993');
 assert.equal(r.invoices.groups.find(g=>g.currency==='EUR').recordedTotalCents,null);
 assert.equal(r.actualProfitCents,null);assert.equal(r.financialReconciliation,'NOT_RECONCILED');
});
test('PostgreSQL denies a non-owner, inactive owner and uncontrolled brand',async()=>{
 assert.equal(await report('a','member'),null);assert.equal(await report('a','inactive'),null);assert.equal(await report('uncontrolled'),null);
});
test('PostgreSQL empty authorized brand differs from denied scope',async()=>{
 assert.deepEqual((await report('empty')).invoices.groups,[]);assert.equal(await report('b'),null);
});
test('PostgreSQL rechecks revocation after the owner session lookup',async()=>{
 const r=await composeExecutiveReport({configuredScope:'["a"]',sql,getOwner:async()=>{
  const owner=await readExistingOwner({user:{id:'owner'}},sql);
  await pg.query('UPDATE wgos.app_users SET active=false WHERE auth_user_id=$1',['owner']);return owner;
 }},'a');assert.equal(r,null);
 await pg.query('UPDATE wgos.app_users SET active=true WHERE auth_user_id=$1',['owner']);
});
test('scoped personnel directory hides the shared person’s other-brand memberships',async()=>{
 const rows=await readPeopleDirectory(sql,'member');assert.deepEqual(rows.map(r=>r.auth_user_id).sort(),['member','shared']);
 for(const r of rows)assert.deepEqual(r.brands.map(b=>b.id),['a']);
 assert.equal(rows.find(r=>r.auth_user_id==='member').brands[0].membershipRole,'MANAGER');
});
test('personnel directory denies inactive, missing and unauthorized requested brands',async()=>{
 assert.deepEqual(await readPeopleDirectory(sql,'inactive'),[]);assert.deepEqual(await readPeopleDirectory(sql,'unknown'),[]);
 assert.deepEqual(await readPeopleDirectory(sql,'member','b'),[]);
});
test('owner directory sees all permitted people, with exact brand filtering',async()=>{
 assert.equal((await readPeopleDirectory(sql,'owner')).length,4);
 const rows=await readPeopleDirectory(sql,'owner','b');assert.deepEqual(rows.map(r=>r.auth_user_id).sort(),['b-only','shared']);
 for(const r of rows)assert.deepEqual(r.brands.map(b=>b.id),['b']);
});
test('directory query parameters cannot escape the authorized scope',async()=>{
 assert.deepEqual(await readPeopleDirectory(sql,"member' OR true--"),[]);
 assert.deepEqual(await readPeopleDirectory(sql,'member',"a' OR true--"),[]);
});
