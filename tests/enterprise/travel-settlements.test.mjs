import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {parseLine, recordLine, campaignReport, repeatSignal} from '../../lib/travel/settlements.ts';

const campaignId = '4b947ae2-8c57-4a95-8e40-1521b452fe12';
const foreignId = '5272ad16-6eea-4c3b-8ec0-8bf072b33875';
const clock = new Date('2027-03-31T12:00:00Z');
const sample = {currency: 'USD', provider: 'supplier', kind: 'COMMISSION_RECEIVED', businessDate: '2027-03-03', sourceReference: 'statement-1', lineReference: 'A', amountCents: 3200, campaignId, sourceReviewed: true};

test('validates statement evidence, USD cents, references, and business dates', () => {
  for (const patch of [{kind:'CLICK'}, {sourceReviewed:false}, {amountCents:-1}, {amountCents:0}, {amountCents:1.5}, {amountCents:2147483648}, {currency:'EUR'}, {businessDate:'2027-02-29'}, {businessDate:'2027-04-01'}, {lineReference:' '}, {bookingReference:'x@example.org'}, {campaignId:'bogus'}, {kind:'BOOKING_CONFIRMED',amountCents:10}, {kind:'BOOKING_CANCELLED',amountCents:0}]) {
    assert.throws(() => parseLine({...sample,...patch},clock));
  }
  assert.equal(parseLine({...sample,kind:'BOOKING_CONFIRMED',amountCents:0,bookingReference:'AB-2'},clock).amountCents,0);
});

test('Postgres isolates brands, retries and collisions, reporting clicks and cash without multiplying them', async () => {
  const database = new PGlite();
  const sql = async (parts, ...values) => (await database.query(parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,''),values)).rows;
  try {
    await database.exec(`CREATE SCHEMA wgos; CREATE TABLE wgos.brands(id text primary key);
      CREATE TABLE wgos.growth_campaigns(id uuid primary key, brand_id text references wgos.brands, name text);
      CREATE TABLE wgos.growth_events(brand_id text,campaign_id uuid,event_type text,occurred_at timestamptz);
      INSERT INTO wgos.brands VALUES ('agency'),('other');`);
    await sql`INSERT INTO wgos.growth_campaigns VALUES (${campaignId},'agency','Traveler shares'),(${foreignId},'other','Other')`;
    const migration = await readFile(new URL('../../database/migrations/053-travel-agency-settlements.sql',import.meta.url),'utf8');
    await database.exec(migration);
    await database.exec(migration);
    const record = (patch = {}, brand = 'agency') => recordLine(sql, brand, 'operator', parseLine({...sample,...patch},clock));
    const receipt = await record();
    const repeat = await record();
    assert.equal(receipt.created,true);
    assert.deepEqual(repeat,{id:receipt.id,created:false});
    await assert.rejects(record({amountCents:500}),{status:409});
    await assert.rejects(record({campaignId:foreignId}),{status:422});
    await record({campaignId:foreignId,amountCents:100000},'other');
    await record({lineReference:'B',kind:'COMMISSION_REVERSED',amountCents:450});
    await record({lineReference:'C',kind:'DIRECT_COST_PAID',amountCents:300});
    await record({lineReference:'D',kind:'DIRECT_COST_REFUNDED',amountCents:50});
    await record({lineReference:'E',kind:'BOOKING_CONFIRMED',amountCents:0,bookingReference:'booking-1'});
    await record({lineReference:'F',kind:'BOOKING_CANCELLED',amountCents:0,bookingReference:'booking-1'});
    await record({lineReference:'G',kind:'BOOKING_CONFIRMED',amountCents:0,bookingReference:'booking-1'});
    await record({lineReference:'H',businessDate:'2027-03-01',amountCents:9999});
    await record({lineReference:'I',campaignId:null,amountCents:10});
    await sql`INSERT INTO wgos.growth_events VALUES ('agency',${campaignId},'CLICK','2027-03-02T00:00:00Z'),('agency',${campaignId},'CLICK','2027-03-31T23:59:59Z'),('agency',${campaignId},'CLICK','2027-03-01T23:59:59Z'),('agency',${campaignId},'CLICK','2027-04-01T00:00:00Z'),('agency',${campaignId},'WEBSITE_VISIT','2027-03-05T12:00:00Z'),('agency',${campaignId},'SALE','2027-03-05T12:00:00Z'),('other',${foreignId},'CLICK','2027-03-05T12:00:00Z')`;
    const report = await campaignReport(sql,'agency','2027-03-31');
    assert.equal(report.rows.length,2);
    assert.deepEqual(report.rows[0],{campaign_id:campaignId,campaign_name:'Traveler shares',recorded_clicks:'2',recorded_landings:'1',repeat_signal:'REVIEW_FOR_REPEAT',confirmed_booking_references:'1',cancelled_booking_references:'1',commission_received_cents:'3200',commission_reversed_cents:'450',direct_cost_paid_cents:'300',direct_cost_refunded_cents:'50',cash_contribution_cents:'2500'});
    assert.equal(report.rows[1].campaign_id,null);
    assert.equal(report.rows[1].cash_contribution_cents,'10');
    await assert.rejects(database.exec(`UPDATE wgos.travel_settlement_lines SET campaign_id='${foreignId}' WHERE brand_id='agency'`));
    assert.equal((await campaignReport(sql,'empty','2027-03-31')).rows.length,0);
  } finally { await database.close(); }
});


test('repeat candidates depend on recorded cash and expenses', () => {
  const row = {campaign_id:campaignId,commission_received_cents:'1000',commission_reversed_cents:'200',direct_cost_paid_cents:'500',cash_contribution_cents:'300',recorded_clicks:'0'};
  assert.equal(repeatSignal(row),'REVIEW_FOR_REPEAT');
  assert.equal(repeatSignal({...row,campaign_id:null}),'UNATTRIBUTED');
  assert.equal(repeatSignal({...row,direct_cost_paid_cents:'0',recorded_clicks:'1000000'}),'AWAIT_RECEIPTS_AND_COSTS');
  assert.equal(repeatSignal({...row,commission_received_cents:'0'}),'AWAIT_RECEIPTS_AND_COSTS');
  assert.equal(repeatSignal({...row,commission_reversed_cents:'1000'}),'REVIEW_LOSS_OR_BREAK_EVEN');
  assert.equal(repeatSignal({...row,cash_contribution_cents:'-1'}),'REVIEW_LOSS_OR_BREAK_EVEN');
});
