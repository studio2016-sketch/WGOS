import "server-only";
import {db} from "./db";
import {stripe,stripeForEnv} from "./stripe";

function publicBase(){return String(process.env.WGOS_PUBLIC_BASE_URL||"https://wgos.app").replace(/\/$/,"");}
function brandBase(domain:any){const host=String(domain||"").trim().replace(/^https?:\/\//,"").replace(/\/$/,"");return host?`https://${host}`:publicBase();}
function moneyToCents(value:any){const amount=Number(value||0);if(!Number.isFinite(amount)||amount<=0)throw new Error("A positive payment amount is required.");return Math.round(amount*100);}

export async function createAgreementCheckout(input:{agreementId:string;actor:string}){
 const sql=db();
 const rows:any[]=await sql`SELECT a.id agreement_id,a.status agreement_status,p.id proposal_id,p.brand_id,p.currency,p.deposit_amount,p.one_time_total,p.title proposal_title,s.id snapshot_id,s.client_email,b.name brand_name,x.public_domain,x.payment_path_prefix,pp.payment_mode,pp.complete_for_payment,pp.statement_descriptor,pp.secret_env_var
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id JOIN wgos.accepted_snapshots s ON s.proposal_id=p.id AND s.proposal_version=p.version
 JOIN wgos.brands b ON b.id=p.brand_id LEFT JOIN wgos.brand_experience_profiles x ON x.brand_id=p.brand_id LEFT JOIN wgos.brand_payment_profiles pp ON pp.brand_id=p.brand_id
 WHERE a.id=${input.agreementId}::uuid ORDER BY s.accepted_at DESC LIMIT 1`;
 const row:any=rows[0];
 if(!row)throw new Error("Agreement or accepted proposal snapshot not found.");
 if(String(row.agreement_status)!=="SIGNED")throw new Error("A completed signature is required before payment collection.");
 if(!row.complete_for_payment||String(row.payment_mode)!=="DIRECT_STRIPE_ACCOUNT")throw new Error("Direct Stripe Checkout is not commissioned for this brand.");
 const deposit=Number(row.deposit_amount||0);const total=Number(row.one_time_total||0);const amount=deposit>0?deposit:total;
 const currency=String(row.currency||"USD").trim().toLowerCase();
 const client=stripeForEnv(String(row.secret_env_var||""));
 const paymentPrefix=String(row.payment_path_prefix||"/pay").replace(/\/$/,"");
 const embedded=row.brand_id==="charminJermaine" && process.env.CJ_BOOKING_EMBEDDED_TEST==="true";
 let origin=brandBase(row.public_domain);
 if(embedded){
  const key=String(process.env[String(row.secret_env_var)]||"");
  if(!key.startsWith("sk_test_") || !process.env.CJ_BOOKING_PUBLISHABLE_KEY?.startsWith("pk_test_"))
   throw new Error("Charmin & Jermaine sandbox credentials are required.");
  const account=await client.rawRequest("GET","/v1/account",{});
  if((account as {id?:string}).id!=="acct_1UtOPtIOqRN2ZEuc")throw new Error("Incorrect booking merchant.");
  const preview=new URL(String(process.env.CJ_BOOKING_SITE_ORIGIN||""));
  if(preview.protocol!=="https:" || preview.href!==preview.origin+"/")throw new Error("Invalid booking site origin.");
  origin=preview.origin;
  const paid=await sql`SELECT id FROM wgos.payments WHERE snapshot_id=${row.snapshot_id}::uuid AND status='PAID' AND kind IN ('DEPOSIT','FULL_PAYMENT') LIMIT 1`;
  if(paid.length)throw new Error("Payment already recorded for this agreement.");
 }
 const details={
  mode:"payment" as const,customer_email:row.client_email||undefined,
  line_items:[{price_data:{currency,product_data:{name:deposit>0?`${row.brand_name} — Booking Deposit`:`${row.brand_name} — Payment`,description:String(row.proposal_title||"Service agreement")},unit_amount:moneyToCents(amount)},quantity:1}],
  metadata:{wgos_agreement_id:String(row.agreement_id),wgos_proposal_id:String(row.proposal_id),wgos_snapshot_id:String(row.snapshot_id),wgos_brand_id:String(row.brand_id),...(embedded?{wgos_embedded_booking:"1"}:{}),wgos_payment_kind:deposit>0?"DEPOSIT":"FULL_PAYMENT"},
  payment_intent_data:{metadata:{wgos_agreement_id:String(row.agreement_id),wgos_proposal_id:String(row.proposal_id),wgos_brand_id:String(row.brand_id)},statement_descriptor:!embedded && row.statement_descriptor?String(row.statement_descriptor).slice(0,22):undefined},
 };
 const completeUrl=origin+paymentPrefix+"/complete?session_id={CHECKOUT_SESSION_ID}&brand="+encodeURIComponent(String(row.brand_id));
 const session=embedded
  ? await client.rawRequest("POST","/v1/checkout/sessions",{
     ...details,ui_mode:"embedded",payment_method_types:["card"],return_url:completeUrl
    },{apiVersion:"2025-06-30.basil",idempotencyKey:"cj-booking:"+row.agreement_id+":"+row.snapshot_id}) as {id:string;url?:string|null}
  : await client.checkout.sessions.create({...details,
  success_url:`${brandBase(row.public_domain)}${paymentPrefix}/complete?session_id={CHECKOUT_SESSION_ID}&brand=${encodeURIComponent(String(row.brand_id))}`,cancel_url:`${brandBase(row.public_domain)}${paymentPrefix}/cancelled?brand=${encodeURIComponent(String(row.brand_id))}`,integration_identifier:"wgos_checkout_hzdpmqzr"
 });
 if(!embedded&&!session.url)throw new Error("Stripe did not return a checkout URL.");
 await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata) VALUES(${input.actor},'STRIPE_CHECKOUT_CREATED','agreement',${String(row.agreement_id)},jsonb_build_object('proposalId',${String(row.proposal_id)},'sessionId',${session.id},'amount',${amount}))`;
 const clientUrl=`${origin}${paymentPrefix}/${row.agreement_id}?session_id=${encodeURIComponent(session.id)}&brand=${encodeURIComponent(String(row.brand_id))}`;
 return {url:embedded?clientUrl:session.url,clientUrl,sessionId:session.id,amount,currency:currency.toUpperCase()};
}

export async function recordStripeCheckoutPayment(sessionId:string,brandId?:string){
 const sql=db();let client;
 if(brandId){const profiles:any[]=await sql`SELECT secret_env_var FROM wgos.brand_payment_profiles WHERE brand_id=${brandId} LIMIT 1`;const profile=profiles[0];if(!profile)throw new Error("Brand payment profile not found.");client=stripeForEnv(String(profile.secret_env_var||""));}else client=stripe();
 const session=await client.checkout.sessions.retrieve(sessionId);
 if(session.payment_status!=="paid")return {recorded:false,reason:"PAYMENT_NOT_PAID"};
 const meta=session.metadata||{};const proposalId=String(meta.wgos_proposal_id||"");const snapshotId=String(meta.wgos_snapshot_id||"");
 if(!proposalId||!snapshotId)throw new Error("WGOS payment metadata is missing.");
 const amount=Number(session.amount_total||0)/100;if(amount<=0)throw new Error("Stripe checkout amount is invalid.");
 const existing:any[]=await sql`SELECT id FROM wgos.payments WHERE provider='STRIPE' AND provider_external_id=${session.id} LIMIT 1`;
 if(existing[0])return {recorded:false,duplicate:true};
 const inserted:any[]=await sql`INSERT INTO wgos.payments(proposal_id,snapshot_id,kind,amount,currency,status,provider,provider_external_id,paid_at) VALUES(${proposalId}::uuid,${snapshotId}::uuid,${String(meta.wgos_payment_kind||'DEPOSIT')},${amount},${String(session.currency||'usd').toUpperCase()},'PAID','STRIPE',${session.id},now()) RETURNING id`;
 const proposalRows:any[]=await sql`SELECT brand_id FROM wgos.proposals WHERE id=${proposalId}::uuid LIMIT 1`;const actualBrandId=String(proposalRows[0]?.brand_id||meta.wgos_brand_id||"");
 await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata) VALUES('service:stripe','PAYMENT_CONFIRMED','payment',${String(inserted[0].id)},jsonb_build_object('sessionId',${session.id},'proposalId',${proposalId},'amount',${amount}))`;
 if(actualBrandId){const dedupe='payment-confirmed:'+String(session.id);const queued:any[]=await sql`SELECT id FROM wgos.outbox_events WHERE topic='PAYMENT_CONFIRMED' AND dedupe_key=${dedupe} LIMIT 1`;if(!queued[0])await sql`INSERT INTO wgos.outbox_events(brand_id,topic,dedupe_key,payload,status) VALUES(${actualBrandId},'PAYMENT_CONFIRMED',${dedupe},jsonb_build_object('payment_id',${String(inserted[0].id)},'proposal_id',${proposalId},'amount',${amount}),'PENDING')`;await sql`INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload) VALUES(${actualBrandId},'OWNER','IN_APP','PAYMENT_CONFIRMED','PENDING',jsonb_build_object('payment_id',${String(inserted[0].id)},'proposal_id',${proposalId},'amount',${amount}))`;}
 return {recorded:true,paymentId:String(inserted[0].id)};
}
