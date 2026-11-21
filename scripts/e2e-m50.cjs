// AI settings: the Model field is a dropdown of the models the chosen provider offers, with a way to type another name and a plain box when the list cannot be read. Spawns its own server and a mock provider.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m50-")); const port = 4850; const app = `http://127.0.0.1:${port}`; let down = false;
  const llm = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); if (down) { res.statusCode = 500; return res.end("{}"); } res.end(JSON.stringify({ data: [{ id: "qwen3:8b" }, { id: "llama3.1:8b" }, { id: "mistral" }] })); });
  await new Promise((r) => llm.listen(0, "127.0.0.1", r)); const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.waitForSelector("button:has-text('New theme')"); await p.click("button:has-text('AI')");
    await p.waitForSelector("text=Assistant model");
    await p.selectOption("label:has-text('Provider') select", "custom"); await p.fill("input[placeholder='http://127.0.0.1:11434/v1']", llmUrl);
    const sel = p.locator("select[aria-label='Model']"); await sel.waitFor({ timeout: 8000 });
    const opts = await sel.locator("option").allInnerTexts();
    assert(["llama3.1:8b", "mistral", "qwen3:8b"].every((m) => opts.includes(m)) && opts.some((o) => /Other/.test(o)), "the Model field is a dropdown of the provider's models, with an Other entry");
    await sel.selectOption("mistral"); await p.click("button:has-text('Save')"); await p.waitForTimeout(500);
    const cfg = await (await p.request.get(`${app}/api/ai/config`)).json(); assert(cfg.model === "mistral" && cfg.provider === "custom", "the picked model is saved");
    await sel.selectOption({ label: "Other (type a name)…" }); const txt = p.locator("label:has-text('Model') input"); await txt.waitFor(); await txt.fill("my-own-model");
    assert((await txt.inputValue()) === "my-own-model", "Other turns the dropdown into a text box for any model name");
    down = true; await p.click("button:has-text('Refresh the list')"); await p.waitForSelector("text=Could not list models");
    assert(await p.locator("label:has-text('Model') input").count() === 1 && (await p.locator("select[aria-label='Model']").count()) === 0, "when the list cannot be read the field stays a plain text box, with the reason");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs));
    console.log("E2E-M50 PASS");
  } finally { await b.close(); llm.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M50 FAIL", e.message); process.exit(1); });
