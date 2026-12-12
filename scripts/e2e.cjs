const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 850 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push("pageerror: " + e.message)); p.on("console", (m) => m.type() === "error" && errs.push("console: " + m.text()));
  await p.goto("http://127.0.0.1:4747/");
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account");
  await p.waitForSelector("text=Save your API token"); await p.click("text=I've saved it");
  await p.waitForSelector("text=Themes");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "E2E Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  await p.waitForSelector('iframe[title="Preview"]');
  const fr = p.frameLocator('iframe[title="Preview"]');
  await fr.locator(".gb-hero-title").waitFor();
  console.log("hero title in preview:", await fr.locator(".gb-hero-title").first().innerText());
  // click-in-place: click the hero in the preview -> settings panel shows Hero
  await fr.locator(".gb-s-hero").first().click();
  await p.waitForSelector(".panel h2:has-text('Hero')");
  const title = p.locator('label:text-is("Title") input').first();
  await title.fill("Edited via UI"); await title.blur();
  await fr.locator(".gb-hero-title", { hasText: "Edited via UI" }).waitFor();
  console.log("edit reflected in preview: yes");
  // design: brand colour
  await p.click("text=Design system…");
  await p.locator('label.color:has-text("Brand") input').fill("#ff0066");
  await p.waitForTimeout(600);
  const brand = await fr.locator("body").evaluate((el) => getComputedStyle(el.ownerDocument.documentElement).getPropertyValue("--gb-brand").trim());
  console.log("brand var in preview:", brand);
  // add + delete + undo
  await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('FAQ')");
  await fr.locator(".gb-s-faq").waitFor(); console.log("faq added");
  await p.click(".sections li.active button[title^='Delete']");
  await p.waitForTimeout(500); console.log("faq count after delete:", await fr.locator(".gb-s-faq").count());
  await p.click("button[title^='Undo']"); await fr.locator(".gb-s-faq").waitFor(); console.log("undo restored faq");
  // validate
  await p.click("button:has-text('Validate')"); await p.waitForSelector(".ui-banner");
  console.log("banner:", (await p.locator(".ui-banner").innerText()).replace(/\n/g, " | "));
  // phone mode screenshot
  await p.selectOption(".bar select:has(option[value=phone])", "phone"); await p.waitForTimeout(500);
  await p.screenshot({ path: "editor.png" });
  console.log("errors:", JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error("E2E FAIL", e.message); process.exit(1); });
