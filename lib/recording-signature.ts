import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { getSignWellDocument, signWellMode } from "./signwell";

type Recipient = { id: string; email: string; embedded_signing_url?: string };
const normalize = (email: unknown) => String(email || "").trim().toLowerCase();
const hash = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");

async function recordingAgreement(id: string) {
  const sql = db();
  const [row] = await sql`SELECT a.id,a.status,a.content_hash,a.snapshot_hash,a.proposal_id,
    s.client_email,o.contact_email,o.contact_name,cp.default_signer_name,e.id AS envelope_id,
    e.external_envelope_id,e.metadata,e.status AS envelope_status
    FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id
    JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=p.id
    LEFT JOIN wgos.opportunities o ON o.id=p.opportunity_id
    JOIN wgos.contracting_profiles cp ON cp.brand_id=p.brand_id AND cp.complete_for_signing
    JOIN LATERAL (SELECT id,metadata,status,external_envelope_id FROM wgos.signature_envelopes
      WHERE agreement_id=a.id ORDER BY created_at DESC LIMIT 1) e ON true
    WHERE a.id=${id}::uuid AND p.brand_id='jermaine'
    AND EXISTS(SELECT 1 FROM wgos.contracting_signers sig WHERE sig.brand_id=p.brand_id
      AND sig.signer_name=cp.default_signer_name AND sig.authority_status='VERIFIED')`;
  return row;
}

export function recordingRecipients(clientEmail: string, clientName: string, ownerEmail: string, ownerName: string) {
  const customer = normalize(clientEmail), producer = normalize(ownerEmail);
  if (![customer,producer].every(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) || customer === producer || !ownerName)
    throw new Error("The client and verified producer need distinct signing addresses.");
  return [{ id:"1", name:clientName || customer, email:customer }, { id:"2", name:ownerName, email:producer }];
}

export async function sendRecordingLetter(id: string, pdf: Buffer, actor: string) {
  if (pdf.length < 5 || pdf.length > 2_000_000 || pdf.subarray(0,5).toString() !== "%PDF-")
    throw new Error("Attach the completed recording letter as a PDF up to 2 MB.");
  const row = await recordingAgreement(id);
  if (!row || row.status !== "READY_FOR_SIGNATURE") throw new Error("A ready agreement and verified producer are required.");
  const recipients = recordingRecipients(row.client_email || row.contact_email,row.contact_name,
    process.env.WGOS_RECORDING_SIGNER_EMAIL_JERMAINE || "",row.default_signer_name);
  const apiKey = process.env.SIGNWELL_API_KEY;
  if (!apiKey) throw new Error("SignWell is not configured.");
  const fileHash = hash(pdf);
  const sql=db();
  if (row.external_envelope_id && row.metadata?.recording_pdf_sha256 === fileHash) return { alreadyPrepared:true };
  // Claim the single draft envelope before calling SignWell. An uncertain send requires provider reconciliation.
  const packet={ recording_pdf_sha256:fileHash, recording_signer_email:recipients[1].email,
    recipient_email:recipients[0].email, recording_prepared_by:actor };
  const claim=await sql`UPDATE wgos.signature_envelopes SET metadata=COALESCE(metadata,'{}'::jsonb)||${JSON.stringify(packet)}::jsonb,
    updated_at=now() WHERE id=${row.envelope_id}::uuid AND external_envelope_id IS NULL AND status='DRAFT'
    AND NOT (COALESCE(metadata,'{}'::jsonb) ? 'signature_preparation') AND NOT (COALESCE(metadata,'{}'::jsonb) ? 'recording_pdf_sha256') RETURNING id`;
  if (!claim.length) throw new Error("This agreement already has a signature request or one awaiting reconciliation.");
  const testMode=signWellMode()==="TEST";
  const response=await fetch("https://www.signwell.com/api/v1/documents",{
    method:"POST",headers:{"X-Api-Key":apiKey,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify({ name:"Work-for-Hire Recording & Production Letter",test_mode:testMode,recipients,
      files:[{name:"Recording_and_Production_Letter.pdf",file_base64:pdf.toString("base64")}],
      embedded_signing:true,embedded_signing_notifications:false,with_signature_page:true,
      metadata:{ agreement_id:id,proposal_id:row.proposal_id,agreement_hash:row.content_hash,snapshot_hash:row.snapshot_hash,
        recording_pdf_sha256:fileHash } }),cache:"no-store",
  });
  if (!response.ok) {
    if ([400,401,403,422].includes(response.status)) {
      await sql`UPDATE wgos.signature_envelopes SET metadata=(metadata-'recording_pdf_sha256'-'recording_signer_email'-'recipient_email'-'recording_prepared_by')
        WHERE id=${row.envelope_id}::uuid AND external_envelope_id IS NULL AND metadata->>'recording_pdf_sha256'=${fileHash}`;
    }
    throw new Error("SignWell did not confirm creation of the recording letter.");
  }
  const doc=await response.json();
  const customer=(doc.recipients as Recipient[] || []).find(r=>normalize(r.email)===recipients[0].email);
  if (!doc.id || !customer?.embedded_signing_url) throw new Error("Reconcile the prepared document in SignWell.");
  const metadata={ signing_url:customer.embedded_signing_url, test_mode:testMode };
  await sql.transaction([
    sql`UPDATE wgos.signature_envelopes SET external_envelope_id=${doc.id},status='SENT',
      metadata=metadata||${JSON.stringify(metadata)}::jsonb,updated_at=now() WHERE id=${row.envelope_id}::uuid`,
    sql`UPDATE wgos.agreements SET provider='SIGNWELL',provider_external_id=${doc.id},updated_at=now() WHERE id=${id}::uuid`,
    sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
      VALUES(${actor},'RECORDING_LETTER_ISSUED','agreement',${id},${JSON.stringify({documentId:doc.id,fileHash,testMode})}::jsonb)`,
  ]);
  return { prepared:true,testMode };
}

export async function producerSigningUrl(id:string, email:string) {
  const row=await recordingAgreement(id);
  if (!row || row.status!=="READY_FOR_SIGNATURE" || !row.external_envelope_id || !row.metadata?.recording_pdf_sha256 ||
      !email || normalize(row.metadata.recording_signer_email)!==normalize(email)) return null;
  const doc=await getSignWellDocument(row.external_envelope_id);
  if (doc.metadata?.recording_pdf_sha256!==row.metadata.recording_pdf_sha256) return null;
  const recipient=(doc.recipients as Recipient[] || []).find(r=>normalize(r.email)===normalize(email));
  return recipient?.embedded_signing_url || null;
}
