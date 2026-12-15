import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const members: any[] = []; let memberMode: "ok" | "exists" | "fail" = "ok"; let mock: Server; let siteUrl = "";
beforeAll(async () => {
  mock = createServer(async (req, res) => { const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); const raw = Buffer.concat(ch).toString(); res.setHeader("content-type", "application/json");
    if (req.method === "POST" && req.url?.includes("/members/")) { members.push(JSON.parse(raw).members[0]); if (memberMode === "exists") { res.statusCode = 422; return res.end(JSON.stringify({ errors: [{ message: "Member already exists. Attempting to add member with existing email address" }] })); } if (memberMode === "fail") { res.statusCode = 500; return res.end(JSON.stringify({ errors: [{ message: "boom" }] })); } return res.end("{}"); }
    if (req.method === "GET" && req.url?.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] })); res.end("{}"); });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r)); siteUrl = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => { mock.close(); });
beforeEach(() => { members.length = 0; memberMode = "ok"; });

let visitor = 0;
/** `optin`: a public address and a mail server (a recording stand-in), which waitlists need to send their confirmation email. */
async function boot(opts: { publicUrl?: string; trustProxy?: boolean; withSite?: boolean; optin?: boolean } = {}) {
  const sent: { to: string; subject: string; text: string }[] = [];
  const db = openDb(":memory:"); const app = createApp({ db, kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-frm-")), publicUrl: opts.publicUrl ?? (opts.optin ? "https://edit.example.com" : undefined), trustProxy: opts.trustProxy ?? true, mailer: async (_c, m) => { sent.push(m); } });
  let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  if (opts.optin) await api("PUT", "/api/settings/smtp", { host: "smtp.example.com", port: 587, security: "starttls", user: "u", from: "vestment@example.com", password: "p" });
  const site = opts.withSite === false ? undefined : await (await api("POST", "/api/sites", { name: "Blog", ghostUrl: siteUrl, adminKey: KEY })).json();
  const theme = await (await api("POST", "/api/themes", { name: "Forms", siteId: site?.id })).json();
  const add = async (type: string, settings: Record<string, unknown> = {}) => { const r = await (await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type, settings }] })).json(); return r.theme.pages.home.at(-1); };
  const post = (formId: string, body: unknown, h: Record<string, string> = {}, ct = "application/json") => app.request(`/f/${formId}`, { method: "POST", headers: { "content-type": ct, accept: "application/json", "x-forwarded-for": `10.0.${Math.floor(++visitor / 250)}.${visitor % 250}`, ...h }, body: ct === "application/json" ? JSON.stringify(body) : (body as string) });
  const rows = (formId: string) => db.prepare("SELECT * FROM submissions WHERE form_id=? ORDER BY created, id").all(formId) as any[];
  /** Opens the emailed link for `email` like a visitor would: the page with the button, then the button. */
  const confirm = async (email: string) => {
    const mail = [...sent].reverse().find((m) => m.to === email)!; const link = new URL(/https?:\/\/\S+/.exec(mail.text)![0]); const path = link.pathname + link.search;
    const page = await app.request(path); const t = link.searchParams.get("t")!; const res = await app.request(link.pathname, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ t }) });
    return { page, res };
  };
  return { app, api, db, site, theme, add, post, rows, sent, confirm };
}
const GOOD = { name: "Ada Lovelace", email: "ada@example.com", message: "Hello there" };

describe("form ingest", () => {
  it("stores a valid submission, replies with the section's message, and needs no login", async () => {
    const { add, post, rows } = await boot(); const f = await add("form", { successMessage: "Got it, thanks!" }); const id = f.settings.formId;
    const r = await post(id, GOOD); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ ok: true, message: "Got it, thanks!" });
    expect(rows(id)).toHaveLength(1); expect(JSON.parse(rows(id)[0].data)).toEqual({ name: "Ada Lovelace", email: "ada@example.com", message: "Hello there" });
  });
  it("treats an RSVP section as a form: unique id, validated against its own fields, stored", async () => {
    const { add, post, rows } = await boot(); const a = await add("rsvp"); const b = await add("rsvp"); expect(a.settings.formId).toMatch(/^f_[a-f0-9]{20}$/); expect(a.settings.formId).not.toBe(b.settings.formId);
    const r = await post(a.settings.formId, { name: "Ada", email: "ada@example.com", guests: "2" }); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ ok: true, message: expect.stringContaining("on the list") });
    expect(JSON.parse(rows(a.settings.formId)[0].data)).toMatchObject({ guests: "2" }); expect((await post(a.settings.formId, { name: "Ada", email: "not-an-email" })).status).toBe(400);
  });
  it("exposes entries and waitlist signups through the API, newest-since and typed", async () => {
    const { add, post, api, confirm } = await boot({ optin: true }); const f = await add("waitlist"); const id = f.settings.formId;
    await post(id, { email: "a@example.com" }); await confirm("a@example.com"); await new Promise((r) => setTimeout(r, 5)); const mid = Date.now(); await new Promise((r) => setTimeout(r, 5)); await post(id, { email: "b@example.com" }); await confirm("b@example.com");
    const all = await (await api("GET", `/api/v1/forms/${id}/submissions`)).json() as any; expect(all.type).toBe("waitlist"); expect(all.items.map((i: any) => i.data.email)).toEqual(["a@example.com", "b@example.com"]); expect(all.items[0].position).toBe(1);
    const some = await (await api("GET", `/api/v1/forms/${id}/submissions?since=${mid}`)).json() as any; expect(some.items.map((i: any) => i.data.email)).toEqual(["b@example.com"]);
  });
  it("records missing pictures and files reported by a page of the connected site, with the page that uses them", async () => {
    const { app, api, site } = await boot(); const origin = new URL(siteUrl).origin;
    const beacon = (body: unknown, h: Record<string, string> = { origin }) => app.request("/e/missing", { method: "POST", headers: { "content-type": "text/plain", "x-forwarded-for": "10.8.8.8", ...h }, body: JSON.stringify(body) });
    for (const page of ["/post-a/?x=1", "/post-b/"]) expect((await beacon({ path: "/content/images/2026/10/gone.jpg", kind: "asset", page, ref: "https://" + "x.example/p?q=1" })).status).toBe(204);
    await beacon({ path: "/old-page/" }); await beacon({ path: "/x.png", kind: "asset", page: "not a path" }); await beacon({ path: "/y.png", kind: "weird", page: "/p/" });
    expect((await beacon({ path: "/z.png", kind: "asset", page: "/p/" }, { origin: "https://evil.example" })).status).toBe(204);
    const list = await (await api("GET", `/api/sites/${site.id}/missing`)).json() as any[]; const by = Object.fromEntries(list.map((r) => [r.path, r]));
    expect(by["/content/images/2026/10/gone.jpg"]).toMatchObject({ kind: "asset", count: 2, page: "/post-b/" }); // the page is a path only; the latest one wins
    expect(by["/old-page/"]).toMatchObject({ kind: "page", page: "" }); expect(by["/x.png"]).toMatchObject({ kind: "asset", page: "" }); expect(by["/y.png"].kind).toBe("page"); expect(by["/z.png"]).toBeUndefined();
    expect(((await (await api("GET", `/api/v1/missing-pages?siteId=${site.id}`)).json()) as any).items.find((i: any) => i.kind === "asset").page).toBeTruthy();
  });
  it("labels a missing file that is not the theme's, and drops rows whose address answers again", async () => {
    const { app, api, site } = await boot(); const origin = new URL(siteUrl).origin;
    const beacon = (body: unknown) => app.request("/e/missing", { method: "POST", headers: { "content-type": "text/plain", origin, "x-forwarded-for": "10.6.6.6" }, body: JSON.stringify(body) });
    for (const path of ["/assets/css/emoji-mart.css", "/assets/css/screen.css", "/site.webmanifest/"]) await beacon({ path, kind: "asset", page: "/post/" });
    const by = Object.fromEntries(((await (await api("GET", `/api/sites/${site.id}/missing`)).json()) as any[]).map((r) => [r.path, r.source]));
    expect(by).toEqual({ "/assets/css/emoji-mart.css": "other", "/assets/css/screen.css": "theme", "/site.webmanifest/": "theme" });
    const real = globalThis.fetch; globalThis.fetch = (async (u: any) => new Response(null, { status: String(u).endsWith("/site.webmanifest/") ? 200 : 404 })) as typeof fetch;
    try { const r = await (await api("POST", `/api/sites/${site.id}/missing/recheck`, {})).json() as any; expect(r.cleared).toBe(1); } finally { globalThis.fetch = real; }
    expect(((await (await api("GET", `/api/sites/${site.id}/missing`)).json()) as any[]).map((r) => r.path).sort()).toEqual(["/assets/css/emoji-mart.css", "/assets/css/screen.css"]);
  });
  it("records missing pages beaconed from a connected site's 404 page, privately and with caps, and serves them over the API", async () => {
    const { app, api, site, db } = await boot(); const origin = new URL(siteUrl).origin;
    const beacon = (body: unknown, h: Record<string, string> = { origin }, raw = false) => app.request("/e/missing", { method: "POST", headers: { "content-type": "text/plain", "x-forwarded-for": "10.9.9.9", ...h }, body: raw ? (body as string) : JSON.stringify(body) });
    for (const path of ["/old-post/?utm=x#top", "/old-post/", "/old-post/"]) expect((await beacon({ path, ref: "https://news.example/some/article?id=1" })).status).toBe(204);
    await beacon({ path: "/other/" });
    // ignored, and never revealed to the browser: no/foreign origin, the Ghost admin, the home page, junk and oversized bodies
    for (const bad of [[{ path: "/x/" }, {}], [{ path: "/x/" }, { origin: "https://evil.example" }], [{ path: "/ghost/api" }, { origin }], [{ path: "/" }, { origin }], [{ path: "no-slash" }, { origin }], [{ path: "/a b/" }, { origin }], [{ nope: 1 }, { origin }]] as const) expect((await beacon(bad[0], bad[1] as any)).status).toBe(204);
    expect((await beacon("not json", { origin }, true)).status).toBe(204); expect((await beacon("x".repeat(5000), { origin, "content-length": "5000" }, true)).status).toBe(204);
    const list = await (await api("GET", `/api/sites/${site.id}/missing`)).json() as any[]; expect(list.map((r) => [r.path, r.count])).toEqual([["/old-post/", 3], ["/other/", 1]]); expect(list[0].referrer).toBe("https://news.example"); // origin only, never the full address
    expect(((await (await api("GET", `/api/v1/missing-pages?siteId=${site.id}`)).json()) as any).items).toHaveLength(2);
    const tool = await (await api("POST", "/api/v1/tools/list_missing_pages", { siteId: site.id })).json() as any; expect(tool.result[0].path).toBe("/old-post/");
    // a visitor can't flood it: 30 a minute per address, and a cap on distinct paths
    for (let i = 0; i < 40; i++) await beacon({ path: `/flood-${i}/` }, { origin, "x-forwarded-for": "10.7.7.7" }); expect(((await (await api("GET", `/api/sites/${site.id}/missing?limit=500`)).json()) as any[]).length).toBe(2 + 30);
    expect((await app.request("/e/missing", { method: "OPTIONS", headers: { origin: "https://evil.example" } })).status).toBe(403);
    await api("DELETE", `/api/sites/${site.id}/missing?path=${encodeURIComponent("/other/")}`); expect(db.prepare("SELECT COUNT(*) AS n FROM missing WHERE path='/other/'").get()).toMatchObject({ n: 0 });
    await api("DELETE", `/api/sites/${site.id}/missing`); expect(db.prepare("SELECT COUNT(*) AS n FROM missing").get()).toMatchObject({ n: 0 });
  });
  it("accepts JSON, urlencoded and multipart, and answers a plain browser post with a page or a redirect", async () => {
    const { add, post, rows } = await boot(); const id = (await add("form")).settings.formId;
    expect((await post(id, new URLSearchParams(GOOD).toString(), { accept: "text/html" }, "application/x-www-form-urlencoded")).headers.get("content-type")).toContain("text/html");
    const fd = new FormData(); for (const [k, v] of Object.entries(GOOD)) fd.set(k, v);
    const mp = await (async () => { const req = new Request("http://x/f", { method: "POST", body: fd }); return { ct: req.headers.get("content-type")!, body: await req.text() }; })();
    expect((await post(id, mp.body, {}, mp.ct)).status).toBe(200); expect((await post(id, "plain text", {}, "text/plain")).status).toBe(415); expect(rows(id)).toHaveLength(2);
    const red = await add("form", { redirectUrl: "/thanks/" }); const rr = await post(red.settings.formId, new URLSearchParams(GOOD).toString(), { accept: "text/html" }, "application/x-www-form-urlencoded");
    expect(rr.status).toBe(303); expect(rr.headers.get("location")).toBe("/thanks/");
    expect((await (await post(id, new URLSearchParams({ ...GOOD, name: "<img src=x onerror=alert(1)>" }).toString(), { accept: "text/html" }, "application/x-www-form-urlencoded")).text())).not.toContain("onerror");
  });
  it("validates against the form's own definition and stores nothing it didn't ask for", async () => {
    const { add, post, rows } = await boot();
    const f = await add("form", { fields: [{ label: "Name", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Topic", type: "select", options: ["Sales", "Support"], required: true }, { label: "Phone", type: "tel" }, { label: "Agree", type: "checkbox", required: true }] }); const id = f.settings.formId;
    const ok = { name: "A", email: "a@b.co", topic: "Sales", phone: "+1 (555) 010-0000", agree: "yes" };
    for (const [bad, field] of [[{ name: "" }, "name"], [{ email: "not-an-email" }, "email"], [{ topic: "Hacking" }, "topic"], [{ phone: "call me" }, "phone"], [{ agree: "" }, "agree"], [{ name: "x".repeat(2001) }, "name"], [{ email: "a".repeat(250) + "@b.co" }, "email"]] as const) {
      const r = await post(id, { ...ok, ...bad }); expect(r.status, JSON.stringify(bad)).toBe(400); expect(Object.keys((await r.json()).fields)).toContain(field);
    }
    expect(rows(id)).toHaveLength(0);
    expect((await post(id, { ...ok, injected: "evil", _admin: "1" })).status).toBe(200); expect(Object.keys(JSON.parse(rows(id)[0].data)).sort()).toEqual(["agree", "email", "name", "phone", "topic"]);
    expect((await post(id, "{not json")).status).toBe(400); expect((await post(id, [1, 2])).status).toBe(400);
  });
  it("silently drops honeypot hits, hides unknown/removed forms, and ignores forged ids", async () => {
    const { add, post, rows, api, theme } = await boot(); const f = await add("form"); const id = f.settings.formId;
    const r = await post(id, { ...GOOD, _hp: "i am a bot" }); expect(r.status).toBe(200); expect((await r.json()).ok).toBe(true); expect(rows(id)).toHaveLength(0);
    for (const bad of ["f_" + "0".repeat(20), "nope", "../etc/passwd", "f_" + "a".repeat(19)]) expect((await post(bad, GOOD)).status, bad).toBe(404);
    await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "removeSection", page: "home", id: f.id }] }); expect((await post(id, GOOD)).status).toBe(404); // removed from the theme -> closed
  });
  it("caps request size", async () => {
    const { add, post } = await boot(); const id = (await add("form")).settings.formId;
    expect((await post(id, { ...GOOD, message: "x".repeat(25_000) })).status).toBe(413); expect((await post(id, GOOD, { "content-length": "999999" })).status).toBe(413);
  });
  it("rate-limits per visitor and per form; a different visitor is unaffected; the address is only ever stored hashed", async () => {
    const t = await boot(); const id = (await t.add("form")).settings.formId; const same = { "x-forwarded-for": "1.1.1.1" };
    for (let i = 0; i < 5; i++) expect((await t.post(id, GOOD, same)).status).toBe(200);
    const limited = await t.post(id, GOOD, same); expect(limited.status).toBe(429); expect(limited.headers.get("retry-after")).toBe("60"); expect((await limited.json()).error).toMatch(/wait a minute/);
    expect((await t.post(id, GOOD, { "x-forwarded-for": "2.2.2.2" })).status).toBe(200);
    const rows = t.db.prepare("SELECT ip_hash FROM submissions").all() as any[]; expect(rows.every((r) => /^[a-f0-9]{16}$/.test(r.ip_hash))).toBe(true); expect(JSON.stringify(rows)).not.toContain("1.1.1.1");
  });
  it("behind a trusted proxy only the address the proxy appended counts, so a visitor cannot dodge the limit by adding addresses of their own", async () => {
    const t = await boot(); const id = (await t.add("form")).settings.formId;
    for (let i = 0; i < 5; i++) expect((await t.post(id, GOOD, { "x-forwarded-for": `9.9.9.${i}, 1.1.1.1` })).status).toBe(200);
    expect((await t.post(id, GOOD, { "x-forwarded-for": "8.8.8.8, 1.1.1.1" })).status).toBe(429);
  });
  it("ignores spoofed X-Forwarded-For unless the operator says a proxy is trusted", async () => {
    const u = await boot({ trustProxy: false }); const id = (await u.add("form")).settings.formId;
    for (let i = 0; i < 5; i++) expect((await u.post(id, GOOD, { "x-forwarded-for": `9.9.9.${i}` })).status).toBe(200); // pretending to be 5 visitors does not help
    expect((await u.post(id, GOOD, { "x-forwarded-for": "8.8.8.8" })).status).toBe(429);
  });
  it("applies an origin policy and answers CORS preflight only for connected sites", async () => {
    const { add, post, rows } = await boot({ publicUrl: "https://edit.example.com" }); const id = (await add("form")).settings.formId; const siteOrigin = siteUrl;
    const ok = await post(id, GOOD, { origin: siteOrigin }); expect(ok.status).toBe(200); expect(ok.headers.get("access-control-allow-origin")).toBe(siteOrigin); expect(ok.headers.get("vary")).toBe("Origin");
    expect((await post(id, GOOD, { origin: "https://evil.example" })).status).toBe(403); expect((await post(id, GOOD, { origin: "https://evil.example" })).headers.get("access-control-allow-origin")).toBeNull();
    expect((await post(id, { ...GOOD, email: "n@b.co" }, { origin: "null" })).status).toBe(200); expect(rows(id)).toHaveLength(2);
    const pre = (origin: string) => ({ method: "OPTIONS", headers: { origin, "access-control-request-method": "POST" } });
    const { app } = await boot({}); void app;
    const b = await boot({}); const bid = (await b.add("form")).settings.formId; const ok2 = await b.app.request(`/f/${bid}`, pre(siteUrl)); expect(ok2.status).toBe(204); expect(ok2.headers.get("access-control-allow-methods")).toContain("POST");
    expect((await b.app.request(`/f/${bid}`, pre("https://evil.example"))).status).toBe(403);
  });
  it("lets the owner list, export (formula-safe), and delete submissions; blocks everyone else", async () => {
    const { add, post, api, app, theme } = await boot(); const f = await add("form", { spamChecks: "off" }); const id = f.settings.formId;
    await post(id, { ...GOOD, name: "=HYPERLINK(\"http://evil\",\"x\")", message: 'He said "hi", twice' }, { "x-forwarded-for": "1.1.1.1" }); await post(id, { ...GOOD, email: "b@b.co", name: "+SUM(1)" });
    expect((await app.request(`/api/forms/${id}/submissions`)).status).toBe(401); expect((await app.request(`/api/forms/${id}/export.csv`)).status).toBe(401);
    expect(await (await api("GET", `/api/themes/${theme.id}/forms`)).json()).toEqual([expect.objectContaining({ formId: id, type: "form", count: 2 })]);
    const list = await (await api("GET", `/api/forms/${id}/submissions?limit=1`)).json(); expect(list.total).toBe(2); expect(list.items).toHaveLength(1); expect(list.fields.map((x: any) => x.label)).toEqual(["Name", "Email", "Message"]);
    const csv = await api("GET", `/api/forms/${id}/export.csv`); expect(csv.headers.get("content-type")).toContain("text/csv"); const bytes = new Uint8Array(await csv.arrayBuffer()); expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM so Excel reads UTF-8
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('"Submitted","Name","Email","Message"'); expect(text).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`); expect(text).toContain(`"'+SUM(1)"`); expect(text).toContain('"He said ""hi"", twice"'); expect(text).not.toMatch(/,"=HYPERLINK|,"\+SUM/);
    expect((await api("GET", "/api/forms/not-a-form/submissions")).status).toBe(404);
    expect((await api("DELETE", `/api/forms/${id}/submissions/${list.items[0].id}`)).status).toBe(200); expect((await (await api("GET", `/api/forms/${id}/submissions`)).json()).total).toBe(1);
    expect(await (await api("DELETE", `/api/forms/${id}/submissions`)).json()).toEqual({ removed: 1 }); expect((await (await api("GET", `/api/forms/${id}/submissions`)).json()).total).toBe(0);
    expect(await (await api("GET", "/api/audit")).text()).not.toContain("Ada"); // submissions are never written to the audit log
  });
});

describe("waitlist", () => {
  it("assigns positions, deduplicates by email, and adds Ghost members with the chosen label", async () => {
    const { add, post, rows, confirm } = await boot({ optin: true }); const w = await add("waitlist", { memberLabel: "launch-list", askName: true }); const id = w.settings.formId;
    expect(await (await post(id, { email: "One@Example.com", name: "One" })).json()).toMatchObject({ ok: true, confirm: true }); await confirm("one@example.com");
    expect(await (await post(id, { email: "two@example.com" })).json()).toMatchObject({ confirm: true }); await confirm("two@example.com");
    expect(await (await post(id, { email: "ONE@example.com" })).json()).toMatchObject({ position: 1 }); // same person: same place, no duplicate
    expect(rows(id)).toHaveLength(2); expect(members).toHaveLength(2); expect(members[0]).toEqual({ email: "one@example.com", name: "One", labels: [{ name: "launch-list" }] });
    expect(rows(id).map((r) => r.member_status)).toEqual(["created", "created"]);
    expect((await post(id, { email: "bad" })).status).toBe(400); expect((await post(id, {})).status).toBe(400);
  });
  it("keeps the signup even when Ghost refuses, and records what happened", async () => {
    const { add, post, rows, confirm } = await boot({ optin: true }); const id = (await add("waitlist")).settings.formId;
    memberMode = "exists"; await post(id, { email: "a@b.co" }); await confirm("a@b.co"); memberMode = "fail"; const r = await post(id, { email: "c@d.co" }); await confirm("c@d.co"); expect(r.status).toBe(200); // the visitor never sees Ghost's trouble
    expect(rows(id).map((x) => x.member_status)).toEqual(["exists", "failed"]);
    const none = await boot({ withSite: false, optin: true }); const nid = (await none.add("waitlist")).settings.formId; await none.post(nid, { email: "z@z.co" }); await none.confirm("z@z.co"); expect(none.rows(nid)[0].member_status).toBe("no_site");
  });
  it("shows a public count only when the section opts in", async () => {
    const { add, post, app, confirm } = await boot({ optin: true }); const on = (await add("waitlist", { showCount: true })).settings.formId; const off = (await add("waitlist")).settings.formId;
    await post(on, { email: "a@b.co" }); await post(on, { email: "b@b.co" }); await post(off, { email: "c@b.co" }); await confirm("a@b.co"); await confirm("b@b.co"); await confirm("c@b.co");
    expect(await (await app.request(`/f/${on}/count`)).json()).toEqual({ count: 2 }); expect(await (await app.request(`/f/${off}/count`)).json()).toEqual({ count: null }); expect(await (await app.request(`/f/f_${"1".repeat(20)}/count`)).json()).toEqual({ count: null });
    expect((await app.request(`/f/${on}/count`, { headers: { origin: "https://evil.example" } })).status).toBe(403);
  });
});

describe("public URL and deploys", () => {
  it("bakes the public URL into exports, warns deploys when it is missing, and exposes config", async () => {
    const withUrl = await boot({ publicUrl: "https://edit.example.com/" }); await withUrl.add("form");
    expect(await (await withUrl.api("GET", "/api/config")).json()).toEqual({ publicUrl: "https://edit.example.com" });
    const zip = new Uint8Array(await (await withUrl.api("GET", `/api/themes/${withUrl.theme.id}/export.zip`)).arrayBuffer()); const { unzipSync } = await import("fflate");
    expect(new TextDecoder().decode(unzipSync(zip)["home.hbs"])).toMatch(/action="https:\/\/edit\.example\.com\/f\/f_[a-f0-9]{20}"/);
    const d1 = await (await withUrl.api("POST", `/api/themes/${withUrl.theme.id}/deploy`, { confirmReplace: true })).json(); expect(d1.steps.find((s: any) => s.name === "building").note).toBeUndefined();
    const none = await boot(); await none.add("waitlist"); expect(await (await none.api("GET", "/api/config")).json()).toEqual({ publicUrl: null });
    const d2 = await (await none.api("POST", `/api/themes/${none.theme.id}/deploy`, { confirmReplace: true })).json(); expect(d2.status).toBe("done");
    expect(d2.steps.find((s: any) => s.name === "building").note).toMatch(/VESTMENT_PUBLIC_URL/);
    const v = await (await none.api("POST", `/api/themes/${none.theme.id}/validate`, {})).json(); expect(v.ok).toBe(true); expect(v.buildWarnings.join()).toMatch(/public URL/);
  });
});

describe("reservation, appointment, quote and callback sections", () => {
  it("each is a form: its own key, and submissions are stored", async () => {
    const { add, post, rows } = await boot();
    const r = await add("reservation"); const ids = [r.settings.formId]; expect(ids[0]).toMatch(/^f_[a-f0-9]{20}$/);
    const ok = await post(ids[0], { name: "Ada", email: "ada@example.com", phone: "+1 555 0100", date: "2027-03-14", time: "19:30", party_size: "4" }); expect(ok.status).toBe(200);
    expect(JSON.parse(rows(ids[0])[0].data)).toMatchObject({ date: "2027-03-14", time: "19:30", party_size: "4" });
    for (const t of ["appointment", "quote-request", "callback-request"]) { const f = await add(t); expect(f.settings.formId).toMatch(/^f_[a-f0-9]{20}$/); expect(ids).not.toContain(f.settings.formId); ids.push(f.settings.formId); }
    expect((await post(ids[3], { name: "Ada", phone: "+1 555 0100" })).status).toBe(200);
  });
  it("validates date, time and number fields on the server", async () => {
    const { add, post } = await boot(); const f = await add("form", { fields: [{ label: "Day", type: "date", required: true }, { label: "At", type: "time", required: true }, { label: "Guests", type: "number", required: true }] }); const id = f.settings.formId;
    expect((await post(id, { day: "2027-03-14", at: "19:30", guests: "4" })).status).toBe(200);
    for (const bad of [{ day: "14/03/2027", at: "19:30", guests: "4" }, { day: "2027-02-31x", at: "19:30", guests: "4" }, { day: "2027-03-14", at: "25:00", guests: "4" }, { day: "2027-03-14", at: "19:30", guests: "0" }, { day: "2027-03-14", at: "19:30", guests: "two" }]) {
      const r = await post(id, bad); expect(r.status).toBe(400);
    }
  });
});
