import {currentExecutiveOwner} from "../../../lib/authz";
import {db} from "../../../lib/db";
import {composeExecutiveReport} from "../../../lib/enterprise/executive-report.mjs";
import {parseCommercialScope} from "../../../lib/enterprise/executive-compose.mjs";
import {classify,modelAvailable} from "../../../lib/enterprise/question-model";
import {answer,adapters,limitation} from "../../../lib/enterprise/briefing";
import {digest,permissions,history,review} from "../../../lib/enterprise/review-store";

export const dynamic="force-dynamic";
function json(body:unknown,status=200){
 return Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
}
async function handle(req:Request){
 if(process.env.WGOS_ENTERPRISE_ENABLED!=="true")return json({error:"DISABLED"},404);
 const url=new URL(req.url);
 const trustedOrigin=process.env.WGOS_ENTERPRISE_ORIGIN||url.origin;
 const post=req.method==="POST";
 if(post&&(req.headers.get("x-wgos-enterprise")!=="1"||
  (req.headers.has("origin")&&req.headers.get("origin")!==trustedOrigin)||
  req.headers.get("sec-fetch-site")==="cross-site"||
  req.headers.get("content-type")?.split(";")[0]!=="application/json"))return json({error:"REQUEST_REJECTED"},403);
 try{
  const owner=await currentExecutiveOwner();
  if(!owner)return json({error:"ACTIVE_OWNER_REQUIRED"},403);
  const sql=db();
  const configuredScope=process.env.WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS;
  const scope=parseCommercialScope(configuredScope);
  const ids=url.searchParams.getAll("brand");
  if(!post&&!ids.length){
   const brands=await sql`SELECT b.id,b.name FROM wgos.brands b JOIN wgos.brand_governance g ON g.brand_id=b.id
    WHERE b.id=ANY(${scope}::text[]) AND g.relationship_type='CONTROLLED' AND g.ownership_claimed
    AND EXISTS(SELECT 1 FROM wgos.app_users WHERE auth_user_id=${owner.actorId} AND role='OWNER' AND active)
    ORDER BY b.name`;
   return json({brands});
  }
  if(ids.length!==1||!scope.includes(ids[0]))return json({error:"UNAVAILABLE"},404);
  const brand=ids[0];
  const report=await composeExecutiveReport({getOwner:async()=>owner,configuredScope,sql:(p,...args)=>sql(p,...args)},brand);
  if(!report)return json({error:"UNAVAILABLE"},404);
  const grants=permissions(process.env.WGOS_ENTERPRISE_REVIEW_GRANTS,brand);
  if(post){
   const raw=await req.text();
   if(raw.length>2048)return json({error:"TOO_LONG"},413);
   let input;
   try{input=JSON.parse(raw)}catch{return json({error:"INVALID_INPUT"},400)}
   if(!input||typeof input!=="object"||Array.isArray(input))return json({error:"INVALID_INPUT"},400);
   if(input.action==="ASK"){
    if(typeof input.question!=="string"||!input.question.trim()||input.question.length>500)return json({error:"INVALID_QUESTION"},400);
    const previous=adapters.find(a=>a===input.previous);
    const requested=input.useModel===true&&!limitation(input.question);
    const intent=requested?await classify(input.question,previous):undefined;
    return json({brandId:report.brandId,mode:intent?"model":requested?"fallback":"local",
     ...answer(report,input.question,previous,intent)});
   }
   if(!grants.some(x=>x===input.adapter))return json({error:"REVIEW_NOT_GRANTED"},403);
   if(!await review(sql,owner.actorId,report,grants,input))return json({error:"RELOAD_REPORT"},409);
   return json({ok:true});
  }
  const reviews=grants.length?(await history(sql,owner.actorId,brand)).filter(r=>grants.includes(r.adapter)):[];
  const digests=Object.fromEntries(adapters.map(a=>[a,digest(report,a)]));
  return json({report,reviews,grants,digests,modelAvailable:modelAvailable()});
 }catch{return json({error:"REPORT_UNAVAILABLE"},503)}
}
export const GET=handle;
export const POST=handle;
