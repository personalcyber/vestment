// Calculator, find-your-fit quiz and image hotspots in a real browser, from real theme output (minified script included).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m51-")); execFileSync("npx", ["tsx", "scripts/fixtures-m51.ts", dir], { stdio: "inherit" });
  const b = await chromium.launch(); const errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto("file://" + dir + "/home.html");
    // calculator: default result (Guests 4, Nights 3, Deluxe 140 => ceil(4/2) * 3 * 140 = 840), then change an input
    const total = p.locator(".gb-calc-ov").first(); assert((await total.innerText()) === "$840", "the calculator shows the result for the starting values");
    await p.locator('.gb-calc [data-var="a"]').fill("10"); await p.dispatchEvent('.gb-calc [data-var="a"]', "input"); assert((await total.innerText()) === "$2,100", "moving the slider recomputes the result (5 * 3 * 140)");
    await p.selectOption('.gb-calc [data-var="c"]', "90"); assert((await total.innerText()) === "$1,350", "choosing another option recomputes it (5 * 3 * 90)");
    await p.fill('.gb-calc [data-var="b"]', ""); await p.dispatchEvent('.gb-calc [data-var="b"]', "input"); assert((await total.innerText()) === "—", "an empty input shows a dash instead of NaN");
    // quiz: pick the answers that point at result 2 twice and 1 once => result 2 wins; then start again
    const quiz = p.locator("[data-gb-quiz]"); assert(await quiz.locator(".gb-quiz-q:visible").count() === 1 && /1\s*of\s*3/.test(await quiz.locator(".gb-quiz-step").innerText()), "the quiz shows one question at a time with the step count");
    await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='2']").click(); await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='1']").click(); await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='2']").press("Enter");
    assert(await quiz.locator(".gb-quiz-r:visible").count() === 1 && /A full membership/.test(await quiz.locator(".gb-quiz-r:visible").innerText()), "the result with the most picks is shown (keyboard works too)");
    await quiz.locator(".gb-quiz-again").click(); assert(await quiz.locator(".gb-quiz-q:visible").count() === 1 && await quiz.locator(".gb-quiz-r:visible").count() === 0, "Start again returns to the first question");
    // hotspots: the tooltip opens on focus and holds the note
    const pin = p.locator(".gb-hs-btn").first(); const tip = p.locator(".gb-hs-tip").first(); assert(!(await tip.isVisible()), "the note is hidden until the pin is used");
    await pin.focus(); await p.waitForTimeout(250); assert(await tip.isVisible() && /order here/i.test(await tip.innerText()), "focusing a pin shows its note");
    const inside = await p.evaluate(() => { const first = document.querySelectorAll(".gb-hs")[0]; const s = first.querySelector(".gb-hs-stage").getBoundingClientRect(); return [...first.querySelectorAll(".gb-hs-pin")].every((x) => { x.querySelector(".gb-hs-btn").focus(); const t = x.querySelector(".gb-hs-tip").getBoundingClientRect(); return t.left >= s.left - 2 && t.right <= s.right + 2; }); });
    assert(inside, "every tooltip stays inside the picture");
    // quiz focus: after an answer the next question's first answer has focus; the same after Start again
    await quiz.locator(".gb-quiz-q:visible .gb-quiz-a").first().click(); assert(await p.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains("gb-quiz-a") && !a.closest(".gb-quiz-q").hidden; }), "after an answer focus moves into the next question");
    await quiz.locator(".gb-quiz-q:visible .gb-quiz-a").first().click(); await quiz.locator(".gb-quiz-q:visible .gb-quiz-a").first().click(); await quiz.locator(".gb-quiz-again").click(); assert(await p.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains("gb-quiz-a"); }), "after Start again focus is on the first question");
    // a tie goes to the first result (answers 2, 1, 3 give each result one pick)
    await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='2']").click(); await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='1']").click(); await quiz.locator(".gb-quiz-q:visible .gb-quiz-a[data-r='3']").click();
    assert(/free newsletter/i.test(await quiz.locator(".gb-quiz-r:visible").innerText()), "a three-way tie goes to the first result"); await quiz.locator(".gb-quiz-again").click();
    // number format: the visitor's language must not change the page's own format (no flash from $2,100 to $2.100)
    const de = await (await b.newContext({ locale: "de-DE", viewport: { width: 1200, height: 900 } })).newPage(); await de.goto("file://" + dir + "/home.html");
    await de.locator('.gb-calc [data-var="a"]').fill("10"); await de.dispatchEvent('.gb-calc [data-var="a"]', "input"); assert((await de.locator(".gb-calc-ov").first().innerText()) === "$2,100", "results keep one number format whatever the visitor's locale");
    // hotspot tooltips on a phone: pins at the edges keep their notes readable and the page does not scroll sideways
    await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(200);
    const edge = await p.evaluate(() => { const st = document.querySelectorAll(".gb-hs")[1]; const out = []; st.querySelectorAll(".gb-hs-btn").forEach((btn) => { btn.focus(); const r = btn.closest(".gb-hs-pin").querySelector(".gb-hs-tip").getBoundingClientRect(); out.push([Math.round(r.left), Math.round(r.right)]); }); return { out, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
    assert(edge.sw <= edge.cw, "no sideways scroll with pins at the edges (360px)"); assert(edge.out.every(([l, r]) => l >= 0 && r <= edge.cw), "every note stays fully on screen at 360px: " + JSON.stringify(edge.out));
    // phone width: no sideways scroll
    await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(200); assert(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scroll on a phone");
    // without JavaScript: the quiz lists everything, the calculator keeps its starting result, hotspots still list their notes
    const q = await (await b.newContext({ javaScriptEnabled: false, viewport: { width: 1200, height: 900 } })).newPage(); await q.goto("file://" + dir + "/home.html");
    assert(await q.locator(".gb-quiz-q:visible").count() === 3 && await q.locator(".gb-quiz-r:visible").count() === 3, "without scripts the quiz shows every question and every result");
    assert((await q.locator(".gb-calc-ov").first().innerText()) === "$840" && await q.locator(".gb-hs").first().locator(".gb-hs-list li:visible").count() === 3, "without scripts the calculator keeps its result and the hotspot notes are listed");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M51 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M51 FAIL", e.message); process.exit(1); });
