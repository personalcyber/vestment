// Regenerates docs/img/11-images, 14-forms and 17-phone-check (the editor's tool panels). Spawns its own server; no Ghost needed.
//   NODE_PATH=/opt/node-tools/node_modules node scripts/docs-screenshots-panels.cjs
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const OUT = path.join(__dirname, "..", "docs", "img");
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-docs-panels-")); const port = 4831; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data"), VESTMENT_PUBLIC_URL: app }, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 1 })).newPage();
  const shot = async (name) => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, name + ".png") }); console.log("shot", name); };
  try {
    await p.goto(app); await p.fill('input[autocomplete="username"]', "owner"); await p.fill('input[type=password]', "correct horse battery"); await p.click("text=Create account"); await p.click("text=I've saved it");
    await p.click("button:has-text('New template')"); await p.waitForSelector(".tpl"); await p.fill('input[placeholder="Theme name"]', "Garden Notes"); await p.click(".modal button:is(.primary,.ui-btn--primary)");
    const fr = p.frameLocator('iframe[title="Preview"]'); await fr.locator(".gb-hero-title").waitFor();
    await p.locator("details.add").evaluate((e) => { e.open = true; }); await p.dblclick('.add button:has-text("Contact (form + details)")'); await p.waitForTimeout(700);
    const cf = fr.locator("form[data-gb-form]:not([data-waitlist])");
    for (const [n, e, m] of [["Grace", "grace@example.com", "Hi, love the site!"], ["Alan", "alan@example.com", "Do you ship to Canada?"]]) {
      await cf.locator('input[name="name"]').fill(n); await cf.locator('input[name="email"]').fill(e); await cf.locator('textarea[name="message"]').fill(m); await cf.locator("button[type=submit]").click();
      await fr.locator(".gb-form-msg", { hasText: "Thanks" }).waitFor(); await p.waitForTimeout(300);
      if (n === "Grace") { await p.reload(); await fr.locator(".gb-hero-title").waitFor(); }
    }
    await p.click(".ribbon button.tool:has-text('Images')"); await p.waitForSelector("section.toolpanel"); await shot("11-images"); await p.click("button[aria-label='Close Images']");
    await p.click(".ribbon button.tool:has-text('Forms')"); await p.waitForSelector("section.toolpanel li"); await p.waitForSelector(".gb-sub"); await shot("14-forms"); await p.click("button[aria-label='Close Forms & signups']");
    await p.click(".ribbon button.tool:has-text('Phone check')"); await p.waitForFunction(() => [...document.querySelectorAll(".pcheck > li")].every((li) => /done|error/.test(li.className)), null, { timeout: 90000 }); await shot("17-phone-check");
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
