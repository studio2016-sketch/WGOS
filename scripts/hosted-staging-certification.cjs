// Provider-confirmed route policy. Vercel injects many unrelated platform variables.
// The project configuration inventory must also be reviewed independently before deployment.
const policy=require("../config/genesis-staging-route.json");
const {inspectStagingRoute,unreviewedStagingKeys}=require("./staging-route-preflight.cjs");
const applicationKey=key=>/^(?:NEXT_PUBLIC_)?(?:WGOS|NEON|DATABASE|POSTGRES|PG|GOOGLE|GMAIL|STRIPE|PAYPAL|SIGNWELL|CRON|DISCOVERY|BLOB|RESEND|OPENAI|ANTHROPIC|SMTP|SENDGRID|MAILGUN|TWILIO|AWS|S3|GSC|BING|YANDEX|CLERK|AUTH|NEXTAUTH|SUPABASE|REDIS|KV|UPSTASH|STUDIO2016|TRADEOS|API|EMAIL|WEBHOOK)(?:_|$)/i.test(key);
const platformKeys=new Set(["NODE_ENV","NEXT_RUNTIME","NEXT_TELEMETRY_DISABLED","VERCEL","VERCEL_ENV","VERCEL_TARGET_ENV","VERCEL_PROJECT_ID","VERCEL_GIT_COMMIT_REF","VERCEL_URL","VERCEL_REGION","VERCEL_BRANCH_URL","VERCEL_PROJECT_PRODUCTION_URL","NEXT_PUBLIC_VERCEL_ENV","NEXT_PUBLIC_VERCEL_URL","VERCEL_GIT_COMMIT_SHA","VERCEL_DEPLOYMENT_ID","VERCEL_GIT_REPO_SLUG","VERCEL_GIT_REPO_OWNER","VERCEL_GIT_PROVIDER","VERCEL_GIT_COMMIT_MESSAGE","VERCEL_GIT_COMMIT_AUTHOR_LOGIN","VERCEL_GIT_COMMIT_AUTHOR_NAME","VERCEL_ORG_ID","AWS_REGION","AWS_DEFAULT_REGION","AWS_EXECUTION_ENV","AWS_LAMBDA_FUNCTION_NAME","AWS_LAMBDA_FUNCTION_VERSION","AWS_LAMBDA_FUNCTION_MEMORY_SIZE","AWS_LAMBDA_LOG_GROUP_NAME","AWS_LAMBDA_LOG_STREAM_NAME","AWS_LAMBDA_INITIALIZATION_TYPE"]);
// Only noncredential platform metadata is exempt. AWS access keys and session tokens remain denied.
function certifyHostedStaging(env,referencedKeys=[]){
 const reject=reason=>({eligible:false,reason});
 if(env.VERCEL!=="1"||env.VERCEL_ENV!=="preview"||!["preview","staging"].includes(env.VERCEL_TARGET_ENV)||env.VERCEL_PROJECT_ID!==policy.projectId||env.VERCEL_GIT_COMMIT_REF!==policy.gitBranch)return reject("HOSTED_IDENTITY");
 const referenced=new Set(referencedKeys);
 const application=Object.fromEntries(Object.entries(env).filter(([key])=>!platformKeys.has(key)&&(applicationKey(key)||referenced.has(key))));
 const result=inspectStagingRoute(application,policy);
 if(result.reason==="UNREVIEWED_CONFIGURATION"){
  const keys=unreviewedStagingKeys(application);
  // Only conventional uppercase configuration names; never values or arbitrary names.
  return {...result,diagnostic:{unknownCount:keys.length,platformCandidates:[],applicationKeyNames:keys.filter(k=>applicationKey(k)&&/^[A-Z][A-Z0-9_]{1,79}$/.test(k)).slice(0,30),otherReferencedCount:keys.filter(k=>!applicationKey(k)).length}};
 }
 return result;
}
module.exports={certifyHostedStaging,applicationKey};
