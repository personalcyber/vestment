// Browser test: context menu, light/dark preview, item editor, layers. Run against a FRESH server.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "M1b"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  const count = () => p.locator(".sections").nth(1).locator("> li:not(.layers-wrap)").count();

  // right-click in preview -> Duplicate
  const n0 = await count();
  await fr.locator(".gb-s-cta").first().click({ button: "right" });
  await p.waitForSelector(".ctx"); await p.click(".ctx >> text=Duplicate"); await p.waitForTimeout(600);
  assert((await count()) === n0 + 1, "right-click menu in the preview duplicates a section");
  // right-click on sidebar row -> Delete
  await p.locator(".sections").nth(1).locator("> li", { hasText: "Call to action" }).first().click({ button: "right" });
  await p.click(".ctx >> text=Delete"); await p.waitForTimeout(600);
  assert((await count()) === n0, "right-click menu in the list deletes a section");

  // dark preview
  const bg = () => fr.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
  const light = await bg(); await p.selectOption('select[title="Preview colour scheme"]', "dark"); await p.waitForTimeout(300);
  const dark = await bg(); assert(light !== dark, `dark preview changes page background (${light} -> ${dark})`);
  await p.reload(); await fr.locator(".gb-hero-title").waitFor(); await p.selectOption('select[title="Preview colour scheme"]', "light");

  // item editor on Feature grid
  await p.locator(".sections").nth(1).locator("li", { hasText: "Feature grid" }).click();
  await p.waitForSelector(".arr");
  const cards = () => fr.locator(".gb-s-features .gb-card").count();
  const c0 = await cards();
  await p.click("button:has-text('+ Add item')"); await p.waitForTimeout(600);
  assert((await cards()) === c0 + 1, "Add item adds a card in the preview");
  const last = p.locator(".arr-item").last(); await last.locator("summary").click();
  await last.locator("label:has-text('Title') input").fill("Brand new card"); await last.locator("label:has-text('Title') input").blur();
  await fr.locator(".gb-card h3", { hasText: "Brand new card" }).waitFor(); assert(true, "editing an item's field updates the preview");
  assert((await p.locator(".layers li").count()) === c0 + 1, "Layers lists each card under the section");
  await p.locator(".layers li").last().hover(); await p.locator(".layers li").last().locator("button[title=Remove]").click(); await p.waitForTimeout(600);
  assert((await cards()) === c0, "Layers remove deletes the card");

  // pricing: nested list (features) is an editable lines field, plan badge
  await p.locator(".sections").nth(1).locator("li", { hasText: "Pricing" }).count(); // may not exist on home; add it
  await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Pricing plans')"); await fr.locator(".gb-plan").first().waitFor();
  await p.locator(".arr-item summary").first().click();
  assert((await p.locator(".arr-item textarea").count()) > 0, "plan features render as a one-per-line list editor");
  assert((await p.locator("textarea:has-text('{')").count()) === 0, "no raw JSON editor for plans");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); console.log("E2E-M1B PASS");
})().catch((e) => { console.error("E2E-M1B FAIL", e.message); process.exit(1); });
