// Scheduled deploy: the "Keep this site up to date" block in the Deploy dialog. Spawns its own server and a mock Ghost.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const ghost = http.createServer((req, res) => { req.on("data", () => {}); req.on("end", () => { res.setHeader("content-type", "application/json");
    if (req.url.includes("/themes/") && req.method === "GET") return res.end(JSON.stringify({ themes: [{ name: "casper", active: true }] }));
    res.end(JSON.stringify({ site: { title: "Mock", version: "5.0" }, settings: [], themes: [{ name: "ok" }] })); }); });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m60-")); const port = 4860; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 950 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Live"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    const hdr = { "x-gb-csrf": "1", "content-type": "application/json" };
    const sites = await (await p.request.get(`${app}/api/sites`, { headers: hdr })).json();
    const t = await (await p.request.post(`${app}/api/themes`, { headers: hdr, data: { name: "Calendar site", siteId: sites[0].id } })).json();
    await p.goto(app + "/#/theme/" + t.id).catch(() => {}); await p.reload();
    if (!(await p.locator("button:is(.primary,.ui-btn--primary):has-text('Deploy')").count())) { await p.click("text=Calendar site"); }
    await p.click("button:is(.primary,.ui-btn--primary):has-text('Deploy')");
    const box = p.locator("fieldset.autodeploy"); await box.waitFor();
    assert(!(await box.locator("input[type=checkbox]").isChecked()), "the schedule starts off");
    await box.locator("input[type=checkbox]").check(); await box.locator('select[aria-label="How often"]').waitFor();
    await box.locator('select[aria-label="How often"]').selectOption("6"); await p.waitForTimeout(300);
    const saved = await (await p.request.get(`${app}/api/themes/${t.id}/auto-deploy`, { headers: hdr })).json();
    assert(saved.enabled === true && saved.everyHours === 6 && saved.mode === "pinned", "choices are saved on the server: " + JSON.stringify(saved));
    await p.screenshot({ path: path.join(tmp, "autodeploy.png") });
    await box.locator("button:has-text('Run now')").click(); await box.locator("text=Skipped").waitFor();
    assert(/by hand/.test(await box.innerText()), "pinned mode with no manual deploy yet says to deploy by hand first");
    await p.reload(); await p.click("button:is(.primary,.ui-btn--primary):has-text('Deploy')"); await p.locator("fieldset.autodeploy").waitFor();
    assert(await p.locator("fieldset.autodeploy input[type=checkbox]").isChecked(), "the schedule is still on after a reload");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M60 PASS  (screens in " + tmp + ")");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); }
})().catch((e) => { console.error("E2E-M60 FAIL", e.message); process.exit(1); });
