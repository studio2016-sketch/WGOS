import {requireApiUser,requireApiCommunicationThread} from "../../../../../../lib/authz";
import {db} from "../../../../../../lib/db";
import {chooseOwnerResponse} from "../../../../../../lib/owner-inbound.mjs";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store, private"}});
 if(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED!=="true")return json({error:"DISABLED"},404);
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({error:"REQUEST_REJECTED"},403);
 const auth=await requireApiUser();if(!auth.ok)return json({error:auth.error},auth.status);
 try{
 const {id}=await params;const access=await requireApiCommunicationThread(auth.identity,id);if(!access.ok)return json({error:access.error},access.status);
 const raw=await req.text();if(raw.length>1024)return json({error:"INVALID_REQUEST"},400);
 const body=JSON.parse(raw);
 const ok=await chooseOwnerResponse(db(),{threadId:id,messageId:body.messageId,mode:body.mode,actorId:String(auth.identity.auth_user_id)});
 return ok?json({recorded:true,mode:body.mode,externalExecution:false}):json({error:"RESPONSE_NOT_AVAILABLE"},409);
 }catch{return json({error:"RESPONSE_UNAVAILABLE"},503)}
}
