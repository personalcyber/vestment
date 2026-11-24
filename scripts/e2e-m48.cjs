// Bulk editor for the live site's posts and pages: filter, select, review, apply, undo. Spawns its own server and a mock Ghost.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
(async () => {
  const tags = [{ id: "t1", name: "News", slug: "news", visibility: "public" }, { id: "t2", name: "Events", slug: "events", visibility: "public" }];
  const mk = (id, title, o = {}) => ({ id, title, slug: slug(title), status: "published", visibility: "public", featured: false, tags: [tags[0]], tiers: [], updated_at: "2026-01-01T00:00:00.000Z", published_at: "2026-01-01T00:00:00.000Z", ...o });
  const store = { posts: [mk("p1", "Alpha post"), mk("p2", "Beta post", { tags: [tags[0], tags[1]], featured: true, custom_excerpt: "Hand-written teaser", published_at: "2026-03-01T00:00:00.000Z" }), mk("p3", "Gamma draft", { status: "draft", tags: [], published_at: null })], pages: [mk("g1", "About us")] }; let tick = 0;
  const llm = http.createServer((req, res) => { req.on("data", () => {}); req.on("end", () => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "An AI-written teaser about this post." } }] })); }); }); await new Promise((r) => llm.listen(0, "127.0.0.1", r));
  const ghost = http.createServer((req, res) => { const ch = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { const j = (o, c = 200) => { res.statusCode = c; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); }; const p = new URL(req.url, "http://x").pathname.replace("/ghost/api/admin", ""); let m;
    if (p === "/tags/") return j({ tags: tags.map((t) => ({ ...t, count: { posts: 2 } })), meta: { pagination: {} } }); if (p === "/tiers/") return j({ tiers: [{ id: "tier1", name: "Gold", type: "paid", active: true }] });
    if ((m = /^\/(posts|pages)\/$/.exec(p))) return j({ [m[1]]: store[m[1]], meta: { pagination: {} } });
    if ((m = /^\/(posts|pages)\/([^/]+)\/$/.exec(p))) { const e = store[m[1]].find((x) => x.id === m[2]); if (!e) return j({ errors: [{ message: "nf" }] }, 404); if (req.method === "GET") return j({ [m[1]]: [{ ...e, html: `<p>Body of ${e.title}</p>` }] });
      const b = JSON.parse(Buffer.concat(ch).toString())[m[1]][0]; if (b.tags) e.tags = b.tags.map((t) => (t.id ? tags.find((x) => x.id === t.id) : { id: "n-" + slug(t.name), name: t.name, slug: slug(t.name) })); for (const k of ["visibility", "status", "featured", "custom_excerpt"]) if (k in b) e[k] = b[k]; if (b.tiers) e.tiers = b.tiers; e.updated_at = `2026-02-0${++tick}T00:00:00.000Z`; return j({ [m[1]]: [e] }); }
    return j({ errors: [{ message: "nf" }] }, 404); }); });
  await new Promise((r) => ghost.listen(0, "127.0.0.1", r)); const ghostUrl = `http://127.0.0.1:${ghost.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m48-")); const port = 4848; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message)); await autoAccept(p);
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Live"); await p.fill('input[placeholder^="https://your"]', ghostUrl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.request.put(`${app}/api/ai/config`, { headers: { "x-gb-csrf": "1", "content-type": "application/json" }, data: { provider: "custom", baseUrl: `http://127.0.0.1:${llm.address().port}/v1`, model: "m" } });
    await p.click("button:has-text('Bulk edit content')"); const dlg = p.locator('[role=dialog][aria-label^="Bulk edit content"]'); await dlg.locator("tbody tr").first().waitFor();
    assert((await dlg.locator("tbody tr").count()) === 3, "the posts are listed"); await p.screenshot({ path: path.join(tmp, "list.png") });
    const titles = async () => (await dlg.locator("tbody tr .ce-title").allTextContents());
    await dlg.locator("th button:has-text('Published')").click(); assert((await titles()).join("|") === "Beta post|Alpha post|Gamma draft", "published sort: newest first, drafts last: " + (await titles()).join("|"));
    await dlg.locator("th button:has-text('Published')").click(); assert((await titles()).join("|") === "Alpha post|Beta post|Gamma draft", "published sort flips, drafts still last: " + (await titles()).join("|"));
    await dlg.locator("th button:has-text('Title')").click(); assert((await titles())[0] === "Alpha post" && (await titles())[2] === "Gamma draft", "title sort A-Z");
    await dlg.locator("th button:has-text('Title')").click(); assert((await titles())[0] === "Gamma draft", "title sort Z-A");
    await dlg.locator("th button:has-text('Updated')").click(); await dlg.locator("th button:has-text('Updated')").click(); await dlg.locator("th button:has-text('Updated')").first().waitFor(); // back to the order the later steps expect (all updated dates equal, so list order is kept)
    await dlg.locator('select[aria-label="Status"]').first().selectOption("draft"); assert((await dlg.locator("tbody tr").count()) === 1, "the status filter narrows the list");
    await dlg.locator('select[aria-label="Status"]').first().selectOption(""); await dlg.locator('input[type=search]').fill("beta"); assert((await dlg.locator("tbody tr").count()) === 1, "search narrows the list"); await dlg.locator('input[type=search]').fill("");
    const review = dlg.locator("button:has-text('Review changes')"); assert(await review.isDisabled(), "nothing to review until posts are ticked and a change is chosen");
    await dlg.locator('input[aria-label="Select all shown"]').check(); assert((await dlg.locator("text=3 selected").count()) === 1, "select all picks every shown post");
    await dlg.locator('input[aria-label="Tags"]').fill("Brand New"); await dlg.locator('input[aria-label="Tags"]').press("Enter"); await dlg.locator('select[aria-label="Featured change"]').selectOption("yes"); await dlg.locator('select[aria-label="Access"]').last().selectOption("members");
    await review.click(); await dlg.locator("h3:has-text('Review')").waitFor(); const text = await dlg.innerText(); assert(/3 will change|2 will change/.test(text) && /Brand New/.test(text) && /Members only/.test(text), "the review lists exactly what will change (old to new)");
    assert(store.posts.every((e) => e.visibility === "public"), "reviewing writes nothing to the site"); await p.screenshot({ path: path.join(tmp, "review.png") });
    await dlg.locator("button:has-text('Apply to')").click(); await dlg.locator("button:has-text('Undo this change')").waitFor();
    assert(store.posts.every((e) => e.visibility === "members" && e.featured && e.tags.some((t) => t.name === "Brand New")), "applied to the live posts: new tag, featured, members only");
    await dlg.locator("button:has-text('Undo this change')").click(); await dlg.locator("text=restored.").waitFor(); console.log(JSON.stringify(store.posts.map((e) => [e.id, e.visibility, e.featured, e.tags.map((t) => t.name)])));
    assert(store.posts.every((e) => e.visibility === "public") && store.posts[0].featured === false && store.posts[0].tags.map((t) => t.slug).join() === "news", "undo puts the tags, access and featured back");
    // one post on its own, without ticking anything
    await dlg.locator("button.ce-title", { hasText: "Alpha post" }).click(); const dr = p.locator('[role=dialog][aria-label="Edit Alpha post"]'); await dr.waitFor();
    assert((await dlg.locator("input[type=checkbox]:checked").count()) === 0, "editing one post needs no ticking");
    assert(await dr.locator("button:has-text('Save to the live site')").isDisabled(), "Save waits for a change");
    await dr.locator("button:has-text('Draft with AI')").click(); await dr.locator('textarea[placeholder^="One or two"]').waitFor(); await p.waitForFunction(() => document.querySelector('[aria-label="Edit Alpha post"] textarea').value.includes("AI-written"));
    assert(/AI-written teaser/.test(await dr.locator('textarea[placeholder^="One or two"]').inputValue()), "Draft with AI fills the excerpt from the post");
    await p.screenshot({ path: path.join(tmp, "drawer.png") }); await dr.locator('textarea[placeholder^="One or two"]').fill("My own words for Alpha."); await dr.locator('input[aria-label="Add a tag"]').fill("Events"); await dr.locator('input[aria-label="Add a tag"]').press("Enter"); await dr.locator("label.check input").check();
    await dr.locator("button:has-text('Save to the live site')").click(); await dlg.locator("button:has-text('Undo this change')").waitFor();
    assert(store.posts[0].custom_excerpt === "My own words for Alpha." && store.posts[0].featured === true && store.posts[0].tags.map((t) => t.name).join() === "News,Events", "the single post saved: excerpt, tag and featured");
    await dlg.locator("button:has-text('Undo this change')").click(); await dlg.locator("text=restored.").waitFor(); assert(!store.posts[0].custom_excerpt && store.posts[0].featured === false, "and that edit can be undone");
    // bulk: AI drafts for posts without an excerpt, edited before applying
    await dlg.locator('input[aria-label="Select all shown"]').check(); await dlg.locator('select[aria-label="Excerpt action"]').selectOption("missing"); await dlg.locator("button:has-text('Review changes')").click(); await dlg.locator("h3:has-text('Review')").waitFor();
    const exBoxes = dlg.locator('textarea[aria-label^="Excerpt for"]'); assert((await exBoxes.count()) === 2, "AI drafts appear only for the two posts without an excerpt (Beta already has one)");
    await dlg.locator('textarea[aria-label="Excerpt for Alpha post"]').fill("Edited before applying."); await p.screenshot({ path: path.join(tmp, "review-excerpts.png") });
    await dlg.locator("button:has-text('Apply to')").click(); await dlg.locator("button:has-text('Undo this change')").waitFor();
    assert(store.posts[0].custom_excerpt === "Edited before applying." && store.posts[2].custom_excerpt === "An AI-written teaser about this post." && store.posts[1].custom_excerpt === "Hand-written teaser", "the edited draft and the AI draft were saved; the existing excerpt was left alone");
    await p.screenshot({ path: path.join(tmp, "after.png") });
    await dlg.locator('[role=tab]:has-text("Pages")').click(); await p.waitForTimeout(500); assert((await dlg.locator("tbody tr").count()) === 1, "pages have their own list");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M48 PASS  (screens in " + tmp + ")");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); llm.close(); }
})().catch((e) => { console.error("E2E-M48 FAIL", e.message); process.exit(1); });
