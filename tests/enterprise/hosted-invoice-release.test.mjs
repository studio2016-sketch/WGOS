import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {quoteCents} from "../../app/admin/invoices/pricing.ts";
import {hostedInvoiceExecutionAllowed} from "../../app/admin/invoices/release-policy.ts";
test("invoice pricing and release hold",()=>{
 assert.equal(quoteCents(10000,0,0),10000);
 assert.equal(quoteCents(10000,290,30),10330);
 for(const args of [[0,0,0],[100,10000,0],[100,-1,0],[1.5,0,0],[99999999,9999,0]])assert.throws(()=>quoteCents(...args));
 for(const env of [{},{WGOS_HOSTED_INVOICE_LINKS_ENABLED:"true",VERCEL_ENV:"production"},{WGOS_HOSTED_INVOICE_LINKS_ENABLED:"true",WGOS_ENVIRONMENT:"staging"}])assert.equal(hostedInvoiceExecutionAllowed(env),false);
});
test("invoice reservation is durable and duplicate claim denied",async()=>{
 const pg=new PGlite();try{
 await pg.exec("CREATE SCHEMA wgos; CREATE TABLE wgos.brands(id text PRIMARY KEY); INSERT INTO wgos.brands VALUES('a');");
 await pg.exec(readFileSync("database/migrations/hosted-invoice-links.sql","utf8"));
 const claim="INSERT INTO wgos.hosted_invoice_attempts(id,brand_id,issued_by,provider,total_usd_cents) VALUES('fixture','a','owner','stripe',100) ON CONFLICT(id) DO NOTHING RETURNING id";
 assert.equal((await pg.query(claim)).rows.length,1);assert.equal((await pg.query(claim)).rows.length,0);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM wgos.hosted_invoice_links")).rows[0].n,0);
 assert.equal((await pg.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wgos' AND c.relname IN ('hosted_invoice_attempts','hosted_invoice_links') AND c.relforcerowsecurity")).rows[0].n,2);
 }finally{await pg.close()}
});
