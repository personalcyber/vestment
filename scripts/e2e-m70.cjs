// Spam folder in the Forms panel: a post without the time check is stored as spam, shows under Spam with its reason, and can be restored or deleted.
// Needs a fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Spam"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor();
  const api = (m, path, body) => ctx.request.fetch(base + path, { method: m, headers: { "x-gb-csrf": "1", "content-type": "application/json" }, data: body });
  const theme = (await (await api("GET", "/api/themes")).json()).find((t) => t.name === "Spam");
  const added = await (await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "contact", settings: {} }] })).json();
  const id = added.theme.pages.home.at(-1).settings.formId;
  const post = (body) => ctx.request.fetch(`${base}/f/${id}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, data: body });
  assert((await post({ name: "Bot", email: "bot@example.com", message: "buy now" })).status() === 200, "a flagged post still gets a success answer");
  await p.reload(); await p.locator("aside.left li").first().waitFor();
  await p.click(".ribbon button.tool:has-text('Forms')"); const panel = p.locator("section.toolpanel[aria-label='Forms & signups']"); await panel.waitFor();
  await panel.locator("button:has-text('View')").first().click();
  assert(await panel.locator("text=1 spam").count() > 0, "the form row shows a spam count");
  await panel.locator("[role=tab]:has-text('Spam')").click(); await panel.locator("td:has-text('No time check')").waitFor(); assert(true, "the Spam tab lists the entry with its reason");
  await panel.locator("button:has-text('Not spam')").click(); await panel.locator("text=No spam.").waitFor(); assert(true, "Not spam moves it back");
  await panel.locator("[role=tab]:has-text('Entries')").click(); await panel.locator("button:has-text('Mark as spam')").first().click();
  await panel.locator("[role=tab]:has-text('Spam')").click(); await panel.locator("button:has-text('Delete all spam')").click();
  await p.locator(".modal button:has-text('Delete all spam')").click(); await panel.locator("text=No spam.").waitFor(); assert(true, "Delete all spam empties the folder");
  assert(!errs.length, "no console errors " + errs.join("|")); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
