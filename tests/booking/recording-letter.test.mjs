import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { randomUUID, createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

test("recording letter binds both parties to the same PDF and confirms once", async () => {
  const pg = new PGlite();
  const documentId = "synthetic-document", agreement = randomUUID(), proposal = randomUUID(), snapshot = randomUUID();
  const customer = "client@example.invalid", producer = "producer@example.invalid";
  const pdf = Buffer.from("%PDF-1.7\nSynthetic recording agreement fixture");
  const digest = createHash("sha256").update(pdf).digest("hex");
  let providerDoc, createRequests = 0;
  const originalFetch = globalThis.fetch;
  const env = ["SIGNWELL_API_KEY","WGOS_RECORDING_SIGNER_EMAIL_JERMAINE","SIGNWELL_TEST_MODE"];
  const originalEnv = env.map(name => process.env[name]);
  const stub = code => ({ url:"data:text/javascript," + encodeURIComponent(code), shortCircuit:true });
  const hook = registerHooks({ resolve(spec, ctx, next) {
    if (spec === "server-only") return stub("export {}");
    if (spec === "./db") return stub("export const db=()=>globalThis.recordingTestDb;");
    if (spec === "./signwell") return next("./signwell.ts",ctx);
    return next(spec,ctx);
  }});
  function query(strings,...values) {
    const sql = strings.reduce((acc,text,i)=>acc+(i ? "$"+i : "")+text,"");
    // Neon tagged queries are lazy and can be batched into a single transaction.
    const run = async tx => (await tx.query(sql,values)).rows;
    return { run, then(resolve,reject) { return run(pg).then(resolve,reject); } };
  }
  query.transaction = queries => pg.transaction(async tx => {
    for (const q of queries) await q.run(tx);
  });
  globalThis.recordingTestDb = query;
  try {
    [process.env[env[0]],process.env[env[1]],process.env[env[2]]] = ["fixture",producer,"true"];
    await pg.exec(`CREATE SCHEMA wgos;
      CREATE TABLE wgos.agreements(id uuid,proposal_id uuid,snapshot_id uuid,status text,content_hash text,snapshot_hash text,provider text,provider_external_id text,updated_at timestamptz,signed_at timestamptz);
      CREATE TABLE wgos.proposals(id uuid,opportunity_id uuid,brand_id text);
      CREATE TABLE wgos.accepted_snapshots(id uuid,proposal_id uuid,client_email text);
      CREATE TABLE wgos.opportunities(id uuid,contact_name text,contact_email text);
      CREATE TABLE wgos.contracting_profiles(brand_id text,default_signer_name text,complete_for_signing boolean);
      CREATE TABLE wgos.contracting_signers(brand_id text,signer_name text,authority_status text);
      CREATE TABLE wgos.signature_envelopes(id uuid default gen_random_uuid(),agreement_id uuid,status text,provider text,external_envelope_id text,metadata jsonb,updated_at timestamptz,created_at timestamptz default now());
      CREATE TABLE wgos.audit_events(id uuid default gen_random_uuid(),actor_subject text,action text,entity_type text,entity_id text,metadata jsonb);
      CREATE TABLE wgos.outbox_events(brand_id text,topic text,dedupe_key text unique,payload jsonb,status text);
      CREATE TABLE wgos.notification_events(brand_id text,recipient_subject text,channel text,event_type text,status text,payload jsonb);
      INSERT INTO wgos.contracting_profiles VALUES('jermaine','Producer',true);
      INSERT INTO wgos.contracting_signers VALUES('jermaine','Producer','VERIFIED');`);
    await pg.query("INSERT INTO wgos.proposals VALUES($1,NULL,'jermaine')",[proposal]);
    await pg.query("INSERT INTO wgos.accepted_snapshots VALUES($1,$2,$3)",[snapshot,proposal,customer]);
    await pg.query("INSERT INTO wgos.agreements(id,proposal_id,snapshot_id,status,content_hash,snapshot_hash) VALUES($1,$2,$3,'READY_FOR_SIGNATURE','a','b')",[agreement,proposal,snapshot]);
    await pg.query("INSERT INTO wgos.signature_envelopes(agreement_id,status,provider) VALUES($1,'DRAFT','SIGNWELL')",[agreement]);
    globalThis.fetch = async (url, options) => {
      if (options.method === "POST") {
        assert.equal(String(url),"https://www.signwell.com/api/v1/documents");
        const data = JSON.parse(options.body);
        assert.equal(data.with_signature_page,true);
        assert.equal(data.test_mode,true);
        assert.equal(data.files[0].file_base64,pdf.toString("base64"));
        assert.equal(data.metadata.recording_pdf_sha256,digest);
        assert.deepEqual(data.recipients.map(r => r.email),[customer,producer]);
        createRequests++;
        providerDoc = { id:documentId, metadata:data.metadata, status:"sent",
          recipients:data.recipients.map(r => ({ ...r,embedded_signing_url:"https://sign.example.invalid/"+r.id })) };
      } else assert.equal(String(url),"https://www.signwell.com/api/v1/documents/"+documentId);
      return Response.json(providerDoc);
    };
    const { sendRecordingLetter,producerSigningUrl,recordingRecipients } = await import("../../lib/recording-signature.ts");
    const { completeSignWellFromWebhook } = await import("../../lib/signature-completion.ts");
    assert.throws(() => recordingRecipients(customer,"Client",customer.toUpperCase(),"Producer"),/distinct/);
    await assert.rejects(sendRecordingLetter(agreement,Buffer.from("bad"),"owner"),/PDF/);
    await sendRecordingLetter(agreement,pdf,"owner");
    assert.equal((await sendRecordingLetter(agreement,pdf,"owner")).alreadyPrepared,true);
    assert.equal(createRequests,1);
    assert.equal(await producerSigningUrl(agreement,customer),null);
    assert.equal(await producerSigningUrl(agreement,producer),"https://sign.example.invalid/2");
    const event = { rawBody:"test",eventId:"evt",documentId };
    assert.equal((await completeSignWellFromWebhook(event)).processed,false);
    providerDoc.status="completed";
    providerDoc.metadata.recording_pdf_sha256="other";
    await assert.rejects(completeSignWellFromWebhook(event),/same recording letter/);
    providerDoc.metadata.recording_pdf_sha256=digest;
    const signer=providerDoc.recipients.pop();
    await assert.rejects(completeSignWellFromWebhook(event),/same recording letter/);
    providerDoc.recipients.push(signer);
    assert.equal((await completeSignWellFromWebhook(event)).processed,true);
    assert.equal((await completeSignWellFromWebhook(event)).duplicate,true);
    assert.equal(await producerSigningUrl(agreement,producer),null);
    assert.equal((await pg.query("SELECT status FROM wgos.agreements")).rows[0].status,"SIGNED");
    for (const name of ["outbox_events","notification_events"])
      assert.equal(Number((await pg.query("SELECT count(*) AS n FROM wgos."+name)).rows[0].n),1);
  } finally {
    hook.deregister(); globalThis.fetch=originalFetch; delete globalThis.recordingTestDb;
    env.forEach((name,i)=>{ if(originalEnv[i]===undefined) delete process.env[name]; else process.env[name]=originalEnv[i]; });
    await pg.close();
  }
});
