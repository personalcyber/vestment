// Alt text in the SEO panel: count, write with a (mock) vision model, one undo. Spawns its own server.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m21-")); let asked = 0;
  const llm = http.createServer(async (req, res) => { for await (const _ of req) { /* drain */ } asked++; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { content: '"A single blue pixel on a white page"' } }] })); });
  await new Promise((r) => llm.listen(0, "127.0.0.1", r)); const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`; const port = 4821; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  const api = (method, url, body) => p.evaluate(async ([method, url, body]) => (await fetch(url, { method, headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: body ? JSON.stringify(body) : undefined })).json(), [method, url, body]);
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: llmUrl, model: "vision" });
    const up = await p.evaluate(async (b64) => { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return (await fetch("/api/assets", { method: "POST", headers: { "x-gb-csrf": "1" }, body: bin })).json(); }, PNG.toString("base64"));
    const theme = await api("POST", "/api/themes", { name: "Alt Theme", template: "blank" });
    await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "split", settings: { title: "Pic", image: up.ref, imageAlt: "" } }] });
    await p.reload(); await p.click("text=Alt Theme"); const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-split img").waitFor();
    assert((await fr.locator(".gb-split img").getAttribute("alt")) === "", "the image starts with no description");
    await p.click("button:has-text('Design system')"); await p.locator("summary:has-text('SEO')").click(); await p.waitForSelector(".alttext");
    assert((await p.locator(".alttext").innerText()).includes("1 image without a description"), "the panel counts it");
    await p.click("button:has-text('Write 1 with AI')"); await p.waitForSelector("text=Wrote 1 description");
    await p.waitForFunction(() => document.querySelector('iframe[title="Preview"]').contentDocument.querySelector(".gb-split img")?.alt.length > 5); assert((await fr.locator(".gb-split img").getAttribute("alt")) === "A single blue pixel on a white page", "the description reaches the page");
    assert(asked === 1, "the model was asked once"); assert((await p.locator(".alttext").innerText()).includes("0 images"), "the count drops to zero");
    await p.keyboard.press("Escape"); await p.locator(".topbar button:has-text('Undo'), button[title^='Undo']").first().click(); await p.waitForFunction(() => document.querySelector('iframe[title="Preview"]').contentDocument.querySelector(".gb-split img")?.alt === ""); assert(true, "one undo removes the description");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs)); console.log("E2E-M21 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M21 FAIL", e.message); process.exit(1); });
