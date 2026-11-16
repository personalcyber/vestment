// Self-contained browser test: catalog import + deploy, dashboard (search/favorite/live badge), Ghost settings.
// Run from the repo root after `npm run build:web`: node scripts/e2e-m2c.cjs
const { chromium } = require("playwright");
const http = require("node:http"); const { spawn, execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m2c-"));
(async () => {
  // 1. fixture: a valid Ghost theme wrapped like a GitHub archive
  const fixture = path.join(tmp, "source.zip");
  execFileSync("npx", ["tsx", "-e", `
    import { buildTheme, createTheme } from "@ghost-editor/core"; import { zipSync, strToU8 } from "fflate"; import { writeFileSync } from "node:fs";
    const o = {}; for (const [k, v] of buildTheme(createTheme("Mirror Theme", "mirror-theme")).files) o["Source-main/" + k] = typeof v === "string" ? strToU8(v) : v;
    writeFileSync(${JSON.stringify(fixture)}, zipSync(o));`], { stdio: "inherit" });
  const mirror = http.createServer((req, res) => { res.setHeader("content-type", "application/zip"); res.end(fs.readFileSync(fixture)); });
  const seen = [];
  const ghost = http.createServer(async (req, res) => {
    const ch = []; for await (const c of req) ch.push(c); seen.push({ m: req.method, u: req.url, body: Buffer.concat(ch).toString("latin1") }); res.setHeader("content-type", "application/json");
    if (req.method === "GET" && req.url.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "casper", active: true }] }));
    if (req.method === "GET" && req.url.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "Old Title" }, { key: "description", value: "Old desc" }, { key: "accent_color", value: "#112233" }] }));
    res.end("{}");
  });
  for (const s of [mirror, ghost]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const mirrorUrl = `http://127.0.0.1:${mirror.address().port}`, ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const port = 4801; const base = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data"), GHOSTBUILDER_CATALOG_BASE: mirrorUrl }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }

  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/status of 409/.test(m.text()) && errs.push(m.text()));
  p.on("dialog", (d) => d.accept()); // confirm() prompts: replace live theme / delete
  try {
    await p.goto(base);
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
    await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', ghostUrl);
    await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");

    // catalog import + deploy as-is
    await p.locator("li", { hasText: "Ghost's default modern theme" }).locator("button:has-text('Import')").click();
    await p.waitForSelector("button:has-text('Re-import')"); const lbl = await p.locator("li", { hasText: "Ghost's default modern theme" }).locator("button").allInnerTexts(); assert(lbl.includes("Re-import"), "catalog shows Source as imported: " + JSON.stringify(lbl));
    await p.locator("h3:has-text('Imported themes') + ul button:has-text('Deploy')").click();
    await p.waitForSelector("text=Deployed Source to Mock");
    assert(seen.some((r) => r.u.includes("/themes/upload") && r.body.includes("package.json")), "imported theme uploaded to Ghost");
    assert(seen.some((r) => r.m === "PUT" && r.u.includes("/themes/mirror-theme/activate")), "imported theme activated after the live-theme confirmation");

    // editable theme: create, favorite, search, live badge
    await p.fill('input[placeholder="New theme name"]', "Zeta Theme"); await p.selectOption("form.row select", { label: "Mock" }); await p.click("button:has-text('Create')");
    await p.waitForSelector("iframe");
    // open Ghost settings while in the editor
    await p.click("button:has-text('Ghost settings')"); await p.waitForSelector("input[value='Old Title']");
    await p.locator("label:has-text('Site title') input").fill("Brand New Title"); await p.click(".card.wide >> button:has-text('Save (1)')"); await p.waitForSelector("text=Saved 1 setting(s) to Ghost");
    const put = seen.filter((r) => r.m === "PUT" && r.u.includes("/settings/")).pop();
    assert(put.body.includes("Brand New Title") && !put.body.includes("description"), "only the changed Ghost setting was sent");
    await p.click("button:has-text('← Themes')");
    await p.fill('input[placeholder="New theme name"]', "Alpha Theme"); await p.click("button:has-text('Create')"); await p.waitForSelector("iframe"); await p.click("button:has-text('← Themes')");
    const names = async () => { await p.waitForSelector(".page .card li button.link"); await p.waitForTimeout(250); return p.locator(".page .card").first().locator("li button.link").allInnerTexts(); };
    { const n = await names(); assert(JSON.stringify(n) === JSON.stringify(["Alpha Theme", "Zeta Theme"]), "themes listed most-recent first: " + JSON.stringify(n)); }
    await p.selectOption('select[aria-label="Sort"]', "name"); await p.waitForTimeout(100); assert((await names())[0] === "Alpha Theme", "sorting by name works");
    await p.locator("li", { hasText: "Zeta Theme" }).locator("button.heart").click(); await p.waitForTimeout(300);
    assert((await names())[0] === "Zeta Theme", "favorited theme floats to the top");
    await p.fill('input[aria-label="Search themes"]', "alp"); assert(JSON.stringify(await names()) === JSON.stringify(["Alpha Theme"]), "search filters the list"); await p.fill('input[aria-label="Search themes"]', "");
    // deploy Zeta via the API from the page, then the dashboard should say where it is live
    await p.evaluate(async () => { const t = (await (await fetch("/api/themes")).json()).find((x) => x.name === "Zeta Theme"); await fetch(`/api/themes/${t.id}/deploy`, { method: "POST", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ confirmReplace: true }) }); });
    await p.reload(); await p.waitForSelector("text=live on Mock"); assert((await p.locator("li", { hasText: "Zeta Theme" }).innerText()).includes("live on Mock"), "dashboard shows the theme that is live and where");
    assert(!(await p.locator("li", { hasText: "Alpha Theme" }).innerText()).includes("live on"), "other themes are not marked live");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M2C PASS");
  } finally { await b.close(); srv.kill(); mirror.close(); ghost.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M2C FAIL", e.message); process.exit(1); });
