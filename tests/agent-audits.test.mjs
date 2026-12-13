import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Next supplies the server-only marker and resolves extensionless TS imports.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return next("data:text/javascript,export {}");
    return next(specifier === "./site-specialists" ? "./site-specialists.ts" : specifier, context);
  }
});
const { auditPublicSite } = await import("../lib/agent-audits.ts");
const { agentDefinitions } = await import("../lib/agent-registry.ts");

const domain = "https://example.org/";
function documentResponse(body, status = 200) {
  return new Response(body, {status, headers:{
    "content-type":"text/html", "strict-transport-security":"max-age=31536000",
    "content-security-policy":"default-src 'self'", "x-content-type-options":"nosniff"
  }});
}
const status = (report, check) => report.findings.find(f=>f.check===check)?.status;

test("one read covers all eight specialists with director review", async t=>{
  const fetch = t.mock.method(globalThis,"fetch",()=>documentResponse(`
    <meta content="width=device-width" name="viewport">
    <script>const sample="lorem ipsum"</script>
    <a href="#book">Book</a><form id="book"><input required></form>
    <img src="hero.jpg" width="20" height="20" alt="">
  `));
  const report=await auditPublicSite(domain);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal(report.review.complete,true);
  assert.deepEqual(new Set([...report.review.specialists,"web-director"]),
    new Set(agentDefinitions.filter(a=>a.status==="ready").map(a=>a.id)));
  for(const f of report.findings) {
    if(["conversion","visual-ux-qa","content-steward","security-reviewer"].includes(f.agentId))
      assert.equal(f.status,"PASS",f.check);
  }
});

test("flags evidence and puts failures before warnings",async t=>{
  t.mock.method(globalThis,"fetch",()=>documentResponse(`
    <meta name="viewport" content="width=device-width,user-scalable=no">
    <img><p>Lorem ipsum</p><a href="#missing">Missing</a>
    <form>${"<input required>".repeat(6)}<button formaction="http://example.org/">Go</button></form>
  `));
  const report=await auditPublicSite(domain);
  for(const check of ["Mobile layout","Layout stability","Placeholder copy","Local references","Form friction"])
    assert.equal(status(report,check),"WARN",check);
  assert.equal(status(report,"Form transport"),"FAIL");
  assert.ok(report.review.priority.includes("Form transport"));
  assert.equal(report.review.priority.length,3);
});

test("uses final transport and only inspects configured page redirects",async t=>{
  const response=documentResponse("<main>Welcome</main>");
  Object.defineProperty(response,"url",{value:"http://example.org/"});
  t.mock.method(globalThis,"fetch",()=>response);
  const report=await auditPublicSite(domain);
  assert.equal(status(report,"Transport security"),"FAIL");
  assert.equal(status(report,"Contact and purchase paths"),"WARN");
});

test("missing or partial evidence never produces a complete review",async t=>{
  const responses=[new Response("plain"),documentResponse("",200),documentResponse("Error",404),
    documentResponse("a".repeat(2000001)),new Response(null,{status:302,headers:{location:"http://localhost/"}})];
  const fetch=t.mock.method(globalThis,"fetch",()=>responses.shift());
  for(let i=0;i<5;i++){
    const report=await auditPublicSite(domain);
    assert.equal(report.review.complete,false);
    assert.ok(report.review.failures>0);
    assert.ok(!report.review.specialists.includes("conversion"));
  }
  assert.equal(fetch.mock.callCount(),5);
});

test("accessibility counts document elements and ignores embedded markup",async t=>{
  const embedded = '<script>const s="<h1>Payment</h1><img><main></main>"</script><template><h1>Draft</h1></template>';
  const pages = [embedded,embedded+'<header></header><main><h1>Real</h1><img alt=""></main>'];
  t.mock.method(globalThis,"fetch",()=>documentResponse(pages.shift()));
  const empty = await auditPublicSite(domain);
  assert.equal(status(empty,"Primary heading"),"FAIL");
  assert.equal(status(empty,"Semantic landmarks"),"FAIL");
  const visible = await auditPublicSite(domain);
  for(const check of ["Primary heading","Semantic landmarks","Image alternatives"])
    assert.equal(status(visible,check),"PASS",check);
});

test("recognizes project paths and labels while excluding unusable links",async t=>{
  t.mock.method(globalThis,"fetch",()=>documentResponse(`
    <a href="/start-a-project">Go</a><a href="/get"><span>Start</span> a Project</a>
    <a href="/form" aria-label="Book now"></a><a href="#missing">Book</a>
    <a href="">Contact</a><a href="/about">About</a><a href="javascript:void(0)">Book</a>
  `));
  const report=await auditPublicSite(domain);
  const paths=report.findings.find(f=>f.check==="Contact and purchase paths");
  assert.equal(paths.status,"PASS");
  assert.match(paths.detail,/^3 candidate/);
});

test("redirects stay on the configured HTTPS brand", async t=>{
  const targets=["https://www.example.org/","https://elsewhere.example/","http://example.org/"];
  const fetch=t.mock.method(globalThis,"fetch",url=>url.hostname==="www.example.org"
    ?documentResponse("<main>Example</main>")
    :new Response(null,{status:302,headers:{location:targets.shift()}}));
  for(const expected of [true,false,false]) assert.equal((await auditPublicSite(domain)).review.complete,expected);
  assert.equal(fetch.mock.callCount(),4);
});
