import "server-only";
import {db} from "../db";
import {canManageBrand} from "../authz";
export async function isApprovedProperty(identity:any,brandId:string,propertyUrl:string) {
 if (!await canManageBrand(identity,brandId) || !propertyUrl) return false;
 const sql=db();
 const rows=await sql`SELECT 1 FROM wgos.gsc_property_allowlist WHERE brand_id=${brandId}::uuid AND property_url=${propertyUrl} LIMIT 1`;
 return Boolean(rows[0]);
}
