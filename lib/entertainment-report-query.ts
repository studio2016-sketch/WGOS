// R18: fixed Jermaine scope; access verified again inside the read. No raw client data.
export const entertainmentReportSql = `
WITH access AS (
 SELECT 1 AS allowed FROM wgos.app_users u
 WHERE u.auth_user_id=$1::text AND u.active=true
 AND ((CASE WHEN $2::boolean THEN u.role='OWNER' AND u.auth_user_id=$3::text ELSE u.role IN ('OWNER','ADMIN') END) OR EXISTS (
  SELECT 1 FROM wgos.brand_memberships m WHERE m.auth_user_id=u.auth_user_id
   AND m.brand_id='jermaine' AND m.active=true AND m.revoked_at IS NULL
   AND m.membership_role IN ('BRAND_ADMIN','MANAGER')
 ))
 LIMIT 1
), bounds AS (
 SELECT now()-interval '90 days' AS starts, now() AS ends FROM access
), cohort AS (
 SELECT o.id,o.stage,
 CASE WHEN o.discovery->'searchAttribution'->>'channel' IN ('Organic search','Paid','Email','Social','Referral','Campaign / reported','Direct / unknown')
 THEN o.discovery->'searchAttribution'->>'channel' ELSE 'Unknown / not recorded' END AS channel,
 CASE WHEN o.discovery->'searchAttribution'->>'landingPath' IN (
 '/', '/experiences','/experiences/solo-bass','/experiences/multi-instrumentalist','/experiences/cocktail-dinner','/experiences/the-secret-sauce','/experiences/big-band','/experiences/orchestra',
 '/occasions','/occasions/private-parties','/occasions/corporate-events','/occasions/galas','/occasions/hospitality','/occasions/private-concerts','/occasions/destination-events',
 '/weddings','/private-events','/service-areas','/musical-styles','/event-planners','/event-music-guide','/artist-productions','/direction','/live','/booking','/media','/music','/about','/hire-bassist','/feature-artist','/music-production','/press','/media/chris-dave-entete','/media/tis-so-sweet-intro','/media/butterfly-back-pew')
 THEN o.discovery->'searchAttribution'->>'landingPath' ELSE 'Other / unknown' END AS landing,
 CASE
 WHEN o.discovery->>'experienceSlug' IN ('solo-bass','multi-instrumentalist','cocktail-dinner','the-secret-sauce','big-band','orchestra') THEN o.discovery->>'experienceSlug'
 WHEN o.discovery->>'experience'='Solo Bass Experience' THEN 'solo-bass'
 WHEN o.discovery->>'experience'='Multi-Instrumentalist Experience' THEN 'multi-instrumentalist'
 WHEN o.discovery->>'experience'='The Secret Sauce | Cocktail & Dinner' THEN 'cocktail-dinner'
 WHEN o.discovery->>'experience'='The Secret Sauce | Signature Party Experience' THEN 'the-secret-sauce'
 WHEN o.discovery->>'experience'='Jermaine Williams Big Band' THEN 'big-band'
 WHEN o.discovery->>'experience'='Jermaine Williams Orchestra' THEN 'orchestra'
 ELSE 'Not specified' END AS experience,
 CASE WHEN o.discovery->>'inquiryEntry'='artist-productions' THEN 'Artist productions'
 WHEN o.discovery->>'inquiryEntry'='event-planners' OR o.discovery->>'plannerReferral'='event-planners' THEN 'Event planners'
 ELSE 'Unspecified' END AS entry
 FROM wgos.opportunities o CROSS JOIN bounds b
 WHERE o.brand_id='jermaine' AND o.source='PUBLIC_WEB_INQUIRY' AND o.archived_at IS NULL
 AND o.created_at>=b.starts AND o.created_at<=b.ends
), evidence AS (
 SELECT c.*,
 EXISTS(SELECT 1 FROM wgos.proposals p WHERE p.brand_id='jermaine' AND p.opportunity_id=c.id AND p.sent_at IS NOT NULL) AS proposal_sent,
 EXISTS(SELECT 1 FROM wgos.proposals p JOIN wgos.agreements a ON a.proposal_id=p.id WHERE p.brand_id='jermaine' AND p.opportunity_id=c.id AND a.status='SIGNED' AND a.signed_at IS NOT NULL) AS signed_agreement,
 EXISTS(SELECT 1 FROM wgos.proposals p JOIN wgos.payments py ON py.proposal_id=p.id WHERE p.brand_id='jermaine' AND p.opportunity_id=c.id AND py.status='PAID' AND py.provider='STRIPE' AND nullif(trim(py.provider_external_id),'') IS NOT NULL AND py.paid_at IS NOT NULL AND py.amount>0) AS recorded_payment
 FROM cohort c
), dims AS (
 SELECT 'Total' AS dimension,'All' AS label,e.* FROM evidence e
 UNION ALL SELECT 'Channel',channel,e.* FROM evidence e
 UNION ALL SELECT 'Landing page',landing,e.* FROM evidence e
 UNION ALL SELECT 'Experience',experience,e.* FROM evidence e
 UNION ALL SELECT 'Inquiry entry',entry,e.* FROM evidence e
), grouped AS (
 SELECT dimension,label,count(*)::int AS inquiries,
 count(*) FILTER(WHERE stage='NEW')::int AS new_count,
 count(*) FILTER(WHERE stage IN ('QUALIFYING','DISCOVERY','PROPOSAL','NEGOTIATION'))::int AS in_progress,
 count(*) FILTER(WHERE proposal_sent)::int AS proposals_sent,
 count(*) FILTER(WHERE stage='WON')::int AS crm_won,
 count(*) FILTER(WHERE stage='LOST')::int AS crm_lost,
 count(*) FILTER(WHERE signed_agreement)::int AS signed_agreements,
 count(*) FILTER(WHERE recorded_payment)::int AS recorded_payments
 FROM dims GROUP BY dimension,label
)
SELECT b.starts::text AS starts,b.ends::text AS ends, coalesce(g.dimension,'Total') AS dimension,coalesce(g.label,'All') AS label,
 coalesce(g.inquiries,0)::int AS inquiries,coalesce(g.new_count,0)::int AS new_count,coalesce(g.in_progress,0)::int AS in_progress,
 coalesce(g.proposals_sent,0)::int AS proposals_sent,coalesce(g.crm_won,0)::int AS crm_won,coalesce(g.crm_lost,0)::int AS crm_lost,
 coalesce(g.signed_agreements,0)::int AS signed_agreements,coalesce(g.recorded_payments,0)::int AS recorded_payments
 FROM bounds b LEFT JOIN grouped g ON true
 ORDER BY CASE WHEN g.dimension='Total' THEN 0 ELSE 1 END, g.dimension, g.inquiries DESC, g.label
`;
export type EntertainmentReportRow = {
 starts:string; ends:string; dimension:string; label:string; inquiries:number; new_count:number; in_progress:number;
 proposals_sent:number; crm_won:number; crm_lost:number; signed_agreements:number; recorded_payments:number;
};
