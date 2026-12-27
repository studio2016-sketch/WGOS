import test from "node:test";
import assert from "node:assert/strict";
import gate from "../../scripts/hosted-staging-certification.cjs";
import policy from "../../config/genesis-staging-route.json" with {type:"json"};
test("hosted staging certification pins project branch and provider routes",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://fixture:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 for(const patch of [{VERCEL_PROJECT_ID:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{VERCEL_TARGET_ENV:"production"},{GOOGLE_REFRESH_TOKEN_MGMT:"fake"},{STRIPE_SECRET_KEY_STUDIO2016:"fake"},{SIGNWELL_API_KEY:"fake"},{CRON_SECRET:"fake"},{WGOS_GENESIS_NOTICE_RECOVERY_DATABASE_URL:"fake"},{NEON_AUTH_TRUSTED_ORIGIN:"https://wrong.example.test"}])assert.equal(gate.certifyHostedStaging({...env,...patch}).eligible,false);
});

test("hosting diagnostics expose only bounded platform names and no credential values",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://fixture:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin,npm_lifecycle_event:"build",INIT_CWD:"/vercel/build"};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 const denied=gate.certifyHostedStaging({...env,VERCEL_UNREVIEWED_FLAG:"private-value",VERCEL_OIDC_TOKEN:"private-token",STRIPE_SECRET_KEY:"private-key"});
 assert.equal(denied.eligible,false);assert.deepEqual(denied.diagnostic,{unknownCount:3,platformCandidates:["VERCEL_UNREVIEWED_FLAG"]});assert.ok(!JSON.stringify(denied).includes("private"));
});
