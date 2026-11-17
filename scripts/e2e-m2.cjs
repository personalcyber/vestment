// Browser test: page menu, copy/paste style, Motion/Advanced, live Ghost data. Run against a FRESH server.
const { chromium } = require("playwright");
const http = require("node:http");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const mock = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url.includes("/posts/")) return res.end(JSON.stringify({ posts: [{ title: "Real post from the mock", slug: "r", url: "http://x/r/", excerpt: "e", published_at: "2026-10-01T00:00:00Z", html: "<p>body</p>", primary_author: { name: "Ann", slug: "ann", url: "http://x/author/ann/" } }] }));
    if (req.url.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "Mock Publication" }] }));
    res.end(JSON.stringify({ site: { title: "Mock Publication" } }));
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r)); const mockUrl = `http://127.0.0.1:${mock.address().port}`;

  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  // connect a site through the UI, then a theme linked to it
  await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', mockUrl);
  await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')");
  await p.waitForSelector("text=Site connected");
  await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "M2"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" }); await p.click(".modal button.primary");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();

  // page menu shows addresses and navigates
  assert((await p.locator(".pages").first().innerText()).includes("/blog/") && (await p.locator(".pages").first().innerText()).includes("/tag/{slug}/"), "page menu shows each page's address");
  await p.click(".pages button:has-text('Post')"); await fr.locator(".gb-post-header").waitFor(); assert(true, "clicking a page in the menu loads it in the preview");
  await p.click(".pages button:has-text('Home')"); await fr.locator(".gb-hero-title").waitFor();

  // live data
  await p.selectOption('select[title="Preview data"]', "site");
  await fr.locator("text=Real post from the mock").first().waitFor(); assert(true, "live site data shows the real post in the preview");
  assert((await fr.locator(".gb-brand").innerText()).includes("Mock Publication"), "live site title is used in the header");
  await p.selectOption('select[title="Preview data"]', "sample"); await fr.locator("text=Welcome to the new site").first().waitFor();

  // motion + advanced groups; hide on phone
  await fr.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } });
  const groups = await p.locator(".panel > details > summary").allInnerTexts();
  assert(JSON.stringify(groups.slice(0, 5)) === JSON.stringify(["Content", "Style", "Layout", "Motion", "Advanced"]), "settings groups are ordered Content → Style → Layout → Motion → Advanced");
  await p.locator(".panel > details", { hasText: "Advanced" }).locator("summary").click();
  await p.locator(".panel > details", { hasText: "Advanced" }).locator("select").selectOption("phone"); await p.waitForTimeout(600);
  assert(await fr.locator(".gb-s-features").first().isVisible(), "hide-on-phone leaves the section visible on desktop");
  await p.selectOption(".bar select:has(option[value=phone])", "phone"); await p.waitForTimeout(600);
  assert(!(await fr.locator(".gb-s-features").first().isVisible()), "hide-on-phone hides the section in the phone preview");
  await p.selectOption(".bar select:has(option[value=phone])", "desktop"); await p.waitForTimeout(400);

  // copy style from features, paste onto the CTA via the right-click menu
  await p.locator(".panel > details", { hasText: "Layout" }).locator("summary").click();
  await p.locator(".panel > details", { hasText: "Layout" }).locator("label:has-text('Width') select").selectOption("wide"); await p.waitForTimeout(500);
  await p.click("button:has-text('Copy style')");
  await p.locator(".sections").nth(1).locator("> li:not(.layers-wrap)", { hasText: "Call to action" }).click({ button: "right" }); await p.click(".ctx >> text=Paste style"); await p.waitForTimeout(600);
  const w = await p.evaluate(async () => { const id = location.hash.split("/").pop(); const t = (await (await fetch(`/api/themes/${id}`)).json()).theme; const c = t.pages.home.find((s) => s.type === "cta").settings; return [c.width, c.hideOn]; });
  assert(w[0] === "wide" && w[1] === "phone", "paste style copied width and visibility onto another section");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); mock.close(); console.log("E2E-M2 PASS");
})().catch((e) => { console.error("E2E-M2 FAIL", e.message); process.exit(1); });
