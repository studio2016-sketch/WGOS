// G07.7 deterministic real-dollar scenario, not a forecast or authorization.
export function simulateGenerationalResilience(scopeId,policy,input){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const amount=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1e15;
 const rate=v=>Number.isInteger(v)&&v>=-10000&&v<=10000;
 const rates=v=>v&&rate(v.productiveReturnBps)&&rate(v.endowmentReturnBps)&&Number.isInteger(v.inflationBps)&&v.inflationBps>=-2000&&v.inflationBps<=10000&&Number.isInteger(v.populationGrowthBps)&&v.populationGrowthBps>=-5000&&v.populationGrowthBps<=10000&&Number.isInteger(v.costShockBps)&&v.costShockBps>=0&&v.costShockBps<=100000;
 if(!id(scopeId)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!Number.isInteger(policy.transferBps)||policy.transferBps<0||policy.transferBps>10000||!Number.isInteger(policy.payoutBps)||policy.payoutBps<0||policy.payoutBps>10000)throw Error("INVALID_POLICY");
 if(!input||input.scopeId!==scopeId||input.policyVersion!==policy.version||!id(input.scenarioId)||!Number.isInteger(input.years)||input.years<1||input.years>300||!["productiveReal","endowmentReal","annualFixedEssentialReal","annualPerBeneficiaryReal"].every(k=>amount(input[k]))||!Number.isInteger(input.beneficiaries)||input.beneficiaries<1||input.beneficiaries>1000000||!rates(input.base)||!Array.isArray(input.overrides)||input.overrides.length>input.years)throw Error("INVALID_SCENARIO");
 const overrides=new Map();
 for(const o of input.overrides){if(!o||!Number.isInteger(o.year)||o.year<1||o.year>input.years||overrides.has(o.year)||!rates(o))throw Error("INVALID_OVERRIDE");overrides.set(o.year,o);}
 let p=input.productiveReal,e=input.endowmentReal,b=input.beneficiaries,shortfall=0,firstGap=null;
 const initialPer=(p+e)/b,rows=[{year:0,productiveReal:p,endowmentReal:e,beneficiaries:b,realPerBeneficiary:initialPer,essentialNeedReal:0,fundedReal:0,gapReal:0,transferReal:0}];
 for(let year=1;year<=input.years;year++){
 const r=overrides.get(year)||input.base,inf=1+r.inflationBps/10000;
 const openingP=p,openingE=e;
 p=p*(1+r.productiveReturnBps/10000)/inf;
 e=e*(1+r.endowmentReturnBps/10000)/inf;
 b=Math.max(1,b*(1+r.populationGrowthBps/10000));
 const transfer=Math.max(0,p-openingP)*policy.transferBps/10000;
 p-=transfer;e+=transfer;
 const need=(input.annualFixedEssentialReal+input.annualPerBeneficiaryReal*b)*(1+r.costShockBps/10000);
 const funded=Math.min(need,e,Math.min(openingE,e)*policy.payoutBps/10000);
 e-=funded;const gap=need-funded;shortfall+=gap;if(gap>0.005&&firstGap===null)firstGap=year;
 const row={year,productiveReal:p,endowmentReal:e,beneficiaries:b,realPerBeneficiary:(p+e)/b,essentialNeedReal:need,fundedReal:funded,gapReal:gap,transferReal:transfer};
 if(!Object.values(row).every(Number.isFinite)||!Number.isFinite(shortfall))throw Error("NUMERIC_RANGE");
 rows.push(row);
 }
 const last=rows[rows.length-1];
 return {scenarioId:input.scenarioId,policyVersion:policy.version,rows,firstFundingGapYear:firstGap,cumulativeRealFundingGap:shortfall,endingRealPerBeneficiary:last.realPerBeneficiary,initialRealPerBeneficiary:initialPer,realPerBeneficiaryPreserved:last.realPerBeneficiary>=initialPer,protectedSavingsIncluded:false,forecastCertified:false,externalExecution:false};
}
