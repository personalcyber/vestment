// Editor feedback and navigation primitives: Tabs keyboard (arrows, Home/End, one tab stop), Banner and Toast roles are checked in ui-primitives.test.ts.
// Needs a fresh server on 4747. Run from the repo root after `npm run build:web`.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  // Admin dialog has the Tabs strip
  await p.click("button:has-text('Admin')"); await p.waitForSelector("[role=tablist]");
  const tabs = p.locator("[role=tablist] [role=tab]"); const n = await tabs.count();
  assert(n >= 4, "the admin dialog shows its tabs (" + n + ")");
  assert((await p.locator("[role=tablist] [role=tab][tabindex='0']").count()) === 1, "only the selected tab is a tab stop");
  assert((await tabs.first().getAttribute("aria-selected")) === "true", "the first tab starts selected");
  await tabs.first().focus(); await p.keyboard.press("ArrowRight");
  assert((await tabs.nth(1).getAttribute("aria-selected")) === "true" && (await p.evaluate(() => document.activeElement.getAttribute("role"))) === "tab", "ArrowRight selects and focuses the next tab");
  await p.keyboard.press("End"); assert((await tabs.nth(n - 1).getAttribute("aria-selected")) === "true", "End jumps to the last tab");
  await p.keyboard.press("ArrowRight"); assert((await tabs.first().getAttribute("aria-selected")) === "true", "ArrowRight on the last tab wraps to the first");
  await p.keyboard.press("ArrowLeft"); assert((await tabs.nth(n - 1).getAttribute("aria-selected")) === "true", "ArrowLeft on the first tab wraps to the last");
  await p.keyboard.press("Home"); assert((await tabs.first().getAttribute("aria-selected")) === "true", "Home jumps to the first tab");
  await p.keyboard.press("Escape"); await p.waitForSelector(".modal", { state: "detached" });
  assert(errs.length === 0, "no page errors: " + errs.join(" | "));
  await b.close(); console.log("m63 done");
})().catch((e) => { console.error(e); process.exit(1); });
