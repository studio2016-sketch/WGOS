import "server-only";
import {executiveSnapshotForBrand} from "./executive-server";
import {assessCampaign} from "./marketing-intelligence";
import {reviewScenario} from "./review-scenarios.mjs";
// No API, server action, or UI is exposed until staging isolation is verified.
export async function executiveScenarioForBrand(brandId:string,kind:string,input:unknown) {
 return reviewScenario({getSnapshot:executiveSnapshotForBrand,assessCampaign},brandId,kind,input);
}
