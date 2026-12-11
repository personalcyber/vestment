// Regenerates the screenshots in docs/img used by docs/USER-GUIDE.md. Spawns its own server with mock Ghost / PageSpeed / model servers.
//   NODE_PATH=/opt/node-tools/node_modules node scripts/docs-screenshots.cjs
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const OUT = path.join(__dirname, "..", "docs", "img"); fs.mkdirSync(OUT, { recursive: true });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const html = (title, desc, h1, body = "") => `<!doctype html><html><head><title>${title}</title>${desc ? `<meta name="description" content="${desc}">` : ""}<meta property="og:image" content="/x.png"></head><body><h1>${h1}</h1><p>${body}</p></body></html>`;
const PAGES = { "/": html("Garden Notes Home Page", "A description that is long enough to count as a real description for the site.", "Garden Notes", "Notes about growing vegetables at home."), "/p1/": html("Growing Tomatoes At Home", null, "Growing Tomatoes", 'Tomatoes need sun. <a href="#">read more</a> <a href="/growing-tomatos-at-home/">old link</a>') };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-docs-")); let base = ""; const port = 4830; const app = `http://127.0.0.1:${port}`;
  const mock = http.createServer(async (req, res) => { for await (const _ of req) { /* drain */ } const u = req.url.split("?")[0]; const send = (c, b, t = "text/html") => { res.statusCode = c; res.setHeader("content-type", t); res.end(b); };
    if (u === "/psi") { res.setHeader("content-type", "application/json"); const a = (score, v, extra = {}) => ({ score, numericValue: v, displayValue: v === undefined ? undefined : String(v), ...extra });
      return res.end(JSON.stringify({ lighthouseResult: { categories: { performance: { score: 0.64 } }, audits: { "largest-contentful-paint": a(0.3, 3900, { displayValue: "3.9 s" }), "cumulative-layout-shift": a(1, 0.02, { displayValue: "0.02" }), "total-blocking-time": a(0.9, 150, { displayValue: "150 ms" }), "first-contentful-paint": a(0.7, 1900, { displayValue: "1.9 s" }), "modern-image-formats": a(0.2, undefined, { details: { overallSavingsMs: 800 } }), "unused-javascript": a(0.6, undefined, { details: { overallSavingsMs: 250 } }) } }, loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { category: "AVERAGE" } } } })); }
    if (u.startsWith("/ghost/api/admin/")) { res.setHeader("content-type", "application/json"); if (u.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] })); if (/\/(posts|pages)\/$/.test(u.split("?")[0])) { const kind = u.includes("/pages/") ? "pages" : "posts"; const tg = (n, sl) => ({ id: "t-" + sl, name: n, slug: sl, visibility: "public" }); const mk = (i, title, o = {}) => ({ id: "p" + i, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), status: "published", visibility: "public", featured: false, custom_excerpt: "", tags: [tg("Growing", "growing")], tiers: [], updated_at: `2026-11-0${i}T10:00:00.000Z`, published_at: `2026-10-0${i}T10:00:00.000Z`, url: base + "/p" + i + "/", ...o }); return res.end(JSON.stringify({ [kind]: kind === "pages" ? [mk(1, "About the garden")] : [mk(1, "Growing tomatoes at home", { featured: true, custom_excerpt: "Seeds, sun and patience: how to get a good crop." }), mk(2, "Composting for beginners", { tags: [tg("Soil", "soil")] }), mk(3, "Spring planting calendar", { visibility: "members" }), mk(4, "Winter reading list", { status: "draft", published_at: null })], meta: { pagination: { next: null } } })); }
    if (/\/tags\/$/.test(u.split("?")[0])) return res.end(JSON.stringify({ tags: [{ id: "t-growing", name: "Growing", slug: "growing", visibility: "public", count: { posts: 3 } }, { id: "t-soil", name: "Soil", slug: "soil", visibility: "public", count: { posts: 1 } }], meta: { pagination: { next: null } } }));
    if (/\/tiers\/$/.test(u.split("?")[0])) return res.end(JSON.stringify({ tiers: [{ id: "tier1", name: "Supporters", type: "paid", active: true }] }));
    if (u.includes("/settings/")) return res.end(JSON.stringify({ settings: [{ key: "title", value: "Garden Notes" }, { key: "description", value: "Notes about growing vegetables at home" }, { key: "accent_color", value: "#2f855a" }, { key: "navigation", value: JSON.stringify([{ label: "Home", url: "/" }, { label: "Growing", url: "/growing/" }]) }] })); return res.end("{}"); }
    if (u === "/sitemap.xml") return send(200, `<sitemapindex><sitemap><loc>${base}/sitemap-posts.xml</loc></sitemap></sitemapindex>`, "application/xml"); if (u === "/sitemap-posts.xml") return send(200, `<urlset><url><loc>${base}/p1/</loc></url></urlset>`, "application/xml");
    if (u === "/robots.txt") return send(200, `Sitemap: ${base}/sitemap.xml`, "text/plain"); if (PAGES[u]) return send(200, PAGES[u]); send(404, "nf"); });
  const llm = http.createServer(async (req, res) => { for await (const _ of req) { /* drain */ } res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Done: I made the hero headline friendlier and added an FAQ with five questions." } }] })); });
  for (const s of [mock, llm]) await new Promise((r) => s.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${mock.address().port}`; const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data"), VESTMENT_PSI_API: `${base}/psi`, VESTMENT_PUBLIC_URL: app, ...(fs.existsSync("/opt/node-tools/node_modules/playwright/index.mjs") ? { VESTMENT_PLAYWRIGHT: "/opt/node-tools/node_modules/playwright/index.mjs", VESTMENT_CHROMIUM_NOSANDBOX: "1" } : {}) }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); await autoAccept(p, { fallback: "Landing page" });
  const shot = async (name, opts = {}) => { await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, name + ".png"), ...opts }); console.log("shot", name); };
  const api = (method, url, body) => p.evaluate(async ([method, url, body]) => (await fetch(url, { method, headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: body ? JSON.stringify(body) : undefined })).json(), [method, url, body]);
  const closeModal = async () => { await p.mouse.click(4, 4); await p.waitForSelector(".modal", { state: "detached", timeout: 8000 }).catch(async () => { await p.keyboard.press("Escape"); }); };
  const fr = () => p.frameLocator('iframe[title="Preview"]');
  try {
    // ---- first run
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await shot("01-create-account");
    await p.click("text=Create account"); await p.waitForSelector("text=I've saved it"); await shot("02-recovery-code"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Garden Notes"); await p.fill('input[placeholder^="https://your"]', base); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await shot("03-connect-site");
    await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    const site = (await api("GET", "/api/sites"))[0];
    await api("PUT", "/api/ai/config", { provider: "custom", baseUrl: llmUrl, model: "demo" });
    // ---- starter gallery
    await p.waitForSelector(".toast", { state: "detached", timeout: 15000 }).catch(() => {}); await p.click("button:has-text('New theme')"); await p.waitForSelector(".tpl"); await p.waitForTimeout(1500); await shot("04-starter-gallery");
    await p.fill('input[placeholder="Theme name"]', "Garden Notes"); await p.selectOption(".modal select", { label: /Garden Notes/.test("") ? "" : (await p.locator(".modal select option").allInnerTexts()).find((t) => /Garden Notes/.test(t)) }); await p.locator(".tpl", { has: p.locator("b", { hasText: /^Simple site$/ }) }).click(); await p.waitForTimeout(200);
    await p.click(".modal button:is(.primary,.ui-btn--primary)"); await fr().locator(".gb-hero-title").waitFor();
    // a second and third theme for the dashboard
    await api("POST", "/api/themes", { name: "Portfolio draft", template: "portfolio", siteId: site.id }); await api("POST", "/api/themes", { name: "Launch newsletter", template: "newsletter" });
    // ---- editor
    await p.waitForTimeout(800); await shot("05-editor");
    await p.locator("aside.left li", { hasText: "Hero" }).first().click(); await p.waitForTimeout(500); await shot("06-section-settings");
    await p.click("summary:has-text('Add section')"); await p.waitForTimeout(300); await shot("07-add-section");
    await p.click("summary:has-text('Add section')");
    await p.click("text=Design system…"); await p.waitForTimeout(400); await shot("08-design-panel");
    await p.locator("summary:has-text('Fonts')").click(); await p.locator("summary:has-text('SEO')").click(); await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, "09-design-seo-fonts.png"), clip: { x: 1090, y: 60, width: 270, height: 800 } }); console.log("shot 09-design-seo-fonts");
    // icon picker
    await p.locator("aside.left li", { hasText: "Hero" }).first().click(); await p.waitForSelector(".iconpick-btn"); await p.locator(".iconpick-btn").first().click(); await p.waitForSelector(".iconpick-pop"); await shot("10-icon-picker"); await p.keyboard.press("Escape"); await p.locator(".iconpick-btn").first().click().catch(() => {});
    // ---- toolbar dialogs
    await p.click("button:has-text('Images')"); await p.waitForTimeout(700); await shot("11-images"); await closeModal();
    await p.click("button[title='Menu & redirects']"); await p.waitForTimeout(400); await shot("12-menu-redirects"); await closeModal();
    await p.click("button:has-text('Words')"); await p.waitForTimeout(400); await shot("13-strings"); await closeModal();
    // forms: add a contact form, submit one entry through the public endpoint, open Forms
    const t0 = (await api("GET", "/api/themes")).find((t) => t.name === "Garden Notes"); await api("POST", `/api/themes/${t0.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "contact", settings: {} }] });
    const doc = (await api("GET", `/api/themes/${t0.id}`)).theme; const fid = doc.pages.home.find((s) => s.type === "contact").settings.formId;
    await fetch(`${app}/f/${fid}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", origin: base }, body: JSON.stringify({ name: "Ada Lovelace", email: "ada@example.com", message: "Do you ship seeds?" }) });
    await p.reload(); await p.click("text=Garden Notes >> nth=0").catch(() => {}); await fr().locator(".gb-hero-title").waitFor();
    await p.click("button:has-text('Forms')"); await p.waitForTimeout(500); await p.locator(".modal li button, .modal li").first().click().catch(() => {}); await shot("14-forms"); await closeModal();
    // custom page template
    await p.click("text=+ New page template"); await p.waitForSelector(".tplbar"); await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Hero')"); await fr().locator(".gb-hero-title").first().waitFor(); await shot("15-page-template");
    await p.locator("aside.left li button", { hasText: "Home" }).first().click();
    // phone + dark
    await p.selectOption("select >> nth=1", "phone").catch(async () => { await p.locator("select", { hasText: "Phone" }).selectOption("phone"); }); await p.waitForTimeout(700); await shot("16-phone-preview"); await p.locator("select", { hasText: "Desktop" }).selectOption("desktop").catch(() => {});
    // phone check
    await p.click("button:has-text('Phone check')"); await p.waitForSelector("[aria-label='Phone check']"); await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 }); await shot("17-phone-check"); await p.click("[aria-label='Phone check'] button:has-text('Close')");
    // assistant
    await p.click("button[title=Assistant]"); await p.waitForSelector(".assistant"); await p.fill(".assistant textarea", "Make the hero headline friendlier and add an FAQ"); await p.click(".assistant button:is(.primary,.ui-btn--primary):has-text('Send')"); await p.waitForSelector(".turn.bot"); await shot("18-assistant"); await p.click("button[aria-label='Close assistant']");
    // deploy dialog
    await p.click("button:has-text('Deploy')"); await p.waitForTimeout(500); await shot("19-deploy"); await closeModal();
    // ghost settings
    await p.reload(); await fr().locator(".gb-hero-title").waitFor().catch(() => {}); const gs = p.locator("button:has-text('Ghost settings')"); if (await gs.count()) { await gs.click(); await p.waitForTimeout(500); await shot("20-ghost-settings"); await closeModal(); }
    // ---- dashboard
    await p.click("button:has-text('Themes')"); await p.waitForTimeout(2500); await shot("21-dashboard", { fullPage: true });
    await p.click("button:has-text('Speed test')"); await p.waitForSelector("[aria-label^='Speed test']"); await p.click("button:has-text('Run speed test')"); await p.waitForSelector(".speed-score"); await shot("22-speed-test"); await closeModal();
    for (const path2 of ["/e/missing"]) { for (const pth of ["/old-page/", "/old-page/", "/typo/"]) await fetch(`${app}${path2}`, { method: "POST", headers: { origin: base, "content-type": "text/plain" }, body: JSON.stringify({ path: pth, ref: "https://news.example/a" }) }); }
    await p.click("button:has-text('SEO audit')"); await p.waitForSelector("[aria-label^='SEO audit']"); await p.click("button:has-text('Run audit')"); await p.waitForSelector(".issue", { timeout: 60000 }); await p.waitForTimeout(600); await shot("23-seo-audit");
    await closeModal();
    await p.click("button:has-text('AI & agents')"); await p.waitForTimeout(500); await shot("24-ai-agents"); await p.click("button:has-text('Themes')");
    await p.click("button:has-text('Integrations')"); await p.waitForTimeout(500); await shot("25-integrations"); await p.click("button:has-text('Themes')");
    // bulk editor for live content
    try { await p.click("button:has-text('Bulk edit content')"); await p.waitForSelector("[role=dialog] tbody tr", { timeout: 8000 }); await p.locator("[role=dialog] tbody tr input[type=checkbox]").nth(1).check(); await p.locator("[role=dialog] tbody tr input[type=checkbox]").nth(2).check(); await shot("26-bulk-editor"); await closeModal(); } catch (e) { console.log("bulk editor shot skipped:", e.message.split("\n")[0]); }
    // starters (rendered previews)
    const tpls = await api("GET", "/api/templates");
    const sp = await (await b.newContext({ viewport: { width: 1200, height: 760 }, storageState: await ctx.storageState() })).newPage();
    for (const t of tpls) { await sp.goto(`${app}/api/templates/${t.id}/preview/home?thumb=1`); await sp.waitForTimeout(500); await sp.screenshot({ path: path.join(OUT, `starter-${t.id}.png`) }); console.log("shot starter", t.id); }
    console.log("DONE");
  } catch (e) { console.error("FAILED", e.message); await p.screenshot({ path: path.join(OUT, "_failure.png") }); process.exitCode = 1; }
  finally { await b.close(); try { process.kill(-srv.pid); } catch {} mock.close(); llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})();
