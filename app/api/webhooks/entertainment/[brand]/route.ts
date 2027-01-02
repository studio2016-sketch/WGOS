import {NextResponse} from "next/server";
import {validBrand,payment,settle,reconcilePaymentEvent} from "../../../../../lib/entertainment-commerce";
export const runtime="nodejs";
export async function POST(req:Request,{params}:{params:Promise<{brand:string}>}){
 const {brand}=await params;
 if(!validBrand(brand))return NextResponse.json({ok:false},{status:404});
 try{
 const sig=req.headers.get("stripe-signature");if(!sig)throw new Error("Signature required");
 const p=await payment(brand);
 const e=p.client.webhooks.constructEvent(await req.text(),sig,p.secret);
 if(e.livemode)throw new Error("Test only");
 if(["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.async_payment_failed","checkout.session.expired"].includes(e.type)){
  const s=e.data.object as {id:string;metadata?:Record<string,string>};
  if(s.metadata?.wgos_entertainment_order_id)await settle(brand,s.id,undefined,e.type==="checkout.session.async_payment_failed");
 }else if(["refund.created","refund.updated","refund.failed","charge.refunded","charge.dispute.created","charge.dispute.updated","charge.dispute.closed"].includes(e.type)){
  await reconcilePaymentEvent(brand,e.data.object);
 }
 return NextResponse.json({received:true});
 }catch{return NextResponse.json({ok:false},{status:400});}
}
