import {timingSafeEqual} from "node:crypto";
// Dedicated scheduler entry point. No commercial jobs or owner connection.
export async function handleNoticeRecoveryCron(req,{secret,enabled,invoke}){
 const json=(body,status)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
 if(req.method!=="GET")return json({ran:false,error:"METHOD_NOT_ALLOWED"},405);
 const auth=req.headers.get("authorization")||"";
 if(typeof secret!=="string"||secret.length<32||secret.length>512||auth.length>520)return json({ran:false,error:"UNAUTHORIZED"},401);
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(auth);
 if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return json({ran:false,error:"UNAUTHORIZED"},401);
 if(enabled!==true)return json({ran:false,status:"DISABLED"},200);
 try{
 const result=await invoke();
 if(!result||!["COMPLETE","UNAVAILABLE","DISABLED","RECONCILIATION_REQUIRED"].includes(result.status))throw Error("INVALID_RESULT");
 const {status,examined,restored,held}=result;
 if(![examined,restored,held].every(v=>Number.isInteger(v)&&v>=0&&v<=20)||restored+held>examined||result.externalExecution!==false)throw Error("INVALID_RESULT");
 if(status==="COMPLETE"&&restored+held!==examined)throw Error("INVALID_RESULT");
 return json({ran:status==="COMPLETE"||status==="RECONCILIATION_REQUIRED",status,examined,restored,held,externalExecution:false},status==="COMPLETE"||status==="DISABLED"?200:503);
 }catch{return json({ran:false,status:"UNAVAILABLE"},503)}
}
