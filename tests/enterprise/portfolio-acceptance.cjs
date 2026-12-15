const { chromium } = require("playwright");
const assert = require("node:assert/strict");

// Next.js uses localhost for the login origin in the local production build.
const origin = "http://localhost:" + (process.argv[2] || 3493);

async function checkDefaultLanding(browser, user, path) {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  // Both the owner and the fixture's brand manager normally land on Admin.
  // Intercept only that page because its unrelated tables are outside this fixture.
  await page.route(origin + "/admin**", route => route.fulfill({
    contentType: "text/html", body: "<main>Admin landing</main>"
  }));
  await page.goto(origin + path);
  await page.getByLabel("Email", { exact: true }).fill(user + "@example.test");
  await page.getByLabel("Password", { exact: true }).fill("fixture-demo");
  const landing = page.waitForRequest(req => new URL(req.url()).pathname === "/admin");
  await page.getByRole("button", { name: /Sign In/ }).click();
  await landing;
  await page.close();
}

async function checkPortfolio(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  context.setDefaultTimeout(12000);
  const login = await context.newPage();
  await login.goto(origin + "/enterprise");
  assert.equal(new URL(login.url()).pathname, "/login");
  await login.getByLabel("Email", { exact: true }).fill("owner@example.test");
  await login.getByLabel("Password", { exact: true }).fill("fixture-demo");
  const response = login.waitForResponse(origin + "/api/auth/sign-in/email");
  await login.getByRole("button", { name: /Sign In/ }).click();
  assert.equal((await response).status(), 200);
  await login.waitForURL(origin + "/enterprise");
  await login.getByText("Payment comparison", { exact: true }).waitFor();

  const page = await context.newPage();
  await page.goto(origin + "/enterprise");
  const selector = page.getByRole("combobox");
  await selector.waitFor();
  const ids = await selector.locator("option").evaluateAll(options => options.map(o => o.value));
  assert.deepEqual(ids, ["a", "demo1", "demo2", "demo3", "demo4", "demo5"]);
  const comparison = page.getByText("Payment comparison", { exact: true });
  const reply = page.getByText(/includes any closed/);
  await comparison.waitFor();
  await page.getByText("Verify business reports", { exact: true }).click();
  const run = page.getByRole("button", {name: "Check all 6 businesses"});
  const posts = [];
  page.on("request", req => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/enterprise")
      posts.push([new URL(req.url()).searchParams.get("brand"), req.postDataJSON().action]);
  });
  await run.click();
  await page.getByText("6 of 6 passed", {exact:true}).waitFor({timeout:45000});
  assert.deepEqual(posts, ids.map(id => [id, "ASK"]));
  assert.equal(await reply.count(), 0);
  assert.equal(await selector.inputValue(), ids[0]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (width === 1280) {
    // A response from the wrong business must fail even if the counts coincide.
    const target = origin + "/api/enterprise?brand=demo2";
    await page.route(target, async route => {
      if (route.request().method() === "GET") return route.continue();
      await route.fulfill({json: {brandId:"demo3",topic:"pipeline",text:"0 non-archived opportunities."}});
    });
    await run.click();
    await page.getByText("5 of 6 passed", {exact:true}).waitFor({timeout:45000});
    await page.getByText("Unexpected answer", {exact:true}).waitFor();
    await page.unroute(target);
    assert.ok(posts.every(([,action]) => action === "ASK"));
  }
  console.log("PASS: " + width + "px read-only business check");
  const consent = page.getByRole("checkbox", {name:/OpenAI/});
  assert.equal(await consent.isChecked(), false);
  await consent.check();
  await page.getByRole("textbox", {name:"Question", exact:true}).fill("Where should I focus?");
  await page.getByRole("button", { name: "Ask" }).click();
  await page.getByText("Topic interpreted by OpenAI").waitFor();
  await page.getByText(/invoices need a closer look/).waitFor();
  assert.equal(await consent.isChecked(), false);
  await consent.check();
  await page.getByRole("textbox", {name:"Question", exact:true}).fill("Give me an overview");
  await page.getByRole("button", { name: "Ask" }).click();
  await page.getByText(/Model unavailable/).waitFor();
  assert.equal(await consent.isChecked(), false);
  await page.reload();
  await comparison.waitFor();
  for (const id of ids) {
    await selector.selectOption(id);
    await comparison.waitFor();
    assert.equal(await page.getByRole("button", { name: "Start review" }).count(), 3);
    assert.equal(await reply.count(), 0);
    await page.getByRole("textbox", {name:"Question", exact:true}).fill("What is the pipeline?");
    await page.getByRole("button", { name: "Ask" }).click();
    await reply.waitFor();
  }
  await page.reload();
  await comparison.waitFor();
  await context.clearCookies();
  await page.reload();
  assert.equal(new URL(page.url()).pathname, "/login");
  await context.close();
  console.log("PASS: " + width + "px owner login, six reports, review controls, Q&A isolation, reload and session loss");
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    await checkDefaultLanding(browser, "owner", "/login");
    await checkDefaultLanding(browser, "owner", "/login?from=https%3A%2F%2Fexample.test");
    await checkDefaultLanding(browser, "member", "/enterprise");
    console.log("PASS: ordinary login, unknown destination and non-owner routing");
    for (const width of [390, 1280]) await checkPortfolio(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
