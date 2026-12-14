import "server-only";
import {currentExistingOwner} from "../authz";
import {db} from "../db";
import {composeExecutiveSnapshot} from "./executive-compose.mjs";
import {composeExecutiveReport} from "./executive-report.mjs";
export async function executiveSnapshotForBrand(brandId:string) {
 return composeExecutiveSnapshot({
   getOwner:currentExistingOwner,
   sql:(parts,...params)=>db()(parts,...params),
   configuredScope:process.env.WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS
 },brandId);
}

export async function executiveReportForBrand(brandId:string) {
 return composeExecutiveReport({
   getOwner:currentExistingOwner,
   sql:(parts,...params)=>db()(parts,...params),
   configuredScope:process.env.WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS
 },brandId);
}
