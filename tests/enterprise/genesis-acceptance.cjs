const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const origin="http://127.0.0.1:"+process.argv[2];
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:900}});
 const page=await context.newPage();
 await context.addCookies([{name:"fixture",value:"owner",url:origin}]);
 await page.goto(origin+"/enterprise");
 const panel=page.getByRole("region",{name:"Master Command"});
 await panel.waitFor();
 await panel.getByText("4 of 4 registered businesses.",{exact:false}).waitFor();
 await panel.getByText("reconcile failures",{exact:true}).waitFor();
 const select=panel.getByRole("combobox");
 await select.selectOption("GROUP_2");
 await panel.getByRole("heading",{name:"Brand B",exact:true}).waitFor();
 assert.equal(await panel.getByRole("heading",{name:"Brand A",exact:true}).count(),0);
 await select.selectOption("UNASSIGNED");
 await panel.getByRole("heading",{name:"Uncontrolled",exact:true}).waitFor();
 await select.selectOption("GROUP_4");
 await panel.getByText("No businesses assigned to this group.").waitFor();
 assert.equal((await context.request.get(origin+"/api/enterprise")).status(),200);
 await context.clearCookies();
 for(const user of ["otherowner","member","inactive"]){
 await context.addCookies([{name:"fixture",value:user,url:origin}]);
 assert.equal((await context.request.get(origin+"/api/enterprise")).status(),403);
 await page.goto(origin+"/enterprise");
 assert.equal(new URL(page.url()).pathname,"/login");
 assert.equal(await panel.count(),0);
 await context.clearCookies();
 }
 await context.close();
 console.log("PASS: Genesis master directory, group filters, unassigned, workflow attention and denied identities at "+width+"px");
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
