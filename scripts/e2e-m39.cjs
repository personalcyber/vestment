// Self-contained: typing headline, flip cards, expanding panels, chat bubbles, rings, scroll-lit words and the terminal, with motion on and off.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const dir = path.join(os.tmpdir(), "gb-m39"); execFileSync("npx", ["tsx", "scripts/fixtures-m39.ts", dir], { stdio: "inherit" });
(async () => {
  const b = await chromium.launch();
  try {
    for (const reduced of [false, true]) {
      const ctx = await b.newContext({ viewport: { width: 1100, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference" }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
      await p.goto("file://" + dir + "/page.html"); await p.waitForTimeout(300); const tag = reduced ? "reduced motion: " : "";
      // typing headline
      const w0 = await p.locator(".gb-tyh-word").textContent(); assert(w0 === "stories", tag + "the headline starts on the first word");
      if (!reduced) { const seen = new Set(); for (let i = 0; i < 40; i++) { seen.add(await p.locator(".gb-tyh-word").textContent()); await p.waitForTimeout(150); } assert([...seen].some((x) => x !== "stories"), tag + "the headline types other words: " + [...seen].slice(0, 5).join(","));
      } else { await p.waitForTimeout(2500); assert((await p.locator(".gb-tyh-word").textContent()) === "stories", tag + "the headline stays on the first word"); }
      // flip cards: hover, focus, tap
      const tr = (sel) => p.evaluate((s) => getComputedStyle(document.querySelector(s)).transform, sel);
      assert((await tr(".gb-flp-in")) === "none", tag + "cards start face up");
      await p.locator(".gb-flp-item").first().hover(); await p.waitForTimeout(900); assert((await tr(".gb-flp-in")) !== "none", tag + "hover turns the card over");
      assert((await p.evaluate(() => getComputedStyle(document.querySelector(".gb-flp-back")).visibility)) === "visible", tag + "the back becomes readable");
      await p.mouse.move(5, 5); await p.waitForTimeout(900); await p.locator(".gb-flp-item").nth(1).click({ position: { x: 20, y: 20 } }); await p.mouse.move(5, 5); await p.waitForTimeout(900);
      assert(await p.locator(".gb-flp-item").nth(1).evaluate((e) => e.classList.contains("is-flipped")), tag + "a tap keeps a card flipped on touch screens");
      // expanding panels
      await p.locator(".gb-exp").scrollIntoViewIfNeeded(); await p.waitForTimeout(700); const wid = (n) => p.locator(".gb-exp-p").nth(n).evaluate((e) => e.getBoundingClientRect().width);
      const first = await wid(0), second0 = await wid(1); assert(first > second0 * 2, tag + "the starting panel is wide, the others narrow");
      await p.locator(".gb-exp-p").nth(1).hover(); await p.waitForTimeout(900); const second1 = await wid(1); assert(second1 > second0 * 2 && (await wid(0)) < first, tag + "pointing at a panel opens it and closes the first");
      // chat
      await p.locator(".gb-cht").scrollIntoViewIfNeeded(); await p.waitForTimeout(4200);
      const ops = await p.evaluate(() => [...document.querySelectorAll(".gb-cht > li")].map((l) => getComputedStyle(l).opacity)); assert(ops.every((o) => o === "1"), tag + "every chat bubble ends up visible (" + ops.length + ")");
      // rings
      await p.locator(".gb-rng").scrollIntoViewIfNeeded(); await p.waitForTimeout(2200);
      const rp = await p.evaluate(() => [...document.querySelectorAll(".gb-rng-ring")].map((r) => Math.round(parseFloat(getComputedStyle(r).getPropertyValue("--p"))))); assert(rp.join() === "92,78,100", tag + "rings end on their values: " + rp.join());
      // scroll-lit words
      const total = await p.locator(".gb-srv-w").count(); const lit = () => p.locator(".gb-srv-w.on").count();
      if (!reduced) {
        assert(await p.locator(".gb-srv").evaluate((e) => e.classList.contains("gb-srv-js")), tag + "words are dimmed until the section is scrolled");
        await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200); const y = await p.locator(".gb-srv").evaluate((e) => e.getBoundingClientRect().top + scrollY);
        await p.evaluate((yy) => window.scrollTo(0, yy - 650), y); await p.waitForTimeout(350); const a = await lit();
        await p.evaluate((yy) => window.scrollTo(0, yy - 250), y); await p.waitForTimeout(350); const c = await lit();
        assert(a < c && c > 0, tag + `more words light up as you scroll (${a} → ${c} of ${total})`);
        await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(350); assert((await lit()) === total, tag + "every word is lit by the time you reach it");
      } else assert(!(await p.locator(".gb-srv").evaluate((e) => e.classList.contains("gb-srv-js"))), tag + "words are never dimmed");
      // terminal
      await p.locator(".gb-trm").scrollIntoViewIfNeeded(); await p.waitForTimeout(reduced ? 200 : 6500);
      const vis = await p.evaluate(() => [...document.querySelectorAll(".gb-trm-l")].filter((l) => !l.hidden).length); const cmd = await p.locator(".gb-trm-t").first().textContent();
      assert(vis === 5 && cmd === "write essay.md", tag + "all five terminal lines are shown, commands complete (" + vis + ", " + cmd + ")");
      assert(errs.length === 0, tag + "no page errors: " + JSON.stringify(errs)); await ctx.close();
    }
    console.log("E2E-M39 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M39 FAIL", e.message); process.exit(1); });
