import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recordReferral} from '../../apps/williams-travel/lib/referral.mjs';

const origin = 'https://agency.example';
const campaignId = 'bc90a0fa-ec16-4a42-8d27-8ad849a7e769';
const env = {TRAVEL_SITE_ORIGIN:origin, WGOS_TRAVEL_BRAND_ID:'travel-brand',WGOS_TRAVEL_CAMPAIGNS:JSON.stringify({'shared-trip':campaignId, direct:campaignId})};
const payload = {consent:true,event:'provider-click',source:'shared-trip'};
const request = (body = payload, extra = {}) => new Request(origin+'/api/travel-referral', {method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...extra},body:typeof body === 'string'?body:JSON.stringify(body)});

test('opted-in referrals forward branded, zero-value telemetry only', async () => {
  for (const [event,expected] of [['provider-click','CLICK'],['landing','WEBSITE_VISIT']]) {
    let calls = 0;
    const response = await recordReferral(request({...payload,event}),env,async (url,init)=>{
      calls++;
      assert.equal(url,'https://wgos.app/api/public/growth-event');
      assert.equal(init.redirect,'error');
      assert.equal(init.credentials,'omit');
      assert.deepEqual(init.headers,{'Content-Type':'application/json'});
      assert.deepEqual(JSON.parse(init.body),{brandId:'travel-brand',campaignId,eventType:expected});
      return Response.json({ok:true});
    });
    assert.equal(calls,1);
    assert.deepEqual(await response.json(),{recorded:true});
  }
});

test('absence of consent, missing configuration, cross-origin requests and arbitrary fields never forward', async () => {
  let outbound = 0;
  for (const [req,cfg] of [
    [request({...payload,consent:false}),env], [request(),{}], [request(),{...env,WGOS_TRAVEL_CAMPAIGNS:'{}'}],
    [request({...payload,event:'landing',source:'direct'}),env], [request({...payload,event:'SALE'}),env],
    [request({...payload,email:'private@example.test'}),env], [request({...payload,target:'https://example.test'}),env],
    [request({...payload,valueCents:50}),env], [request({...payload,source:'unknown'}),env], [request(payload,{Origin:'https://invalid.example'}),env],
    [request(payload,{'Content-Type':'text/plain'}),env], [request(' '.repeat(257)),env], [request('bad json'),env],
  ]) {
    const response = await recordReferral(req,cfg,async ()=>{outbound++;return Response.json({ok:true});});
    assert.deepEqual(await response.json(),{recorded:false});
  }
  assert.equal(outbound,0);
});

test('failed, non-JSON, unconfirmed or ambiguous upstream writes do not produce success receipts', async () => {
  for (const send of [async ()=>Response.json({ok:false}),async ()=>new Response('OK'),async ()=>Response.json({ok:true},{status:503}),async ()=>{throw Error('upstream timeout');}]) {
    const response = await recordReferral(request(),env,send);
    assert.equal(response.status,502);
    assert.deepEqual(await response.json(),{recorded:false});
  }
});
