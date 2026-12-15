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
    await checkDefaultLanding(browser, "owner", "/login");
    await checkDefaultLanding(browser, "owner", "/login?from=https%3A%2F%2Fexample.test");
    await checkDefaultLanding(browser, "member", "/enterprise");
    console.log("PASS: ordinary login, unknown destination and non-owner routing");
    for (const width of [390, 1280]) await checkPortfolio(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
