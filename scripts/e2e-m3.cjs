// Browser test: starter gallery (Blank + designed starters), dashboard (favorites/search/live), Ghost settings. Fresh server.
const { chromium } = require("playwright"); const http = require("node:http");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const seen = [];
  const ghost = http.createServer(async (req, res) => {
    const ch = []; for await (const c of req) ch.push(c); seen.push({ m: req.method, u: req.url, body: Buffer.concat(ch).toString("latin1") }); res.setHeader("content-type", "application/json");
    if (req.method === "GET" && req.url.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "casper", active: true }] }));
    if (req.method === "GET" && req.url.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "Old Title" }, { key: "description", value: "Old desc" }] }));
    res.end("{}");
  });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/status of 409/.test(m.text()) && errs.push(m.text()));
  await autoAccept(p);
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', ghostUrl);
  await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");

  // gallery
  await p.click("button:has-text('New theme')"); await p.waitForSelector(".tpl");
  const names = await p.locator(".tpl b").allInnerTexts();
  assert(names[0] === "Blank" && names.length >= 7, "gallery lists Blank first and the designed starters: " + names.join(", "));
  assert((await p.locator(".tpl.on b").innerText()) === "Simple site", "a sensible starter is preselected");
  await p.locator(".tpl", { hasText: "Product landing" }).locator("iframe").waitFor();
  const thumb = p.frameLocator('iframe[title="Product landing preview"]'); await thumb.locator("text=The faster way to run your business").waitFor();
  assert(true, "thumbnails render the real starter output");
  await p.screenshot({ path: "gallery.png" });
  await p.locator(".tpl", { hasText: "Product landing" }).click();
  await p.fill('input[placeholder="Theme name"]', "My Product"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" });
  assert((await p.locator(".modal button:is(.primary,.ui-btn--primary)").innerText()).includes("Product landing"), "create button names the chosen starter");
  await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title", { hasText: "The faster way" }).waitFor(); assert(true, "creating from a starter opens it in the editor");
  assert((await p.locator(".sections").nth(1).locator("> li:not(.layers-wrap)").count()) > 5, "starter arrives with many editable sections");
  // edit inline on a starter, as a real user would
  await fr.locator(".gb-hero-title").dblclick(); await fr.locator(".gb-hero-title").evaluate((el) => { el.textContent = ""; }); await p.keyboard.type("Our own headline"); await p.keyboard.press("Enter");
  await fr.locator(".gb-hero-title", { hasText: "Our own headline" }).waitFor();
  await fr.locator(".gb-hero-title[contenteditable]").waitFor({ state: "detached" }); // the editor saved and reloaded the preview (the typed text alone appears instantly)
  await fr.locator(".gb-hero-title", { hasText: "Our own headline" }).waitFor(); assert(true, "starter content is editable in place");
  const bg = await fr.locator("body").evaluate((el) => getComputedStyle(el.ownerDocument.documentElement).getPropertyValue("--gb-brand").trim()); assert(bg === "#4f46e5", "starter's own brand colour is applied");

  // Blank
  await p.click("button:has-text('← Themes')"); await p.click("button:has-text('New theme')");
  await p.locator(".tpl", { hasText: "Blank" }).click(); await p.fill('input[placeholder="Theme name"]', "From Scratch"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  await p.waitForSelector('iframe[title="Preview"]'); await p.waitForTimeout(500);
  assert((await p.locator(".sections").nth(1).locator("> li:not(.layers-wrap):not(.muted)").count()) === 0 && (await p.locator("text=Empty page.").count()) === 1, "Blank home page starts with no sections");
  await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Hero')"); await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor(); assert(true, "can build up from Blank by adding sections");
  await p.click("button:has-text('Validate')"); await p.waitForSelector(".ui-banner"); assert((await p.locator(".ui-banner").innerText()).includes("Passes Ghost"), "Blank theme passes the Ghost validator");

  // Ghost settings dialog
  await p.click("button:has-text('← Themes')"); await p.locator("button:is(.link,.ui-btn--link)", { hasText: "My Product" }).click(); await p.waitForSelector('iframe[title="Preview"]');
  await p.click("button:has-text('Ghost settings')"); await p.waitForSelector("input[value='Old Title']");
  await p.locator("label:has-text('Site title') input").fill("Brand New Title"); await p.click(".card.wide >> button:has-text('Save (1)')"); await p.waitForSelector("text=Saved 1 setting(s) to Ghost");
  const put = seen.filter((r) => r.m === "PUT" && r.u.includes("/settings/")).pop(); assert(put.body.includes("Brand New Title") && !put.body.includes("description"), "only the changed Ghost setting was sent");

  // dashboard: favorite, search, live badge
  await p.click("button:has-text('← Themes')"); await p.waitForSelector("button.heart");
  await p.locator("li", { hasText: "From Scratch" }).locator("button.heart").click(); await p.waitForTimeout(300);
  const order = async () => { await p.waitForTimeout(250); return p.locator(".page .card").first().locator("li button:is(.link,.ui-btn--link)").allInnerTexts(); };
  assert((await order())[0] === "From Scratch", "favorited theme floats to the top");
  await p.fill('input[aria-label="Search themes"]', "prod"); assert(JSON.stringify(await order()) === JSON.stringify(["My Product"]), "search filters the list"); await p.fill('input[aria-label="Search themes"]', "");
  await p.evaluate(async () => { const t = (await (await fetch("/api/themes")).json()).find((x) => x.name === "My Product"); await fetch(`/api/themes/${t.id}/deploy`, { method: "POST", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ confirmReplace: true }) }); });
  await p.reload(); await p.waitForSelector("text=live on Mock"); assert((await p.locator("li.themerow", { hasText: "My Product" }).innerText()).includes("live on Mock"), "dashboard shows which theme is live and where");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); ghost.close(); console.log("E2E-M3 PASS");
})().catch((e) => { console.error("E2E-M3 FAIL", e.message); process.exit(1); });
