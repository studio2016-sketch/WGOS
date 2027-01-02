import test from "node:test";
import assert from "node:assert/strict";
import {SERVICE_BRANDS,serviceBrand,checkoutConfig,bookingEvidence,buildSession,matchesSession,clientResult} from "../../lib/service-booking-policy.mjs";
const id="00000000-0000-4000-8000-000000000001",p="00000000-0000-4000-8000-000000000002",s="00000000-0000-4000-8000-000000000003";
function fixture(brandId){
 const b=SERVICE_BRANDS[brandId],suffix=b.suffix;
 const env={WGOS_SERVICE_BOOKING_SANDBOX_ENABLED:"true",WGOS_ENVIRONMENT:"staging",VERCEL_ENV:"preview",["STRIPE_SECRET_KEY_"+suffix]:"sk_test_fixture",["STRIPE_WEBHOOK_SECRET_"+suffix]:"whsec_fixture",["STRIPE_PUBLISHABLE_KEY_"+suffix]:"pk_test_fixture",["WGOS_BOOKING_ACCOUNT_ID_"+suffix]:"acct_fixture",["WGOS_BOOKING_PREVIEW_ORIGIN_"+suffix]:"https://"+brandId.toLowerCase()+"-fixture.vercel.app"};
 const profile={brand_id:brandId,payment_mode:"DIRECT_STRIPE_ACCOUNT",complete_for_payment:true,currency:"USD",public_domain:b.domain,stripe_account_id:"acct_fixture",account_unique:true,secret_env_var:"STRIPE_SECRET_KEY_"+suffix,webhook_secret_env_var:"STRIPE_WEBHOOK_SECRET_"+suffix};
 const row={brand_id:brandId,agreement_id:id,proposal_id:p,snapshot_id:s,status:"SIGNED",signature_verified:true,snapshot_matches:true,currency:"USD",client_email:"customer@example.test",agreement_hash:"a",snapshot_hash:"b",one_time_total:"1500.00",deposit_amount:"500.00",monthly_total:"0.00"};
 return {env,profile,row};
}
test("only the five authorized brands enter the service checkout contract",()=>{
 assert.equal(Object.keys(SERVICE_BRANDS).length,5);
 for(const id of ["dionnesBoutique","bassOne","soundLegacy","constructor","__proto__","tradeOS"])assert.equal(serviceBrand(id),null);
});
for(const brandId of Object.keys(SERVICE_BRANDS))test(brandId+" verifies amount, account, brand and payment state",()=>{
 const {env,profile,row}=fixture(brandId),c=checkoutConfig(brandId,profile,env),e=bookingEvidence(row,brandId);
 assert.ok(c);assert.ok(e);assert.equal(e.minor,50000);assert.equal(e.kind,"DEPOSIT");
 const params=buildSession(e,c);assert.equal(params.ui_mode,"embedded_page");assert.equal(params.metadata.wgos_brand_id,brandId);assert.equal(params.metadata.wgos_account_id,c.accountId);assert.equal(params.line_items[0].price_data.unit_amount,50000);
 const session={id:"cs_test_fixture",livemode:false,mode:"payment",ui_mode:"embedded_page",currency:"usd",amount_total:50000,status:"open",payment_status:"unpaid",metadata:params.metadata,client_secret:"cs_test_fixture_secret_test"};
 assert.equal(matchesSession(session,e,c),true);assert.equal(clientResult(session,e,c,false).state,"PAYMENT_OPEN");assert.equal(clientResult(session,e,c,false).bookingConfirmed,false);
 assert.equal(clientResult({...session,status:"complete",payment_status:"paid"},e,c,false).state,"PAYMENT_PROCESSING");assert.equal(clientResult({...session,status:"complete",payment_status:"paid"},e,c,true).state,"PAYMENT_RECORDED");
 for(const bad of [{livemode:true},{amount_total:49999},{currency:"eur"},{metadata:{...params.metadata,wgos_brand_id:"other"}},{metadata:{...params.metadata,wgos_snapshot_id:id}},{metadata:{...params.metadata,wgos_account_id:"acct_wrong"}}])assert.equal(matchesSession({...session,...bad},e,c),false);
});
test("fail closed on live mode, wrong brand, shared merchant, missing commissioning or wrong credentials",()=>{
 const {env,profile}=fixture("studio2016");
 for(const bad of [{WGOS_ENVIRONMENT:"production"},{VERCEL_ENV:"production"},{WGOS_SERVICE_BOOKING_SANDBOX_ENABLED:"false"},{STRIPE_SECRET_KEY_STUDIO2016:"sk_live_fixture"},{STRIPE_PUBLISHABLE_KEY_STUDIO2016:"pk_live_fixture"},{WGOS_BOOKING_ACCOUNT_ID_STUDIO2016:"acct_wrong"},{WGOS_BOOKING_ACCOUNT_ID_CHARMIN:"acct_fixture"},{WGOS_BOOKING_PREVIEW_ORIGIN_STUDIO2016:"https://studio2016.com"},{WGOS_BOOKING_PREVIEW_ORIGIN_STUDIO2016:"https://evil.vercel.app/path"}])assert.equal(checkoutConfig("studio2016",profile,{...env,...bad}),null);
 for(const bad of [{brand_id:"charmin"},{account_unique:false},{complete_for_payment:false},{stripe_account_id:null},{secret_env_var:"STRIPE_SECRET_KEY_DIONNES_BOUTIQUE"},{webhook_secret_env_var:"STRIPE_WEBHOOK_SECRET"},{public_domain:"charmingreene.com"}])assert.equal(checkoutConfig("studio2016",{...profile,...bad},env),null);
});
test("only exact signed snapshot amount; no recurring or ambiguous payment",()=>{
 const {row}=fixture("jermaine");
 for(const bad of [{status:"DRAFT"},{signature_verified:false},{snapshot_matches:false},{brand_id:"charmin"},{deposit_amount:"1500.01"},{deposit_amount:"0.001"},{one_time_total:"0"},{monthly_total:"100"},{currency:"EUR"},{client_email:"bad"}])assert.equal(bookingEvidence({...row,...bad},"jermaine"),null);
 const e=bookingEvidence({...row,deposit_amount:"0.00"},"jermaine");assert.equal(e.minor,150000);assert.equal(e.kind,"FULL_PAYMENT");
});
