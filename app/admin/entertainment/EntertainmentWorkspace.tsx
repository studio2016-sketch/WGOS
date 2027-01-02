"use client";
import {useEffect,useState,type FormEvent} from "react";
type Product={id:string;sku:string;kind:string;title:string;price_cents:number;stock_limit:number|null;held:number;sold:number;event_key:string|null;event_at:string|null;venue:string|null;active:boolean};
type Order={id:string;kind:string;title:string;quantity:number;state:string;unit_cents:number;customer_email:string|null;shipping:unknown;paid_at:string|null;created_at:string;expires_at:string;session_attached:boolean};
type Workspace={products:Product[];orders:Order[];digitalReady:boolean};
const money=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
export default function EntertainmentWorkspace({brandId}:{brandId:string}){
 const [data,setData]=useState<Workspace|null>(null),[notice,setNotice]=useState("Loading test inventory…"),[busy,setBusy]=useState(false),[kind,setKind]=useState("TICKET");
 async function call(action:string,extra:Record<string,unknown>={}){
  const r=await fetch("/api/admin/entertainment",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({brandId,action,...extra})});
  const j=await r.json();if(!r.ok||!j.ok)throw new Error(j.error||"Request rejected. Verify the inputs and staging settings.");return j;
 }
 async function refresh(){const d=await call("workspace");setData({products:d.products,orders:d.orders,digitalReady:d.digitalReady});}
 useEffect(()=>{let active=true;call("workspace").then(d=>{if(active){setData({products:d.products,orders:d.orders,digitalReady:d.digitalReady});setNotice("Test inventory loaded.");}}).catch(()=>{if(active)setNotice("Test inventory unavailable. Check configuration.");});return()=>{active=false;};},[brandId]);
 async function perform(action:string,extra:Record<string,unknown>,message:string){
  setBusy(true);try{const r=await call(action,extra);setNotice(action==="reconcile"?"Reconciliation: "+r.result.state+" / "+r.result.providerStatus:message);await refresh();}catch(e){setNotice(e instanceof Error?e.message:"Request failed.");}finally{setBusy(false);}
 }
 function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=new FormData(e.currentTarget);const priceCents=Math.round(Number(form.get("price"))*100);
 const extra:Record<string,unknown>={kind,sku:form.get("sku"),title:form.get("title"),description:form.get("description"),priceCents};
 if(kind!=="DIGITAL")extra.stockLimit=Number(form.get("stock"));
 if(kind==="TICKET"){const value=String(form.get("date")||"");const date=new Date(value);if(!Number.isFinite(date.getTime())){setNotice("Enter a valid concert date/time with time zone.");return;}Object.assign(extra,{eventKey:form.get("event"),eventAt:date.toISOString(),venue:form.get("venue")});}
 if(kind==="DIGITAL")extra.assetKey=form.get("asset");
 void perform("create",extra,"Inactive test product created. Publish only after review.");
 }
 return <>
 <section className="adminPanel"><h2>Test inventory and order control</h2><p role="status">{notice}</p><button type="button" disabled={busy} onClick={()=>{setBusy(true);refresh().then(()=>setNotice("Refreshed.")).catch(()=>setNotice("Refresh failed.")).finally(()=>setBusy(false));}}>Refresh</button><p>Digital delivery configuration: {data?.digitalReady?"configured":"not ready"}. Use synthetic customer and product data only.</p></section>
 <section className="adminPanel"><h2>Create an inactive test product</h2><form onSubmit={create}><fieldset disabled={busy||!data} style={{display:"grid",gap:12,maxWidth:640,border:0,padding:0}}>
 <label>Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="TICKET">Concert ticket</option><option value="DIGITAL">Digital music or merchandise</option><option value="PHYSICAL">Physical merchandise</option></select></label>
 <label>Test SKU<input name="sku" required pattern="[-a-zA-Z0-9_]{1,80}"/></label><label>Title<input name="title" required maxLength={160}/></label><label>Description<textarea name="description" maxLength={1000}/></label>
 <label>Price in USD<input name="price" type="number" step="0.01" min="0.50" max="100000" required/></label>
 {kind!=="DIGITAL"&&<label>Available quantity<input name="stock" type="number" min="0" max="100000" step="1" required/></label>}
 {kind==="TICKET"&&<><label>Unique event key<input name="event" required/></label><label>Concert date/time (ISO 8601, with time zone)<input name="date" placeholder="YYYY-MM-DDTHH:mm:ss-06:00" required/></label><label>Test venue<input name="venue" required/></label></>}
 {kind==="DIGITAL"&&<label>Private test asset key<input name="asset" placeholder="test/song.wav" required/></label>}
 <button>Create inactive product</button></fieldset></form></section>
 <section className="adminPanel"><h2>Catalog</h2><p>{data?.products.length??0} recent products</p>{data?.products.map(p=><article key={p.id} className="principle"><strong>{p.title} · {money(Number(p.price_cents))}</strong><p>{p.kind} · {p.sku} · {p.active?"Published in test":"Inactive"}{p.stock_limit!==null?" · "+(Number(p.stock_limit)-Number(p.held)-Number(p.sold))+" available":""}</p>{p.event_key&&<p>Event: {p.event_key} · {p.event_at?new Date(p.event_at).toLocaleString("en-US",{timeZone:"America/Chicago"}):""} CT · {p.venue}</p>}<button disabled={busy||(!p.active&&p.kind==="DIGITAL"&&!data.digitalReady)} onClick={()=>void perform("publish",{productId:p.id,active:!p.active},p.active?"Product unpublished.":"Test product published.")}>{p.active?"Unpublish":"Publish in test"}</button></article>)}</section>
 <section className="adminPanel"><h2>Ticket check-in</h2><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void perform("redeem",{eventKey:f.get("event"),code:String(f.get("code")||"").trim()},"Ticket checked in. This code cannot be used twice.");}}><fieldset disabled={busy||!data} style={{display:"grid",gap:12,maxWidth:640,border:0,padding:0}}><label>Event key<input name="event" required/></label><label>Ticket verification code<input name="code" required/></label><button>Verify &amp; check in test ticket</button></fieldset></form></section>
 <section className="adminPanel"><h2>Orders and fulfillment review</h2><p>100 most recent orders. Paid physical orders require manual shipping review. Unknown sessions remain reserved until reconciled; refunds are not yet enabled.</p>{data?.orders.map(o=><article key={o.id} className="principle"><strong>{o.title} · {o.state} · {money(Number(o.unit_cents)*Number(o.quantity))}</strong><p>{o.quantity} item(s) · {new Date(o.created_at).toLocaleString()} · {o.session_attached?"Session attached":"Session not identified"}</p><small>Order {o.id}</small>{o.state==="PAID"&&<details><summary>Test fulfillment details</summary><p>{o.customer_email||"No email recorded"}</p>{o.shipping!=null&&<pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(o.shipping,null,2)}</pre>}</details>}<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const value=String(f.get("session")||"").trim();void perform("reconcile",{orderId:o.id,...(value?{sessionId:value}:{})},"Order reconciled.");}} style={{marginTop:12,display:"grid",gap:8,maxWidth:640}}>{!o.session_attached&&<label>Matching Stripe test session (if known)<input name="session" placeholder="cs_test_…"/></label>}<button disabled={busy}>Reconcile with Stripe</button></form></article>)}</section>
 </>;
}
