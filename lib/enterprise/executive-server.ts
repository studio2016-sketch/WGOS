import "server-only";
import {currentExistingOwner} from "../authz";
import {db} from "../db";
import {composeExecutiveSnapshot} from "./executive-compose.mjs";
import {composeExecutiveReport} from "./executive-report.mjs";
// Intentionally unexposed until preview resource routing is certified.
export async function executiveSnapshotForBrand(brandId:string) {
 return composeExecutiveSnapshot({
   getOwner:currentExistingOwner,
   sql:(parts,...params)=>db()(parts,...params),
   configuredScope:process.env.WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS
 },brandId);
}

// Shared owner-only report boundary. No API or UI exposure until staging is certified.
export async function executiveReportForBrand(brandId:string) {
 return composeExecutiveReport({
   getOwner:currentExistingOwner,
   sql:(parts,...params)=>db()(parts,...params),
   configuredScope:process.env.WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS
 },brandId);
}
