import test from 'node:test';
import assert from 'node:assert/strict';

const origin = 'https://agency.example';
function request(path, data) {
  return new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
}

test('disabled Vercel functions use no configured credentials or campaign mappings', async t => {
  const settings = {
    TRAVEL_ENABLE_REFERRALS:'false',TRAVEL_ENABLE_SUPPLIER_SEARCH:'false',TRAVEL_SITE_ORIGIN:origin,
    WGOS_TRAVEL_BRAND_ID:'fixture',WGOS_TRAVEL_CAMPAIGNS:'{"shared-trip":"07ac42cc-5316-4a7b-baa9-b78cb9bb249f"}',
    DUFFEL_ACCESS_TOKEN:'duffel_live_dummy',BOOKING_DEMAND_TOKEN:'dummy',BOOKING_AFFILIATE_ID:'123',
  };
  const saved = Object.entries(settings).map(([key])=>[key,process.env[key]]);
  Object.assign(process.env,settings);
  t.after(()=>{ for(const [key,value] of saved) { if(value===undefined) delete process.env[key]; else process.env[key]=value; } });
  const outgoing=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled in unit test');});
  const tracking=await import('../api/travel-referral.mjs');
  const flight=await import('../api/travel-flights.mjs');
  assert.deepEqual(await (await tracking.POST(request('/api/travel-referral',{consent:true,event:'landing',source:'shared-trip'}))).json(),{recorded:false});
  const futureDate = days => new Date(Date.now()+days*86400000).toISOString().slice(0,10);
  const dates = {depart:futureDate(10),returnDate:futureDate(12),travelers:2};
  assert.equal((await (await flight.POST(request('/api/travel-flights',{origin:'IAH',destination:'LIS',...dates}))).json()).status,'unconfigured');
  const stays=await import('../api/travel-stays.mjs');
  assert.equal((await (await stays.POST(request('/api/travel-stays',{destination:'Lisbon',rooms:1,...dates}))).json()).status,'unconfigured');
  const car=await import('../api/travel-cars.mjs');
  assert.equal((await (await car.POST(request('/api/travel-cars',{destination:'LIS',driverAge:30,...dates}))).json()).status,'unconfigured');
  assert.equal(outgoing.mock.callCount(),0);
});
