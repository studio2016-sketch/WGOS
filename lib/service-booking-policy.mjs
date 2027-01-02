// Five service businesses only. Never use the global or retail Stripe account.
export const SERVICE_BRANDS=Object.freeze({
 charmin:Object.freeze({name:"Charmin Greene",domain:"charmingreene.com",suffix:"CHARMIN"}),
 jermaine:Object.freeze({name:"Jermaine Williams",domain:"jermainewilliams.com",suffix:"JERMAINE"}),
 studio2016:Object.freeze({name:"Studio2016",domain:"studio2016.com",suffix:"STUDIO2016"}),
 charminJermaine:Object.freeze({name:"Charmin & Jermaine",domain:"charminjermaine.com",suffix:"CHARMIN_JERMAINE"}),
 cgSuccess:Object.freeze({name:"CG Success Enterprises",domain:"cgsuccessenterprise.com",suffix:"CG_SUCCESS"})
});
export const serviceBrand=id=>typeof id==="string"&&Object.hasOwn(SERVICE_BRANDS,id)?SERVICE_BRANDS[id]:null;
export const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export const validAccess=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
export const sessionIdOk=v=>typeof v==="string"&&/^cs_test_[A-Za-z0-9_]{1,240}$/.test(v);
export const sandboxEnabled=env=>env.WGOS_SERVICE_BOOKING_SANDBOX_ENABLED==="true"&&env.WGOS_ENVIRONMENT==="staging"&&env.VERCEL_ENV==="preview";
const accountOk=v=>typeof v==="string"&&/^acct_[A-Za-z0-9]+$/.test(v);
const emailOk=v=>typeof v==="string"&&v.length<=254&&/^[^\s@,;]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v);
export function checkoutConfig(brandId,profile,env){
 const b=serviceBrand(brandId);
 if(!b||!sandboxEnabled(env)||!profile||profile.brand_id!==brandId||profile.payment_mode!=="DIRECT_STRIPE_ACCOUNT"||profile.complete_for_payment!==true||profile.currency!=="USD"||profile.public_domain!==b.domain||!accountOk(profile.stripe_account_id)||profile.account_unique!==true)return null;
 const secretName="STRIPE_SECRET_KEY_"+b.suffix,webhookName="STRIPE_WEBHOOK_SECRET_"+b.suffix,publishableKey=env["STRIPE_PUBLISHABLE_KEY_"+b.suffix],accountId=env["WGOS_BOOKING_ACCOUNT_ID_"+b.suffix],origin=env["WGOS_BOOKING_PREVIEW_ORIGIN_"+b.suffix];
 if(accountId!==profile.stripe_account_id||profile.secret_env_var!==secretName||profile.webhook_secret_env_var!==webhookName||!/^sk_test_[A-Za-z0-9]+$/.test(env[secretName]||"")||!/^pk_test_[A-Za-z0-9]+$/.test(publishableKey||"")||!/^whsec_[A-Za-z0-9]+$/.test(env[webhookName]||""))return null;
 try{
  const u=new URL(origin);
  if(u.origin!==origin||u.protocol!=="https:"||u.port||u.username||u.password||!u.hostname.endsWith(".vercel.app")||u.hostname.startsWith("wgos"))return null;
  for(const [otherId,other] of Object.entries(SERVICE_BRANDS))if(otherId!==brandId&&(env["WGOS_BOOKING_PREVIEW_ORIGIN_"+other.suffix]===origin||env["WGOS_BOOKING_ACCOUNT_ID_"+other.suffix]===accountId))return null;
 }catch{return null}
 return {brandId,name:b.name,origin,accountId,secretName,webhookName,publishableKey};
}
function cents(v){
 const s=typeof v==="number"?String(v):v;
 if(typeof s!=="string"||!/^(0|[1-9]\d{0,7})(?:\.\d{1,2}0*)?$/.test(s))return null;
 const [whole,fraction=""]=s.split(".");
 return Number(whole)*100+Number((fraction+"00").slice(0,2));
}
export function bookingEvidence(row,brandId){
 if(!row||row.brand_id!==brandId||!uuid(row.agreement_id)||!uuid(row.proposal_id)||!uuid(row.snapshot_id)||row.status!=="SIGNED"||row.signature_verified!==true||row.snapshot_matches!==true||row.currency!=="USD"||!emailOk(row.client_email)||typeof row.agreement_hash!=="string"||!row.agreement_hash||typeof row.snapshot_hash!=="string"||!row.snapshot_hash)return null;
 const total=cents(row.one_time_total),deposit=cents(row.deposit_amount);
 if(total===null||deposit===null||total<=0||deposit>total||cents(row.monthly_total)!==0)return null;
 return {brandId,agreementId:row.agreement_id,proposalId:row.proposal_id,snapshotId:row.snapshot_id,agreementHash:row.agreement_hash,snapshotHash:row.snapshot_hash,email:row.client_email,minor:deposit>0?deposit:total,currency:"usd",kind:deposit>0?"DEPOSIT":"FULL_PAYMENT"};
}
export function buildSession(e,c){
 if(!e||!c||e.brandId!==c.brandId)throw Error("BOOKING_CONTEXT_MISMATCH");
 const metadata={wgos_booking_protocol:"service-sandbox-v1",wgos_brand_id:e.brandId,wgos_agreement_id:e.agreementId,wgos_proposal_id:e.proposalId,wgos_snapshot_id:e.snapshotId,wgos_payment_kind:e.kind,wgos_account_id:c.accountId};
 return {mode:"payment",ui_mode:"embedded_page",redirect_on_completion:"never",payment_method_types:["card"],adaptive_pricing:{enabled:false},customer_email:e.email,line_items:[{quantity:1,price_data:{currency:e.currency,unit_amount:e.minor,product_data:{name:c.name+(e.kind==="DEPOSIT"?" — Booking deposit":" — Booking payment")}}}],metadata,payment_intent_data:{metadata}};
}
export function matchesSession(s,e,c,expectedId){
 if(!s||!sessionIdOk(s.id)||(expectedId&&s.id!==expectedId)||s.livemode!==false||s.mode!=="payment"||s.ui_mode!=="embedded_page"||s.currency!==e.currency||s.amount_total!==e.minor||!["open","complete","expired"].includes(s.status))return false;
 return Object.entries(buildSession(e,c).metadata).every(([k,v])=>s.metadata?.[k]===v);
}
export function clientResult(s,e,c,recorded){
 if(!matchesSession(s,e,c))throw Error("SESSION_MISMATCH");
 const state=s.payment_status==="paid"&&s.status==="complete"?(recorded?"PAYMENT_RECORDED":"PAYMENT_PROCESSING"):s.status==="open"&&s.payment_status==="unpaid"?"PAYMENT_OPEN":s.status==="expired"?"REVIEW_REQUIRED":"PAYMENT_PROCESSING";
 return {brandId:e.brandId,agreementId:e.agreementId,amountMinor:e.minor,currency:"USD",paymentKind:e.kind,sessionId:s.id,state,bookingConfirmed:false,mode:"TEST",...(state==="PAYMENT_OPEN"&&typeof s.client_secret==="string"&&s.client_secret.startsWith(s.id+"_secret_")?{embeddedCheckout:{publishableKey:c.publishableKey,clientSecret:s.client_secret}}:{})};
}
