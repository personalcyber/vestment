// Self-contained: billing switch, sticky bar, code tabs with copy, masonry lightbox and logo ticker, on real theme output.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path"); const http = require("node:http"); const fs = require("node:fs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m36"); execFileSync("npx", ["tsx", "scripts/fixtures-m36.ts", dir], { stdio: "inherit" });
const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(fs.readFileSync(path.join(dir, "page.html"))); });
(async () => {
  await new Promise((r) => srv.listen(4871, "127.0.0.1", r)); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); await ctx.addInitScript(() => { try { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); } catch (e) { /* use the real one */ } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto("http://127.0.0.1:4871/"); await p.waitForTimeout(300);
    // billing switch: CSS only
    const price = () => p.locator(".gb-bp-grid > li").nth(1).locator("b:visible").innerText();
    assert((await price()) === "$8", "monthly price shows first: " + (await price())); await p.click(".gb-bt-ly"); assert((await price()) === "$80", "choosing Yearly shows the yearly price"); await p.click(".gb-bt-lm"); assert((await price()) === "$8", "and Monthly brings it back");
    // code tabs + copy
    assert(await p.locator(".gb-ct .gb-tablist").isVisible(), "the tab row is shown by the script"); await p.click(".gb-ct [role=tab]:has-text('Python')"); assert((await p.locator(".gb-ct-panel:visible code").innerText()).includes("import requests"), "choosing a tab shows its code");
    await p.click(".gb-ct-panel:visible .gb-ct-copy"); await p.waitForTimeout(200); const clip = await p.evaluate(() => window.__copied || ""); assert(clip.includes("import requests") && !clip.includes("curl"), "Copy copies the visible tab's code only");
    // masonry lightbox
    await p.locator(".gb-ms a").first().scrollIntoViewIfNeeded(); await p.locator(".gb-ms a").first().click(); await p.waitForSelector(".gb-lightbox"); assert(true, "a masonry picture opens the viewer"); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".gb-lightbox"));
    // ticker moves
    const tx = () => p.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".gb-lt-track")).transform).m41); const a = await tx(); await p.waitForTimeout(600); assert((await tx()) < a, "the logo ticker scrolls");
    // sticky bar: hidden at the top, shown after scrolling, closed for good
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150); assert(!(await p.locator(".gb-sc").isVisible()), "the sticky bar is not shown at the top of the page");
    await p.evaluate(() => window.scrollTo(0, 1500)); await p.waitForTimeout(250); assert(await p.locator(".gb-sc").isVisible(), "it appears after scrolling");
    await p.click(".gb-sc-x"); assert(!(await p.locator(".gb-sc").isVisible()), "closing hides it");
    await p.reload(); await p.evaluate(() => window.scrollTo(0, 1500)); await p.waitForTimeout(250); assert(!(await p.locator(".gb-sc").isVisible()), "and it stays closed on the next visit");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M36 PASS");
  } finally { await b.close(); srv.close(); }
})().catch((e) => { console.error("E2E-M36 FAIL", e.message); srv.close(); process.exit(1); });
