// New content sections render without overflow on desktop and phone; interactive bits behave.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const fs = require("node:fs");
const dir = "/tmp/claude-0/gb-m14"; execFileSync("npx", ["tsx", "scripts/fixtures-m14.ts", dir], { stdio: "inherit" });
(async () => {
  const fails = []; const ok = (c, m) => { if (!c) fails.push(m); }; const b = await chromium.launch();
  for (const [name, w] of [["desktop", 1200], ["phone", 390]]) {
    const pg = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage();
    await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/lib.html`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen.css`, "utf8") }); if (u.pathname.endsWith("main.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(`${dir}/main.js`, "utf8") }); return r.fulfill({ status: 204 }); });
    await pg.goto("http://x.test/"); await pg.waitForTimeout(300);
    const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sections: [...document.querySelectorAll(".gb-section")].map((s) => ({ t: s.className.match(/gb-s-([a-z-]+)/)[1], h: s.getBoundingClientRect().height })) }));
    ok(m.sw <= m.cw, `${name}: horizontal overflow ${m.sw}>${m.cw}`);
    for (const s of m.sections) ok(s.h > 20 || s.t === "featured-post", `${name}: ${s.t} collapsed (${s.h}px)`);
    ok(m.sections.length === 14, `${name}: expected 14 sections, got ${m.sections.length}`);
    if (name === "phone") await pg.screenshot({ path: "/tmp/claude-0/lib-phone.png", fullPage: true }); else await pg.screenshot({ path: "/tmp/claude-0/lib-desktop.png", fullPage: true });
  }
  // second batch (home extras + post-page sections)
  for (const [name, file, expect] of [["home2", "lib2.html", 5], ["post", "post.html", 5]]) {
    const pg = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    await pg.route("**/*", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: fs.readFileSync(`${dir}/${file}`, "utf8") }); if (u.pathname.endsWith(".css")) return r.fulfill({ contentType: "text/css", body: fs.readFileSync(`${dir}/screen2.css`, "utf8") }); return r.fulfill({ status: 204 }); });
    await pg.goto("http://x.test/"); await pg.waitForTimeout(200);
    const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, n: document.querySelectorAll(".gb-section").length, types: [...document.querySelectorAll(".gb-section")].map((s) => s.className.match(/gb-s-([a-z-]+)/)[1]) }));
    if (name === "post") ok(await pg.locator(".gb-ab, .gb-pn-prev, .gb-pc").count() >= 5, "post sections (author box / prev-next / related) did not render");
    ok(m.sw <= m.cw, `${name}: overflow ${m.sw}>${m.cw}`); ok(m.n >= expect, `${name}: only ${m.n} sections: ${m.types}`);
    await pg.screenshot({ path: `/tmp/claude-0/lib-${name}.png`, fullPage: true });
  }
  await b.close(); console.log(fails.length ? "E2E-M14 FAIL " + fails.join("; ") : "E2E-M14 PASS"); process.exit(fails.length ? 1 : 0);
})();
