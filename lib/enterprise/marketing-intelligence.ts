// Pure, review-only marketing decision support. No provider calls or writes.
export type CampaignEvidence = {
  brandId: string; campaignId: string; currency: string;
  spendCents: number; attributedRevenueCents: number; contributionBeforeMarketingCents: number;
  customers: number; clicks: number; impressions: number;
  reconciled: boolean; complete: boolean; evidenceRef: string;
};
export function assessCampaign(e: CampaignEvidence, authorizedBrandId: string) {
  if (!authorizedBrandId || e.brandId !== authorizedBrandId) throw new Error("BRAND_SCOPE_REQUIRED");
  if (!e.campaignId || !/^[A-Z]{3}$/.test(e.currency)) throw new Error("INVALID_CAMPAIGN");
  for (const n of [e.spendCents,e.attributedRevenueCents,e.customers,e.clicks,e.impressions]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("INVALID_METRIC");
  }
  if (!Number.isSafeInteger(e.contributionBeforeMarketingCents)) throw new Error("INVALID_CONTRIBUTION");
  if (e.clicks > e.impressions) throw new Error("INCONSISTENT_FUNNEL");
  const contribution = e.contributionBeforeMarketingCents - e.spendCents;
  if (!Number.isSafeInteger(contribution)) throw new Error("INVALID_CONTRIBUTION");
  const verified = e.reconciled === true && e.complete === true && Boolean(e.evidenceRef?.trim());
  return {
    brandId:e.brandId, campaignId:e.campaignId, currency:e.currency,
    evidenceStatus:verified ? "RECONCILED_INPUT" : "INSUFFICIENT_EVIDENCE",
    roas:verified && e.spendCents > 0 ? e.attributedRevenueCents/e.spendCents : null,
    acquisitionCostCents:verified && e.customers > 0 ? e.spendCents/e.customers : null,
    contributionAfterMarketingCents:verified ? contribution : null,
    clickThroughRate:e.impressions > 0 ? e.clicks/e.impressions : null,
    recommendation:!verified ? "RECONCILE_FIRST" : contribution <= 0 ? "REVIEW_COSTS" : "REVIEW_FOR_EXPANSION",
    requiresApproval:true, externalExecution:false
  };
}
