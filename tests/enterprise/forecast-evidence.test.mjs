import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeForecast} from '../../lib/enterprise/forecast-evidence.mjs';
const fixture=overrides=>({scopeId:'fixture',release:'R80',scenarioId:'synthetic',sourceSha256:'a'.repeat(64),currency:'USD',basis:'UNVERIFIED_PLANNING_SCENARIO',unit:'USD',initialCapital:'1000',annualOwnerDistributions:Array(10).fill('200'),sevenYearCashGeneration:'2000',...overrides});
test('dollars, thousands and cents produce the same forecast amounts',()=>{
 const a=normalizeForecast(fixture(),'fixture');
 const b=normalizeForecast(fixture({unit:'USD_THOUSANDS',initialCapital:'1',annualOwnerDistributions:Array(10).fill('0.2'),sevenYearCashGeneration:'2'}),'fixture');
 const c=normalizeForecast(fixture({unit:'USD_CENTS',initialCapital:'100000',annualOwnerDistributions:Array(10).fill('20000'),sevenYearCashGeneration:'200000'}),'fixture');
 assert.deepEqual(a,b);assert.deepEqual(a,c);assert.equal(a.distributionsLessInitialCapitalCents,'40000');
});
test('capital recovered is not an extra profit stream',()=>{
 const r=normalizeForecast(fixture(),'fixture');assert.equal(r.modeledRecoveryYear,5);assert.equal(r.sevenYearOwnerDistributionsCents,'140000');assert.equal(r.accountingProfitCents,null);assert.equal(r.expectationProbability,null);
 assert.equal(r.investmentAuthorized,false);assert.equal(r.businessEvidenceVerified,false);assert.equal(r.externalExecution,false);
});
test('fractional cents round conservatively and negative cash remains a loss',()=>{
 const r=normalizeForecast(fixture({initialCapital:'1.001',annualOwnerDistributions:Array(10).fill('0.019'),sevenYearCashGeneration:'-0.001'}),'fixture');
 assert.equal(r.initialCapitalCents,'101');assert.equal(r.annualOwnerDistributionsCents[0],'1');assert.equal(r.sevenYearCashGenerationCents,'-1');
});
test('exact integers above the JavaScript safe range stay exact',()=>{
 const r=normalizeForecast(fixture({unit:'USD_CENTS',initialCapital:'9007199254740993',annualOwnerDistributions:Array(10).fill('9007199254740993'),sevenYearCashGeneration:'90071992547409930'}),'fixture');assert.equal(r.initialCapitalCents,'9007199254740993');
});
test('untrusted scope, actual-profit labels, currencies and malformed sources are denied',()=>{
 assert.throws(()=>normalizeForecast(fixture(),'other'),/SCOPE/);
 for(const change of [{basis:'ACTUAL'},{currency:'EUR'},{sourceSha256:'unknown'},{release:'R161'},{unit:'UNKNOWN'}])assert.throws(()=>normalizeForecast(fixture(change),'fixture'));
});
test('money must be finite exact decimal strings, not floating point or booleans',()=>{
 for(const v of [1000,true,'NaN','Infinity','1e9',' 1','01'])assert.throws(()=>normalizeForecast(fixture({initialCapital:v}),'fixture'));
});
test('ten years and nonnegative distributions are required',()=>{
 assert.throws(()=>normalizeForecast(fixture({annualOwnerDistributions:['200']}),'fixture'));
 assert.throws(()=>normalizeForecast(fixture({annualOwnerDistributions:Array(10).fill('-1')}),'fixture'));
});
test('seven-ten screen requires every post-recovery annual distribution to meet the floor',()=>{
 const r=normalizeForecast(fixture({annualOwnerDistributions:['200','200','200','200','200','200','200','200','0','200']}),'fixture');assert.equal(r.numericSevenTenPass,false);
});
