// Package builder, study deck and surprise me in a real browser, from real theme output (minified script included).
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m52-")); execFileSync("npx", ["tsx", "scripts/fixtures-m52.ts", dir], { stdio: "inherit" });
  const b = await chromium.launch(); const errs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] }); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); await p.goto("file://" + dir + "/home.html");
    // package builder: starting total 600 (150 locked + 450), then tick more
    const pkg = p.locator("[data-gb-pkg]").first(); const tot = pkg.locator(".gb-pkg-tv"); assert((await tot.innerText()) === "$600", "the package builder starts at the ticked items' total");
    await pkg.locator("input[data-label='Printed album']").check(); assert((await tot.innerText()) === "$820" && /Printed album/.test(await pkg.locator(".gb-pkg-sum").innerText()), "ticking an add-on updates the total and the summary");
    await pkg.locator("input[data-label='Half-day coverage']").uncheck(); assert((await tot.innerText()) === "$370", "unticking removes it");
    assert(await pkg.locator("input[data-label='Planning call']").isDisabled() && await pkg.locator("input[data-label='Planning call']").isChecked(), "a required item stays ticked and locked");
    const href = await pkg.locator("[data-gb-quote]").getAttribute("href"); assert(/^mailto:hello@example.com\?body=/.test(href) && decodeURIComponent(href).includes("Printed album"), "the mailto hand-off carries the summary as its message");
    await pkg.locator(".gb-pkg-copy").click(); assert(/Printed album/.test(await p.evaluate(() => navigator.clipboard.readText())) && /Copied/.test(await pkg.locator(".gb-pkg-copy").innerText()), "Copy summary puts the summary on the clipboard");
    // study deck: five cards; got it x4, again x1 => done with 1 needing another look
    const deck = p.locator("[data-gb-deck]").first(); assert(await deck.locator(".gb-sd-list").isHidden() && /Card 1 of 5/.test(await deck.locator(".gb-sd-prog").innerText()), "the deck replaces the plain list and shows the progress");
    const card = deck.locator(".gb-sd-card"); const face = deck.locator(".gb-sd-face"); assert((await face.innerText()) === "Bonjour", "the first card shows its front"); await card.click(); assert((await face.innerText()) === "Hello", "clicking flips it to the answer");
    await deck.getByRole("button", { name: "Again" }).click(); assert((await face.innerText()) === "Merci", "Again moves on and the missed card goes to the back");
    await card.focus(); await p.keyboard.press("ArrowRight"); assert((await face.innerText()) === "S'il vous plaît", "the right arrow marks Got it");
    for (let i = 0; i < 3; i++) await deck.getByRole("button", { name: "Got it" }).click();
    assert((await face.innerText()) === "Bonjour", "the missed card comes round again"); await deck.getByRole("button", { name: "Got it" }).click();
    assert(/Done! 5 cards, 1 needed another look\./.test(await deck.locator(".gb-sd-done").innerText()), "finishing shows how many needed another look");
    await deck.locator(".gb-sd-restart").click(); assert(/Card 1 of 5/.test(await deck.locator(".gb-sd-prog").innerText()), "Start over begins again");
    await deck.getByRole("button", { name: "Shuffle" }).click(); assert(/Card 1 of 5/.test(await deck.locator(".gb-sd-prog").innerText()), "Shuffle restarts with the cards in a new order");
    // review fixes: the done count never exceeds the deck, arrows leave browser shortcuts alone, progress is announced, clipboard refusal is handled, mailto keeps one body
    await deck.getByRole("button", { name: "Start over" }).first().click(); for (let i = 0; i < 9; i++) await deck.getByRole("button", { name: "Again" }).click();
    for (let i = 0; i < 5; i++) await deck.getByRole("button", { name: "Got it" }).click(); const doneTxt = await deck.locator(".gb-sd-done").innerText(); const mm = /Done! (\d+) cards, (\d+) needed/.exec(doneTxt); assert(mm && +mm[2] <= +mm[1], "the done count never exceeds the number of cards: " + doneTxt);
    assert(/Done!/.test(await deck.locator(".gb-sd-live-msg").innerText()), "the done message is announced through a persistent live region");
    await deck.locator(".gb-sd-restart").click(); await deck.locator(".gb-sd-card").focus(); const before = await face.innerText(); await p.keyboard.press("Alt+ArrowLeft"); assert((await face.innerText()) === before, "Alt+Arrow (browser Back) is not swallowed by the deck");
    await deck.getByRole("button", { name: "Got it" }).click(); assert(/Card 2 of 5/.test(await deck.locator(".gb-sd-live-msg").innerText()), "progress is announced by a live region that persists between cards");
    await p.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) }, configurable: true }); });
    await pkg.locator(".gb-pkg-copy").click(); await p.waitForTimeout(200); assert(errs.length === 0, "a refused clipboard causes no page error: " + JSON.stringify(errs));
    const mail = p.locator("[data-gb-pkg]").nth(1).locator("[data-gb-quote]"); const mh = await mail.getAttribute("href"); assert((mh.match(/body=/g) || []).length === 1 && mh.includes("subject=Hi"), "a mailto that already has a body keeps exactly one, with the summary: " + mh.slice(0, 80));
    // surprise me: the pool in the preview sample has posts; the click goes to one of them
    const sp = p.locator("[data-gb-surprise]"); const poolHrefs = await sp.locator(".gb-sp-list a").evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    assert(poolHrefs.length > 1, "the pool lists posts from Ghost"); const req = p.waitForRequest((r) => r.isNavigationRequest() && !r.url().endsWith("home.html"), { timeout: 5000 }); await sp.locator("[data-gb-go]").click(); const target = new URL((await req).url()).pathname; assert(poolHrefs.includes(target), "Surprise me goes to a post from the pool: " + target);
    // phone width: no sideways scroll
    await p.goto("file://" + dir + "/home.html");
    // surprise me: a Ctrl-click is left to the browser (a new tab), so this tab stays put
    let navigated = false; p.on("framenavigated", () => { navigated = true; }); await p.locator("[data-gb-surprise] [data-gb-go]").click({ modifiers: ["Control"], noWaitAfter: true }).catch(() => {}); await p.waitForTimeout(400); assert(!navigated, "Ctrl-click on Surprise me does not navigate this tab");
    await p.goto("file://" + dir + "/home.html"); await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(200); assert(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scroll on a phone");
    // without JavaScript
    const q = await (await b.newContext({ javaScriptEnabled: false, viewport: { width: 1200, height: 900 } })).newPage(); await q.goto("file://" + dir + "/home.html");
    assert((await q.locator(".gb-pkg-tv").first().innerText()) === "$600" && await q.locator(".gb-pkg-copy").first().isHidden(), "without scripts the package builder keeps its starting total and hides the copy button");
    assert(await q.locator("[data-gb-deck]").first().locator(".gb-sd-list li:visible").count() === 5, "without scripts the deck lists every card"); assert(/Browse these posts/.test(await q.locator(".gb-sp-more").innerText()) && (await q.locator("[data-gb-go]").getAttribute("href")) === "/blog/", "without scripts the button is a normal link and the pool can be browsed");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M52 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M52 FAIL", e.message); process.exit(1); });
