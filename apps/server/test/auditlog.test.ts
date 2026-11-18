import { describe, it, expect, vi } from "vitest";
import { boot, setupOwner, addUser, grant, PW } from "./helpers.ts";
import { createAuditLog } from "../src/auditlog.ts";
import { openDb } from "../src/db.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const rows = (b: any, where = "1=1") => b.db.prepare(`SELECT * FROM audit WHERE ${where} ORDER BY id`).all() as any[];

describe("audit log", () => {
  it("records sign-ins, failures, denials and changes with who, where and the outcome", async () => {
    const b = boot({ trustProxy: true }); const { c: owner } = await setupOwner(b); const A = (await owner.json("POST", "/api/sites", { name: "A", ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id; const ed = await addUser(b, "ed"); grant(b, ed.id, A, "viewer");
    await b.client().req("POST", "/api/auth/login", { username: "ed", password: "wrong-password-1" }, { "x-forwarded-for": "203.0.113.9" });
    await ed.c.req("PATCH", `/api/sites/${A}`, { name: "x" });                            // a viewer tries to change the site
    const failed = rows(b, "action='auth.login.failed'")[0]; expect(failed).toMatchObject({ actor: "anon", outcome: "ok" }); expect(failed.ip_hash).toMatch(/^[0-9a-f]{16}$/);
    const denied = rows(b, "action='access.denied'")[0]; expect(denied).toMatchObject({ actor: "ed", outcome: "denied", actor_user_id: ed.id }); expect(JSON.parse(denied.detail)).toMatchObject({ need: "site.manage", status: 403 });
    expect(rows(b, "action='site.created'")[0]).toMatchObject({ site_id: A, actor: "owner" });
  });
  it("never stores a password, code, secret, token, invite, or a full IP address", async () => {
    const b = boot({ trustProxy: true }); const { c: owner, apiToken } = await setupOwner(b); const ip = { "x-forwarded-for": "203.0.113.9" };
    const inv = await owner.json("POST", "/api/users/invite", { role: "user" }); const itok = inv.inviteUrl.split("invite=")[1];
    await b.client().req("POST", `/api/invites/${itok}/accept`, { username: "pat", password: "pat-secret-password" }, ip);
    await b.client().req("POST", "/api/auth/login", { username: "owner", password: "wrong-password-1" }, ip);
    const begin = await owner.json("POST", "/api/auth/totp/begin"); const tok = (await owner.json("POST", "/api/tokens", { name: "n" })).token;
    const dump = JSON.stringify(rows(b)); for (const secret of [PW, "pat-secret-password", "wrong-password-1", begin.secret, tok, apiToken, itok, "203.0.113.9"]) expect(dump, secret).not.toContain(secret);
  });
  it("chains rows, and notices when one is changed or removed", async () => {
    const b = boot(); const { c } = await setupOwner(b); await c.req("POST", "/api/themes", { name: "T" }); const v = await c.json("GET", "/api/audit/verify");
    expect(v.ok).toBe(true); expect(v.checked).toBeGreaterThanOrEqual(2);
    b.db.prepare("UPDATE audit SET action='x' WHERE id=2").run(); expect(await c.json("GET", "/api/audit/verify")).toMatchObject({ ok: false, brokenAt: 2 });
    const b2 = boot(); const o2 = (await setupOwner(b2)).c; await o2.req("POST", "/api/themes", { name: "T" }); await o2.req("POST", "/api/themes", { name: "U" });
    b2.db.prepare("DELETE FROM audit WHERE id=2").run(); expect((await o2.json("GET", "/api/audit/verify")).ok).toBe(false);          // a row removed from the middle
    const b3 = boot(); const o3 = (await setupOwner(b3)).c; await o3.req("POST", "/api/themes", { name: "T" });
    b3.db.prepare("DELETE FROM audit WHERE id=(SELECT MAX(id) FROM audit)").run(); expect((await o3.json("GET", "/api/audit/verify")).ok).toBe(false);   // the newest row removed
  });
  it("lets a site manager read only their own site's rows", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const mk = async (n: string) => (await owner.json("POST", "/api/sites", { name: n, ghostUrl: "http://127.0.0.1:1", adminKey: KEY })).id; const A = await mk("A"), B = await mk("B");
    const mg = await addUser(b, "mg"); grant(b, mg.id, A, "manager"); const ed = await addUser(b, "ed"); grant(b, ed.id, A, "editor");
    const mine = await mg.c.json("GET", `/api/sites/${A}/audit-log`); expect(mine.items.length).toBeGreaterThan(0); for (const i of mine.items) expect(i.siteId).toBe(A); expect(mine.items[0].ipHash).toBeUndefined();
    expect((await mg.c.req("GET", `/api/sites/${B}/audit-log`)).status).toBe(404); expect((await ed.c.req("GET", `/api/sites/${A}/audit-log`)).status).toBe(403); expect((await mg.c.req("GET", "/api/audit")).status).toBe(403);
    const own = await ed.c.json("GET", "/api/auth/activity"); for (const i of own.items) expect(i.userId).toBe(ed.id);
  });
  it("filters and pages without overlap", async () => {
    const b = boot(); const { c } = await setupOwner(b); for (let i = 0; i < 12; i++) await c.req("POST", "/api/themes", { name: `T${i}` });
    const p1 = await c.json("GET", "/api/audit?action=theme.created&limit=5"); const p2 = await c.json("GET", `/api/audit?action=theme.created&limit=5&before=${p1.next}`); const p3 = await c.json("GET", `/api/audit?action=theme.created&limit=5&before=${p2.next}`);
    const ids = [...p1.items, ...p2.items, ...p3.items].map((i: any) => i.id); expect(ids).toHaveLength(12); expect(new Set(ids).size).toBe(12); expect(ids).toEqual([...ids].sort((a, z) => z - a)); expect(p3.next).toBeNull();
    expect((await c.json("GET", "/api/audit?action=auth.login&outcome=denied")).items).toEqual([]);
    expect((await c.json("GET", `/api/audit?to=${Date.now() - 86_400_000}`)).items).toEqual([]);
  });
  it("purges old rows, keeps the chain checkable, and cleans user-agent text", () => {
    let t = 10_000_000_000_000; const db = openDb(":memory:"); const log = createAuditLog({ db, now: () => t });
    for (let i = 0; i < 6; i++) { log.append({ actor: "a", action: `e${i}`, ua: i === 0 ? "bad\u0000agent\n" + "x".repeat(10_000) : null }); t += 86_400_000; }
    expect((db.prepare("SELECT ua FROM audit WHERE id=1").get() as any).ua).toMatch(/^bad agent /); expect((db.prepare("SELECT ua FROM audit WHERE id=1").get() as any).ua.length).toBeLessThanOrEqual(200);
    expect(log.purge(3)).toBe(3); expect(db.prepare("SELECT COUNT(*) AS n FROM audit").get()).toEqual({ n: 3 }); expect(log.verify()).toMatchObject({ ok: true, checked: 3 });
    log.append({ actor: "a", action: "after" }); expect(log.verify().ok).toBe(true); expect(log.purge(0)).toBe(0);
  });
  it("prints one JSON line per event when asked", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {}); const db = openDb(":memory:"); createAuditLog({ db, stdout: true }).append({ actor: "a", action: "x.y", detail: { k: 1 } });
    const line = JSON.parse(String(spy.mock.calls[0][0])); spy.mockRestore(); expect(line).toMatchObject({ audit: true, actor: "a", action: "x.y", detail: { k: 1 } });
  });
  it("logs a repeated denial once a minute, and exports safely with a recent sign-in", async () => {
    let t = Date.now(); const b = boot({ clock: () => t }); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat");
    for (let i = 0; i < 5; i++) await pat.c.req("GET", "/api/integrations"); expect(rows(b, "action='access.denied'").length).toBe(1);
    await owner.req("POST", "/api/themes", { name: "=HYPERLINK(\"http://x\")" });
    const csv = await (await owner.req("GET", "/api/audit/export?format=csv")).text(); expect(csv.split("\n")[0]).toBe("id,time,actor,user_id,action,outcome,site_id,theme_id,detail"); expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
    t += 10 * 60_000; expect((await owner.req("GET", "/api/audit/export?format=json")).status).toBe(403);
    await owner.req("POST", "/api/auth/reauth", { password: PW }); const j = JSON.parse(await (await owner.req("GET", "/api/audit/export?format=json")).text()); expect(Array.isArray(j)).toBe(true); expect(rows(b, "action='audit.exported'").length).toBe(2);
  });
});
