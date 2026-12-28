"use server";
import {canManageBrand,requireUser} from "../../../lib/authz";
import {db} from "../../../lib/db";
import {stripeForEnv} from "../../../lib/stripe";
import {createHash} from "node:crypto";
import {hostedInvoiceExecutionAllowed} from "./release-policy";

export async function issueInvoice(data:FormData,key:string,cents:number):Promise<{url?:string,error?:string}> {
  if(!hostedInvoiceExecutionAllowed(process.env))return {error:"Payable invoice issuance is not enabled."};
  const user=await requireUser();
  const field=(name:string)=>String(data.get(name)||"").trim();
  const brand=field("brand"),provider=field("provider"),email=field("email"),description=field("description");
  if(!await canManageBrand(user,brand))return {error:"Brand management access required."};
  if(!/^[0-9a-f-]{36}$/i.test(key)||!Number.isSafeInteger(cents)||cents<1||cents>99999999||
     !description||description.length>120||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||!["stripe","paypal"].includes(provider))
    return {error:"Check the invoice details."};
  const sql=db();
  const [profile]=await sql`SELECT b.name,p.secret_env_var,p.complete_for_payment,p.payment_mode FROM wgos.brands b LEFT JOIN wgos.brand_payment_profiles p ON b.id=p.brand_id WHERE b.id=${brand}`;
  if(!profile)return {error:"Unknown business."};
  const id=createHash("sha256").update(JSON.stringify([brand,user.auth_user_id,key,provider,email,description,cents])).digest("hex").slice(0,32);
  const [existing]=await sql`SELECT hosted_url AS url FROM wgos.hosted_invoice_links WHERE id=${id} AND brand_id=${brand}`;
  if(existing?.url)return {url:String(existing.url)};
  // Reserve before external execution. An uncertain outcome must be reconciled, never blindly retried.
  const claimed=await sql`INSERT INTO wgos.hosted_invoice_attempts(id,brand_id,issued_by,provider,total_usd_cents) VALUES(${id},${brand},${String(user.auth_user_id)},${provider},${cents}) ON CONFLICT(id) DO NOTHING RETURNING id`;
  if(claimed.length!==1)return {error:"Existing invoice attempt requires reconciliation before retry."};
  let url:string|null|undefined;
  if(provider==="stripe"){
    if(!profile.complete_for_payment||profile.payment_mode!=="DIRECT_STRIPE_ACCOUNT")return {error:"Commission the Stripe account for this business first."};
    const stripe=stripeForEnv(String(profile.secret_env_var));
    const customer=await stripe.customers.create({email},{idempotencyKey:id+"-customer"});
    const invoice=await stripe.invoices.create({customer:customer.id,collection_method:"send_invoice",days_until_due:30,auto_advance:false,
      metadata:{wgos_brand:brand},payment_settings:{payment_method_types:["card"]}},{idempotencyKey:id+"-invoice"});
    await stripe.invoiceItems.create({customer:customer.id,invoice:invoice.id,description,amount:cents,currency:"usd"},{idempotencyKey:id+"-item"});
    url=(await stripe.invoices.finalizeInvoice(invoice.id,{auto_advance:false},{idempotencyKey:id+"-finalize"})).hosted_invoice_url;
  }else{
    const config=JSON.parse(process.env.WGOS_PAYPAL_INVOICE_ACCOUNTS||"{}")[brand];
    if(!config?.clientId||!config.secret||!["live","sandbox"].includes(config.mode))return {error:"Connect the PayPal invoicing account for this business first."};
    const base=config.mode==="live"?"https://api-m.paypal.com":"https://api-m.sandbox.paypal.com";
    const auth=await fetch(base+"/v1/oauth2/token",{method:"POST",headers:{Authorization:"Basic "+Buffer.from(config.clientId+":"+config.secret).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",cache:"no-store"});
    if(!auth.ok)return {error:"PayPal could not authorize this business."};
    const headers={Authorization:"Bearer "+(await auth.json()).access_token,"Content-Type":"application/json"};
    const created=await fetch(base+"/v2/invoicing/invoices",{method:"POST",headers:{...headers,"PayPal-Request-Id":id,Prefer:"return=representation"},body:JSON.stringify({detail:{currency_code:"USD"},invoicer:{business_name:profile.name},primary_recipients:[{billing_info:{email_address:email}}],items:[{name:description,quantity:"1",unit_amount:{currency_code:"USD",value:(cents/100).toFixed(2)}}]})});
    if(!created.ok)throw new Error("Invoice creation failed");
    const invoice=await created.json();
    if(!/^INV2-[A-Z0-9-]+$/.test(invoice.id))throw new Error("Missing invoice identifier");
    const endpoint=base+"/v2/invoicing/invoices/"+invoice.id;
    const read=async()=>{const response=await fetch(endpoint,{headers,cache:"no-store"});if(!response.ok)throw new Error("Invoice lookup failed");return response.json()};
    let current=await read();
    if(current.status==="DRAFT"){
      const sent=await fetch(endpoint+"/send",{method:"POST",headers:{...headers,"PayPal-Request-Id":id+"-send"},body:JSON.stringify({send_to_recipient:false,send_to_invoicer:false})});
      if(!sent.ok)throw new Error("Invoice activation failed");current=await read();
    }
    url=current.detail?.metadata?.recipient_view_url;
  }
  if(!url||!url.startsWith("https://"))throw new Error("Payable link unavailable");
  await sql`INSERT INTO wgos.hosted_invoice_links(id,brand_id,issued_by,provider,total_usd_cents,hosted_url) VALUES(${id},${brand},${String(user.auth_user_id)},${provider},${cents},${url}) ON CONFLICT(id) DO NOTHING`;
  return {url};
}
