const {spawn}=require("node:child_process");
const port=process.argv[2]||"3489";
if(!/^\d{4,5}$/.test(port))throw Error("Invalid local port");
if(require("node:fs").readdirSync(".").some(f=>/^\.env(\.local|\.production(\.local)?)?$/.test(f)))throw Error("Run in a credential-free checkout");
const child=spawn(process.execPath,["--require","./tests/enterprise/local-provider.cjs","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",port],{
 stdio:"inherit",env:{PATH:process.env.PATH,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",
 DATABASE_URL:"postgresql://fixture:test@ep-local.example.test/db",NEON_AUTH_BASE_URL:"https://identity.example.test",
 WGOS_EXECUTIVE_COMMERCIAL_BRAND_IDS:'["a","empty","uncontrolled"]',
 WGOS_ENTERPRISE_REVIEW_GRANTS:'{"a":["finance","operations","pipeline"]}',WGOS_ENTERPRISE_ENABLED:"true",WGOS_ENTERPRISE_ORIGIN:"http://127.0.0.1:"+port}
});
for(const sig of ["SIGTERM","SIGINT"])process.on(sig,()=>child.kill(sig));
child.on("exit",code=>process.exit(code??1));
