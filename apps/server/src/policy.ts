import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import type { Policy } from "./auth.ts";

/** The settings an owner or admin can change under Admin → Security. Stored as one JSON value in `kv`. */
export const SecurityPolicy = z.object({
  requireMfa: z.enum(["none", "admins", "everyone"]).default("none"),
  allowPassword: z.boolean().default(true),
  sessionIdleMinutes: z.number().int().min(5).max(43_200).default(720),
  sessionAbsoluteDays: z.number().int().min(1).max(90).default(7),
  lockoutThreshold: z.number().int().min(3).max(20).default(5),
  lockoutMinutes: z.number().int().min(1).max(1440).default(15),
  auditRetentionDays: z.number().int().min(0).max(3650).default(365),
});
export type SecurityPolicy = z.infer<typeof SecurityPolicy>;

export const readSecurityPolicy = (db: DatabaseSync): SecurityPolicy => {
  const row = db.prepare("SELECT value FROM kv WHERE key='security_policy'").get() as { value: string } | undefined;
  let stored: unknown = {}; try { stored = row ? JSON.parse(row.value) : {}; } catch { /* use defaults */ }
  return SecurityPolicy.parse(stored);
};
export const writeSecurityPolicy = (db: DatabaseSync, p: SecurityPolicy) => { db.prepare("INSERT INTO kv(key,value) VALUES('security_policy',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(p)); };
export const toAuthPolicy = (p: SecurityPolicy): Policy => ({ sessionIdleMs: p.sessionIdleMinutes * 60_000, sessionAbsoluteMs: p.sessionAbsoluteDays * 86_400_000, lockoutThreshold: p.lockoutThreshold, lockoutMs: p.lockoutMinutes * 60_000, requireMfa: p.requireMfa, allowPassword: p.allowPassword });

/** Does a user have a second way to prove themselves (an authenticator app or a passkey)? */
export const hasFactor = (db: DatabaseSync, userId: string): boolean => !!(db.prepare("SELECT 1 FROM users WHERE id=? AND totp_secret_enc IS NOT NULL").get(userId) || db.prepare("SELECT 1 FROM passkeys WHERE user_id=? LIMIT 1").get(userId));
/** Refuse settings that would lock people out. Returns the reason, or null when the change is safe. */
export function policyProblem(db: DatabaseSync, next: SecurityPolicy): string | null {
  const active = db.prepare("SELECT id, role FROM users WHERE status='active'").all() as { id: string; role: string }[];
  if (next.requireMfa !== "none" && !active.some((u) => u.role === "owner" && hasFactor(db, u.id))) return "Set up an authenticator app or a passkey for an owner account first, so you cannot lock yourself out.";
  if (!next.allowPassword) {
    const without = active.filter((u) => !db.prepare("SELECT 1 FROM passkeys WHERE user_id=? LIMIT 1").get(u.id));
    if (without.length) return `Passwords can only be switched off when everyone has a passkey. Still without one: ${without.map((u) => (db.prepare("SELECT username FROM users WHERE id=?").get(u.id) as any).username).join(", ")}.`;
  }
  return null;
}
