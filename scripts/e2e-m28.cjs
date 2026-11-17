// Fresh-server script: the section library is grouped and sorted, a single click adds nothing, and a double-click adds below the selected section.
const { chromium } = require("playwright");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  try {
    await p.goto("http://127.0.0.1:4747/");
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account");
    await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
    await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "Lib"); await p.click(".modal button.primary");
    await p.waitForSelector('iframe[title="Preview"]');
    const rows = async () => (await p.locator("ul.sections > li:has(.grip) > span:nth-child(2)").allInnerTexts());
    const before = await rows();
    await p.click("summary:has-text('Add section')");
    const heads = await p.locator(".add h4").allInnerTexts();
    assert(heads[0].toLowerCase() === "hero" && heads.map((h) => h.toLowerCase()).includes("events"), "library is grouped, Hero first: " + heads.join(", "));
    const groups = await p.locator(".add").evaluate((el) => { const out = []; let cur = null; for (const n of el.children) { if (n.tagName === "H4") { cur = []; out.push(cur); } else if (n.tagName === "BUTTON" && cur) cur.push(n.textContent); } return out; });
    assert(groups.every((g) => g.join("|") === [...g].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })).join("|")), "each group is sorted alphabetically");
    assert((await p.locator(".add-hint").innerText()).includes("at the end"), "with nothing selected the hint says at the end");
    await p.click(".add button:text-is('FAQ')"); await p.waitForTimeout(700);
    assert((await rows()).length === before.length, "a single click does not add a section");
    await p.locator("ul.sections > li:has(.grip) > span:nth-child(2)").first().click();
    assert((await p.locator(".add-hint").innerText()).includes("below"), "with a section selected the hint says below it");
    await p.dblclick(".add button:text-is('FAQ')"); await p.waitForTimeout(900);
    const after = await rows();
    assert(after.length === before.length + 1 && /FAQ/.test(after[1]), "double-click adds FAQ directly below the selected first section: " + after.join(" / "));
    await p.dblclick(".add button:text-is('Stats')"); await p.waitForTimeout(900);
    const after2 = await rows();
    assert(/Stats/.test(after2[2]), "the new section becomes the selection, so the next one goes below it: " + after2.join(" / "));
    console.log("E2E-M28 PASS");
  } catch (e) { console.log("E2E-M28 FAIL " + e.message); process.exitCode = 1; } finally { await b.close(); }
})();
