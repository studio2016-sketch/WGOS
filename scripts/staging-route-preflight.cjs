// Offline staging route preflight. Does not lift the existing deployment hold.
const allowedKeys=new Set(["WGOS_ENVIRONMENT","WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS","NEON_AUTH_BASE_URL","NEON_AUTH_TRUSTED_ORIGIN","DATABASE_URL","WGOS_ENTERPRISE_ENABLED","WGOS_GENESIS_ENABLED","WGOS_STRICT_MASTER_AUTHORITY","WGOS_MASTER_ACTOR_ID","WGOS_GENESIS_RECOVERY_HEALTH_ENABLED"]);
function unreviewedStagingKeys(env){return Object.keys(env).filter(key=>env[key]&&!allowedKeys.has(key)).sort()}
function inspectStagingRoute(env,policy){
 const reject=reason=>({eligible:false,reason});
 if(env.WGOS_ENVIRONMENT!=="staging")return reject("ENVIRONMENT");
 if(!policy?.origin||!policy?.databaseHosts?.length||!policy?.authBaseUrl||policy?.databaseRole!=="wgos_stage_reader")return reject("POLICY_INCOMPLETE");
 // Deny unknown application credential/config keys, including new WGOS flags.
 if(unreviewedStagingKeys(env).length)return reject("UNREVIEWED_CONFIGURATION");
 try{
 const db=new URL(env.DATABASE_URL),auth=new URL(env.NEON_AUTH_BASE_URL),origin=new URL(env.NEON_AUTH_TRUSTED_ORIGIN);
 if(!["postgres:","postgresql:"].includes(db.protocol)||!policy.databaseHosts.includes(db.hostname)||db.port&&db.port!=="5432"||db.pathname!=="/wgos_staging"||db.hash||!db.username||!db.password)return reject("DATABASE_ROUTE");
 if(decodeURIComponent(db.username)!==policy.databaseRole)return reject("DATABASE_ROLE");
 if([...db.searchParams.keys()].some(k=>!["sslmode","channel_binding"].includes(k))||db.searchParams.get("sslmode")!=="require")return reject("DATABASE_OPTIONS");
 if(auth.href.replace(/\/$/,"")!==policy.authBaseUrl||auth.username||auth.password||auth.search||auth.hash)return reject("AUTH_ROUTE");
 if(origin.href!==policy.origin+"/"||origin.username||origin.password||origin.search||origin.hash)return reject("ORIGIN");
 return {eligible:true,reason:"ROUTE_MATCH_ONLY"};
 }catch{return reject("INVALID_ROUTE")}
}
module.exports={inspectStagingRoute,unreviewedStagingKeys};
