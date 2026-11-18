import type { Context, Hono } from "hono";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import { newToken, sha256 } from "./crypto.ts";
import { HttpError } from "./errors.ts";
import type { Auth, Principal } from "./auth.ts";
import { newId } from "./users.ts";

type Deps = { app: Hono; db: DatabaseSync; auth: Auth; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal };

/** Named API tokens, one set per user. A token acts as its user (never more) and may be limited to reading. Shown once, stored only as a hash. */
export function mountTokenRoutes(d: Deps) {
  const { app, db, auth, audit, principalOf } = d; const isAdmin = (p: Principal) => p.role === "owner" || p.role === "admin";
  const all = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as any[]; const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined;
  const view = (t: any) => ({ id: t.id, name: t.name, scope: t.scope, created: t.created, expires: t.expires ?? null, lastUsed: t.last_used ?? null, revoked: !!t.revoked, userId: t.user_id });
  app.get("/api/tokens", (c) => {
    const p = principalOf(c); const who = c.req.query("user"); if (who && who !== p.userId && !isAdmin(p)) throw new HttpError(404, "Not found");
    return c.json(all("SELECT * FROM api_tokens WHERE user_id=? AND revoked=0 ORDER BY created", who ?? p.userId).map(view));
  });
  app.post("/api/tokens", async (c) => {
    const p = principalOf(c); if (p.method === "token") throw new HttpError(403, "Create tokens while signed in, not with another token"); auth.requireRecentAuth(p);
    const b = z.object({ name: z.string().trim().min(1).max(60), scope: z.enum(["full", "read"]).default("full"), expiresDays: z.number().int().min(1).max(3650).optional() }).parse(await c.req.json());
    const tok = newToken("gbt_"); const id = newId("t"); const t = auth.now();
    db.prepare("INSERT INTO api_tokens(id,user_id,name,token_hash,scope,expires,created) VALUES(?,?,?,?,?,?,?)").run(id, p.userId, b.name, sha256(tok), b.scope, b.expiresDays ? t + b.expiresDays * 86_400_000 : null, t);
    audit(p.username, "token.created", { name: b.name, scope: b.scope }); return c.json({ id, token: tok }, 201);
  });
  app.delete("/api/tokens/:id", (c) => {
    const p = principalOf(c); auth.requireRecentAuth(p); const t = one("SELECT * FROM api_tokens WHERE id=?", c.req.param("id"));
    if (!t || (t.user_id !== p.userId && !isAdmin(p))) throw new HttpError(404, "Not found");
    db.prepare("UPDATE api_tokens SET revoked=1 WHERE id=?").run(t.id); audit(p.username, "token.revoked", { name: t.name, userId: t.user_id }); return c.json({ ok: true });
  });
}
