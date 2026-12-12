// R102: non-provisioning identity boundary; server-side only by contract.
export async function readExistingOwner(session, sql) {
  const id = session?.user?.id;
  if (typeof id !== "string" || !id || id.length > 256 || id.trim() !== id) return null;
  // No invitation lookup, upsert, membership grant or audit write. Session must come from the trusted auth provider.
  const rows = await sql`
    SELECT auth_user_id, role, active FROM wgos.app_users
    WHERE auth_user_id=${id} AND active=true AND role='OWNER'
    LIMIT 2`;
  if (!Array.isArray(rows) || rows.length > 1) throw Error("INVALID_OWNER_LOOKUP_RESULT");
  if (!rows.length) return null;
  const row = rows[0];
  if (!row || row.auth_user_id !== id || row.role !== "OWNER" || row.active !== true) throw Error("INVALID_OWNER_LOOKUP_RESULT");
  return {actorId:id};
}
