import {NextResponse} from "next/server";
import {validBrand,allowed,catalog,checkout,receipt,download} from "../../../../../lib/entertainment-commerce";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store, private","X-Robots-Tag":"noindex, nofollow"};
const json=(x:unknown,status=200)=>NextResponse.json(x,{status,headers});
export async function GET(req:Request){
 const b=new URL(req.url).searchParams.get("brand");
 if(!validBrand(b)||!allowed(req,b))return json({ok:false},401);
 try{return json(await catalog(b));}catch{return json({enabled:false,items:[]},503);}
}
export async function POST(req:Request){
 const u=new URL(req.url),b=u.searchParams.get("brand"),op=u.searchParams.get("op");
 if(!validBrand(b)||!allowed(req,b))return json({ok:false},401);
 try{const raw=await req.text();if(Buffer.byteLength(raw)>4096)return json({ok:false},413);
 const body=JSON.parse(raw);
 if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false},400);
 if(op==="checkout")return json(await checkout(b,body));
 if(op==="download"){const file=await download(b,body);return file??json({ok:false,error:"Download not available."},404);}
 if(op==="receipt"){const r=await receipt(b,body);return r?json({ok:true,receipt:r}):json({ok:false},404);}
 return json({ok:false},400);
 }catch{return json({ok:false,error:"Unable to complete this request. No payment is confirmed here."},409);}
}
