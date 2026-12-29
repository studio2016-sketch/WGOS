const {spawn}=require("node:child_process");
const port=process.argv[2]||"3489";
if(!/^\d{4,5}$/.test(port))throw Error("Invalid local port");
if(require("node:fs").readdirSync(".").some(f=>/^\.env(\.local|\.production(\.local)?)?$/.test(f)))throw Error("Run in a credential-free checkout");
const genesis=process.argv[3]==="genesis";
const portfolio=process.argv[3]==="portfolio";
const approved=portfolio?["a","demo1","demo2","demo3","demo4","demo5"]:["a"];
const grants=Object.fromEntries(approved.map(id=>[id,["finance","operations","pipeline"]]));
const child=spawn(process.execPath,["--require","./tests/enterprise/local-provider.cjs","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",port],{
 stdio:"inherit",env:{PATH:process.env.PATH,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",
 DATABASE_URL:"postgresql://fixture:test@ep-local.example.test/db",NEON_AUTH_BASE_URL:"https://identity.example.test",
 WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS:JSON.stringify([...approved,...(portfolio?[]:["empty"]),"uncontrolled"]),
 WGOS_ENTERPRISE_REVIEW_GRANTS:JSON.stringify(grants),WGOS_ENTERPRISE_ENABLED:"true",
 WGOS_ENTERPRISE_ORIGIN:(portfolio?"http://localhost:":"http://127.0.0.1:")+port,
 WGOS_ENTERPRISE_AI_ENABLED:portfolio?"true":"false",WGOS_ENTERPRISE_OPENAI_KEY:"fixture-only",
 FIXTURE_PORTFOLIO:portfolio?"1":"0",FIXTURE_GENESIS:genesis?"1":"0",WGOS_GENESIS_ENABLED:genesis?"true":"false",WGOS_STRICT_MASTER_AUTHORITY:genesis?"true":"false",WGOS_MASTER_ACTOR_ID:genesis?"owner":""}
});
for(const sig of ["SIGTERM","SIGINT"])process.on(sig,()=>child.kill(sig));
child.on("exit",code=>process.exit(code??1));
