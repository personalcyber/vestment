// Browser test: translatable words + RTL toggle in the real editor preview. Run against a FRESH server.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Words"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector('iframe[title="Preview"]');
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-header a.gb-btn").first().waitFor({ state: "attached" });
  assert(((await fr.locator(".gb-header a.gb-btn").first().textContent()).trim()) === "Subscribe", "starts with the default wording");
  await p.click("button:has-text('Words')"); await p.waitForSelector(".strs label");
  assert((await p.locator(".strs label").count()) >= 10, "every visitor-facing string is listed");
  await p.locator('.strs label:has(span:text-is("Subscribe")) input').fill("Suscribirse"); await p.locator('.strs label:has(span:text-is("Search")) input').fill("Buscar");
  assert((await p.locator("button:has-text('Save (2)')").count()) === 1, "the save button counts the changes");
  await p.click("button:has-text('Save (2)')"); await p.waitForSelector("text=Words updated");
  await fr.locator(".gb-header a.gb-btn", { hasText: "Suscribirse" }).first().waitFor({ state: "attached" }); assert((await fr.locator('.gb-actions [data-ghost-search]').getAttribute("aria-label")) === "Buscar", "the preview shows the new words, including accessibility labels");
  // reset one by clearing it
  await p.click("button:has-text('Words')"); await p.locator('.strs label:has(span:text-is("Subscribe")) input').fill(""); await p.click("button:has-text('Save (1)')"); await p.waitForSelector("text=Words updated");
  await fr.locator(".gb-header a.gb-btn", { hasText: "Subscribe" }).first().waitFor({ state: "attached" }); assert(true, "clearing a word restores the default");
  assert((await fr.locator("html").getAttribute("dir")) === "ltr", "left-to-right by default");
  await p.click("text=Design system…"); await p.click("summary:has-text('Dark mode & direction')"); await p.click("label.check:has-text('Right-to-left')");
  await p.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview"]'); const d = f && f.contentDocument; return !!(d && d.documentElement && d.documentElement.getAttribute("dir") === "rtl"); }); // the iframe's document is briefly null while it reloads assert(true, "the Right-to-left switch flips the document direction");
  const nav = await fr.locator(".gb-header-inner").evaluate((e) => { const brand = e.querySelector(".gb-brand").getBoundingClientRect().left, act = (e.querySelector(".gb-actions").offsetParent ? e.querySelector(".gb-actions") : e.querySelector(".gb-menu-btn")).getBoundingClientRect().left; return brand > act; });
  assert(nav, "in RTL the logo sits on the right and the actions on the left");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); console.log("E2E-M9 PASS");
})().catch((e) => { console.error("E2E-M9 FAIL", e.message); process.exit(1); });
