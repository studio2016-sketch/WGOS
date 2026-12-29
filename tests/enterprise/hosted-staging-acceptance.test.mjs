import test from 'node:test';
import assert from 'node:assert/strict';
import runner from '../../scripts/hosted-staging-acceptance.cjs';
const {validateArgs}=runner;
const origin='https://wgos-integration-staging-82ba5290o.vercel.app';
test('acceptance runner requires an exact HTTPS staging deployment origin and expected count',()=>{
 assert.deepEqual(validateArgs([origin,'3']),{origin,expected:3});
 for(const invalid of ['https://wgos.app','http://wgos-integration-staging-82ba5290o.vercel.app',origin+'/login',origin+'?x=1',origin+'.example.com','https://user@wgos-integration-staging-82ba5290o.vercel.app'])assert.throws(()=>validateArgs([invalid,'3']));
 for(const invalid of ['0','-1','1.5','10001',''])assert.throws(()=>validateArgs([origin,invalid]));
 assert.throws(()=>validateArgs([origin]));
});
