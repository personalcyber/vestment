// Browser test of the theme's own JavaScript, using REAL generated theme output: search shortcut, code blocks, load more / infinite scroll.
const { chromium } = require("playwright"); const http = require("node:http"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path"); const { execFileSync } = require("node:child_process");
const zlib = require("node:zlib");
const solid = (w, h, rgb) => { const crc = (b) => { const x = Buffer.alloc(4); x.writeUInt32BE(zlib.crc32(b)); return x; }; const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([l, td, crc(td)]); }; const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]); return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch("IHDR", ih), ch("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), ch("IEND", Buffer.alloc(0))]); };
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m8-")); execFileSync("npx", ["tsx", "scripts/fixtures-m8.ts", dir], { stdio: "inherit" });
  const read = (f) => fs.readFileSync(path.join(dir, f), "utf8"); const requests = [];
  const srv = http.createServer((req, res) => {
    requests.push(req.url); const u = req.url.split("?")[0];
    const send = (t, b) => { res.setHeader("content-type", t); res.end(b); };
    if (u === "/assets/css/screen.css") return send("text/css", read("screen.css")); if (u === "/assets/js/main.js") return send("text/javascript", read("main.js"));
    const feed = (name) => { // /X/ page 1 -> next /X/page/2/ -> /X/page/3/ (last, no button)
      let n = 1; const m = /\/page\/(\d)\/$/.exec(u); if (m) n = Number(m[1]); let html = read(name + ".html");
      html = html.replace(/data-next="[^"]*"/, n >= 3 ? 'data-next=""' : `data-next="/${name}/page/${n + 1}/"`);
      if (n >= 3) html = html.replace(/<div class="gb-more-wrap">[\s\S]*?<\/div>/, ""); // the last page has no "next"
      if (n === 2) html = html.replace(/<li class="gb-post[^>]*>/, (x) => x + "<script>window.__pwn=1</script>"); // a hostile item must not run
      return html.replace(/<h3 class="gb-post-title"><a href="[^"]*">([^<]*)<\/a>/g, (_m, t) => `<h3 class="gb-post-title"><a href="#">${t} (p${n})</a>`);
    };
    for (const name of ["more", "infinite"]) if (u === `/${name}/` || u.startsWith(`/${name}/page/`)) return send("text/html", feed(name));
    const im = /^\/img\/(\d)\.png$/.exec(u); if (im) { res.setHeader("content-type", "image/png"); return res.end(solid(40, 30, [60 * Number(im[1]), 80, 160])); }
    for (const name of ["pages", "search", "code-auto", "code-ln", "code-light", "lightbox", "lightbox-rtl", "lightbox-es", "lightbox-one"]) if (u === `/${name}/`) return send("text/html", read(name + ".html"));
    res.statusCode = 404; res.end("nf");
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(); const errs = [];
  const newPage = async (opts = {}) => { const ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, ...opts }); const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errs.push(m.text())); return p; };
  try {
    // ---- search shortcut
    let p = await newPage(); await p.goto(base + "/search/");
    await p.evaluate(() => { window.__opened = 0; document.querySelector("[data-ghost-search]").addEventListener("click", () => window.__opened++); });
    await p.keyboard.press("Control+k"); assert((await p.evaluate(() => window.__opened)) === 1, "Ctrl+K opens search");
    await p.keyboard.press("Meta+k"); assert((await p.evaluate(() => window.__opened)) === 2, "Cmd+K opens search");
    await p.keyboard.press("/"); assert((await p.evaluate(() => window.__opened)) === 3, "/ opens search");
    await p.evaluate(() => { const i = document.createElement("input"); i.id = "t"; document.body.prepend(i); i.focus(); }); await p.keyboard.type("a/b");
    assert((await p.evaluate(() => window.__opened)) === 3 && (await p.inputValue("#t")) === "a/b", "typing a slash in a field does not hijack the key");
    await p.close();

    // ---- code blocks
    p = await newPage(); await p.addInitScript(() => { window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } }); });
    await p.goto(base + "/code-auto/"); const blocks = p.locator(".gb-code");
    assert((await blocks.count()) === 5, "every code block gets a header bar");
    assert(JSON.stringify(await p.locator(".gb-code-lang").allInnerTexts()) === JSON.stringify(["JAVASCRIPT", "PYTHON", "HTML", "BRAINFUCK", "CODE"].map((x) => x)) || (await p.locator(".gb-code-lang").allInnerTexts()).map((x) => x.toLowerCase()).join() === "javascript,python,html,brainfuck,code", "language shown (known name, raw name, or 'Code')");
    const js = blocks.nth(0); assert((await js.locator(".gb-tk-k", { hasText: "const" }).count()) === 1 && (await js.locator(".gb-tk-s").count()) === 2 && (await js.locator(".gb-tk-c").count()) === 3 && (await js.locator(".gb-tk-n").count()) === 2 && (await js.locator(".gb-tk-f").count()) === 2, "JavaScript is coloured: keywords, strings, comments (line + multi-line), numbers, calls");
    assert((await js.locator(".gb-tk-c", { hasText: "block" }).count()) === 1 && (await js.locator(".gb-tk-c", { hasText: "comment */" }).count()) === 1, "a multi-line comment stays coloured on every line");
    assert((await blocks.nth(1).locator(".gb-tk-k", { hasText: "def" }).count()) === 1 && (await blocks.nth(1).locator(".gb-tk-c").count()) === 2, "Python keywords and # comments are coloured");
    // invariant: highlighting never changes the code's text, and HTML in code is shown, not run
    const texts = await p.locator(".gb-code code").evaluateAll((els) => els.map((e) => e.textContent));
    assert(texts[0].startsWith("// add numbers\nconst total") && texts[2] === '<!-- c --><div class="x"><script>alert(1)</script></div>' && texts[4] === "no language <b>bold</b> & stuff", "the code text is exactly preserved, including <script> and entities");
    assert((await p.locator(".gb-code script, .gb-code b").count()) === 0 && (await p.evaluate(() => typeof window.alert)) === "function", "HTML inside code is never executed or injected");
    await js.locator(".gb-copy").click(); assert((await p.evaluate(() => window.__copied)) === texts[0] && (await js.locator(".gb-copy").innerText()) === "Copied", "Copy puts exactly the code on the clipboard and confirms");
    const bg = async (page) => page.locator(".gb-code").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    assert((await bg(p)) === "rgb(246, 248, 250)", "'auto' theme: a light code block on a light page");
    await p.evaluate(() => document.documentElement.setAttribute("data-theme", "dark")); const darkBg = await bg(p); assert(darkBg !== "rgb(246, 248, 250)" && darkBg !== "rgb(13, 17, 23)", "'auto' theme in dark mode: a step lighter than the page, not pure black: " + darkBg);
    await p.close();
    p = await newPage(); await p.goto(base + "/code-ln/");
    assert((await p.locator(".gb-code").first().locator(".gb-ln").count()) === 4 && (await p.locator(".gb-code").nth(4).locator(".gb-ln").count()) === 1, "line numbers: one numbered row per line (unknown languages too)");
    assert((await p.locator(".gb-ln").first().evaluate((e) => { const c = getComputedStyle(e, "::before"); return c.content + "|" + c.counterIncrement; })) === "counter(ln)|ln 1" && (await p.locator(".gb-code code").first().evaluate((e) => getComputedStyle(e).counterReset)) === "ln 0", "each row increments a counter that its code block resets (numbers count 1, 2, 3…)");
    await p.locator(".gb-code").first().screenshot({ path: "codeblock.png" });
    assert((await p.locator(".gb-code pre").first().evaluate((e) => getComputedStyle(e).whiteSpace)) === "pre-wrap", "wrapping option wraps long lines");
    assert((await bg(p)) === "rgb(13, 17, 23)", "the 'dark' theme is dark on a light page");
    await p.close(); p = await newPage(); await p.goto(base + "/code-light/"); assert((await bg(p)) === "rgb(246, 248, 250)", "the 'light' theme is light"); await p.close();

    // ---- load more
    p = await newPage(); await p.goto(base + "/more/"); const items = () => p.locator(".gb-s-post-feed .gb-post").count(); const first = await items();
    const btn = p.locator("[data-gb-more]"); assert(await btn.isVisible() && (await btn.innerText()) === "Load more", "'Load more' button is shown when JS runs");
    await btn.click(); await p.waitForFunction((n) => document.querySelectorAll(".gb-s-post-feed .gb-post").length === n * 2, first); assert(true, "clicking appends the next page's posts");
    assert((await p.locator(".gb-post-title a", { hasText: "(p2)" }).count()) === first, "the appended posts are from page 2");
    assert((await p.evaluate(() => window.__pwn)) === undefined && (await p.locator(".gb-s-post-feed script").count()) === 0, "scripts in fetched content are not run or inserted");
    await btn.click(); await p.waitForFunction((n) => document.querySelectorAll(".gb-s-post-feed .gb-post").length === n * 3, first); await p.waitForFunction(() => !document.querySelector("[data-gb-more]"));
    assert(true, "the button disappears after the last page");
    await p.close();
    // a next-page link pointing at another site is ignored
    p = await newPage(); await p.route("**/more/", (r) => r.fulfill({ status: 200, contentType: "text/html", body: read("more.html").replace(/data-next="[^"]*"/, 'data-next="https://evil.example/page/2/"') }));
    await p.goto(base + "/more/"); const before = await items(); await p.locator("[data-gb-more]").click(); await p.waitForTimeout(400); assert((await items()) === before && !requests.some((r) => r.includes("evil")), "a cross-origin next link is never fetched"); await p.close();
    // infinite scroll
    p = await newPage(); const reqBefore = requests.length; await p.goto(base + "/infinite/"); let n = await items();
    for (let i = 0; i < 20 && (await p.locator("[data-gb-more]").count()) > 0; i++) { await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(250); n = await items(); } // a reader scrolling down
    const dbg = JSON.stringify({ n, btn: await p.locator("[data-gb-more]").count(), next: await p.locator("[data-gb-more]").evaluate((e) => [e.dataset.next, e.disabled, e.hidden]).catch(() => null), reqs: requests.slice(reqBefore).filter((r) => r.includes("infinite")) });
    assert(n === 18 && (await p.locator("[data-gb-more]").count()) === 0, `infinite scroll loads every page as the end comes into view (3 pages x 6 posts = ${n}), then the button is gone ${dbg}`);
    const mine = requests.slice(reqBefore).filter((r) => r.includes("/infinite/page/")); assert(JSON.stringify(mine) === JSON.stringify(["/infinite/page/2/", "/infinite/page/3/"]), "each page is fetched exactly once, in order: " + mine.join(" "));
    await p.evaluate(() => window.scrollTo(0, 0)); await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(300); assert((await items()) === 18 && requests.slice(reqBefore).filter((r) => r.includes("/infinite/page/")).length === 2, "nothing more is requested once the feed is exhausted"); await p.close();
    // no JavaScript: plain page links
    p = await newPage({ javaScriptEnabled: false }); await p.goto(base + "/more/"); assert(!(await p.locator("[data-gb-more]").isVisible()) && (await p.locator(".gb-pagination").first().isVisible()), "without JavaScript the button stays hidden and the normal page links are shown"); await p.close();
    p = await newPage(); await p.goto(base + "/pages/"); assert((await p.locator("[data-gb-more]").count()) === 0 && (await p.locator("nav.gb-pagination").count()) === 1, "classic page-number pagination is unchanged"); await p.close();

    // ---- lightbox
    const lbPage = async (name, opts = {}) => { const pg = await newPage(opts); await pg.goto(base + "/" + name + "/"); return pg; };
    p = await lbPage("lightbox"); const link = (i) => p.locator("a[data-gb-lb]").nth(i); const box = p.locator(".gb-lightbox"); const shown = () => box.locator("img").getAttribute("src");
    await link(0).click(); await box.waitFor();
    assert((await box.getAttribute("role")) === "dialog" && (await box.getAttribute("aria-modal")) === "true" && (await box.getAttribute("aria-label")) === "Image viewer", "the lightbox is an accessible modal dialog");
    assert((await shown()).endsWith("/img/1.png") && (await box.locator("img").getAttribute("alt")) === "One" && (await box.locator("figcaption").innerText()) === "One", "it shows the full-size picture with its alt text as caption");
    assert((await p.evaluate(() => document.activeElement.className)).includes("gb-lb-close") && (await p.evaluate(() => document.body.style.overflow)) === "hidden", "focus moves into the dialog and the page behind stops scrolling");
    await p.keyboard.press("ArrowRight"); assert((await shown()).endsWith("/img/2.png"), "ArrowRight shows the next picture"); await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); assert((await shown()).endsWith("/img/3.png"), "it wraps around at the start");
    await box.locator(".gb-lb-next").click(); assert((await shown()).endsWith("/img/1.png"), "the Next button works and wraps at the end"); await box.locator(".gb-lb-prev").click(); assert((await shown()).endsWith("/img/3.png"), "so does Previous");
    // swipe (touch): left swipe = next in left-to-right languages
    const swipe = (dx) => box.evaluate((el, d) => { const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 100 }); el.dispatchEvent(new TouchEvent("touchstart", { touches: [t(200)], changedTouches: [t(200)], bubbles: true })); el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(200 + d)], bubbles: true })); }, dx);
    await swipe(-120); assert((await shown()).endsWith("/img/1.png"), "swiping left shows the next picture"); await swipe(120); assert((await shown()).endsWith("/img/3.png"), "swiping right shows the previous one"); await swipe(20); assert((await shown()).endsWith("/img/3.png"), "a tiny drag is not a swipe");
    // focus trap
    const focusClass = () => p.evaluate(() => document.activeElement.className); await p.keyboard.press("Tab"); const f1 = await focusClass(); await p.keyboard.press("Tab"); const f2 = await focusClass(); await p.keyboard.press("Tab"); const f3 = await focusClass();
    assert(new Set([f1, f2, f3]).size === 3 && [f1, f2, f3].every((c) => c.includes("gb-lb-")) && (await focusClass()).includes("gb-lb-"), "Tab cycles through the dialog's buttons and never leaves it"); await p.keyboard.press("Shift+Tab"); assert((await focusClass()) === f2, "Shift+Tab goes backwards");
    await p.screenshot({ path: "lightbox.png" });
    await p.keyboard.press("Escape"); await box.waitFor({ state: "detached" }); assert((await p.evaluate(() => document.activeElement.getAttribute("data-gb-lb"))) !== null && (await p.evaluate(() => document.body.style.overflow)) === "", "Escape closes it, returns focus to the picture you opened, and restores scrolling");
    await p.keyboard.press("ArrowRight"); assert((await box.count()) === 0, "keys do nothing once it is closed (listeners are cleaned up)");
    await link(1).click(); await box.waitFor(); assert((await shown()).endsWith("/img/2.png"), "it can be reopened on any picture"); await box.click({ position: { x: 5, y: 5 } }); await box.waitFor({ state: "detached" }); assert(true, "clicking the dark backdrop closes it");
    await link(0).click(); await box.waitFor(); await box.locator("img").click(); assert((await box.count()) === 1, "clicking the picture itself does not close it"); await p.keyboard.press("Escape");
    const popups = []; p.context().on("page", (pg) => popups.push(pg)); await link(0).click({ modifiers: ["Control"] }); await p.waitForTimeout(300); assert((await box.count()) === 0, "Ctrl+click is left alone (opens the picture normally), no lightbox"); await Promise.all(popups.map((x) => x.close())); await p.close();
    // right-to-left reverses the directions
    p = await lbPage("lightbox-rtl"); await p.locator("a[data-gb-lb]").first().click(); await p.locator(".gb-lightbox").waitFor();
    await p.keyboard.press("ArrowLeft"); assert((await p.locator(".gb-lightbox img").getAttribute("src")).endsWith("/img/2.png"), "RTL: ArrowLeft goes forward");
    await p.locator(".gb-lightbox").evaluate((el) => { const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 100 }); el.dispatchEvent(new TouchEvent("touchstart", { touches: [t(200)], changedTouches: [t(200)], bubbles: true })); el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(320)], bubbles: true })); });
    assert((await p.locator(".gb-lightbox img").getAttribute("src")).endsWith("/img/3.png"), "RTL: swiping right goes forward");
    const closeBox = await p.locator(".gb-lb-close").evaluate((e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(innerWidth - r.right) }; });
    assert(closeBox.left < closeBox.right && closeBox.left <= 20, `RTL: the close button sits at the left edge (logical end): ${JSON.stringify(closeBox)}`);
    const nextBox = await p.locator(".gb-lb-next").evaluate((e) => e.getBoundingClientRect().left < innerWidth / 2); assert(nextBox, "RTL: the Next button is on the left, Previous on the right"); await p.close();
    // translated labels and a single picture
    p = await lbPage("lightbox-es"); await p.locator("a[data-gb-lb]").first().click(); const lbx = p.locator(".gb-lightbox");
    assert((await lbx.getAttribute("aria-label")) === "Visor de imágenes" && (await lbx.locator(".gb-lb-close").getAttribute("aria-label")) === "Cerrar" && (await lbx.locator(".gb-lb-next").getAttribute("aria-label")) === "Siguiente" && (await lbx.locator(".gb-lb-prev").getAttribute("aria-label")) === "Anterior", "the viewer's labels follow the translated words"); await p.close();
    p = await lbPage("lightbox-one"); await p.locator("a[data-gb-lb]").first().click(); await p.locator(".gb-lightbox").waitFor(); assert(await p.locator(".gb-lb-prev").isHidden() && await p.locator(".gb-lb-next").isHidden(), "a single picture has no previous/next buttons"); await p.close();
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M8 PASS");
  } finally { await b.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M8 FAIL", e.message); process.exit(1); });
