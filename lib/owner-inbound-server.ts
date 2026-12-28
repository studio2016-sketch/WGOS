import "server-only";
import {db,genesisSchedulerDb} from "./db";
import {sendGoogleEmail,googleManagementConfigured} from "./google-workspace";
import {deliverOwnerAlerts} from "./owner-inbound.mjs";
import {restrictedOperationsGate} from "./enterprise/restricted-scheduler.mjs";
async function ownerAlertAllowed(){
 // Direct inquiry-triggered calls and scheduled calls share the same release gate.
 // Missing configuration is a hold, never a permissive legacy fallback.
 if(process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED!=="true"||process.env.WGOS_ENVIRONMENT!=="production"||process.env.VERCEL_ENV!=="production"||process.env.WGOS_OPERATIONS_CONTROL_ENABLED!=="true"||!googleManagementConfigured())return false;
 try{return (await restrictedOperationsGate((parts,...params)=>genesisSchedulerDb()(parts,...params))).allowed===true}catch{return false}
}
export async function dispatchOwnerAlerts(messageId:string|null=null){
 try{
  if(!await ownerAlertAllowed())return {sent:0,uncertain:0};
  return await deliverOwnerAlerts(db(),sendGoogleEmail,{messageId,enabled:true,origin:process.env.WGOS_PUBLIC_BASE_URL,authorizeSend:ownerAlertAllowed});
 }catch{return {sent:0,uncertain:1}}
}
