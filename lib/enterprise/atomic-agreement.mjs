// Internal preparation only. No signature provider call.
export async function prepareAgreementAtomically(sql,proposalId,actor){
 if(typeof proposalId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proposalId)||typeof actor!=="string"||!actor.trim())throw Error("AGREEMENT_INPUT_INVALID");
 const rows=await sql`WITH eligible AS (
 SELECT p.id AS proposal_id,p.version,s.id AS snapshot_id,s.content_hash AS snapshot_hash,t.id AS terms_id,t.terms_version,
 encode(sha256(convert_to(s.content_hash||t.terms_version||t.body,'UTF8')),'hex') AS content_hash,coalesce(o.title,'Service Agreement') AS title
 FROM wgos.proposals p
 JOIN wgos.accepted_snapshots s ON s.proposal_id=p.id AND s.proposal_version=p.version
 JOIN LATERAL(SELECT id,terms_version,body FROM wgos.agreement_terms WHERE brand_id=p.brand_id AND status='APPROVED' AND approved_at IS NOT NULL ORDER BY approved_at DESC,id LIMIT 1)t ON true
 LEFT JOIN wgos.opportunities o ON o.id=p.opportunity_id AND o.brand_id=p.brand_id
 WHERE p.id=${proposalId}::uuid AND p.status='ACCEPTED' AND s.snapshot->>'brandId'=p.brand_id
 AND (p.opportunity_id IS NULL OR o.id IS NOT NULL)
 AND (SELECT count(*) FROM wgos.accepted_snapshots x WHERE x.proposal_id=p.id AND x.proposal_version=p.version)=1
 ), created AS (
 INSERT INTO wgos.agreements(proposal_id,snapshot_id,snapshot_hash,proposal_version,terms_version,terms_id,content_hash,title,status,provider)
 SELECT proposal_id,snapshot_id,snapshot_hash,version,terms_version,terms_id,content_hash,title,'READY_FOR_SIGNATURE','SIGNWELL' FROM eligible e
 WHERE NOT EXISTS(SELECT 1 FROM wgos.agreements a WHERE a.proposal_id=e.proposal_id)
 ON CONFLICT(content_hash) DO NOTHING RETURNING *
 ), envelope AS (
 INSERT INTO wgos.signature_envelopes(agreement_id,provider,status) SELECT id,'SIGNWELL','DRAFT' FROM created RETURNING agreement_id
 ), audited AS (
 INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
 SELECT ${actor}::text,'AGREEMENT_CREATED','agreement',c.id::text,jsonb_build_object('proposalId',c.proposal_id::text,'termsVersion',c.terms_version)
 FROM created c RETURNING entity_id
 )
 SELECT c.* FROM created c JOIN envelope n ON n.agreement_id=c.id JOIN audited a ON a.entity_id=c.id::text
 UNION ALL SELECT a.* FROM wgos.agreements a JOIN eligible e ON e.proposal_id=a.proposal_id AND e.snapshot_id=a.snapshot_id AND e.content_hash=a.content_hash
 WHERE NOT EXISTS(SELECT 1 FROM created) AND (SELECT count(*) FROM wgos.agreements x WHERE x.proposal_id=a.proposal_id)=1
 AND EXISTS(SELECT 1 FROM wgos.signature_envelopes n WHERE n.agreement_id=a.id AND n.provider='SIGNWELL')`;
 if(!Array.isArray(rows)||rows.length!==1||String(rows[0].proposal_id)!==proposalId||!rows[0].id)throw Error("AGREEMENT_PREPARATION_RECONCILIATION_REQUIRED");
 return rows[0];
}
