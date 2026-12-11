// Regenerates docs/img/24-ai-agents.png and 25-integrations.png (the workspace pages) without running the whole docs-screenshots flow. Spawns its own server.
//   NODE_PATH=/opt/node-tools/node_modules node scripts/docs-screenshots-workspace.cjs
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const OUT = path.join(__dirname, "..", "docs", "img");
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-docs-ws-")); const port = 4831; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1360, height: 860 } })).newPage();
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery");
    await p.click("text=Create account"); await p.click("text=I've saved it"); await p.waitForSelector(".rail"); await p.click("button:has-text('Got it')").catch(() => {});
    await p.evaluate(async () => { await fetch("/api/ai/config", { method: "PUT", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ provider: "custom", baseUrl: "http://127.0.0.1:11434/v1", model: "demo" }) }); });
    for (const [label, name] of [["AI & agents", "24-ai-agents"], ["Integrations", "25-integrations"]]) {
      await p.click(`.rail button:has-text('${label}')`); await p.waitForSelector(".wspage"); await p.waitForTimeout(700); await p.screenshot({ path: path.join(OUT, name + ".png"), fullPage: true }); console.log("shot", name);
    }
  } finally { await b.close(); srv.kill(); }
})().catch((e) => { console.log("FAILED", e.message); process.exit(1); });
