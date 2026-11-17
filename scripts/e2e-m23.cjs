// Assistant with pictures: attach, preview, remove, send; the model receives real image parts. Spawns its own server.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m23-")); const seen = [];
  const llm = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); const body = JSON.parse(Buffer.concat(ch).toString() || "{}"); seen.push(body); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "I read the menu: espresso $3." } }] })); });
  await new Promise((r) => llm.listen(0, "127.0.0.1", r)); const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`; const port = 4823; const app = `http://127.0.0.1:${port}`;
  fs.writeFileSync(path.join(tmp, "menu.png"), PNG); fs.writeFileSync(path.join(tmp, "notes.txt"), "not a picture");
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.evaluate(async (u) => { await fetch("/api/ai/config", { method: "PUT", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ provider: "custom", baseUrl: u, model: "vision" }) }); }, llmUrl);
    await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "Pic Theme"); await p.click(".modal button.primary"); await p.frameLocator('iframe[title="Preview"]').locator(".gb-hero-title").waitFor();
    await p.click("button:has-text('✨ Assistant')"); await p.waitForSelector(".assistant");
    await p.setInputFiles(".assistant input[type=file]", path.join(tmp, "notes.txt")); assert((await p.locator(".assistant .err").innerText()).includes("PNG, JPEG"), "a non-picture is refused with a clear message");
    await p.setInputFiles(".assistant input[type=file]", path.join(tmp, "menu.png")); await p.waitForSelector(".chatpics.pending img"); assert(true, "an attached picture is previewed before sending");
    await p.setInputFiles(".assistant input[type=file]", [path.join(tmp, "menu.png"), path.join(tmp, "menu.png"), path.join(tmp, "menu.png")]); await p.waitForFunction(() => document.querySelectorAll(".chatpics.pending img").length === 3); assert(true, "at most three pictures can be attached");
    await p.click("button[aria-label='Remove attachment 3']"); await p.click("button[aria-label='Remove attachment 2']"); assert((await p.locator(".chatpics.pending img").count()) === 1, "an attachment can be removed");
    await p.fill(".assistant textarea", "Put the prices from this menu on the page"); await p.click(".assistant button.primary:has-text('Send')"); await p.waitForSelector(".turn.bot:has-text('espresso')");
    const msg = seen.at(-1).messages.at(-1); assert(Array.isArray(msg.content) && msg.content[0].text.includes("prices") && msg.content[1].type === "image_url" && msg.content[1].image_url.url.startsWith("data:image/png;base64,"), "the model received the text and the picture as an image part");
    assert((await p.locator(".turn.user .chatpics img").count()) === 1 && (await p.locator(".chatpics.pending").count()) === 0, "the sent picture stays in the conversation and the tray is cleared");
    await p.fill(".assistant textarea", "And make the title bigger"); if (process.env.SHOT) console.log(JSON.stringify(await p.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; }; return { assistant: r(".assistant"), header: r(".assistant header"), msgs: r(".assistant .msgs"), form: r(".assistant form"), ta: r(".assistant textarea"), send: r(".assistant form .primary"), top: (() => { const e = document.querySelector(".assistant form .primary"); const b = e.getBoundingClientRect(); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); const tb = t.getBoundingClientRect(); return t.tagName + "." + t.className + "|" + [tb.x, tb.y, tb.width, tb.height].map(Math.round).join(",") + "|" + getComputedStyle(t).position + "|" + t.parentElement.className; })(), vh: innerHeight }; }))); await p.click(".assistant button.primary:has-text('Send')"); await p.waitForFunction(() => document.querySelectorAll(".turn.bot").length >= 2);
    assert(seen.at(-1).messages.slice(1).every((m) => typeof m.content === "string"), "earlier pictures are not sent again");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs)); console.log("E2E-M23 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M23 FAIL", e.message); process.exit(1); });
