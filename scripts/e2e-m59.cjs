// SEO fixes in the bulk editor: the SEO column and filter, "Fix problems with AI", editing a draft in the review, apply, undo, and the one-item drawer. Spawns its own server, a mock Ghost and a mock model.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const mk = (id, title, o = {}) => ({ id, title, slug: id, status: "published", visibility: "public", featured: false, tags: [], tiers: [], updated_at: "2026-01-01T00:00:00.000Z", published_at: "2026-01-01T00:00:00.000Z", meta_title: null, meta_description: "d".repeat(100), og_image: null, feature_image: null, feature_image_alt: null, custom_excerpt: null, html: `<p>Body of ${title}</p>`, ...o });
  const store = { posts: [mk("p1", "A perfectly fine post title", { feature_image: "https://x.test/a.jpg", feature_image_alt: "ok" }), mk("p2", "Gardening for beginners: a long guide", { meta_description: null, feature_image: "https://x.test/b.jpg" }), mk("p3", "Hi", { meta_description: "short" })], pages: [] };
  const llm = http.createServer((req, res) => { const ch = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { const sys = JSON.stringify(JSON.parse(Buffer.concat(ch).toString()).messages[0]); const t = /page title/.test(JSON.stringify(JSON.parse(Buffer.concat(ch).toString()).messages[1])) ? "A better page title" : "A drafted description that tells searchers what they will find in this post about gardens."; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: t } }] })); }); }); await new Promise((r) => llm.listen(0, "127.0.0.1", r));
  let tick = 0; const ghost = http.createServer((req, res) => { const ch = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { const j = (o, c = 200) => { res.statusCode = c; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); }; const p = new URL(req.url, "http://x").pathname.replace("/ghost/api/admin", ""); let m;
    if (p === "/tags/") return j({ tags: [], meta: { pagination: {} } }); if (p === "/tiers/") return j({ tiers: [] }); if (p === "/settings/") return j({ settings: [{ key: "cover_image", value: "https://x.test/cover.jpg" }] });
    if ((m = /^\/(posts|pages)\/$/.exec(p))) return j({ [m[1]]: store[m[1]], meta: { pagination: {} } });
    if ((m = /^\/(posts|pages)\/([^/]+)\/$/.exec(p))) { const e = store[m[1]].find((x) => x.id === m[2]); if (!e) return j({ errors: [{ message: "nf" }] }, 404); if (req.method === "GET") return j({ [m[1]]: [e] });
      const b = JSON.parse(Buffer.concat(ch).toString())[m[1]][0]; for (const k of ["meta_title", "meta_description", "og_image", "feature_image_alt"]) if (k in b) e[k] = b[k]; e.updated_at = `2026-02-0${++tick}T00:00:00.000Z`; return j({ [m[1]]: [e] }); }
    return j({ errors: [{ message: "nf" }] }, 404); }); });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m59-")); const port = 4859; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Live"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.request.put(`${app}/api/ai/config`, { headers: { "x-gb-csrf": "1", "content-type": "application/json" }, data: { provider: "custom", baseUrl: `http://127.0.0.1:${llm.address().port}/v1`, model: "m" } });
    await p.click("button:has-text('Bulk edit content')"); const dlg = p.locator('[role=dialog][aria-label^="Bulk edit content"]'); await dlg.locator("tbody tr").first().waitFor();
    const row = (t) => dlg.locator("tbody tr", { hasText: t });
    assert((await row("A perfectly fine").locator(".ce-badge", { hasText: "OK" }).count()) === 1 && (await row("Gardening").locator(".ce-badge", { hasText: "to fix" }).count()) === 1, "the SEO column shows OK and the number of problems");
    await dlg.locator('select[aria-label="SEO"]').selectOption("problems"); assert((await dlg.locator("tbody tr").count()) === 2, "the filter keeps only items with SEO problems");
    await row("Gardening").locator("input[type=checkbox]").click(); await row("Hi").locator("input[type=checkbox]").click();
    await dlg.locator('select[aria-label="SEO action"]').selectOption("fix"); await dlg.locator("button:has-text('Review changes')").click(); await dlg.locator(".ce-review").waitFor();
    const gard = dlg.locator(".ce-review tbody tr", { hasText: "Gardening" });
    assert(/drafted description/.test(await gard.locator('textarea[aria-label^="Meta description"]').inputValue()), "the drafted meta description is shown, editable");
    assert((await gard.locator('input[aria-label^="Featured image alt text"]').count()) === 0, "no alt text is drafted when the model cannot read the picture (it is not on this site)");
    assert(/better page title/.test(await dlg.locator('.ce-review tbody tr', { hasText: "Hi" }).locator('input[aria-label^="Meta title"]').inputValue()), "a too-short title gets a drafted meta title");
    await p.screenshot({ path: path.join(tmp, "review.png") });
    await gard.locator('textarea[aria-label^="Meta description"]').fill("Hand edited description for the gardening guide, long enough to be useful in search.");
    await dlg.locator("button:has-text('Apply to')").click(); await dlg.locator("button:has-text('Undo this change')").waitFor();
    assert(store.posts[1].meta_description.startsWith("Hand edited") && store.posts[2].meta_title === "A better page title" && store.posts[0].meta_description === "d".repeat(100), "the edited text and the other draft were saved; the good post was left alone");
    await dlg.locator("button:has-text('Undo this change')").first().click(); await answer(p); await p.waitForTimeout(900);
    assert(!store.posts[1].meta_description && !store.posts[2].meta_title, "undo put the old SEO values back");
    await dlg.locator('select[aria-label="SEO"]').selectOption(""); await dlg.locator(".ce-title", { hasText: "Gardening" }).click(); const dr = p.locator('[role=dialog][aria-label^="Edit "]'); await dr.waitFor();
    await dr.locator("button:has-text('Fix with AI')").click(); await p.waitForTimeout(800); assert(/drafted description/.test(await dr.locator("textarea").nth(1).inputValue()), "the one-item drawer drafts SEO fixes");
    await dr.locator("button:has-text('Save to the live site')").click(); await p.waitForTimeout(800); assert(/drafted description/.test(store.posts[1].meta_description || ""), "and saves them");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M59 PASS  (screens in " + tmp + ")");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); llm.close(); }
})().catch((e) => { console.error("E2E-M59 FAIL", e.message); process.exit(1); });
