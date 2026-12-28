import {NextResponse} from "next/server";
import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {db,databaseConfigured} from "../../../../lib/db";
import {stripeForEnv,stripeModeForEnv} from "../../../../lib/stripe";
import type Stripe from "stripe";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const brand="charminJermaine",base=String(process.env.CJ_PORTAL_SITE_ORIGIN||"https://www.charminjermaine.com").replace(/\/$/,"");
const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
const env=(name:string)=>String(process.env[name]||"").trim();
const enabled=(name:string)=>env(name)==="true";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const token=()=>randomBytes(32).toString("hex");
const validToken=(s:string)=>/^[a-f0-9]{64}$/.test(s);
const json=(data:object,status=200)=>NextResponse.json(data,{status,headers});
const fail=(message:string,status=400)=>json({ok:false,error:message},status);
const proxyOK=(req:Request)=>{const key=env("CJ_PORTAL_PROXY_SECRET");return key.length>=32&&timingSafeEqual(Buffer.from(hash(key),"hex"),Buffer.from(hash(req.headers.get("x-cj-proxy")||""),"hex"))};
const authReady=()=>databaseConfigured()&&enabled("CJ_AUTH_ENABLED")&&Boolean(env("CJ_RESEND_API_KEY")&&env("CJ_MEMBER_FROM"));
const planIds=()=>[...new Set(env("CJ_MEMBER_PRICE_IDS").split(",").map(s=>s.trim()).filter(s=>/^price_[A-Za-z0-9]+$/.test(s)))];
const commerceReady=()=>enabled("CJ_COMMERCE_ENABLED")&&env("CJ_TAX_MODE")==="automatic"&&Boolean(env("CJ_FOUNDER_WEBHOOK_SECRET"));
const subsReady=()=>enabled("CJ_SUBSCRIPTION_ENABLED")&&planIds().length>0;
async function stripeProfile(){
 const rows:any[]=await db()`SELECT payment_mode,complete_for_payment,secret_env_var FROM wgos.brand_payment_profiles WHERE brand_id=${brand} LIMIT 1`;
 const p=rows[0];if(!p?.complete_for_payment||p.payment_mode!=="DIRECT_STRIPE_ACCOUNT")throw new Error("BRAND_PAYMENT_NOT_READY");
 const name=String(p.secret_env_var||""),mode=stripeModeForEnv(name);
 if(mode!=="TEST"&&mode!=="LIVE")throw new Error("BRAND_PAYMENT_NOT_READY");
 // Live checkout is an additional deliberate release action; preview/test cannot silently switch to live.
 if(mode==="LIVE"&&!enabled("CJ_LIVE_PAYMENTS_APPROVED"))throw new Error("LIVE_PAYMENTS_NOT_APPROVED");
 return {client:stripeForEnv(name),mode};
}
async function emailOf(req:Request){
 if(!authReady())return null;
 const t=(req.headers.get("authorization")||"").replace(/^Bearer /,"");
 if(!validToken(t))return null;
 const rows:any[]=await db()`SELECT email FROM wgos.cj_fan_sessions WHERE token_hash=${hash(t)} AND revoked_at IS NULL AND expires_at>now() LIMIT 1`;
 return rows[0]?.email?String(rows[0].email):null;
}
async function memberRecord(email:string,mode:string){
 const rows:any[]=await db()`SELECT * FROM wgos.cj_fan_members WHERE email=${email} AND stripe_mode=${mode} LIMIT 1`;return rows[0]||null;
}
async function entitlement(email:string|null){
 if(!email)return {active:false,record:null,profile:null,subscriptions:[] as Stripe.Subscription[]};
 const profile=await stripeProfile();
 const record=await memberRecord(email,profile.mode);
 if(!record?.stripe_customer_id)return {active:false,record,profile,subscriptions:[] as Stripe.Subscription[]};
 const subscriptions:Stripe.Subscription[]=[];
 for await(const sub of profile.client.subscriptions.list({customer:record.stripe_customer_id,status:"all",limit:100}))subscriptions.push(sub);
 const active=subscriptions.some(sub=>sub.status==="active"&&!sub.pause_collection&&sub.items.data.some(item=>planIds().includes(item.price.id)));
 return {active,record,profile,subscriptions};
}
async function getCatalog(member:boolean,ready:boolean,mode:string|null=null){
 const rows:any[]=await db()`SELECT p.*,COALESCE(array_agg(i.variant ORDER BY i.variant) FILTER(WHERE i.enabled AND i.available_units>0 AND i.variant<>''),ARRAY[]::text[]) AS sizes,
 COALESCE(bool_or(i.enabled AND i.available_units>0),false) AS in_stock
 FROM wgos.cj_founders_products p LEFT JOIN wgos.cj_founders_inventory i ON i.sku=p.sku AND i.stripe_mode=${mode}
 WHERE p.members_only=${member} GROUP BY p.sku ORDER BY p.sort_order`;
 return rows.map(p=>({sku:p.sku,name:p.name,category:p.category,description:p.description,art:p.art,priceCents:p.price_cents,membersOnly:p.members_only,sizes:p.sizes,imagePath:p.image_path||undefined,available:ready&&p.enabled&&p.in_stock&&Boolean(p.stripe_tax_code)}));
}
async function plans(client:Stripe){
 if(!subsReady())return [];
 const result=[];
 for(const id of planIds()){
  const p=await client.prices.retrieve(id,{expand:["product"]});
  if(p.active&&p.currency==="usd"&&p.type==="recurring"&&p.unit_amount&&p.recurring?.interval_count===1&&["month","year"].includes(p.recurring.interval)){
   const product=typeof p.product==="object"&&!("deleted" in p.product)?p.product:null;
   result.push({id:p.id,name:product?.name||"Inner Circle Membership",priceCents:p.unit_amount,interval:p.recurring.interval});
  }
 }return result;
}
async function requestLink(req:Request,body:any){
 if(!authReady())return fail("Membership sign-in is not yet open.",503);
 const email=String(body.email||"").trim().toLowerCase();
 if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2)return fail("Enter a valid email address.");
 const binding=req.headers.get("x-cj-login-binding")||"";if(!validToken(binding))return fail("Open the sign-in page in your browser.",400);
 const t=token(),ipHash=hash(env("CJ_PORTAL_PROXY_SECRET")+":"+String(req.headers.get("x-cj-client-ip")||"unknown").slice(0,80));
 const rows:any[]=await db()`SELECT wgos.cj_issue_challenge(${hash(t+":"+binding)},${email},${ipHash}) AS issued`;
 if(!rows[0]?.issued)return json({ok:true});
 const url=base+"/members#access="+t;
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+env("CJ_RESEND_API_KEY"),"Content-Type":"application/json"},body:JSON.stringify({from:env("CJ_MEMBER_FROM"),to:[email],subject:"Your secure Charmin & Jermaine Inner Circle link",text:"Sign in to the Inner Circle within 15 minutes: "+url+"\nIf you didn't request this, ignore this email.",html:'<p>Welcome to the Charmin &amp; Jermaine Inner Circle.</p><p><a href="'+url+'">Sign in securely</a> (expires in 15 minutes).</p><p>If you did not request this, ignore this email.</p>'}),cache:"no-store"});
 if(!r.ok)return fail("The sign-in service is temporarily unavailable.",503);
 return json({ok:true});
}
async function verify(req:Request,body:any){
 if(!authReady())return fail("Membership sign-in is not yet open.",503);
 const t=String(body.token||""),binding=req.headers.get("x-cj-login-binding")||"";if(!validToken(t)||!validToken(binding))return fail("Open the link in the same browser that requested it, or request a new link.",401);
 const s=token();
 const rows:any[]=await db()`WITH claimed AS(UPDATE wgos.cj_fan_challenges SET used_at=now() WHERE token_hash=${hash(t+":"+binding)} AND used_at IS NULL AND expires_at>now() RETURNING email)
 INSERT INTO wgos.cj_fan_sessions(token_hash,email) SELECT ${hash(s)},email FROM claimed RETURNING email`;
 if(!rows[0])return fail("This link is invalid, expired, or already used.",401);
 return json({ok:true,session:s});
}
async function status(req:Request){
 if(!authReady())return json({ok:true,authAvailable:false,signedIn:false,active:false});
 const email=await emailOf(req);if(!email)return json({ok:true,authAvailable:true,signedIn:false,active:false});
 let e;try{e=await entitlement(email)}catch{return json({ok:true,authAvailable:true,signedIn:true,active:false,plans:[],billingAvailable:false})}
 if(!e.profile)return json({ok:true,authAvailable:true,signedIn:true,active:false,plans:[]});
 if(!e.active)return json({ok:true,authAvailable:true,signedIn:true,active:false,billingAvailable:Boolean(e.record?.stripe_customer_id),plans:await plans(e.profile.client)});
 const media:any[]=enabled("CJ_MEDIA_ENABLED")?await db()`SELECT id,title,kind FROM wgos.cj_fan_media WHERE published ORDER BY sort_order,id`:[];
 return json({ok:true,authAvailable:true,signedIn:true,active:true,billingAvailable:true,media,products:await getCatalog(true,commerceReady(),e.profile.mode)});
}
async function subscribe(email:string,body:any){
 if(!subsReady())return fail("Subscriptions are not yet open.",503);
 const e=await entitlement(email);if(!e.profile)return fail("Subscriptions are not yet open.",503);
 if(e.active||e.subscriptions.some(s=>!["canceled","incomplete_expired"].includes(s.status)))return fail("You already have a subscription or pending billing. Manage it in your account.",409);
 const {client,mode}=e.profile,id=String(body.priceId||"");
 if(!(await plans(client)).some(p=>p.id===id))return fail("This membership plan is unavailable.",409);
 const sql=db(),claim=token();
 await sql`INSERT INTO wgos.cj_fan_members(email,stripe_mode) VALUES(${email},${mode}) ON CONFLICT DO NOTHING`;
 const claimed:any[]=await sql`UPDATE wgos.cj_fan_members SET checkout_claim=${claim},checkout_expires_at=now()+interval '35 minutes',checkout_session_id=NULL
 WHERE email=${email} AND stripe_mode=${mode} AND (checkout_expires_at IS NULL OR checkout_expires_at<=now()) RETURNING *`;
 if(!claimed[0])return fail("A membership checkout is already open. Complete it or try again after it expires.",409);
 let customer=String(claimed[0].stripe_customer_id||"");
 if(!customer){const c=await client.customers.create({email,metadata:{wgos_brand_id:brand,wgos_customer_kind:"CJ_FAN"}},{idempotencyKey:"cj-fan-"+mode+"-"+hash(email)});
 customer=c.id;await sql`UPDATE wgos.cj_fan_members SET stripe_customer_id=${customer} WHERE email=${email} AND stripe_mode=${mode} AND checkout_claim=${claim}`;}
 // Recheck after acquiring the checkout claim to avoid duplicate subscriptions.
 const existing=await client.subscriptions.list({customer,status:"all",limit:100});
 if(existing.data.some(s=>!["canceled","incomplete_expired"].includes(s.status)))return fail("Manage your existing subscription in your account.",409);
 const session=await client.checkout.sessions.create({mode:"subscription",customer,line_items:[{price:id,quantity:1}],payment_method_types:["card"],
 expires_at:Math.floor(Date.now()/1000)+31*60,success_url:base+"/members?membership=complete",cancel_url:base+"/members",
 metadata:{wgos_brand_id:brand,wgos_payment_kind:"CJ_MEMBERSHIP"},subscription_data:{metadata:{wgos_brand_id:brand,wgos_payment_kind:"CJ_MEMBERSHIP"}}},{idempotencyKey:"cj-sub-"+claim});
 await sql`UPDATE wgos.cj_fan_members SET checkout_session_id=${session.id} WHERE email=${email} AND stripe_mode=${mode} AND checkout_claim=${claim}`;
 if(!session.url)throw new Error("CHECKOUT_URL_MISSING");return json({ok:true,url:session.url});
}
async function billing(email:string){
 const e=await entitlement(email);if(!e.profile||!e.record?.stripe_customer_id)return fail("No subscription billing account is available.",404);
 const session=await e.profile.client.billingPortal.sessions.create({customer:e.record.stripe_customer_id,return_url:base+"/members"});
 return json({ok:true,url:session.url});
}
function normalizeCart(value:any){
 if(!Array.isArray(value)||!value.length||value.length>12)throw new Error("INVALID_CART");
 const seen=new Set<string>();
 return value.map(item=>{const sku=String(item?.sku||""),size=String(item?.size||""),quantity=item?.quantity,key=sku+"|"+size;
 if(!/^[a-z0-9_-]{1,50}$/.test(sku)||!/^[A-Za-z0-9]{0,12}$/.test(size)||!Number.isInteger(quantity)||quantity<1||quantity>5||seen.has(key))throw new Error("INVALID_CART");seen.add(key);
 return {sku,size,quantity};});
}
async function checkout(req:Request,body:any){
 if(!commerceReady())return fail("Online purchasing is not yet open.",503);
 let cart;try{cart=normalizeCart(body.items)}catch{return fail("Invalid shopping bag.");}
 const sql=db(),email=await emailOf(req),profile=await stripeProfile();
 const products:any[]=await sql`SELECT sku,members_only,physical FROM wgos.cj_founders_products WHERE sku=ANY(${cart.map(i=>i.sku)}::text[])`;
 if(products.length!==new Set(cart.map(i=>i.sku)).size)return fail("An item is unavailable.",409);
 let member=false;if(products.some(p=>p.members_only)){if(!email)return fail("An active membership is required for this item.",403);member=(await entitlement(email)).active;if(!member)return fail("An active membership is required for this item.",403)}
 const countries=env("CJ_SHIP_COUNTRIES").split(",").map(s=>s.trim()).filter(s=>/^[A-Z]{2}$/.test(s));
 const shippingRates=env("CJ_SHIPPING_RATE_IDS").split(",").map(s=>s.trim()).filter(s=>/^shr_[A-Za-z0-9]+$/.test(s));
 if(products.some(p=>p.physical)&&(!countries.length||!shippingRates.length))return fail("Shipping is not yet configured.",503);
 // Rate limit order reservations by authenticated email or a salted IP hash. DB function serializes stock.
 const actor=hash(env("CJ_PORTAL_PROXY_SECRET")+":"+(email||req.headers.get("x-cj-client-ip")||"unknown"));
 const allowed:any[]=await sql`SELECT wgos.cj_allow_checkout(${actor}) AS allowed`;if(!allowed[0]?.allowed)return fail("Too many checkout attempts. Please try again later.",429);
 const {client,mode}=profile;
 let orderId:string;try{const r:any[]=await sql`SELECT wgos.cj_reserve_order(${JSON.stringify(cart)}::jsonb,${email},${member},${mode}) AS id`;orderId=String(r[0].id)}catch{return fail("An item is unavailable or your bag has changed.",409)}
 const rows:any[]=await sql`SELECT * FROM wgos.cj_founders_orders WHERE id=${orderId}::uuid`;const order=rows[0];
 // If creation fails ambiguously, preserve reservation for reconciliation, never release stock on assumption.
 try{
  const params:Stripe.Checkout.SessionCreateParams={mode:"payment",payment_method_types:["card"],customer_email:email||undefined,customer_creation:"always",automatic_tax:{enabled:true},
  line_items:(order.cart as any[]).map(i=>({quantity:i.quantity,price_data:{currency:"usd",unit_amount:i.priceCents,product_data:{name:i.name+(i.size?" — "+i.size:""),tax_code:i.taxCode,metadata:{wgos_brand_id:brand,cj_sku:i.sku,cj_variant:i.size}}}})),
  expires_at:Math.floor(Date.now()/1000)+31*60,success_url:base+(member?"/members":"/shop")+"?order=complete",cancel_url:base+(member?"/members":"/shop")+"?order=cancelled",
  metadata:{wgos_brand_id:brand,wgos_payment_kind:"CJ_FOUNDERS_ORDER",cj_order_id:orderId},payment_intent_data:{metadata:{wgos_brand_id:brand,cj_order_id:orderId}}};
  if(order.physical){params.shipping_address_collection={allowed_countries:countries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[]};params.shipping_options=shippingRates.map(shipping_rate=>({shipping_rate}))}
  const session=await client.checkout.sessions.create(params,{idempotencyKey:"cj-order-"+orderId});
  await sql`UPDATE wgos.cj_founders_orders SET stripe_session_id=${session.id},state='CHECKOUT_OPEN' WHERE id=${orderId}::uuid AND state='RESERVED'`;
  if(!session.url)throw new Error("CHECKOUT_URL_MISSING");
  return json({ok:true,url:session.url});
 }catch{await sql`UPDATE wgos.cj_founders_orders SET state='REVIEW' WHERE id=${orderId}::uuid AND state='RESERVED'`;return fail("Checkout could not be opened. Please try again later.",503)}
}
async function media(req:Request){
 const email=await emailOf(req);if(!email||!(await entitlement(email)).active)return fail("Active membership required.",403);
 if(!enabled("CJ_MEDIA_ENABLED"))return fail("Media unavailable.",404);
 const id=new URL(req.url).searchParams.get("id")||"";if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return fail("Media unavailable.",404);
 const rows:any[]=await db()`SELECT kind,object_path FROM wgos.cj_fan_media WHERE id=${id} AND published LIMIT 1`;const m=rows[0];
 const origin=env("CJ_PRIVATE_MEDIA_ORIGIN"),bearer=env("CJ_PRIVATE_MEDIA_BEARER_TOKEN");
 if(!m||!origin||!bearer)return fail("Media unavailable.",404);
 const target=new URL(origin);if(target.protocol!=="https:"||target.username||target.password||target.pathname!=="/"||target.search||target.hash)return fail("Media unavailable.",404);
 const path=String(m.object_path);if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.startsWith("//")||path.includes(".."))return fail("Media unavailable.",404);
 const url=new URL(path,target);if(url.origin!==target.origin)return fail("Media unavailable.",404);
 const h:Record<string,string>={Authorization:"Bearer "+bearer};const range=req.headers.get("range");if(range){if(!/^bytes=\d*-\d*$/.test(range))return fail("Invalid range.",416);h.Range=range}
 const r=await fetch(url,{headers:h,cache:"no-store",redirect:"error"});
 const type=r.headers.get("content-type")||"";
 if(!r.ok||!(m.kind==="image"?/^image\/(jpeg|png|webp|avif)(;|$)/i:/^video\/(mp4|webm)(;|$)/i).test(type))return fail("Media unavailable.",404);
 const out:Record<string,string>={...headers,"Content-Type":type,"Content-Disposition":"inline"};for(const k of ["content-length","content-range","accept-ranges"])if(r.headers.has(k))out[k]=r.headers.get(k)!;
 return new Response(r.body,{status:r.status,headers:out});
}
export async function GET(req:Request){
 if(!proxyOK(req))return fail("Unauthorized.",401);
 try{const action=new URL(req.url).searchParams.get("action");
 if(action==="catalog"){let ready=false,mode:string|null=null;if(commerceReady()){try{mode=(await stripeProfile()).mode;ready=true}catch{}}return json({ok:true,products:await getCatalog(false,ready,mode)})}
 if(action==="status")return await status(req);
 if(action==="media")return await media(req);
 return fail("Not found.",404)}catch{return fail("The collection service is temporarily unavailable.",503)}
}
export async function POST(req:Request){
 if(!proxyOK(req))return fail("Unauthorized.",401);
 try{const raw=await req.text();if(raw.length>16000)return fail("Request too large.",413);const body=JSON.parse(raw);
 if(body.action==="request-link")return await requestLink(req,body);
 if(body.action==="verify")return await verify(req,body);
 if(body.action==="checkout")return await checkout(req,body);
 if(body.action==="logout"){const t=(req.headers.get("authorization")||"").replace(/^Bearer /,"");if(validToken(t))await db()`UPDATE wgos.cj_fan_sessions SET revoked_at=now() WHERE token_hash=${hash(t)}`;return json({ok:true})}
 const email=await emailOf(req);if(!email)return fail("Sign in to continue.",401);
 if(body.action==="subscribe")return await subscribe(email,body);
 if(body.action==="billing")return await billing(email);
 return fail("Not found.",404)
 }catch{return fail("The collection service is temporarily unavailable.",503)}
}
