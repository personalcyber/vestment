// Speed test dialog end to end against a mock PageSpeed Insights. Spawns its own server.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const a = (score, v, extra = {}) => ({ score, numericValue: v, displayValue: v === undefined ? undefined : String(v), ...extra });
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m19-")); const reqs = []; let fail = false;
  const mock = http.createServer((req, res) => { const u = new URL(req.url, "http://x"); reqs.push(req.url); res.setHeader("content-type", "application/json");
    if (u.pathname === "/psi") { if (fail) { res.statusCode = 429; return res.end("{}"); } const strat = u.searchParams.get("strategy");
      return res.end(JSON.stringify({ lighthouseResult: { categories: { performance: { score: strat === "desktop" ? 0.95 : 0.41 } }, audits: { "largest-contentful-paint": a(0.2, 5100, { displayValue: "5.1 s" }), "cumulative-layout-shift": a(1, 0.01, { displayValue: "0.01" }), "total-blocking-time": a(0.9, 120, { displayValue: "120 ms" }), "first-contentful-paint": a(0.5, 2400, { displayValue: "2.4 s" }), "modern-image-formats": a(0.1, undefined, { details: { overallSavingsMs: 1200 } }), "unused-javascript": a(0.6, undefined, { details: { overallSavingsMs: 200 } }) } }, loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { category: "SLOW" } } } })); }
    res.end("{}"); });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${mock.address().port}`; const port = 4819; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data"), GHOSTBUILDER_PSI_API: `${base}/psi` }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource|status of (429|502)/.test(m.text()) && errs.push(m.text()));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', base); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.click("button:has-text('Speed test')"); await p.waitForSelector("[aria-label^='Speed test for']");
    await p.click("button:has-text('Run speed test')"); await p.waitForSelector(".speed-score");
    assert((await p.locator(".speed-score b").innerText()) === "41" && (await p.locator(".speed-score").getAttribute("class")).includes("s-poor"), "score 41 shown as poor");
    assert((await p.locator(".speed-metrics li").count()) === 4 && (await p.locator(".speed-metrics li.s-poor").first().innerText()).includes("5.1 s"), "four vitals, LCP marked poor");
    const fixes = await p.locator(".speed-fixes li").allInnerTexts(); assert(fixes.length === 2 && fixes[0].includes("Images could be much smaller") && fixes[0].includes("WebP"), "fixes in plain words, biggest saving first");
    assert((await p.locator(".speed").innerText()).includes("LCP poor"), "real-visitor data shown");
    await p.selectOption(".modal select", "desktop"); assert((await p.locator(".speed-score").count()) === 0, "switching device clears the old result"); await p.click("button:has-text('Run speed test')"); await p.waitForFunction(() => document.querySelector(".speed-score b")?.textContent === "95");
    assert((await p.locator(".speed-score").getAttribute("class")).includes("s-good"), "desktop 95 is good");
    await p.click(".modal button:has-text('Close')"); await p.click("button:has-text('Speed test')"); await p.waitForSelector(".speed-score"); assert(true, "the last result is remembered after closing");
    fail = true; await p.selectOption(".modal select", "mobile"); await p.click("button:has-text('Test again')"); await p.waitForSelector(".err"); assert((await p.locator(".err").innerText()).includes("rate-limited"), "Google's rate limit is explained");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs)); console.log("E2E-M19 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} mock.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M19 FAIL", e.message); process.exit(1); });
