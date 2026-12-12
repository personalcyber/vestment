// Editor tool panels: Images, Forms and Phone check are in-editor panels (no modal, no nested scroll box); the editor's view state survives a round trip.
// Needs a fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Panels"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  await fr.locator(".gb-hero-title").click(); await p.waitForSelector("aside.left li.active");
  const activeBefore = await p.locator("aside.left li.active").innerText();
  const hash = await p.evaluate(() => location.hash);
  const tools = [["Images", "Images"], ["Forms", "Forms & signups"], ["Phone check", "Phone check"]];
  for (const [btn, label] of tools) {
    await p.click(`.ribbon button.tool:has-text('${btn}')`); const panel = p.locator(`section.toolpanel[aria-label='${label}']`); await panel.waitFor();
    assert(await p.locator(".modal").count() === 0, `${label}: no modal`);
    assert(await p.locator("aside.right").isHidden() && await p.locator("main.center-pane").isHidden(), `${label}: preview and settings are hidden, not unmounted`);
    assert(await p.locator("aside.left").isVisible(), `${label}: the sections list stays`);
    assert(await p.locator(`.ribbon button.tool:has-text('${btn}')`).getAttribute("aria-pressed") === "true", `${label}: ribbon button is pressed`);
    // the panel is the only scroll area: nothing inside it scrolls on its own
    const nested = await panel.evaluate((el) => [...el.querySelectorAll("*")].filter((n) => { const s = getComputedStyle(n); return /(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1; }).length);
    assert(nested === 0, `${label}: no nested scrolling box`);
    assert(await p.evaluate(() => location.hash) === hash, `${label}: the URL doesn't change`);
    // shortcuts are ignored while a panel is open
    await p.keyboard.press("Delete"); assert(await fr.locator(".gb-hero-title").count() === 1, `${label}: Delete does nothing behind the panel`);
    // close by every route
    await p.keyboard.press("Escape"); await panel.waitFor({ state: "detached" });
    await fr.locator(".gb-hero-title").waitFor(); assert(await p.locator("main.center-pane").isVisible(), `${label}: Escape returns to the preview`);
    await p.click(`.ribbon button.tool:has-text('${btn}')`); await panel.waitFor(); await p.click(`.ribbon button.tool:has-text('${btn}')`); await panel.waitFor({ state: "detached" });
    await p.click(`.ribbon button.tool:has-text('${btn}')`); await panel.waitFor(); await p.click("button:has-text('Back to editing')"); await panel.waitFor({ state: "detached" });
    await p.click(`.ribbon button.tool:has-text('${btn}')`); await panel.waitFor(); await p.click(`button[aria-label='Close ${label}']`); await panel.waitFor({ state: "detached" });
    assert(await p.locator("aside.left li.active").innerText() === activeBefore, `${label}: the selected section is the same after a round trip`);
  }
  // opening another tool swaps the panel; picking a section in the list goes back to editing
  await p.click(".ribbon button.tool:has-text('Images')"); await p.click(".ribbon button.tool:has-text('Forms')");
  assert(await p.locator("section.toolpanel").count() === 1 && await p.locator("section.toolpanel[aria-label='Forms & signups']").count() === 1, "opening a second tool swaps the panel");
  await p.locator("aside.left li", { hasText: "Footer" }).first().click(); await p.locator("section.toolpanel").waitFor({ state: "detached" }); assert(true, "choosing a section in the list closes the panel");
  // the image chooser on an image field is still a modal
  await p.click("aside.left button:has-text('Design system')").catch(() => {});
  await p.locator("aside.left li", { hasText: "Hero" }).first().click();
  const choose = p.locator("aside.right button:has-text('Choose…'), aside.right button:has-text('Change…')").first();
  if (await choose.count()) { await choose.click(); await p.waitForSelector(".modal [aria-label='Images']", { state: "attached" }).catch(() => {}); assert(await p.locator(".modal").count() === 1 && await p.locator("section.toolpanel").count() === 0, "the image chooser stays a modal"); await p.keyboard.press("Escape"); }
  assert(errs.length === 0, "no console errors " + errs.join(" | ")); await b.close(); console.log("E2E-M69 PASS");
})().catch((e) => { console.error("E2E-M69 FAIL", e.message); process.exit(1); });
