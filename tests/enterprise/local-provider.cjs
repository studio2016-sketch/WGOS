// Preload only in the isolated test child. This file is never imported by the app.
const fs=require("node:fs");
const {PGlite}=require("@electric-sql/pglite");
if(process.env.DATABASE_URL!=="postgresql://fixture:test@ep-local.example.test/db"||
 process.env.NEON_AUTH_BASE_URL!=="https://identity.example.test")throw Error("Fixture environment required");
const pg=new PGlite();
const ready=(async()=>{
 for(const file of ["tests/enterprise/fixture.sql","database/migrations/052-enterprise-review.sql"])
  await pg.exec(fs.readFileSync(file,"utf8"));
 if(process.env.FIXTURE_GENESIS==="1"){
  await pg.exec(fs.readFileSync("tests/enterprise/genesis-fixture.sql","utf8"));
 }
 if(process.env.FIXTURE_PORTFOLIO==="1"){
  await pg.exec(`INSERT INTO wgos.brands SELECT 'demo'||n,'Demo '||n FROM generate_series(1,5)n;
   INSERT INTO wgos.brand_governance SELECT id,'CONTROLLED',true FROM wgos.brands WHERE id LIKE 'demo%';`);
 }
})();
const original=global.fetch;
global.fetch=async function(input,init){
 const req=new Request(input,init);
 const url=new URL(req.url);
 if(url.hostname==="127.0.0.1")return original(input,init);
 if(url.href==="https://api.openai.com/v1/responses"){
  const body=await req.json();
  const {question}=JSON.parse(body.input);
  if(question!=="Where should I focus?")return Response.json({},{status:503});
  return Response.json({status:"completed",output:[{type:"message",content:[
   {type:"output_text",text:JSON.stringify({topic:"attention"})}
  ]}]});
 }
 if(url.hostname==="identity.example.test"){
  if(url.pathname==="/sign-in/email"){
   const {email,password}=await req.json();
   const user=email?.split("@")[0];
   if(!["owner","member","inactive","otherowner"].includes(user)||password!==(process.env.FIXTURE_PORTFOLIO==="1"?"fixture-demo":"fixture"))return Response.json({},{status:403});
   return Response.json({user:{id:user}},{headers:{"set-cookie":"fixture="+user+"; Path=/; HttpOnly; SameSite=Lax"}});
  }
  const user=req.headers.get("cookie")?.match(/(?:^|; )fixture=(owner|member|inactive|otherowner)(?:;|$)/)?.[1];
  return Response.json(user?{user:{id:user}}:{});
 }
 if(url.hostname==="api.example.test"&&url.pathname==="/sql"){
  await ready;
  const {query,params}=await req.json();
  try{
   const result=await pg.query(query,params,{rowMode:"array"});
   const rows=result.rows.map(row=>row.map(v=>v===null?null:typeof v==="boolean"?(v?"t":"f"):v instanceof Date?v.toISOString():typeof v==="object"?JSON.stringify(v):String(v)));
   return Response.json({rows,fields:result.fields,rowCount:rows.length});
  }catch(error){console.error(error.message);throw error}
 }
 throw Error("Unexpected destination "+url.hostname);
};
