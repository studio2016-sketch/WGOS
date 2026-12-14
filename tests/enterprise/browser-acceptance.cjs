const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 const origin="http://127.0.0.1:"+(process.argv[2]||3489);
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   page.setDefaultTimeout(7000);
   await page.goto(origin+"/enterprise");
   assert.equal(new URL(page.url()).pathname,"/login");
   const auth=await page.request.post(origin+"/api/auth/sign-in/email",{data:{email:"owner@example.test",password:"fixture"}});
   assert.equal(auth.status(),200);
   await page.goto(origin+"/enterprise");
   await page.getByText("Payment comparison",{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByLabel("Question").fill("What is the pipeline?");
   await page.getByRole("button",{name:"Ask"}).click();
   await page.getByText(/includes any closed/).waitFor();
   const panel=page.getByText(width===390?"Operations review":"Pipeline review",{exact:true}).first().locator("..");
   await panel.getByText("Start review",{exact:true}).click();
   await panel.getByText("Reject",{exact:true}).click();
   await panel.getByText("Rejected",{exact:true}).waitFor();
   await page.getByRole("combobox").selectOption("empty");
   await page.getByText("No invoices recorded.").waitFor();
   assert.equal(await page.getByText(/includes any closed/).count(),0);
   assert.equal(await page.getByText("Rejected",{exact:true}).count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log("PASS: "+width+"px dashboard, Q&A, decision and business switch");
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
