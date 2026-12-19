import { AsyncLocalStorage } from "node:async_hooks";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword, newToken, sha256, verifyPassword } from "./crypto.ts";
import { HttpError } from "./errors.ts";
import { clientIpOf, type TrustProxy } from "./clientip.ts";
import { newId } from "./users.ts";

export type Method = "password" | "password+totp" | "password+passkey" | "passkey" | "token";
export interface Principal { userId: string; username: string; role: "owner" | "admin" | "user"; method: Method; sessionId?: string; tokenId?: string; tokenScope?: "full" | "read"; authedAt: number; needsEnrolment?: boolean }
export interface ReqInfo { ip: string; ua: string }
export interface Policy { sessionIdleMs: number; sessionAbsoluteMs: number; lockoutThreshold: number; lockoutMs: number; requireMfa: "none" | "admins" | "everyone"; allowPassword: boolean }
export const DEFAULT_POLICY: Policy = { sessionIdleMs: 12 * 3600_000, sessionAbsoluteMs: 7 * 24 * 3600_000, lockoutThreshold: 5, lockoutMs: 15 * 60_000, requireMfa: "none", allowPassword: true };

/** Who is making the current request, for code that only has the audit helper (set per request by the auth middleware). */
export const requestContext = new AsyncLocalStorage<{ principal?: Principal; info: ReqInfo }>();
export const currentPrincipal = (c: Context): Principal => c.get("principal" as never) as Principal;
const PUBLIC = [/^\/api\/health$/, /^\/api\/auth\/(setup|setup-import|login|login\/mfa|status)$/, /^\/api\/auth\/passkeys\/(status|login\/(options|verify))$/, /^\/api\/invites\//];

export function createAuth(deps: { db: DatabaseSync; secureCookies: boolean; trustProxy: TrustProxy; now?: () => number; policy?: () => Policy; ipSalt: () => string }) {
  const { db, secureCookies, trustProxy } = deps; const now = deps.now ?? Date.now; const policy = deps.policy ?? (() => DEFAULT_POLICY);
  const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined;
  const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);

  const reqInfo = (c: Context): ReqInfo => ({
    ip: clientIpOf(c, trustProxy),
    ua: (c.req.header("user-agent") ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 200),
  });
  const ipHash = (ip: string) => sha256(deps.ipSalt() + ip).slice(0, 16);

  // ---- throttling: per account+address and per account ----
  const failures = new Map<string, { n: number; until: number }>();
  const locked = (k: string, max: number) => { const f = failures.get(k); return !!f && f.until > now() && f.n >= max; };
  const noteFail = (k: string) => { const f = failures.get(k); failures.set(k, { n: (f && f.until > now() ? f.n : 0) + 1, until: now() + policy().lockoutMs }); };
  const keys = (username: string, ip: string) => [`${ip}|${username.toLowerCase()}`, `acct|${username.toLowerCase()}`] as const;
  const isLocked = (username: string, ip: string) => { const [a, b] = keys(username, ip); return locked(a, policy().lockoutThreshold) || locked(b, policy().lockoutThreshold * 4); };
  const noteFailure = (username: string, ip: string) => { for (const k of keys(username, ip)) noteFail(k); };
  const clearFailures = (username: string, ip: string) => { failures.delete(keys(username, ip)[0]); };

  let dummy: string | undefined; // verified against when the username is unknown, so both paths cost the same
  const burn = async (pw: string) => { dummy ??= await hashPassword("not-a-real-password"); await verifyPassword(pw, dummy); };

  const principalOf = (u: any, method: Method, extra: Partial<Principal> = {}): Principal => ({ userId: u.id, username: u.username, role: u.role, method, authedAt: now(), ...extra });

  const issueSession = (c: Context, userId: string, method: Method): Principal => {
    const u = one("SELECT id,username,role FROM users WHERE id=?", userId); const token = newToken("gbs_"); const id = newId("s"); const info = reqInfo(c); const t = now();
    run("INSERT INTO sessions(token_hash,expires,id,user_id,created,last_seen,ua,ip_hash,method) VALUES(?,?,?,?,?,?,?,?,?)", sha256(token), t + policy().sessionAbsoluteMs, id, userId, t, t, info.ua, ipHash(info.ip), method);
    run("UPDATE users SET last_login=? WHERE id=?", t, userId);
    setCookie(c, "gb_session", token, { httpOnly: true, sameSite: "Strict", secure: secureCookies, path: "/", maxAge: Math.floor(policy().sessionAbsoluteMs / 1000) });
    return principalOf(u, method, { sessionId: id });
  };

  const middleware: MiddlewareHandler = async (c, next) => {
    const info = reqInfo(c); const p = c.req.path;
    if (PUBLIC.some((r) => r.test(p))) return requestContext.run({ info }, () => next());
    let principal: Principal | undefined;
    const bearer = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (bearer) {
      const t = one("SELECT t.id AS tid, t.scope, t.expires, t.revoked, u.id, u.username, u.role, u.status FROM api_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=?", sha256(bearer));
      // The caller holds a token we issued in these three cases, so saying why costs nothing; an unknown value stays one generic message.
      const why = !t ? "Invalid API token" : t.revoked ? "API token has been revoked" : t.expires && t.expires < now() ? "API token has expired" : t.status !== "active" ? "The account that owns this API token is not active" : "";
      if (why) return c.json({ error: why }, 401);
      run("UPDATE api_tokens SET last_used=? WHERE id=?", now(), t.tid);
      principal = principalOf(t, "token", { tokenId: t.tid, tokenScope: t.scope });
    } else {
      const sess = getCookie(c, "gb_session");
      const row = sess ? one("SELECT s.id AS sid, s.expires, s.last_seen, s.method, s.created, u.id, u.username, u.role, u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?", sha256(sess)) : undefined;
      const t = now();
      if (!row || row.status !== "active" || row.expires < t || t - (row.last_seen ?? row.created ?? t) > policy().sessionIdleMs) {
        if (row && sess) run("DELETE FROM sessions WHERE token_hash=?", sha256(sess));
        return c.json({ error: "Not authenticated" }, 401);
      }
      // CSRF defence in depth on top of SameSite=Strict: mutating cookie requests must carry a custom header.
      if (!["GET", "HEAD"].includes(c.req.method) && c.req.header("x-gb-csrf") !== "1") return c.json({ error: "Missing CSRF header" }, 403);
      if (t - (row.last_seen ?? 0) > 60_000) run("UPDATE sessions SET last_seen=? WHERE id=?", t, row.sid);
      principal = principalOf(row, (row.method as Method) ?? "password", { sessionId: row.sid, authedAt: lastAuth.get(row.sid) ?? row.created ?? t });
    }
    const pol = policy(); const subject = pol.requireMfa === "everyone" || (pol.requireMfa === "admins" && principal.role !== "user");
    if (subject && principal.method !== "token" && principal.method !== "passkey" && principal.method !== "password+totp" && principal.method !== "password+passkey") {
      principal.needsEnrolment = true;
      if (!/^\/api\/auth\//.test(p) && p !== "/api/health") return c.json({ error: "Set up two-step verification to continue", code: "mfa_enrolment_required" }, 403);
    }
    c.set("principal" as never, principal as never);
    return requestContext.run({ principal, info }, () => next());
  };
  /** When each session last proved its identity (password or second factor), for step-up checks. */
  const lastAuth = new Map<string, number>();
  const markAuthed = (sessionId: string) => { lastAuth.set(sessionId, now()); };

  type LoginResult = { status: "ok"; userId: string } | { status: "mfa"; challenge: string; methods: ("totp" | "recovery")[] } | { status: "denied"; locked?: boolean };
  /** Check a password. Same result and similar cost for a wrong password, an unknown user and a disabled user. */
  async function startLogin(username: string, password: string, info: ReqInfo): Promise<LoginResult> {
    if (isLocked(username, info.ip)) return { status: "denied", locked: true };
    if (!policy().allowPassword) { await burn(password); return { status: "denied" }; }
    const u = one("SELECT * FROM users WHERE username=?", username);
    const good = !!u && u.status === "active" && !!u.pw_hash ? await verifyPassword(password, u.pw_hash) : (await burn(password), false);
    if (!good) { noteFailure(username, info.ip); return { status: "denied" }; }
    clearFailures(username, info.ip);
    if (u.totp_secret_enc) {
      const id = newId("c"); run("INSERT INTO login_challenges(id,user_id,kind,expires,data) VALUES(?,?,?,?,?)", id, u.id, "mfa", now() + 5 * 60_000, null);
      return { status: "mfa", challenge: id, methods: ["totp", "recovery"] };
    }
    return { status: "ok", userId: u.id };
  }

  const listSessions = (userId: string) => (db.prepare("SELECT id,created,last_seen AS lastSeen,ua,method FROM sessions WHERE user_id=? ORDER BY created DESC").all(userId) as any[]);
  const revokeSession = (userId: string, sessionId: string) => { run("DELETE FROM sessions WHERE user_id=? AND id=?", userId, sessionId); };
  const revokeAll = (userId: string, exceptSessionId?: string) => { run("DELETE FROM sessions WHERE user_id=? AND (? IS NULL OR id<>?)", userId, exceptSessionId ?? null, exceptSessionId ?? null); };
  const requireRecentAuth = (p: Principal, maxAgeMs = 5 * 60_000) => { if (p.method === "token" || now() - p.authedAt > maxAgeMs) throw new HttpError(403, "Please confirm it is you to do this", "reauth_required"); };
  const logout = (c: Context) => { const s = getCookie(c, "gb_session"); if (s) run("DELETE FROM sessions WHERE token_hash=?", sha256(s)); deleteCookie(c, "gb_session", { path: "/" }); };

  return { now, middleware, startLogin, issueSession, listSessions, revokeSession, revokeAll, requireRecentAuth, markAuthed, logout, reqInfo, ipHash, isLocked, noteFailure, clearFailures };
}
export type Auth = ReturnType<typeof createAuth>;
