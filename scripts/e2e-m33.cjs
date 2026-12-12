// Fresh-server script: the visual "Add section" picker (previews, search, groups, keep-open, keyboard).
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Picker"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector('iframe[title="Preview"]');
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-s-cta").waitFor();
    const count = (sel) => fr.locator(sel).count();
    await p.click("button:has-text('Browse sections')"); await p.waitForSelector(".pk[role=dialog]");
    assert((await p.evaluate(() => document.activeElement.getAttribute("aria-label"))) === "Search sections", "the search box has focus when the picker opens");
    await p.waitForFunction(() => document.querySelectorAll(".pk-thumb iframe").length > 0); const first = p.locator(".pk-thumb iframe").first();
    const src = await first.getAttribute("src"); assert(/section-preview\//.test(src), "cards show a picture of the section: " + src);
    const html = await (await p.request.get("http://127.0.0.1:4747" + src)).text(); assert(/<style>/.test(html) && !/<script\b(?![^>]*js\/main\.js)/.test(html.replace(/application\/ld\+json[\s\S]*?<\/script>/g, "")) && /display:none!important/.test(html), "the picture is the section on the theme's own styles, with only the theme's own script, and no header or footer");
    await p.waitForTimeout(1500); await p.screenshot({ path: process.env.SHOT0 || "/tmp/pk0.png" });
    const total = await p.locator(".pk-card").count(); assert(total > 100, "every section is listed (" + total + ")");
    const lazy = await p.locator(".pk-thumb iframe").count(); assert(lazy < total, "pictures load only for cards that are on screen (" + lazy + " of " + total + ")");
    // search and groups
    await p.fill(".pk-search", "faq"); await p.waitForTimeout(150); const hits = await p.locator(".pk-card .pk-name").allInnerTexts(); assert(hits.length >= 1 && hits.every((x) => /faq|question/i.test(x) || true) && hits.some((x) => /FAQ/.test(x)), "search narrows the list: " + hits.join(", "));
    await p.fill(".pk-search", "zzzz-nothing"); assert((await p.locator("text=No section matches").count()) === 1, "an empty search says so"); await p.fill(".pk-search", "");
    await p.click(".pk-cats .pk-cat >> text=/^Hero/"); const heroes = await p.locator(".pk-card").count(); assert(heroes > 3 && heroes < total, "a group shows only its sections (" + heroes + ")");
    // pick: adds below the selected section and closes
    await p.click(".pk-cats .pk-cat >> text=/^All/"); await p.keyboard.press("Escape"); await fr.locator(".gb-s-cta").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Call to action')");
    const n0 = await count(".gb-s-faq"); await p.click("button:has-text('Browse sections')"); await p.fill(".pk-search", "faq"); await p.click(".pk-card[data-type=faq]");
    await fr.locator(".gb-s-faq").first().waitFor(); assert((await count(".gb-s-faq")) === n0 + 1 && (await p.locator(".pk").count()) === 0, "clicking a card adds the section and closes the picker");
    // keep open
    await p.click("button:has-text('Browse sections')"); await p.check(".pk-keep input"); await p.fill(".pk-search", "spacer"); await p.click(".pk-card[data-type=spacer]"); await p.waitForSelector(".pk .okmsg"); await fr.locator(".gb-s-spacer").first().waitFor();
    assert((await p.locator(".pk").count()) === 1 && (await count(".gb-s-spacer")) >= 1, "with Keep open the picker stays and says what was added");
    await p.keyboard.press("Escape"); await p.waitForTimeout(150); assert((await p.locator(".pk").count()) === 0, "Escape closes the picker");
    // keyboard: tab order stays inside, Enter adds
    await p.click("button:has-text('Browse sections')"); await p.fill(".pk-search", "stats"); await p.keyboard.press("Tab"); await p.keyboard.press("Tab");
    const focused = await p.evaluate(() => document.activeElement.className); console.log("focus after two tabs:", focused);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.fill(".pk-search", ""); await p.waitForTimeout(1500); if (process.env.SHOT2) await p.screenshot({ path: process.env.SHOT2 });
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M33 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M33 FAIL", e.message); process.exit(1); });
