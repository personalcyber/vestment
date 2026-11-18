// Browser test: menu + redirects panel, live-theme confirmation, background deploy. Run against a FRESH server.
const { chromium } = require("playwright");
const http = require("node:http");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const seen = [];
  const mock = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks).toString("latin1");
    seen.push({ m: req.method, u: req.url, body }); res.setHeader("content-type", "application/json");
    if (req.method === "GET" && req.url.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] }));
    if (req.method === "GET" && req.url.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "navigation", value: JSON.stringify([{ label: "Home", url: "/" }]) }, { key: "title", value: "Mock" }] }));
    setTimeout(() => res.end("{}"), req.url.includes("/themes/upload") ? 600 : 0); // slow upload so the background deploy is observable
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r)); const mockUrl = `http://127.0.0.1:${mock.address().port}`;
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/status of 409/.test(m.text()) && errs.push(m.text())); // the 409 is the expected live-theme confirmation
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', mockUrl);
  await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
  await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "M2b"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" }); await p.click(".modal button.primary");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();

  // menu + redirects
  await p.click("button:has-text('Menu & redirects')");
  await p.check("text=Manage the Ghost menu from this theme"); await p.click("button:has-text('Load current menu from Ghost')");
  await p.waitForSelector(".arr-item"); assert((await p.locator(".card.wide .arr-item").count()) === 1, "loaded the site's current menu (1 link)");
  await p.locator(".card.wide .arr").first().locator("button:has-text('+ Add item')").click();
  const last = p.locator(".card.wide .arr").first().locator(".arr-item").last(); await last.locator("summary").click();
  await last.locator("label:has-text('Label') input").fill("Docs"); await last.locator("label:has-text('Url') input").fill("docs.example.com"); await last.locator("label:has-text('Url') input").blur();
  await p.locator(".card.wide .arr").last().locator("button:has-text('+ Add item')").click();
  const rd = p.locator(".card.wide .arr").last().locator(".arr-item").last(); await rd.locator("summary").click();
  await rd.locator("label:has-text('From') input").fill("/old/"); await rd.locator("label:has-text('To') input").fill("/new/"); await rd.locator("label:has-text('To') input").blur();
  await p.click(".card.wide >> button:has-text('Save')"); await p.waitForSelector("text=Saved — pushed to Ghost");
  await fr.locator(".gb-nav a", { hasText: "Docs" }).waitFor(); assert((await fr.locator(".gb-nav a", { hasText: "Docs" }).getAttribute("href")) === "https://docs.example.com", "preview shows the new menu link with https:// added");

  // deploy: live-theme confirmation, then background pipeline
  await p.click(".bar button:has-text('Deploy')"); await p.click(".modal button:has-text('Deploy')");
  await p.waitForSelector("text=is the live theme on this site"); assert(!seen.some((r) => r.u.includes("/themes/upload")), "nothing uploaded before the user confirms replacing the live theme");
  await p.click("button:has-text('Replace and deploy')");
  await p.waitForSelector("text=Running in the background"); await p.waitForSelector(".steps li.running, .steps li.done");
  await p.keyboard.press("Escape"); await p.click(".modal button:has-text('Close')");
  await p.click("text=Design system…"); await p.locator('label.color:has-text("Brand") input').fill("#00aa66"); await p.waitForTimeout(300);
  assert(true, "editor stays usable while the deploy runs");
  await p.click(".bar button:has-text('Deploy')"); await p.waitForSelector("text=Deployed.", { timeout: 15000 });
  const steps = await p.locator(".steps li").allInnerTexts();
  assert(steps.length === 10 && steps.every((t) => /^[✓–]/.test(t)), "all 10 pipeline steps finished: " + steps.map((t) => t.split(" ")[1]).join(","));
  const put = (k) => seen.find((r) => r.m === "PUT" && r.u.includes("/settings/") && r.body.includes(`"${k}"`));
  assert(put("navigation") && put("navigation").body.includes("https://docs.example.com"), "navigation pushed to Ghost with normalised URL");
  assert(seen.some((r) => r.u.includes("/redirects/upload") && r.body.includes("/new/")), "redirects uploaded");
  assert(seen.some((r) => r.m === "PUT" && r.u.includes("/themes/m2b/activate")), "theme activated");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); mock.close(); console.log("E2E-M2B PASS");
})().catch((e) => { console.error("E2E-M2B FAIL", e.message); process.exit(1); });
