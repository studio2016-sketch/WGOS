import {acceptServiceBookingWebhook} from "../../../../../lib/service-booking-runtime";
export const runtime="nodejs";
export async function POST(req:Request,{params}:{params:Promise<{brand:string}>}){
 const headers={"Cache-Control":"no-store, private"};
 try{
  const signature=req.headers.get("stripe-signature");if(!signature)return Response.json({ok:false},{status:400,headers});
  const {brand}=await params,raw=await req.text();if(raw.length>1000000)return Response.json({ok:false},{status:413,headers});
  return Response.json(await acceptServiceBookingWebhook(brand,raw,signature),{headers});
 }catch{return Response.json({ok:false,error:"WEBHOOK_REJECTED"},{status:400,headers})}
}
