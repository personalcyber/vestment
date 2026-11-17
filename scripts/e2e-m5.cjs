// Self-contained browser test: SEO audit dialog (audit -> AI drafts -> edit -> apply to Ghost). Run from repo root after build:web.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const html = (t, d, h1, body = "") => `<!doctype html><html><head><title>${t}</title>${d ? `<meta name="description" content="${d}">` : ""}<meta property="og:image" content="https://x/i.png"></head><body><main><h1>${h1}</h1><p>${body}</p></main></body></html>`;
const PAGES = { "/": html("Garden Notes Home", "Short", "Garden Notes", "Notes about growing vegetables at home."),
  "/tomatoes/": html("Growing Tomatoes At Home", "", "Tomatoes", "Tomatoes need six hours of sun and a sturdy stake. <a href=\"#\">x</a> <a href=\"/gone/\">gone</a>"),
  "/herbs/": html("Herbs For Small Spaces", "", "Herbs", "Basil, mint and chives thrive on a sunny windowsill.") };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m5-")); const puts = [];
  const site = http.createServer(async (req, res) => {
    const ch = []; for await (const c of req) ch.push(c); const raw = Buffer.concat(ch).toString(); const u = req.url; const send = (c, b, t = "text/html") => { res.statusCode = c; res.setHeader("content-type", t); res.end(b); };
    if (u.startsWith("/ghost/api/admin/")) { res.setHeader("content-type", "application/json"); if (req.method === "PUT") puts.push({ u, body: JSON.parse(raw) });
      const m = /\/posts\/slug\/([\w-]+)\//.exec(u); if (m) return res.end(JSON.stringify({ posts: [{ id: "id-" + m[1], updated_at: "2026-01-01T00:00:00.000Z" }] })); return res.end("{}"); }
    const base = `http://${req.headers.host}`;
    if (u === "/sitemap.xml") return send(200, `<sitemapindex><sitemap><loc>${base}/sitemap-posts.xml</loc></sitemap></sitemapindex>`, "application/xml");
    if (u === "/sitemap-posts.xml") return send(200, `<urlset><url><loc>${base}/tomatoes/</loc></url><url><loc>${base}/herbs/</loc></url></urlset>`, "application/xml");
    if (u === "/robots.txt") return send(200, "Sitemap: x", "text/plain"); if (PAGES[u]) return send(200, PAGES[u]); send(404, "nf");
  });
  const llm = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); res.setHeader("content-type", "application/json");
    const b = JSON.parse(Buffer.concat(ch).toString()); const user = b.messages[1].content; const topic = /tomato/i.test(user) ? "tomatoes" : /herb|basil/i.test(user) ? "herbs" : "gardening";
    const text = /site description/.test(user) ? "Practical notes on growing vegetables and herbs at home." : /page title/.test(user) ? `Grow ${topic} at home` : `Simple, practical advice on growing ${topic} at home, from sunlight to staking.`;
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: `"${text}"` } }] })); });
  for (const s of [site, llm]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const siteUrl = `http://127.0.0.1:${site.address().port}`, llmUrl = `http://127.0.0.1:${llm.address().port}/v1`;
  const port = 4802; const base = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  try {
    await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Garden"); await p.fill('input[placeholder^="https://your"]', siteUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.evaluate(async (u) => { await fetch("/api/ai/config", { method: "PUT", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ provider: "custom", baseUrl: u, model: "m" }) }); }, llmUrl);

    await p.click("button:has-text('SEO audit')"); await p.waitForSelector("text=Run audit"); await p.click("button:has-text('Run audit')");
    await p.waitForSelector(".issue"); await p.waitForSelector("text=Run again");
    const tabs = await p.locator(".tabs button").allInnerTexts(); assert(/To fix \((\d+)\)/.test(tabs.join()) && /To improve \((\d+)\)/.test(tabs.join()), "tabs show counts: " + tabs.join(" | "));
    assert((await p.locator(".issue", { hasText: "Broken link" }).count()) === 1, "reports the broken link"); assert((await p.locator(".issue", { hasText: "No meta description" }).count()) === 2, "reports both pages missing a meta description");
    await p.click(".tabs button:has-text('To fix')"); assert((await p.locator(".issue.improve").count()) === 0, "the 'To fix' tab hides improvements");
    await p.click(".tabs button:has-text('All')");
    await p.click("button:has-text('Select all text fixes')"); const n = await p.locator('.issue input[type=checkbox]:checked').count(); assert(n >= 3, `selected ${n} text fixes`);
    await p.click("button:has-text('suggestion')"); await p.waitForSelector(".issue label input");
    const first = p.locator(".issue", { hasText: "No meta description" }).first().locator("label input"); const v1 = await first.inputValue();
    assert(/tomatoes|herbs/.test(v1) && !v1.startsWith('"'), "AI draft is based on the page and has its quotes stripped: " + v1);
    assert((await p.locator(".issue label input").count()) >= 3, "a draft appears for every selected issue");
    await p.screenshot({ path: "audit.png" });
    // over-limit draft blocks apply for that item
    const before = await p.locator("button:has-text('Apply')").innerText(); await first.fill("z".repeat(200));
    assert((await p.locator(".issue", { hasText: "No meta description" }).first().locator("span.error").count()) === 1, "an over-length draft is flagged in red"); assert((await p.locator("button:has-text('Apply')").innerText()) !== before, "and is excluded from Apply");
    await first.fill("Hand-edited description about growing tomatoes at home.");
    await p.click("button:has-text('Apply')"); await p.waitForSelector("text=change(s) to Ghost");
    assert(puts.some((x) => x.u.includes("/posts/id-") && JSON.stringify(x.body).includes("Hand-edited description")), "the edited text reached Ghost's Admin API");
    assert(puts.some((x) => x.u.includes("/settings/")), "the site description went to Ghost settings");
    assert((await p.locator(".issue.done").count()) >= 3, "applied issues are marked Fixed");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M5 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} // kill the whole group: npx spawns the real server as a child
    site.close(); llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M5 FAIL", e.message); process.exit(1); });
