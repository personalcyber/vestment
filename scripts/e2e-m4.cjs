// Browser test: AI settings, in-editor assistant (mock tool-calling LLM), MCP connection info. Fresh server.
const { chromium } = require("playwright"); const http = require("node:http");
const base = process.argv[2] || "http://127.0.0.1:4747";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  let down = false; const seenAuth = [];
  const llm = http.createServer(async (req, res) => {
    const ch = []; for await (const c of req) ch.push(c); res.setHeader("content-type", "application/json");
    if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
    if (down) { res.statusCode = 503; return res.end(JSON.stringify({ error: { message: "model is loading" } })); }
    seenAuth.push(req.headers.authorization); const body = JSON.parse(Buffer.concat(ch).toString());
    const tools = body.messages.filter((m) => m.role === "tool"); const tc = (name, args) => ({ role: "assistant", content: null, tool_calls: [{ id: "c" + tools.length, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
    let msg;
    if (tools.length === 0) msg = tc("get_theme", {});
    else if (tools.length === 1) { const t = JSON.parse(tools[0].content).theme; const hero = t.pages.home.find((s) => s.type === "hero"); msg = tc("edit_theme", { commands: [{ op: "updateSection", id: hero.id, settings: { title: "Hello from the AI" } }, { op: "updateDesign", patch: { brand: "#d9480f" } }] }); }
    else msg = { role: "assistant", content: "Done: new headline and a warmer orange brand colour." };
    res.end(JSON.stringify({ choices: [{ message: msg }] }));
  });
  await new Promise((r) => llm.listen(0, "127.0.0.1", r)); const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`;
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/status of 502/.test(m.text()) && errs.push(m.text()));
  await p.goto(base);
  await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery");
  await p.click("text=Create account"); await p.click("text=I've saved it");

  // AI settings
  await p.click("button:has-text('AI & agents')"); await p.waitForSelector("text=Assistant model");
  assert((await p.locator('.modal select').first().inputValue()) === "ollama" && (await p.locator('.modal input[placeholder^="http://127"]').inputValue()).includes("11434"), "defaults to local Ollama");
  assert((await p.locator(".modal code").first().innerText()).includes("/mcp"), "shows how to connect an MCP agent");
  await p.selectOption(".modal select", "custom"); await p.fill('.modal input[placeholder^="http://127"]', llmUrl);
  await p.locator('.modal label:has-text("Model") input').fill("mock-model"); await p.locator('.modal input[type=password]').fill("sk-ui-key");
  await p.click(".modal button:is(.primary,.ui-btn--primary):has-text('Save')"); await p.waitForSelector("text=Saved.");
  await p.click("button:has-text('Test connection')"); await p.waitForSelector("text=Connected"); assert(true, "test connection reaches the model endpoint");
  assert(!(await p.content()).includes("sk-ui-key"), "the saved API key is never shown again");
  await p.click(".modal button:has-text('Close')");

  // assistant edits a theme
  await p.click("button:has-text('New theme')"); await p.fill('input[placeholder="Theme name"]', "AI Theme"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
  const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
  await p.click("button:has-text('✨ Assistant')"); await p.waitForSelector(".assistant");
  await p.fill('.assistant textarea', "Change the headline to Hello from the AI and make it warmer"); await p.keyboard.press("Enter");
  await p.waitForSelector(".turn.bot:has-text('Done: new headline')");
  await fr.locator(".gb-hero-title", { hasText: "Hello from the AI" }).waitFor(); assert(true, "the assistant's edit appears live in the preview");
  assert((await fr.locator("body").evaluate((el) => getComputedStyle(el.ownerDocument.documentElement).getPropertyValue("--gb-brand").trim())) === "#d9480f", "and it changed the design system too");
  assert((await p.locator(".turn details summary").innerText()).includes("2/2 steps"), "the reply shows what the assistant did");
  assert(seenAuth.every((a) => a === "Bearer sk-ui-key"), "the model was called with the saved key");
  // human can undo the AI's work
  await p.click("button[title^='Undo']"); await p.waitForTimeout(600);
  assert((await fr.locator(".gb-hero-title").innerText()) !== "Hello from the AI", "one Undo reverts the AI's edit");

  // model failure is explained, not a blank screen
  down = true; await p.fill('.assistant textarea', "try again"); await p.keyboard.press("Enter");
  await p.waitForSelector(".turn.err"); assert((await p.locator(".turn.err").innerText()).includes("model is loading"), "a failing model produces a readable error in the chat");
  assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
  await b.close(); llm.close(); console.log("E2E-M4 PASS");
})().catch((e) => { console.error("E2E-M4 FAIL", e.message); process.exit(1); });
