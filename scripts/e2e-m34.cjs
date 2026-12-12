// Fresh-server script: the settings panel — tabs, two-column grid, button rows with icons, and no scrolling for a typical section.
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Panel"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector('iframe[title="Preview"]');
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-s-hero").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Hero')");
    const tabs = await p.locator(".panel [role=tab]").allInnerTexts(); assert(tabs.join("|") === "Content|Style|Layout|Motion|Advanced", "groups are tabs in order: " + tabs.join(","));
    await p.click(".panel [role=tab]:has-text('Content')"); await p.waitForTimeout(200);
    // the hero has grown to 15 Content fields and scrolls by design; a typical section (call to action) must still fit
    await fr.locator(".gb-s-cta").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Call to action')"); await p.click(".panel [role=tab]:has-text('Content')"); await p.waitForTimeout(200);
    const fits = await p.evaluate(() => { const r = document.querySelector(".right"); return [r.scrollHeight, r.clientHeight]; }); assert(fits[0] <= fits[1] + 2, "a typical section's Content tab fits without scrolling (" + fits.join("/") + ")");
    await fr.locator(".gb-s-hero").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Hero')"); await p.click(".panel [role=tab]:has-text('Content')"); await p.waitForTimeout(200);
    const two = await p.evaluate(() => { const top = (t) => { const l = [...document.querySelectorAll(".fgrid label")].find((e) => e.textContent.trim().startsWith(t)); return l ? Math.round(l.getBoundingClientRect().top) : -1; }; const a = top("Primary label"), c = top("Primary link"); return a > 0 && Math.abs(a - c) < 3; }); assert(two, "short fields sit two to a row");
    // button rows commit settings
    await p.click(".panel [role=tab]:has-text('Layout')"); await p.click(".panel [role=radio][aria-label='Layout: image-left']"); await fr.locator(".gb-hl-image-left").first().waitFor({ timeout: 8000 }); assert((await p.locator(".panel [role=radio][aria-label='Layout: image-left']").getAttribute("aria-checked")) === "true", "a picture-position button changes the layout and shows as selected");
    await p.click(".panel [role=radio][aria-label='Align: left']").catch(() => {}); 
    assert((await p.locator(".panel [role=radiogroup] svg").count()) > 0, "formatting options use icons");
    // the chosen tab is remembered across sections and reloads
    await fr.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Feature grid')");
    assert((await p.locator(".panel [role=tab][aria-selected=true]").innerText()).trim() === "Layout", "the selected tab stays when another section is selected");
    await p.click(".panel [role=radio][aria-label='Width: wide']"); await p.waitForTimeout(600); assert((await p.locator(".panel [role=radio][aria-label='Width: wide']").getAttribute("aria-checked")) === "true", "width is a row of buttons too");
    // keyboard
    await p.focus(".panel [role=radio][aria-label='Width: narrow']"); await p.keyboard.press("Enter"); await p.waitForTimeout(600); assert((await p.locator(".panel [role=radio][aria-label='Width: narrow']").getAttribute("aria-checked")) === "true", "a button row works from the keyboard");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M34 PASS");
  } finally { await b.close(); }
})().catch((e) => { console.error("E2E-M34 FAIL", e.message); process.exit(1); });
