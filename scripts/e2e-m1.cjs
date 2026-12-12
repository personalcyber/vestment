// Browser test for M1 editor features. Run against a FRESH server: node scripts/e2e-m1.cjs [baseUrl]
const { chromium } = require("playwright");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1400, height: 850 } });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "M1"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();

  // 1. inline edit: double-click the hero title, type, Enter -> persisted
  await fr.locator(".gb-hero-title").dblclick();
  await fr.locator(".gb-hero-title").evaluate((el) => { el.textContent = ""; });
  await p.keyboard.type("Typed on the page"); await p.keyboard.press("Enter");
  await fr.locator(".gb-hero-title", { hasText: "Typed on the page" }).waitFor();
  const saved = await p.evaluate(async () => (await (await fetch("/api/themes")).json())[0].id).then((id) => p.evaluate(async (i) => (await (await fetch(`/api/themes/${i}`)).json()).theme.pages.home[0].settings.title, id));
  assert(saved === "Typed on the page", "inline edit persisted to storage");
  // Escape cancels
  await fr.locator(".gb-hero-title").dblclick(); await p.keyboard.type("XXX"); await p.keyboard.press("Escape");
  await fr.locator(".gb-hero-title", { hasText: "Typed on the page" }).waitFor(); assert(true, "Escape cancels inline edit");

  // 2. select via preview, then keyboard: copy, paste, duplicate, delete
  const count = () => p.locator(".sections").nth(1).locator("> li:not(.layers-wrap)").count();
  const n0 = await count();
  await fr.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } });
  await p.keyboard.press("Control+c"); await p.keyboard.press("Control+v"); await p.waitForTimeout(600);
  assert((await count()) === n0 + 1, "Ctrl+C / Ctrl+V pastes a section");
  await p.keyboard.press("Control+d"); await p.waitForTimeout(600); assert((await count()) === n0 + 2, "Ctrl+D duplicates");
  await p.keyboard.press("Delete"); await p.waitForTimeout(600); assert((await count()) === n0 + 1, "Delete removes selected section");
  await p.keyboard.press("Control+z"); await p.waitForTimeout(600); assert((await count()) === n0 + 2, "Ctrl+Z undoes the delete");

  // 3. shortcuts sheet
  await p.keyboard.press("?"); await p.waitForSelector("text=Keyboard shortcuts"); await p.keyboard.press("Escape");
  assert((await p.locator("text=Keyboard shortcuts").count()) === 0, "? opens and Esc closes shortcut sheet");

  // 4. drag-reorder: move last section to the top of the list
  const items = p.locator(".sections").nth(1).locator("> li:not(.layers-wrap)");
  const label = (loc) => loc.locator("span").nth(1).innerText();
  const first = await label(items.first()); const last = await label(items.last());
  await items.last().dragTo(items.first()); await p.waitForTimeout(700);
  const first2 = await label(items.first());
  assert(first2 === last && first2 !== first, `drag-reorder moved "${last}" above "${first}"`);

  // 5. Wardrobe: save the selected section, then insert it again from the Add menu
  await items.first().click();
  await p.click("button:has-text('Save to Wardrobe')"); await answer(p, "Reusable one"); await p.waitForTimeout(500);
  const n1 = await count();
  await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Reusable one')"); await p.waitForTimeout(600);
  assert((await count()) === n1 + 1, "section saved to Wardrobe can be inserted from the Add menu");

  // 6. version history: save a version, change something, restore
  await p.click("button:has-text('History')"); await p.click("button:has-text('Save a version now')"); await answer(p, "before-delete"); await p.waitForSelector("text=before-delete");
  await p.keyboard.press("Escape"); await p.locator(".modal").click({ position: { x: 5, y: 5 } }).catch(() => {});
  const n2 = await count();
  await items.first().click(); await p.keyboard.press("Delete"); await p.waitForTimeout(600); assert((await count()) === n2 - 1, "deleted a section after the snapshot");
  await p.click("button:has-text('History')"); await p.locator("li", { hasText: "before-delete" }).locator("button:has-text('Restore')").click(); await answer(p); await p.waitForTimeout(700);
  assert((await count()) === n2, "restoring the version brings the section back");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); console.log("E2E-M1 PASS");
})().catch((e) => { console.error("E2E-M1 FAIL", e.message); process.exit(1); });
