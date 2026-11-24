// Assistant suggestions for the live site wait for Apply: card shown, Dismiss does nothing, Apply writes to (mock) Ghost. Spawns its own server.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m31-")); const ghostSeen = []; let calls = 0;
  const ghost = http.createServer(async (req, res) => { for await (const _ of req) { /* drain */ } ghostSeen.push(req.method + " " + req.url); res.setHeader("content-type", "application/json"); if (req.method === "GET" && req.url.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] })); res.end("{}"); });
  const llm = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); JSON.parse(Buffer.concat(ch).toString() || "{}"); res.setHeader("content-type", "application/json");
    const n = ++calls; const msg = n % 2 === 1 ? { role: "assistant", content: null, tool_calls: [{ id: "c" + n, type: "function", function: { name: "propose_site_settings", arguments: JSON.stringify(n === 1 ? { title: "The Cosy Club", accent_color: "#0f766e" } : { description: "Quizzes and suppers" }) } }] } : { role: "assistant", content: "That change is waiting for your approval." };
    res.end(JSON.stringify({ choices: [{ message: msg }] })); });
  for (const s of [ghost, llm]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const ghostUrl = `http://127.0.0.1:${ghost.address().port}`, llmUrl = `http://127.0.0.1:${llm.address().port}/v1`; const port = 4831; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  const puts = () => ghostSeen.filter((x) => x.startsWith("PUT") && x.includes("/settings")).length;
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    const made = await p.evaluate(async ([u, g]) => { const h = { "content-type": "application/json", "x-gb-csrf": "1" };
      await fetch("/api/ai/config", { method: "PUT", headers: h, body: JSON.stringify({ provider: "custom", baseUrl: u, model: "m" }) });
      const s = await (await fetch("/api/sites", { method: "POST", headers: h, body: JSON.stringify({ name: "Club", ghostUrl: g, adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) }) })).json();
      return (await (await fetch("/api/themes", { method: "POST", headers: h, body: JSON.stringify({ name: "Linked theme", siteId: s.id }) })).json()).id; }, [llmUrl, ghostUrl]);
    await p.goto(app); await p.click(`text=Linked theme`); await p.waitForSelector('iframe[title="Preview"]');
    await p.click("button:has-text('✨ Assistant')"); await p.waitForSelector(".assistant");
    await p.fill(".assistant textarea", "Rename the site to The Cosy Club"); await p.click(".assistant button:is(.primary,.ui-btn--primary):has-text('Send')");
    await p.waitForSelector(".proposal"); const txt = await p.locator(".proposal").innerText();
    assert(txt.includes("The Cosy Club") && txt.includes("#0f766e") && txt.includes("Apply to site"), "the suggestion card lists the changes with Apply and Dismiss");
    assert(puts() === 0, "nothing is written to Ghost while the suggestion is waiting");
    await p.click(".proposal button:has-text('Apply to site')"); await p.waitForSelector(".proposal:has-text('Applied to your Ghost site')");
    assert(puts() === 1, "Apply writes the settings to Ghost once");
    await p.fill(".assistant textarea", "Change the description"); await p.click(".assistant button:is(.primary,.ui-btn--primary):has-text('Send')");
    await p.waitForSelector(".proposal:has-text('Quizzes and suppers')"); const before = puts();
    await p.locator(".proposal", { hasText: "Quizzes and suppers" }).locator("button:has-text('Dismiss')").click(); await p.waitForSelector(".proposal:has-text('Nothing was changed')");
    assert(puts() === before, "Dismiss changes nothing"); assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M31 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M31 FAIL", e.message); process.exit(1); });
