import { describe, it, expect, afterEach } from "vitest";
import { boot, setupOwner, addUser, grant, type Booted } from "./helpers.ts";
import { smtpMock } from "./smtpMock.ts";
import { createApp } from "../src/app.ts";
import { readSmtp, siteMailMode, type Mailer } from "../src/mailer.ts";
import { decrypt } from "../src/crypto.ts";
import { checkWebhook, isInternalAddress, mattermostEscape, mattermostWebhookPoster } from "../src/mattermost.ts";
import { exportBundle, importBundle } from "../src/migrate.ts";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const H = 3600_000, DAY = 24 * H;
const SMTP = { host: "smtp.example.com", port: 587, security: "starttls", user: "mailer", from: "vestment@example.com", password: "s3cret-pass" };
type Sent = { to: string; subject: string; text: string; via: string; from: string };

/** Sets a form's own flood threshold (the `notifyFloodAt` setting) through the theme commands, as the editor does. */
async function setFloodAt(s: Awaited<ReturnType<typeof setup>>, formId: string, n: number) {
  const theme = s.b.db.prepare("SELECT t.id AS id, h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head").all().map((r: any) => ({ id: r.id as string, doc: JSON.parse(r.doc) })).find((t) => t.doc.pages.home.some((x: any) => x.settings.formId === formId))!;
  const sec = theme.doc.pages.home.find((x: any) => x.settings.formId === formId);
  await s.o.c.json("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "updateSection", id: sec.id, settings: { notifyFloodAt: n } }] });
}

/** An app whose mail goes to an in-memory list (or fails on demand), with one site, one theme and a contact form on it. */
async function setup(opts: { sites?: number } = {}) {
  const sent: Sent[] = []; const slacks: { url: string; text: string }[] = []; const mms: { url: string; text: string }[] = []; const ctl = { fail: false, failHosts: new Set<string>(), slackFail: false, mmFail: false };
  const mailer: Mailer = async (cfg, m) => { if (ctl.fail || ctl.failHosts.has(cfg.host)) throw new Error("550 mailbox unavailable"); sent.push({ ...m, via: cfg.host, from: cfg.from }); };
  const slackPoster = async (url: string, text: string) => { if (ctl.slackFail) throw new Error("Slack answered 404 (no_service)"); slacks.push({ url, text }); };
  const mattermostPoster = async (url: string, text: string) => { if (ctl.mmFail) throw new Error("Mattermost answered 403 (forbidden)"); mms.push({ url, text }); };
  const b = boot({ app: { mailer, slackPoster, mattermostPoster, digestTickMs: 0, digestSleep: async () => {} } }); const o = await setupOwner(b);
  const forms: { siteId: string; formId: string }[] = [];
  for (let i = 0; i < (opts.sites ?? 1); i++) {
    const site = await o.c.json("POST", "/api/sites", { name: `Blog ${i + 1}`, ghostUrl: "http://127.0.0.1:1", adminKey: KEY });
    const theme = await o.c.json("POST", "/api/themes", { name: `T${i + 1}`, siteId: site.id });
    const r = await o.c.json("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "form", settings: { title: `Contact ${i + 1}` } }] });
    forms.push({ siteId: site.id, formId: r.theme.pages.home.at(-1).settings.formId });
  }
  let n = 0;
  const submit = (formId: string, data: Record<string, unknown>, created = Date.now() + 1000 + n) => { const theme = (b.db.prepare("SELECT id FROM themes LIMIT 1").get() as any).id; b.db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created) VALUES(?,?,?,?,?)").run(`s${String(++n).padStart(5, "0")}`, formId, theme, JSON.stringify(data), created); };
  const tick = (at: number) => (b.app as any).digestTick(at) as Promise<void>;
  const enable = (c: Booted extends never ? never : any, body: object = {}) => c.json("PUT", "/api/digest", { enabled: true, recipient: "admin@example.com", ...body });
  return { b, o, sent, slacks, mms, ctl, forms, submit, tick, enable };
}

describe("mail server settings", () => {
  const mocks: { close(): Promise<void> }[] = []; afterEach(async () => { for (const m of mocks.splice(0)) await m.close(); });

  it("stores the password encrypted, never returns it, and is for owners and admins only", async () => {
    const s = await setup(); const put = await s.o.c.req("PUT", "/api/settings/smtp", SMTP); expect(put.status).toBe(200);
    const view = await s.o.c.json("GET", "/api/settings/smtp"); expect(view).toEqual({ host: "smtp.example.com", port: 587, security: "starttls", user: "mailer", from: "vestment@example.com", hasPassword: true });
    expect(JSON.stringify(view)).not.toContain("s3cret"); expect(JSON.stringify(s.b.db.prepare("SELECT * FROM kv").all())).not.toContain("s3cret-pass");
    expect(readSmtp({ get: (k) => (s.b.db.prepare("SELECT value FROM kv WHERE key=?").get(k) as any)?.value, set: () => {} }, s.b.kek)?.password).toBe("s3cret-pass");
    await s.o.c.req("PUT", "/api/settings/smtp", { ...SMTP, password: undefined, port: 465, security: "tls" }); // a later edit without a password keeps it
    expect((await s.o.c.json("GET", "/api/settings/smtp")).hasPassword).toBe(true);
    const ed = await addUser(s.b, "ed", "user"); expect((await ed.c.req("GET", "/api/settings/smtp")).status).toBe(403); expect((await ed.c.req("PUT", "/api/settings/smtp", SMTP)).status).toBe(403); expect((await ed.c.req("POST", "/api/settings/smtp/test", { to: "a@b.co" })).status).toBe(403);
    expect((await s.o.c.req("PUT", "/api/settings/smtp", { ...SMTP, from: "not an address" })).status).toBe(400); expect((await s.o.c.req("PUT", "/api/settings/smtp", { ...SMTP, port: 0 })).status).toBe(400);
  });

  it("sends a test message through a real SMTP conversation, and reports a refusal", async () => {
    const mock = await smtpMock(); mocks.push(mock); const b = boot({ app: { digestTickMs: 0 } }); const o = await setupOwner(b); mock.state.requireAuth = { user: "mailer", pass: "pw" };
    expect((await o.c.req("PUT", "/api/settings/smtp", { host: "127.0.0.1", port: mock.port, security: "none", user: "mailer", from: "vestment@example.com", password: "pw" })).status).toBe(200);
    const ok = await o.c.req("POST", "/api/settings/smtp/test", { to: "me@example.com" }); expect(ok.status).toBe(200);
    expect(mock.mails).toHaveLength(1); expect(mock.mails[0]).toMatchObject({ from: "vestment@example.com", to: ["me@example.com"], auth: "mailer:pw" }); expect(mock.mails[0].data).toContain("Subject: Vestment test message");
    mock.state.refuse = true; const bad = await o.c.req("POST", "/api/settings/smtp/test", { to: "me@example.com" }); expect(bad.status).toBe(502); expect((await bad.json()).error).toContain("could not be sent");
    await o.c.req("PUT", "/api/settings/smtp", { host: "127.0.0.1", port: mock.port, security: "none", user: "mailer", from: "vestment@example.com", password: "wrong" }); mock.state.refuse = false;
    expect((await o.c.req("POST", "/api/settings/smtp/test", { to: "me@example.com" })).status).toBe(502);
    expect((await o.c.req("POST", "/api/settings/smtp/test", { to: "nope" })).status).toBe(400);
    expect(b.db.prepare("SELECT outcome FROM audit WHERE action='smtp.test' ORDER BY id").all().map((r: any) => r.outcome)).toEqual(["ok", "failed", "failed"]);
  });
});

describe("digest schedule, dedupe and empty periods", () => {
  it("sends one digest per interval with only what is new, and nothing when nothing is", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now();
    const sub = await s.enable(s.o.c); expect(sub.enabled).toBe(true); expect(sub.nextDue).toBeGreaterThan(t0);
    s.submit(f, { name: "Ada", message: "hi" }); s.submit(f, { name: "Bob", message: "yo" });
    await s.tick(t0 + 23 * H); expect(s.sent).toHaveLength(0);                                  // not due yet
    await s.tick(t0 + DAY + H); expect(s.sent).toHaveLength(1);
    expect(s.sent[0].to).toBe("admin@example.com"); expect(s.sent[0].subject).toBe("Vestment: 2 new form submissions"); expect(s.sent[0].text).toContain("Contact 1 (Blog 1): 2 new submissions");
    await s.tick(t0 + DAY + 2 * H); expect(s.sent).toHaveLength(1);                             // a second tick in the same period: not due, and nothing new
    await s.tick(t0 + 3 * DAY); expect(s.sent).toHaveLength(1);                                 // due, but empty: nothing is sent
    const state = await s.o.c.json("GET", "/api/digest"); expect(state.subscription.nextDue).toBe(t0 + 3 * DAY + DAY); expect(state.subscription.lastError).toBeNull();
    s.submit(f, { name: "Cy", message: "late" }); await s.tick(t0 + 4 * DAY); expect(s.sent).toHaveLength(2); expect(s.sent[1].text).toContain("1 new submission"); expect(s.sent[1].text).not.toContain("Ada");
  });

  it("does not report what arrived before it was switched on, and starts over when switched off and on", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId;
    s.submit(f, { name: "Old", message: "before" }, Date.now() - 1000); await s.enable(s.o.c); await s.tick(Date.now() + 2 * DAY); expect(s.sent).toHaveLength(0);
    s.submit(f, { name: "New" }, Date.now() + 1); await s.tick(Date.now() + 3 * DAY); expect(s.sent).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 10)); await s.o.c.json("PUT", "/api/digest", { enabled: false }); s.submit(f, { name: "While off" }, Date.now() - 500); await s.enable(s.o.c); await s.tick(Date.now() + 9 * DAY); expect(s.sent).toHaveLength(1);
  });

  it("leaves unconfirmed waitlist signups out of digests until they are confirmed, then reports them once", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now(); await s.enable(s.o.c, { detail: "full" });
    s.submit(f, { name: "Plain" }); s.submit(f, { name: "Waiting" }); s.b.db.prepare("UPDATE submissions SET member_status='unconfirmed' WHERE data LIKE '%Waiting%'").run();
    await s.tick(t0 + 2 * DAY); expect(s.sent).toHaveLength(1); expect(s.sent[0].text).toContain("1 new submission"); expect(s.sent[0].text).toContain("Plain"); expect(s.sent[0].text).not.toContain("Waiting");
    await s.tick(t0 + 4 * DAY); expect(s.sent).toHaveLength(1); // still waiting: nothing to report
    s.b.db.prepare("UPDATE submissions SET member_status='created', notify_at=? WHERE data LIKE '%Waiting%'").run(t0 + 4.5 * DAY); // confirmed after the earlier digest, though signed up before it
    await s.tick(t0 + 6 * DAY); expect(s.sent).toHaveLength(2); expect(s.sent[1].text).toContain("1 new submission"); expect(s.sent[1].text).toContain("Waiting");
    await s.tick(t0 + 8 * DAY); expect(s.sent).toHaveLength(2);
  });

  it("keeps its place across a restart: the same submissions are never sent twice or skipped", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now(); await s.enable(s.o.c);
    s.submit(f, { name: "A" }); await s.tick(t0 + 2 * DAY); expect(s.sent).toHaveLength(1);
    s.submit(f, { name: "B" });
    const again = createApp({ db: s.b.db, kek: s.b.kek, dataDir: s.b.dir, mailer: async (c, m) => { s.sent.push({ ...m, via: c.host, from: c.from }); }, digestTickMs: 0 });      // a restart: same database, new process
    await (again as any).digestTick(t0 + 4 * DAY); expect(s.sent).toHaveLength(2); expect(s.sent[1].text).toContain("1 new submission"); expect(s.sent[1].text).toContain("Name: B");
    await (again as any).digestTick(t0 + 6 * DAY); expect(s.sent).toHaveLength(2);
  });

  it("does not lose submissions that share a millisecond with the marker", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now(); await s.enable(s.o.c); const at = t0 + 5000;
    s.submit(f, { name: "One" }, at); await s.tick(t0 + 2 * DAY); s.submit(f, { name: "Two" }, at); await s.tick(t0 + 4 * DAY);
    expect(s.sent.map((m) => m.subject)).toEqual(["Vestment: 1 new form submission", "Vestment: 1 new form submission"]); expect(s.sent[1].text).toContain("Two");
  });
});

describe("delivery failures", () => {
  it("keeps the same entries for the retry, shows the error to the admin, and clears it after a success", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now(); await s.enable(s.o.c);
    s.submit(f, { name: "A" }); s.ctl.fail = true; await s.tick(t0 + 2 * DAY);
    let st = (await s.o.c.json("GET", "/api/digest")).subscription; expect(st.lastError).toContain("550"); expect(st.fails).toBe(1); expect(st.lastSent).toBeNull(); expect(st.nextDue).toBeLessThan(t0 + 2 * DAY + DAY);
    const aud = s.b.db.prepare("SELECT outcome, detail FROM audit WHERE action='digest.failed'").all() as any[]; expect(aud).toHaveLength(1); expect(aud[0].outcome).toBe("failed"); expect(aud[0].detail).not.toContain("admin@example.com");
    await s.tick(t0 + 2 * DAY + 1000); expect(s.sent).toHaveLength(0);                          // still backing off
    s.submit(f, { name: "B" }); s.ctl.fail = false; await s.tick(t0 + 2 * DAY + H);
    expect(s.sent).toHaveLength(1); expect(s.sent[0].text).toContain("2 new submissions"); st = (await s.o.c.json("GET", "/api/digest")).subscription; expect(st.lastError).toBeNull(); expect(st.fails).toBe(0);
    await s.tick(t0 + 9 * DAY); expect(s.sent).toHaveLength(1);
  });

  it("reports a clear error when mail is not set up, and will not switch a digest on without it", async () => {
    const s = await setup(); expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, recipient: "a@example.com" })).status).toBe(400);
    expect((await s.o.c.req("PUT", "/api/settings/smtp", SMTP)).status).toBe(200); await s.enable(s.o.c); await s.o.c.req("DELETE", "/api/settings/smtp"); s.submit(s.forms[0].formId, { a: 1 });
    await s.tick(Date.now() + 2 * DAY); expect((await s.o.c.json("GET", "/api/digest")).subscription.lastError).toContain("Mail is not set up");
  });
});

describe("what a digest reveals", () => {
  const long = "x".repeat(300);
  it("counts: no visitor data at all; preview: 3 entries, few fields, short values; full: every field, capped at 50 entries", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now();
    await setFloodAt(s, f, 1000); // this test is about detail levels, not floods
    for (let i = 0; i < 60; i++) s.submit(f, { name: `Person${i}`, email: `p${i}@example.com`, message: long, a: 1, b: 2, c: 3 });
    const read = async (detail: string) => { await s.enable(s.o.c, { detail }); const before = s.sent.length; await s.o.c.json("PUT", "/api/digest", { enabled: false }); return before; };
    await read("counts"); // (configures; the rows were inserted after `since` only if created later: reset below)
    const run = async (detail: string, days: number) => { await s.o.c.json("PUT", "/api/digest", { enabled: false }); s.b.db.exec("DELETE FROM digest_marks"); await s.o.c.json("PUT", "/api/digest", { enabled: true, recipient: "admin@example.com", detail }); s.b.db.prepare("UPDATE digest_subs SET since=0").run(); await s.tick(t0 + days * DAY); return s.sent.at(-1)!.text; };
    const counts = await run("counts", 2); expect(counts).toContain("60 new submissions"); expect(counts).not.toContain("Person"); expect(counts).not.toContain("@example.com");
    const preview = await run("preview", 4); expect(preview.match(/Person\d+/g)).toHaveLength(3); expect(preview).toContain("…and 57 more"); expect(preview).not.toContain(long); expect(preview).toContain("(2 more fields)");
    const full = await run("full", 6); expect(full.match(/Person\d+/g)).toHaveLength(50); expect(full).toContain("…and 10 more"); expect(full).toContain("Message: " + long);
    for (const t of [counts, preview, full]) { expect(t).toContain("not an encrypted channel"); expect(s.sent.every((m) => !m.subject.includes("Person"))).toBe(true); }
  });
  it("labels fields the way visitors saw them", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const t0 = Date.now(); await s.enable(s.o.c); const labels = (await s.o.c.json("GET", "/api/digest")).forms;
    expect(labels).toHaveLength(1); expect(labels[0]).not.toHaveProperty("labels");
    const { listForms } = { listForms: () => s.b.db.prepare("SELECT doc FROM history").all() }; void listForms;
    s.submit(s.forms[0].formId, { name: "Ada", message: "Hello" }); await s.tick(t0 + 2 * DAY); expect(s.sent[0].text).toMatch(/Name: Ada/); expect(s.sent[0].text).toMatch(/Message: Hello/);
  });
});

describe("who receives what", () => {
  it("offers and sends only forms of sites the user may read, and stops when access is removed", async () => {
    const s = await setup({ sites: 2 }); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const [A, B] = s.forms; const t0 = Date.now();
    const ed = await addUser(s.b, "ed", "user"); grant(s.b, ed.id, A.siteId, "editor"); const vw = await addUser(s.b, "vw", "user"); grant(s.b, vw.id, B.siteId, "viewer");
    const offered = (await ed.c.json("GET", "/api/digest")).forms.map((f: any) => f.formId); expect(offered).toEqual([A.formId]);
    expect((await vw.c.json("GET", "/api/digest")).forms).toEqual([]);                          // a viewer may not read submissions
    expect((await ed.c.req("PUT", "/api/digest", { enabled: true, recipient: "ed@example.com", formIds: [B.formId] })).status).toBe(400);
    expect((await ed.c.req("PUT", "/api/digest", { enabled: true, recipient: "ed@example.com", siteIds: [B.siteId] })).status).toBe(400);
    expect((await ed.c.req("PUT", "/api/digest", { enabled: true, recipient: "bad address" })).status).toBe(400);
    expect((await ed.c.req("PUT", "/api/digest", { enabled: true, recipient: "ed@example.com\r\nBcc: x@y.z" })).status).toBe(400); // no header injection
    await ed.c.json("PUT", "/api/digest", { enabled: true, recipient: "ed@example.com" }); await s.enable(s.o.c, { formIds: [B.formId] });
    s.submit(A.formId, { name: "for A" }); s.submit(B.formId, { name: "for B" }); await s.tick(t0 + 2 * DAY);
    const toEd = s.sent.find((m) => m.to === "ed@example.com")!, toOwner = s.sent.find((m) => m.to === "admin@example.com")!;
    expect(toEd.text).toContain("Contact 1") ; expect(toEd.text).not.toContain("Contact 2"); expect(toOwner.text).toContain("Contact 2"); expect(toOwner.text).not.toContain("Contact 1");
    s.b.db.prepare("DELETE FROM site_members WHERE user_id=?").run(ed.id); s.submit(A.formId, { name: "more A" }); s.sent.length = 0; await s.tick(t0 + 4 * DAY);
    expect(s.sent.find((m) => m.to === "ed@example.com")).toBeUndefined();                       // access removed: no more mail
  });
  it("is the caller's own subscription: one user cannot read or change another's", async () => {
    const s = await setup(); const ed = await addUser(s.b, "ed", "user"); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.enable(s.o.c);
    expect((await ed.c.json("GET", "/api/digest")).subscription).toMatchObject({ enabled: false, recipient: "" });
    expect((await (await s.b.client().req("GET", "/api/digest")).status)).toBe(401);
  });
  it("send now reports sent, empty or failed", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); expect((await s.o.c.req("POST", "/api/digest/send-now")).status).toBe(400);
    await s.enable(s.o.c); expect((await s.o.c.json("POST", "/api/digest/send-now")).result).toBe("empty"); s.submit(s.forms[0].formId, { a: 1 }); expect((await s.o.c.json("POST", "/api/digest/send-now")).result).toBe("sent");
    s.submit(s.forms[0].formId, { a: 2 }); s.ctl.fail = true; expect((await s.o.c.json("POST", "/api/digest/send-now")).result).toBe("failed"); expect(s.sent).toHaveLength(1);
  });
});

describe("tools and migration", () => {
  it("the tool registry exposes the settings with the same rules (admin only for the mail server)", async () => {
    const s = await setup(); const ed = await addUser(s.b, "ed", "user"); const call = (c: any, n: string, a: object = {}) => c.req("POST", `/api/v1/tools/${n}`, a);
    expect((await call(ed.c, "get_smtp_settings")).status).toBe(403); expect((await call(ed.c, "update_smtp_settings", SMTP)).status).toBe(403); expect((await call(ed.c, "send_test_email", { to: "a@b.co" })).status).toBe(403);
    expect((await call(s.o.c, "update_smtp_settings", SMTP)).status).toBe(200); expect(JSON.stringify(await (await call(s.o.c, "get_smtp_settings")).json())).not.toContain("s3cret");
    expect((await call(s.o.c, "send_test_email", { to: "me@example.com" })).status).toBe(200); expect(s.sent[0].subject).toBe("Vestment test message");
    expect((await call(ed.c, "update_digest_settings", { enabled: true, recipient: "ed@example.com" })).status).toBe(200); expect((await (await call(ed.c, "get_digest_settings")).json()).result.subscription).toMatchObject({ enabled: true, recipient: "ed@example.com" });
    expect((await call(ed.c, "update_digest_settings", { everyHours: 5 })).status).toBeGreaterThanOrEqual(400);
  });
  it("the mail server and each user's digest survive export and import (digests arrive switched off)", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.enable(s.o.c, { everyHours: 168, detail: "counts" });
    const bytes = await exportBundle({ db: s.b.db, kek: s.b.kek, assetDir: join(s.b.dir, "assets") }, { users: true, sites: true, themes: true, library: false, submissions: false, settings: true }, "a long shared passphrase");
    const t = boot(); mkdirSync(join(t.dir, "assets"), { recursive: true });
    await importBundle({ db: t.db, kek: t.kek, assetDir: join(t.dir, "assets") }, bytes, "a long shared passphrase", { groups: { users: true, sites: true, themes: true, library: false, submissions: false, settings: true } });
    expect(readSmtp({ get: (k) => (t.db.prepare("SELECT value FROM kv WHERE key=?").get(k) as any)?.value, set: () => {} }, t.kek)).toMatchObject({ host: "smtp.example.com", user: "mailer", password: "s3cret-pass" });
    const sub = t.db.prepare("SELECT * FROM digest_subs").get() as any; expect(sub).toMatchObject({ enabled: 0, every_hours: 168, detail: "counts", recipient: "admin@example.com", next_due: null });
    expect((t.db.prepare("SELECT value FROM kv WHERE key='smtp_pass'").get() as any).value).not.toContain("s3cret");
  });
});

describe("per-site mail servers", () => {
  const SITE_B = { host: "mail.site-b.example", port: 465, security: "tls", user: "b-user", from: "news@site-b.example", password: "site-b-secret" };
  const mocks: { close(): Promise<void> }[] = []; afterEach(async () => { for (const m of mocks.splice(0)) await m.close(); });
  const withManager = async (s: Awaited<ReturnType<typeof setup>>, siteId: string, role: "manager" | "editor" | "viewer" = "manager", name = "mgr") => { const u = await addUser(s.b, name, "user"); grant(s.b, u.id, siteId, role); return u; };

  it("a site manager sets only their own site's server; install-wide stays owner/admin; secrets never come back", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; await s.o.c.req("PUT", "/api/settings/smtp", SMTP);
    const mgr = await withManager(s, A.siteId); const ed = await withManager(s, A.siteId, "editor", "ed2");
    expect((await mgr.c.req("PUT", `/api/sites/${A.siteId}/smtp`, SITE_B)).status).toBe(200);
    expect((await ed.c.req("PUT", `/api/sites/${A.siteId}/smtp`, SITE_B)).status).toBe(403); expect((await ed.c.req("GET", `/api/sites/${A.siteId}/smtp`)).status).toBe(403);
    expect([403, 404]).toContain((await mgr.c.req("PUT", `/api/sites/${B.siteId}/smtp`, SITE_B)).status); expect([403, 404]).toContain((await mgr.c.req("GET", `/api/sites/${B.siteId}/smtp`)).status);
    expect((await mgr.c.req("GET", "/api/settings/smtp")).status).toBe(403); expect((await mgr.c.req("PUT", "/api/settings/smtp", SMTP)).status).toBe(403);
    const view = await mgr.c.json("GET", `/api/sites/${A.siteId}/smtp`); expect(view).toMatchObject({ mode: "own", installWideConfigured: true, settings: { host: SITE_B.host, from: SITE_B.from, hasPassword: true } }); expect(JSON.stringify(view)).not.toContain("site-b-secret");
    const raw = (k: string) => (s.b.db.prepare("SELECT value FROM kv WHERE key=?").get(k) as any)?.value as string;
    expect(raw(`smtp_pass:site:${A.siteId}`)).not.toContain("site-b-secret"); expect(decrypt(s.b.kek, raw(`smtp_pass:site:${A.siteId}`), `smtp:site:${A.siteId}`)).toBe("site-b-secret");
    expect(() => decrypt(s.b.kek, raw(`smtp_pass:site:${A.siteId}`), "smtp")).toThrow(); expect(() => decrypt(s.b.kek, raw(`smtp_pass:site:${A.siteId}`), `smtp:site:${B.siteId}`)).toThrow();   // sealed to this site only
    expect((await s.o.c.json("GET", "/api/settings/smtp")).host).toBe("smtp.example.com");                                   // the install-wide server is untouched
    expect((await mgr.c.req("PUT", `/api/sites/${A.siteId}/smtp`, { ...SITE_B, port: 0 })).status).toBe(400);
    expect((await mgr.c.req("DELETE", `/api/sites/${A.siteId}/smtp`)).status).toBe(200); expect((await mgr.c.json("GET", `/api/sites/${A.siteId}/smtp`)).mode).toBe("inherit"); expect(raw(`smtp_pass:site:${A.siteId}`)).toBeUndefined();
  });

  it("sends each site's digest through that site's server, with that server's from address, and one failing server never blocks or repeats the other", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const t0 = Date.now();
    await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.o.c.req("PUT", `/api/sites/${B.siteId}/smtp`, SITE_B); await s.enable(s.o.c);
    s.submit(A.formId, { name: "on A" }); s.submit(B.formId, { name: "on B" });
    s.ctl.failHosts.add(SITE_B.host); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(1); expect(s.sent[0]).toMatchObject({ via: SMTP.host, from: SMTP.from }); expect(s.sent[0].text).toContain("Contact 1"); expect(s.sent[0].text).not.toContain("Contact 2");
    const st = (await s.o.c.json("GET", "/api/digest")).subscription; expect(st.lastError).toContain("Blog 2"); expect(st.lastError).not.toContain("Blog 1"); expect(st.lastSent).not.toBeNull();
    s.ctl.failHosts.clear(); await s.tick(t0 + 2 * DAY + H);
    expect(s.sent).toHaveLength(2); expect(s.sent[1]).toMatchObject({ via: SITE_B.host, from: SITE_B.from }); expect(s.sent[1].subject).toBe("Vestment: 1 new form submission (Blog 2)"); expect(s.sent[1].text).toContain("on B"); expect(s.sent[1].text).not.toContain("on A");
    await s.tick(t0 + 9 * DAY); expect(s.sent).toHaveLength(2);                              // nothing repeated
    const audit = s.b.db.prepare("SELECT detail FROM audit WHERE action='digest.failed'").all() as any[]; expect(audit).toHaveLength(1); expect(audit[0].detail).toContain(B.siteId); expect(audit[0].detail).not.toContain("site-b-secret");
  });

  it("really goes through the site's own SMTP server when it has one, and the shared one when it has none", async () => {
    const shared = await smtpMock(), own = await smtpMock(); mocks.push(shared, own); own.state.requireAuth = { user: "b-user", pass: "site-b-secret" };
    const b = boot({ app: { digestTickMs: 0, digestSleep: async () => {} } }); const o = await setupOwner(b); const mk = async (n: string) => (await o.c.json("POST", "/api/sites", { name: n, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id as string; const A = await mk("A"), B = await mk("B");
    await o.c.req("PUT", "/api/settings/smtp", { host: "127.0.0.1", port: shared.port, security: "none", user: "", from: "shared@example.com" });
    await o.c.req("PUT", `/api/sites/${B}/smtp`, { host: "127.0.0.1", port: own.port, security: "none", user: "b-user", from: "news@site-b.example", password: "site-b-secret" });
    expect((await o.c.req("POST", `/api/sites/${A}/smtp/test`, { to: "me@example.com" })).status).toBe(200); expect((await o.c.req("POST", `/api/sites/${B}/smtp/test`, { to: "me@example.com" })).status).toBe(200);
    expect(shared.mails.map((m) => m.from)).toEqual(["shared@example.com"]); expect(own.mails).toHaveLength(1); expect(own.mails[0]).toMatchObject({ from: "news@site-b.example", auth: "b-user:site-b-secret" });
    await o.c.req("PUT", `/api/sites/${B}/smtp`, { ...SITE_B, host: "127.0.0.1", port: own.port, security: "none", user: "b-user", password: "wrong" });
    const bad = await o.c.req("POST", `/api/sites/${B}/smtp/test`, { to: "me@example.com" }); expect(bad.status).toBe(502); expect(shared.mails).toHaveLength(1);   // a broken own server does not silently fall back to the shared one
  });

  it("a site can switch its notification mail off: no digests for its forms, and the test says why", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const t0 = Date.now(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.enable(s.o.c);
    expect((await s.o.c.req("PUT", `/api/sites/${B.siteId}/smtp`, { mode: "off" })).status).toBe(200); expect((await s.o.c.json("GET", `/api/sites/${B.siteId}/smtp`)).mode).toBe("off");
    s.submit(A.formId, { name: "on A" }); s.submit(B.formId, { name: "on B" }); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(1); expect(s.sent[0].text).toContain("on A"); expect(s.sent.map((m) => m.text).join()).not.toContain("on B");
    const t = await s.o.c.req("POST", `/api/sites/${B.siteId}/smtp/test`, { to: "me@example.com" }); expect(t.status).toBe(502); expect((await t.json()).error).toContain("switched off");
    expect((await s.o.c.req("DELETE", `/api/sites/${B.siteId}/smtp`)).status).toBe(200); expect((await s.o.c.json("POST", `/api/sites/${B.siteId}/smtp/test`, { to: "me@example.com" })).ok).toBe(true);
  });

  it("with no install-wide server, a site's own server is enough to switch a digest on; with neither, the error names the site", async () => {
    const s = await setup({ sites: 1 }); const A = s.forms[0]; const t0 = Date.now();
    expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, recipient: "a@example.com" })).status).toBe(400);
    await s.o.c.req("PUT", `/api/sites/${A.siteId}/smtp`, SITE_B); expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, recipient: "a@example.com" })).status).toBe(200);
    s.submit(A.formId, { n: 1 }); await s.tick(t0 + 2 * DAY); expect(s.sent[0]).toMatchObject({ via: SITE_B.host });
    await s.o.c.req("DELETE", `/api/sites/${A.siteId}/smtp`); s.submit(A.formId, { n: 2 }); await s.tick(t0 + 4 * DAY);
    expect((await s.o.c.json("GET", "/api/digest")).subscription.lastError).toContain("Mail is not set up for Blog 1");
  });

  it("the tools follow the same rules: a manager may name their site, not the install-wide server", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const mgr = await withManager(s, A.siteId); const call = (c: any, n: string, a: object = {}) => c.req("POST", `/api/v1/tools/${n}`, a);
    expect((await call(mgr.c, "update_smtp_settings", SITE_B)).status).toBe(403); expect((await call(mgr.c, "get_smtp_settings")).status).toBe(403);
    expect((await call(mgr.c, "update_smtp_settings", { ...SITE_B, siteId: A.siteId })).status).toBe(200); expect((await call(mgr.c, "update_smtp_settings", { ...SITE_B, siteId: B.siteId })).status).toBeGreaterThanOrEqual(403);
    const got = (await (await call(mgr.c, "get_smtp_settings", { siteId: A.siteId })).json()).result; expect(got).toMatchObject({ mode: "own", settings: { host: SITE_B.host } }); expect(JSON.stringify(got)).not.toContain("site-b-secret");
    expect((await call(mgr.c, "send_test_email", { to: "me@example.com", siteId: A.siteId })).status).toBe(200); expect(s.sent.at(-1)).toMatchObject({ via: SITE_B.host });
    expect((await call(mgr.c, "update_smtp_settings", { siteId: A.siteId, mode: "off" })).status).toBe(200); expect((await (await call(mgr.c, "get_smtp_settings", { siteId: A.siteId })).json()).result.mode).toBe("off");
    expect((await call(s.o.c, "update_smtp_settings", { host: "x" })).status).toBe(400);   // the install-wide server still needs every field
  });

  it("deleting a site deletes its mail server; export/import re-seals each site's password for the new install", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.o.c.req("PUT", `/api/sites/${A.siteId}/smtp`, SITE_B);
    await s.o.c.req("PUT", `/api/sites/${B.siteId}/smtp`, { mode: "off" });
    const groups = { users: true, sites: true, themes: true, library: false, submissions: false, settings: true };
    const bytes = await exportBundle({ db: s.b.db, kek: s.b.kek, assetDir: join(s.b.dir, "assets") }, groups, "a long shared passphrase");
    const t = boot(); mkdirSync(join(t.dir, "assets"), { recursive: true });
    await importBundle({ db: t.db, kek: t.kek, assetDir: join(t.dir, "assets") }, bytes, "a long shared passphrase", { groups });
    const kvT = { get: (k: string) => (t.db.prepare("SELECT value FROM kv WHERE key=?").get(k) as any)?.value as string | undefined, set: () => {} };
    expect(readSmtp(kvT, t.kek, A.siteId)).toMatchObject({ host: SITE_B.host, user: "b-user", password: "site-b-secret" }); expect(siteMailMode(kvT, B.siteId)).toBe("off"); expect(readSmtp(kvT, t.kek)?.password).toBe("s3cret-pass");
    expect(decrypt(t.kek, kvT.get(`smtp_pass:site:${A.siteId}`)!, `smtp:site:${A.siteId}`)).toBe("site-b-secret");
    const only = boot(); mkdirSync(join(only.dir, "assets"), { recursive: true });                                           // a bundle without sites drops the site-level servers instead of leaving orphans
    const r = await importBundle({ db: only.db, kek: only.kek, assetDir: join(only.dir, "assets") }, bytes, "a long shared passphrase", { groups: { ...groups, sites: false } });
    expect(only.db.prepare("SELECT COUNT(*) AS n FROM kv WHERE key LIKE 'smtp%:site:%'").get()).toEqual({ n: 0 }); void r;
    expect((await s.o.c.req("DELETE", `/api/sites/${A.siteId}`)).status).toBe(200); expect(s.b.db.prepare("SELECT COUNT(*) AS n FROM kv WHERE key LIKE 'smtp%:site:%'").get()).toEqual({ n: 1 });   // only the other site's (off) setting remains
  });
});

describe("Slack channel", () => {
  const HOOK = "https://hooks.slack.com/services/T0001/B0002/abcdEFGH1234";
  const mgrOf = async (s: Awaited<ReturnType<typeof setup>>, siteId: string, role: "manager" | "editor" = "manager", name = "smgr") => { const u = await addUser(s.b, name, "user"); grant(s.b, u.id, siteId, role); return u; };

  it("keeps the webhook encrypted and out of every answer, accepts only Slack's own URLs, and is for site managers", async () => {
    const s = await setup(); const A = s.forms[0];
    for (const bad of ["", "not a url", "http://hooks.slack.com/services/T1/B2/c", "https://evil.example.com/services/T1/B2/c", "https://hooks.slack.com@evil.example.com/services/T1/B2/c", "https://hooks.slack.com/services/T1/B2/c?x=1", "https://127.0.0.1/services/T1/B2/c"])
      expect((await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: bad })).status).toBe(400);
    const put = await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK }); expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ configured: true, hint: "…1234" });
    expect(JSON.stringify(await s.o.c.json("GET", `/api/sites/${A.siteId}/slack`))).not.toContain("abcdEFGH"); expect(JSON.stringify(s.b.db.prepare("SELECT * FROM kv").all())).not.toContain("abcdEFGH");
    const ed = await mgrOf(s, A.siteId, "editor", "sed"); expect((await ed.c.req("GET", `/api/sites/${A.siteId}/slack`)).status).toBe(403); expect((await ed.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK })).status).toBe(403);
    expect((await s.o.c.req("GET", "/api/sites/nope/slack")).status).toBe(404);
    expect((await s.o.c.json("POST", `/api/sites/${A.siteId}/slack/test`, {})).ok).toBe(true); expect(s.slacks).toHaveLength(1); expect(s.slacks[0].url).toBe(HOOK);
    s.ctl.slackFail = true; const bad = await s.o.c.req("POST", `/api/sites/${A.siteId}/slack/test`, {}); expect(bad.status).toBe(502); expect((await bad.json()).error).toContain("404");
    expect((await s.o.c.req("DELETE", `/api/sites/${A.siteId}/slack`)).status).toBe(200); expect((await s.o.c.json("GET", `/api/sites/${A.siteId}/slack`)).configured).toBe(false);
  });

  it("a Slack-only digest posts to the site's channel, needs no mail server or address, escapes visitor text and reports nothing twice", async () => {
    const s = await setup(); const A = s.forms[0]; const t0 = Date.now();
    expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, channel: "slack" })).status).toBe(400);            // no webhook anywhere yet
    await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK });
    expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, channel: "slack", detail: "full" })).status).toBe(200);    // no SMTP, no recipient
    s.submit(A.formId, { name: "<!channel> & <@U123|x>" }); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(0); expect(s.slacks).toHaveLength(1);
    expect(s.slacks[0].text).toContain("&lt;!channel&gt; &amp; &lt;@U123|x&gt;"); expect(s.slacks[0].text).not.toContain("<!channel>"); expect(s.slacks[0].text).toContain("Slack channel");
    await s.tick(t0 + 4 * DAY); expect(s.slacks).toHaveLength(1);                                                       // nothing new, nothing posted
    const audit = JSON.stringify(s.b.db.prepare("SELECT * FROM audit").all()); expect(audit).toContain("digest.sent"); expect(audit).not.toContain("abcdEFGH");
  });

  it("with both channels, a failing Slack post holds the markers, is retried, and email is not sent a second time within the run", async () => {
    const s = await setup(); const A = s.forms[0]; const t0 = Date.now();
    await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK });
    await s.enable(s.o.c, { channel: "both" }); s.ctl.slackFail = true;
    s.submit(A.formId, { n: 1 }); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(1); expect(s.slacks).toHaveLength(0); expect((await s.o.c.json("GET", "/api/digest")).subscription.lastError).toContain("Slack:");
    s.ctl.slackFail = false; await s.tick(t0 + 3 * DAY); expect(s.slacks).toHaveLength(1); expect(s.slacks[0].text).toContain("1 new form submission");
    await s.tick(t0 + 5 * DAY); expect(s.slacks).toHaveLength(1);
  });

  it("a site with mail switched off still gets its Slack digest; a site without a webhook is skipped for a Slack-only digest", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const t0 = Date.now();
    await s.o.c.req("PUT", `/api/sites/${A.siteId}/smtp`, { mode: "off" }); await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK });
    await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.enable(s.o.c, { channel: "both" });
    s.submit(A.formId, { n: "a" }); s.submit(B.formId, { n: "b" }); await s.tick(t0 + 2 * DAY);
    expect(s.slacks).toHaveLength(1); expect(s.sent).toHaveLength(1); expect(s.sent[0].text).toContain("Blog 2");
    await s.o.c.req("PUT", "/api/digest", { channel: "slack" }); s.submit(B.formId, { n: "b2" }); await s.tick(t0 + 4 * DAY);
    expect(s.slacks).toHaveLength(1); expect(s.sent).toHaveLength(1);
  });

  it("the tools follow the same rules and the webhook survives export/import and is removed with its site", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const mgr = await mgrOf(s, A.siteId); const call = (c: any, n: string, a: object = {}) => c.req("POST", `/api/v1/tools/${n}`, a);
    expect((await call(mgr.c, "update_slack_settings", { siteId: B.siteId, webhookUrl: HOOK })).status).toBeGreaterThanOrEqual(403);
    expect((await call(mgr.c, "update_slack_settings", { siteId: A.siteId, webhookUrl: HOOK })).status).toBe(200);
    expect(JSON.stringify(await (await call(mgr.c, "get_slack_settings", { siteId: A.siteId })).json())).not.toContain("abcdEFGH");
    expect((await call(mgr.c, "send_test_slack", { siteId: A.siteId })).status).toBe(200); expect(s.slacks).toHaveLength(1);
    const groups = { users: true, sites: true, themes: true, library: false, submissions: false, settings: true };
    const bytes = await exportBundle({ db: s.b.db, kek: s.b.kek, assetDir: join(s.b.dir, "assets") }, groups, "a long shared passphrase");
    const t = boot(); mkdirSync(join(t.dir, "assets"), { recursive: true }); await importBundle({ db: t.db, kek: t.kek, assetDir: join(t.dir, "assets") }, bytes, "a long shared passphrase", { groups });
    const raw = (t.db.prepare("SELECT value FROM kv WHERE key=?").get(`slack:site:${A.siteId}`) as any).value; expect(raw).not.toContain("abcdEFGH"); expect(decrypt(t.kek, raw, `slack:site:${A.siteId}`)).toBe(HOOK);
    expect((await s.o.c.req("DELETE", `/api/sites/${A.siteId}`)).status).toBe(200); expect(s.b.db.prepare("SELECT COUNT(*) AS n FROM kv WHERE key LIKE 'slack:site:%'").get()).toEqual({ n: 0 });
  });
});

describe("Mattermost channel", () => {
  const HOOK = "https://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz";
  const mgrOf = async (s: Awaited<ReturnType<typeof setup>>, siteId: string, role: "manager" | "editor" = "manager", name = "mmgr") => { const u = await addUser(s.b, name, "user"); grant(s.b, u.id, siteId, role); return u; };
  afterEach(() => { delete process.env.VESTMENT_MATTERMOST_ALLOW_PRIVATE; });

  it("accepts only https webhook URLs of the right shape on public hosts, unless private hosts are allowed", () => {
    for (const bad of ["", "not a url", "http://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz", "https://chat.example.com/hooks/short", "https://chat.example.com/api/v4/posts", "https://u:p@chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz",
      "https://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz?x=1", "https://127.0.0.1/hooks/abcdefghijklmnopqrstuvwxyz", "https://localhost/hooks/abcdefghijklmnopqrstuvwxyz", "https://10.0.0.5/hooks/abcdefghijklmnopqrstuvwxyz",
      "https://192.168.1.2/hooks/abcdefghijklmnopqrstuvwxyz", "https://169.254.169.254/hooks/abcdefghijklmnopqrstuvwxyz", "https://[::1]/hooks/abcdefghijklmnopqrstuvwxyz", "https://[::ffff:127.0.0.1]/hooks/abcdefghijklmnopqrstuvwxyz",
      "https://mattermost/hooks/abcdefghijklmnopqrstuvwxyz", "https://chat.internal/hooks/abcdefghijklmnopqrstuvwxyz"])
      expect(() => checkWebhook(bad), bad).toThrow();
    expect(checkWebhook(HOOK)).toBe(HOOK); expect(checkWebhook("https://example.com/chat/hooks/abcdefghijklmnopqrstuvwxyz")).toContain("/chat/hooks/");
    process.env.VESTMENT_MATTERMOST_ALLOW_PRIVATE = "1";
    expect(checkWebhook("http://mattermost:8065/hooks/abcdefghijklmnopqrstuvwxyz")).toContain("mattermost:8065"); expect(checkWebhook("https://10.0.0.5/hooks/abcdefghijklmnopqrstuvwxyz")).toContain("10.0.0.5");
  });

  it("knows which addresses are internal, and the default poster refuses them before connecting", async () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.1.1", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:7f00:1", "::ffff:10.0.0.1"]) expect(isInternalAddress(a), a).toBe(true);
    for (const a of ["8.8.8.8", "172.32.0.1", "1.1.1.1", "2606:4700::1111"]) expect(isInternalAddress(a), a).toBe(false);
    await expect(mattermostWebhookPoster("https://127.0.0.1/hooks/abcdefghijklmnopqrstuvwxyz", "x")).rejects.toThrow(/private or internal/);
  });

  it("escapes mentions, Markdown and links", () => {
    const e = mattermostEscape("@channel @here @all @bob [x](http://evil) **b** `c` # h\n- item :smile:");
    expect(e).not.toMatch(/@(?!\u200b)/); expect(e).not.toContain("[x](http"); expect(e).toContain("\\*\\*b\\*\\*"); expect(e).toContain("\\- item"); expect(e).not.toContain(":smile:");
  });

  it("keeps the webhook encrypted and out of every answer, and is for site managers", async () => {
    const s = await setup(); const A = s.forms[0];
    expect((await s.o.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: "https://127.0.0.1/hooks/abcdefghijklmnopqrstuvwxyz" })).status).toBe(400);
    const put = await s.o.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: HOOK }); expect(put.status).toBe(200); expect(await put.json()).toEqual({ configured: true, hint: "…wxyz" });
    expect(JSON.stringify(await s.o.c.json("GET", `/api/sites/${A.siteId}/mattermost`))).not.toContain("abcdefghij"); expect(JSON.stringify(s.b.db.prepare("SELECT * FROM kv").all())).not.toContain("abcdefghij");
    const ed = await mgrOf(s, A.siteId, "editor", "med"); expect((await ed.c.req("GET", `/api/sites/${A.siteId}/mattermost`)).status).toBe(403); expect((await ed.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: HOOK })).status).toBe(403);
    expect((await s.o.c.req("GET", "/api/sites/nope/mattermost")).status).toBe(404);
    expect((await s.o.c.json("POST", `/api/sites/${A.siteId}/mattermost/test`, {})).ok).toBe(true); expect(s.mms).toHaveLength(1); expect(s.mms[0].url).toBe(HOOK);
    s.ctl.mmFail = true; const bad = await s.o.c.req("POST", `/api/sites/${A.siteId}/mattermost/test`, {}); expect(bad.status).toBe(502); expect((await bad.json()).error).toContain("403");
    expect((await s.o.c.req("DELETE", `/api/sites/${A.siteId}/mattermost`)).status).toBe(200); expect((await s.o.c.json("GET", `/api/sites/${A.siteId}/mattermost`)).configured).toBe(false);
  });

  it("a Mattermost-only digest needs no mail server or address, escapes visitor text and reports nothing twice", async () => {
    const s = await setup(); const A = s.forms[0]; const t0 = Date.now();
    expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, channel: "mattermost" })).status).toBe(400);
    await s.o.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: HOOK });
    expect((await s.o.c.req("PUT", "/api/digest", { enabled: true, channel: "mattermost", detail: "full" })).status).toBe(200);
    s.submit(A.formId, { name: "@channel [click](http://evil.example) **x**" }); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(0); expect(s.slacks).toHaveLength(0); expect(s.mms).toHaveLength(1);
    const text = s.mms[0].text; expect(text).not.toContain("@channel"); expect(text).not.toContain("[click](http"); expect(text).toContain("Mattermost channel"); expect(text).toMatch(/^\*\*Vestment: 1 new form submission/);
    await s.tick(t0 + 4 * DAY); expect(s.mms).toHaveLength(1);
    expect(JSON.stringify(s.b.db.prepare("SELECT * FROM audit").all())).not.toContain("abcdefghij");
  });

  it("with all channels, a failing Mattermost post holds the markers and is retried without re-sending email", async () => {
    const s = await setup(); const A = s.forms[0]; const t0 = Date.now();
    await s.o.c.req("PUT", "/api/settings/smtp", SMTP); await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: "https://hooks.slack.com/services/T0001/B0002/abcdEFGH1234" }); await s.o.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: HOOK });
    await s.enable(s.o.c, { channel: "all" }); s.ctl.mmFail = true;
    s.submit(A.formId, { n: 1 }); await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(1); expect(s.slacks).toHaveLength(1); expect(s.mms).toHaveLength(0); expect((await s.o.c.json("GET", "/api/digest")).subscription.lastError).toContain("Mattermost:");
    s.ctl.mmFail = false; await s.tick(t0 + 3 * DAY); expect(s.mms).toHaveLength(1); expect(s.mms[0].text).toContain("1 new form submission");
    await s.tick(t0 + 5 * DAY); expect(s.mms).toHaveLength(1);
  });

  it("the tools follow the same rules and the webhook survives export/import and is removed with its site", async () => {
    const s = await setup({ sites: 2 }); const [A, B] = s.forms; const mgr = await mgrOf(s, A.siteId); const call = (c: any, n: string, a: object = {}) => c.req("POST", `/api/v1/tools/${n}`, a);
    expect((await call(mgr.c, "update_mattermost_settings", { siteId: B.siteId, webhookUrl: HOOK })).status).toBeGreaterThanOrEqual(403);
    expect((await call(mgr.c, "update_mattermost_settings", { siteId: A.siteId, webhookUrl: HOOK })).status).toBe(200);
    expect(JSON.stringify(await (await call(mgr.c, "get_mattermost_settings", { siteId: A.siteId })).json())).not.toContain("abcdefghij");
    expect((await call(mgr.c, "send_test_mattermost", { siteId: A.siteId })).status).toBe(200); expect(s.mms).toHaveLength(1);
    const groups = { users: true, sites: true, themes: true, library: false, submissions: false, settings: true };
    const bytes = await exportBundle({ db: s.b.db, kek: s.b.kek, assetDir: join(s.b.dir, "assets") }, groups, "a long shared passphrase");
    const t = boot(); mkdirSync(join(t.dir, "assets"), { recursive: true }); await importBundle({ db: t.db, kek: t.kek, assetDir: join(t.dir, "assets") }, bytes, "a long shared passphrase", { groups });
    const raw = (t.db.prepare("SELECT value FROM kv WHERE key=?").get(`mattermost:site:${A.siteId}`) as any).value; expect(raw).not.toContain("abcdefghij"); expect(decrypt(t.kek, raw, `mattermost:site:${A.siteId}`)).toBe(HOOK);
    expect((await s.o.c.req("DELETE", `/api/sites/${A.siteId}`)).status).toBe(200); expect(s.b.db.prepare("SELECT COUNT(*) AS n FROM kv WHERE key LIKE 'mattermost:site:%'").get()).toEqual({ n: 0 });
  });
});

describe("flood summaries", () => {
  const HOOK = "https://hooks.slack.com/services/T0001/B0002/abcdEFGH1234", MM_HOOK = "https://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz";
  const spamRow = (s: Awaited<ReturnType<typeof setup>>, formId: string, n: number, at: number) => { const theme = (s.b.db.prepare("SELECT id FROM themes LIMIT 1").get() as any).id; for (let i = 0; i < n; i++) s.b.db.prepare("INSERT INTO submissions(id,form_id,theme_id,data,created,status,spam_reason) VALUES(?,?,?,?,?,'spam','links')").run(`sp${at}-${i}`, formId, theme, JSON.stringify({ name: `SpamBot${i}` }), at + i); };
  // (counted per whole minute: a digest never includes the minute its window opened in)
  const blockedRow = (s: Awaited<ReturnType<typeof setup>>, formId: string, n: number, at: number) => s.b.db.prepare("INSERT INTO form_blocked_minute(form_id,minute,kind,n) VALUES(?,?,?,?)").run(formId, Math.floor(at / 60_000), "rate_limited", n);

  it("collapses a flood into one summary on email, Slack and Mattermost, with spam and blocked counts and no entry content", async () => {
    const s = await setup(); const A = s.forms[0]; const t0 = Date.now();
    await s.o.c.req("PUT", "/api/settings/smtp", SMTP);
    await s.o.c.req("PUT", `/api/sites/${A.siteId}/slack`, { webhookUrl: HOOK }); await s.o.c.req("PUT", `/api/sites/${A.siteId}/mattermost`, { webhookUrl: MM_HOOK });
    expect((await s.enable(s.o.c, { channel: "all", detail: "full" })).enabled).toBe(true);
    for (let i = 0; i < 25; i++) s.submit(A.formId, { name: `Visitor${i}`, email: `v${i}@example.com` });
    spamRow(s, A.formId, 7, t0 + 2000); blockedRow(s, A.formId, 12, t0 + 3 * 60_000);
    await s.tick(t0 + 2 * DAY);
    expect(s.sent).toHaveLength(1); expect(s.slacks).toHaveLength(1); expect(s.mms).toHaveLength(1);
    for (const text of [s.sent[0].text, s.slacks[0].text, s.mms[0].text]) {
      expect(text).toContain("25 new submissions"); expect(text).toContain("7 flagged as spam"); expect(text).toContain("12 blocked"); expect(text).toContain("Contact 1");
      expect(text).not.toContain("Visitor"); expect(text).not.toContain("@example.com"); expect(text).not.toContain("SpamBot");
    }
    await s.tick(t0 + 4 * DAY); expect(s.sent).toHaveLength(1); // the marker moved: the flood is not reported again
  });

  it("leaves a quiet form alone: exactly at the threshold entries are shown, and spam is counted but never previewed", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const A = s.forms[0]; const t0 = Date.now();
    await s.enable(s.o.c, { detail: "full" });
    for (let i = 0; i < 20; i++) s.submit(A.formId, { name: `Visitor${i}` });
    spamRow(s, A.formId, 3, t0 + 2000);
    await s.tick(t0 + 2 * DAY);
    const text = s.sent[0].text; expect(text.match(/Visitor\d+/g)).toHaveLength(20); expect(text).toContain("(3 flagged as spam)"); expect(text).not.toContain("SpamBot"); expect(text).not.toContain("flood");
  });

  it("uses each form's own threshold, and counts only what happened since the previous digest", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const A = s.forms[0]; const t0 = Date.now();
    await setFloodAt(s, A.formId, 5); await s.enable(s.o.c, { detail: "full" });
    for (let i = 0; i < 6; i++) s.submit(A.formId, { name: `Visitor${i}` });
    blockedRow(s, A.formId, 4, t0 + 3 * 60_000);
    await s.tick(t0 + 2 * DAY); expect(s.sent[0].text).toContain("6 new submissions"); expect(s.sent[0].text).toContain("4 blocked"); expect(s.sent[0].text).not.toContain("Visitor");
    s.submit(A.formId, { name: "LaterVisitor" }, t0 + 2 * DAY + 5000); await s.tick(t0 + 4 * DAY);
    expect(s.sent[1].text).toContain("LaterVisitor"); expect(s.sent[1].text).not.toContain("blocked");
  });

  it("records each refused attempt per minute when visitors are blocked", async () => {
    const s = await setup(); const A = s.forms[0];
    for (let i = 0; i < 3; i++) await s.b.app.request(`/f/${A.formId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ _hp: "bot" }) });
    const n = (s.b.db.prepare("SELECT COALESCE(SUM(n),0) AS n FROM form_blocked_minute WHERE form_id=? AND kind='honeypot'").get(A.formId) as any).n; expect(n).toBe(3);
  });
});
