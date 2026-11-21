// Page background: a picture behind a page that stays put (or scrolls), sections that let it show through, glass panels, a dark picture; and the editor panel that sets it. Spawns its own server and a picture host.
const { chromium } = require("playwright"); const { spawn, execFileSync } = require("node:child_process"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const pics = http.createServer((req, res) => { res.setHeader("content-type", "image/svg+xml"); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><linearGradient id="g"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/></svg>'); });
  await new Promise((r) => pics.listen(0, "127.0.0.1", r)); const imgUrl = `http://127.0.0.1:${pics.address().port}/bg.svg`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m53-")); execFileSync("npx", ["tsx", "scripts/fixtures-m53.ts", dir, imgUrl], { stdio: "inherit" });
  const port = 4853; const app = `http://127.0.0.1:${port}`; const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), GHOSTBUILDER_DATA: path.join(dir, "data") }, stdio: "ignore", detached: true });
  const b = await chromium.launch(); const errs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1100, height: 700 } }); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    const top = (sel) => p.evaluate((s) => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
    await p.goto("file://" + dir + "/fixed.html"); assert(await top(".gb-pagebg") === 0, "the picture layer starts at the top of the screen"); await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(150); assert(await top(".gb-pagebg") === 0, "a fixed picture stays put while the page scrolls");
    assert(await p.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 500), "the page is long enough to scroll");
    assert(await p.evaluate(() => getComputedStyle(document.querySelector(".gb-bg-none")).backgroundColor) === "rgba(0, 0, 0, 0)", "a section with no background is transparent, so the picture shows through");
    const glass = await p.evaluate(() => { const s = getComputedStyle(document.querySelector(".gb-bg-glass")); return { bd: s.backdropFilter || s.webkitBackdropFilter, bg: s.backgroundColor }; }); assert(/blur/.test(glass.bd) && /rgba?\([^)]*,\s*0?\.\d+\)|color\(/.test(glass.bg), "a glass section is a translucent blurred panel: " + JSON.stringify(glass));
    const sharp = require(require.resolve("sharp", { paths: [process.cwd()] })); await p.evaluate(() => window.scrollTo(0, 0)); const box = await p.evaluate(() => { const r = document.querySelector(".gb-bg-none").getBoundingClientRect(); return { y: Math.max(0, Math.round(r.top + 10)) }; });
    const shot = await p.screenshot({ clip: { x: 1086, y: box.y, width: 8, height: 8 } }); const st = await sharp(shot).stats(); const [rr, gg, bl] = st.channels.map((c) => c.mean);
    assert(rr < 180 && bl > 150, "the picture really shows where a transparent section is (pixel r/g/b " + [rr, gg, bl].map(Math.round) + ")");
    await p.goto("file://" + dir + "/scroll.html"); const t0 = await top(".gb-pagebg"); await p.evaluate(() => window.scrollTo(0, 500)); await p.waitForTimeout(150); assert(Math.abs((await top(".gb-pagebg")) - (t0 - 500)) <= 2, "a scrolling picture moves with the page");
    await p.goto("file://" + dir + "/dark.html"); const col = await p.evaluate(() => getComputedStyle(document.querySelector(".gb-bg-none h2, .gb-bg-none .gb-title")).color); const [r, g, bb] = col.match(/\d+/g).map(Number); assert(r > 200 && g > 200 && bb > 200, "over a dark picture the see-through sections turn their text light: " + col);
    await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(200); assert(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scroll on a phone");
    // the editor panel
    for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
    const ui = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); ui.on("pageerror", (e) => errs.push(e.message)); const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    await ui.goto(app); await ui.fill('input[autocomplete="username"]', "owner"); await ui.fill("input[type=password]", "correct horse battery"); await ui.click("text=Create account"); await ui.click("text=I've saved it"); await ui.waitForSelector("button:has-text('New theme')");
    const t = await (await ui.request.post(`${app}/api/themes`, { headers: H, data: { name: "Bg", template: "starter" } })).json(); await ui.goto(`${app}/#/theme/${t.id}`); await ui.waitForSelector("summary:has-text('Page background')");
    await ui.click("summary:has-text('Page background')"); await ui.fill("input[aria-label='Picture behind this page URL']", imgUrl); await ui.locator("input[aria-label='Picture behind this page URL']").blur(); await ui.waitForSelector("label:has-text('Behaviour') select");
    const get = async () => (await (await ui.request.get(`${app}/api/themes/${t.id}`)).json()).theme.pageBackgrounds.home;
    assert((await get())?.image === imgUrl && (await get()).effect === "fixed", "pasting a picture address turns the background on for the page");
    await ui.selectOption("label:has-text('Behaviour') select", "scroll"); await ui.waitForTimeout(400); assert((await get()).effect === "scroll", "the behaviour can be changed");
    await ui.selectOption("label:has-text('Picture is') select", "dark"); await ui.waitForTimeout(400); assert((await get()).tone === "dark", "the picture can be marked dark");
    const frame = ui.frameLocator('iframe[title="Preview"]'); await frame.locator(".gb-pagebg").first().waitFor({ timeout: 8000 }); assert(await frame.locator(".gb-pagebg-dark").count() === 1, "the preview shows the picture layer");
    await ui.click("button:has-text('Remove')"); await ui.waitForTimeout(500); assert((await (await ui.request.get(`${app}/api/themes/${t.id}`)).json()).theme.pageBackgrounds.home === undefined, "Remove takes the background off");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M53 PASS");
  } finally { await b.close(); pics.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M53 FAIL", e.message); process.exit(1); });
