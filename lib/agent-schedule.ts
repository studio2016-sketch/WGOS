import {createHash} from "node:crypto";

// Adding another brand or changing a domain requires a separate scheduling decision.
export const monitored = new Map([
 ["bassOne","www.bassonebasses.com"],
 ["cgSuccess","cgsuccessenterprise.com"],
 ["charmin","charmingreene.com"],
 ["charminJermaine","charminjermaine.com"],
 ["jermaine","jermainewilliams.com"],
 ["soundLegacy","soundlegacyinstitute.com"],
 ["studio2016","studio2016.com"]
]);

export function scheduleId(brandId:string,day:string){
 return createHash("sha256").update("daily-homepage:"+day+":"+brandId).digest("hex").slice(0,32);
}

export async function runDailyAudits(profiles:{brand_id:string;public_domain:string}[],day:string,
 run:(id:string,domain:string,actor:null,runId:string)=>Promise<{audit:{review:{complete:boolean}}}|null>){
 const results=await Promise.all([...monitored].map(async ([id,domain])=>{
  const profile=profiles.find(p=>p.brand_id===id);
  if(profile?.public_domain!==domain)return "configuration";
  try{
   const result=await run(id,domain,null,scheduleId(id,day));
   return !result?"duplicate":result.audit.review.complete?"completed":"failed";
  }catch{return "failed"}
 }));
 return {completed:results.filter(x=>x==="completed").length,duplicates:results.filter(x=>x==="duplicate").length,
  failed:results.filter(x=>x==="failed"||x==="configuration").length};
}
