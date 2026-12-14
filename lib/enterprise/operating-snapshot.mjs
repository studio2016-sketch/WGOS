// R102: review-only, unexposed adapter. Never pass request-controlled identity or policy.
export async function readOperatingSnapshot(sql, actorId, brandId, commercialBrandIds) {
  // Only an already authenticated subject and server-controlled commercial allowlist
  // may enter this adapter. Do not expose these arguments as client-controlled inputs.
  const validId = v => typeof v === "string" && v.length > 0 && v.length <= 256 && v.trim() === v;
  if (!validId(actorId) || !validId(brandId) || !Array.isArray(commercialBrandIds) ||
      !commercialBrandIds.includes(brandId)) return null;
  const rows = await sql`
    SELECT b.id AS brand_id,
      (SELECT count(*)::text FROM wgos.projects p WHERE p.brand_id=b.id) AS project_records,
      (SELECT count(*)::text FROM wgos.opportunities o WHERE o.brand_id=b.id AND o.archived_at IS NULL) AS non_archived_opportunities,
      (SELECT count(*)::text FROM wgos.approval_requests a WHERE a.brand_id=b.id) AS approval_records,
      (SELECT count(*)::text FROM wgos.workflow_runs w WHERE w.brand_id=b.id) AS workflow_run_records,
      (SELECT count(*)::text FROM wgos.invoices i WHERE i.brand_id=b.id) AS invoice_records
    FROM wgos.brands b
    WHERE b.id=${brandId}
      AND EXISTS (SELECT 1 FROM wgos.app_users u WHERE u.auth_user_id=${actorId} AND u.active=true AND u.role='OWNER')
      AND EXISTS (SELECT 1 FROM wgos.brand_governance g WHERE g.brand_id=b.id AND g.relationship_type='CONTROLLED' AND g.ownership_claimed=true)
    LIMIT 1`;
  return parseOperatingRows(rows,brandId);
}

export function parseOperatingRows(rows,brandId) {
  if (!Array.isArray(rows) || rows.length > 1) throw new Error("INVALID_SNAPSHOT_RESULT");
  if (!rows.length) return null;
  const row = rows[0];
  const keys = ["project_records","non_archived_opportunities","approval_records","workflow_run_records","invoice_records"];
  if (!row || row.brand_id !== brandId || keys.some(k => typeof row[k] !== "string" || !/^(0|[1-9][0-9]*)$/.test(row[k]))) {
    throw new Error("INVALID_SNAPSHOT_RESULT");
  }
  return {brandId,counts:Object.fromEntries(keys.map(k=>[k,row[k]])), scope:"SINGLE_COMMERCIAL_BRAND", basis:"RECORD_COUNTS_ONLY", externalExecution:false};
}
