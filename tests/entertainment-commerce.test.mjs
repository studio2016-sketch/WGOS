import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
test("ticket capacity, brand isolation, exactly-once payment and expiry",async()=>{
 const db=new PGlite();try{
 await db.exec(readFileSync("database/migrations/053-entertainment-commerce-pilot.sql","utf8"));
 const p=(await db.query("INSERT INTO wgos.entertainment_products(brand_id,sku,kind,title,price_cents,stock_limit,event_key,event_at,venue,active) VALUES('jermaine','TEST','TICKET','Test concert',2500,3,'test-event',now()+interval '7 days','Test venue',true) RETURNING id")).rows[0].id;
 const reserve=(b,q)=>db.query("SELECT * FROM wgos.entertainment_reserve($1,$2,$3,gen_random_uuid(),repeat('a',64))",[b,p,q]);
 await assert.rejects(()=>reserve("charminJermaine",1));
 const first=(await reserve("jermaine",2)).rows[0];
 await assert.rejects(()=>reserve("jermaine",2));
 const settle=(id,session,state,amount)=>db.query("SELECT wgos.entertainment_settle($1,'jermaine',$2,$3,$4,NULL,NULL)",[id,session,state,amount]);
 await assert.rejects(()=>settle(first.id,"cs_test_A","PAID",4999));
 await settle(first.id,"cs_test_A","PAID",5000);
 await settle(first.id,"cs_test_A","PAID",5000);
 assert.equal(Number((await db.query("SELECT count(*) AS n FROM wgos.entertainment_tickets")).rows[0].n),2);
 await assert.rejects(()=>settle(first.id,"cs_test_A","RELEASED",0));
 const second=(await reserve("jermaine",1)).rows[0];
 await assert.rejects(()=>reserve("jermaine",1));
 await settle(second.id,"cs_test_B","RELEASED",0);
 await reserve("jermaine",1);
 const stock=(await db.query("SELECT held,sold FROM wgos.entertainment_products")).rows[0];
 assert.deepEqual(stock,{held:1,sold:2});
 }finally{await db.close()}
});
