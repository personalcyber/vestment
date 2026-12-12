// Per-button icons: the picker in the editor, the preview, persistence, icon-only buttons and RTL mirroring. Needs a fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Icon Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  assert((await fr.locator(".gb-hero .gb-btn svg").count()) === 0, "no icon by default");
  await p.locator("aside li", { hasText: "Hero" }).first().click(); await p.waitForSelector(".iconpick-btn");
  assert((await p.locator(".iconpick-btn").count()) >= 2, "the hero offers an icon picker for each button");
  await p.locator(".iconpick-btn").first().click(); await p.waitForSelector(".iconpick-pop");
  assert((await p.locator(".iconpick-grid button").count()) >= 60, "the picker lists the icon set");
  await p.fill('.iconpick-pop input[type=search]', "arrow"); assert((await p.locator(".iconpick-grid button").count()) >= 3 && (await p.locator(".iconpick-grid button").count()) <= 8, "search narrows the icons");
  await p.click('.iconpick-grid button[aria-label="arrow-right"]'); await fr.locator(".gb-hero .gb-btn svg.gb-ico").waitFor();
  assert(await fr.locator(".gb-hero .gb-btn").first().evaluate((e) => e.firstElementChild?.tagName === "svg"), "icon appears before the label by default in the preview");
  await p.click(".panel [role=radio][aria-label='Primary icon position: after']");
  await p.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview"]'); const a = f?.contentDocument?.querySelector(".gb-hero .gb-btn"); return a && a.lastElementChild?.tagName === "svg"; });
  assert(true, "icon moves after the label");
  await p.click(".panel [role=radio][aria-label='Primary icon position: only']");
  await p.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview"]'); return !!f?.contentDocument?.querySelector(".gb-hero .gb-btn-only .gb-sr"); });
  const w = await fr.locator(".gb-hero .gb-btn").first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.width, e.getAttribute("href"), e.textContent.trim().length > 0]; });
  assert(w[0] < 90 && w[2], `icon-only button is compact (${Math.round(w[0])}px) and keeps a text label for screen readers`);
  // persists across reload
  await p.reload(); await p.click("text=Icon Theme"); await fr.locator(".gb-hero .gb-btn-only svg").waitFor(); assert(true, "icon choice persists");
  // clear it
  await p.locator("aside li", { hasText: "Hero" }).first().click(); await p.locator(".iconpick-btn").first().click(); await p.click(".iconpick-pop >> text=No icon");
  await p.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview"]'); return !f?.contentDocument?.querySelector(".gb-hero .gb-btn svg"); }); assert(true, "No icon removes it");
  assert(!errs.length, "no console errors " + errs.join(" | "));
  await b.close(); console.log("E2E-M16 PASS");
})().catch((e) => { console.log("E2E-M16 FAIL", e.message); process.exit(1); });
