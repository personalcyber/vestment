import type { Context, Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";
import { DIGEST_DETAIL, DIGEST_INTERVALS, dueDigestUsers, getDigest, putDigest, runDigest, type DigestDeps, type DigestResult, type FormInfo } from "./digest.ts";
import { fail } from "./errors.ts";
import { clearSmtp, readSmtp, smtpView, SMTP_SECURITY, writeSmtp, EMAIL_RE, type Mailer } from "./mailer.ts";

type Deps = {
  app: Hono; db: DatabaseSync; kek: Buffer; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string;
  audit: (actor: string, action: string, detail?: unknown, outcome?: "ok" | "denied" | "failed") => void; now: () => number;
  kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
  listForms: () => FormInfo[]; publicBase?: string; mailer: Mailer; sleep?: (ms: number) => Promise<void>;
};

const SmtpIn = z.object({ host: z.string().max(253), port: z.number().int(), security: z.enum(SMTP_SECURITY), user: z.string().max(254).default(""), from: z.string().max(254), password: z.string().max(500).optional() }).strict();
const DigestIn = z.object({ enabled: z.boolean().optional(), everyHours: z.number().optional(), recipient: z.string().max(254).optional(), siteIds: z.array(z.string().max(64)).max(500).nullable().optional(), formIds: z.array(z.string().max(64)).max(2000).nullable().optional(), detail: z.enum(DIGEST_DETAIL).optional() }).strict();
const bad = <T,>(fn: () => T): T => { try { return fn(); } catch (e) { if (e instanceof z.ZodError) fail(400, e.issues[0]?.message ?? "Invalid input"); if ((e as any)?.status) throw e; return fail(400, (e as Error).message); } };

/**
 * Notifications about form submissions: the mail server (admins only) and each user's own digest subscription. Everything the routes do is also
 * returned as `svc`, which the tool registry (assistant, MCP, REST tools) calls, so every surface obeys the same rules.
 */
export function mountDigestRoutes(d: Deps) {
  const { app, db, kek, access, principalOf, actor, audit, now, kvGet, kvSet, listForms, publicBase, mailer } = d;
  const kv = { get: kvGet, set: kvSet };
  const asPrincipal = (userId: string): Principal | null => {
    const u = db.prepare("SELECT id, username, role, status FROM users WHERE id=?").get(userId) as { id: string; username: string; role: "owner" | "admin" | "user"; status: string } | undefined;
    return u && u.status === "active" ? ({ userId: u.id, username: u.username, role: u.role, method: "session" } as unknown as Principal) : null;
  };
  /** Forms this user may read submissions of right now. Forms of themes that are not linked to a site are for owners and admins only. */
  const eligibleForms = (userId: string): FormInfo[] => {
    const p = asPrincipal(userId); if (!p) return [];
    return listForms().filter((f) => (f.siteId ? access.can(p, "submissions.view", f.siteId) : access.isAdmin(p)));
  };
  const send = async (to: string, subject: string, text: string) => {
    const cfg = readSmtp(kv, kek); if (!cfg) throw new Error("Mail is not set up yet. An owner or admin can add the mail server in the notification settings.");
    await mailer(cfg, { to, subject, text });
  };
  const deps: DigestDeps = { eligibleForms, send, audit: (action, detail, outcome) => audit("system", action, detail, outcome), editorUrl: () => publicBase ?? null, sleep: d.sleep };
  const running = new Set<string>();
  const guarded = async (userId: string, at: number): Promise<DigestResult | "busy"> => {
    if (running.has(userId)) return "busy"; running.add(userId);
    try { return await runDigest(db, userId, deps, at); } finally { running.delete(userId); }
  };

  const svc = {
    smtpGet: () => smtpView(kv, kek),
    smtpPut: (input: unknown, by: string) => bad(() => {
      const b = SmtpIn.parse(input); writeSmtp(kv, kek, { host: b.host, port: b.port, security: b.security, user: b.user, from: b.from }, b.password);
      audit(by, "smtp.configured", { host: b.host, port: b.port, security: b.security, passwordChanged: b.password !== undefined }); return smtpView(kv, kek);
    }),
    smtpClear: (by: string) => { clearSmtp(kv); audit(by, "smtp.cleared", {}); return { ok: true }; },
    smtpTest: async (input: unknown, by: string) => {
      const to = typeof input === "string" ? input.trim() : ""; if (!EMAIL_RE.test(to)) fail(400, "Enter the address to send the test message to");
      try { await send(to, "Vestment test message", "This is a test message from Vestment. If you can read it, form notifications can be delivered to this address."); }
      catch (e) { audit(by, "smtp.test", { ok: false }, "failed"); return fail(502, `The test message could not be sent: ${(e as Error).message}`); }
      audit(by, "smtp.test", { ok: true }); return { ok: true };
    },
    digestGet: (p: Principal) => ({
      subscription: getDigest(db, p.userId), forms: eligibleForms(p.userId).map(({ labels, ...f }) => f), mailReady: !!readSmtp(kv, kek),
      intervals: DIGEST_INTERVALS, detailLevels: DIGEST_DETAIL, editorUrl: publicBase ?? null,
    }),
    digestPut: (p: Principal, input: unknown, by: string) => bad(() => {
      const b = DigestIn.parse(input); const ok = eligibleForms(p.userId);
      if (b.formIds) for (const id of b.formIds) if (!ok.some((f) => f.formId === id)) fail(400, "One of the chosen forms is not available to you");
      if (b.siteIds) for (const id of b.siteIds) if (!ok.some((f) => f.siteId === id)) fail(400, "One of the chosen sites is not available to you");
      if (b.enabled && !readSmtp(kv, kek)) fail(400, "Mail is not set up yet. An owner or admin must add the mail server first.");
      const r = putDigest(db, p.userId, b as any, now());
      audit(by, "digest.configured", { enabled: r.enabled, everyHours: r.everyHours, detail: r.detail, sites: r.siteIds?.length ?? "all", forms: r.formIds?.length ?? "all" }); return r;
    }),
    digestSendNow: async (p: Principal) => {
      if (!getDigest(db, p.userId).enabled) fail(400, "Switch the digest on first");
      const result = await guarded(p.userId, now()); return { result, subscription: getDigest(db, p.userId) };
    },
  };

  app.get("/api/settings/smtp", (c) => c.json(svc.smtpGet()));
  app.put("/api/settings/smtp", async (c) => c.json(svc.smtpPut(await c.req.json().catch(() => ({})), actor(c))));
  app.delete("/api/settings/smtp", (c) => c.json(svc.smtpClear(actor(c))));
  app.post("/api/settings/smtp/test", async (c) => c.json(await svc.smtpTest(((await c.req.json().catch(() => ({}))) as { to?: unknown }).to, actor(c))));
  app.get("/api/digest", (c) => c.json(svc.digestGet(principalOf(c))));
  app.put("/api/digest", async (c) => c.json(svc.digestPut(principalOf(c), await c.req.json().catch(() => ({})), actor(c))));
  app.post("/api/digest/send-now", async (c) => c.json(await svc.digestSendNow(principalOf(c))));

  let ticking = false;
  /** Sends every digest that is due. One user's failure never stops the others. */
  const digestTick = async (at: number = now()) => {
    if (ticking) return; ticking = true;
    try { for (const id of dueDigestUsers(db, at)) { try { await guarded(id, at); } catch { /* recorded as a failure by runDigest where it matters */ } } } finally { ticking = false; }
  };
  return { svc, digestTick };
}
