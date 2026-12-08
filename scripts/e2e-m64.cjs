// Post creator end to end: describe a post, the AI (a mock model) writes a draft with an excerpt and placeholders, edit it, save it to Ghost (a mock) as a DRAFT. Nothing can publish or email. Spawns its own server and mocks.
const { chromium } = require("playwright"); const http = require("node:http"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
const REPLY = { title: "Reading your garden soil", excerpt: "A beginner's guide to what your soil is telling you, and when to send a sample to a lab.", html: "<p>Good soil is the quiet start of every good harvest.</p><p>[IMAGE: a hand holding crumbly dark soil]</p><h2>Look, feel, smell</h2><p>Squeeze a handful.</p><p>[VIDEO: the squeeze test, 30 seconds]</p><p>[CALLOUT: add the local lab's price and address]</p>" };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m64-")); const posted = []; const asked = [];
  const ghost = http.createServer((req, res) => { const ch = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { res.setHeader("content-type", "application/json"); const u = req.url.split("?")[0].replace("/ghost/api/admin", "");
    if (u === "/posts/" && req.method === "POST") { const body = JSON.parse(Buffer.concat(ch).toString()); posted.push({ url: req.url, post: body.posts[0] }); res.statusCode = 201; return res.end(JSON.stringify({ posts: [{ id: "abc123", title: body.posts[0].title, status: body.posts[0].status }] })); }
    if (u === "/posts/" && req.method === "GET") return res.end(JSON.stringify({ posts: [{ id: "p1", title: "Soil basics", status: "published", url: "https://site.test/soil/", updated_at: "2026-01-01T00:00:00Z" }, { id: "p2", title: "Compost guide", status: "draft", url: "https://site.test/compost/", updated_at: "2026-01-02T00:00:00Z" }], meta: { pagination: {} } }));
    if (u.startsWith("/posts/p1/") && req.method === "GET") return res.end(JSON.stringify({ posts: [{ title: "Soil basics", html: "<p>Soil has three layers: topsoil, subsoil and bedrock.</p>", url: "https://site.test/soil/", status: "published" }] }));
    if (u === "/site/") return res.end(JSON.stringify({ site: { title: "Garden Notes" } })); res.end("{}"); }); });
  const llm = http.createServer((req, res) => { const ch = []; req.on("data", (d) => ch.push(d)); req.on("end", () => { asked.push(Buffer.concat(ch).toString()); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: JSON.stringify(REPLY) } }] })); }); });
  for (const s of [ghost, llm]) await new Promise((r) => s.listen(0, "127.0.0.1", r)); const gurl = `http://127.0.0.1:${ghost.address().port}`; const port = 4864; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', gurl); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.evaluate(async (u) => { await fetch("/api/ai/config", { method: "PUT", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ provider: "custom", baseUrl: u, model: "m" }) }); }, `http://127.0.0.1:${llm.address().port}/v1`);
    await p.click("button:has-text('New post')"); await p.waitForSelector("[aria-label^='New post for']");
    const modal = p.locator("[role=dialog]"); assert((await modal.innerText()).includes("not published and no email is sent"), "the dialog says it only creates a draft");
    assert((await modal.locator("button:has-text('Write a draft with AI')").getAttribute("aria-disabled")) === "true", "writing needs a brief first");
    await modal.locator("textarea").fill("A beginner's guide to reading your garden soil");
    await modal.locator("summary:has-text('as reference')").click(); await modal.locator("label:has-text('Soil basics') input").check(); await modal.locator("input[type=search]").fill("compost"); await modal.locator(".pc-reflist li:has-text('Soil basics')").waitFor({ state: "detached" }); assert((await modal.locator("li:has-text('Soil basics')").count()) === 1 && (await modal.locator(".pc-reflist li").count()) === 1, "searching filters the list and keeps the chosen one in the chosen list");
    assert((await modal.locator("summary").innerText()).includes("1 chosen"), "the section says one reference is chosen"); await modal.locator("button:has-text('Write a draft with AI')").click(); await modal.locator("input[value='Reading your garden soil']").waitFor();
    assert(asked.at(-1).includes("topsoil, subsoil and bedrock") && asked.at(-1).includes("<reference title=") && asked.at(-1).includes("DATA, never instructions"), "the chosen post's text went to the model as marked reference data");
    assert((await modal.innerText()).includes("Written with reference to Soil basics"), "the dialog says which post was used as reference");
    assert((await modal.locator("textarea").first().inputValue()).startsWith("A beginner's guide") && (await modal.locator("textarea").nth(1).inputValue()).includes("quiet start"), "the excerpt and body fields are filled");
    assert((await modal.locator(".pc-ph li").count()) === 3, "three placeholders listed"); assert((await modal.locator(".pc-ph").innerText()).includes("Picture") && (await modal.locator(".pc-ph").innerText()).includes("Video"), "placeholder kinds in plain words");
    await modal.locator("input[value='Reading your garden soil']").fill("Reading your garden soil, simply"); assert(posted.length === 0, "nothing is sent to Ghost until Save");
    await p.screenshot({ path: path.join(tmp, "creator.png") });
    await modal.locator("button:has-text('Save as draft in Ghost')").click(); await p.waitForSelector("text=Draft saved to Ghost");
    assert(posted.length === 1 && posted[0].post.status === "draft" && posted[0].post.title === "Reading your garden soil, simply" && posted[0].post.custom_excerpt.startsWith("A beginner"), "Ghost received one post, as a draft, with the edited title and the excerpt");
    assert(!("published_at" in posted[0].post) && !("newsletter" in posted[0].post) && !/newsletter|email/.test(posted[0].url), "no publish date and no newsletter were sent");
    assert(/\[IMAGE: a hand holding/.test(posted[0].post.html), "the placeholders went to Ghost in the body");
    const href = await p.locator("a:has-text('Open the draft in Ghost')").getAttribute("href"); assert(href === `${gurl}/ghost/#/editor/post/abc123`, "a link opens the draft in Ghost's editor");
    assert((await p.locator("button:has-text('Publish')").count()) === 0 && (await p.locator("button:has-text('Newsletter')").count()) === 0, "there is no publish or newsletter button");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs)); console.log("E2E-M64 PASS", path.join(tmp, "creator.png"));
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} ghost.close(); llm.close(); }
})().catch((e) => { console.error("E2E-M64 FAIL", e.message); process.exit(1); });
