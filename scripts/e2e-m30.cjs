// Fresh-server script: copy a section and a list item in one theme, paste them into another theme (clipboard survives leaving the editor).
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 800 } })).newPage();
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    const mk = async (name) => { await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', name); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.waitForSelector('iframe[title="Preview"]'); };
    await mk("Source theme");
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-s-cta").waitFor();
    // edit the CTA title, then copy the section with the keyboard
    await fr.locator(".gb-s-cta").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Call to action')");
    const title = p.locator('.panel label:text-is("Title") input').first(); await title.fill("Copied headline"); await title.blur();
    await fr.locator(".gb-cta h2, .gb-cta h1, .gb-cta h3", { hasText: "Copied headline" }).first().waitFor({ timeout: 8000 });
    await p.click(".panel h2"); await p.keyboard.press("Control+c"); await p.waitForSelector("text=Section copied");
    // copy a list item from the features section
    await fr.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Feature grid')");
    await p.locator(".panel .arr-item summary").first().click(); const first = await p.locator(".panel .arr-item").first().locator("input").first().inputValue();
    await p.locator(".panel .arr-item .acts2 button[title^='Copy this item']").first().click({ force: true }); await p.waitForSelector(".panel button:has-text('Paste item')");
    assert(true, "the item copy offers Paste item in the same list: " + first);
    // leave for the dashboard and open a different theme
    await p.click("text=← Themes").catch(async () => { await p.goBack(); });
    await mk("Target theme");
    await p.waitForSelector(".gb-s-cta", { state: "attached", timeout: 3000 }).catch(() => {});
    const fr2 = p.frameLocator('iframe[title="Preview"]'); await fr2.locator(".gb-s-cta").first().waitFor();
    const before = await fr2.locator(".gb-s-cta").count();
    await fr2.locator(".gb-s-cta").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Call to action')");
    await p.click(".panel h2"); await p.keyboard.press("Control+v");
    await fr2.locator(".gb-cta h2, .gb-cta h1, .gb-cta h3", { hasText: "Copied headline" }).first().waitFor({ timeout: 8000 });
    assert((await fr2.locator(".gb-s-cta").count()) === before + 1, "the copied section was pasted into the other theme with its edits");
    // paste the item into the other theme's feature list
    await fr2.locator(".gb-s-features").first().click({ position: { x: 5, y: 5 } }); await p.waitForSelector(".panel h2:has-text('Feature grid')");
    const n0 = await p.locator(".panel .arr-item").count(); await p.click(".panel button:has-text('Paste item')"); await p.waitForTimeout(800);
    assert((await p.locator(".panel .arr-item").count()) === n0 + 1, "the copied item was pasted into the other theme's list");
    console.log("M30 OK");
  } catch (e) { await p.screenshot({ path: "/tmp/m30-fail.png" }).catch(() => {}); console.error(e.message); process.exitCode = 1; } finally { await b.close(); }
})();
