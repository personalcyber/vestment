// Dropdown prefixes (> | » -), arrow keys and the style options, on real theme output. Self-contained.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const dir = path.join(os.tmpdir(), "gb-m42"); execFileSync("npx", ["tsx", "scripts/fixtures-m42.ts", dir], { stdio: "inherit" });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const main = fs.readFileSync(`${dir}/main.js`, "utf8"), css = fs.readFileSync(`${dir}/screen.css`, "utf8");
  const open = async (name, o = {}) => { const ctx = await b.newContext({ viewport: { width: 1100, height: 700 }, ...o }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${name}.html`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: main }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: css }); return r.fulfill({ status: 204, body: "" }); });
    await p.goto("http://x.test/"); await p.waitForSelector(".gb-has-sub"); return { p, errs, ctx }; };
  // ---- every prefix nests under the link above it
  { const { p, errs, ctx } = await open("base");
    const t = await p.evaluate(() => ({ top: [...document.querySelectorAll("#gb-nav > ul > li")].map((l) => l.firstElementChild.textContent), subs: [...document.querySelectorAll("#gb-nav > ul > li")].map((l) => [...l.querySelectorAll(".gb-sub a")].map((a) => a.textContent)) }));
    assert(JSON.stringify(t.top) === JSON.stringify(["Home", "Products", "-5% sale", "Company", "About"]), "top level keeps -5% sale as an ordinary link: " + t.top);
    assert(JSON.stringify(t.subs[1]) === JSON.stringify(["Plans", "Docs"]) && JSON.stringify(t.subs[3]) === JSON.stringify(["Team"]), "> and | nest under Products, » under Company: " + JSON.stringify(t.subs));
    // ---- arrow keys
    const toggle = p.locator("#gb-nav > ul > li:nth-child(2) > .gb-sub-btn"); await toggle.focus(); await p.keyboard.press("ArrowDown");
    const focused = () => p.evaluate(() => document.activeElement.textContent);
    assert((await focused()) === "Plans" && (await toggle.getAttribute("aria-expanded")) === "true", "ArrowDown on the toggle opens the dropdown and focuses the first link");
    await p.keyboard.press("ArrowDown"); assert((await focused()) === "Docs", "ArrowDown moves on"); await p.keyboard.press("ArrowDown"); assert((await focused()) === "Plans", "and wraps round");
    await p.keyboard.press("End"); assert((await focused()) === "Docs", "End jumps to the last link"); await p.keyboard.press("Home"); assert((await focused()) === "Plans", "Home to the first");
    await p.keyboard.press("ArrowUp"); assert((await p.evaluate(() => document.activeElement.className)) === "gb-sub-btn", "ArrowUp from the first link returns to the toggle");
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("Escape"); assert((await toggle.getAttribute("aria-expanded")) === "false" && (await p.evaluate(() => document.activeElement.className)) === "gb-sub-btn", "Escape closes and returns focus to the toggle");
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await ctx.close(); }
  const cs = (p, sel, prop, pseudo) => p.evaluate(([s, pr, ps]) => getComputedStyle(document.querySelector(s), ps || null)[pr], [sel, prop, pseudo]);
  const openFirst = async (p) => { await p.hover("#gb-nav > ul > li:nth-child(2) > a"); await p.waitForSelector(".gb-sub", { state: "visible" }); };
  // ---- style options
  { const { p, ctx } = await open("base"); await openFirst(p); const base = await cs(p, ".gb-sub", "borderTopWidth"); assert(base === "1px" && (await cs(p, ".gb-sub", "boxShadow")) !== "none", "card: bordered with a shadow"); assert((await cs(p, ".gb-sub-ico", "content", "::before")).includes("▾"), "caret indicator by default"); await ctx.close(); }
  { const { p, ctx } = await open("plain"); await openFirst(p); assert((await cs(p, ".gb-sub", "boxShadow")) === "none" && (await cs(p, ".gb-sub", "borderTopColor")) === "rgba(0, 0, 0, 0)", "plain: no shadow, transparent border"); await ctx.close(); }
  { const { p, ctx } = await open("accent"); await openFirst(p); assert((await cs(p, ".gb-sub", "borderTopWidth")) === "3px", "accent: a thick top edge"); assert(parseFloat(await cs(p, ".gb-sub", "minWidth")) >= 288, "wide: at least 18rem"); await ctx.close(); }
  { const { p, ctx } = await open("chevron"); assert((await cs(p, ".gb-sub-ico", "borderBottomWidth", "::before")) === "2px", "chevron indicator is drawn with borders"); await ctx.close(); }
  { const { p, ctx } = await open("none"); assert((await cs(p, ".gb-sub-ico", "opacity", "::before")) === "0", "no indicator on a large screen"); await p.setViewportSize({ width: 390, height: 800 }); assert((await cs(p, ".gb-sub-ico", "opacity", "::before")) === "1", "but it is shown on a phone, where it is the only way in"); await ctx.close(); }
  for (const m of ["fade", "slide"]) { const { p, ctx } = await open(m); await openFirst(p); assert((await cs(p, ".gb-sub", "animationName")) === "gb-sub-in", `${m}: the dropdown animates in`); await ctx.close(); }
  { const { p, ctx } = await open("slide", { reducedMotion: "reduce" }); await openFirst(p); assert((await cs(p, ".gb-sub", "animationName")) === "none", "reduced motion: no animation"); await ctx.close(); }
  { const { p, ctx } = await open("base"); await openFirst(p); assert((await cs(p, ".gb-sub", "animationName")) === "none", "no animation by default"); await ctx.close(); }
  await b.close(); console.log("E2E-M42 PASS");
})().catch((e) => { console.error("E2E-M42 FAIL", e.message); process.exit(1); });
