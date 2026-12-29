import {requireApiUser,requireApiCommunicationThread} from "../../../../../../lib/authz";
import {db} from "../../../../../../lib/db";
import {chooseOwnerResponse} from "../../../../../../lib/owner-inbound.mjs";
import {validOwnerResponseRequest,prepareOwnerResponseDraft} from "../../../../../../lib/owner-response-draft.mjs";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store, private"}});
 if(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED!=="true")return json({error:"DISABLED"},404);
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({error:"REQUEST_REJECTED"},403);
 try{
 const {id}=await params;
 const raw=await req.text();if(raw.length>1024)return json({error:"INVALID_REQUEST"},400);
 let body:any;try{body=JSON.parse(raw)}catch{return json({error:"INVALID_REQUEST"},400)}
 if(!validOwnerResponseRequest(id,body))return json({error:"INVALID_REQUEST"},400);
 if(body.mode==="AI_DRAFT"&&process.env.WGOS_OWNER_RESPONSE_DRAFTS_ENABLED!=="true")return json({error:"DRAFT_PREPARATION_DISABLED"},404);
 const auth=await requireApiUser();if(!auth.ok)return json({error:auth.error},auth.status);
 const access=await requireApiCommunicationThread(auth.identity,id);if(!access.ok)return json({error:access.error},access.status);
 const actorId=String(auth.identity.auth_user_id);
 if(body.mode==="AI_DRAFT"){
  const draft=await prepareOwnerResponseDraft(db(),{threadId:id,messageId:body.messageId,actorId});
  return draft?json({recorded:true,mode:"AI_DRAFT",draft,externalExecution:false}):json({error:"RESPONSE_NOT_AVAILABLE"},409);
 }
 const ok=await chooseOwnerResponse(db(),{threadId:id,messageId:body.messageId,mode:body.mode,actorId});
 return ok?json({recorded:true,mode:body.mode,externalExecution:false}):json({error:"RESPONSE_NOT_AVAILABLE"},409);
 }catch{return json({error:"RESPONSE_UNAVAILABLE"},503)}
}
