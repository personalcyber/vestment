// Phone check + screenshots against a server that has Playwright available. Spawns its own server.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m27-")); const port = 4827; const app = `http://127.0.0.1:${port}`;
  const pwEntry = ["/opt/node-tools/node_modules/playwright/index.mjs", "/opt/node-tools/node_modules/playwright/index.js"].find(fs.existsSync);
  const run = async (env, fn) => { const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data" + Math.random()), ...env }, stdio: "ignore", detached: true });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
    const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    try { await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
      await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Shot Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)"); await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor();
      await p.click("button:has-text('Phone check')"); await p.waitForSelector("[aria-label='Phone check']"); await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 });
      await fn(p); assert(errs.length === 0, "no console errors " + errs.join(" | ")); } finally { await b.close(); try { process.kill(-srv.pid); } catch {} } };
  try {
    await run({}, async (p) => { await p.waitForSelector("text=Screenshots are off"); assert((await p.locator("text=Screenshots are off").innerText()).includes("Playwright isn't installed"), "without Playwright the dialog says why screenshots are off, and offers no button");
      assert((await p.locator("button:has-text('Screenshot')").count()) === 0, "no screenshot buttons are shown"); });
    if (!pwEntry) { console.log("skip - no Playwright found for the second half"); }
    else await run({ VESTMENT_PLAYWRIGHT: pwEntry, VESTMENT_CHROMIUM_NOSANDBOX: "1" }, async (p) => {
      await p.waitForSelector(".shotbar"); assert((await p.locator(".shotbar").innerText()).includes("Phone (390 px)"), "with Playwright the dialog offers size, sharpness and dark mode");
      const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.locator(".pcheck > li", { hasText: "Home" }).locator("button:has-text('Screenshot')").click()]);
      const file = path.join(tmp, "shot.png"); await dl.saveAs(file); const buf = fs.readFileSync(file); const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      assert(buf.subarray(1, 4).toString() === "PNG" && w === 780 && h > 1688, `the download is a real 2× phone screenshot (${w}×${h})`); assert(/home-phone@2x\.png$/.test(dl.suggestedFilename()), `named for the page and size (${dl.suggestedFilename()})`);
      await p.selectOption(".shotbar select >> nth=0", "desktop"); await p.selectOption(".shotbar select >> nth=1", "1"); const [d2] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.locator(".pcheck > li", { hasText: "Blog" }).locator("button:has-text('Screenshot')").click()]);
      const f2 = path.join(tmp, "shot2.png"); await d2.saveAs(f2); assert(fs.readFileSync(f2).readUInt32BE(16) === 1280, "desktop 1× is 1280 px wide"); });
    console.log("E2E-M27 PASS");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M27 FAIL", e.message); process.exit(1); });
