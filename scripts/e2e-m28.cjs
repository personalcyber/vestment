// Fresh-server script: the section library is grouped and sorted, a single click adds nothing, and a double-click adds below the selected section.
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const ctx0 = await b.newContext({ viewport: { width: 1400, height: 900 } });
  // Plain-http LAN addresses are not secure contexts: crypto.randomUUID does not exist there. Adding a section must still work.
  await ctx0.addInitScript(() => { Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true }); });
  const p = await ctx0.newPage();
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Lib"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
    await p.waitForSelector('iframe[title="Preview"]');
    const rows = async () => (await p.locator("ul.sections > li:has(.grip) > span:nth-child(2)").allInnerTexts());
    const before = await rows();
    await p.click("summary:has-text('Add section')");
    await p.locator(".add-group > summary").first().waitFor();
    const heads = (await p.locator(".add-group > summary").allInnerTexts()).map((h) => h.replace(/\s*\d+$/, ""));
    assert(heads[0].toLowerCase() === "hero" && heads.map((h) => h.toLowerCase()).includes("events"), "library is grouped, Hero first: " + heads.join(", "));
    const groups = await p.locator(".add-group").evaluateAll((els) => els.map((el) => [...el.querySelectorAll(".add-row > button:first-child")].map((b) => b.textContent)));
    assert(groups.every((g) => g.join("|") === [...g].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })).join("|")), "each group is sorted alphabetically");
    assert((await p.locator(".add-hint").innerText()).includes("at the end"), "with nothing selected the hint says at the end");
    await p.click(".add-group:has(> summary:text-matches('^Info')) > summary"); await p.waitForTimeout(200);
    assert((await p.locator(".add button:has(> span:text-is('FAQ'))").count()) === 0 || !(await p.locator(".add button:has(> span:text-is('FAQ'))").isVisible()), "collapsing a group hides its sections");
    await p.click("text=Expand all"); await p.waitForTimeout(200);
    assert(await p.locator(".add button:has(> span:text-is('FAQ'))").isVisible(), "Expand all shows them again");
    await p.click("text=Collapse all"); await p.waitForTimeout(200);
    assert((await p.locator(".add-group[open]").count()) === 0, "Collapse all closes every group");
    assert(JSON.parse(await p.evaluate(() => localStorage.getItem("gb-closed-groups"))).length > 5, "collapsed state is saved in the browser");
    await p.click("text=Expand all"); await p.waitForTimeout(200);
    await p.click(".add button:has(> span:text-is('FAQ'))"); await p.waitForTimeout(700);
    assert((await rows()).length === before.length, "a single click does not add a section");
    await p.locator("ul.sections > li:has(.grip) > span:nth-child(2)").first().click();
    assert((await p.locator(".add-hint").innerText()).includes("below"), "with a section selected the hint says below it");
    await p.dblclick(".add button:has(> span:text-is('FAQ'))"); await p.waitForTimeout(900);
    const after = await rows();
    assert(after.length === before.length + 1 && /FAQ/.test(after[1]), "double-click adds FAQ directly below the selected first section: " + after.join(" / "));
    await p.dblclick(".add button:has(> span:text-is('Stats'))"); await p.waitForTimeout(900);
    const after2 = await rows();
    assert(/Stats/.test(after2[2]), "the new section becomes the selection, so the next one goes below it: " + after2.join(" / "));
    const n = (await rows()).length; await p.click(".add-row:has(button:has(> span:text-is('Spacer'))) .add-plus").catch(() => p.click(".add-row .add-plus >> nth=0")); await p.waitForTimeout(900);
    assert((await rows()).length === n + 1, "the + button adds with a single click (for touch screens)");
    console.log("E2E-M28 PASS");
  } catch (e) { console.log("E2E-M28 FAIL " + e.message); process.exitCode = 1; } finally { await b.close(); }
})();
