// Provider-confirmed route policy. Vercel injects many unrelated platform variables.
// The project configuration inventory must also be reviewed independently before deployment.
const policy=require("../config/genesis-staging-route.json");
const {inspectStagingRoute,unreviewedStagingKeys}=require("./staging-route-preflight.cjs");
const applicationKey=key=>/^(?:NEXT_PUBLIC_)?(?:WGOS|NEON|DATABASE|POSTGRES|PG|GOOGLE|GMAIL|STRIPE|PAYPAL|SIGNWELL|CRON|DISCOVERY|BLOB|RESEND|OPENAI|ANTHROPIC|SMTP|SENDGRID|MAILGUN|TWILIO|AWS|S3|GSC|BING|YANDEX|CLERK|AUTH|NEXTAUTH|SUPABASE|REDIS|KV|UPSTASH|STUDIO2016|TRADEOS|API|EMAIL|WEBHOOK)(?:_|$)/i.test(key);
const platformKeys=new Set(["NODE_ENV","NEXT_RUNTIME","NEXT_TELEMETRY_DISABLED","VERCEL","VERCEL_ENV","VERCEL_TARGET_ENV","VERCEL_PROJECT_ID","VERCEL_GIT_COMMIT_REF","VERCEL_URL","VERCEL_REGION","VERCEL_BRANCH_URL","VERCEL_PROJECT_PRODUCTION_URL","NEXT_PUBLIC_VERCEL_ENV","NEXT_PUBLIC_VERCEL_URL"]);
// AWS runtime identity variables may be platform-managed. Do not allow them to configure application integrations.
function certifyHostedStaging(env,referencedKeys=[]){
 const reject=reason=>({eligible:false,reason});
 if(env.VERCEL!=="1"||env.VERCEL_ENV!=="preview"||!["preview","staging"].includes(env.VERCEL_TARGET_ENV)||env.VERCEL_PROJECT_ID!==policy.projectId||env.VERCEL_GIT_COMMIT_REF!==policy.gitBranch)return reject("HOSTED_IDENTITY");
 const referenced=new Set(referencedKeys);
 const application=Object.fromEntries(Object.entries(env).filter(([key])=>!platformKeys.has(key)&&(applicationKey(key)||referenced.has(key))));
 const result=inspectStagingRoute(application,policy);
 if(result.reason==="UNREVIEWED_CONFIGURATION")return {...result,diagnostic:{unknownCount:unreviewedStagingKeys(application).length,platformCandidates:[]}};
 return result;
}
module.exports={certifyHostedStaging,applicationKey};
