import {reviewStock, reviewProject} from "./operations-review.mjs";
import {reviewVenture} from "./venture-review.mjs";

// Unexposed, hypothetical calculations only. The snapshot provider and campaign
// calculator must be injected by trusted server code, never by a request.
export async function reviewScenario({getSnapshot, assessCampaign}, brandId, kind, input) {
 if (!["inventory","project","marketing","venture"].includes(kind)) throw Error("UNKNOWN_REVIEW_KIND");
 if (!input || typeof input!=="object" || Array.isArray(input) || input.brandId!==brandId) throw Error("BRAND_SCOPE_REQUIRED");
 const snapshot=await getSnapshot(brandId);
 if (!snapshot || snapshot.brandId!==brandId || snapshot.scope!=="SINGLE_COMMERCIAL_BRAND" || snapshot.basis!=="RECORD_COUNTS_ONLY" || snapshot.externalExecution!==false) return null;
 // Synthetic flags allow existing calculators to compute estimates. They must
 // never be surfaced as reconciliation, actual financial evidence, or approval.
 const synthetic={...input,brandId,reconciled:true,complete:true,evidenceRef:"HYPOTHETICAL_SCENARIO_ONLY",nonOverlappingCosts:true};
 let metrics;
 if(kind==="inventory") {
  const r=reviewStock(synthetic,brandId);
  metrics={availableUnits:r.available,shortageUnits:r.shortage,targetUnits:r.target,estimatedReplenishmentUnits:r.suggestedUnits,estimatedCostCents:r.estimatedCostCents};
 } else if(kind==="project") {
  const r=reviewProject(synthetic,brandId);
  metrics={currency:r.currency,estimatedCostCents:r.forecastCostCents,estimatedContributionCents:r.forecastContributionCents,estimatedMargin:r.margin};
 } else if(kind==="marketing") {
  const r=assessCampaign(synthetic,brandId);
  metrics={currency:r.currency,estimatedRoas:r.roas,estimatedAcquisitionCostCents:r.acquisitionCostCents,estimatedContributionCents:r.contributionAfterMarketingCents,estimatedClickThroughRate:r.clickThroughRate};
 } else {
  if(input.currency!=="USD" || !["GENERAL","REAL_ESTATE_PILOT"].includes(input.category)) throw Error("UNSUPPORTED_VENTURE_POLICY");
  const cap=input.category==="REAL_ESTATE_PILOT"?500000000:700000000;
  const r=reviewVenture({...synthetic,capCents:cap,demandVerified:false,financialsReconciled:false,dueDiligenceApproved:false},brandId);
  metrics={currency:"USD",modeledRecoveryYear:r.recoveryYear,modeledSevenYearNetCashCents:r.sevenYearNetCashCents,modeledDownsideNetCashCents:r.downsideNetCashCents,policyCeilingCents:cap,reviewFlags:r.reasons};
 }
 return {brandId,kind,basis:"HYPOTHETICAL_ONLY",metrics,evidenceVerified:false,requiresApproval:true,externalExecution:false};
}
