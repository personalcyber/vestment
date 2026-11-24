// Show-in-editor: an SEO audit issue opens the right page of the theme with the offending section selected. Spawns its own server.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const html = (title, desc, h1, body = "") => `<!doctype html><html><head><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}<meta property="og:image" content="/x.png"></head><body><h1>${h1}</h1><p>${body}</p></body></html>`;
const PAGES = { "/": html("Garden Notes Home Page", "A description that is long enough to count as a real description for the site.", "Garden Notes", "Notes about growing vegetables at home."), "/p1/": html("Growing Tomatoes At Home", "Everything about growing tomatoes at home, from seed to supper, in plain words.", "Growing Tomatoes", 'Tomatoes need sun. <a href="#">placeholder</a>') };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m20-")); let base = "";
  const mock = http.createServer(async (req, res) => { for await (const _ of req) { /* drain */ } const u = req.url.split("?")[0]; const send = (c, b, t = "text/html") => { res.statusCode = c; res.setHeader("content-type", t); res.end(b); };
    if (u.startsWith("/ghost/api/admin/")) { res.setHeader("content-type", "application/json"); if (u.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] })); return res.end("{}"); }
    if (u === "/sitemap.xml") return send(200, `<sitemapindex><sitemap><loc>${base}/sitemap-posts.xml</loc></sitemap></sitemapindex>`, "application/xml"); if (u === "/sitemap-posts.xml") return send(200, `<urlset><url><loc>${base}/p1/</loc></url></urlset>`, "application/xml"); if (u === "/robots.txt") return send(200, `Sitemap: ${base}/sitemap.xml`, "text/plain"); if (PAGES[u]) return send(200, PAGES[u]); send(404, "nf"); });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${mock.address().port}`; const port = 4820; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource|status of (400|404|409)/.test(m.text()) && errs.push(m.text()));
  const api = (method, url, body) => p.evaluate(async ([method, url, body]) => (await fetch(url, { method, headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: body ? JSON.stringify(body) : undefined })).json(), [method, url, body]);
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', base); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    const site = (await api("GET", "/api/sites"))[0]; const theme = await api("POST", "/api/themes", { name: "Linked", siteId: site.id, template: "blank" });
    await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "post", type: "cta", settings: { title: "Join", buttonLabel: "Join now", buttonUrl: "" } }] });
    const beacon = (path) => new Promise((res) => { const r = http.request(`${app}/e/missing`, { method: "POST", headers: { origin: base, "content-type": "text/plain" } }, (x) => { x.resume(); x.on("end", () => res(x.statusCode)); }); r.end(JSON.stringify({ path, ref: "https://news.example/a?b=1" })); });
    for (const path of ["/old-page/", "/old-page/", "/typo/"]) assert((await beacon(path)) === 204, "the 404 beacon is accepted silently");
    await p.reload(); await p.click("button:has-text('SEO audit')");
    await p.waitForSelector(".missing li"); assert((await p.locator(".missing li").first().innerText()).includes("/old-page/") && (await p.locator(".missing li").first().innerText()).includes("2×"), "missing pages are listed most-requested first");
    await p.locator(".missing li").first().locator("button:has-text('Redirect')").click(); await answer(p, "/new-page/"); await p.waitForSelector("text=Redirect from /old-page/ added");
    const t = await api("GET", `/api/themes/${theme.id}`); assert(t.theme.redirects.some((r) => r.from === "/old-page/" && r.to === "/new-page/" && r.permanent), "the redirect was added to the linked theme");
    await p.locator(".missing li", { hasText: "/typo/" }).locator("button:has-text('Dismiss')").click(); await p.waitForFunction(() => !document.querySelector(".missing")?.textContent.includes("/typo/")); assert(true, "a missing page can be dismissed"); await p.click("button:has-text('Run audit'), button:has-text('Run the audit'), button:has-text('Check my site')");
    await p.waitForSelector(".issue", { timeout: 60000 });
    const issue = p.locator(".issue", { hasText: "Links that go nowhere" }).first(); await issue.waitFor();
    assert((await issue.locator("button:has-text('Show in editor')").count()) === 1, "a placeholder-link issue on a post offers 'Show in editor'");
    await issue.locator("button:has-text('Show in editor')").click(); await p.waitForSelector('iframe[title="Preview"]');
    await p.waitForSelector("aside li.active", { timeout: 15000 }); const active = await p.locator("aside li.active").innerText(); assert(/Call to action/i.test(active), `the offending section is selected (${active.trim()})`);
    assert((await p.locator(".toast").innerText()).includes("no address"), "a toast explains what was selected");
    assert((await p.locator("aside.left").innerText()).includes("Call to action"), "the post page is showing");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs)); console.log("E2E-M20 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} mock.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M20 FAIL", e.message); process.exit(1); });
