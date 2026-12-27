// Strict activation: recorded evidence, project creation, opportunity update and audit in one statement.
export async function activateProjectAtomically(sql,agreementId,brandId,actor){
 if(typeof agreementId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(agreementId)||typeof brandId!=="string"||!brandId.trim()||typeof actor!=="string"||!actor.trim())throw Error("ACTIVATION_INPUT_INVALID");
 const rows=await sql`WITH eligible AS (
 SELECT a.id AS agreement_id,p.id AS proposal_id,p.brand_id,p.organization_id,p.opportunity_id,coalesce(o.title,'Client Project') AS title,o.owner_subject
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id
 JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=p.id
 LEFT JOIN wgos.opportunities o ON o.id=p.opportunity_id AND o.brand_id=p.brand_id
 WHERE a.id=${agreementId}::uuid AND p.brand_id=${brandId} AND a.status='SIGNED'
 AND (p.opportunity_id IS NULL OR o.id IS NOT NULL)
 AND ( s.deposit_amount>=0 AND p.deposit_amount=s.deposit_amount
 AND p.version=a.proposal_version AND s.proposal_version=a.proposal_version
 AND s.snapshot->>'brandId'=p.brand_id
 AND trim(p.currency) ~ '^[A-Z]{3}$' AND s.snapshot->>'currency'=trim(p.currency)
 AND (s.deposit_amount=0 OR (
 NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status NOT IN ('PAID','SUCCEEDED','PENDING','FAILED','CANCELLED'))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND (x.amount IS NULL OR x.amount<=0 OR x.provider IS NULL OR btrim(x.provider)='' OR x.provider_external_id IS NULL OR btrim(x.provider_external_id)='' OR x.paid_at IS NULL OR x.currency IS NULL OR trim(x.currency)<>trim(p.currency)))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') GROUP BY x.provider,x.provider_external_id HAVING count(*)>1)
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x JOIN wgos.refund_events r ON r.payment_id=x.id WHERE x.proposal_id=p.id AND x.snapshot_id=s.id)
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x JOIN wgos.payments y ON y.provider=x.provider AND y.provider_external_id=x.provider_external_id AND y.id<>x.id WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED'))
 AND (SELECT coalesce(sum(x.amount),0) FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND trim(x.currency)=trim(p.currency))>=s.deposit_amount
 )))
 ), created AS (
 INSERT INTO wgos.projects(brand_id,organization_id,opportunity_id,proposal_id,title,status,owner_subject)
 SELECT brand_id,organization_id,opportunity_id,proposal_id,title,'PLANNING',owner_subject FROM eligible
 ON CONFLICT(proposal_id) WHERE proposal_id IS NOT NULL DO NOTHING RETURNING *
 ), won AS (
 UPDATE wgos.opportunities o SET stage='WON',updated_at=now()
 FROM created c WHERE o.id=c.opportunity_id AND o.brand_id=c.brand_id RETURNING o.id
 ), audited AS (
 INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
 SELECT ${actor}::text,'PROJECT_ACTIVATED_FROM_AGREEMENT','project',c.id::text,jsonb_build_object('agreementId',e.agreement_id::text)
 FROM created c JOIN eligible e ON e.proposal_id=c.proposal_id RETURNING entity_id
 )
 SELECT c.* FROM created c JOIN audited a ON a.entity_id=c.id::text
 UNION ALL SELECT p.* FROM wgos.projects p JOIN eligible e ON e.proposal_id=p.proposal_id AND e.brand_id=p.brand_id
 WHERE NOT EXISTS(SELECT 1 FROM created)`;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].brand_id!==brandId||!rows[0].id)throw Error("ACTIVATION_RECONCILIATION_REQUIRED");
 return rows[0];
}
