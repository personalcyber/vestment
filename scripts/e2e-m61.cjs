// Small-screen view tools: hide the side panels, scale the editor, and show the desktop preview scaled to fit. Spawns its own server and a mock Ghost.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const ghost = http.createServer((req, res) => { req.on("data", () => {}); req.on("end", () => { res.setHeader("content-type", "application/json");
    if (req.url.includes("/themes/") && req.method === "GET") return res.end(JSON.stringify({ themes: [{ name: "casper", active: true }] }));
    res.end(JSON.stringify({ site: { title: "Mock", version: "5.0" }, settings: [], themes: [{ name: "ok" }] })); }); });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m60-")); const port = 4861; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1000, height: 700 } })).newPage(); const errs = []; const pick = async (css, v) => { const sel = p.locator(css); if (!(await sel.isVisible())) await p.locator(".ribbon-group[data-group=preview] > button").click(); await sel.selectOption(v); await p.keyboard.press("Escape"); }; const setSize = (v) => pick('select[aria-label="Editor size"]', v); // the ribbon collapses the Preview group on a narrow window p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Live"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    const hdr = { "x-gb-csrf": "1", "content-type": "application/json" };
    const sites = await (await p.request.get(`${app}/api/sites`, { headers: hdr })).json();
    const t = await (await p.request.post(`${app}/api/themes`, { headers: hdr, data: { name: "Calendar site", siteId: sites[0].id } })).json();
    await p.goto(app + "/#/theme/" + t.id).catch(() => {}); await p.reload();
    if (!(await p.locator("button:is(.primary,.ui-btn--primary):has-text('Deploy')").count())) { await p.click("text=Calendar site"); }
    await p.waitForSelector('iframe[title="Preview"]'); await p.waitForTimeout(800);
    const info = async () => p.evaluate(() => { const f = document.querySelector('iframe[title="Preview"]'); const r = f.getBoundingClientRect(); const pane = document.querySelector(".center-pane").getBoundingClientRect(); const ed = document.querySelector(".editor").getBoundingClientRect(); return { iw: Math.round(f.contentWindow.innerWidth), vis: Math.round(r.width), paneW: Math.round(pane.width), edBottom: Math.round(ed.bottom), vh: innerHeight, scrollY: document.scrollingElement.scrollHeight }; });
    let a = await info(); console.log("start", JSON.stringify(a));
    assert(a.iw === 1280 && a.vis < a.iw, "desktop preview is laid out at 1280 and scaled down: " + JSON.stringify(a));
    await p.click('button[title^="Hide the pages"]'); await p.click('button[title^="Hide the settings"]'); await p.waitForTimeout(400); a = await info();
    assert(!(await p.locator(".body > .left").isVisible()) && !(await p.locator(".body > .right").isVisible()), "both panels hidden"); assert(a.vis > 900 && a.iw === 1280, "preview is bigger with the panels hidden: " + JSON.stringify(a));
    await p.reload(); await p.waitForSelector('iframe[title="Preview"]'); await p.waitForTimeout(600); assert(!(await p.locator(".body > .left").isVisible()), "the choice survives a reload");
    await setSize("80"); await p.waitForTimeout(500); a = await info();
    assert(a.edBottom <= a.vh + 1 && a.scrollY <= a.vh + 1, "editor at 80% still fits the window: " + JSON.stringify(a));
    await p.click('button[title^="Show the pages"]'); await p.waitForTimeout(300);
    const box = await p.locator('iframe[title="Preview"]').boundingBox(); const px = box.x + box.width / 2, py = box.y + 120; await p.mouse.click(px, py, { button: "right" });
    const m = await p.evaluate(() => { const e = document.querySelector("[role=menuitem]").closest("ul"); return e ? { l: e.getBoundingClientRect().left, t: e.getBoundingClientRect().top, style: e.getAttribute("style") } : null; }); assert(m && Math.abs(m.l - px) < 4 && Math.abs(m.t - py) < 4, "the right-click menu opens at the pointer even when scaled: " + JSON.stringify([m, px, py]));
    await p.keyboard.press("Escape"); await setSize("100"); await p.locator(".ribbon").waitFor();
    await pick('select:has(option[value="phone"])', "phone"); await p.waitForTimeout(300); a = await info(); assert(a.vis === 390, "phone preview still 390 wide: " + JSON.stringify(a));
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M61 PASS  (screens in " + tmp + ")");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); }
})().catch((e) => { console.error("E2E-M61 FAIL", e.message); process.exit(1); });
