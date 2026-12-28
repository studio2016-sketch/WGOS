import test from 'node:test';
import assert from 'node:assert/strict';
import { createStayHandler, searchStays } from '../api/travel-stays.mjs';

const now = new Date('2027-02-10T20:00:00Z');
const env = { BOOKING_DEMAND_TOKEN: 'mock-token', BOOKING_AFFILIATE_ID: '321' };
const trip = { destination: 'Lisbon, Portugal', travelers: 3, rooms: 2, depart: '2027-03-01', returnDate: '2027-03-05' };
const row = {
  id: 81, currency: { booker: 'USD', accommodation: 'EUR' },
  price: { display: { booker_currency: 450 }, total: { booker_currency: 480, accommodation_currency: 390 } },
  products: [{ price: { charges: [] } }],
  url: 'https://www.booking.com/hotel/pt/test.html?aid=321',
};
const city = { id: -9, name: { 'en-us': 'Lisbon' } };
const property = { id: 81, name: { 'en-us': 'Supplier fixture name' } };
function fixture(responses) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options, payload: JSON.parse(options.body) });
    const body = responses[calls.length - 1];
    if (body instanceof Error) throw body;
    if (body?.status) return { ok: false, status: body.status };
    return { ok: true, json: async () => body };
  };
  return { calls, fetcher };
}

test('resolves the city before searching and joins the accommodation name to the party total', async () => {
  const { calls, fetcher } = fixture([{data:[city]},{data:[row]},{data:[property]}]);
  const value = await searchStays(trip, { now, env, fetcher });
  assert.equal(value.status, 'available');
  assert.equal(value.offers.length, 1);
  const offer = value.offers[0];
  assert.equal(offer.label, property.name['en-us']);
  assert.equal(offer.amount, 480);
  assert.equal(offer.currency, 'USD');
  assert.equal(offer.includesAllFees, false);
  assert.equal(offer.category, 'stay');
  assert.equal(offer.url, row.url);
  assert.equal(offer.observedAt, now.toISOString());
  assert.match(offer.detail, /3 adults · 2 rooms/);
  assert.match(offer.detail, /450\.00/);
  assert.deepEqual(calls.map(c=>new URL(c.url).pathname), ['/3.3/common/locations/cities','/3.3/accommodations/search','/3.3/accommodations/details']);
  assert.deepEqual(calls[0].payload, {airport:'LIS',languages:['en-us'],rows:100});
  assert.deepEqual(calls[1].payload.guests,{number_of_adults:3,number_of_rooms:2});
  assert.equal(calls[1].payload.city,-9);
  assert.equal(calls[1].payload.checkin,trip.depart);
  assert.equal(calls[1].payload.checkout,trip.returnDate);
  assert.equal(calls[1].payload.currency,'USD');
  assert.deepEqual(calls[2].payload.accommodations,[81]);
  for(const call of calls) {
    assert.equal(new URL(call.url).origin, 'https://demandapi.booking.com');
    assert.equal(call.options.headers.Authorization, 'Bearer mock-token');
    assert.equal(call.options.headers['X-Affiliate-Id'], '321');
    assert.equal(call.options.redirect,'error');
    assert.ok(call.options.signal instanceof AbortSignal);
  }
});

test('does not call inventory without valid inputs, a city match, and credentials', async () => {
  const {calls,fetcher}=fixture([]);
  const search=(props, credentials=env)=>searchStays({...trip,...props},{now,env:credentials,fetcher});
  for(const props of [{depart:'2027-02-29'},{returnDate:trip.depart},{depart:'2026-12-10'},{returnDate:'2031-01-01'},{returnDate:'2027-08-01'},{rooms:4},{travelers:10},{travelers:'3'},{destination:''}]) {
    assert.equal((await search(props)).status,'invalid');
  }
  assert.equal((await search({destination:'Lisbon, Ohio'})).status,'unsupported');
  assert.equal((await search({},{})).status,'unconfigured');
  assert.equal((await search({},{BOOKING_DEMAND_TOKEN:'secret'})).status,'unconfigured');
  assert.equal(calls.length,0);
});

test('fails closed on ambiguous, foreign, absent or malformed city matches', async () => {
  for(const found of [[],[city, {...city,id:-77}],[{...city,name:{'en-us':'Other town'}}],[{...city,id:0}]]) {
    const {calls,fetcher}=fixture([{data:found}]);
    assert.equal((await searchStays(trip,{env,now,fetcher})).status,'unsupported');
    assert.equal(calls.length,1);
  }
});

test('supplier failure and empty results have separate outcomes',async()=>{
  for(const [responses,status] of [[[{status:403}],'unavailable'],[[new Error('timed out')],'unavailable'],[[{data:[city]},{data:[]}],'available'],[[{data:[city]},{foo:[]}],'unavailable']]) {
    const value=await searchStays(trip,{env,now,fetcher:fixture(responses).fetcher});
    assert.deepEqual(value,{status,offers:[]});
  }
});

test('does not invent a name, convert currencies, or pass untrusted links',async()=>{
  const variations=[
    [{...row,price:{total:{accommodation_currency:75}}},property],
    [{...row,currency:{booker:'EUR'}},property],
    [{...row,url:'https://untrusted.example/hotel/pt/81'},property],
    [{...row,url:'https://www.booking.com/redirect?to=elsewhere'},property],
    [{...row,url:'https://name:pw@www.booking.com/hotel/pt/81'},property],
    [row,{id:81,name:{}}],
    [row,{id:38,name:{'en-us':'Wrong property'}}],
  ];
  for(const [offer,detail] of variations) {
    const {fetcher}=fixture([{data:[city]},{data:[offer]},{data:[detail]}]);
    assert.deepEqual(await searchStays(trip,{env,now,fetcher}),{status:'unavailable',offers:[]});
  }
});

test('flags mandatory charges that the supplier could not calculate',async()=>{
  const unknown = {...row,products:[{price:{charges:[{condition:null,mode:'incalculable',total_amount:null}]}}]};
  const {fetcher}=fixture([{data:[city]},{data:[unknown]},{data:[property]}]);
  const {offers}=await searchStays(trip,{env,now,fetcher});
  assert.equal(offers[0].includesAllFees,false);
  assert.match(offers[0].detail,/mandatory charge has no calculated amount/i);
});

const route = 'https://travel.example/api/travel-stays';
const makeRequest = (body, opts = {}) => new Request(route, { method:'POST', headers:{ 'content-type':'application/json' }, body, ...opts });

test('HTTP handler rejects other methods, cross-origin requests, wrong types and oversized bodies',async()=>{
  const handler = createStayHandler({search:()=>assert.fail('unexpected search')});
  for (const [request,status] of [
    [new Request(route),405],
    [makeRequest('{}',{headers:{origin:'https://foreign.example','content-type':'application/json'}}),403],
    [makeRequest('{}',{headers:{'content-type':'text/plain'}}),415],
    [makeRequest('{'),400],[makeRequest('x'.repeat(2049)),413],
  ]) {
    const response=await handler(request);
    assert.equal(response.status,status);
    assert.deepEqual(await response.json(),{status:'invalid',offers:[]});
    assert.match(response.headers.get('cache-control'),/no-store/);
  }
});

test('instance concurrency limit protects the supplier and recovers after completion',async()=>{
  let resolveTrips;
  const blocked = new Promise(resolve => { resolveTrips = resolve; });
  const started = [];
  const handler = createStayHandler({search:async()=>{started.push(1); await blocked; return {status:'available',offers:[]};}});
  const calls = Array.from({length:4},()=>handler(makeRequest('{}')));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started.length,4);
  assert.equal((await handler(makeRequest('{}'))).status,429);
  resolveTrips();
  await Promise.all(calls);
  assert.equal((await handler(makeRequest('{}'))).status,200);
});
