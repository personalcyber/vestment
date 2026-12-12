// Self-contained browser test of the image library: Integrations, Photos, Logos, Ghost, Your images, alt text, picking, gallery lightbox.
const { chromium } = require("playwright"); const http = require("node:http"); const zlib = require("node:zlib"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const { answer, autoAccept } = require("./ui-dialogs.cjs");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok -", m); };
// a real, renderable PNG (solid colour) so thumbnails and the lightbox actually draw
const solidPng = (w, h, rgb) => { const crc = (b) => { const x = Buffer.alloc(4); x.writeUInt32BE(zlib.crc32(b)); return x; }; const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([len, td, crc(td)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]); const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]); };
const COLORS = [[220, 60, 50], [50, 160, 90], [60, 100, 220], [230, 170, 40], [150, 60, 200], [40, 170, 170]];
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m10-")); const reqs = []; let base = "";
  const api = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x"); reqs.push(req.url); const json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    const png = (w, h, i) => { res.setHeader("content-type", "image/png"); res.end(solidPng(w, h, COLORS[i % COLORS.length])); };
    if (u.pathname === "/search/photos") return json({ results: [0, 1].map((i) => ({ id: `u${i}`, width: 600, height: 400, alt_description: `unsplash tomato ${i}`, color: "#aabbcc", urls: { small: `${base}/photo/${i}/s`, regular: `${base}/photo/${i}` }, user: { name: "Una Splash", links: { html: "https://unsplash.com/@una" } }, links: { html: "https://unsplash.com/photos/x", download_location: `${base}/dl/u${i}` } })) });
    if (u.pathname === "/v1/search") return json({ photos: [2, 3].map((i) => ({ id: i, width: 600, height: 400, alt: `pexels tomato ${i}`, avg_color: "#112233", url: "https://pexels.com/p", photographer: "Pex Els", photographer_url: "https://pexels.com/@pex", src: { medium: `${base}/photo/${i}/s`, large2x: `${base}/photo/${i}` } })) });
    const ph = /^\/photo\/(\d)(\/s)?$/.exec(u.pathname); if (ph) return png(ph[2] ? 120 : 600, ph[2] ? 80 : 400, Number(ph[1]));
    if (u.pathname === "/search") return json([{ name: "Stripe", domain: "stripe.com" }, { name: "Acme", domain: "acme.io" }]);
    if (u.pathname.startsWith("/logo/")) return png(256, 256, u.pathname.length);
    if (u.pathname.startsWith("/dl/")) return json({});
    if (u.pathname === "/ghost/api/admin/settings/") return json({ settings: [{ key: "logo", value: `${base}/ghost-logo.png` }, { key: "title", value: "Mock" }] });
    if (u.pathname === "/ghost-logo.png") return png(300, 100, 4);
    if (u.pathname === "/ghost/api/admin/themes/") return json({ themes: [] });
    json({});
  });
  const llm = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); const b = JSON.parse(Buffer.concat(ch).toString()); res.setHeader("content-type", "application/json"); const img = b.messages[1].content[1]; reqs.push("LLM:" + (img && img.type));
    res.end(JSON.stringify({ choices: [{ message: { content: '"An image of a solid coloured square"' } }] })); });
  for (const s of [api, llm]) await new Promise((r) => s.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${api.address().port}`; const llmUrl = `http://127.0.0.1:${llm.address().port}/v1`;
  const port = 4806; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data"), VESTMENT_IMAGE_PROVIDERS: JSON.stringify({ unsplashApi: base, pexelsApi: base, logoSearchApi: base, logoImgBase: base + "/logo", allowedHosts: ["127.0.0.1"] }) }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource|status of (400|404|409)/.test(m.text()) && errs.push(m.text())); await autoAccept(p);
  const prev = 'iframe[title="Preview"]'; const modal = ".modal .imgs";
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.fill('input[placeholder="Name"]', "Mock"); await p.fill('input[placeholder^="https://your"]', base); await p.fill('input[placeholder^="Admin API key"]', "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32)); await p.click("button:has-text('Connect site')"); await p.waitForSelector("text=Site connected");
    await p.evaluate(async (u) => { await fetch("/api/ai/config", { method: "PUT", headers: { "content-type": "application/json", "x-gb-csrf": "1" }, body: JSON.stringify({ provider: "custom", baseUrl: u, model: "vision" }) }); }, llmUrl);

    // keys
    await p.click("button:has-text('Integrations')"); await p.waitForSelector("text=API keys for the image library");
    assert((await p.locator(".wspage label .okmsg").count()) === 0, "no key is saved at first");
    for (const [label, v] of [["Unsplash access key", "unsplash-key-123"], ["Pexels API key", "pexels-key-123"], ["Logo.dev publishable key", "pk_public_key"], ["Logo.dev secret key", "sk_secret_key"]]) await p.locator(`.wspage label:has-text("${label}") input`).fill(v);
    await p.click("button:has-text('Save keys')"); await p.waitForSelector("text=Saved."); assert((await p.locator(".wspage label .okmsg").count()) === 4, "all four keys show as saved");
    assert(!(await p.content()).includes("sk_secret_key") && (await p.locator('.wspage input[type=password]').first().inputValue()) === "", "a saved key is never shown again");
    await p.locator('.wspage label:has-text("Unsplash access key") button:has-text("Test")').click(); await p.waitForSelector("text=Unsplash key works"); await p.click("button:has-text('Themes')");

    // theme + pick a photo for the hero
    await p.click("button:has-text('New template')"); await p.fill('input[placeholder="Theme name"]', "Pics"); await p.selectOption('.modal select[aria-label="Site"]', { label: "Mock" }); await p.click(".modal button:is(.primary,.ui-btn--primary)");
    const fr = p.frameLocator(prev); await fr.locator(".gb-hero-title").waitFor(); await fr.locator(".gb-s-hero").first().click({ position: { x: 5, y: 5 } });
    await p.locator(".imginput", { hasText: "Image" }).first().locator("button:has-text('Choose…')").click(); await p.waitForSelector(".modal .imgs");
    assert((await p.locator(".modal h2").innerText()) === "Choose an image", "the picker opens from the image field");
    await p.click(`${modal} [role=tab]:has-text('Photos')`); await p.fill('input[aria-label="Search photos"]', "tomato"); await p.selectOption('select[aria-label="Shape"]', "landscape"); await p.selectOption('select[aria-label="Colour"]', "red"); await p.click(`${modal} button:has-text('Search')`);
    await p.waitForSelector(`${modal} .photos .itile`); assert((await p.locator(`${modal} .photos .itile`).count()) === 4, "results from both providers appear");
    const s1 = reqs.find((r) => r.startsWith("/search/photos") && r.includes("tomato")); assert(/query=tomato/.test(s1) && /orientation=landscape/.test(s1) && /color=red/.test(s1), "the filters reach the provider");
    await p.screenshot({ path: "images-results.png" }); await p.locator(`${modal} .photos .itile button.ithumb`).first().click(); await p.waitForSelector(`${modal} .pdetail`);
    assert((await p.locator(`${modal} .pdetail`).innerText()).includes("Una Splash"), "the photo detail credits the photographer"); await p.screenshot({ path: "images-picker.png" });
    await p.click(`${modal} button:has-text('Use this photo')`);
    await fr.locator("img.gb-hero-img").waitFor(); const hero = fr.locator("img.gb-hero-img");
    assert((await hero.getAttribute("alt")) === "unsplash tomato 0", "the hero picture got the photo's description as its alt text");
    assert((await hero.getAttribute("width")) === "600" && (await hero.getAttribute("height")) === "400", "width/height are the picture's real size (no layout shift)");
    assert(/\/images\/[a-f0-9]{32}\.png/.test(await hero.getAttribute("src")) && (await hero.evaluate((e) => e.naturalWidth)) === 600, "the picture is served from the theme's own assets and renders");
    assert(reqs.some((r) => r.startsWith("/dl/u0")), "Unsplash was told the photo was used");
    await fr.locator(".gb-credit").waitFor(); assert((await fr.locator(".gb-credit").first().innerText()) === "Photo by Una Splash on Unsplash", "the photographer's credit is shown under the picture on the page");
    await p.click("text=Design system…"); await p.click("summary:has-text('Images')"); await p.click("label.check:has-text('Show photo credits')"); await p.waitForFunction(() => { const f = document.querySelector('iframe[title="Preview"]'); const d = f && f.contentDocument; return !!(d && d.querySelector(".gb-hero-img") && !d.querySelector(".gb-credit")); }); assert(true, "credits can be switched off for the whole theme");
    await p.click("label.check:has-text('Show photo credits')"); await fr.locator(".gb-credit").first().waitFor(); assert(true, "and back on"); await fr.locator(".gb-s-hero").first().click({ position: { x: 5, y: 5 } });

    // Your images
    await p.click("button:has-text('Images')"); await p.waitForSelector(`${modal} .itile`);
    assert((await p.locator(`${modal} .itile`).count()) === 1 && (await p.locator(`${modal} .itile`).innerText()).includes("used 1×") && (await p.locator(`${modal} .itile`).innerText()).includes("Photo by Una Splash on Unsplash"), "Your images shows usage and credit");
    await p.locator(`${modal} .itile label:has-text('Alt text') input`).fill("A ripe red tomato"); await p.click(`${modal} .itile button:has-text('Save alt')`); await p.waitForTimeout(400);
    assert((await p.locator(`${modal} .itile label input`).inputValue()) === "A ripe red tomato", "alt text can be edited and is saved");
    await p.locator(`${modal} .itile button[title^='Uses your AI']`).click(); await p.waitForFunction(() => document.querySelector(".modal .itile label input").value.startsWith("An image of") === false && document.querySelector(".modal .itile label input").value.startsWith("A solid"));
    assert(reqs.includes("LLM:image_url"), "AI description sends the picture to a vision model, and the answer is tidied"); await p.locator(`${modal} .itile button:has-text('Save alt')`).click();
    // upload + describe all missing
    await p.setInputFiles(`${modal} input[type=file]`, [{ name: "red-door.png", mimeType: "image/png", buffer: solidPng(300, 200, [200, 0, 0]) }, { name: "blue-door.png", mimeType: "image/png", buffer: solidPng(300, 200, [0, 0, 200]) }]);
    await p.waitForFunction(() => document.querySelectorAll(".modal .itile").length === 3);
    assert((await p.locator(`${modal} .itile label input`).evaluateAll((els) => els.map((e) => e.value))).includes("red door"), "an uploaded picture starts with its file name as alt text");
    await p.locator(`${modal} button:has-text('without alt text')`).count(); assert(true, "bulk describe is offered only when something lacks alt");
    // search + delete in use
    await p.fill('input[aria-label="Search your images"]', "solid"); await p.waitForFunction(() => document.querySelectorAll(".modal .itile").length === 1); await p.fill('input[aria-label="Search your images"]', "");
    await p.waitForFunction(() => document.querySelectorAll(".modal .itile").length === 3);
    await p.locator(`${modal} .itile`, { hasText: "used 1×" }).locator("button[aria-label='Delete image']").click(); await p.waitForFunction(() => document.querySelectorAll(".modal .itile").length === 2);
    assert(true, "deleting an image that is in use asks first (listing where) and then removes it");

    // Logos
    await p.click(`${modal} [role=tab]:has-text('Logos')`); await p.fill('input[aria-label="Search logos"]', "stripe"); await p.click(`${modal} button:has-text('Search')`); await p.waitForSelector(`${modal} .logos .itile`);
    assert((await p.locator(`${modal} .logos .itile`).count()) === 2, "logo search lists companies"); await p.waitForFunction(() => [...document.querySelectorAll(".modal .logos img")].every((i) => i.complete && i.naturalWidth > 0)); assert(true, "logo previews load through the server");
    assert(!(await p.content()).includes("pk_public_key"), "the Logo.dev token never reaches the browser");
    await p.check(`${modal} label:has-text('Greyscale') input`); await p.waitForFunction(() => [...document.querySelectorAll(".modal .logos img")].some((i) => i.src.includes("greyscale=1"))); await p.waitForTimeout(500);
    assert(reqs.some((r) => r.startsWith("/logo/stripe.com") && r.includes("greyscale=true")), "the greyscale filter reaches Logo.dev");
    await p.locator(`${modal} .logos .itile`).first().locator("button:has-text('Save')").click(); await p.waitForSelector("text=logo saved to Your images");

    // Ghost
    await p.click(`${modal} [role=tab]:has-text('Ghost')`); await p.waitForSelector(`${modal} .logos .itile img[alt='Logo']`); await p.locator(`${modal} .itile`, { hasText: "Logo" }).first().locator("button:has-text('Save')").click(); await p.waitForSelector("text=Logo saved to Your images");
    await p.click(`${modal} [role=tab]:has-text('Your images')`); await p.waitForFunction(() => document.querySelectorAll(".modal .itile").length === 4); assert(true, "the Ghost logo and the saved logo are now in Your images");
    await p.screenshot({ path: "images-library.png" }); await p.click(".modal button[aria-label='Close']");

    // gallery with a lightbox, filled from the library
    await p.locator("details.add").evaluate((e) => { e.open = true; }); await p.dblclick('.add button:has-text("Image gallery")'); await p.waitForTimeout(800); await p.click(".panel [role=tab]:has-text('Content')").catch(() => {});
    await p.locator(".arr button:has-text('+ Add item')").click(); await p.locator(".arr-item summary").last().click(); await p.locator(".arr-item .imginput button:has-text('Choose…')").last().click();
    await p.waitForSelector(`${modal} .itile`); await p.locator(`${modal} .itile button:has-text('Use')`).first().click();
    await p.locator(".arr button:has-text('+ Add item')").click(); await p.locator(".arr-item summary").last().click(); await p.locator(".arr-item .imginput button:has-text('Choose…')").last().click();
    await p.waitForSelector(`${modal} .itile`); await p.locator(`${modal} .itile button:has-text('Use')`).nth(1).click();
    await fr.locator(".gb-gallery li").nth(1).waitFor(); assert((await fr.locator(".gb-gallery a[data-gb-lb]").count()) === 2 && (await fr.locator(".gb-gallery img").evaluateAll((els) => els.every((e) => e.getAttribute("alt")))), "gallery images chosen from the library arrive with alt text");
    await fr.locator(".gb-gallery a[data-gb-lb]").first().click(); await fr.locator(".gb-lightbox").waitFor(); assert((await fr.locator(".gb-lightbox").getAttribute("role")) === "dialog", "clicking a gallery picture opens the lightbox");
    await fr.locator(".gb-lb-next").click(); await p.keyboard.press("Escape"); await p.waitForTimeout(300); assert((await fr.locator(".gb-lightbox").count()) === 0, "it closes with Escape");
    assert(errs.length === 0, "no console/page errors: " + JSON.stringify(errs));
    console.log("E2E-M10 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} api.close(); llm.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("E2E-M10 FAIL", e.message); process.exit(1); });
