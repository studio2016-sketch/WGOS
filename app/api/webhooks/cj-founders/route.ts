import {NextResponse} from "next/server";
import {db} from "../../../../lib/db";
import {stripeForEnv,stripeModeForEnv} from "../../../../lib/stripe";
import type Stripe from "stripe";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const brand="charminJermaine";
const answer=(ok:boolean,status=200)=>NextResponse.json({received:ok},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req:Request){
 const secret=process.env.CJ_FOUNDER_WEBHOOK_SECRET,signature=req.headers.get("stripe-signature");
 if(!secret)return answer(false,503);
 if(!signature)return answer(false,400);
 try{
  const sql=db();
  const profile:any[] =await sql`SELECT payment_mode,complete_for_payment,secret_env_var FROM wgos.brand_payment_profiles WHERE brand_id=${brand} LIMIT 1`;
  if(!profile[0]?.complete_for_payment||profile[0].payment_mode!=="DIRECT_STRIPE_ACCOUNT")return answer(false,503);
  const envName=String(profile[0].secret_env_var||""),mode=stripeModeForEnv(envName);
  if(mode!=="LIVE"&&mode!=="TEST")return answer(false,503);
  const client=stripeForEnv(envName);
  let event:Stripe.Event;
  try{event=client.webhooks.constructEvent(await req.text(),signature,secret)}catch{return answer(false,400)}
  if(event.livemode!==(mode==="LIVE"))return answer(false,400);
  if(!["checkout.session.completed","checkout.session.async_payment_succeeded","checkout.session.expired"].includes(event.type))return answer(true);
  const incoming=event.data.object as Stripe.Checkout.Session;
  if(incoming.metadata?.wgos_brand_id!==brand||incoming.metadata?.wgos_payment_kind!=="CJ_FOUNDERS_ORDER")return answer(true);
  const id=incoming.metadata.cj_order_id;
  if(!id||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))return answer(false,400);
  const session=await client.checkout.sessions.retrieve(incoming.id);
  if(session.metadata?.cj_order_id!==id||session.metadata?.wgos_brand_id!==brand||session.mode!=="payment"||session.livemode!==(mode==="LIVE"))return answer(false,400);
  const rows:any[]=await sql`SELECT * FROM wgos.cj_founders_orders WHERE id=${id}::uuid AND stripe_mode=${mode} LIMIT 1`;
  const order=rows[0];
  if(!order||order.stripe_session_id!==session.id)return answer(false,409);
  if(event.type==="checkout.session.expired"){
   if(session.status!=="expired"||session.payment_status==="paid")return answer(false,409);
   await sql`SELECT wgos.cj_expire_order(${id}::uuid,${session.id},${mode})`;
   return answer(true);
  }
  if(session.payment_status!=="paid"||session.status!=="complete")return answer(true);
  if(session.currency!=="usd"||session.amount_subtotal!==order.subtotal_cents||session.amount_total===null||session.amount_total<0)return answer(false,409);
  const email=session.customer_details?.email||order.email;
  if(!email)return answer(false,409);
  if(order.state==="PAID")return answer(true);
  if(order.state==="EXPIRED")return answer(false,409);
  // Checkout API versions represent shipping details differently.
  const data=session as any;
  const shipping=data.collected_information?.shipping_details||data.shipping_details||null;
  if(order.physical&&!shipping)return answer(false,409);
  const updated:any[]=await sql`UPDATE wgos.cj_founders_orders SET state='PAID',paid_at=now(),customer_email=${email},shipping_details=${JSON.stringify(shipping)}::jsonb,total_cents=${session.amount_total} WHERE id=${id}::uuid AND stripe_session_id=${session.id} AND stripe_mode=${mode} AND state IN ('CHECKOUT_OPEN','REVIEW','RESERVED') RETURNING id`;
  if(updated.length)return answer(true);
  const latest:any[]=await sql`SELECT state FROM wgos.cj_founders_orders WHERE id=${id}::uuid`;
  return latest[0]?.state==="PAID"?answer(true):answer(false,409);
 }catch{return answer(false,503)}
}
