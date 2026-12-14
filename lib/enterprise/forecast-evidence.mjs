// Shared historical forecast contract. Pure, advisory and never an authorization.
const units={USD_THOUSANDS:100000n,USD:100n,USD_CENTS:1n};
function cents(value,unit,capital=false){
 if(typeof value!=='string'||value.length>100||! /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value)||!Object.hasOwn(units,unit))throw Error('INVALID_FORECAST_MONEY');
 const negative=value.startsWith('-');const [whole,fraction='']=value.replace(/^-/,'').split('.');
 const denominator=10n**BigInt(fraction.length);let numerator=(BigInt(whole)*denominator+BigInt(fraction||'0'))*units[unit];
 if(negative)numerator=-numerator;
 let result=numerator/denominator;const remainder=numerator%denominator;
 // Capital rounds upward; distributable cash rounds downward, including losses.
 if(capital&&remainder>0n)result++;
 if(!capital&&remainder<0n)result--;
 return result;
}
export function normalizeForecast(input,authorizedScopeId){
 if(!input||typeof authorizedScopeId!=='string'||!authorizedScopeId||input.scopeId!==authorizedScopeId)throw Error('FORECAST_SCOPE_REQUIRED');
 if(input.currency!=='USD'||input.basis!=='UNVERIFIED_PLANNING_SCENARIO'||!/^R(?:[1-9]|[1-9][0-9]|1[0-5][0-9]|160)$/.test(input.release)||typeof input.scenarioId!=='string'||!input.scenarioId||! /^[a-f0-9]{64}$/.test(input.sourceSha256))throw Error('INVALID_FORECAST_SOURCE');
 if(!Array.isArray(input.annualOwnerDistributions)||input.annualOwnerDistributions.length!==10)throw Error('TEN_YEAR_FORECAST_REQUIRED');
 const initial=cents(input.initialCapital,input.unit,true);
 if(initial<=0n)throw Error('POSITIVE_CAPITAL_REQUIRED');
 const annual=input.annualOwnerDistributions.map(v=>cents(v,input.unit));
 if(annual.some(n=>n<0n))throw Error('NEGATIVE_DISTRIBUTION');
 let cumulative=0n,recoveryYear=null;
 for(let i=0;i<annual.length;i++){cumulative+=annual[i];if(recoveryYear===null&&cumulative>=initial)recoveryYear=i+1;}
 const distributed=annual.slice(0,7).reduce((a,b)=>a+b,0n);
 const minimum=annual.slice(7).reduce((a,b)=>a<b?a:b);
 return {scopeId:input.scopeId,release:input.release,scenarioId:input.scenarioId,sourceSha256:input.sourceSha256,currency:'USD',unit:'USD_CENTS',rounding:'CAPITAL_UP_CASH_DOWN',basis:'UNVERIFIED_PLANNING_SCENARIO',initialCapitalCents:String(initial),annualOwnerDistributionsCents:annual.map(String),sevenYearOwnerDistributionsCents:String(distributed),distributionsLessInitialCapitalCents:String(distributed-initial),sevenYearCashGenerationCents:String(cents(input.sevenYearCashGeneration,input.unit)),modeledRecoveryYear:recoveryYear,numericSevenTenPass:recoveryYear!==null&&recoveryYear<=7&&minimum*10n>=initial,accountingProfitCents:null,expectationProbability:null,businessEvidenceVerified:false,investmentAuthorized:false,externalExecution:false};
}
