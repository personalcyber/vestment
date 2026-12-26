// Form entries board (follow-up tracking), in a real browser. Self-contained: spawns its own server, drops entries in through the public form route.
// Checks: List/Board toggle, entries start in New, dragging a card to another column moves it, the detail dialog sets assignee / due date / priority and adds a note,
// the "new" count on the dashboard drops when an entry leaves New, and overdue cards are marked.
const { chromium } = require("playwright"); const { spawn } = require("node:child_process"); const fs = require("node:fs"); const os = require("node:os"); const path = require("node:path");
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gb-m73-")); const port = 4873; const app = `http://127.0.0.1:${port}`;
  const srv = spawn("npx", ["tsx", "apps/server/src/main.ts"], { env: { ...process.env, PORT: String(port), VESTMENT_DATA: path.join(tmp, "data") }, stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(app + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const b = await chromium.launch(); const errs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } }); const H = { "x-gb-csrf": "1", "content-type": "application/json" };
    const call = async (m, u, data) => { const r = await ctx.request.fetch(app + u, { method: m, headers: H, data }); if (!r.ok()) throw new Error(u + " " + r.status() + " " + await r.text()); return r.json(); };
    await call("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await call("POST", "/api/sites", { name: "Blog", ghostUrl: "http://127.0.0.1:1", adminKey: "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32) }); // forms of unlinked themes are templates and are not listed
    const t = await call("POST", "/api/themes", { name: "Forms", template: "blank", siteId: site.id });
    const sec = (await call("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "contact", settings: { title: "Contact" } }] })).theme.pages.home.at(-1); const formId = sec.settings.formId;
    await call("GET", "/api/inbox"); await new Promise((r) => setTimeout(r, 50)); // the first look sets the baseline
    const list = (await call("GET", `/api/forms/${formId}/submissions`)); assert(list.total === 0, "no entries yet");
    // entries arrive after the baseline: insert through the public route with a good origin
    for (const [n, m] of [["Ada", "Question about the picnic"], ["Grace", "Volunteer sign-up"], ["Linus", "Press enquiry"]]) {
      const r = await ctx.request.post(`${app}/f/${formId}`, { form: { name: n, email: `${n.toLowerCase()}@example.com`, message: m } , headers: { origin: app } });
      assert(r.ok() || r.status() < 500, `entry ${n} sent (${r.status()})`);
    }
    const items = (await call("GET", `/api/forms/${formId}/submissions`)).items; if (items.length !== 3) throw new Error("expected 3 entries, got " + items.length);
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`${app}/#/workspace/inbox?form=${formId}`); await p.waitForSelector(".inboxentry");
    assert((await p.locator(".inboxentry").count()) === 3, "list shows the three entries");
    await p.click('[role=tab]:has-text("Board")'); await p.waitForSelector(".ecol");
    assert((await p.locator('.ecol[aria-label="New"] .ecard').count()) === 3, "all three start in New");
    // drag one card to Contacted
    await p.dragAndDrop('.ecol[aria-label="New"] .ecard >> nth=0', '.ecol[aria-label="Contacted"]');
    await p.waitForSelector('.ecol[aria-label="Contacted"] .ecard');
    assert((await p.locator('.ecol[aria-label="New"] .ecard').count()) === 2, "dragging moved the card out of New");
    // open a card, set assignee/priority/due/notes
    await p.click('.ecol[aria-label="Contacted"] .ecard .ui-btn'); await p.waitForSelector('[aria-label="Follow up on this entry"]');
    const dlg = p.locator('[aria-label="Follow up on this entry"]');
    await dlg.locator("label:has-text('Assigned to') select").selectOption({ label: "owner" });
    await dlg.locator("label:has-text('Priority') select").selectOption("high");
    await dlg.locator("input[type=date]").fill("2020-01-02");
    await dlg.locator("textarea").fill("Called and left a message"); await dlg.locator('button:has-text("Add note")').click();
    await dlg.locator(".enotes li").waitFor();
    await dlg.locator('button:has-text("Close")').click();
    const card = p.locator('.ecol[aria-label="Contacted"] .ecard');
    const txt = await card.textContent(); assert(/owner/.test(txt) && /High/.test(txt) && /Overdue/.test(txt) && /1 note/.test(txt), "card shows assignee, priority, overdue and note count: " + txt);
    await p.check("text=Overdue only"); assert((await p.locator(".ecard").count()) === 1, "the overdue filter leaves the one overdue card"); await p.uncheck("text=Overdue only");
    const inbox = await call("GET", "/api/inbox"); assert(inbox.newTotal === 2, "the new count dropped to 2 when one entry left New");
    // survives a reload, view is remembered
    await p.reload(); await p.waitForSelector(".ecol"); assert((await p.locator('.ecol[aria-label="Contacted"] .ecard').count()) === 1, "stage survives a reload and the Board view is remembered");
    if (process.env.GB_SHOT) await p.screenshot({ path: process.env.GB_SHOT });
    assert(!errs.length, "no page errors: " + errs.join("; "));
  } finally { await b.close(); try { process.kill(-srv.pid); } catch {} fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
