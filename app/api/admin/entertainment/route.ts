import {NextResponse} from "next/server";
import {requireApiUser,requireApiBrandAdmin} from "../../../../lib/authz";
import {validBrand,storeDb,uuid,configured,safeAssetKey,digitalReady,reconcileOrder,expireTestOrder} from "../../../../lib/entertainment-commerce";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 const auth=await requireApiUser();if(!auth.ok)return NextResponse.json({ok:false,error:auth.error},{status:auth.status});
 try{const b=await req.json(),brand=b.brandId;
 if(!validBrand(brand)||!configured(brand))return NextResponse.json({ok:false},{status:503});
 const access=await requireApiBrandAdmin(auth.identity,brand);if(!access.ok)return NextResponse.json({ok:false,error:access.error},{status:access.status});
 const sql=storeDb();
 if(b.action==="redeem"){
  if(typeof b.code!=="string"||!uuid.test(b.code)||typeof b.eventKey!=="string")throw new Error("Invalid ticket");
  const order=(await sql`SELECT o.id FROM wgos.entertainment_tickets t JOIN wgos.entertainment_orders o ON o.id=t.order_id JOIN wgos.entertainment_products p ON p.id=o.product_id WHERE t.id=${b.code}::uuid AND o.brand_id=${brand} AND p.event_key=${b.eventKey} AND p.cancelled_at IS NULL AND o.stripe_session_id IS NOT NULL`)[0];
  if(!order)return NextResponse.json({ok:false},{status:409});
  await reconcileOrder(brand,String(order.id));
  const r=await sql`SELECT wgos.entertainment_redeem(${brand},${b.eventKey},${b.code}::uuid) AS redeemed`;
  return NextResponse.json({ok:r[0]?.redeemed===true},{status:r[0]?.redeemed===true?200:409});
 }
 if(b.action==="reconcile"){
  if(typeof b.orderId!=="string"||(b.sessionId!==undefined&&typeof b.sessionId!=="string"))throw new Error("Invalid order");
  return NextResponse.json({ok:true,result:await reconcileOrder(brand,b.orderId,b.sessionId||undefined)},{headers:{"Cache-Control":"no-store, private"}});
 }
 if(b.action==="expire"){
  if(typeof b.orderId!=="string"||b.confirm!==true)throw new Error("Confirmation required");
  return NextResponse.json({ok:true,result:await expireTestOrder(brand,b.orderId)},{headers:{"Cache-Control":"no-store, private"}});
 }
 if(b.action==="cancelEvent"){
  if(typeof b.productId!=="string"||!uuid.test(b.productId)||b.confirm!==true)throw new Error("Confirmation required");
  const r=await sql`SELECT wgos.entertainment_cancel_event(${brand},${b.productId}::uuid) AS cancelled`;
  return NextResponse.json({ok:r[0]?.cancelled===true},{status:r[0]?.cancelled===true?200:409});
 }
 if(b.action==="workspace"){
  const products=await sql`SELECT id,sku,kind,title,price_cents,stock_limit,held,sold,event_key,event_at,venue,active,cancelled_at FROM wgos.entertainment_products WHERE brand_id=${brand} ORDER BY created_at DESC LIMIT 100`;
  const orders=await sql`SELECT id,kind,title,quantity,state,unit_cents,customer_email,shipping,paid_at,created_at,expires_at,entitlement_state,refunded_cents,provider_review_reason,stripe_session_id IS NOT NULL AS session_attached FROM wgos.entertainment_orders WHERE brand_id=${brand} ORDER BY created_at DESC LIMIT 100`;
  return NextResponse.json({ok:true,products,orders,digitalReady:digitalReady(brand)},{headers:{"Cache-Control":"no-store, private"}});
 }
 if(b.action==="orders"){
  const orders=await sql`SELECT id,kind,title,quantity,state,unit_cents,customer_email,shipping,paid_at,created_at,entitlement_state,refunded_cents,provider_review_reason FROM wgos.entertainment_orders WHERE brand_id=${brand} ORDER BY created_at DESC LIMIT 100`;
  return NextResponse.json({ok:true,orders},{headers:{"Cache-Control":"no-store, private"}});
 }
 if(b.action==="create"){
  if(!["TICKET","DIGITAL","PHYSICAL"].includes(b.kind)||!Number.isInteger(b.priceCents)||b.priceCents<50||b.priceCents>10000000
   ||typeof b.sku!=="string"||!/^[-a-zA-Z0-9_]{1,80}$/.test(b.sku)||typeof b.title!=="string"||b.title.length<1||b.title.length>160
   ||(b.kind!=="DIGITAL"&&(!Number.isInteger(b.stockLimit)||b.stockLimit<0))
   ||(b.kind==="TICKET"&&(!b.eventKey||!b.venue||!Number.isFinite(Date.parse(b.eventAt))))
   ||(b.kind==="DIGITAL"&&!safeAssetKey(b.assetKey)))throw new Error("Invalid product");
  const rows=await sql`INSERT INTO wgos.entertainment_products(brand_id,sku,kind,title,description,price_cents,stock_limit,event_key,event_at,venue,asset_key)
  VALUES(${brand},${b.sku},${b.kind},${b.title},${String(b.description||"").slice(0,1000)},${b.priceCents},${b.stockLimit??null},${b.eventKey??null},${b.eventAt??null},${b.venue??null},${b.assetKey??null}) RETURNING id,active`;
  return NextResponse.json({ok:true,product:rows[0]});
 }
 if(b.action==="publish"){
  if(typeof b.productId!=="string"||!uuid.test(b.productId)||typeof b.active!=="boolean")throw new Error("Invalid product");
  const r=await sql`UPDATE wgos.entertainment_products SET active=${b.active} WHERE id=${b.productId}::uuid AND brand_id=${brand} AND cancelled_at IS NULL AND (NOT ${b.active} OR kind<>'DIGITAL' OR ${digitalReady(brand)}) RETURNING id,active`;
  return NextResponse.json({ok:!!r[0],product:r[0]},{status:r[0]?200:404});
 }
 return NextResponse.json({ok:false},{status:400});
 }catch{return NextResponse.json({ok:false,error:"Commerce pilot request rejected."},{status:400});}
}
