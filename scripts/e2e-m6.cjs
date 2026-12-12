// Self-contained browser test: thumbnails, shared archive layout, Ghost images, sample content, routes opt-in, account actions.
// Run from the repo root after `npm run build:web`.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const png = (w, h) => { const b = Buffer.alloc(40); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m6-")); const seen = []; let posts = []; let tags = []; let n = 0; const settings = {};
  const ghost = http.createServer(async (req, res) => {
    const ch = []; for await (const c of req) ch.push(c); const raw = Buffer.concat(ch).toString("latin1"); const u = req.url; seen.push({ m: req.method, u, raw }); res.setHeader("content-type", "application/json");
    const body = () => { try { return JSON.parse(raw); } catch { return {}; } };
    if (u.includes("/images/upload")) return res.end(JSON.stringify({ images: [{ url: `http://127.0.0.1:${ghost.address().port}/content/images/up${++n}.png` }] }));
    if (u.includes("/settings/routes/yaml")) return req.method === "GET" ? (res.statusCode = 404, res.end("{}")) : res.end("{}");
    if (req.method === "PUT" && u.includes("/settings/")) { for (const s of body().settings) settings[s.key] = s.value; return res.end("{}"); }
    if (req.method === "GET" && u.includes("/settings/")) return res.end(JSON.stringify({ settings: Object.entries(settings).map(([key, value]) => ({ key, value })).concat([{ key: "title", value: "Mock Site" }]) }));
    if (req.method === "GET" && u.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] }));
    if (req.method === "POST" && u.includes("/posts/")) { const p = body().posts[0]; for (const t of p.tags) if (!tags.some((x) => x.slug === (t.slug ?? "x" + t.name))) tags.push({ id: "t" + ++n, slug: t.slug ?? "hash-" + t.name.slice(1), name: t.name }); posts.push({ id: "p" + ++n, tags: p.tags.map((t) => t.slug ?? "hash-" + t.name.slice(1)) }); return res.end("{}"); }
    const f = /filter=([^&]+)/.exec(u)?.[1]; if (req.method === "GET" && u.includes("/posts/") && f) { const slug = decodeURIComponent(f).replace("tag:", ""); return res.end(JSON.stringify({ posts: posts.filter((p) => p.tags.includes(slug)).map((p) => ({ id: p.id })) })); }
    let m = /\/posts\/(\w+)\/$/.exec(u); if (req.method === "DELETE" && m) { posts = posts.filter((p) => p.id !== m[1]); res.statusCode = 204; return res.end(); }
    m = /\/tags\/slug\/([\w-]+)\/$/.exec(u); if (m) { const t = tags.find((x) => x.slug === m[1]); if (!t) { res.statusCode = 404; return res.end("{}"); } return res.end(JSON.stringify({ tags: [t] })); }
    m = /\/tags\/(\w+)\/$/.exec(u); if (req.method === "DELETE" && m) { tags = tags.filter((t) => t.id !== m[1]); res.statusCode = 204; return res.end(); }
    res.end("{}");
  });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const port = 4803; const base = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/status of (409|400|415)/.test(m.text()) && errs.push(m.text())); await autoAccept(p);
  const prev = 'iframe[title="Preview"]';
  try {
    await p.goto(base); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Showcase"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" }); await p.click(".modal button:is(.primary,.ui-btn--primary)");
    const fr = p.frameLocator(prev); await fr.locator(".gb-hero-title").waitFor();

    // shared archive layout
    await p.click(".pages button:has-text('Blog')"); await p.click("summary:has-text('Add section')"); await p.dblclick(".add button:has-text('Stats')"); await fr.locator(".gb-s-stats").waitFor();
    await p.click(".pages button:has-text('Tag')"); await fr.locator(".gb-s-archive-header").waitFor(); assert((await fr.locator(".gb-s-stats").count()) === 0, "own layout: the tag page does not have the Blog's stats section");
    await p.click("text=Tag & author pages share the Blog layout"); await fr.locator(".gb-s-stats").waitFor(); assert(true, "shared layout: the tag page now follows the Blog layout");
    assert((await p.locator("text=follows the Blog layout").count()) === 1 && (await p.locator("summary:has-text('Add section')").count()) === 0, "the editor explains it and hides Add section on those pages");
    await p.click(".pages button:has-text('Author')"); await fr.locator(".gb-s-stats").waitFor(); assert(true, "the author page follows it too");
    await p.click("text=Tag & author pages share the Blog layout"); await p.waitForTimeout(500); assert((await fr.locator(".gb-s-stats").count()) === 0, "turning it off restores each page's own layout");

    // Ghost images + sample content
    await p.click("button:has-text('Ghost settings')"); await p.waitForSelector("legend:has-text('Images')");
    await p.setInputFiles('input[aria-label="Upload Publication icon"]', { name: "i.png", mimeType: "image/png", buffer: png(512, 300) }); await p.waitForSelector("text=must be square");
    assert(!seen.some((r) => r.u.includes("/images/upload")), "a non-square icon is rejected before anything reaches Ghost");
    await p.setInputFiles('input[aria-label="Upload Publication icon"]', { name: "i.png", mimeType: "image/png", buffer: png(256, 256) }); await p.waitForSelector("text=at least 512");
    assert(await p.locator('img[alt="Publication icon preview"]').count() === 1, "a smaller icon is accepted with a sharpness warning, and previewed");
    assert(typeof settings.icon === "string" && settings.icon.includes("/content/images/"), "the icon URL was saved to Ghost's settings");
    await p.setInputFiles('input[aria-label="Upload Logo"]', { name: "l.png", mimeType: "image/png", buffer: png(800, 200) }); await p.waitForSelector("text=Logo updated");
    await p.locator(".gimg", { hasText: "Logo" }).locator("button:has-text('Remove')").click(); await p.waitForSelector("text=Logo removed"); assert(settings.logo === "", "removing the logo clears it in Ghost");
    await p.waitForSelector("text=No sample posts"); await p.click("button:has-text('Add sample posts')"); await p.waitForSelector("text=6 sample posts on the site");
    assert(posts.length === 6, "six sample posts exist in Ghost");
    await p.click("button:has-text('Remove sample posts')"); await p.waitForSelector("text=No sample posts"); assert(posts.length === 0 && tags.length === 0, "removal cleared the posts and the demo tags");
    await p.click(".card.wide >> button:has-text('Cancel')");

    // dashboard thumbnails
    await p.click("button:has-text('← Themes')"); await p.waitForSelector(".dthumb iframe");
    await p.locator('.themegrid iframe[title="Showcase thumbnail"]').scrollIntoViewIfNeeded(); await p.frameLocator('.themegrid iframe[title="Showcase thumbnail"]').locator(".gb-hero-title").waitFor(); assert(true, "the dashboard shows a live thumbnail of each theme");
    await p.screenshot({ path: "dashboard.png" });

    // deploy with routes opt-in
    await p.locator("button:is(.link,.ui-btn--link)", { hasText: "Showcase" }).click(); await p.waitForSelector(prev);
    await p.click(".bar button:has-text('Deploy')"); assert(!(await p.locator("label:has-text('routes') input").isChecked()), "applying routes is off by default");
    await p.locator("label:has-text('routes') input").check(); await p.click(".modal button:has-text('Deploy')"); await p.waitForSelector("button:has-text('Replace and deploy')"); await p.click("button:has-text('Replace and deploy')"); await p.waitForSelector("p.okmsg", { timeout: 15000 });
    assert((await p.locator(".steps li").count()) === 0, "a clean deploy lists no steps");
    assert(seen.some((r) => r.m === "POST" && r.u.includes("/settings/routes/yaml") && r.raw.includes("/blog/")), "the theme's routes.yaml was uploaded");
    await p.click(".modal button:has-text('Close')"); await p.click("button:has-text('← Themes')");

    // account
    await p.click("[aria-label^='Account menu']"); await p.click("[role=menuitem]:has-text('Account')"); await p.locator('input[autocomplete="current-password"]').first().fill("correct horse battery"); await p.fill('input[autocomplete="new-password"]', "an even longer password"); await p.click("button:has-text('Change password')"); await p.waitForSelector("text=Password changed");
    const del = p.locator("form", { hasText: "Type DELETE" }); await del.locator("input[type=password]").fill("an even longer password");
    assert(await del.locator("button:is(.danger,.ui-btn--danger)").isDisabled(), "delete is disabled until DELETE is typed"); await del.locator('input[autocomplete="off"]').fill("DELETE"); await del.locator("button:is(.danger,.ui-btn--danger)").click();
    await p.waitForSelector("text=Create the owner account"); assert(true, "deleting the account returns to first-run setup");
    assert((await (await fetch(base + "/api/auth/status")).json()).setupRequired === true, "the server really holds no account any more");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M6 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M6 FAIL", e.message); process.exit(1); });
