// Manual, provider-authenticated staging acceptance. No stored credentials,
// fixture cookies, protection bypass, screenshots, traces or session exports.
const assert=require('node:assert/strict');
function validateArgs(args){
 if(args.length!==2)throw Error('EXPECTED_ORIGIN_AND_BUSINESS_COUNT');
 const u=new URL(args[0]);
 if(u.protocol!=='https:'||u.origin!==args[0]||!/^wgos-integration-staging-[a-z0-9]+\.vercel\.app$/.test(u.hostname)||u.port||u.username||u.password)throw Error('STAGING_ORIGIN_REQUIRED');
 if(!/^[1-9]\d{0,4}$/.test(args[1])||Number(args[1])>10000)throw Error('EXPECTED_BUSINESS_COUNT_REQUIRED');
 return {origin:u.origin,expected:Number(args[1])};
}
async function run(args){
 const {origin,expected}=validateArgs(args);
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:false});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  const page=await context.newPage();
  await page.goto(origin+'/enterprise');
  console.log('Sign in manually on the verified staging origin using your separate staging account. Do not enter WGOS credentials on any other origin.');
  const panel=page.getByRole('region',{name:'Master Command'});
  await panel.waitFor({timeout:180000});
  assert.equal(new URL(page.url()).origin,origin);
  assert.equal(new URL(page.url()).pathname,'/enterprise');
  await panel.getByText(`${expected} of ${expected} registered businesses.`,{exact:false}).waitFor();
  assert.equal(await panel.getByText('Recovery health evidence unavailable.',{exact:true}).count(),0);
  assert.equal(await panel.getByText('Workflow evidence unavailable.',{exact:true}).count(),0);
  const select=panel.getByRole('combobox',{name:'Ownership group'});
  assert.deepEqual(await select.locator('option').evaluateAll(rows=>rows.map(x=>x.value)),['ALL','GROUP_1','GROUP_2','GROUP_3','GROUP_4','UNASSIGNED']);
  for(const group of ['GROUP_1','GROUP_2','GROUP_3','GROUP_4','UNASSIGNED','ALL'])await select.selectOption(group);
  const get=path=>context.request.get(origin+path,{maxRedirects:0});
  const list=await get('/api/enterprise');
  assert.equal(list.status(),200);
  const data=await list.json();
  assert.ok(Array.isArray(data.brands)&&data.brands.length>0);
  for(const brand of data.brands){
   assert.equal(typeof brand.id,'string');
   const response=await get('/api/enterprise?brand='+encodeURIComponent(brand.id));
   assert.equal(response.status(),200);
   assert.equal((await response.json()).report?.brandId,brand.id);
  }
  const missing=await get('/api/enterprise?brand=__hosted_acceptance_unknown__');
  assert.equal(missing.status(),404);
  for(const path of ['/admin/invoices','/api/cron/operations','/api/cron/notice-recovery']){
   const response=await get(path);
   assert.equal(response.status(),403);
   assert.equal((await response.json()).error,'STAGING_INSPECTION_ONLY');
  }
  const logout=await context.request.post(origin+'/api/auth/sign-out',{headers:{origin,'content-type':'application/json'},data:{},maxRedirects:0});
  assert.ok(logout.ok());
  const denied=await get('/api/enterprise');
  assert.equal(denied.status(),403);
  assert.equal((await denied.json()).error,'ACTIVE_OWNER_REQUIRED');
  console.log('PASS: authenticated hosted master panel, scoped reports, inspection holds and sign-out. Independently reconcile audit receipts in Neon.');
  await context.close();
 }finally{await browser.close()}
}
module.exports={validateArgs};
if(require.main===module)run(process.argv.slice(2)).catch(()=>{console.error('FAIL: hosted staging acceptance did not complete; inspect the failed gate without exporting credentials or session data.');process.exitCode=1});
