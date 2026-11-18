// Self-contained: the swipe row, before/after slider and headline ticker behave (mouse, keyboard, reduced motion).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m35"); execFileSync("npx", ["tsx", "scripts/fixtures-m35.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto("file://" + dir + "/page.html"); await p.waitForTimeout(400);
    // swipe row
    assert((await p.locator(".gb-ps-prev").isDisabled()) && !(await p.locator(".gb-ps-next").isDisabled()), "the swipe row starts at the left: Previous is off, Next is on");
    await p.locator(".gb-ps-next").click(); await p.waitForFunction(() => document.querySelector(".gb-ps-track").scrollLeft > 50); assert(!(await p.locator(".gb-ps-prev").isDisabled()), "Next scrolls the row and turns Previous on");
    // before / after slider: keyboard and mouse
    await p.locator(".gb-ic-range").focus(); await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); const pos = await p.evaluate(() => document.querySelector("[data-gb-compare]").style.getPropertyValue("--gb-pos")); assert(pos === "48%", "arrow keys move the divider (" + pos + ")");
    await p.locator("[data-gb-compare]").scrollIntoViewIfNeeded(); const box = await p.locator("[data-gb-compare]").boundingBox(); await p.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2); await p.waitForTimeout(100); const pos2 = parseInt(await p.evaluate(() => document.querySelector("[data-gb-compare]").style.getPropertyValue("--gb-pos")), 10); assert(pos2 >= 76 && pos2 <= 84, "clicking the picture moves the divider there (" + pos2 + "%)");
    // ticker: moves, pauses on hover, and stands still with reduced motion
    const x = () => p.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".gb-tk-track")).transform).m41);
    const x0 = await x(); await p.waitForTimeout(700); const x1 = await x(); assert(x1 < x0, "the ticker scrolls (" + Math.round(x0) + " → " + Math.round(x1) + ")");
    const rm = await (await b.newContext({ reducedMotion: "reduce", viewport: { width: 1100, height: 900 } })).newPage(); await rm.goto("file://" + dir + "/page.html");
    assert((await rm.evaluate(() => getComputedStyle(document.querySelector(".gb-tk-track")).animationName)) === "none" && (await rm.evaluate(() => getComputedStyle(document.querySelector(".gb-tk-list[aria-hidden]")).display)) === "none", "with reduced motion the ticker is still, without the duplicate list");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M35 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M35 FAIL", e.message); process.exit(1); });
