// Themes on this site: list what is installed, import a theme that carries the manifest as an editable copy, and see that one without it cannot be imported. Spawns its own server and a mock Ghost.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path"); const { zipSync, strToU8 } = require("fflate");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m49-")); const port = 4849; const app = `http://127.0.0.1:${port}`;
  let mineZip = null; const plainZip = zipSync({ "package.json": strToU8("{}") });
  const mock = http.createServer((req, res) => {
    const dl = /\/themes\/([^/]+)\/download\//.exec(req.url || "");
    if (dl) { res.setHeader("content-type", "application/zip"); return res.end(Buffer.from(decodeURIComponent(dl[1]) === "mine" ? mineZip : plainZip)); }
    res.setHeader("content-type", "application/json");
    if ((req.url || "").includes("/themes/") && req.method === "GET") return res.end(JSON.stringify({ themes: [{ name: "casper", active: false }, { name: "mine", active: true }, { name: "plain", active: false }] }));
    res.end(JSON.stringify({ site: { title: "Mock Ghost", url: "http://127.0.0.1" }, settings: [] }));
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r)); const mockUrl = `http://127.0.0.1:${mock.address().port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const H = { "x-gb-csrf": "1", "content-type": "application/json" };
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.waitForSelector("button:has-text('New theme')", { timeout: 15000 });
    const site = await (await p.request.post(`${app}/api/sites`, { headers: H, data: { name: "Garden", ghostUrl: mockUrl, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) } })).json();
    // a theme "built by GhostBuilder": its exported zip is what the mock Ghost serves as the installed theme
    const t = await (await p.request.post(`${app}/api/themes`, { headers: H, data: { name: "Mine", siteId: site.id, template: "blank" } })).json();
    await p.request.post(`${app}/api/themes/${t.id}/commands`, { headers: H, data: { commands: [{ op: "addSection", page: "home", type: "text", settings: { title: "Imported hello", text: "x" } }] } });
    mineZip = new Uint8Array(await (await p.request.get(`${app}/api/themes/${t.id}/export.zip`)).body());
    await p.reload(); await p.waitForSelector("button[aria-label='More actions for Garden']"); await p.click("button[aria-label='More actions for Garden']"); await p.click("text=Themes on this site…");
    await p.waitForSelector("[role=dialog][aria-label='Themes on Garden'] ul[aria-label='Installed themes']");
    const rows = p.locator("[aria-label='Installed themes'] li"); assert((await rows.count()) === 2, "Ghost's own themes are not listed, two of ours are");
    const mine = rows.filter({ hasText: "mine" }); const plain = rows.filter({ hasText: "plain" });
    assert(/Can be imported/.test(await mine.innerText()) && (await mine.locator("button").isEnabled()), "the theme with a manifest can be imported");
    assert(/manifest/i.test(await plain.innerText()) && (await plain.locator("button").isDisabled()), "the theme without one says why it cannot, and its Import button is off");
    await mine.locator("button").click(); await p.waitForFunction(() => /#\/theme\//.test(location.hash), null, { timeout: 15000 });
    const themes = await (await p.request.get(`${app}/api/themes`)).json();
    assert(themes.length === 2 && themes.some((x) => x.name === "Mine 2"), "the import is a second copy (Mine 2); the original is untouched");
    const imported = await (await p.request.get(`${app}/api/themes/${themes.find((x) => x.name === "Mine 2").id}`)).json();
    assert(JSON.stringify(imported.theme).includes("Imported hello") && imported.siteId === site.id, "the copy has the sections and is linked to the site");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs));
    console.log("E2E-M49 PASS");
  } finally { await b.close(); mock.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M49 FAIL", e.message); process.exit(1); });
