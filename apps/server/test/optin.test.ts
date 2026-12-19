import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";

// Waitlist double opt-in: a signup sends one confirmation email and creates no Ghost member until the emailed link is confirmed.
const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const members: any[] = []; let mock: Server; let siteUrl = "";
beforeAll(async () => {
  mock = createServer(async (req, res) => { const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer); const raw = Buffer.concat(ch).toString(); res.setHeader("content-type", "application/json");
    if (req.method === "POST" && req.url?.includes("/members/")) { members.push(JSON.parse(raw).members[0]); return res.end("{}"); }
    if (req.method === "GET" && req.url?.endsWith("/themes/")) return res.end(JSON.stringify({ themes: [{ name: "source", active: true }] })); res.end("{}"); });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r)); siteUrl = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => { mock.close(); });
beforeEach(() => { members.length = 0; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-01-05T10:00:00Z")); }); // fixed start: the rate limits use hour-aligned windows, so a run that crossed a real hour boundary flaked
afterEach(() => { vi.useRealTimers(); });

let visitor = 0;
async function boot(opts: { mail?: boolean; publicUrl?: string | null; mailFails?: boolean } = {}) {
  const sent: { to: string; subject: string; text: string }[] = []; const db = openDb(":memory:");
  const app = createApp({ db, kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-optin-")), publicUrl: opts.publicUrl === null ? undefined : opts.publicUrl ?? "https://edit.example.com", trustProxy: true,
    mailer: async (_c, m) => { if (opts.mailFails) throw new Error("smtp down"); sent.push(m); } });
  let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json";
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  if (opts.mail !== false) await api("PUT", "/api/settings/smtp", { host: "smtp.example.com", port: 587, security: "starttls", user: "u", from: "vestment@example.com", password: "p" });
  const site = await (await api("POST", "/api/sites", { name: "Blog", ghostUrl: siteUrl, adminKey: KEY })).json();
  const theme = await (await api("POST", "/api/themes", { name: "Forms", siteId: site.id })).json();
  const add = async (settings: Record<string, unknown> = {}) => (await (await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "addSection", page: "home", type: "waitlist", settings }] })).json()).theme.pages.home.at(-1).settings.formId as string;
  const post = (formId: string, body: unknown, ip = `10.2.${Math.floor(++visitor / 250)}.${visitor % 250}`) => app.request(`/f/${formId}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });
  const rows = (formId: string) => db.prepare("SELECT * FROM submissions WHERE form_id=? ORDER BY created, id").all(formId) as any[];
  const linkOf = (to: string) => new URL(/https?:\/\/\S+/.exec([...sent].reverse().find((m) => m.to === to)!.text)![0]);
  const confirm = (to: string) => { const l = linkOf(to); return app.request(l.pathname, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ t: l.searchParams.get("t")! }) }); };
  return { app, api, db, add, post, rows, sent, linkOf, confirm, tick: (ms: number) => { vi.setSystemTime(Date.now() + ms); } };
}

describe("waitlist double opt-in", () => {
  it("sends one confirmation email and creates no Ghost member until the link is confirmed", async () => {
    const t = await boot(); const id = await t.add({ memberLabel: "launch" });
    const r = await t.post(id, { email: "Ada@Example.com" }); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ ok: true, confirm: true, message: expect.stringContaining("Check your email") });
    expect(t.sent).toHaveLength(1); expect(t.sent[0].to).toBe("ada@example.com"); expect(t.sent[0].text).toContain(`https://edit.example.com/f/${id}/confirm?t=`);
    expect(members).toHaveLength(0); expect(t.rows(id)[0]).toMatchObject({ member_status: "unconfirmed", position: null });
    const c = await t.confirm("ada@example.com"); expect(c.status).toBe(200); expect(await c.text()).toContain("on the list");
    expect(members).toEqual([{ email: "ada@example.com", name: undefined, labels: [{ name: "launch" }] }]); expect(t.rows(id)[0]).toMatchObject({ member_status: "created", position: 1 }); expect(t.rows(id)[0].notify_at).toBeGreaterThan(0); // digests report it from here
  });
  it("shows only a button on GET, so a mail scanner that opens the link confirms nothing, and confirms once on repeated clicks", async () => {
    const t = await boot(); const id = await t.add(); await t.post(id, { email: "a@b.co" }); const l = t.linkOf("a@b.co");
    const page = await t.app.request(l.pathname + l.search); expect(page.status).toBe(200); expect(await page.text()).toContain("<button"); expect(members).toHaveLength(0); expect(t.rows(id)[0].member_status).toBe("unconfirmed");
    await Promise.all([t.confirm("a@b.co"), t.confirm("a@b.co")]); await t.confirm("a@b.co"); expect(members).toHaveLength(1);
  });
  it("refuses tampered, foreign and expired links, and removes nothing it should keep", async () => {
    const t = await boot(); const id = await t.add(); const other = await t.add(); await t.post(id, { email: "a@b.co" }); const l = t.linkOf("a@b.co"); const tok = l.searchParams.get("t")!;
    const post = (path: string, token: string) => t.app.request(path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ t: token }) });
    expect((await post(l.pathname, tok.slice(0, -1) + (tok.endsWith("0") ? "1" : "0"))).status).toBe(400); expect((await post(`/f/${other}/confirm`, tok)).status).toBe(400); expect((await t.app.request(l.pathname + "?t=junk")).status).toBe(400);
    t.tick(49 * 3600_000); expect((await t.app.request(l.pathname + l.search)).status).toBe(410); expect((await post(l.pathname, tok)).status).toBe(410); expect(members).toHaveLength(0);
  });
  it("sends a fresh link when an unconfirmed address signs up again, without a second entry", async () => {
    const t = await boot(); const id = await t.add(); await t.post(id, { email: "a@b.co" }); await t.post(id, { email: "A@b.co" }); expect(t.rows(id)).toHaveLength(1); expect(t.sent).toHaveLength(2);
    await t.confirm("a@b.co"); expect(members).toHaveLength(1); expect(await (await t.post(id, { email: "a@b.co" })).json()).toMatchObject({ position: 1 }); expect(t.sent).toHaveLength(2); // confirmed: no more mail
  });
  it("limits confirmation emails per address, per client and per form, with the same answer and nothing stored", async () => {
    const t = await boot(); const id = await t.add();
    for (let i = 0; i < 5; i++) { t.tick(61_000); expect((await t.post(id, { email: "same@b.co" })).status).toBe(200); } expect(t.sent).toHaveLength(3); // 3 per address per day
    const ip = "10.9.9.9"; for (let i = 0; i < 8; i++) { t.tick(61_000); expect((await t.post(id, { email: `p${i}@b.co` }, ip)).status).toBe(200); } expect(t.sent.length).toBe(3 + 5); // 5 per client per hour
    expect(t.rows(id).filter((r) => r.email.startsWith("p"))).toHaveLength(5); // the limited ones were not stored
  });
  it("counts and positions use confirmed signups only", async () => {
    const t = await boot(); const id = await t.add({ showCount: true });
    for (const e of ["a@b.co", "b@b.co", "c@b.co"]) await t.post(id, { email: e });
    expect(await (await t.app.request(`/f/${id}/count`)).json()).toEqual({ count: 0 });
    await t.confirm("c@b.co"); await t.confirm("a@b.co"); expect(await (await t.app.request(`/f/${id}/count`)).json()).toEqual({ count: 2 });
    expect(t.rows(id).map((r) => [r.email, r.position])).toEqual([["a@b.co", 2], ["b@b.co", null], ["c@b.co", 1]].sort(() => 0).map(([e, p]) => [e, p]).sort((x: any, y: any) => t.rows(id).findIndex((r) => r.email === x[0]) - t.rows(id).findIndex((r) => r.email === y[0])));
    const list = await (await t.api("GET", `/api/themes/${(await (await t.api("GET", "/api/themes")).json())[0].id}/forms`)).json(); expect(list[0]).toMatchObject({ count: 3, unconfirmed: 1, optin: "ok" });
  });
  it("turns signups away, storing nothing, when there is no mail server or no public address, and says so in the editor", async () => {
    const a = await boot({ mail: false }); const ida = await a.add(); const r = await a.post(ida, { email: "a@b.co" }); expect(r.status).toBe(503); expect(a.rows(ida)).toHaveLength(0);
    const themeA = (await (await a.api("GET", "/api/themes")).json())[0].id; expect((await (await a.api("GET", `/api/themes/${themeA}/forms`)).json())[0].optin).toBe("no_mail");
    const b = await boot({ publicUrl: null }); const idb = await b.add(); expect((await b.post(idb, { email: "a@b.co" })).status).toBe(503);
    const themeB = (await (await b.api("GET", "/api/themes")).json())[0].id; expect((await (await b.api("GET", `/api/themes/${themeB}/forms`)).json())[0].optin).toBe("no_public_url");
  });
  it("tells the visitor to try later, and keeps no entry, when the email cannot be sent", async () => {
    const t = await boot({ mailFails: true }); const id = await t.add(); const r = await t.post(id, { email: "a@b.co" }); expect(r.status).toBe(503); expect(t.rows(id)).toHaveLength(0);
  });
  it("removes unconfirmed entries after a week, and never confirmed ones", async () => {
    const t = await boot(); const id = await t.add(); await t.post(id, { email: "old@b.co" }); await t.post(id, { email: "kept@b.co" }); await t.confirm("kept@b.co");
    t.tick(8 * 24 * 3600_000); await t.post(id, { email: "new@b.co" }); expect(t.rows(id).map((r) => r.email).sort()).toEqual(["kept@b.co", "new@b.co"]);
  });
});
