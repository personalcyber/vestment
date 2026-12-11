// Admin area and roles in the browser: invite an editor and a viewer, each sees only their site, the viewer is read-only, and the audit log shows it. Fresh server on 4747.
const { chromium } = require("playwright");
const base = process.argv[2] || "http://127.0.0.1:4747"; const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const open = async () => { const c = await b.newContext({ viewport: { width: 1400, height: 900 } }); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return { c, p }; };
  const api = (p, method, path, body) => p.evaluate(async ([m, u, bd]) => { const r = await fetch(u, { method: m, headers: { "x-gb-csrf": "1", ...(bd ? { "content-type": "application/json" } : {}) }, body: bd ? JSON.stringify(bd) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; }, [method, path, body]);
  const { p: o } = await open();
  await o.goto(base); await o.fill('input[autocomplete="username"]', "owner"); await o.fill('input[type=password]', "correct horse battery"); await o.click("text=Create account"); await o.click("text=I've saved it"); await o.waitForSelector("text=Themes");
  const site = async (name) => (await api(o, "POST", "/api/sites", { name, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).json.id;
  const A = await site("Alpha site"), B = await site("Beta site"); const thA = (await api(o, "POST", "/api/themes", { name: "Theme A", siteId: A })).json.id, thB = (await api(o, "POST", "/api/themes", { name: "Theme B", siteId: B })).json.id;
  await o.reload(); await o.waitForSelector("text=Alpha site");
  // ---- invite two people from the Admin area ----
  const invite = async (siteName, role) => { await o.click("button:has-text('Admin')"); await o.click("button:has-text('Invite someone')"); await o.locator(`label:has-text('${siteName}') select`).selectOption(role); await o.click("button:has-text('Create link')"); await o.waitForSelector("text=Send this link"); const url = (await o.locator("code.token").first().innerText()).trim(); await o.click("button:has-text('Done')"); await o.click("button:has-text('Themes')"); return url; };
  const edLink = await invite("Alpha site", "editor"), vwLink = await invite("Beta site", "viewer"); assert(/\?invite=gbi_/.test(edLink) && /\?invite=gbi_/.test(vwLink), "each invite gives a one-time link");
  const join = async (link, name) => { const { c, p } = await open(); await p.goto(link); await p.waitForSelector("text=You have been invited"); await p.fill('input[autocomplete="username"]', name); await p.fill('input[type=password]', "a long enough password"); await p.click("button:has-text('Create my account')"); await p.waitForSelector("text=Themes"); return { c, p }; };
  const ed = await join(edLink, "edie"), vw = await join(vwLink, "vic");
  assert((await b.newContext().then(async (c) => { const p = await c.newPage(); await p.goto(edLink); await p.waitForSelector("text=not valid any more"); return true; })), "an invitation link works once");
  // ---- each sees only their site ----
  assert((await ed.p.locator("text=Alpha site").count()) >= 1 && (await ed.p.locator("text=Beta site").count()) === 0, "the editor sees only their site");
  assert((await ed.p.locator("button:has-text('Theme A')").count()) === 1 && (await ed.p.locator("button:has-text('Theme B')").count()) === 0, "and only its themes");
  assert((await ed.p.locator("button:has-text('Admin')").count()) === 0 && (await ed.p.locator("button:has-text('Integrations')").count()) === 0, "an editor is not offered the admin area or provider keys");
  assert((await ed.p.locator("form button:has-text('Connect site')").count()) === 0, "nor adding sites");
  assert((await api(ed.p, "GET", `/api/themes/${thB}`)).status === 404 && (await api(ed.p, "GET", "/api/audit")).status === 403, "the server answers 404 for another site's theme and 403 for the admin log");
  // ---- editor: can edit, cannot deploy ----
  await ed.p.click("button:has-text('Theme A')"); await ed.p.waitForSelector("aside.left"); await ed.p.waitForTimeout(800);
  assert(await ed.p.locator("button:has-text('Deploy')").isDisabled(), "Deploy is disabled for an editor");
  assert((await api(ed.p, "POST", `/api/themes/${thA}/deploy`, {})).status === 403, "and the server refuses it too");
  assert((await ed.p.locator("button:has-text('Browse sections')").count()) === 1, "an editor can add sections");
  // ---- viewer: read-only ----
  await vw.p.click("button:has-text('Theme B')"); await vw.p.waitForSelector("aside.left"); await vw.p.waitForTimeout(800);
  assert((await vw.p.locator("text=You can look at this theme but not change it").count()) === 1, "the viewer sees a read-only notice");
  for (const t of ["Browse sections", "Images", "Forms", "Words"]) assert((await vw.p.locator(`button:has-text('${t}')`).count()) === 0, `no “${t}” for a viewer`);
  assert(await vw.p.locator("button:has-text('Deploy')").isDisabled(), "Deploy is disabled for a viewer");
  assert((await api(vw.p, "POST", `/api/themes/${thB}/commands`, { commands: [{ op: "updateDesign", patch: {} }] })).status === 403, "forced edits are refused by the server");
  assert((await api(vw.p, "GET", `/api/themes/${thB}`)).status === 200, "but reading is fine");
  // ---- owner: change access in the matrix, read the audit log ----
  await o.click("button:has-text('Admin')"); await o.click("button[role=tab]:has-text('Site access')"); await o.locator("select[aria-label='edie on Alpha site']").selectOption("manager"); await o.waitForSelector("text=Access updated");
  assert((await api(ed.p, "GET", "/api/auth/me")).status === 401, "a changed grant signs the person out so it applies at once");
  await o.click("button[role=tab]:has-text('Audit log')"); await o.fill("input[aria-label='Action starts with']", "user."); await o.waitForSelector("td:has-text('user.accepted')");
  assert((await o.locator("td:has-text('user.invited')").count()) >= 2 && (await o.locator("td:has-text('user.accepted')").count()) >= 2, "the log shows invitations and acceptances");
  await o.fill("input[aria-label='Action starts with']", "grant."); await o.waitForSelector("td:has-text('grant.set')"); assert(true, "and the access change");
  await o.fill("input[aria-label='Action starts with']", ""); await o.click("button:has-text('Verify chain')"); await o.waitForSelector("text=Chain intact"); assert(true, "the chain verifies");
  await o.click("button[role=tab]:has-text('Security policy')"); await o.waitForSelector("text=Require two-step verification"); await o.selectOption("select >> nth=0", "admins"); await o.click("button:has-text('Save')");
  await o.waitForSelector("text=lock yourself out"); assert(true, "requiring two-step is refused until an owner has set it up");
  assert(errs.length === 0, "no page errors: " + JSON.stringify(errs)); await b.close(); console.log("E2E-M41 PASS");
})().catch((e) => { console.error("E2E-M41 FAIL", e.message); process.exit(1); });
