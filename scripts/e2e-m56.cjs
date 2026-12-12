// The editor has a light and a dark theme: Auto follows the system, Light/Dark override it, the choice survives a reload, and text stays readable in both. Spawns its own server.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
const lum = (rgb) => { const c = rgb.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m56-")); const port = 4856; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  const mk = async (scheme) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 800 }, colorScheme: scheme })).newPage(); p.on("pageerror", (e) => errs.push(e.message)); return p; };
  const bg = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const read = (p) => p.evaluate(() => { const g = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e) : null; }; const pb = g("button:is(.primary,.ui-btn--primary)"), card = g(".card"), mu = g(".muted"); return { body: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.body).color, primary: pb && [pb.color, pb.backgroundColor], muted: mu && mu.color, card: card && card.backgroundColor }; });
  try {
    let p = await mk("dark"); await p.goto(app); await p.waitForSelector("button.themebtn");
    const dk = await read(p); assert(lum(dk.body) < 0.05, `Auto on a dark system is dark (${dk.body})`);
    await p.close(); p = await mk("light"); await p.goto(app); await p.waitForSelector("button.themebtn");
    assert(await p.locator("footer.legal button.themebtn, footer.legal select").count() === 0 && await p.locator("button.themebtn.floating").count() === 1, "the picker is an icon button at the top, not in the footer"); const lt = await read(p); assert(lum(lt.body) > 0.6, `Auto on a light system is light (${lt.body})`);
    assert(ratio(lt.text, lt.body) >= 7 && ratio(lt.muted, lt.card) >= 4.5 && ratio(lt.primary[0], lt.primary[1]) >= 4.5, "light: body text, muted text and the primary button are readable (WCAG AA)");
    assert(ratio(dk.text, dk.body) >= 7 && ratio(dk.muted, dk.card) >= 4.5 && ratio(dk.primary[0], dk.primary[1]) >= 4.5, "dark: body text, muted text and the primary button are readable (WCAG AA)");
    // choosing Dark on a light system overrides it, and is remembered
    await p.click("button.themebtn"); await p.click("button.themebtn"); await p.waitForTimeout(100);
    assert(lum(await bg(p)) < 0.05 && (await p.evaluate(() => document.documentElement.dataset.theme)) === "dark", "picking Dark overrides a light system");
    await p.reload(); await p.waitForSelector("button.themebtn"); assert(lum(await bg(p)) < 0.05 && (await p.locator("button.themebtn").getAttribute("aria-label")).includes("Colour theme: Dark"), "the choice survives a reload");
    await p.click("button.themebtn"); await p.waitForTimeout(100); assert(lum(await bg(p)) > 0.6 && !(await p.evaluate(() => document.documentElement.dataset.theme)), "Auto goes back to following the system");
    // inside the editor: the picker is in the bar, and a theme stays readable
    const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    await p.fill('input[autocomplete="username"]', "owner"); await p.fill("input[type=password]", "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it"); await p.waitForSelector("button:has-text('New template')", { timeout: 15000 });
    const t = await (await p.request.post(`${app}/api/themes`, { headers: H, data: { name: "T", template: "blank" } })).json(); await p.goto(`${app}/#/theme/${t.id}`); await p.reload();
    await p.waitForSelector(".bar", { timeout: 15000 }); assert(await p.locator(".bar button.themebtn").count() === 1, "the editor bar has the colour picker");
    await p.click(".bar button.themebtn"); await p.waitForTimeout(150);
    const ed = await p.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".bar")).backgroundColor, right: getComputedStyle(document.querySelector(".right")).color, rbg: getComputedStyle(document.querySelector(".right")).backgroundColor }));
    assert(lum(ed.bar) > 0.6 && ratio(ed.right, ed.rbg) >= 7, "the editor panels are light with readable text in Light");
    if (process.env.SHOT) { await p.screenshot({ path: process.env.SHOT + "/ed-light.png" }); await p.click(".bar button.themebtn"); await p.waitForTimeout(200); await p.screenshot({ path: process.env.SHOT + "/ed-dark.png" }); }
    assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); console.log("E2E-M56 PASS");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} }
})().catch((e) => { console.error("E2E-M56 FAIL", e.message); process.exit(1); });
