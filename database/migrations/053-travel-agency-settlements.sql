-- Source-document evidence for a separately provisioned travel brand.
create unique index if not exists growth_campaigns_brand_and_id
  on wgos.growth_campaigns (brand_id, id);

create table if not exists wgos.travel_settlement_lines (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references wgos.brands(id),
  campaign_id uuid,
  provider text not null,
  source_reference text not null,
  line_reference text not null,
  booking_reference text,
  kind text not null check (kind in (
    'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'COMMISSION_RECEIVED',
    'COMMISSION_REVERSED', 'DIRECT_COST_PAID', 'DIRECT_COST_REFUNDED'
  )),
  business_date date not null,
  currency text not null check (currency = 'USD'),
  amount_cents integer not null,
  attested_by text not null,
  recorded_at timestamptz not null default now(),
  unique (brand_id, provider, source_reference, line_reference),
  foreign key (brand_id, campaign_id) references wgos.growth_campaigns(brand_id, id),
  check (case when kind in ('BOOKING_CONFIRMED', 'BOOKING_CANCELLED')
    then amount_cents = 0 and booking_reference is not null else amount_cents > 0 end)
);

create index if not exists travel_settlements_reporting_date
  on wgos.travel_settlement_lines (brand_id, business_date, campaign_id);
