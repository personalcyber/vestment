// Browser test of the post sidebar, table of contents and section sizing, using real generated theme output.
const { chromium } = require("playwright"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path"); const { execFileSync } = require("node:child_process");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m11-")); execFileSync("npx", ["tsx", "scripts/fixtures-m11.ts", dir], { stdio: "inherit" });
  const read = (f) => fs.readFileSync(path.join(dir, f)); const ids = JSON.parse(read("ids.json").toString());
  const srv = http.createServer((req, res) => { const u = req.url.split("?")[0]; const send = (t, b) => { res.setHeader("content-type", t); res.end(b); };
    if (u === "/assets/css/screen.css") return send("text/css", read("screen.css")); if (u === "/assets/js/main.js") return send("text/javascript", read("main.js"));
    const m = /^\/([\w-]+)\/$/.exec(u); if (m && fs.existsSync(path.join(dir, m[1] + ".html"))) return send("text/html", read(m[1] + ".html")); res.statusCode = 404; res.end("nf"); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(); const errs = [];
  const open = async (name, w = 1200, h = 800) => { const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); await p.goto(`${base}/${name}/`); return p; };
  const box = (p, sel) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom) }; });
  try {
    // ---------------- sidebar layout
    let p = await open("sb-tall"); const art = await box(p, ".gb-post-layout article"), side = await box(p, ".gb-sidebar");
    assert(side.x > art.x + art.w && Math.abs(side.w - 304) <= 4, `desktop: article on the left, a 19rem sidebar on the right (${side.w}px wide)`);
    for (const w of ["about", "toc", "recent", "tags", "subscribe", "share"]) assert((await p.locator(`.gb-widget-${w}`).count()) === 1, `widget: ${w}`);
    assert((await p.locator(".gb-widget-recent li").count()) >= 3 && (await p.locator(".gb-tagcloud a").count()) >= 1, "recent posts and tags are filled from the site's data");
    assert((await p.locator(".gb-form-stack input").evaluate((e) => getComputedStyle(e).borderTopWidth)) === "1px" && (await p.locator(".gb-ok").evaluate((e) => getComputedStyle(e).display)) === "none", "the subscribe box is styled (even without a Newsletter section)");
    // a sidebar taller than the screen scrolls until its bottom shows, then stays pinned (every widget reachable, still in view)
    assert(await p.locator(".gb-sidebar").evaluate((e) => getComputedStyle(e).position === "sticky" && parseFloat(getComputedStyle(e).top) < 0), "a sidebar taller than the screen is sticky with a negative offset so its bottom is what pins");
    await p.locator(".gb-widget-subscribe form").scrollIntoViewIfNeeded(); await p.waitForTimeout(150); const sub = await box(p, ".gb-widget-subscribe form"); assert(sub.y >= 0 && sub.b <= 800 && await p.locator(".gb-widget-subscribe input").isVisible(), "so its last widget (the subscribe form) can always be scrolled into view and used"); await p.close();
    // a sidebar that fits stays pinned
    p = await open("sb-right"); { const hh = await p.locator(".gb-sidebar").evaluate((e) => Math.round(e.getBoundingClientRect().height)); assert((await p.locator(".gb-sidebar").evaluate((e) => parseFloat(getComputedStyle(e).top))) > 0, `a sidebar that fits on screen is pinned (${hh}px tall in an 800px window)`); }
    await p.evaluate(() => window.scrollTo(0, 2500)); await p.waitForTimeout(150); const st = await box(p, ".gb-sidebar"); assert(st.y >= 60 && st.y <= 100, `sticky: the sidebar stays in view while the article scrolls (top ${st.y}px)`);
    // TOC
    const links = p.locator("[data-gb-toc-list] a"); const n = await links.count(); const hs = await p.locator(".gb-post-layout article h2, .gb-post-layout article h3").count();
    assert(n === hs && n >= 18, `the TOC lists every h2/h3 heading (${n})`); assert((await p.locator(".gb-toc-sub").count()) === (await p.locator(".gb-post-layout article h3").count()) && (await p.locator(".gb-toc-sub").count()) > 0, "h3 headings are nested under their h2");
    const hids = await p.locator(".gb-post-layout article h2, .gb-post-layout article h3").evaluateAll((e) => e.map((x) => x.id)); assert(new Set(hids).size === hids.length && hids.includes("watering") && hids.includes("watering-2"), "heading ids are unique ('watering', 'watering-2')");
    assert((await p.locator("[data-gb-toc-list]").evaluate((e) => e.scrollHeight > e.clientHeight && getComputedStyle(e).overflowY === "auto")), "a long TOC scrolls on its own");
    // spy: scroll to a heading, the matching link becomes current
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200); const cur = () => p.locator("[data-gb-toc-list] a[aria-current=true]").innerText();
    assert((await cur()) === "Getting started", "at the top the first heading is current");
    await p.evaluate(() => document.getElementById("pests").scrollIntoView()); await p.waitForTimeout(250); assert((await cur()) === "Pests", "scrolling to a section highlights it in the contents");
    const inView = await p.locator("[data-gb-toc-list] a[aria-current=true]").evaluate((a) => { const l = a.closest("ol"); return a.offsetTop >= l.scrollTop - 1 && a.offsetTop + a.offsetHeight <= l.scrollTop + l.clientHeight + 1; }); assert(inView, "the current heading's link is kept in view inside the scrolling list");
    await p.evaluate(() => document.getElementById("final-thoughts").scrollIntoView()); await p.waitForTimeout(250); assert((await cur()) === "Final thoughts" && (await p.locator("[data-gb-toc-list]").evaluate((e) => e.scrollTop)) > 0, "the contents list follows the reader down");
    await p.locator("[data-gb-toc-list] a", { hasText: "Soil basics" }).click(); await p.waitForTimeout(250); assert((await p.evaluate(() => location.hash)) === "#soil-basics", "clicking a contents entry jumps to that heading"); await p.close();

    // ---------------- left, not sticky, hidden on phones
    p = await open("sb-left"); const la = await box(p, ".gb-post-layout article"), ls = await box(p, ".gb-sidebar"); assert(ls.x < la.x, "side: left puts the sidebar before the article");
    await p.evaluate(() => window.scrollTo(0, 2500)); await p.waitForTimeout(150); assert((await box(p, ".gb-sidebar")).y < 0, "not sticky: the sidebar scrolls away with the page"); await p.close();

    // ---------------- phones
    p = await open("sb-fold", 390, 800); const pa = await box(p, ".gb-post-layout article"), ps = await box(p, ".gb-sidebar");
    assert(ps.y >= pa.b - 2 && ps.x < 40, "phone: the sidebar sits below the article, full width");
    assert((await p.locator("[data-gb-toc-box]").evaluate((e) => e.open)) === false && await p.locator("[data-gb-toc-box] summary").isVisible(), "phone, 'fold': the contents start folded behind an 'On this page' bar");
    await p.locator("[data-gb-toc-box] summary").click(); assert(await p.locator("[data-gb-toc-box]").evaluate((e) => e.open), "tapping the bar opens it");
    await p.setViewportSize({ width: 1200, height: 800 }); await p.waitForTimeout(200); assert(await p.locator("[data-gb-toc-box]").evaluate((e) => e.open), "back on a desktop width the contents are always open"); await p.close();
    p = await open("sb-open", 390, 800); assert(await p.locator("[data-gb-toc-box]").evaluate((e) => e.open), "phone, 'open': the contents start open"); await p.close();
    p = await open("sb-left", 390, 800); assert(!(await p.locator(".gb-sidebar").isVisible()) && !(await p.locator("[data-gb-toc-box]").isVisible()), "phone, 'hide': the sidebar (and its contents) are hidden"); await p.close();
    p = await open("sb-right", 800, 900); const ta = await box(p, ".gb-post-layout article"), ts = await box(p, ".gb-sidebar"); assert(ts.y >= ta.b - 2, "a tablet-width screen also stacks the sidebar under the article"); await p.close();

    // ---------------- sizing
    p = await open("sizing", 1200, 800); const sec = (k) => `[data-gb-id="${ids[k]}"], #${ids[k]}`; void sec;
    const sections = await p.locator(".gb-s-text").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), i = e.querySelector(".gb-inner").getBoundingClientRect(); return { h: Math.round(r.height), innerTop: Math.round(i.top - r.top), innerBottom: Math.round(r.bottom - i.bottom), padTop: parseFloat(getComputedStyle(e).paddingTop) }; }));
    const byIndex = Object.keys(ids); const S = Object.fromEntries(byIndex.map((k, i) => [k, sections[i]]));
    assert(S.medium.h >= 420 && S.medium.h > S.auto.h, `a minimum height lifts a short section ('medium': ${S.medium.h}px vs ${S.auto.h}px natural)`);
    assert(S.full.h >= 800, `'full' fills the screen (${S.full.h}px in an 800px window)`);
    assert(Math.abs(S.mid.innerTop - S.mid.innerBottom) <= 4 && S.mid.h >= 620, "vertical alignment 'middle' centres the content in a tall section");
    assert(S.bottom.innerBottom <= S.bottom.padTop + 4 && S.bottom.innerTop > 200, "'bottom' sits the content at the bottom");
    assert(S.phonePad.padTop === 100 && S.plain.padTop === 80, "on a desktop the normal spacing applies (phone-only values are ignored)");
    const titleSize = (k) => p.locator(".gb-s-text").nth(byIndex.indexOf(k)).locator(".gb-title").evaluate((e) => parseFloat(getComputedStyle(e).fontSize)); assert((await titleSize("phoneSmall")) === 32 && (await titleSize("phoneLarge")) === 32, "desktop text size is unchanged by the phone setting"); await p.close();
    p = await open("sizing", 390, 800); const ps2 = await p.locator(".gb-s-text").evaluateAll((els) => els.map((e) => ({ pt: parseFloat(getComputedStyle(e).paddingTop), pb: parseFloat(getComputedStyle(e).paddingBottom) })));
    assert(ps2[byIndex.indexOf("phonePad")].pt === 12 && ps2[byIndex.indexOf("phonePad")].pb === 6 && ps2[byIndex.indexOf("plain")].pt === 80, "phone-only spacing: 12px / 6px on a phone, the normal 80px elsewhere");
    const ts2 = async (k) => p.locator(".gb-s-text").nth(byIndex.indexOf(k)).locator(".gb-title").evaluate((e) => parseFloat(getComputedStyle(e).fontSize)); const body = async (k) => p.locator(".gb-s-text").nth(byIndex.indexOf(k)).locator(".gb-prose p").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    assert((await ts2("phoneSmall")) < (await ts2("plain")) && (await ts2("phoneLarge")) > (await ts2("plain")) && (await body("phoneSmall")) < (await body("plain")) && (await body("phoneLarge")) > (await body("plain")), `phone-only text size scales headings and body (${await ts2("phoneSmall")} < ${await ts2("plain")} < ${await ts2("phoneLarge")})`);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow on a phone"); await p.close();
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M11 PASS");
  } finally { await b.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M11 FAIL", e.message); process.exit(1); });
