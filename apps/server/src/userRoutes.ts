import type { Context, Hono } from "hono";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword, newToken, sha256 } from "./crypto.ts";
import { HttpError, fail } from "./errors.ts";
import type { Access } from "./access.ts";
import type { Auth, Principal } from "./auth.ts";
import { newId } from "./users.ts";

const Role = z.enum(["owner", "admin", "user"]); const SiteRole = z.enum(["viewer", "editor", "manager"]);
const Grants = z.array(z.object({ siteId: z.string(), role: SiteRole })).max(200).default([]);
const Username = z.string().trim().min(3).max(64).regex(/^[A-Za-z0-9._@-]+$/, "Letters, numbers and . _ @ - only");
const Password = z.string().min(10).max(256);
export const GUARD_MSG = "There must be at least one active owner";

type Deps = { app: Hono; db: DatabaseSync; auth: Auth; access: Access; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal; publicBase?: string; now?: () => number };

/** Throws 409 when the change would leave the instance without an active owner. */
export function lastOwnerGuard(db: DatabaseSync, userId: string, change: { role?: string; status?: string; deleting?: boolean }) {
  const u = db.prepare("SELECT role,status FROM users WHERE id=?").get(userId) as { role: string; status: string } | undefined;
  if (!u || u.role !== "owner" || u.status !== "active") return;
  const losing = change.deleting || (change.role !== undefined && change.role !== "owner") || (change.status !== undefined && change.status !== "active");
  if (!losing) return;
  const n = (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='owner' AND status='active'").get() as { n: number }).n;
  if (n <= 1) throw new HttpError(409, GUARD_MSG);
}

export function mountUserRoutes(d: Deps) {
  const { app, db, auth, access, audit, principalOf } = d; const now = d.now ?? Date.now;
  const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined; const all = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as any[]; const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  const view = (u: any) => ({ id: u.id, username: u.username, displayName: u.display_name, role: u.role, status: u.status, lastLogin: u.last_login ?? null, created: u.created,
    methods: { password: !!u.pw_hash, totp: !!u.totp_secret_enc, passkeys: (one("SELECT COUNT(*) AS n FROM passkeys WHERE user_id=?", u.id)?.n as number) ?? 0 },
    sites: all("SELECT site_id AS siteId, role FROM site_members WHERE user_id=?", u.id) });
  /** Only an owner may touch an owner, or make one. */
  const mayTouch = (p: Principal, target: { role: string }, newRole?: string) => { if (p.role !== "owner" && (target.role === "owner" || newRole === "owner")) throw new HttpError(403, "Only an owner can do that"); };
  const baseUrl = (c: Context) => d.publicBase ?? new URL(c.req.url).origin;
  const makeInvite = (c: Context, p: Principal, o: { role: string; grants: { siteId: string; role: string }[]; userId?: string; hours: number }) => {
    for (const g of o.grants) { one("SELECT 1 FROM sites WHERE id=?", g.siteId) ?? fail(404, "Site not found"); }
    const token = newToken("gbi_"); const expires = now() + o.hours * 3600_000;
    run("INSERT INTO invites(id,token_hash,user_id,role,grants,created_by,expires) VALUES(?,?,?,?,?,?,?)", newId("i"), sha256(token), o.userId ?? null, o.role, JSON.stringify(o.grants), p.userId, expires);
    return { inviteUrl: `${baseUrl(c)}/?invite=${token}`, expires };
  };

  app.get("/api/users", (c) => c.json(all("SELECT * FROM users ORDER BY created").map(view)));
  app.post("/api/users/invite", async (c) => {
    const p = principalOf(c); const b = z.object({ role: Role.default("user"), grants: Grants, expiresHours: z.number().int().min(1).max(24 * 30).default(72) }).parse(await c.req.json());
    mayTouch(p, { role: "user" }, b.role); auth.requireRecentAuth(p);
    const inv = makeInvite(c, p, { role: b.role, grants: b.grants, hours: b.expiresHours }); audit(p.username, "user.invited", { role: b.role, sites: b.grants.length });
    return c.json(inv, 201);
  });
  app.get("/api/invites/:token", (c) => {
    const i = one("SELECT role,user_id,expires,used FROM invites WHERE token_hash=?", sha256(c.req.param("token")));
    if (!i || i.used || i.expires < now()) return c.json({ error: "This invitation is not valid any more" }, 404);
    return c.json({ role: i.role, reset: !!i.user_id, username: i.user_id ? one("SELECT username FROM users WHERE id=?", i.user_id)?.username : null });
  });
  app.post("/api/invites/:token/accept", async (c) => {
    const i = one("SELECT * FROM invites WHERE token_hash=?", sha256(c.req.param("token")));
    if (!i || i.used || i.expires < now()) return c.json({ error: "This invitation is not valid any more" }, 404);
    const b = z.object({ username: Username.optional(), password: Password }).parse(await c.req.json());
    let userId = i.user_id as string | null;
    if (userId) { // a sign-in reset: new password, every other way in is cleared
      run("UPDATE users SET pw_hash=?, totp_secret_enc=NULL, totp_last_step=NULL, status='active' WHERE id=?", await hashPassword(b.password), userId);
      run("DELETE FROM passkeys WHERE user_id=?", userId); run("DELETE FROM recovery_codes WHERE user_id=?", userId); auth.revokeAll(userId);
    } else {
      if (!b.username) return c.json({ error: "Choose a username" }, 400);
      if (one("SELECT 1 FROM users WHERE username=?", b.username)) return c.json({ error: "That username is taken" }, 409);
      userId = newId("u");
      run("INSERT INTO users(id,username,display_name,role,pw_hash,status,created) VALUES(?,?,?,?,?,?,?)", userId, b.username, b.username, i.role, await hashPassword(b.password), "active", now());
      for (const g of JSON.parse(i.grants) as { siteId: string; role: string }[]) if (one("SELECT 1 FROM sites WHERE id=?", g.siteId)) run("INSERT OR REPLACE INTO site_members(user_id,site_id,role) VALUES(?,?,?)", userId, g.siteId, g.role);
    }
    run("UPDATE invites SET used=1 WHERE id=?", i.id);
    const p = auth.issueSession(c, userId, "password"); auth.markAuthed(p.sessionId!);
    audit(p.username, i.user_id ? "user.reset.completed" : "user.accepted", { userId });
    return c.json({ ok: true });
  });
  app.patch("/api/users/:id", async (c) => {
    const p = principalOf(c); const id = c.req.param("id"); const t = one("SELECT * FROM users WHERE id=?", id) ?? fail(404, "User not found");
    const b = z.object({ role: Role.optional(), displayName: z.string().trim().max(80).optional(), status: z.enum(["active", "disabled"]).optional() }).parse(await c.req.json());
    mayTouch(p, t, b.role);
    if (b.role !== undefined || b.status !== undefined) { auth.requireRecentAuth(p); lastOwnerGuard(db, id, { role: b.role, status: b.status }); }
    if (b.displayName !== undefined) run("UPDATE users SET display_name=? WHERE id=?", b.displayName, id);
    if (b.role !== undefined && b.role !== t.role) { run("UPDATE users SET role=? WHERE id=?", b.role, id); auth.revokeAll(id); audit(p.username, "user.role", { userId: id, from: t.role, to: b.role }); }
    if (b.status !== undefined && b.status !== t.status) { run("UPDATE users SET status=? WHERE id=?", b.status, id); if (b.status === "disabled") auth.revokeAll(id); audit(p.username, b.status === "disabled" ? "user.disabled" : "user.enabled", { userId: id }); }
    return c.json(view(one("SELECT * FROM users WHERE id=?", id)));
  });
  /** Site members: managers of a site may see and change who has access to it. */
  app.get("/api/sites/:id/members", (c) => c.json(all("SELECT u.id AS userId, u.username, m.role FROM site_members m JOIN users u ON u.id=m.user_id WHERE m.site_id=? ORDER BY u.username", c.req.param("id"))));
  app.put("/api/users/:id/sites/:siteId", async (c) => {
    const p = principalOf(c); const t = one("SELECT * FROM users WHERE id=?", c.req.param("id")) ?? fail(404, "User not found"); const siteId = c.req.param("siteId"); const b = z.object({ role: SiteRole }).parse(await c.req.json());
    mayTouch(p, t); if (t.role === "owner" || t.role === "admin") return c.json({ error: "Owners and admins already manage every site" }, 409);
    run("INSERT OR REPLACE INTO site_members(user_id,site_id,role) VALUES(?,?,?)", t.id, siteId, b.role); auth.revokeAll(t.id);
    audit(p.username, "grant.set", { userId: t.id, siteId, role: b.role }); return c.json({ ok: true });
  });
  app.delete("/api/users/:id/sites/:siteId", (c) => {
    const p = principalOf(c); const t = one("SELECT * FROM users WHERE id=?", c.req.param("id")) ?? fail(404, "User not found"); const siteId = c.req.param("siteId"); mayTouch(p, t);
    run("DELETE FROM site_members WHERE user_id=? AND site_id=?", t.id, siteId); auth.revokeAll(t.id);
    audit(p.username, "grant.removed", { userId: t.id, siteId }); return c.json({ ok: true });
  });
  app.post("/api/users/:id/reset", (c) => {
    const p = principalOf(c); const t = one("SELECT * FROM users WHERE id=?", c.req.param("id")) ?? fail(404, "User not found"); mayTouch(p, t); auth.requireRecentAuth(p);
    run("UPDATE users SET pw_hash=NULL WHERE id=?", t.id); auth.revokeAll(t.id);
    const inv = makeInvite(c, p, { role: t.role, grants: [], userId: t.id, hours: 72 }); audit(p.username, "user.reset", { userId: t.id });
    return c.json(inv, 201);
  });
  app.delete("/api/users/:id", (c) => {
    const p = principalOf(c); const t = one("SELECT * FROM users WHERE id=?", c.req.param("id")) ?? fail(404, "User not found"); mayTouch(p, t); auth.requireRecentAuth(p);
    lastOwnerGuard(db, t.id, { deleting: true }); removeUser(t.id); audit(p.username, "user.deleted", { userId: t.id, username: t.username });
    return c.json({ ok: true });
  });
  /** Remove an account and everything that belongs to it; its past audit rows keep the name. */
  const removeUser = (id: string) => { auth.revokeAll(id); run("DELETE FROM users WHERE id=?", id); };
  return { removeUser };
}
