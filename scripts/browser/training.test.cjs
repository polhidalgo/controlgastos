// Run against the production build with a fresh local SQL database and real IndexedDB.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { setTimeout: sleep } = require("node:timers/promises");
const { chromium } = require("playwright");
const { localDatabase } = require("../local-db.cjs");

async function eventually(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await sleep(100);
  }
  assert.fail("Timed out waiting for " + check.toString());
}

test("mobile session, offline queue, two devices, review preview and scheduled opt-out", { timeout: 90000 }, async (t) => {
  Object.assign(process.env, {
    NODE_ENV: "production",
    APP_PASSCODE: "fake-browser-check",
    GROQ_API_KEY: "test",
    WEEKLY_REVIEW_ENABLED: "true",
  });
  let sent = 0;
  const db = await localDatabase(t, async () => {
    sent++;
    const content = [
      "Summary",
      "Compliance",
      "Strength & weightlifting",
      "Jumps & power",
      "Conditioning & mat load",
      "Readiness & fatigue",
      "Your notes",
      "Next week",
    ]
      .map((x) => "## " + x + "\nTest response")
      .join("\n");
    return Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] });
  });
  const query = async (sql) => (await db.query(sql)).rows[0];
  await db.exec("UPDATE programs SET start_date='2020-01-06'");
  const next = require("next");
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = "http://localhost:" + port;
  const app = next({ dev: false, hostname: "127.0.0.1", port });
  let browser;
  t.after(async () => {
    await browser?.close();
    server.closeAllConnections();
    server.close();
    await app.close();
  });
  await app.prepare();
  server.on("request", app.getRequestHandler());
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  const viewport = { width: 375, height: 820 };
  const ctx = await browser.newContext({ viewport, timezoneId: "Australia/Brisbane" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(base + "/");
  await page.locator("input[name=passcode]").fill(process.env.APP_PASSCODE);
  await page.getByText("Unlock").click();
  await page.waitForURL(base + "/");
  await page.goto(base + "/session/1/A");
  await page.getByText("Red", { exact: true }).first().click();
  const squat = page.getByLabel("Front Squat with Straps, set 1, weight");
  await page
    .getByText(/Log anyway/)
    .first()
    .waitFor();
  assert.equal(await squat.count(), 0);
  await page.getByLabel("Traffic light green").click();
  await squat.waitFor();
  const slot = (p, name) => p.locator("div.px-5.py-4").filter({ hasText: name }).first();
  const done = (s) => s.locator('button[aria-label="Mark set done"]').first().click();
  const box = slot(page, "Box Jump");
  await box.locator("input").first().fill("2");
  await done(box);
  await page
    .getByText(/2\/60 contacts/)
    .first()
    .waitFor();
  const extra = slot(page, "Front Squat with Straps");
  const count = () => extra.locator('button[aria-label^="Mark set"]').count();
  const before = await count();
  await extra.getByText("+ Set", { exact: true }).click();
  await extra.locator('button[aria-label="Mark set done"]').last().click();
  assert.equal(await count(), before + 1);
  await eventually(async () => Number((await query("select count(*) from set_logs where done")).count) === 2);
  await page.goto(base + "/session/1/B");
  await page.getByText("Green", { exact: true }).first().click();
  const trap = (p) => slot(p, "Trap Bar Deadlifts");
  const weight = (p) => p.getByLabel("Trap Bar Deadlifts, set 1, weight");
  const logged = () => query("select weight_kg, rpe from set_logs where exercise_name='Trap Bar Deadlifts'");
  await eventually(async () => !!(await query("select id from sessions where day='B'")));
  await ctx.setOffline(true);
  await weight(page).fill("100");
  await done(trap(page));
  await sleep(700);
  assert.equal(await logged(), undefined);
  await ctx.setOffline(false);
  await eventually(async () => Number((await logged())?.weight_kg) === 100);
  const second = await browser.newContext({ viewport, timezoneId: "Australia/Brisbane" });
  await second.addCookies(await ctx.cookies());
  const other = await second.newPage();
  await other.goto(base + "/session/1/B");
  await weight(other).fill("115");
  await eventually(async () => Number((await logged())?.weight_kg) === 115);
  await page.getByLabel("Trap Bar Deadlifts, set 1, RPE").fill("8");
  const combine = page.getByRole("button", { name: "Combine changes" });
  await combine.waitFor();
  assert.equal((await logged()).rpe, null);
  await page.reload();
  await combine.click();
  await eventually(async () => (await weight(page).inputValue()) === "115");
  await page.getByLabel("Trap Bar Deadlifts, set 1, RPE").fill("8");
  await eventually(async () => Number((await logged()).rpe) === 8);
  assert.equal(Number((await logged()).weight_kg), 115);
  await page.goto(base + "/review");
  await page.getByRole("button", { name: "Week 8", exact: true }).click();
  await page.getByRole("button", { name: "Week 1", exact: true }).click();
  await page.getByRole("button", { name: "Preview data" }).click();
  await page
    .getByText(/Summary v2/)
    .first()
    .waitFor();
  assert.equal(sent, 0);
  await page.getByRole("button", { name: "Send to Groq" }).click();
  await eventually(async () => !!(await query("select week from weekly_reviews where week=1")));
  assert.equal(sent, 1);
  await page.getByText("Test response").first().waitFor();
  await page.getByLabel("Send weekly data").uncheck();
  await page.getByRole("button", { name: "Save schedule" }).click();
  await eventually(async () => !(await query("select scheduled from review_preferences")).scheduled);
});
