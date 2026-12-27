import "server-only";
import {db} from "./db";
import {sendGoogleEmail,googleManagementConfigured} from "./google-workspace";
import {deliverOwnerAlerts} from "./owner-inbound.mjs";
export async function dispatchOwnerAlerts(messageId:string|null=null){
 if(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED!=="true"||process.env.WGOS_ENVIRONMENT==="staging"||process.env.VERCEL_ENV==="preview"||!googleManagementConfigured())return {sent:0,uncertain:0};
 try{return await deliverOwnerAlerts(db(),sendGoogleEmail,{messageId,enabled:true,origin:process.env.WGOS_PUBLIC_BASE_URL})}
 catch{return {sent:0,uncertain:1}}
}
