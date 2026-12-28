import test from "node:test";
import assert from "node:assert/strict";
import gate from "../../scripts/integration-release-gate.cjs";
import requestPolicy from "../../scripts/staging-request-policy.cjs";
import policy from "../../config/genesis-staging-route.json" with {type:"json"};
test("release gate permits only pinned staging and inspection routes",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 gate.assertIntegrationReleaseGate(env);
 for(const patch of [{VERCEL_PROJECT_ID:"wrong"},{VERCEL_GIT_COMMIT_REF:"main"},{VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",WGOS_ENVIRONMENT:"production"},{STRIPE_SECRET_KEY:"fake"},{DATABASE_URL:"postgresql://wgos_stage_reader:fake@production.neon.tech/wgos_staging?sslmode=require"}])assert.throws(()=>gate.assertIntegrationReleaseGate({...env,...patch}),/WGOS_INTEGRATION_DEPLOYMENT_BLOCKED/);
 for(const [method,path] of [["GET","/enterprise"],["GET","/api/enterprise"],["POST","/api/auth/sign-in/email"],["POST","/api/auth/email-otp/send-verification-otp"],["POST","/api/auth/sign-in/email-otp"],["GET","/_next/static/chunks/a.js"]])assert.equal(requestPolicy.stagingRequestAllowed(method,path),true);
 for(const [method,path] of [["POST","/api/enterprise"],["GET","/api/cron/operations"],["GET","/api/cron/notice-recovery"],["POST","/api/auth/sign-up/email"],["POST","/api/auth/request-password-reset"],["POST","/api/webhooks/stripe"],["GET","/admin"]])assert.equal(requestPolicy.stagingRequestAllowed(method,path),false);
});
