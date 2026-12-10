import { describe, it, expect, afterEach } from "vitest";
import { boot, setupOwner, addUser, grant, type Booted } from "./helpers.ts";
import { smtpMock } from "./smtpMock.ts";
import { createApp } from "../src/app.ts";
import { readSmtp, type Mailer } from "../src/mailer.ts";
import { exportBundle, importBundle } from "../src/migrate.ts";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const H = 3600_000, DAY = 24 * H;
const SMTP = { host: "smtp.example.com", port: 587, security: "starttls", user: "mailer", from: "vestment@example.com", password: "s3cret-pass" };
type Sent = { to: string; subject: string; text: string };

/** An app whose mail goes to an in-memory list (or fails on demand), with one site, one theme and a contact form on it. */
async function setup(opts: { sites?: number } = {}) {
  const sent: Sent[] = []; const ctl = { fail: false };
  const mailer: Mailer = async (_cfg, m) => { if (ctl.fail) throw new Error("550 mailbox unavailable"); sent.push(m); };
  const b = boot({ app: { mailer, digestTickMs: 0, digestSleep: async () => {} } }); const o = await setupOwner(b);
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
  return { b, o, sent, ctl, forms, submit, tick, enable };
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

  it("keeps its place across a restart: the same submissions are never sent twice or skipped", async () => {
    const s = await setup(); await s.o.c.req("PUT", "/api/settings/smtp", SMTP); const f = s.forms[0].formId; const t0 = Date.now(); await s.enable(s.o.c);
    s.submit(f, { name: "A" }); await s.tick(t0 + 2 * DAY); expect(s.sent).toHaveLength(1);
    s.submit(f, { name: "B" });
    const again = createApp({ db: s.b.db, kek: s.b.kek, dataDir: s.b.dir, mailer: async (_c, m) => { s.sent.push(m); }, digestTickMs: 0 });      // a restart: same database, new process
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
