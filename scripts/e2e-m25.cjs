// Custom page templates in the editor: create, fill, own accent colour, preview, rename, delete, undo. Needs a fresh server on 4747.
const { chromium } = require("playwright");
const { answer } = require("./ui-dialogs.cjs");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Tpl Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  const theme = async () => { const l = await p.evaluate(async () => (await fetch("/api/themes")).json()); return (await p.evaluate(async (id) => (await fetch(`/api/themes/${id}`)).json(), l[0].id)).theme; };
  assert((await p.locator("h3:has-text('Templates')").count()) === 1 && (await p.locator("text=+ New page template").count()) === 1, "the page list has a Templates group with a way to add one");
  await p.click("text=+ New page template"); await answer(p, "Landing page"); await p.waitForSelector(".tplbar");
  let t = await theme(); assert(t.customTemplates["landing-page"]?.name === "Landing page" && t.pages["custom-landing-page"].length === 2, "the template is created with a heading and the page body");
  assert((await p.locator("aside.left li button.on").innerText()).includes("Landing page"), "the new template is selected"); await fr.locator(".gb-section").first().waitFor();
  assert((await p.locator(".tplbar .hint").innerText()).includes("Landing Page") && (await p.locator(".tplbar .hint").innerText()).includes("custom-landing-page.hbs"), "it explains how Ghost will name it and where to choose it");
  await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Hero')"); await fr.locator(".gb-hero-title").waitFor(); t = await theme(); assert(t.pages["custom-landing-page"].some((s) => s.type === "hero"), "sections can be added to the template");
  assert((await p.locator(".add button:has-text('Post feed')").count()) === 0, "blog-only sections are not offered on a page template");
  await p.evaluate(() => { const i = document.querySelector(".tplbar input[type=color]"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "#b91c1c"); i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.waitForFunction(() => document.querySelector('iframe[title="Preview"]').contentDocument?.documentElement?.innerHTML?.includes("--gb-brand:#b91c1c")); assert((await fr.locator(".gb-hero .gb-btn").first().evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgb(185, 28, 28)", "its own accent colour recolours the buttons on that template");
  await p.locator("aside.left li button", { hasText: "Home" }).first().click(); await fr.locator(".gb-hero-title").waitFor(); assert((await fr.locator(".gb-hero .gb-btn").first().evaluate((e) => getComputedStyle(e).backgroundColor)) !== "rgb(185, 28, 28)", "other pages keep the theme colour");
  await p.locator("aside.left li button", { hasText: "Landing page" }).click(); await p.click(".tplbar button:has-text('Rename')"); await answer(p, "Sales page"); await p.waitForSelector("aside.left li button:has-text('Sales page')"); assert(true, "a template can be renamed");
  await p.click(".tplbar button:has-text('Delete')"); await answer(p); await p.waitForFunction(() => !document.querySelector(".tplbar")); t = await theme(); assert(Object.keys(t.customTemplates).length === 0 && !("custom-landing-page" in t.pages), "deleting removes the template and its sections");
  await p.keyboard.press("Control+z"); await p.waitForSelector(".tplbar, aside.left li button:has-text('Sales page')").catch(() => {}); await p.waitForTimeout(400); t = await theme(); assert(Object.keys(t.customTemplates).length === 1, "one undo brings the whole template back");
  const zip = await p.evaluate(async () => { const l = await (await fetch("/api/themes")).json(); const r = await fetch(`/api/themes/${l[0].id}/export.zip`); return r.status; }); assert(zip === 200, "the theme still exports");
  assert(errs.length === 0, "no console errors " + errs.join(" | ")); await b.close(); console.log("E2E-M25 PASS");
})().catch((e) => { console.error("E2E-M25 FAIL", e.message); process.exit(1); });
