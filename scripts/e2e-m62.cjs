// Editor dialogs (docs/DESIGN-STANDARD.md): Escape, focus trap, focus restore, layer stacking, backdrop click, and no native confirm/prompt.
// Needs a fresh server on 4747. Run from the repo root after `npm run build:web`.
const { chromium } = require("playwright");
const { answer } = require("./ui-dialogs.cjs");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  p.on("dialog", (d) => { errs.push("native " + d.type() + " dialog: " + d.message()); d.dismiss(); });
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Dialog Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor();
  const inDialog = () => p.evaluate(() => !!document.activeElement && !!document.activeElement.closest("[role=dialog],[role=alertdialog]"));
  const open = () => p.locator(".modal").count();

  // 1. a modal: labelled, focus moves in, Tab never leaves, Escape closes, focus returns to the opener
  const history = p.locator("button:has-text('History')").first();
  await history.focus(); await history.click(); await p.waitForSelector(".modal");
  const card = p.locator(".modal > .card").first();
  assert((await card.getAttribute("role")) === "dialog" && (await card.getAttribute("aria-modal")) === "true" && !!(await card.getAttribute("aria-label")), "a dialog is labelled and aria-modal");
  assert(await inDialog(), "focus moves into the dialog on open");
  for (let i = 0; i < 12; i++) { await p.keyboard.press("Tab"); if (!(await inDialog())) break; }
  assert(await inDialog(), "Tab cycles inside the dialog and never reaches the page behind");
  for (let i = 0; i < 12; i++) { await p.keyboard.press("Shift+Tab"); if (!(await inDialog())) break; }
  assert(await inDialog(), "Shift+Tab cycles inside too");
  await p.keyboard.press("Escape"); await p.waitForSelector(".modal", { state: "detached" });
  assert(await p.evaluate(() => document.activeElement && document.activeElement.textContent.includes("History")), "Escape closes it and focus returns to the button that opened it");

  // 2. backdrop: a click outside closes; a drag that starts inside and ends outside does not
  await history.click(); await p.waitForSelector(".modal");
  const bx = await card.boundingBox();
  await p.mouse.move(bx.x + 20, bx.y + 20); await p.mouse.down(); await p.mouse.move(3, 3); await p.mouse.up();
  assert((await open()) === 1, "dragging out of the dialog (text selection) does not close it");
  await p.mouse.click(3, 3); await p.waitForSelector(".modal", { state: "detached" });
  assert((await open()) === 0, "clicking the backdrop closes it");

  // 3. stacking: a prompt opens above the dialog; Escape closes only the top layer
  await history.click(); await p.waitForSelector(".modal");
  await p.click("button:has-text('Save a version now')"); await p.waitForSelector("[data-ui-ask=prompt]");
  const depths = await p.evaluate(() => [...document.querySelectorAll(".modal")].map((m) => m.getAttribute("data-depth")));
  assert(depths.join() === "0,1", "the prompt stacks above the dialog (depth 0 then 1): " + depths.join());
  await p.keyboard.press("Escape"); await p.waitForSelector("[data-ui-ask]", { state: "detached" });
  assert((await open()) === 1, "Escape closes only the top layer; the dialog under it stays open");

  // 4. prompt then confirm, with cancel and accept
  await p.click("button:has-text('Save a version now')"); await answer(p, "first");
  await p.waitForSelector("text=first");
  await p.locator("li", { hasText: "first" }).locator("button:has-text('Restore')").click(); await p.waitForSelector("[role=alertdialog]");
  assert((await p.locator("[role=alertdialog] [data-ui-ok]").textContent()).trim() === "Restore", "the confirm button says what it does");
  await answer(p, undefined, { cancel: true });
  assert((await open()) === 1 && (await p.locator("text=first").count()) >= 1, "Cancel dismisses the confirm and changes nothing");
  await p.locator("li", { hasText: "first" }).locator("button:has-text('Restore')").click(); await answer(p);
  // 5. non-modal layers: the assistant panel, a context menu and the icon popover close on Escape and give focus back; menus take arrow keys
  while ((await open()) > 0) { await p.keyboard.press("Escape"); await p.waitForTimeout(150); }
  const asst = p.locator("button[title=Assistant]"); await asst.focus(); await asst.click(); await p.waitForSelector("aside.assistant");
  await p.keyboard.press("Escape"); await p.waitForSelector("aside.assistant", { state: "detached" });
  assert(await p.evaluate(() => document.activeElement?.getAttribute("title") === "Assistant"), "Escape closes the assistant and focus returns to its button");
  await p.locator("ul.sections > li:has(.grip)").first().click({ button: "right" }); await p.waitForSelector("ul.ctx[role=menu]");
  assert(await p.evaluate(() => document.activeElement?.getAttribute("role") === "menuitem"), "a menu puts focus on its first item");
  const first = await p.evaluate(() => document.activeElement.textContent);
  await p.keyboard.press("ArrowDown"); assert(await p.evaluate((f) => document.activeElement?.getAttribute("role") === "menuitem" && document.activeElement.textContent !== f, first), "ArrowDown moves to the next menu item");
  await p.keyboard.press("End"); await p.keyboard.press("Home"); assert(await p.evaluate((f) => document.activeElement.textContent === f, first), "End then Home returns to the first item");
  await p.keyboard.press("Escape"); await p.waitForSelector("ul.ctx", { state: "detached" });
  assert((await open()) === 0, "Escape closes the menu");
  await p.locator("ul.sections > li:has(.grip)").first().click(); await p.waitForSelector(".iconpick-btn");
  const ib = p.locator(".iconpick-btn").first(); await ib.focus(); await ib.click(); await p.waitForSelector(".iconpick-pop");
  await p.keyboard.press("Escape"); await p.waitForSelector(".iconpick-pop", { state: "detached" });
  assert(await p.evaluate(() => document.activeElement?.classList.contains("iconpick-btn")), "Escape closes the icon popover and focus returns to its button");
  // 6. shortcuts: keys typed inside a dialog never reach the page behind; "?" opens the sheet, which lists what the handler does
  const rowsN = () => p.locator("ul.sections > li:has(.grip)").count(); const n0 = await rowsN();
  await p.locator("ul.sections > li:has(.grip)").first().click(); await p.locator("button:has-text('History')").first().click(); await p.waitForSelector(".modal");
  await p.keyboard.press("Tab"); await p.keyboard.press("Backspace"); await p.keyboard.press("Delete"); await p.keyboard.press("Control+z"); await p.waitForTimeout(400);
  assert((await rowsN()) === n0, "Delete, Backspace and Undo typed inside a dialog leave the page behind alone");
  await p.keyboard.press("Escape"); await p.waitForSelector(".modal", { state: "detached" });
  await p.locator("button[aria-label='Keyboard shortcuts']").click(); await p.waitForSelector(".keys");
  const sheet = (await p.locator(".keys").innerText());
  assert(/Delete \/ Backspace/.test(sheet) && /Ctrl\/⌘ \+ Z/.test(sheet) && /Esc/.test(sheet), "the shortcuts sheet lists Delete / Backspace, Undo and Esc");
  await p.keyboard.press("Escape"); await p.waitForSelector(".modal", { state: "detached" });
  assert(errs.length === 0, "no page errors and no native dialogs: " + errs.join(" | "));
  await b.close(); console.log("m62 done");
})().catch((e) => { console.error(e); process.exit(1); });
