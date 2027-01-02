import "server-only";
import {createHash} from "node:crypto";
import {neon} from "@neondatabase/serverless";
import {stripeForEnv} from "./stripe";
import {sandboxEnabled,serviceBrand,uuid,validAccess,sessionIdOk,checkoutConfig,bookingEvidence,buildSession,matchesSession,clientResult} from "./service-booking-policy.mjs";
const scope="service-booking-sandbox:v1";
const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
const unavailable=()=>new Error("SERVICE_BOOKING_UNAVAILABLE");
async function serviceDb(){
 if(!sandboxEnabled(process.env))throw unavailable();
 const raw=process.env.WGOS_SERVICE_BOOKING_DATABASE_URL||"";
 let u:URL;try{u=new URL(raw)}catch{throw unavailable()}
 if(u.protocol!=="postgresql:"||u.username!=="wgos_booking_service"||u.pathname!=="/wgos_staging"||!["ep-muddy-shape-be66khi2.c-9.us-east-2.aws.neon.tech","ep-muddy-shape-be66khi2-pooler.c-9.us-east-2.aws.neon.tech"].includes(u.hostname)||u.port||u.searchParams.get("sslmode")!=="require"||u.searchParams.getAll("sslmode").length!==1||Array.from(u.searchParams.keys()).some(k=>k!=="sslmode"&&k!=="channel_binding"))throw unavailable();
 const sql=neon(raw);
 const rows=await sql`SELECT current_database()='wgos_staging' AND current_user='wgos_booking_service' AND session_user=current_user
 AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication
 AND NOT EXISTS(SELECT 1 FROM pg_roles x WHERE x.oid<>r.oid AND pg_has_role(r.oid,x.oid,'MEMBER'))
 AND NOT has_schema_privilege(current_user,'wgos','CREATE') AND NOT has_database_privilege(current_user,current_database(),'CREATE') AS eligible FROM pg_roles r WHERE r.rolname=current_user`;
 if(rows.length!==1||rows[0].eligible!==true)throw unavailable();
 return sql;
}
async function context(sql:Awaited<ReturnType<typeof serviceDb>>,brandId:string,agreementId:string,accessHash:string|null){
 const rows=await sql`SELECT a.id agreement_id,p.id proposal_id,s.id snapshot_id,p.brand_id,a.status,a.content_hash agreement_hash,s.content_hash snapshot_hash,
 s.client_email,s.one_time_total,s.monthly_total,s.deposit_amount,trim(s.snapshot->>'currency') currency,
 (a.signed_at IS NOT NULL AND a.provider='SIGNWELL' AND EXISTS(SELECT 1 FROM wgos.signature_envelopes se WHERE se.agreement_id=a.id AND se.provider='SIGNWELL' AND se.status='COMPLETED' AND nullif(trim(se.external_envelope_id),'') IS NOT NULL)) AS signature_verified,
 (s.proposal_id=p.id AND s.proposal_version=a.proposal_version AND p.version=a.proposal_version AND a.snapshot_hash=s.content_hash AND s.snapshot->>'brandId'=p.brand_id) AS snapshot_matches,
 pp.payment_mode,pp.complete_for_payment,pp.stripe_account_id,pp.secret_env_var,pp.webhook_secret_env_var,pp.currency profile_currency,x.public_domain,
 (NOT EXISTS(SELECT 1 FROM wgos.brand_payment_profiles other WHERE other.brand_id<>p.brand_id AND other.stripe_account_id=pp.stripe_account_id)) AS account_unique
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id
 JOIN wgos.brand_payment_profiles pp ON pp.brand_id=p.brand_id JOIN wgos.brand_experience_profiles x ON x.brand_id=p.brand_id
 WHERE a.id=${agreementId}::uuid AND p.brand_id=${brandId}
 AND (${accessHash}::text IS NULL OR EXISTS(SELECT 1 FROM wgos.proposal_access_tokens pat WHERE pat.proposal_id=p.id AND pat.proposal_version=a.proposal_version AND pat.token_hash=${accessHash} AND pat.purpose='CLIENT_AGREEMENT' AND pat.revoked_at IS NULL AND pat.created_at>now()-interval '7 days'))
 LIMIT 2`;
 if(rows.length!==1)throw unavailable();
 const e=bookingEvidence(rows[0],brandId),c=checkoutConfig(brandId,{...rows[0],currency:rows[0].profile_currency},process.env);
 if(!e||!c)throw unavailable();
 const client=stripeForEnv(c.secretName),account=await client.rawRequest("GET","/v1/account",{});
 if((account as {id?:string}).id!==c.accountId)throw unavailable();
 return {e,c,client};
}
const fingerprint=(e:any,c:any)=>digest(JSON.stringify([e,c.accountId,c.origin]));
export async function openServiceBooking(brandId:string,agreementId:string,access:string,origin:string){
 if(!serviceBrand(brandId)||!uuid(agreementId)||!validAccess(access))throw unavailable();
 const sql=await serviceDb(),{e,c,client}=await context(sql,brandId,agreementId,digest(access));
 if(origin!==c.origin)throw unavailable();
 const hash=fingerprint(e,c),params=buildSession(e,c);
 await sql`INSERT INTO wgos.idempotency_keys(scope,key,request_hash,response_body)
 SELECT ${scope},${e.snapshotId},${hash},${JSON.stringify({params,accountId:c.accountId,brandId,agreementId})}::jsonb
 WHERE NOT EXISTS(SELECT 1 FROM wgos.payments WHERE snapshot_id=${e.snapshotId}::uuid)
 AND NOT EXISTS(SELECT 1 FROM wgos.audit_events WHERE entity_type='agreement' AND entity_id=${agreementId} AND action='STRIPE_CHECKOUT_CREATED')
 AND NOT EXISTS(SELECT 1 FROM wgos.idempotency_keys WHERE scope='studio2016-booking-checkout' AND key LIKE ${e.snapshotId+':%'})
 ON CONFLICT(scope,key) DO NOTHING`;
 const ops=await sql`SELECT request_hash,response_body,created_at FROM wgos.idempotency_keys WHERE scope=${scope} AND key=${e.snapshotId}`;
 if(ops.length!==1||ops[0].request_hash!==hash||ops[0].response_body?.brandId!==brandId||ops[0].response_body?.agreementId!==agreementId||ops[0].response_body?.accountId!==c.accountId)throw unavailable();
 const op=ops[0];let session;
 if(op.response_body.sessionId){
  if(!sessionIdOk(op.response_body.sessionId))throw unavailable();
  session=await client.checkout.sessions.retrieve(op.response_body.sessionId);
 }else{
  const age=Date.now()-new Date(op.created_at).getTime();
  if(!Number.isFinite(age)||age<0||age>=23*3600000)throw unavailable();
  const paid=await sql`SELECT id FROM wgos.payments WHERE snapshot_id=${e.snapshotId}::uuid LIMIT 1`;
  if(paid.length)throw unavailable();
  session=await client.checkout.sessions.create(params,{idempotencyKey:scope+":"+e.snapshotId});
  if(!matchesSession(session,e,c))throw unavailable();
  await sql`WITH saved AS (
   UPDATE wgos.idempotency_keys SET response_body=response_body||jsonb_build_object('sessionId',${session.id}::text)
   WHERE scope=${scope} AND key=${e.snapshotId} AND request_hash=${hash} AND NOT(response_body?'sessionId') RETURNING key
  ) INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
  SELECT 'service:booking-sandbox','SERVICE_BOOKING_CHECKOUT_CREATED','agreement',${agreementId},jsonb_build_object('brandId',${brandId}::text,'sessionId',${session.id}::text,'snapshotId',${e.snapshotId}::text) FROM saved`;
 }
 const current=await sql`SELECT response_body->>'sessionId' AS session_id FROM wgos.idempotency_keys WHERE scope=${scope} AND key=${e.snapshotId} AND request_hash=${hash}`;
 if(current.length!==1||current[0].session_id!==session.id||!matchesSession(session,e,c,session.id))throw unavailable();
 const receipts=await sql`SELECT id FROM wgos.payments WHERE proposal_id=${e.proposalId}::uuid AND snapshot_id=${e.snapshotId}::uuid AND provider='STRIPE' AND provider_external_id=${session.id} AND kind=${e.kind} AND status='PAID' AND paid_at IS NOT NULL AND currency='USD' AND amount*100=${e.minor} LIMIT 2`;
 if(receipts.length>1)throw unavailable();
 return clientResult(session,e,c,receipts.length===1);
}
export async function acceptServiceBookingWebhook(brandId:string,raw:string,signature:string){
 if(!serviceBrand(brandId)||!signature)throw unavailable();
 const sql=await serviceDb(),b=serviceBrand(brandId)!;
 const name="STRIPE_WEBHOOK_SECRET_"+b.suffix,key="STRIPE_SECRET_KEY_"+b.suffix;
 if(!process.env[name]?.startsWith("whsec_")||!process.env[key]?.startsWith("sk_test_"))throw unavailable();
 const event=stripeForEnv(key).webhooks.constructEvent(raw,signature,process.env[name]!);
 if(event.livemode!==false)throw unavailable();
 if(!["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type))return {received:true};
 const incoming=event.data.object as {id?:string;metadata?:Record<string,string>};
 if(incoming.metadata?.wgos_booking_protocol!=="service-sandbox-v1"||incoming.metadata?.wgos_brand_id!==brandId||!sessionIdOk(incoming.id)||!uuid(incoming.metadata?.wgos_agreement_id))throw unavailable();
 const agreementId=incoming.metadata!.wgos_agreement_id,{e,c,client}=await context(sql,brandId,agreementId,null);
 const session=await client.checkout.sessions.retrieve(incoming.id!);
 if(!matchesSession(session,e,c,incoming.id))throw unavailable();
 if(session.status!=="complete"||session.payment_status!=="paid")return {received:true,recorded:false};
 const hash=fingerprint(e,c);
 const rows=await sql`WITH eligible AS (
 SELECT s.id snapshot_id,p.id proposal_id
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id
 JOIN wgos.idempotency_keys i ON i.scope=${scope} AND i.key=s.id::text
 WHERE a.id=${agreementId}::uuid AND a.status='SIGNED' AND p.brand_id=${brandId} AND s.id=${e.snapshotId}::uuid AND p.id=${e.proposalId}::uuid
 AND a.snapshot_hash=s.content_hash AND a.content_hash=${e.agreementHash} AND s.content_hash=${e.snapshotHash}
 AND i.request_hash=${hash} AND i.response_body->>'sessionId'=${session.id} AND i.response_body->>'accountId'=${c.accountId}
 AND (CASE WHEN s.deposit_amount>0 THEN s.deposit_amount ELSE s.one_time_total END)*100=${e.minor}
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.snapshot_id=s.id AND x.provider_external_id IS DISTINCT FROM ${session.id})
 ), saved AS (
 INSERT INTO wgos.payments(proposal_id,snapshot_id,kind,amount,currency,status,provider,provider_external_id,paid_at)
 SELECT proposal_id,snapshot_id,${e.kind},${e.minor}::numeric/100,'USD','PAID','STRIPE',${session.id},now() FROM eligible
 ON CONFLICT(snapshot_id,kind) DO NOTHING RETURNING id,proposal_id,amount
 ), logged AS (
 INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
 SELECT 'service:booking-sandbox','SERVICE_BOOKING_PAYMENT_RECORDED','payment',id::text,jsonb_build_object('sessionId',${session.id}::text,'brandId',${brandId}::text) FROM saved
 ), queued AS (
 INSERT INTO wgos.outbox_events(brand_id,topic,dedupe_key,payload,status)
 SELECT ${brandId},'SERVICE_BOOKING_SANDBOX_PAYMENT_RECORDED',${"service-booking:"+session.id},jsonb_build_object('payment_id',id,'proposal_id',proposal_id,'amount',amount),'PENDING' FROM saved
 ), notified AS (
 INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
 SELECT ${brandId},'OWNER','IN_APP','SERVICE_BOOKING_SANDBOX_PAYMENT_RECORDED','PENDING',jsonb_build_object('payment_id',id,'proposal_id',proposal_id) FROM saved
 ) SELECT id FROM saved`;
 if(rows.length===1)return {received:true,recorded:true};
 const prior=await sql`SELECT id FROM wgos.payments WHERE proposal_id=${e.proposalId}::uuid AND snapshot_id=${e.snapshotId}::uuid AND provider='STRIPE' AND provider_external_id=${session.id} AND kind=${e.kind} AND amount*100=${e.minor} AND currency='USD' AND status='PAID' AND paid_at IS NOT NULL LIMIT 2`;
 if(prior.length!==1)throw unavailable();
 return {received:true,recorded:false,duplicate:true};
}
