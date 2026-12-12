// Recorded invoice evidence only; not bank reconciliation or accounts receivable.
export async function readInvoiceEvidence(sql, actorId, brandId, commercialBrandIds) {
 const validId = x => typeof x === 'string' && x.length > 0 && x.length <= 256 && x.trim() === x;
 if (!validId(actorId) || !validId(brandId) || !Array.isArray(commercialBrandIds) || !commercialBrandIds.includes(brandId)) return null;
 const rows = await sql`
 SELECT b.id AS brand_id, trim(i.currency::text) AS currency,
   count(i.id)::text AS invoice_records,
   count(i.id) FILTER (WHERE i.total_cents < 0 OR i.due_cents < 0 OR i.due_cents > i.total_cents)::text AS anomalous_records,
   CASE WHEN trim(i.currency::text)='USD' THEN sum(i.total_cents)::text END AS recorded_total_cents,
   CASE WHEN trim(i.currency::text)='USD' THEN sum(i.due_cents)::text END AS recorded_due_cents
 FROM wgos.brands b LEFT JOIN wgos.invoices i ON i.brand_id=b.id
 WHERE b.id=${brandId}
   AND EXISTS (SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${actorId} AND u.active=true AND u.role='OWNER')
   AND EXISTS (SELECT 1 FROM wgos.brand_governance g WHERE g.brand_id=b.id AND g.relationship_type='CONTROLLED' AND g.ownership_claimed=true)
 GROUP BY b.id, trim(i.currency::text) ORDER BY currency`;
 return parseInvoiceRows(rows,brandId);
}

export function parseInvoiceRows(rows,brandId) {
 if (!Array.isArray(rows) || rows.length > 17576) throw Error('INVALID_INVOICE_EVIDENCE');
 if (!rows.length) return null;
 const uint = x => typeof x === 'string' && /^(0|[1-9][0-9]*)$/.test(x);
 const seen = new Set();
 const groups = [];
 for (const r of rows) {
  if (!r || r.brand_id !== brandId || !uint(r.invoice_records) || !uint(r.anomalous_records) || BigInt(r.anomalous_records) > BigInt(r.invoice_records)) throw Error('INVALID_INVOICE_EVIDENCE');
  if (r.currency === null && r.invoice_records === '0' && r.anomalous_records === '0' && r.recorded_total_cents === null && r.recorded_due_cents === null && rows.length === 1) continue;
  if (typeof r.currency !== 'string' || !/^[A-Z]{3}$/.test(r.currency) || seen.has(r.currency) || r.invoice_records === '0') throw Error('INVALID_INVOICE_EVIDENCE');
  seen.add(r.currency);
  const usable = r.currency === 'USD' && r.anomalous_records === '0';
  if (usable && (!uint(r.recorded_total_cents) || !uint(r.recorded_due_cents) || BigInt(r.recorded_due_cents) > BigInt(r.recorded_total_cents))) throw Error('INVALID_INVOICE_EVIDENCE');
  if (r.currency !== 'USD' && (r.recorded_total_cents !== null || r.recorded_due_cents !== null)) throw Error('INVALID_INVOICE_EVIDENCE');
  groups.push({currency:r.currency,invoiceRecords:r.invoice_records,anomalousRecords:r.anomalous_records,recordedTotalCents:usable?r.recorded_total_cents:null,recordedDueCents:usable?r.recorded_due_cents:null,amountStatus:r.currency!=='USD'?'CURRENCY_UNIT_NOT_VERIFIED':usable?'RECORDED_NOT_RECONCILED':'ANOMALY_REVIEW_REQUIRED'});
 }
 return {brandId,groups,basis:'ALL_INVOICE_RECORDS_NOT_RECEIVABLES',reconciled:false,externalExecution:false};
}
