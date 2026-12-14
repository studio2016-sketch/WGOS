import {createHash} from "node:crypto";
import {adapters,evidence,type Adapter,type Review} from "./briefing";
import type {ExecutiveReport} from "./executive-report.mjs";

type Sql=(strings:TemplateStringsArray,...params:any[])=>PromiseLike<any[]>;
export function permissions(raw:string|undefined,brand:string):Adapter[]{
 if(!raw)return [];
 const map=JSON.parse(raw);
 if(!map||typeof map!=="object"||Array.isArray(map)||!Object.hasOwn(map,brand))return [];
 const grants=map[brand];
 return Array.isArray(grants)&&grants.every(x=>adapters.includes(x))?adapters.filter(x=>grants.includes(x)):[];
}
export function digest(report:ExecutiveReport,adapter:Adapter){
 return createHash("sha256").update(JSON.stringify([report.brandId,adapter,evidence(report,adapter)])).digest("hex");
}

export async function history(sql:Sql,actor:string,brand:string):Promise<Review[]>{
 return await sql`SELECT r.id,r.adapter,r.digest,r.decision,r.opened_at,r.decided_at
  FROM wgos.enterprise_reviews r JOIN wgos.app_users u ON u.auth_user_id=r.actor
  JOIN wgos.brand_governance g ON g.brand_id=r.brand_id
  WHERE r.actor=${actor} AND u.active AND u.role='OWNER' AND r.brand_id=${brand}
   AND g.relationship_type='CONTROLLED' AND g.ownership_claimed
  ORDER BY r.opened_at DESC LIMIT 100`;
}

export async function review(sql:Sql,actor:string,report:ExecutiveReport,grants:Adapter[],input:Record<string,unknown>){
 const adapter=grants.find(x=>x===input.adapter);
 if(!adapter||typeof input.action!=="string"||!["OPEN","ACCEPT","REJECT"].includes(input.action))return false;
 const hash=digest(report,adapter);
 if(input.digest!==hash)return false;
 const brand=report.brandId;
 if(input.action==="OPEN"){
  const rows=await sql`INSERT INTO wgos.enterprise_reviews(brand_id,actor,adapter,digest,evidence)
   SELECT g.brand_id,u.auth_user_id,${adapter},${hash},${JSON.stringify(evidence(report,adapter))}::jsonb
   FROM wgos.brand_governance g CROSS JOIN wgos.app_users u
   WHERE g.brand_id=${brand} AND g.relationship_type='CONTROLLED' AND g.ownership_claimed
    AND u.auth_user_id=${actor} AND u.role='OWNER' AND u.active
   ON CONFLICT(brand_id,actor,adapter,digest) DO NOTHING RETURNING id`;
  if(rows.length)return true;
  return (await history(sql,actor,brand)).some(r=>r.adapter===adapter&&r.digest===hash);
 }
 if(typeof input.id!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.id))return false;
 const rows=await sql`UPDATE wgos.enterprise_reviews r SET decision=${input.action},decided_at=now()
  FROM wgos.app_users u,wgos.brand_governance g
  WHERE r.id=${input.id}::uuid AND r.brand_id=${brand} AND r.adapter=${adapter} AND r.digest=${hash}
   AND r.actor=${actor} AND r.decision IS NULL AND u.auth_user_id=r.actor AND u.active AND u.role='OWNER'
   AND g.brand_id=r.brand_id AND g.relationship_type='CONTROLLED' AND g.ownership_claimed
  RETURNING r.id`;
 if(rows.length)return true;
 return (await history(sql,actor,brand)).some(r=>r.id===input.id&&r.adapter===adapter&&r.digest===hash&&r.decision===input.action);
}
