import test from "node:test";
import assert from "node:assert/strict";
import {assessMissionCandidate,missionPolicy} from "../../lib/enterprise/mission-policy.mjs";
const good={"capitalClass":"INVESTMENT","assetClass":"PROPERTY","capitalCents":100,"availableCents":200,"reserveCents":100,"protectedExposureCents":0,"debtBps":5000,"ventureStatus":"EXECUTIVE_REVIEW","independentQualification":true,"taxPlanReviewed":true,"stressLiquidityVerified":true,"executionCapacityVerified":true,"evidenceRef":"synthetic"};
const cases=[["eligible",{},null],["protected",{"protectedExposureCents":1},"PROTECTED_SAVINGS_EXPOSURE"],["reserve",{"reserveCents":101},"RESERVE_BREACH"],["property cap",{"debtBps":5001},"LEVERAGE_LIMIT"],["business cap",{"assetClass":"BUSINESS","debtBps":2501},"LEVERAGE_LIMIT"],["restricted",{"capitalClass":"SAVINGS"},"RESTRICTED_CAPITAL"],["tax",{"taxPlanReviewed":false},"PRE_CLOSING_TAX_REVIEW_REQUIRED"],["stress",{"stressLiquidityVerified":false},"STRESS_LIQUIDITY_REQUIRED"],["qualification",{"ventureStatus":"HOLD"},"INDEPENDENT_QUALIFICATION_REQUIRED"],["capacity",{"executionCapacityVerified":false},"EXECUTION_CAPACITY_REQUIRED"],["evidence",{"evidenceRef":" "},"EVIDENCE_REQUIRED"],["invalid",{"capitalCents":null},"INVALID_FINANCIAL_INPUT"],["unsupported",{"assetClass":"LIFESTYLE"},"UNSUPPORTED_ASSET_CLASS"]];
for(const [name,patch,reason] of cases)test(name,()=>{const r=assessMissionCandidate({...good,...patch});assert.equal(r.externalExecution,false);assert.equal(r.status,reason?"HOLD":"EXECUTIVE_REVIEW");if(reason)assert.ok(r.reasons.includes(reason));});
test("null fails closed",()=>assert.equal(assessMissionCandidate(null).status,"HOLD"));
test("rules frozen",()=>assert.ok(Object.isFrozen(missionPolicy.rules)));

test("custom policy cannot relax cap",()=>assert.equal(assessMissionCandidate({...good,debtBps:8000},{rules:{propertyMaxDebtBps:9000}}).status,"HOLD"));
test("malformed policy holds",()=>assert.equal(assessMissionCandidate(good,null).status,"HOLD"));
test("stricter cap honored",()=>assert.equal(assessMissionCandidate(good,{rules:{propertyMaxDebtBps:4000}}).status,"HOLD"));
