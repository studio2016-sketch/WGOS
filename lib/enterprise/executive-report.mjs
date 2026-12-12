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
 )
 SELECT a.id AS brand_id,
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
 return {brandId,operations,invoices,consistency:"SINGLE_STATEMENT_SNAPSHOT",financialReconciliation:"NOT_RECONCILED",actualProfitCents:null,externalExecution:false};
}
