// The five posts + sidebar sections: two columns on a wide screen, one on a phone, sides, sticky, tabs, board. Self-contained.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m43"); execFileSync("npx", ["tsx", "scripts/fixtures-m43.ts", dir], { stdio: "inherit" });
const TYPES = ["feed-events-aside", "feed-picks-aside", "feed-join-aside", "feed-noticeboard-aside", "feed-tabs-aside"];
(async () => {
  const b = await chromium.launch();
  try {
    for (const name of [...TYPES, "flipped"]) {
      const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
      await p.goto("file://" + dir + `/${name}.html`); await p.waitForTimeout(200);
      const box = async (sel) => (await p.locator(sel).first().boundingBox());
      const main = await box("div[class$='-main']"), side = await box("aside");
      assert(main && side && (name === "flipped" ? side.x < main.x : side.x > main.x + main.width - 2), `${name}: the sidebar is on the ${name === "flipped" ? "start" : "end"} side on a wide screen`);
      assert((await p.locator("div[class$='-main'] a[href]").count()) >= 3, `${name}: the post list has posts`);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scroll at 1100px`);
      await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(100);
      const m2 = await box("div[class$='-main']"), s2 = await box("aside");
      assert(s2.y >= m2.y + m2.height - 2 && Math.abs(s2.x - m2.x) < 4, `${name}: on a phone the sidebar drops below the list`);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scroll at 390px`);
      assert(await p.evaluate(() => getComputedStyle(document.querySelector("aside")).position === "static"), `${name}: the sidebar is not sticky on a phone`);
      if (name === "flipped") assert(errs.length === 0, "no page errors"); await ctx.close();
    }
    // events: sorted, past hidden, capped at eventCount
    { const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); const p = await ctx.newPage(); await p.goto("file://" + dir + "/capped.html"); await p.waitForTimeout(150);
      const shown = await p.evaluate(() => [...document.querySelectorAll("aside .gb-pe-evi")].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.querySelector(".gb-pe-evt").textContent));
      assert(JSON.stringify(shown) === JSON.stringify(["First", "Second"]), "events are sorted, past ones hidden and the list capped: " + shown); await ctx.close();
      const c2 = await b.newContext({ javaScriptEnabled: false }); const q = await c2.newPage(); await q.goto("file://" + dir + "/capped.html");
      assert((await q.locator("aside .gb-pe-evi").count()) === 5 && (await q.locator("aside .gb-pe-evt").first().textContent()) === "Long ago", "without scripts every event shows, in date order"); await c2.close(); }
    // sticky on a wide screen
    { const ctx = await b.newContext({ viewport: { width: 1100, height: 700 } }); const p = await ctx.newPage(); await p.goto("file://" + dir + "/feed-join-aside.html");
      assert(await p.evaluate(() => getComputedStyle(document.querySelector("aside")).position === "sticky"), "the sidebar sticks on a wide screen"); await ctx.close(); }
    // tabs
    { const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); const p = await ctx.newPage(); await p.goto("file://" + dir + "/feed-tabs-aside.html");
      const shown = () => p.evaluate(() => [...document.querySelectorAll("aside .gb-ftb-p")].map((e) => getComputedStyle(e).display !== "none"));
      assert(JSON.stringify(await shown()) === "[true,false,false]", "the first tab shows"); await p.click("aside .gb-ftb-bar label:nth-child(2)"); assert(JSON.stringify(await shown()) === "[false,true,false]", "clicking a tab label shows it");
      await p.focus("aside input:checked"); await p.keyboard.press("ArrowRight"); assert(JSON.stringify(await shown()) === "[false,false,true]", "arrow keys move between tabs");
      assert((await p.evaluate(() => getComputedStyle(document.querySelector("aside .gb-ftb-bar label:nth-child(3)")).borderBlockEndColor)) !== "rgba(0, 0, 0, 0)", "the open tab is marked");
      assert((await p.evaluate(() => document.querySelector("aside .gb-ftb-bar label").getBoundingClientRect().height)) >= 44, "tab labels are a comfortable tap size"); await ctx.close(); }
    // notice board tilt straightens on hover, and stays still when motion is reduced
    { const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" }); const p = await ctx.newPage(); await p.goto("file://" + dir + "/feed-noticeboard-aside.html");
      const tr = () => p.evaluate(() => getComputedStyle(document.querySelector(".gb-fnb-note")).transform); assert(!["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(await tr()), "notes are tilted"); await p.hover(".gb-fnb-note"); await p.waitForTimeout(50); assert(["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(await tr()), "a note straightens on hover, instantly with reduced motion");
      assert((await p.evaluate(() => getComputedStyle(document.querySelector(".gb-fnb-note")).transitionDuration)) === "0s", "no transition when motion is reduced"); await ctx.close(); }
    console.log("E2E-M43 PASS");
  } catch (e) { console.error("E2E-M43 FAIL", e.message); process.exitCode = 1; } finally { await b.close(); }
})();
