import {requireApiUser,requireApiCommunicationThread} from "../../../../../../lib/authz";
import {db} from "../../../../../../lib/db";
import {validApprovalRequest,recordResponseApproval} from "../../../../../../lib/owner-response-approval.mjs";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store, private"}});
 if(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED!=="true"||process.env.WGOS_OWNER_RESPONSE_DRAFTS_ENABLED!=="true"||process.env.WGOS_OWNER_RESPONSE_APPROVALS_ENABLED!=="true")return json({error:"DISABLED"},404);
 if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({error:"REQUEST_REJECTED"},403);
 try{
  const {id}=await params;
  const raw=await req.text();if(raw.length>80000)return json({error:"INVALID_REQUEST"},400);
  let body:unknown;try{body=JSON.parse(raw)}catch{return json({error:"INVALID_REQUEST"},400)}
  if(!validApprovalRequest(id,body))return json({error:"INVALID_REQUEST"},400);
  const auth=await requireApiUser();if(!auth.ok)return json({error:auth.error},auth.status);
  const access=await requireApiCommunicationThread(auth.identity,id);if(!access.ok)return json({error:access.error},access.status);
  const result=await recordResponseApproval(db(),{threadId:id,actorId:String(auth.identity.auth_user_id),request:body});
  return result?json({review:result,externalExecution:false}):json({error:"APPROVAL_NOT_AVAILABLE"},409);
 }catch{return json({error:"APPROVAL_UNAVAILABLE"},503)}
}
