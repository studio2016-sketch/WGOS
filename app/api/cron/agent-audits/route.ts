import {db} from "../../../../lib/db";
import {runDailyAudits,monitored} from "../../../../lib/agent-schedule";
import {runWebsiteAudit} from "../../../../lib/run-website-audit";

export const maxDuration=60;
export const dynamic="force-dynamic";

export async function GET(req:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||req.headers.get("authorization")!=="Bearer "+secret)
  return Response.json({error:"UNAUTHORIZED"},{status:401});
 const day=new Date().toISOString().slice(0,10);
 const sql=db();
 const profiles=await sql`SELECT brand_id,public_domain FROM wgos.brand_experience_profiles
  WHERE brand_id=ANY(${[...monitored.keys()]}::text[])`;
 const summary=await runDailyAudits(profiles.map(p=>({brand_id:p.brand_id,public_domain:p.public_domain})),day,runWebsiteAudit);
 return Response.json({day,...summary},{status:summary.failed?502:200,headers:{"Cache-Control":"no-store"}});
}
