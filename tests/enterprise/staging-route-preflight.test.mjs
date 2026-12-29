import test from "node:test";
import assert from "node:assert/strict";
import preflight from "../../scripts/staging-route-preflight.cjs";
test("staging route preflight denies unreviewed configuration and production routing",()=>{
 const policy={databaseRole:"wgos_stage_reader",databaseHosts:["ep-test.neon.tech"],authBaseUrl:"https://auth.example.test/wgos_staging/auth",origin:"https://staging.example.test"};
 const env={WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@ep-test.neon.tech/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 assert.equal(preflight.inspectStagingRoute(env,policy).eligible,true);
 for(const patch of [{STRIPE_SECRET_KEY:"fake"},{CRON_SECRET:"fake"},{WGOS_GENESIS_NOTICE_RECOVERY_ENABLED:"true"},{DATABASE_URL:env.DATABASE_URL.replace("ep-test","ep-production")},{DATABASE_URL:env.DATABASE_URL+"&options=bad"},{NEON_AUTH_BASE_URL:"https://prod.example.test"},{NEON_AUTH_TRUSTED_ORIGIN:"https://other.example.test"},{WGOS_ENVIRONMENT:"production"}])assert.equal(preflight.inspectStagingRoute({...env,...patch},policy).eligible,false);
 assert.equal(preflight.inspectStagingRoute(env,{...policy,origin:null}).eligible,false);
 assert.equal(preflight.inspectStagingRoute(env,{...policy,databaseRole:undefined}).eligible,false);
 for(const role of ["wgos_staging_owner","postgres","other_reader"]){const result=preflight.inspectStagingRoute({...env,DATABASE_URL:env.DATABASE_URL.replace("wgos_stage_reader",role)},policy);assert.deepEqual(result,{eligible:false,reason:"DATABASE_ROLE"});}
 assert.equal(preflight.inspectStagingRoute({...env,DATABASE_URL:env.DATABASE_URL.replace("wgos_stage_reader","%ZZ")},policy).eligible,false);
});

test("optional staging audit URL is pinned to the separate receipt writer and staging database",()=>{
 const policy={databaseRole:"wgos_stage_reader",databaseHosts:["ep-test.neon.tech"],authBaseUrl:"https://auth.example.test/wgos_staging/auth",origin:"https://staging.example.test"};
 const env={WGOS_ENVIRONMENT:"staging",DATABASE_URL:"postgresql://wgos_stage_reader:fake@ep-test.neon.tech/wgos_staging?sslmode=require",NEON_AUTH_BASE_URL:policy.authBaseUrl,NEON_AUTH_TRUSTED_ORIGIN:policy.origin};
 const url="postgresql://wgos_stage_audit_writer:fake@ep-test.neon.tech/wgos_staging?sslmode=require";
 assert.equal(preflight.inspectStagingRoute({...env,WGOS_STAGING_MASTER_AUDIT_DATABASE_URL:url},policy).eligible,true);
 for(const bad of [env.DATABASE_URL,url.replace("wgos_stage_audit_writer","wgos_staging_owner"),url.replace("ep-test","ep-production"),url.replace("/wgos_staging","/production"),url+"&sslmode=disable",url+"&options=bad",url.replace("sslmode=require","sslmode=disable")]) assert.equal(preflight.inspectStagingRoute({...env,WGOS_STAGING_MASTER_AUDIT_DATABASE_URL:bad},policy).eligible,false);
});
