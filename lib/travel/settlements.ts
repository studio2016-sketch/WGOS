const kinds = [
  'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'COMMISSION_RECEIVED',
  'COMMISSION_REVERSED', 'DIRECT_COST_PAID', 'DIRECT_COST_REFUNDED',
] as const;
type Kind = typeof kinds[number];

type Values = Record<string, unknown>;
type Sql = (parts: TemplateStringsArray, ...parameters: any[]) => PromiseLike<Record<string, any>[]>;
type Line = ReturnType<typeof parseLine>;

export class SettlementError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function reference(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9.:_/-]{0,119}$/.test(value)) {
    throw new SettlementError('Use an opaque document, line or booking reference.');
  }
  return value;
}

export function parseLine(input: unknown, now = new Date()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new SettlementError('Statement line required.');
  const data = input as Values;
  if (data.sourceReviewed !== true) throw new SettlementError('Review the source document before recording a line.');
  if (data.currency !== 'USD') throw new SettlementError('This register accepts USD only.');
  if (typeof data.provider !== 'string' || !/^[a-z][a-z0-9-]{0,59}$/.test(data.provider)) throw new SettlementError('Invalid provider key.');
  const kind = data.kind as Kind;
  if (!kinds.includes(kind)) throw new SettlementError('Unsupported statement line type.');
  const day = data.businessDate;
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '0001-01-01' || day > now.toISOString().slice(0, 10)) {
    throw new SettlementError('A past or current UTC business date is required.');
  }
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) throw new SettlementError('Invalid business date.');
  const cents = data.amountCents;
  const bookingEvent = kind === 'BOOKING_CONFIRMED' || kind === 'BOOKING_CANCELLED';
  if (typeof cents !== 'number' || !Number.isInteger(cents) || cents > 2147483647 || (bookingEvent ? cents !== 0 : cents <= 0)) throw new SettlementError('Invalid amount in USD cents.');
  const bookingReference = data.bookingReference == null && !bookingEvent ? null : reference(data.bookingReference);
  const campaignId = data.campaignId ?? null;
  if (campaignId !== null && (typeof campaignId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(campaignId))) throw new SettlementError('Invalid campaign reference.');
  return {provider: data.provider, sourceReference: reference(data.sourceReference), lineReference: reference(data.lineReference), bookingReference, kind, businessDate: day, amountCents: cents, campaignId: campaignId?.toLowerCase() ?? null};
}

export async function recordLine(sql: Sql, brand: string, actor: string, line: Line) {
  if (line.campaignId) {
    const campaign = await sql`SELECT 1 FROM wgos.growth_campaigns WHERE brand_id=${brand} AND id=${line.campaignId}::uuid`;
    if (!campaign.length) throw new SettlementError('Unknown campaign for this agency.', 422);
  }
  const result = await sql`INSERT INTO wgos.travel_settlement_lines
    (brand_id, campaign_id, provider, source_reference, line_reference, booking_reference,
     kind, business_date, amount_cents, currency, attested_by)
    VALUES (${brand}, ${line.campaignId}::uuid, ${line.provider}, ${line.sourceReference}, ${line.lineReference},
      ${line.bookingReference}, ${line.kind}, ${line.businessDate}::date, ${line.amountCents}, 'USD', ${actor})
    ON CONFLICT (brand_id, provider, source_reference, line_reference) DO NOTHING RETURNING id`;
  if (result.length) return {id: String(result[0].id), created: true};
  // A separate statement sees the winning committed row after a concurrent insert.
  const [existing] = await sql`SELECT id FROM wgos.travel_settlement_lines WHERE brand_id=${brand}
    AND provider=${line.provider} AND source_reference=${line.sourceReference} AND line_reference=${line.lineReference}
    AND campaign_id IS NOT DISTINCT FROM ${line.campaignId}::uuid AND booking_reference IS NOT DISTINCT FROM ${line.bookingReference}::text
    AND kind=${line.kind} AND business_date=${line.businessDate}::date AND amount_cents=${line.amountCents}`;
  if (!existing) throw new SettlementError('This source line already has different recorded evidence.', 409);
  return {id: String(existing.id), created: false};
}

type CampaignCash = {
  campaign_id: string | null;
  commission_received_cents: string;
  commission_reversed_cents: string;
  direct_cost_paid_cents: string;
  cash_contribution_cents: string;
};

export function repeatSignal(row: CampaignCash) {
  if (!row.campaign_id) return 'UNATTRIBUTED';
  // A missing expense entry leaves the cost basis unknown, even for an organic campaign.
  if (BigInt(row.commission_received_cents) === BigInt(0) || BigInt(row.direct_cost_paid_cents) === BigInt(0)) return 'AWAIT_RECEIPTS_AND_COSTS';
  if (BigInt(row.commission_received_cents) <= BigInt(row.commission_reversed_cents) || BigInt(row.cash_contribution_cents) <= BigInt(0)) return 'REVIEW_LOSS_OR_BREAK_EVEN';
  return 'REVIEW_FOR_REPEAT';
}

export async function campaignReport(sql: Sql, brand: string, asOfDate = new Date().toISOString().slice(0, 10)) {
  // Aggregate clicks and statement lines independently before combining them.
  const rows = await sql`WITH totals AS (
    SELECT campaign_id, 0::bigint AS clicks, 0::bigint AS landings,
      count(DISTINCT (provider, booking_reference)) FILTER (WHERE kind='BOOKING_CONFIRMED') AS confirmations,
      count(DISTINCT (provider, booking_reference)) FILTER (WHERE kind='BOOKING_CANCELLED') AS cancellations,
      coalesce(sum(amount_cents) FILTER (WHERE kind='COMMISSION_RECEIVED'),0) AS received,
      coalesce(sum(amount_cents) FILTER (WHERE kind='COMMISSION_REVERSED'),0) AS reversed,
      coalesce(sum(amount_cents) FILTER (WHERE kind='DIRECT_COST_PAID'),0) AS costs,
      coalesce(sum(amount_cents) FILTER (WHERE kind='DIRECT_COST_REFUNDED'),0) AS reimbursements
    FROM wgos.travel_settlement_lines WHERE brand_id=${brand}
      AND business_date BETWEEN ${asOfDate}::date - 29 AND ${asOfDate}::date GROUP BY campaign_id
    UNION ALL
    SELECT campaign_id, count(*) FILTER (WHERE event_type='CLICK'), count(*) FILTER (WHERE event_type='WEBSITE_VISIT'),
      0, 0, 0, 0, 0, 0 FROM wgos.growth_events WHERE brand_id=${brand}
      AND event_type IN ('CLICK','WEBSITE_VISIT') AND occurred_at >= ((${asOfDate}::date-29)::timestamp AT TIME ZONE 'UTC')
      AND occurred_at < ((${asOfDate}::date+1)::timestamp AT TIME ZONE 'UTC') GROUP BY campaign_id
  ) SELECT t.campaign_id, c.name AS campaign_name, sum(clicks)::text AS recorded_clicks, sum(landings)::text AS recorded_landings,
    sum(confirmations)::text AS confirmed_booking_references, sum(cancellations)::text AS cancelled_booking_references,
    sum(received)::text AS commission_received_cents, sum(reversed)::text AS commission_reversed_cents,
    sum(costs)::text AS direct_cost_paid_cents, sum(reimbursements)::text AS direct_cost_refunded_cents,
    sum(received-reversed-costs+reimbursements)::text AS cash_contribution_cents
    FROM totals t LEFT JOIN wgos.growth_campaigns c ON c.id=t.campaign_id AND c.brand_id=${brand}
    GROUP BY t.campaign_id,c.name ORDER BY c.name NULLS LAST,t.campaign_id`;
  return {
    asOfDate, days: 30, currency: 'USD',
    evidence: {traffic: 'WGOS_RECORDED_CLICKS_AND_VISITS', bookingsAndCash: 'OPERATOR_REVIEWED_SOURCE_DOCUMENTS'},
    rows: rows.map(row => ({...row, repeat_signal: repeatSignal(row as CampaignCash)})),
  };
}
