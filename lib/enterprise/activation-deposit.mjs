// Recorded provider-linked payment evidence only; not independent settlement verification.
export async function verifyActivationDeposit(sql,agreementId,brandId){
 if(typeof agreementId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(agreementId)||typeof brandId!=="string"||!brandId.trim())return false;
 const rows=await sql`SELECT a.id, (
 s.deposit_amount>=0 AND p.deposit_amount=s.deposit_amount
 AND p.version=a.proposal_version AND s.proposal_version=a.proposal_version
 AND s.snapshot->>'brandId'=p.brand_id
 AND trim(p.currency) ~ '^[A-Z]{3}
 AND (s.deposit_amount=0 OR (
 NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status NOT IN ('PAID','SUCCEEDED','PENDING','FAILED','CANCELLED'))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND (x.amount IS NULL OR x.amount<=0 OR x.provider IS NULL OR btrim(x.provider)='' OR x.provider_external_id IS NULL OR btrim(x.provider_external_id)='' OR x.paid_at IS NULL OR x.currency IS NULL OR trim(x.currency)<>trim(p.currency)))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') GROUP BY x.provider,x.provider_external_id HAVING count(*)>1)
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x JOIN wgos.refund_events r ON r.payment_id=x.id WHERE x.proposal_id=p.id AND x.snapshot_id=s.id)
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x JOIN wgos.payments y ON y.provider=x.provider AND y.provider_external_id=x.provider_external_id AND y.id<>x.id WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED'))
 AND (SELECT coalesce(sum(x.amount),0) FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND trim(x.currency)=trim(p.currency))>=s.deposit_amount
 ))) AS ready
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id
 JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=p.id
 WHERE a.id=${agreementId}::uuid AND p.brand_id=${brandId} AND a.status='SIGNED'`;
 return Array.isArray(rows)&&rows.length===1&&String(rows[0].id)===agreementId&&rows[0].ready===true;
}
 AND s.snapshot->>'currency'=trim(p.currency)
 AND (s.deposit_amount=0 OR (
 NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status NOT IN ('PAID','SUCCEEDED','PENDING','FAILED','CANCELLED'))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND (x.amount IS NULL OR x.amount<=0 OR x.provider IS NULL OR btrim(x.provider)='' OR x.provider_external_id IS NULL OR btrim(x.provider_external_id)='' OR x.paid_at IS NULL OR x.currency IS NULL OR trim(x.currency)<>trim(p.currency)))
 AND NOT EXISTS(SELECT 1 FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') GROUP BY x.provider,x.provider_external_id HAVING count(*)>1)
 AND (SELECT coalesce(sum(x.amount),0) FROM wgos.payments x WHERE x.proposal_id=p.id AND x.snapshot_id=s.id AND x.status IN ('PAID','SUCCEEDED') AND trim(x.currency)=trim(p.currency))>=s.deposit_amount
 ))) AS ready
 FROM wgos.agreements a JOIN wgos.proposals p ON p.id=a.proposal_id
 JOIN wgos.accepted_snapshots s ON s.id=a.snapshot_id AND s.proposal_id=p.id
 WHERE a.id=${agreementId}::uuid AND p.brand_id=${brandId} AND a.status='SIGNED'`;
 return Array.isArray(rows)&&rows.length===1&&String(rows[0].id)===agreementId&&rows[0].ready===true;
}
