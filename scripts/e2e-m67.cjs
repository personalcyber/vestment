// Templates and site themes (issue 215): separate Templates and Sites sections; apply makes a copy; save as template; no moving a theme between sites.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
  await p.waitForSelector(".rail");
  const api = (method, path, body) => p.evaluate(async ([m, u, bd]) => { const r = await fetch(u, { method: m, headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: bd ? JSON.stringify(bd) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, path, body]);
  const site = await api("POST", "/api/sites", { name: "Blog", ghostUrl: "https://blog.example", adminKey: "0123456789abcdef01234567:" + "ab".repeat(32) });
  assert(site.status === 201 || site.status === 200, "a site is connected");
  await p.reload(); await p.waitForSelector("#dash-sites"); await p.waitForSelector("#dash-templates");
  assert((await p.locator("#dash-templates h2:has-text('Templates')").count()) === 1 && (await p.locator("#dash-sites h2:has-text('Your sites')").count()) === 1, "Templates and Sites are separate sections");
  assert((await p.locator(".siteswitch option:has-text('moves it here')").count()) === 0, "there is no 'moves it here' re-link option");
  // a new design from the gallery with no site is a template
  await p.click("button:has-text('+ New template')"); await p.fill('input[aria-label="Theme name"]', "Base"); await p.click("button:has-text('Create template from')");
  await p.waitForSelector(".name:has-text('Base')"); assert((await p.locator("button:has-text('Apply to site…')").count()) === 1 && (await p.locator("button:has-text('Deploy')").count()) === 0, "a template offers Apply to site, not Deploy");
  await p.click("button:has-text('← Themes')"); await p.waitForSelector("#dash-templates .themerow:has-text('Base')");
  assert((await p.locator("#dash-templates .themerow:has-text('Base')").count()) === 1, "the template is listed under Templates");
  assert((await p.locator("#dash-sites .sitecard:has-text('Base')").count()) === 0, "…and not on a site card");
  // apply it to the site from the site card
  await p.click("#dash-sites button:has-text('Apply template…')"); await p.selectOption(".modal select", { label: "Base" }); await p.fill(".modal input", "Blog theme"); await p.click(".modal button:has-text('Apply template')");
  await p.waitForSelector(".name:has-text('Blog theme')");
  assert((await p.locator("text=Site copy of template “Base”").count()) === 1, "the copy says which template it came from");
  assert((await p.locator("button:has-text('Deploy')").count()) === 1, "the site copy can be deployed");
  const list = (await api("GET", "/api/themes")).body; const tpl = list.find((t) => t.name === "Base"), copy = list.find((t) => t.name === "Blog theme");
  assert(tpl.siteId === null && copy.siteId === site.body.id && copy.originTemplateId === tpl.id, "the template has no site; the copy is linked and records its origin");
  // editing the copy does not change the template
  await api("POST", `/api/themes/${copy.id}/commands`, { commands: [{ op: "rename", name: "Blog theme v2" }] });
  assert((await api("GET", `/api/themes/${tpl.id}`)).body.theme.name !== "Blog theme v2", "editing the copy leaves the template alone");
  // a linked theme cannot be moved
  assert((await api("PATCH", `/api/themes/${copy.id}`, { siteId: null })).status === 400, "a linked theme cannot be re-linked");
  // save as template from the editor
  await p.click("button.tool[title^='Save a copy']"); await p.fill(".modal input, [role=dialog] input", "Saved from blog"); await p.keyboard.press("Enter");
  await p.waitForFunction(async () => (await (await fetch("/api/themes")).json()).some((t) => t.name === "Saved from blog" && !t.siteId));
  assert(true, "Save as template creates an unlinked template");
  assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await b.close(); console.log("E2E-M67 PASS");
})().catch((e) => { console.log("E2E-M67 FAIL", e.message); process.exit(1); });
