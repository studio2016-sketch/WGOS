import {parseCommercialScope} from "./executive-compose.mjs";
import {parseOperatingRows} from "./operating-snapshot.mjs";
import {parseInvoiceRows} from "./invoice-evidence.mjs";

// One SQL statement: authorization, counts and currency buckets share a snapshot.
// Trusted server dependencies only. No provisioning, writes or external execution.
export async function composeExecutiveReport({getOwner,sql,configuredScope},brandId) {
 const scope=parseCommercialScope(configuredScope);
 if(typeof brandId!=="string" || !scope.includes(brandId)) return null;
 const owner=await getOwner();
 if(!owner) return null;
 const validId=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x.trim()===x;
 if(!validId(owner.actorId)||!validId(brandId))return null;
 const rows=await sql`
 WITH authorized AS (
  SELECT b.id FROM wgos.brands b WHERE b.id=${brandId}
   AND EXISTS (SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${owner.actorId} AND u.active=true AND u.role='OWNER')
   AND EXISTS (SELECT 1 FROM wgos.brand_governance g WHERE g.brand_id=b.id AND g.relationship_type='CONTROLLED' AND g.ownership_claimed=true)
 ), invoice_groups AS (
  SELECT i.brand_id, trim(i.currency::text) AS currency, count(i.id)::text AS invoice_records,
   count(i.id) FILTER (WHERE i.total_cents<0 OR i.due_cents<0 OR i.due_cents>i.total_cents)::text AS anomalous_records,
   CASE WHEN trim(i.currency::text)='USD' THEN sum(i.total_cents)::text END AS recorded_total_cents,
   CASE WHEN trim(i.currency::text)='USD' THEN sum(i.due_cents)::text END AS recorded_due_cents
  FROM wgos.invoices i JOIN authorized a ON a.id=i.brand_id GROUP BY i.brand_id,trim(i.currency::text)
 ), linked AS (
  SELECT i.id,i.brand_id,i.total_cents,i.due_cents,i.currency,i.status,
   p.id AS proposal_id,g.snapshot_id,
   count(*) OVER(PARTITION BY p.id) AS invoice_count,
   p.currency AS proposal_currency,g.status AS agreement_status
  FROM authorized a JOIN wgos.invoices i ON i.brand_id=a.id
  LEFT JOIN wgos.agreements g ON g.id=i.agreement_id
  LEFT JOIN wgos.proposals p ON p.id=g.proposal_id AND p.brand_id=a.id
 ), comparisons AS (
  SELECT l.id,
   CASE WHEN l.proposal_id IS NULL OR l.snapshot_id IS NULL OR l.invoice_count<>1
    OR l.currency IS DISTINCT FROM 'USD' OR l.proposal_currency IS DISTINCT FROM l.currency
    OR l.agreement_status IS DISTINCT FROM 'SIGNED' OR l.status IS NULL OR l.status NOT IN ('ISSUED','PAID','PARTIAL','PARTIALLY_PAID','OPEN','OVERDUE')
    OR l.total_cents<=0 OR l.due_cents NOT BETWEEN 0 AND l.total_cents
    OR t.n=0 OR t.uncertain THEN 'unverified'
    WHEN t.paid=l.total_cents-l.due_cents THEN 'matched'
    ELSE 'different' END AS outcome
  FROM linked l CROSS JOIN LATERAL (
   SELECT count(*) AS n,sum(pay.amount*100) AS paid,
    bool_or(pay.currency IS DISTINCT FROM l.currency OR pay.snapshot_id IS DISTINCT FROM l.snapshot_id
      OR pay.amount IS NULL OR pay.amount<=0 OR pay.amount*100<>trunc(pay.amount*100)
      OR pay.status IS NULL OR pay.status NOT IN ('PAID','SUCCEEDED','COMPLETED','SETTLED')
      OR nullif(trim(pay.provider),'') IS NULL OR pay.paid_at IS NULL OR nullif(trim(pay.provider_external_id),'') IS NULL
      OR EXISTS(SELECT 1 FROM wgos.refund_events re WHERE re.payment_id=pay.id)
    ) OR count(DISTINCT (pay.provider,pay.provider_external_id))<>count(*) AS uncertain
   FROM wgos.payments pay WHERE pay.proposal_id=l.proposal_id
  ) t
 )
 SELECT a.id AS brand_id,
  (SELECT count(*)::text FROM comparisons WHERE outcome='matched') AS matched,
  (SELECT count(*)::text FROM comparisons WHERE outcome='different') AS different,
  (SELECT count(*)::text FROM comparisons WHERE outcome='unverified') AS unverified,
  (SELECT count(*)::text FROM wgos.projects p WHERE p.brand_id=a.id) AS project_records,
  (SELECT count(*)::text FROM wgos.opportunities o WHERE o.brand_id=a.id AND o.archived_at IS NULL) AS non_archived_opportunities,
  (SELECT count(*)::text FROM wgos.approval_requests r WHERE r.brand_id=a.id) AS approval_records,
  (SELECT count(*)::text FROM wgos.workflow_runs w WHERE w.brand_id=a.id) AS workflow_run_records,
  (SELECT count(*)::text FROM wgos.invoices i WHERE i.brand_id=a.id) AS invoice_records,
  COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.currency) FROM invoice_groups g WHERE g.brand_id=a.id),'[]'::jsonb) AS invoice_groups
 FROM authorized a`;
 const operations=parseOperatingRows(rows,brandId);
 if(!operations)return null;
 const groups=rows[0].invoice_groups;
 if(!Array.isArray(groups))throw Error('INVALID_INVOICE_EVIDENCE');
 const invoices=groups.length?parseInvoiceRows(groups,brandId):{brandId,groups:[],basis:'ALL_INVOICE_RECORDS_NOT_RECEIVABLES',reconciled:false,externalExecution:false};
 const invoiceCount=invoices.groups.reduce((n,g)=>n+BigInt(g.invoiceRecords),0n);
 if(invoiceCount!==BigInt(operations.counts.invoice_records)) throw Error("REPORT_CHANGED_RETRY");
 const {matched,different,unverified}=rows[0];
 const buckets=[matched,different,unverified];
 if(!buckets.every(v=>typeof v==="string"&&/^(0|[1-9][0-9]*)$/.test(v))||
    buckets.reduce((n,v)=>n+BigInt(v),0n)!==invoiceCount) throw Error("INVALID_PAYMENT_COVERAGE");
 return {brandId,operations,invoices,coverage:{matched,different,unverified},consistency:"SINGLE_STATEMENT_SNAPSHOT",financialReconciliation:"NOT_RECONCILED",actualProfitCents:null,externalExecution:false};
}
