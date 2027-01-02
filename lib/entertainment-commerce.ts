import "server-only";
import {neon} from "@neondatabase/serverless";
import {createHash, timingSafeEqual} from "node:crypto";
import {stripeFromKey} from "./stripe";
import {checkoutBranding, sellerCredentials, sellerPrefixes, sellerVerifier, type CommerceBrand} from "./entertainment-seller";
export type {CommerceBrand} from "./entertainment-seller";
export const brands = sellerPrefixes;
const verifySeller = sellerVerifier();
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validBrand=(b:unknown):b is CommerceBrand=>b==="jermaine"||b==="charminJermaine";
export const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
export function configured(b:CommerceBrand){
 const n=brands[b];
 return process.env.VERCEL_ENV!=="production" && process.env.ENTERTAINMENT_COMMERCE_MODE==="test" &&
 Boolean(process.env.ENTERTAINMENT_STAGING_DATABASE_URL && process.env["ENTERTAINMENT_"+n+"_PROXY_SECRET"] &&
 process.env["ENTERTAINMENT_"+n+"_RETURN_ORIGIN"] && process.env["ENTERTAINMENT_"+n+"_WEBHOOK_SECRET"] &&
 sellerCredentials(b,process.env));
}
export function storeDb(){
 if(process.env.VERCEL_ENV==="production"||process.env.ENTERTAINMENT_COMMERCE_MODE!=="test"||!process.env.ENTERTAINMENT_STAGING_DATABASE_URL)throw new Error("Commerce pilot disabled");
 return neon(process.env.ENTERTAINMENT_STAGING_DATABASE_URL);
}
export function allowed(req:Request,b:CommerceBrand){
 const expected=process.env["ENTERTAINMENT_"+brands[b]+"_PROXY_SECRET"]||"";
 const got=req.headers.get("authorization")||"";
 return expected.length>=32 && Buffer.byteLength(got)===Buffer.byteLength("Bearer "+expected) && timingSafeEqual(Buffer.from(got),Buffer.from("Bearer "+expected));
}
export async function payment(b:CommerceBrand){
 if(!configured(b))throw new Error("Commerce pilot disabled");
 const credentials = sellerCredentials(b, process.env);
 if (!credentials) throw new Error("Independent seller account required");
 const origin=new URL(process.env["ENTERTAINMENT_"+brands[b]+"_RETURN_ORIGIN"]!);
 // Never return test customers to either live artist domain.
 if(origin.protocol!=="https:"||origin.origin!==origin.href.replace(/\/$/,"")||/(^|\.)jermainewilliams\.com$|(^|\.)charminjermaine\.com$/i.test(origin.hostname))throw new Error("Isolated return origin required");
 const client = stripeFromKey(credentials.key);
 await verifySeller(b, credentials, () => client.rawRequest("GET", "/v1/account", {}));
 return {client,secret:process.env["ENTERTAINMENT_"+brands[b]+"_WEBHOOK_SECRET"]!,origin:origin.origin};
}
export async function catalog(b:CommerceBrand){
 if(!configured(b))return {enabled:false,items:[]};
 const sql=storeDb();
 const items=await sql`SELECT id,sku,kind,title,description,price_cents,event_at,venue,
 CASE WHEN stock_limit IS NULL THEN NULL ELSE stock_limit-held-sold END AS remaining
 FROM wgos.entertainment_products WHERE brand_id=${b} AND active AND (kind<>'TICKET' OR event_at>now()) AND (kind<>'DIGITAL' OR ${digitalReady(b)})
 AND (stock_limit IS NULL OR stock_limit>held+sold) ORDER BY event_at NULLS LAST,title`;
 return {enabled:true,mode:"test",items};
}
export async function checkout(b:CommerceBrand,input:Record<string,unknown>){
 const p=await payment(b),sql=storeDb();
 const product=String(input.productId||""),request=String(input.requestId||""),qty=Number(input.quantity),key=String(input.receiptKey||"");
 if(!uuid.test(product)||!uuid.test(request)||!/^[a-f0-9]{64}$/.test(key)||!Number.isInteger(qty)||qty<1||qty>8)throw new Error("Invalid checkout");
 const candidate=(await sql`SELECT kind,asset_key,cancelled_at FROM wgos.entertainment_products WHERE id=${product}::uuid AND brand_id=${b}`)[0];
 if(!candidate||(candidate.kind==="DIGITAL"&&(!digitalReady(b)||!safeAssetKey(candidate.asset_key))))throw new Error("Product unavailable");
 const rows=await sql`SELECT * FROM wgos.entertainment_reserve(${b},${product}::uuid,${qty},${request}::uuid,${sha(key)})`;
 const o=rows[0]; if(!o)throw new Error("Unavailable");
 const order=String(o.id), path=b==="jermaine"?"/store.html":"/store";
 if(o.state!=="HELD"||candidate.cancelled_at)return {orderId:order,receiptAvailable:true};
 if(o.stripe_session_id){
  const existing=await p.client.checkout.sessions.retrieve(String(o.stripe_session_id));
  const result=await reconcileSession(b,existing,order);
  if(result.state!=="HELD")return {orderId:order,receiptAvailable:true};
  if(existing.status!=="open"||!existing.url)throw new Error("Checkout under review");
  return {url:existing.url};
 }
 // A late retry must not create a new Stripe session after its supported expiry window.
 if(new Date(o.expires_at).getTime()-Date.now()<31*60*1000)throw new Error("Checkout under review");
 const checkoutSession=await p.client.checkout.sessions.create({
 branding_settings:checkoutBranding(b),
 mode:"payment",client_reference_id:order,
 integration_identifier:b==="jermaine"?"wgos_solo_qadnrkvp":"wgos_duo_ztgwfkmr",
 line_items:[{price_data:{currency:"usd",product_data:{name:String(o.title)},unit_amount:Number(o.unit_cents)},quantity:qty}],
 expires_at:Math.floor(new Date(o.expires_at).getTime()/1000),
 metadata:{wgos_entertainment_order_id:order,wgos_brand_id:b},
 payment_intent_data:{metadata:{wgos_entertainment_order_id:order,wgos_brand_id:b}},
 ...(o.kind==="PHYSICAL"?{shipping_address_collection:{allowed_countries:["US"] as ("US")[]}}:{}),
 success_url:p.origin+path+"#receipt="+encodeURIComponent(order)+"&key="+encodeURIComponent(key),
 cancel_url:p.origin+path+"#cancelled",
 },{idempotencyKey:"entertainment:"+order});
 // On transport/attach failures, leave the hold in place; reconcile via Stripe before releasing.
 if(!checkoutSession.id.startsWith("cs_test_")||!checkoutSession.url)throw new Error("Test session not returned");
 await reconcileSession(b,checkoutSession,order);
 return {url:checkoutSession.url};
}
type TestSession=Awaited<ReturnType<Awaited<ReturnType<typeof payment>>["client"]["checkout"]["sessions"]["retrieve"]>>;
async function reconcileSession(b:CommerceBrand,s:TestSession,expectedOrder?:string,asyncFailure=false){
 const id=s.id,o=s.metadata?.wgos_entertainment_order_id||"";
 if(!/^cs_test_[A-Za-z0-9]+$/.test(id)||s.livemode||s.metadata?.wgos_brand_id!==b||!uuid.test(o)||s.client_reference_id!==o||s.mode!=="payment"||s.currency!=="usd"||(expectedOrder&&o!==expectedOrder))throw new Error("Invalid session context");
 const sql=storeDb();
 const row=(await sql`SELECT id,stripe_session_id,state,unit_cents,quantity FROM wgos.entertainment_orders WHERE id=${o}::uuid AND brand_id=${b}`)[0];
 if(!row||(row.stripe_session_id&&row.stripe_session_id!==id)||s.amount_total!==Number(row.unit_cents)*Number(row.quantity))throw new Error("Payment does not match order");
 const paid=s.payment_status==="paid",expired=s.status==="expired"&&!paid;
 let failed = false;
 if (asyncFailure && !paid && !expired && s.status === "complete" && s.payment_status === "unpaid") {
  const intentId = objectId(s.payment_intent);
  if (!intentId) throw new Error("Failed payment intent missing");
  const {client} = await payment(b);
  const intent = await client.paymentIntents.retrieve(intentId);
  if (intent.livemode || intent.currency !== s.currency || intent.amount !== s.amount_total ||
      intent.metadata?.wgos_brand_id !== b || intent.metadata?.wgos_entertainment_order_id !== o)
    throw new Error("Failed payment does not match order");
  failed = intent.status === "requires_payment_method" || intent.status === "canceled";
  if (!failed) throw new Error("Payment failure is not yet confirmed");
 }
 if(!paid&&!expired&&!failed){
  // Bind only a provider-verified matching session. Never release a hold from the local clock.
  const bound=await sql`UPDATE wgos.entertainment_orders SET stripe_session_id=${id}
   WHERE id=${o}::uuid AND brand_id=${b} AND state='HELD'
   AND (stripe_session_id IS NULL OR stripe_session_id=${id}) RETURNING id`;
  if(!bound[0])throw new Error("Checkout state changed");
  return {state:"HELD",providerStatus:String(s.status||"unknown")};
 }
 const shipping=(s as unknown as {collected_information?:{shipping_details?:unknown};shipping_details?:unknown});
 const state=paid?"PAID":"RELEASED";
 if(paid){
  const review=await readPaymentReview(b,s,o,Number(row.unit_cents)*Number(row.quantity));
  await sql`SELECT wgos.entertainment_paid_review(${o}::uuid,${b},${id},${Number(s.amount_total||0)},${s.customer_details?.email||null},${JSON.stringify(shipping.collected_information?.shipping_details??shipping.shipping_details??null)}::jsonb,${review.intent},${review.refunded},${review.risk})`;
 }else await sql`SELECT wgos.entertainment_settle(${o}::uuid,${b},${id},${state},${Number(s.amount_total||0)},${s.customer_details?.email||null},${JSON.stringify(shipping.collected_information?.shipping_details??shipping.shipping_details??null)}::jsonb)`;
 return {state,providerStatus:String(s.status||"unknown")};
}
function objectId(x:unknown):string{
 return typeof x==="string"?x:x&&typeof x==="object"&&"id" in x?String(x.id):"";
}
async function readPaymentReview(b:CommerceBrand,s:TestSession,order:string,amount:number){
 const {client}=await payment(b),intent=objectId(s.payment_intent);
 if(!/^pi_[A-Za-z0-9]+$/.test(intent))throw new Error("Payment intent missing");
 const pi=await client.paymentIntents.retrieve(intent);
 if(pi.livemode||pi.id!==intent||pi.status!=="succeeded"||pi.currency!=="usd"||pi.amount_received!==amount||
 pi.metadata?.wgos_brand_id!==b||pi.metadata?.wgos_entertainment_order_id!==order)throw new Error("Payment intent mismatch");
 const chargeId=objectId(pi.latest_charge);if(!chargeId)throw new Error("Charge missing");
 const charge=await client.charges.retrieve(chargeId);
 if(charge.livemode||charge.id!==chargeId||!charge.paid||!charge.captured||charge.currency!=="usd"||charge.amount!==amount||objectId(charge.payment_intent)!==intent)throw new Error("Charge mismatch");
 const refunds=await client.refunds.list({charge:charge.id,limit:100});
 // An incomplete provider snapshot is never treated as clear.
 if(refunds.has_more)throw new Error("Refund history requires review");
 let refunded=0,risk=charge.disputed;
 for(const r of refunds.data){
  if(r.currency!=="usd"||objectId(r.charge)!==chargeId||!Number.isSafeInteger(r.amount)||r.amount<1)throw new Error("Refund mismatch");
  if(r.status==="succeeded")refunded+=r.amount;
  else if(r.status!=="failed"&&r.status!=="canceled")risk=true;
 }
 if(refunded>amount)throw new Error("Refund total mismatch");
 if(charge.amount_refunded!==refunded||charge.refunded&&refunded!==amount)risk=true;
 return {intent,refunded,risk};
}
export async function reconcilePaymentIntent(b:CommerceBrand,paymentIntentId:string){
 if(!/^pi_[A-Za-z0-9]+$/.test(paymentIntentId))throw new Error("Invalid payment intent");
 const pi=await (await payment(b)).client.paymentIntents.retrieve(paymentIntentId);
 if(pi.livemode)throw new Error("Test only");
 const o=pi.metadata?.wgos_entertainment_order_id;
 if(!o)return {ignored:true};
 if(pi.metadata?.wgos_brand_id!==b||!uuid.test(o))throw new Error("Payment intent brand mismatch");
 const row=(await storeDb()`SELECT stripe_session_id,payment_intent_id FROM wgos.entertainment_orders WHERE id=${o}::uuid AND brand_id=${b}`)[0];
 if(!row||!row.stripe_session_id||(row.payment_intent_id&&row.payment_intent_id!==pi.id))throw new Error("Session not attached");
 return settle(b,String(row.stripe_session_id),o);
}
export async function reconcilePaymentEvent(b:CommerceBrand,obj:unknown){
 if(!obj||typeof obj!=="object")throw new Error("Invalid event object");
 const value=obj as {payment_intent?:unknown;charge?:unknown;object?:unknown;id?:unknown};
 let id=objectId(value.payment_intent);
 if(!id&&value.charge){const c=await (await payment(b)).client.charges.retrieve(objectId(value.charge));id=objectId(c.payment_intent);}
 if(!id)return {ignored:true};
 return reconcilePaymentIntent(b,id);
}
export async function expireTestOrder(b:CommerceBrand,id:string){
 if(!uuid.test(id))throw new Error("Invalid order");
 const row=(await storeDb()`SELECT stripe_session_id,state FROM wgos.entertainment_orders WHERE id=${id}::uuid AND brand_id=${b}`)[0];
 if(!row||!row.stripe_session_id)throw new Error("Matching session required");
 const sid=String(row.stripe_session_id),{client}=await payment(b);
 const s=await client.checkout.sessions.retrieve(sid);
 await reconcileSession(b,s,id);
 if(s.status==="open"&&s.payment_status!=="paid"){
  try{await client.checkout.sessions.expire(sid,{}, {idempotencyKey:"entertainment-expire:"+id});}catch{/* Re-read: a concurrent payment or timeout must not be called a cancellation. */}
 }
 return settle(b,sid,id);
}
export async function settle(b:CommerceBrand,id:string,expectedOrder?:string,asyncFailure=false){
 if(!/^cs_test_[A-Za-z0-9]+$/.test(id))throw new Error("Invalid test session");
 const {client}=await payment(b);
 return reconcileSession(b,await client.checkout.sessions.retrieve(id),expectedOrder,asyncFailure);
}
export async function reconcileOrder(b:CommerceBrand,id:string,provided?:string){
 if(!uuid.test(id))throw new Error("Invalid order");
 const row=(await storeDb()`SELECT stripe_session_id,state FROM wgos.entertainment_orders WHERE id=${id}::uuid AND brand_id=${b}`)[0];
 if(!row)throw new Error("Order not found");
 if(provided&&row.stripe_session_id&&provided!==row.stripe_session_id)throw new Error("Session mismatch");
 const session=provided||row.stripe_session_id;
 if(!session)return {state:String(row.state),providerStatus:"SESSION_NOT_IDENTIFIED"};
 return settle(b,String(session),id);
}
export async function receipt(b:CommerceBrand,input:Record<string,unknown>){
 const id=String(input.orderId||""),key=String(input.key||"");if(!uuid.test(id)||!/^[a-f0-9]{64}$/.test(key))return null;
 if(!configured(b))return null;
 const sql=storeDb();
 const find=()=>sql`SELECT o.id,o.kind,o.title,o.quantity,o.unit_cents,o.event_at,o.venue,o.state,o.stripe_session_id,o.entitlement_state,o.refunded_cents,p.cancelled_at FROM wgos.entertainment_orders o JOIN wgos.entertainment_products p ON p.id=o.product_id WHERE o.id=${id}::uuid AND o.brand_id=${b} AND o.receipt_hash=${sha(key)}`;
 let o=(await find())[0];if(!o)return null;
 // Recover from a delayed webhook using provider verification, never the browser's success signal.
 if((o.state==="HELD"||o.state==="PAID")&&o.stripe_session_id){await settle(b,String(o.stripe_session_id),id);o=(await find())[0];if(!o)return null;}
 const access=o.state==="PAID"&&o.entitlement_state==="ACTIVE"&&!o.cancelled_at;
 const tickets=access&&o.kind==="TICKET"?await sql`SELECT id,sequence,redeemed_at FROM wgos.entertainment_tickets WHERE order_id=${id}::uuid ORDER BY sequence`:[];
 return {id:String(o.id),kind:String(o.kind),title:String(o.title),quantity:Number(o.quantity),unit_cents:Number(o.unit_cents),event_at:o.event_at??null,venue:o.venue??null,state:String(o.state),entitlementState:o.cancelled_at?"EVENT_CANCELLED":String(o.entitlement_state),refundedCents:Number(o.refunded_cents),tickets,fulfillment:!access?null:o.kind==="TICKET"?"TICKET_CODES":o.kind==="DIGITAL"?(digitalReady(b)?"DIGITAL_DOWNLOAD":"DOWNLOAD_PENDING_APPROVED_DELIVERY"):"MANUAL_SHIPPING_REVIEW"};
}

// Private test-only download service. Never return object URLs or bearer tokens to browsers.
export function safeAssetKey(key:unknown):key is string{
 return typeof key==="string" && key.length<=200 && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) &&
 key.split("/").every(x=>x!==""&&x!=="."&&x!=="..");
}
function assetSettings(b:CommerceBrand){
 const n=brands[b],raw=process.env["ENTERTAINMENT_"+n+"_ASSET_ORIGIN"]||"",token=process.env["ENTERTAINMENT_"+n+"_ASSET_TOKEN"]||"";
 if(!raw||token.length<32||!configured(b))return null;
 try{const u=new URL(raw);if(u.protocol!=="https:"||u.origin!==u.href.replace(/\/$/,"")||["wgos.app","www.wgos.app"].includes(u.hostname))return null;return{origin:u.origin,token};}catch{return null;}
}
export const digitalReady=(b:CommerceBrand)=>Boolean(assetSettings(b));
export async function download(b:CommerceBrand,input:Record<string,unknown>){
 const settings=assetSettings(b);
 const id=String(input.orderId||""),key=String(input.key||"");
 if(!settings||!uuid.test(id)||!/^[a-f0-9]{64}$/.test(key))return null;
 const paid=await receipt(b,input);
 if(!paid||paid.kind!=="DIGITAL"||paid.state!=="PAID"||paid.entitlementState!=="ACTIVE")return null;
 const r=(await storeDb()`SELECT asset_key FROM wgos.entertainment_orders WHERE id=${id}::uuid AND brand_id=${b} AND receipt_hash=${sha(key)} AND state='PAID' AND entitlement_state='ACTIVE' AND kind='DIGITAL'`)[0];
 if(!r||!safeAssetKey(r.asset_key))return null;
 const path=r.asset_key.split("/").map(encodeURIComponent).join("/");
 const upstream=await fetch(settings.origin+"/assets/"+path,{headers:{Authorization:"Bearer "+settings.token},redirect:"error",cache:"no-store"});
 const size=Number(upstream.headers.get("content-length"));
 if(!upstream.ok||!upstream.body||!Number.isSafeInteger(size)||size<1||size>50000000)return null;
 const filename=r.asset_key.split("/").pop()!.replace(/[^A-Za-z0-9._-]/g,"_");
 return new Response(upstream.body,{headers:{"Content-Type":"application/octet-stream","Content-Length":String(size),"Content-Disposition":'attachment; filename="'+filename+'"',"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"}});
}
