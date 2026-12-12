// Fresh-server script: editing a section in the sidebar keeps the sidebar groups/items open and the preview where it was.
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 700 } })).newPage();
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Keep place"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
    await p.waitForSelector('iframe[title="Preview"]');
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-s-cta").waitFor();
    // make the page long, then scroll to the call to action and select it
    for (let i = 0; i < 3; i++) { await p.click("summary:has-text('Add section')"); await p.locator(".add button:has(> span:text-is('Spacer'))").first().dblclick().catch(() => {}); }
    await p.waitForTimeout(800);
    const scrollY = () => p.evaluate(() => document.querySelector('iframe[title="Preview"]').contentWindow.scrollY);
    const ctaTop = () => p.evaluate(() => document.querySelector('iframe[title="Preview"]').contentDocument.querySelector(".gb-s-cta").getBoundingClientRect().top);
    await fr.locator(".gb-s-cta").scrollIntoViewIfNeeded(); await p.evaluate(() => { const w = document.querySelector('iframe[title="Preview"]').contentWindow; w.scrollBy(0, 120); });
    await fr.locator(".gb-s-cta .gb-cta, .gb-s-cta").first().click({ position: { x: 5, y: 5 } });
    await p.waitForSelector(".panel h2:has-text('Call to action')");
    const y0 = await scrollY(), t0 = await ctaTop(); assert(y0 > 200, "the preview is scrolled down (" + Math.round(y0) + "px)");
    // edit the title on the Content tab, then the background on the Style tab: the tab chosen stays chosen
    const open = () => p.locator(".panel [role=tab][aria-selected=true]").allInnerTexts();
    await p.click(".panel [role=tab]:has-text('Content')"); await p.waitForTimeout(200);
    assert((await open()).join("").includes("Content"), "the Content tab is selected: " + (await open()).join(","));
    const title = p.locator('.panel label:text-is("Title") input').first(); await title.fill("Edited headline"); await title.blur();
    await fr.locator(".gb-cta h2, .gb-cta h1, .gb-cta h3", { hasText: "Edited headline" }).first().waitFor({ timeout: 8000 });
    await p.waitForTimeout(800);
    assert((await open()).join("").includes("Content"), "the tab stays selected after the edit: " + (await open()).join(","));
    const y1 = await scrollY(), t1 = await ctaTop();
    assert(Math.abs(t1 - t0) < 4, `the selected section stays at the same place on screen (${Math.round(t0)} -> ${Math.round(t1)})`);
    assert(y1 > 200, "the preview did not jump back to the top (" + Math.round(y1) + "px)");
    // a second edit in a different group keeps working and keeps the place
    await p.click(".panel [role=tab]:has-text('Style')"); await p.waitForTimeout(200);
    const bg0 = await p.locator('.panel label:has-text("Background") select').inputValue(); await p.selectOption('.panel label:has-text("Background") select', "surface"); await p.waitForTimeout(1200);
    const t2 = await ctaTop(); assert(Math.abs(t2 - t0) < 4 && (await open()).join("").includes("Style"), "a style change also keeps place and tab (" + Math.round(t2) + ")");
    // undo is an outside change: the panel shows the restored value
    await p.click(".panel h2"); await p.keyboard.press("Control+z"); await p.waitForTimeout(1200);
    assert((await p.locator('.panel label:has-text("Background") select').inputValue()) === bg0, "undo refreshes the panel (back to " + bg0 + ")");
    // list items: the one being edited stays open
    await fr.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Feature grid')");
    await p.click(".panel [role=tab]:has-text('Content')"); await p.locator(".panel .arr-item > summary").first().click(); await p.waitForTimeout(200);
    const itemTitle = p.locator(".panel .arr-item[open] input").first(); await itemTitle.fill("Renamed item"); await itemTitle.blur(); await p.waitForTimeout(1200);
    assert((await p.locator(".panel .arr-item[open]").count()) === 1, "the list item being edited stays open");
    console.log("E2E-M29 PASS");
  } catch (e) { console.log("E2E-M29 FAIL " + e.message); process.exitCode = 1; } finally { await b.close(); }
})();
