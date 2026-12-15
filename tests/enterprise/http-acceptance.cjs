const assert=require("node:assert/strict");
const origin="http://127.0.0.1:"+(process.argv[2]||3489);
async function login(user){
 const res=await fetch(origin+"/api/auth/sign-in/email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:user+"@example.test",password:"fixture"})});
 assert.equal(res.status,200);
 return res.headers.get("set-cookie").split(";")[0];
}
async function main(){
 const owner=await login("owner");
 const send=(cookie,brand="",body,extra={})=>fetch(origin+"/api/enterprise"+(brand?"?brand="+brand:""),{
  method:body?"POST":"GET",headers:{cookie,"x-wgos-enterprise":"1","content-type":"application/json",...extra},body:body&&JSON.stringify(body)
 });
 for(const cookie of ["",await login("member"),await login("inactive")]){
  assert.equal((await send(cookie)).status,403);
  assert.equal((await send(cookie,"a",{action:"OPEN"})).status,403);
 }
 const index=await send(owner);
 assert.equal(index.status,200);
 assert.match(index.headers.get("cache-control"),/no-store/);
 assert.deepEqual((await index.json()).brands.map(b=>b.id),["a","empty"]);
 for(const brand of ["b","uncontrolled","a&brand=b"])assert.equal((await send(owner,brand)).status,404);
 const read=async()=>{const response=await send(owner,"a");assert.equal(response.status,200);return response.json()};
 const data=await read();
 assert.equal(data.report.coverage.matched,"1");
 assert.equal(data.report.invoices.groups.find(g=>g.currency==="EUR").recordedTotalCents,null);
 assert.equal((await send(owner,"a",{action:"ASK",question:"How many projects?"}).then(r=>r.json())).topic,"operations");
 assert.match((await send(owner,"a",{action:"ASK",question:"Send money"}).then(r=>r.json())).text,/cannot/);
 const ask=async(question,previous)=>send(owner,"a",{action:"ASK",question,previous}).then(r=>r.json());
 assert.equal((await ask("More details","operations")).topic,"operations");
 assert.equal((await ask("More details","unknown")).topic,undefined);
 assert.match((await ask("What is our profit?")).text,/no verified/);
 assert.equal((await send(owner,"a",{action:"OPEN",adapter:"unknown"})).status,403);
 assert.equal((await send(owner,"a",{action:"ASK",question:"x".repeat(501)})).status,400);
 assert.equal(data.modelAvailable,false);
 const fallback=await send(owner,"a",{action:"ASK",question:"Give me an overview",useModel:true}).then(r=>r.json());
 assert.equal(fallback.mode,"fallback");
 assert.equal(fallback.brandId,"a");
 assert.match(fallback.text,/Payment comparison/);
 const request={action:"OPEN",adapter:"finance",digest:data.digests.finance};
 assert.equal((await send(owner,"empty",request)).status,403);
 assert.equal((await send(owner,"a",request,{origin:"https://other.example.test"})).status,403);
 assert.equal((await send(owner,"a",{...request,digest:"old"})).status,409);
 const results=await Promise.all([1,2].map(()=>send(owner,"a",request)));
 assert.deepEqual(results.map(r=>r.status),[200,200]);
 const records=(await read()).reviews;
 assert.equal(records.length,1);
 const approve={...request,action:"ACCEPT",id:records[0].id};
 assert.equal((await send(owner,"a",approve)).status,200);
 assert.equal((await send(owner,"a",approve)).status,200);
 assert.equal((await send(owner,"a",{...approve,action:"REJECT"})).status,409);
 assert.equal((await read()).reviews[0].decision,"ACCEPT");
 assert.equal((await send(owner,"empty").then(r=>r.json())).reviews.length,0);
 console.log("PASS: isolated HTTP session, role and brand boundaries, payment evidence, read-only Q&A, workflow grants, stale and duplicate requests, immutable decisions");
}
main().catch(error=>{console.error(error);process.exitCode=1});
