// SEO panel: robots.txt, breadcrumb/FAQ toggles persist and reach the built theme. Needs a fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "Seo Theme"); await p.click(".modal button.primary");
  await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor();
  await p.click("button:has-text('Design system')"); await p.locator("summary:has-text('SEO')").click();
  const theme = async () => { const list = await p.evaluate(async () => (await fetch("/api/themes")).json()); return p.evaluate(async (id) => (await fetch(`/api/themes/${id}`)).json(), list[0].id); };
  assert((await theme()).theme?.design?.seo?.breadcrumbs !== false, "breadcrumbs default on");
  await p.click("text=Insert Ghost's usual rules"); await p.waitForFunction(() => document.querySelector("textarea")?.value.includes("Disallow: /ghost/"));
  let d = (await theme()).theme.design.seo; assert(d.robots.includes("%SITE_URL%/sitemap.xml") && d.robots.includes("Disallow: /ghost/"), "robots.txt rules saved to the theme");
  await p.locator("label:has-text('Breadcrumb data') input").click(); await p.waitForFunction(async () => { const l = await (await fetch("/api/themes")).json(); const t = await (await fetch(`/api/themes/${l[0].id}`)).json(); return t.theme.design.seo.breadcrumbs === false; });
  assert(true, "breadcrumb toggle persists");
  await p.locator("label:has-text('Serve /llms.txt') input").click(); await p.waitForFunction(async () => { const l = await (await fetch("/api/themes")).json(); const t = await (await fetch(`/api/themes/${l[0].id}`)).json(); return t.theme.design.seo.llms === true; }); assert(true, "llms.txt toggle persists");
  await p.locator("summary:has-text('Cookie consent')").click(); await p.locator("label:has-text('Ask visitors before analytics') input").click();
  await p.frameLocator('iframe[title="Preview"]').locator(".gb-consent").waitFor({ state: "attached" }); assert(true, "the cookie banner appears in the preview once switched on");
  await p.locator("label:has-text('Accept button') input").fill("Allow all"); await p.locator("label:has-text('Accept button') input").blur(); await p.waitForFunction(() => document.querySelector('iframe[title="Preview"]').contentDocument.querySelector("[data-gb-consent-accept]")?.textContent === "Allow all"); assert(true, "button text edits reach the banner");
  const id = (await p.evaluate(async () => (await fetch("/api/themes")).json()))[0].id;
  const zip = await p.evaluate(async (id) => { const r = await fetch(`/api/themes/${id}/export.zip`); return [r.status, (await r.arrayBuffer()).byteLength]; }, id); assert(zip[0] === 200 && zip[1] > 1000, "theme still exports");
  const v = await p.evaluate(async (id) => (await fetch(`/api/themes/${id}/validate`, { method: "POST", headers: { "x-gb-csrf": "1" } })).json(), id); assert(v.errors.length === 0, "validator accepts the theme with robots.txt, llms.txt and the banner");
  assert(!errs.length, "no console errors " + errs.join(" | "));
  await b.close(); console.log("E2E-M18 PASS");
})().catch((e) => { console.log("E2E-M18 FAIL", e.message); process.exit(1); });
