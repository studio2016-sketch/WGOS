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

test("digital and physical inventory use immutable order prices and brand-scoped holds",async()=>{
 const db=new PGlite();try{
 await db.exec(readFileSync("database/migrations/053-entertainment-commerce-pilot.sql","utf8"));
 const d=(await db.query("INSERT INTO wgos.entertainment_products(brand_id,sku,kind,title,price_cents,asset_key,active) VALUES('charminJermaine','D1','DIGITAL','Test music',399,'test/song.wav',true) RETURNING id")).rows[0].id;
 const p=(await db.query("INSERT INTO wgos.entertainment_products(brand_id,sku,kind,title,price_cents,stock_limit,active) VALUES('jermaine','P1','PHYSICAL','Test shirt',2500,1,true) RETURNING id")).rows[0].id;
 const reserve=(b,id,q)=>db.query("SELECT * FROM wgos.entertainment_reserve($1,$2,$3,gen_random_uuid(),repeat('b',64))",[b,id,q]);
 await assert.rejects(()=>reserve("charminJermaine",d,2));
 await assert.rejects(()=>reserve("jermaine",d,1));
 const music=(await reserve("charminJermaine",d,1)).rows[0];
 await db.query("UPDATE wgos.entertainment_products SET price_cents=499 WHERE id=$1",[d]);
 await assert.rejects(()=>db.query("SELECT wgos.entertainment_settle($1,'charminJermaine','cs_test_D','PAID',499,NULL,NULL)",[music.id]));
 await db.query("SELECT wgos.entertainment_settle($1,'charminJermaine','cs_test_D','PAID',399,NULL,NULL)",[music.id]);
 const merch=(await reserve("jermaine",p,1)).rows[0];
 await assert.rejects(()=>reserve("jermaine",p,1));
 await db.query("SELECT wgos.entertainment_settle($1,'jermaine','cs_test_P','PAID',2500,NULL,NULL)",[merch.id]);
 assert.equal(Number((await db.query("SELECT count(*) AS n FROM wgos.entertainment_tickets")).rows[0].n),0);
 }finally{await db.close()}
});

test("checkout retries reuse a single immutable reservation and require the original secret",async()=>{
 const db=new PGlite();try{
 await db.exec(readFileSync("database/migrations/053-entertainment-commerce-pilot.sql","utf8"));
 const p=(await db.query("INSERT INTO wgos.entertainment_products(brand_id,sku,kind,title,price_cents,stock_limit,event_key,event_at,venue,active) VALUES('jermaine','RETRY','TICKET','Test concert',2500,2,'retry-event',now()+interval '7 days','Test venue',true) RETURNING id")).rows[0].id;
 const request=(await db.query("SELECT gen_random_uuid() AS id")).rows[0].id;
 const reserve=(brand,qty,hash)=>db.query("SELECT * FROM wgos.entertainment_reserve($1,$2,$3,$4,$5)",[brand,p,qty,request,hash.repeat(64)]);
 const one=(await reserve("jermaine",2,"a")).rows[0];
 await db.query("UPDATE wgos.entertainment_products SET price_cents=3500,active=false WHERE id=$1",[p]);
 const retry=(await reserve("jermaine",2,"a")).rows[0];
 assert.equal(retry.id,one.id);assert.equal(retry.unit_cents,2500);
 await assert.rejects(()=>reserve("jermaine",1,"a"));
 await assert.rejects(()=>reserve("jermaine",2,"b"));
 await assert.rejects(()=>reserve("charminJermaine",2,"a"));
 const stock=(await db.query("SELECT held,sold FROM wgos.entertainment_products")).rows[0];assert.deepEqual(stock,{held:2,sold:0});
 assert.equal(Number((await db.query("SELECT count(*) AS n FROM wgos.entertainment_orders")).rows[0].n),1);
 await assert.rejects(()=>db.query("SELECT wgos.entertainment_settle($1,'jermaine','cs_test_RETRY','PAID',NULL,NULL,NULL)",[one.id]));
 await db.query("SELECT wgos.entertainment_settle($1,'jermaine','cs_test_RETRY','PAID',5000,NULL,NULL)",[one.id]);
 const code=(await db.query("SELECT id FROM wgos.entertainment_tickets WHERE order_id=$1 LIMIT 1",[one.id])).rows[0].id;
 const redeem=async(b,e)=>(await db.query("SELECT wgos.entertainment_redeem($1,$2,$3) AS ok",[b,e,code])).rows[0].ok;
 assert.equal(await redeem("charminJermaine","retry-event"),false);
 assert.equal(await redeem("jermaine","wrong-event"),false);
 assert.equal(await redeem("jermaine","retry-event"),true);
 assert.equal(await redeem("jermaine","retry-event"),false);
 assert.equal((await reserve("jermaine",2,"a")).rows[0].state,"PAID");
 }finally{await db.close()}
});
