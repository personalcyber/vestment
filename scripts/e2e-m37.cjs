// Self-contained: promo code copy, image carousel buttons, and add-to-calendar links on real theme output.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m37"); execFileSync("npx", ["tsx", "scripts/fixtures-m37.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); await ctx.addInitScript(() => { try { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); } catch (e) { /* real one */ } });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto("file://" + dir + "/page.html"); await p.waitForTimeout(300);
    const btn = p.locator(".gb-pr-copy-btn"); const before = await btn.innerText(); await btn.click(); await p.waitForTimeout(150);
    assert((await p.evaluate(() => window.__copied)) === "WELCOME20" && (await btn.innerText()) !== before, "Copy code copies the code and confirms");
    assert((await p.locator(".gb-icr .gb-ps-prev").isDisabled()) && !(await p.locator(".gb-icr .gb-ps-next").isDisabled()), "the image carousel starts on the first picture");
    await p.locator(".gb-icr .gb-ps-next").click(); await p.waitForFunction(() => document.querySelector(".gb-icr-track").scrollLeft > 300); assert(!(await p.locator(".gb-icr .gb-ps-prev").isDisabled()), "Next moves a full picture and turns Previous on");
    await p.locator(".gb-icr .gb-ps-next").click(); await p.locator(".gb-icr .gb-ps-next").click().catch(() => {}); await p.waitForTimeout(800); assert(await p.locator(".gb-icr .gb-ps-next").isDisabled(), "Next turns off on the last picture");
    const hrefs = await p.locator(".gb-ac-btns a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    assert(hrefs[0].startsWith("https://calendar.google.com/calendar/render?") && hrefs[1].startsWith("https://outlook.live.com/") && hrefs[2].startsWith("data:text/calendar"), "the three calendar links point where they should");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M37 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M37 FAIL", e.message); process.exit(1); });
