import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightHandler } from '../api/travel-flights.mjs';

const instant = Date.UTC(2026,11,28,0,30);
const search = { origin: 'IAH', destination: 'LIS', depart: '2027-03-13', returnDate: '2027-03-16', travelers: 2 };
const key = 'duffel_live_' + 'unit_fixture';
const time = '2027-03-13T10:00:00';
const expires = new Date(instant + 1800000).toISOString();
const makeRequest = (body = search, options = {}) => new Request('https://example.com/api/travel-flights', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...options
});

function mockApi(fetcher, credential = key) {
  return createFlightHandler({ fetcher, token: () => credential, now: () => instant });
}

function segment(origin, destination, departing_at, name) {
  return { origin: { iata_code:origin }, destination:{ iata_code:destination }, departing_at, operating_carrier:{ name } };
}
function offer(overrides = {}) {
  return {
    total_currency:'USD', total_amount:'514.62', live_mode:true, expires_at:expires,
    slices:[{segments:[segment('IAH','IAD',time,'First Operator'),segment('IAD','LIS','2027-03-13T15:00:00','Second Operator')]},
      {segments:[segment('LIS','IAH','2027-03-16T09:00:00','First Operator')]}],
    ...overrides
  };
}
function supplierResult(offers, overrides = {}) {
  return Response.json({data:{live_mode:true, offers, ...overrides}});
}

test('queries only offer requests, passes two adult placeholders and both dates, excludes unsolicited data', async () => {
  let calls = 0;
  const handler = mockApi(async (url, params) => {
    calls++;
    assert.equal(new URL(url).hostname, 'api.duffel.com');
    assert.equal(new URL(url).pathname, '/air/offer_requests');
    assert.equal(params.method, 'POST');
    assert.equal(params.redirect, 'error');
    assert.ok(params.signal instanceof AbortSignal);
    assert.equal(params.headers['Duffel-Version'], 'v2');
    assert.equal(params.headers.Authorization, 'Bearer ' + key);
    assert.deepEqual(JSON.parse(params.body), {data:{cabin_class:'economy',passengers:[{type:'adult'},{type:'adult'}],
      slices:[{origin:'IAH',destination:'LIS',departure_date:'2027-03-13'},{origin:'LIS',destination:'IAH',departure_date:'2027-03-16'}]}});
    assert.ok(!params.body.includes('private'));
    return supplierResult([offer()]);
  });
  const response = await handler(makeRequest({...search, name:'private', token:'private', url:'https://private.example'}));
  assert.equal(calls,1);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  const body = await response.json();
  assert.deepEqual(Object.keys(body),['status','offers']);
  assert.equal(body.status,'available');
  const result = body.offers[0];
  assert.equal(result.amount,514.62); // amount already covers every passenger; never multiply it by the party size
  assert.equal(result.currency,'USD');
  assert.equal(result.includesAllFees,false);
  assert.equal(result.observedAt,new Date(instant).toISOString());
  assert.equal(result.expiresAt,expires);
  assert.equal(result.label,'First Operator + Second Operator');
  assert.match(result.detail,/IAD–LIS 2027-03-13 15:00 \(Second Operator\)/);
  assert.match(result.detail,/Optional bags and seats/);
  assert.ok(!JSON.stringify(body).includes(key));
});

test('excludes expired, malformed, sandbox and non-USD offers and chooses cheapest duplicate itinerary', async () => {
  const response = await mockApi(async () => supplierResult([
    offer({total_amount:'600.50'}), offer({total_amount:'300.35'}), offer({total_amount:'NaN'}),
    offer({total_amount:'5.00',total_currency:'GBP'}), offer({total_amount:'0'}),
    offer({expires_at:new Date(instant).toISOString()}), offer({live_mode:false}), offer({slices:[]}),
    offer({slices:[{segments:[{}]}, {segments:[{}]}]}), null,
  ]))(makeRequest());
  assert.deepEqual((await response.json()).offers.map(o=>o.amount),[300.35]);
});

test('sorts distinct itineraries by whole party fare and caps each lookup at six', async () => {
  const sample = Array.from({length:9}, (_,i) => {
    const distinct = offer({total_amount:String(309-i)});
    distinct.slices[0].segments[0].departing_at = '2027-03-13T10:0' + i + ':00';
    return distinct;
  });
  const result = await mockApi(async()=>supplierResult(sample))(makeRequest());
  assert.deepEqual((await result.json()).offers.map(o=>o.amount),[301,302,303,304,305,306]);
});

test('unconfigured, test and malformed credentials make no requests', async () => {
  const fetcher = () => {throw new Error('unexpected supplier request')};
  for (const token of ['', 'duffel_test_fixture', 'invalid']) {
    assert.deepEqual(await (await mockApi(fetcher,token)(makeRequest())).json(),{status:'unconfigured',offers:[]});
  }
});

test('invalid inputs and cross-origin requests never call the supplier', async () => {
  let calls = 0;
  const handler = mockApi(async () => {calls++;return supplierResult([])});
  for (const body of [null, {...search, travelers:0}, {...search, travelers:10}, {...search, travelers:'2'},
    {...search, origin:'Houston'}, {...search, destination:'IAH'}, {...search, depart:'2027-02-29'},
    {...search, returnDate:search.depart}, {...search, depart:'2020-02-15'}]) {
    const response = await handler(makeRequest(body));
    assert.deepEqual(await response.json(),{status:'invalid',offers:[]});
  }
  for (const req of [
    new Request('https://example.com/api/travel-flights'), makeRequest(search,{headers:{'content-type':'text/plain'}}),
    makeRequest(search,{headers:{'content-type':'application/json',origin:'https://another.example'}}),
    makeRequest(search,{body:'{'}), makeRequest(search,{body:' '.repeat(2100)}),
  ]) assert.equal((await (await handler(req)).json()).status,'invalid');
  assert.equal(calls,0);
});

test('upstream errors fail closed and disclose no response body, token or sandbox price', async () => {
  for (const fail of [
    async()=>new Response('Confidential error',{status:429}), async()=>Response.json({data:{offers:[],live_mode:false}}),
    async()=>Response.json({data:{offers:'wrong',live_mode:true}}), async()=>new Response('invalid JSON'),
    async()=>{throw new Error('timeout ' + key)}
  ]) {
    const response = await mockApi(fail)(makeRequest());
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{status:'unavailable',offers:[]});
  }
});

test('a valid search with no eligible offers is distinct from a provider outage', async () => {
  const response = await mockApi(async()=>supplierResult([offer({total_currency:'EUR'})]))(makeRequest());
  assert.deepEqual(await response.json(),{status:'available',offers:[]});
});

test('burst protection limits concurrent lookups and releases capacity after completion', async () => {
  const releases = [];
  const handler = mockApi(() => new Promise(resolve=>releases.push(()=>resolve(supplierResult([])))));
  const running = Array.from({length:4}, ()=>handler(makeRequest()));
  while (releases.length < 4) await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await handler(makeRequest())).status,429);
  releases.splice(0).forEach(done=>done());
  await Promise.all(running);
  const next = handler(makeRequest());
  while (releases.length < 1) await new Promise(resolve=>setImmediate(resolve));
  releases[0]();
  assert.equal((await next).status,200);
});
