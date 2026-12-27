import test from "node:test";
import assert from "node:assert/strict";
import preflight from "../../scripts/staging-route-preflight.cjs";
test("staging route preflight denies unreviewed configuration and production routing",()=>{
 const policy={databaseHosts:["ep-test.neon.tech"],authBaseUrl:"https://auth.example.test/wgos_staging/auth",origin:"https://staging.example.test"};
 const env={WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://fixture:fake@ep-test.neon.tech/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 assert.equal(preflight.inspectStagingRoute(env,policy).eligible,true);
 for(const patch of [{STRIPE_SECRET_KEY:"fake"},{CRON_SECRET:"fake"},{WGOS_GENESIS_NOTICE_RECOVERY_ENABLED:"true"},{DATABASE_URL:env.DATABASE_URL.replace("ep-test","ep-production")},{DATABASE_URL:env.DATABASE_URL+"&options=bad"},{NEON_AUTH_BASE_URL:"https://prod.example.test"},{NEON_AUTH_TRUSTED_ORIGIN:"https://other.example.test"},{WGOS_ENVIRONMENT:"production"}])assert.equal(preflight.inspectStagingRoute({...env,...patch},policy).eligible,false);
 assert.equal(preflight.inspectStagingRoute(env,{...policy,origin:null}).eligible,false);
});
