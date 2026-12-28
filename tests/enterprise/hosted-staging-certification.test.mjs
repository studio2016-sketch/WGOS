import test from "node:test";
import assert from "node:assert/strict";
import gate from "../../scripts/hosted-staging-certification.cjs";
import policy from "../../config/genesis-staging-route.json" with {type:"json"};
test("hosted staging certification pins project branch and provider routes",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 for(const patch of [{DATABASE_URL:env.DATABASE_URL.replace("wgos_stage_reader","wgos_staging_owner")},{VERCEL_PROJECT_ID:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{VERCEL_TARGET_ENV:"production"},{GOOGLE_REFRESH_TOKEN_MGMT:"fake"},{STRIPE_SECRET_KEY_STUDIO2016:"fake"},{SIGNWELL_API_KEY:"fake"},{CRON_SECRET:"fake"},{WGOS_GENESIS_NOTICE_RECOVERY_DATABASE_URL:"fake"},{NEON_AUTH_TRUSTED_ORIGIN:"https://wrong.example.test"}])assert.equal(gate.certifyHostedStaging({...env,...patch}).eligible,false);
});

test("hosting diagnostics expose only bounded platform names and no credential values",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin,npm_lifecycle_event:"build",INIT_CWD:"/vercel/build"};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 const denied=gate.certifyHostedStaging({...env,VERCEL_UNREVIEWED_FLAG:"private-value",VERCEL_OIDC_TOKEN:"private-token",STRIPE_SECRET_KEY:"private-key",CUSTOM_PROVIDER:"private-custom"},["CUSTOM_PROVIDER"]);
 assert.equal(denied.eligible,false);assert.deepEqual(denied.diagnostic,{unknownCount:2,platformCandidates:[],applicationKeyNames:["STRIPE_SECRET_KEY"],otherReferencedCount:1});assert.ok(!JSON.stringify(denied).includes("private"));
});

test("platform metadata does not become application configuration; provider keys still fail closed",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin,NEXT_ADAPTER_PATH:"platform",TURBO_CACHE:"platform",NEXT_PUBLIC_VERCEL_PROJECT_ID:policy.projectId};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 for(const key of ["NEXT_PUBLIC_WGOS_UNKNOWN","RESEND_API_KEY","GOOGLE_REFRESH_TOKEN_MGMT","STRIPE_SECRET_KEY","AWS_ACCESS_KEY_ID","DATABASE_SECONDARY_URL","WGOS_OWNER_INBOUND_ALERTS_ENABLED"])assert.equal(gate.certifyHostedStaging({...env,[key]:"fixture"}).eligible,false);
 assert.equal(gate.certifyHostedStaging({...env,CUSTOM_PROVIDER:"fixture"},["CUSTOM_PROVIDER"]).eligible,false);
});

test("noncredential cloud metadata is permitted while AWS credentials remain denied",()=>{
 const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"staging",VERCEL_PROJECT_ID:policy.projectId,VERCEL_GIT_COMMIT_REF:policy.gitBranch,WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@"+policy.databaseHosts[0]+"/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin,AWS_REGION:"us-east-1",AWS_DEFAULT_REGION:"us-east-1",AWS_EXECUTION_ENV:"fixture"};
 assert.equal(gate.certifyHostedStaging(env).eligible,true);
 for(const key of ["AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY","AWS_SESSION_TOKEN"]){const denied=gate.certifyHostedStaging({...env,[key]:"fixture-private-value"});assert.equal(denied.eligible,false);assert.deepEqual(denied.diagnostic.applicationKeyNames,[key]);assert.ok(!JSON.stringify(denied).includes("fixture-private-value"))}
});
