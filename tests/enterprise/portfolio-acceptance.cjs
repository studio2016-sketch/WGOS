const { chromium } = require("playwright");
const assert = require("node:assert/strict");

// Next.js uses localhost for the login origin in the local production build.
const origin = "http://localhost:" + (process.argv[2] || 3493);

async function checkPortfolio(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  context.setDefaultTimeout(12000);
  const login = await context.newPage();
  // The fixture models enterprise reporting only. Skip the unrelated admin landing page.
  await login.route(origin + "/admin**", route => route.fulfill({
    contentType: "text/html", body: "<main>Fixture landing page</main>"
  }));
  await login.goto(origin + "/enterprise");
  assert.equal(new URL(login.url()).pathname, "/login");
  await login.getByLabel("Email", { exact: true }).fill("owner@example.test");
  await login.getByLabel("Password", { exact: true }).fill("fixture-demo");
  const response = login.waitForResponse(origin + "/api/auth/sign-in/email");
  await login.getByRole("button", { name: /Sign In/ }).click();
  assert.equal((await response).status(), 200);
  const identity = await login.request.get(origin + "/api/me");
  assert.equal((await identity.json()).user.role, "OWNER");

  const page = await context.newPage();
  await page.goto(origin + "/enterprise");
  const selector = page.getByRole("combobox");
  await selector.waitFor();
  const ids = await selector.locator("option").evaluateAll(options => options.map(o => o.value));
  assert.deepEqual(ids, ["a", "demo1", "demo2", "demo3", "demo4", "demo5"]);
  const comparison = page.getByText("Payment comparison", { exact: true });
  const reply = page.getByText(/includes any closed/);
  for (const id of ids) {
    await selector.selectOption(id);
    await comparison.waitFor();
    assert.equal(await page.getByRole("button", { name: "Start review" }).count(), 3);
    assert.equal(await reply.count(), 0);
    await page.getByLabel("Question").fill("What is the pipeline?");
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
    for (const width of [390, 1280]) await checkPortfolio(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
