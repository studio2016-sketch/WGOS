import {openServiceBooking} from "../../../../../lib/service-booking-runtime";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const headers={"Cache-Control":"no-store, private","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
 try{
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({ok:false,error:"INVALID_REQUEST"},400);
  const raw=await req.text();if(raw.length>512)return json({ok:false,error:"INVALID_REQUEST"},400);
  const body=JSON.parse(raw);
  if(!body||Object.keys(body).length!==2||typeof body.brand!=="string"||typeof body.access!=="string")return json({ok:false,error:"INVALID_REQUEST"},400);
  const {id}=await params;return json({ok:true,booking:await openServiceBooking(body.brand,id,body.access,req.headers.get("x-wgos-booking-origin")||"")});
 }catch{return json({ok:false,error:"BOOKING_UNAVAILABLE"},403)}
}
