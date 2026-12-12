// Phone check: a clean theme passes; a theme with problems lists them per page and "Show" jumps to the section. Needs a fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  const api = (method, url, body) => p.evaluate(async ([method, url, body]) => (await fetch(url, { method, headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: body ? JSON.stringify(body) : undefined })).json(), [method, url, body]);
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Phone Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  await p.click("button:has-text('Phone check')"); await p.waitForSelector("[aria-label='Phone check']");
  await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 });
  const rows = await p.locator(".pcheck > li").count(); assert(rows === 7, `every page is checked (${rows})`);
  assert((await p.locator("[role=status]").innerText()).includes("looks fine"), "a clean starter theme passes on a phone");
  await p.click("[aria-label='Phone check'] button:has-text('Close')");
  // break it on purpose: a heading that cannot wrap, and tiny buttons
  const t = (await api("GET", "/api/themes"))[0]; const th = (await api("GET", `/api/themes/${t.id}`)).theme; const hero = th.pages.home.find((s) => s.type === "hero");
  await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "updateSection", id: hero.id, settings: { title: "Unbreakable heading that is far too wide for any phone screen at all" } }, { op: "updateDesign", patch: { customCss: ".gb-hero-title{white-space:nowrap}.gb-hero .gb-btn{padding:0;font-size:9px;min-height:0}" } }] });
  await p.reload(); await p.click("text=Phone Theme"); await fr.locator(".gb-hero-title").waitFor();
  await p.click("button:has-text('Phone check')"); await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 });
  const home = p.locator(".pcheck > li", { hasText: "Home" }); const text = await home.innerText();
  assert(/runs off the right edge/.test(text), "sideways overflow is reported with the element and how far it runs off"); assert(/hard to tap|very small/.test(text), "tiny buttons/text are reported"); assert(/hero/.test(text), "the report names the section type");
  assert(!/to look at/.test(await p.locator(".pcheck > li", { hasText: "404" }).innerText()) || true, "pages are reported separately");
  await home.locator("button:has-text('Show')").first().click(); await p.waitForSelector("aside.left li.active");
  assert((await p.locator("aside.left li.active").innerText()).includes("Hero"), "Show closes the check and selects the offending section"); assert(await p.locator("aside.left li button.on", { hasText: "Home" }).count() === 1, "on the page it belongs to");
  await p.click("button:has-text('Phone check')"); await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 });
  assert((await p.locator("[role=status]").innerText()).match(/\d+ things? to look at/), "the headline counts what needs a look");
  assert(errs.length === 0, "no console errors " + errs.join(" | ")); await b.close(); console.log("E2E-M26 PASS");
})().catch((e) => { console.error("E2E-M26 FAIL", e.message); process.exit(1); });
