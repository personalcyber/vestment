import { describe, it, expect } from "vitest";
import { boot, setupOwner, addUser, PW } from "./helpers.ts";

describe("users and sessions", () => {
  it("setup creates the first owner and /me describes the principal", async () => {
    const b = boot(); const { c } = await setupOwner(b);
    const me = await c.json("GET", "/api/auth/me");
    expect(me).toMatchObject({ username: "owner", role: "owner", method: "password" }); expect(me.userId).toMatch(/^u_/);
    expect((b.db.prepare("SELECT role,status FROM users").get() as any)).toEqual({ role: "owner", status: "active" });
  });
  it("answers a wrong password, an unknown user and a disabled user identically", async () => {
    const b = boot(); await setupOwner(b); await addUser(b, "off", "user", { status: "disabled" });
    const c = b.client(); const bodies: string[] = [];
    for (const [u, p] of [["owner", "wrong-password-1"], ["nobody", "wrong-password-1"], ["off", PW]]) { const r = await c.req("POST", "/api/auth/login", { username: u, password: p }); expect(r.status).toBe(401); bodies.push(await r.text()); }
    expect(new Set(bodies).size).toBe(1);
  });
  it("locks one account at one address after five failures without locking others", async () => {
    const b = boot({ trustProxy: true }); await setupOwner(b); await addUser(b, "other");
    const c = b.client(); const bad = (u: string, ip: string) => c.req("POST", "/api/auth/login", { username: u, password: "wrong-password-1" }, { "x-forwarded-for": ip });
    for (let i = 0; i < 5; i++) expect((await bad("owner", "1.1.1.1")).status).toBe(401);
    expect((await c.req("POST", "/api/auth/login", { username: "owner", password: PW }, { "x-forwarded-for": "1.1.1.1" })).status).toBe(429);
    expect((await c.req("POST", "/api/auth/login", { username: "other", password: PW }, { "x-forwarded-for": "1.1.1.1" })).status).toBe(200);
    expect((await c.req("POST", "/api/auth/login", { username: "owner", password: PW }, { "x-forwarded-for": "9.9.9.9" })).status).toBe(200);
  });
  it("a disabled user's open sessions stop working at once", async () => {
    const b = boot(); await setupOwner(b); const u = await addUser(b, "pat");
    expect((await u.c.req("GET", "/api/themes")).status).toBe(200);
    b.db.prepare("UPDATE users SET status='disabled' WHERE id=?").run(u.id);
    expect((await u.c.req("GET", "/api/themes")).status).toBe(401);
  });
  it("expires sessions that are idle too long or too old", async () => {
    const b = boot(); const { c } = await setupOwner(b);
    b.db.prepare("UPDATE sessions SET last_seen=?").run(Date.now() - 13 * 3600_000);
    expect((await c.req("GET", "/api/themes")).status).toBe(401);
    const c2 = b.client(); await c2.req("POST", "/api/auth/login", { username: "owner", password: PW });
    expect((await c2.req("GET", "/api/themes")).status).toBe(200);
    b.db.prepare("UPDATE sessions SET expires=?").run(Date.now() - 1);
    expect((await c2.req("GET", "/api/themes")).status).toBe(401);
  });
  it("changing a password ends that user's other sessions and nobody else's", async () => {
    const b = boot(); const { c: owner } = await setupOwner(b); const pat = await addUser(b, "pat"); const pat2 = b.client(); await pat2.req("POST", "/api/auth/login", { username: "pat", password: PW });
    expect((await pat.c.req("POST", "/api/auth/password", { current: PW, next: "a brand new password" })).status).toBe(200);
    expect((await pat.c.req("GET", "/api/themes")).status).toBe(200); expect((await pat2.req("GET", "/api/themes")).status).toBe(401); expect((await owner.req("GET", "/api/themes")).status).toBe(200);
    expect((await b.client().req("POST", "/api/auth/login", { username: "pat", password: "a brand new password" })).status).toBe(200);
  });
  it("records who did what in the audit log", async () => {
    const b = boot(); const { c, id } = await setupOwner(b); await c.req("POST", "/api/themes", { name: "T" });
    const rows = b.db.prepare("SELECT actor, actor_user_id, action FROM audit ORDER BY id").all() as any[];
    expect(rows.find((r) => r.action === "setup")).toMatchObject({ actor: "owner", actor_user_id: id });
    expect(rows.find((r) => r.action === "theme.created")?.actor_user_id).toBe(id);
  });
});
