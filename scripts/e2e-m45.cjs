// Photo deck, story circles, vinyl player, contact sheet and image scrubber: behaviour with motion on and off, keyboard, phone, no script. Self-contained.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m45"); execFileSync("npx", ["tsx", "scripts/fixtures-m45.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch();
  try {
    const open = async (name, o = {}) => { const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, ...o }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); await p.goto("file://" + dir + `/${name}.html`); await p.waitForTimeout(200); return { ctx, p, errs }; };
    // ---- photo deck
    { const { ctx, p, errs } = await open("photo-deck"); const order = () => p.evaluate(() => [...document.querySelectorAll(".gb-pdk-card")].map((c) => c.dataset.n).join(","));
      assert(await p.evaluate(() => document.querySelector(".gb-pdk").classList.contains("gb-pdk-js")), "the deck switches to a pile"); assert((await order()) === "1,2,3,4,5" && (await p.locator(".gb-pdk-count").innerText()) === "1 / 5", "it starts on photo 1");
      await p.click(".gb-pdk-go"); await p.waitForTimeout(600); assert((await order()) === "2,3,4,5,1" && (await p.locator(".gb-pdk-count").innerText()) === "2 / 5", "Next sends the top photo to the back");
      await p.click(".gb-pdk-card.is-top"); await p.waitForTimeout(600); assert((await order()) === "3,4,5,1,2", "clicking the top photo does the same");
      await p.click("[data-gb-deck-prev]"); assert((await order()) === "2,3,4,5,1", "Back brings the last one forward"); await p.focus(".gb-pdk-go"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(600); assert((await order()) === "3,4,5,1,2", "the arrow keys work");
      assert(await p.evaluate(() => [...document.querySelectorAll(".gb-pdk-card")].filter((c) => c.getAttribute("aria-hidden") === "false").length === 1), "only the top photo is exposed to screen readers"); assert(errs.length === 0, "no page errors");
      await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll at 390px"); await ctx.close(); }
    { const { ctx, p } = await open("photo-deck", { reducedMotion: "reduce" }); await p.click(".gb-pdk-go"); assert((await p.locator(".gb-pdk-count").innerText()) === "2 / 5", "reduced motion: it changes at once"); await ctx.close(); }
    { const c = await b.newContext({ javaScriptEnabled: false }); const q = await c.newPage(); await q.goto("file://" + dir + "/photo-deck.html"); assert((await q.locator(".gb-pdk-card").count()) === 5 && !(await q.locator(".gb-pdk-bar").isVisible()), "no scripts: a plain grid of every photo"); await c.close(); }
    // ---- story circles
    { const { ctx, p, errs } = await open("story-circles"); const open1 = async (i = 0) => { await p.locator("[data-gb-story]").nth(i).click(); await p.waitForSelector("dialog.gb-stc-dlg[open]"); };
      await open1(0); assert((await p.locator(".gb-stc-bars i").count()) === 2 && (await p.locator(".gb-stc-cap").innerText()) === "Where it starts", "tapping a circle opens the viewer on its first slide");
      await p.click(".gb-stc-next"); assert((await p.locator(".gb-stc-cap").innerText()) === "Coffee first", "tap right: next slide"); await p.click(".gb-stc-prev"); assert((await p.locator(".gb-stc-cap").innerText()) === "Where it starts", "tap left: back");
      await p.keyboard.press("ArrowRight"); assert((await p.locator(".gb-stc-cap").innerText()) === "Coffee first", "ArrowRight works");
      await p.click(".gb-stc-next"); assert((await p.locator(".gb-stc-who").innerText()) === "Travel" && (await p.locator(".gb-stc-cap").innerText()) === "Off we go", "after the last slide it moves to the next story");
      await p.click(".gb-stc-pause"); const held = await p.locator(".gb-stc-cap").innerText(); await p.waitForTimeout(3500); assert((await p.locator(".gb-stc-cap").innerText()) === held, "Pause holds the slide"); await p.click(".gb-stc-pause"); await p.waitForTimeout(3400); assert((await p.locator(".gb-stc-cap").innerText()) !== held, "Resume moves on by itself");
      await p.keyboard.press("Escape"); await p.waitForTimeout(100); assert((await p.locator("dialog.gb-stc-dlg").count()) === 0, "Escape closes it"); assert(await p.evaluate(() => document.activeElement.hasAttribute("data-gb-story")), "and puts focus back on the circle"); assert(await p.evaluate(() => document.querySelector("[data-gb-story]").classList.contains("is-seen")), "a viewed circle loses its colour ring");
      await open1(4); for (let i = 0; i < 3; i++) await p.click(".gb-stc-next"); await p.waitForTimeout(100); assert((await p.locator("dialog.gb-stc-dlg").count()) === 0, "past the very last slide the viewer closes"); assert(errs.length === 0, "no page errors"); await ctx.close(); }
    { const { ctx, p } = await open("story-circles", { reducedMotion: "reduce" }); await p.locator("[data-gb-story]").first().click(); await p.waitForSelector("dialog.gb-stc-dlg[open]"); assert((await p.locator(".gb-stc-pause").count()) === 0, "reduced motion: no pause button needed"); await p.waitForTimeout(3600); assert((await p.locator(".gb-stc-cap").innerText()) === "Where it starts", "reduced motion: no automatic advance"); await ctx.close(); }
    // ---- vinyl player
    { const { ctx, p } = await open("vinyl-player"); const anim = () => p.evaluate(() => getComputedStyle(document.querySelector(".gb-vnl-rec")).animationName);
      assert((await anim()) === "none", "the record is still before play"); await p.evaluate(() => document.querySelector("audio").dispatchEvent(new Event("play"))); assert((await anim()) === "gb-vnl-spin", "it spins while playing");
      await p.evaluate(() => document.querySelector("audio").dispatchEvent(new Event("pause"))); assert((await anim()) === "none", "and stops on pause"); assert(await p.evaluate(() => document.querySelector("audio").controls), "a standard audio control is there"); await ctx.close(); }
    { const { ctx, p } = await open("vinyl-player", { reducedMotion: "reduce" }); await p.evaluate(() => document.querySelector("audio").dispatchEvent(new Event("play"))); assert((await p.evaluate(() => getComputedStyle(document.querySelector(".gb-vnl-rec")).animationName)) === "none", "reduced motion: the record does not spin (the arm still moves)"); await ctx.close(); }
    // ---- contact sheet
    { const { ctx, p } = await open("contact-sheet"); assert((await p.locator(".gb-csh-pen").count()) === 2, "two frames are circled in grease pencil"); assert((await p.locator(".gb-csh-f").count()) === 8, "eight frames");
      await p.click(".gb-csh-f:nth-child(3) a"); await p.waitForTimeout(100); assert(await p.locator(".gb-csh-lb:target").isVisible(), "a frame opens enlarged"); assert((await p.locator(".gb-csh-lb:target figcaption").innerText()) === "Quiet street", "with its caption");
      await p.click(".gb-csh-lb:target .gb-csh-x"); await p.waitForTimeout(100); assert((await p.locator(".gb-csh-lb:visible").count()) === 0, "the close link puts it away");
      await p.setViewportSize({ width: 390, height: 800 }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll at 390px"); await ctx.close(); }
    // ---- image scrubber
    { const { ctx, p, errs } = await open("image-scrubber"); const on = () => p.evaluate(() => [...document.querySelectorAll(".gb-isc-fr")].findIndex((f) => f.classList.contains("is-on")));
      assert((await on()) === 0 && (await p.locator(".gb-isc-cap").innerText()) === "Front", "it starts on the first picture");
      await p.locator(".gb-isc-range").fill("2"); assert((await on()) === 2 && (await p.locator(".gb-isc-cap").innerText()) === "Side", "the slider turns it and the caption follows");
      const box = await p.locator(".gb-isc-stage").boundingBox(); await p.mouse.move(box.x + 100, box.y + 100); await p.mouse.down(); await p.mouse.move(box.x + 100 + box.width * 0.7, box.y + 100, { steps: 6 }); await p.mouse.up(); assert((await on()) !== 2, "dragging across the picture turns it");
      assert((await p.locator(".gb-isc-range").getAttribute("max")) === "4", "the slider spans the frames"); assert(errs.length === 0, "no page errors"); await ctx.close(); }
    { const { ctx, p } = await open("scrub-spin"); await p.waitForTimeout(1300); assert(await p.evaluate(() => { const i = [...document.querySelectorAll(".gb-isc-fr")].findIndex((f) => f.classList.contains("is-on")); return i > 0; }), "spin: it plays through when scrolled into view"); await ctx.close(); }
    { const { ctx, p } = await open("scrub-spin", { reducedMotion: "reduce" }); await p.waitForTimeout(1300); assert(await p.evaluate(() => document.querySelector(".gb-isc-fr").classList.contains("is-on")), "reduced motion: spin stays off"); await ctx.close(); }
    { const c = await b.newContext({ javaScriptEnabled: false }); const q = await c.newPage(); await q.goto("file://" + dir + "/image-scrubber.html"); assert((await q.locator(".gb-isc-fr").count()) === 5 && !(await q.locator(".gb-isc-range").isVisible()), "no scripts: every picture shows in a grid"); await c.close(); }
    console.log("E2E-M45 PASS");
  } catch (e) { console.error("E2E-M45 FAIL", e.message); process.exitCode = 1; } finally { await b.close(); }
})();
