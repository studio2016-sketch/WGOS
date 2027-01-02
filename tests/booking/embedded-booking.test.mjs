import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

test("signed quote to deposit and balance with recorded receipts", async () => {
  const pg = new PGlite();
  const sessions = new Map(), requests = new Map();
  const checkout = { sessions: {
    async create(body, { idempotencyKey }) {
      if (requests.has(idempotencyKey)) return requests.get(idempotencyKey);
      const id = "cs_test_" + (sessions.size + 1);
      const s = { id, currency: "usd", status: "open", payment_status: "unpaid", livemode: false,
        metadata: body.metadata, ui_mode: body.ui_mode, client_secret: id + "_test_fixture",
        amount_total: body.line_items[0].price_data.unit_amount };
      sessions.set(id,s); requests.set(idempotencyKey,s); return s;
    },
    async retrieve(id) { return sessions.get(id); },
  }};
  globalThis.bookingTestStripe = { checkout };
  globalThis.bookingTestDb = () => async (strings, ...values) => {
    const statement = strings.reduce((s,str,i)=>s+(i ? "$"+i : "")+str,"");
    return (await pg.query(statement,values)).rows;
  };
  const stub = code => ({ url:"data:text/javascript,"+encodeURIComponent(code), shortCircuit:true });
  const hook = registerHooks({ resolve(spec,ctx,next) {
    if (spec==="server-only") return stub("export {}");
    if (ctx.parentURL?.endsWith("/lib/embedded-booking.ts") || ctx.parentURL?.endsWith("/lib/commercial-lifecycle.ts")) {
      if (spec==="./legal-protection-standard") return next("./legal-protection-standard.ts",ctx);
      if (spec==="./db") return stub("export const db=globalThis.bookingTestDb;");
      if (spec==="./stripe") return stub("export const stripeForEnv=()=>globalThis.bookingTestStripe;");
      if (spec==="./booking-installment") return next("./booking-installment.ts",ctx);
    }
    return next(spec,ctx);
  }});
  const names=["STRIPE_PUBLISHABLE_KEY_JERMAINE","TEST_BOOKING_SECRET","TEST_BOOKING_WEBHOOK","WGOS_BOOKING_TEST_SITE_ORIGIN_JERMAINE"];
  const env=names.map(k=>process.env[k]);
  [process.env[names[0]],process.env[names[1]],process.env[names[2]],process.env[names[3]]] = ["pk_test_fixture","sk_test_fixture","fixture","https://booking-qa.example.invalid"];
  try {
    const { issueEmbeddedBooking, openEmbeddedBooking, recordEmbeddedReceipt } = await import("../../lib/embedded-booking.ts");
    const agreementId=randomUUID(), proposal=randomUUID(), snapshot=randomUUID();
    await pg.exec(`CREATE SCHEMA wgos;
      CREATE TABLE wgos.brands(id text primary key,name text);
      CREATE TABLE wgos.brand_experience_profiles(brand_id text,public_domain text);
      CREATE TABLE wgos.brand_payment_profiles(brand_id text,complete_for_payment boolean,payment_mode text,secret_env_var text,webhook_secret_env_var text);
      CREATE TABLE wgos.opportunities(id uuid primary key,discovery jsonb);
      CREATE TABLE wgos.proposals(id uuid primary key,brand_id text,currency text,opportunity_id uuid);
      CREATE TABLE wgos.agreements(id uuid primary key,status text,proposal_id uuid,proposal_version int,snapshot_id uuid);
      CREATE TABLE wgos.accepted_snapshots(id uuid primary key,proposal_id uuid,one_time_total numeric,deposit_amount numeric,client_email text,snapshot jsonb,monthly_total numeric default 0);
      CREATE TABLE wgos.proposal_access_tokens(proposal_id uuid,proposal_version int,token_hash text,purpose text,revoked_at timestamptz);
      CREATE TABLE wgos.payments(id uuid default gen_random_uuid(),proposal_id uuid,snapshot_id uuid,kind text,amount numeric,currency text,status text,provider text,provider_external_id text,paid_at timestamptz,unique(snapshot_id,kind));
      CREATE TABLE wgos.audit_events(id uuid default gen_random_uuid(),actor_subject text,action text,entity_type text,entity_id text,metadata jsonb,created_at timestamptz default now());
      CREATE TABLE wgos.outbox_events(brand_id text,topic text,dedupe_key text unique,payload jsonb,status text);
      CREATE TABLE wgos.notification_events(brand_id text,recipient_subject text,channel text,event_type text,status text,payload jsonb);
      INSERT INTO wgos.brands VALUES('jermaine','Jermaine Williams');
      INSERT INTO wgos.brand_experience_profiles VALUES('jermaine','www.jermainewilliams.com');
      INSERT INTO wgos.brand_payment_profiles VALUES('jermaine',false,'DISABLED','TEST_BOOKING_SECRET','TEST_BOOKING_WEBHOOK');`);
    await pg.query("INSERT INTO wgos.proposals VALUES($1,'jermaine','USD')",[proposal]);
    await pg.query("INSERT INTO wgos.accepted_snapshots VALUES($1,$2,500,150,'synthetic@example.invalid','{}')",[snapshot,proposal]);
    await pg.query("INSERT INTO wgos.agreements VALUES($1,'READY_FOR_SIGNATURE',$2,1,$3)",[agreementId,proposal,snapshot]);
    const input={ agreementId,actor:"test-owner" };
    await assert.rejects(issueEmbeddedBooking(input), /signed booking/);
    await pg.query("UPDATE wgos.agreements SET status='SIGNED'");
    await assert.rejects(issueEmbeddedBooking(input), /not commissioned/);
    await pg.query("UPDATE wgos.brand_payment_profiles SET complete_for_payment=true,payment_mode='DIRECT_STRIPE_ACCOUNT'");
    const [a,b]=await Promise.all([issueEmbeddedBooking(input),issueEmbeddedBooking(input)]);
    assert.equal(a.sessionId,b.sessionId); assert.equal(sessions.size,1); assert.equal(a.amount,150);
    assert.equal(new URL(a.clientUrl).origin,"https://booking-qa.example.invalid");
    const token=new URL(a.clientUrl).searchParams.get("access");
    assert.equal(await openEmbeddedBooking(agreementId,a.sessionId,""), null);
    assert.equal(await openEmbeddedBooking(randomUUID(),a.sessionId,token), null);
    assert.equal((await openEmbeddedBooking(agreementId,a.sessionId,token)).publishableKey, "pk_test_fixture");
    const deposit=sessions.get(a.sessionId); deposit.status="complete";deposit.payment_status="paid";
    await assert.rejects(issueEmbeddedBooking(input), /processing/);
    await assert.rejects(recordEmbeddedReceipt({...deposit,amount_total:1}), /reconciliation/);
    await recordEmbeddedReceipt(deposit);
    assert.equal((await recordEmbeddedReceipt(deposit)).duplicate,true);
    await assert.rejects(issueEmbeddedBooking(input), /already paid/);
    const balance=await issueEmbeddedBooking({...input,balance:true});
    assert.equal(balance.amount,350); assert.equal(sessions.size,2);
    assert.equal(await openEmbeddedBooking(agreementId,balance.sessionId,token), null);
    const remainder=sessions.get(balance.sessionId);remainder.status="complete";remainder.payment_status="paid";
    await recordEmbeddedReceipt(remainder);
    await assert.rejects(issueEmbeddedBooking({...input,balance:true}), /already paid/);
    assert.equal(Number((await pg.query("SELECT sum(amount) AS total FROM wgos.payments")).rows[0].total),500);
    for(const table of ["outbox_events","notification_events"])
      assert.equal(Number((await pg.query("SELECT count(*) n FROM wgos."+table)).rows[0].n),2);

    // The public campaign fixes the full USD price while regular bookings above retain installments.
    const bassAgreement = randomUUID(), bassProposal = randomUUID(), bassSnapshot = randomUUID(), opportunity = randomUUID();
    await pg.query("INSERT INTO wgos.opportunities VALUES($1,$2)",[opportunity,{inquiryEntry:"remote-bass"}]);
    await pg.query("INSERT INTO wgos.proposals VALUES($1,'jermaine','USD',$2)",[bassProposal,opportunity]);
    await pg.query("INSERT INTO wgos.accepted_snapshots VALUES($1,$2,250,100,'artist@example.invalid','{}',0)",[bassSnapshot,bassProposal]);
    await pg.query("INSERT INTO wgos.agreements VALUES($1,'SIGNED',$2,1,$3)",[bassAgreement,bassProposal,bassSnapshot]);
    const request = {...input,agreementId:bassAgreement};
    await assert.rejects(issueEmbeddedBooking(request), /payment in full/);
    await pg.query("UPDATE wgos.accepted_snapshots SET deposit_amount=250,snapshot=$1 WHERE id=$2",[{offerCode:"remote-bass-full-prepay-72h"},bassSnapshot]);
    await pg.query("UPDATE wgos.opportunities SET discovery='{}' WHERE id=$1",[opportunity]);
    await assert.rejects(issueEmbeddedBooking({...request,balance:true}), /single full payment/);
    const bassPayment = await issueEmbeddedBooking(request);
    assert.equal(bassPayment.amount,250);
    assert.equal(sessions.get(bassPayment.sessionId).metadata.wgos_payment_kind,"FULL_PAYMENT");
    const bassSession = sessions.get(bassPayment.sessionId);
    const access = new URL(bassPayment.clientUrl).searchParams.get("access");
    bassSession.amount_total=10000;
    assert.equal(await openEmbeddedBooking(bassAgreement,bassPayment.sessionId,access),null);
    bassSession.amount_total=25000;
    assert.ok(await openEmbeddedBooking(bassAgreement,bassPayment.sessionId,access));
    // A January inquiry keeps its signed rate even when collected after the promotion.
    const janAgreement=randomUUID(), janProposal=randomUUID(), janSnapshot=randomUUID();
    const { januaryBassOffer, remoteBassOffer, bassOfferForInquiry, remoteBassPriceUsd, assertRemoteBassQuote } = await import("../../lib/booking-installment.ts");
    assert.equal(bassOfferForInquiry(januaryBassOffer,"2027-01-01T05:59:59Z"),remoteBassOffer);
    assert.equal(bassOfferForInquiry(januaryBassOffer,"2027-01-01T06:00:00Z"),januaryBassOffer);
    assert.equal(bassOfferForInquiry(januaryBassOffer,"2027-02-01T05:59:59.999Z"),januaryBassOffer);
    assert.equal(bassOfferForInquiry(januaryBassOffer,"2027-02-01T06:00:00Z"),remoteBassOffer);
    assert.equal(bassOfferForInquiry(remoteBassOffer,"2027-01-15"),remoteBassOffer);
    assert.equal(remoteBassPriceUsd(null),250);
    assert.throws(()=>assertRemoteBassQuote(250,0,0,"USD",januaryBassOffer), /200 USD/);
    assert.throws(()=>assertRemoteBassQuote(200,0,0,"USD",remoteBassOffer), /250 USD/);
    await pg.query("INSERT INTO wgos.proposals VALUES($1,'jermaine','USD',$2)",[janProposal,opportunity]);
    await pg.query("INSERT INTO wgos.accepted_snapshots VALUES($1,$2,200,0,'artist@example.invalid',$3,0)",[janSnapshot,janProposal,{offerCode:januaryBassOffer}]);
    await pg.query("INSERT INTO wgos.agreements VALUES($1,'SIGNED',$2,1,$3)",[janAgreement,janProposal,janSnapshot]);
    const janPayment = await issueEmbeddedBooking({...input,agreementId:janAgreement});
    assert.equal(janPayment.amount,200);
    const janSession=sessions.get(janPayment.sessionId);
    assert.equal(janSession.metadata.wgos_payment_kind,"FULL_PAYMENT");
    const janAccess=new URL(janPayment.clientUrl).searchParams.get("access");
    assert.ok(await openEmbeddedBooking(janAgreement,janPayment.sessionId,janAccess));
    await recordEmbeddedReceipt(janSession);
    await pg.exec(`ALTER TABLE wgos.opportunities ADD COLUMN title text, ADD COLUMN owner_subject text, ADD COLUMN stage text, ADD COLUMN updated_at timestamptz;
      ALTER TABLE wgos.proposals ADD COLUMN organization_id uuid, ADD COLUMN deposit_amount numeric;
      CREATE TABLE wgos.projects(id uuid default gen_random_uuid(),brand_id text,organization_id uuid,opportunity_id uuid,proposal_id uuid,title text,status text,owner_subject text)`);
    const {activateProjectFromAgreement} = await import("../../lib/commercial-lifecycle.ts");
    assert.equal((await activateProjectFromAgreement({agreementId:janAgreement,actor:input.actor})).status,"PLANNING");
    const activate = () => activateProjectFromAgreement({agreementId:bassAgreement,actor:input.actor});
    await assert.rejects(activate(), /prepayment is required/);
    await recordEmbeddedReceipt(bassSession);
    assert.equal((await activate()).status,"PLANNING");
    await assert.rejects(issueEmbeddedBooking(request),/single full payment/);
  } finally {
    hook.deregister(); delete globalThis.bookingTestDb;delete globalThis.bookingTestStripe;
    names.forEach((k,i)=>{ if(env[i]===undefined)delete process.env[k]; else process.env[k]=env[i]; });
    await pg.close();
  }
});
