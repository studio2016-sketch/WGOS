// Provider-confirmed route policy; no secret values. Candidate gate, not a release authorization.
const policy=require("../config/genesis-staging-route.json");
const {inspectStagingRoute,unreviewedStagingKeys}=require("./staging-route-preflight.cjs");
// Explicit platform-only keys; unknown keys remain blocked, including new integration credentials.
const platform=new Set(["PATH","HOME","PWD","OLDPWD","SHELL","USER","LOGNAME","LANG","LC_ALL","TZ","TMPDIR","TMP","TEMP","CI","NODE_ENV","NODE_VERSION","NODE_OPTIONS","NEXT_RUNTIME","NEXT_TELEMETRY_DISABLED","VERCEL","VERCEL_ENV","VERCEL_TARGET_ENV","VERCEL_PROJECT_ID","VERCEL_GIT_COMMIT_REF","VERCEL_GIT_COMMIT_SHA","VERCEL_URL","VERCEL_BRANCH_URL","VERCEL_PROJECT_PRODUCTION_URL","VERCEL_REGION","VERCEL_GIT_PROVIDER","VERCEL_GIT_REPO_SLUG","VERCEL_GIT_REPO_OWNER","VERCEL_GIT_REPO_ID","VERCEL_GIT_COMMIT_MESSAGE","VERCEL_GIT_COMMIT_AUTHOR_LOGIN","VERCEL_GIT_COMMIT_AUTHOR_NAME","VERCEL_GIT_PREVIOUS_SHA","VERCEL_DEPLOYMENT_ID","VERCEL_ORG_ID","VERCEL_BUILD_SYSTEM_REPORT","VERCEL_FORCE_NO_BUILD_CACHE","SHLVL","INIT_CWD","_","npm_execpath","npm_node_execpath","npm_lifecycle_event","npm_lifecycle_script","npm_command","COREPACK_HOME","XDG_CACHE_HOME","NEXT_PHASE","VERCEL_AUTOMATION_BYPASS_SECRET"]);
function certifyHostedStaging(env){
 const reject=reason=>({eligible:false,reason});
 if(env.VERCEL!=="1"||env.VERCEL_ENV!=="preview"||!["preview","staging"].includes(env.VERCEL_TARGET_ENV)||env.VERCEL_PROJECT_ID!==policy.projectId||env.VERCEL_GIT_COMMIT_REF!==policy.gitBranch)return reject("HOSTED_IDENTITY");
 const application=Object.fromEntries(Object.entries(env).filter(([key])=>!platform.has(key)&&!key.startsWith("npm_config_")&&!key.startsWith("npm_package_")));
 const result=inspectStagingRoute(application,policy);
 if(result.reason==="UNREVIEWED_CONFIGURATION"){
  const keys=unreviewedStagingKeys(application);
  // Report only conventional platform-like variable names; never values, arbitrary names or credentials.
  const platformCandidates=keys.filter(k=>/^(VERCEL|NEXT|NODE|NPM|npm|TURBO|COREPACK|XDG)_[A-Za-z0-9_]{1,70}$/.test(k)&&!/TOKEN|SECRET|PASSWORD|KEY|CREDENTIAL|AUTH|COOKIE/i.test(k)).slice(0,30);
  return {...result,diagnostic:{unknownCount:keys.length,platformCandidates}};
 }
 return result;
}
module.exports={certifyHostedStaging};
