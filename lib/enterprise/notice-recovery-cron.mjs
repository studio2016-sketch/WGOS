import {timingSafeEqual,randomUUID} from "node:crypto";
// Dedicated scheduler entry point. No commercial jobs or owner connection.
export async function handleNoticeRecoveryCron(req,{secret,enabled,invoke,observe=()=>{}}){
 const json=(body,status)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Vary":"Authorization"}});
 if(req.method!=="GET")return json({ran:false,error:"METHOD_NOT_ALLOWED"},405);
 const auth=req.headers.get("authorization")||"";
 if(typeof secret!=="string"||secret.length<32||secret.length>512||auth.length>520)return json({ran:false,error:"UNAUTHORIZED"},401);
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(auth);
 if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return json({ran:false,error:"UNAUTHORIZED"},401);
 const runId=randomUUID(),started=Date.now();
 const finish=async(body,httpStatus)=>{
  const record={component:"genesis_notice_recovery",runId,phase:"FINISHED",status:body.status,durationMs:Math.max(0,Date.now()-started),examined:body.examined??0,restored:body.restored??0,held:body.held??0,httpStatus};
  try{await observe(record)}catch{return json({...body,runId,telemetry:"UNCONFIRMED"},503)}
  return json({...body,runId,telemetry:"EMITTED"},httpStatus);
 };
 try{await observe({component:"genesis_notice_recovery",runId,phase:"STARTED",status:"STARTED"})}
 catch{return json({ran:false,status:"UNAVAILABLE",runId,telemetry:"UNCONFIRMED"},503)}
 if(enabled!==true)return finish({ran:false,status:"DISABLED"},200);
 try{
 const result=await invoke();
 if(!result||!["COMPLETE","UNAVAILABLE","DISABLED","RECONCILIATION_REQUIRED"].includes(result.status))throw Error("INVALID_RESULT");
 const {status,examined,restored,held}=result;
 if(![examined,restored,held].every(v=>Number.isInteger(v)&&v>=0&&v<=20)||restored+held>examined||result.externalExecution!==false)throw Error("INVALID_RESULT");
 if(status==="COMPLETE"&&restored+held!==examined)throw Error("INVALID_RESULT");
 return finish({ran:status==="COMPLETE"||status==="RECONCILIATION_REQUIRED",status,examined,restored,held,externalExecution:false},status==="COMPLETE"||status==="DISABLED"?200:503);
 }catch{return finish({ran:false,status:"UNAVAILABLE"},503)}
}
