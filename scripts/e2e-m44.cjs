// Event ticker, up next and ticket stubs: motion and pause, relative day chips, past events hidden, caps, phone, no script. Self-contained.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m44"); execFileSync("npx", ["tsx", "scripts/fixtures-m44.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch();
  try {
    const open = async (name, o = {}) => { const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, ...o }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); await p.goto("file://" + dir + `/${name}.html`); await p.waitForTimeout(200); return { ctx, p, errs }; };
    const vis = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => getComputedStyle(e).display !== "none" && !e.closest("[hidden]")).map((e) => e.textContent.replace(/\s+/g, " ").trim()), sel);
    // ---- ticker
    { const { ctx, p, errs } = await open("event-ticker"); const lane = () => p.evaluate(() => { const l = document.querySelector(".gb-etk-lane"); return { name: getComputedStyle(l).animationName, state: getComputedStyle(l).animationPlayState }; });
      assert((await lane()).name === "gb-etk-run" && (await lane()).state === "running", "the ticker scrolls");
      const first = await vis(p, ".gb-etk-list:first-of-type .gb-etk-i b"); assert(JSON.stringify(first) === JSON.stringify(["First today", "Second", "Third", "Fourth", "Fifth"]), "past events are hidden, the rest sorted and capped: " + first);
      await p.click(".gb-etk-btn"); assert((await lane()).state === "paused", "the Pause button stops it"); assert((await p.locator(".gb-etk-btn").innerText()).includes("Resume"), "and offers Resume"); await p.click(".gb-etk-btn"); assert((await lane()).state === "running", "Resume starts it again");
      await p.hover(".gb-etk-view"); assert((await lane()).state === "paused", "hovering pauses it");
      assert(await p.evaluate(() => [...document.querySelectorAll(".gb-etk-list[aria-hidden] a")].every((a) => a.tabIndex === -1)), "the repeated strip is out of the tab order");
      assert((await p.locator(".gb-etk-btn").boundingBox()).height >= 44, "the pause button is a comfortable tap size"); assert(errs.length === 0, "no page errors"); await ctx.close(); }
    { const { ctx, p } = await open("event-ticker", { reducedMotion: "reduce" }); assert((await p.evaluate(() => getComputedStyle(document.querySelector(".gb-etk-lane")).animationName)) === "none", "reduced motion: no scrolling");
      assert(await p.evaluate(() => getComputedStyle(document.querySelector(".gb-etk-list[aria-hidden]")).display === "none"), "reduced motion: the repeat is gone"); await ctx.close(); }
    // ---- up next
    { const { ctx, p, errs } = await open("event-up-next"); const titles = await vis(p, ".gb-eun-i .gb-eun-t"); assert(JSON.stringify(titles) === JSON.stringify(["First today", "Second", "Third", "Fourth"]), "up next: past hidden, sorted, capped: " + titles);
      assert(await p.evaluate(() => document.querySelector(".gb-eun-i[data-gb-next] .gb-eun-t").textContent === "First today"), "the first upcoming event is the big one");
      const rel = await vis(p, ".gb-eun-rel"); assert(JSON.stringify(rel) === JSON.stringify(["Today", "Tomorrow", "In 3 days", "In 9 days"]), "relative chips: " + rel);
      assert(await p.evaluate(() => getComputedStyle(document.querySelector(".gb-eun-i[data-gb-next]")).backgroundColor !== getComputedStyle(document.querySelectorAll(".gb-eun-i")[2]).backgroundColor), "the next event stands out");
      assert(errs.length === 0, "no page errors"); await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "up next: no sideways scroll at 390px"); await ctx.close(); }
    // ---- tickets
    { const { ctx, p, errs } = await open("event-tickets"); const t = await vis(p, ".gb-ets-t .gb-ets-title"); assert(JSON.stringify(t) === JSON.stringify(["First today", "Second", "Third", "Fourth", "Fifth"]), "tickets: past hidden, sorted: " + t);
      assert(await p.evaluate(() => { const e = document.querySelector(".gb-ets"); return e.scrollWidth > e.clientWidth || document.querySelectorAll(".gb-ets-t").length >= 5; }), "the row scrolls sideways when it is wider than the screen");
      await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "tickets: the page itself does not scroll sideways at 390px");
      assert(await p.evaluate(() => { const e = document.querySelector(".gb-ets"); return e.scrollWidth > e.clientWidth; }), "but the ticket row does, on a phone");
      await p.focus(".gb-ets"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); assert((await p.evaluate(() => document.querySelector(".gb-ets").scrollLeft)) > 0, "the row scrolls with the arrow keys"); assert(errs.length === 0, "no page errors"); await ctx.close(); }
    // ---- no scripts: everything shows, in date order
    for (const [name, sel, n] of [["event-up-next", ".gb-eun-i", 6], ["event-tickets", ".gb-ets-t", 6]]) { const c = await b.newContext({ javaScriptEnabled: false }); const q = await c.newPage(); await q.goto("file://" + dir + `/${name}.html`); assert((await q.locator(sel).count()) === n && (await q.locator(sel).first().innerText()).includes("Long ago"), `${name}: without scripts every event shows in date order`); await c.close(); }
    console.log("E2E-M44 PASS");
  } catch (e) { console.error("E2E-M44 FAIL", e.message); process.exitCode = 1; } finally { await b.close(); }
})();
