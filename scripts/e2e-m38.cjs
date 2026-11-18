// Self-contained: scrolling band moves, spotlight follows the pointer, numbers count up, and all of it stops for reduced motion.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m38"); execFileSync("npx", ["tsx", "scripts/fixtures-m38.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch();
  try {
    for (const reduced of [false, true]) {
      const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, reducedMotion: reduced ? "reduce" : "no-preference" }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
      await p.goto("file://" + dir + "/page.html"); await p.waitForTimeout(300); const tag = reduced ? "reduced motion: " : "";
      const x0 = await p.evaluate(() => document.querySelector(".gb-hmq-track").getBoundingClientRect().x); await p.waitForTimeout(700); const x1 = await p.evaluate(() => document.querySelector(".gb-hmq-track").getBoundingClientRect().x);
      assert(reduced ? x0 === x1 : x1 < x0, tag + (reduced ? "the band stays still" : "the band scrolls sideways"));
      await p.locator(".gb-hsp").scrollIntoViewIfNeeded(); const bb = await p.locator(".gb-hsp").boundingBox(); await p.mouse.move(bb.x + 100, bb.y + 100); await p.mouse.move(bb.x + 300, bb.y + 150); await p.waitForTimeout(150); const mx = await p.evaluate(() => document.querySelector(".gb-hsp").style.getPropertyValue("--mx"));
      assert(reduced ? mx === "" : mx !== "", tag + (reduced ? "the light stays put" : "the spotlight follows the pointer"));
      await p.locator(".gb-cup").scrollIntoViewIfNeeded(); await p.waitForTimeout(1800);
      const done = await p.evaluate(() => document.querySelector("[data-gb-countup]").textContent); assert(done === "12,400", tag + "numbers end on the real value (" + done + ")");
      assert(errs.length === 0, tag + "no page errors: " + JSON.stringify(errs)); await ctx.close();
    }
    console.log("E2E-M38 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M38 FAIL", e.message); process.exit(1); });
