import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarHandler } from '../api/travel-cars.mjs';

const trip = { destination:'LIS', depart:'2027-03-13', returnDate:'2027-03-16', driverAge:30 };
const now = Date.UTC(2026,11,28);
const active = { TRAVEL_ENABLE_SUPPLIER_SEARCH:'true', BOOKING_DEMAND_TOKEN:'mock-only', BOOKING_AFFILIATE_ID:'135' };
const row = {
  categories:['small'], supplier:45, car:7125, price:{total:120.45,currency:'USD',extra_charges:[{charge:'aged_driver_fee',total_amount:7}]},
  route:{pickup:{depot:75,depot_location_type:'in_terminal'},dropoff:{depot:75,depot_location_type:'shuttle_bus'}},
  url:{web:'https://cars.booking.com/search-results?vehicleId=1'},
};
function req(body, options = {}) {
  return new Request('https://example.com/api/travel-cars', { method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body),...options });
}
function example(rows, suppliers=[{id:45,name:'Fixture Rental Co'}], env=active) {
  const calls = [];
  const handler=createCarHandler({env,now:()=>now,fetcher:async(url,options)=>{
    const path=new URL(url).pathname;
    calls.push({url,path,options,body:JSON.parse(options.body)});
    if(path==='/3.2/cars/search') return Response.json({data:rows,search_token:'private-context'});
    if(path==='/3.2/cars/suppliers') return Response.json({data:suppliers});
    throw new Error('unexpected endpoint');
  }});
  return {calls,handler};
}

test('searches a single vehicle for explicit driver age and noons, resolves supplier, and preserves full-period USD total', async()=>{
  const {calls,handler}=example([row]);
  const res=await handler(req({...trip,name:'private traveler',staffToken:'ignore me'}));
  assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  const {status,offers:[quote]}=await res.json();
  assert.equal(status,'available');
  assert.deepEqual(calls.map(call=>call.path),['/3.2/cars/search','/3.2/cars/suppliers']);
  assert.ok(calls.every(call=>new URL(call.url).origin==='https://demandapi.booking.com'));
  assert.deepEqual(calls[0].body,{
    booker:{country:'us'},currency:'USD',language:'en-us',driver:{age:30},maximum_results:10,sort:{by:'price'},
    route:{pickup:{location:{airport:'LIS'},datetime:'2027-03-13T12:00:00'},dropoff:{location:{airport:'LIS'},datetime:'2027-03-16T12:00:00'}},
  });
  assert.deepEqual(calls[1].body,{suppliers:[45]});
  assert.equal(calls[0].options.signal,calls[1].options.signal);
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(quote.amount,120.45); // total includes provider extra_charges; never multiply by days
  assert.equal(quote.category,'car');
  assert.equal(quote.label,'Fixture Rental Co · Small car');
  assert.match(quote.detail,/LIS \(in terminal\).*noon.*LIS \(shuttle transfer\).*noon/);
  assert.equal(quote.observedAt,new Date(now).toISOString());
  assert.equal(quote.expiresAt,null);
  assert.equal(quote.includesAllFees,false);
  assert.equal(quote.url,row.url.web);
  assert.doesNotMatch(JSON.stringify(quote),/private-context|mock-only|ignore me/);
});

test('skips unpriced, non-USD, unnamed and incomplete results; rejects unsafe provider URLs',async()=>{
  const fromGuide={...row,categories:undefined,car_categories:['convertible'],price:{currency:'USD',total:'119.05'},url:{web:'https://evil.example/search-results'}};
  const {handler}=example([row, fromGuide, {...row,price:{currency:'USD',total:null}}, {...row,categories:['unexpected']},
    {...row,price:{currency:'CAD',total:90}}, {...row,price:{currency:'USD',total:-4}}, {...row,supplier:47}, {...row,route:{}}]);
  const {offers} = await (await handler(req(trip))).json();
  assert.deepEqual(offers.map(o=>o.amount),[119.05,120.45]);
  assert.equal(offers[0].label,'Fixture Rental Co · Convertible');
  assert.equal(offers[0].url,undefined);
});

test('absent prices and empty inventory produce no stored or invented rates',async()=>{
  const {handler,calls}=example([{...row,price:null}]);
  assert.deepEqual(await (await handler(req(trip))).json(),{status:'available',offers:[]});
  assert.equal(calls.length,1);
});

test('missing adult age, bad airport, dates or content type fail before supplier reads',async()=>{
  const {handler,calls}=example([row]);
  for(const driverAge of [undefined,null,'30',17,100,22.9]) {
    assert.equal((await handler(req({...trip,driverAge}))).status,400);
  }
  for(const change of [{destination:'Lisbon'},{depart:'2027-02-29'},{returnDate:trip.depart},{depart:'2025-01-01'}]) {
    assert.equal((await handler(req({...trip,...change}))).status,400);
  }
  assert.equal((await handler(req(trip,{headers:{origin:'https://external.example','content-type':'application/json'}}))).status,403);
  assert.equal((await handler(req(trip,{headers:{'content-type':'text/plain'}}))).status,415);
  assert.equal((await handler(req(trip,{body:'x'.repeat(2049)}))).status,413);
  assert.equal(calls.length,0);
});

test('server opt-in and both affiliate credentials are required',async()=>{
  for(const env of [{...active,TRAVEL_ENABLE_SUPPLIER_SEARCH:undefined},{...active,BOOKING_DEMAND_TOKEN:''},{...active,BOOKING_AFFILIATE_ID:'a'}]){
    const {handler,calls}=example([row],[],env);
    assert.deepEqual(await (await handler(req(trip))).json(),{status:'unconfigured',offers:[]});
    assert.equal(calls.length,0);
  }
});

test('upstream failure or abnormal schema yields a safe unavailable response',async()=>{
  for(const fetcher of [async()=>new Response('Internal information',{status:403}),async()=>Response.json({data:{}}),async()=>{throw Error('Secret')}]) {
    const handler=createCarHandler({env:active,now:()=>now,fetcher});
    const res=await handler(req(trip));
    assert.equal(res.status,503);
    assert.deepEqual(await res.json(),{status:'unavailable',offers:[]});
  }
});
