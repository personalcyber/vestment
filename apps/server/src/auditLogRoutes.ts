import type { Context, Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { readSecurityPolicy } from "./policy.ts";
import type { Auth, Principal } from "./auth.ts";
import type { AuditFilter, createAuditLog } from "./auditlog.ts";

type Deps = {
  app: Hono; db: DatabaseSync; auth: Auth; auditLog: ReturnType<typeof createAuditLog>; principalOf: (c: Context) => Principal;
  audit: (actor: string, action: string, detail?: unknown) => void;
};

/** The audit log: filtered and paged views (everything, one site, the caller's own activity), tamper check, export, and the daily purge of old entries. */
export function mountAuditLogRoutes(d: Deps) {
  const { app, db, auth, auditLog, principalOf, audit } = d;
  // ---------- audit log: filtered, paged, verifiable, exportable ----------
  const auditFilter = (c: Context): AuditFilter => { const n = (k: string) => (c.req.query(k) !== undefined && c.req.query(k) !== "" ? Number(c.req.query(k)) : undefined); return { siteId: c.req.query("site") || undefined, userId: c.req.query("user") || undefined, action: c.req.query("action") || undefined, outcome: c.req.query("outcome") || undefined, from: n("from"), to: n("to"), before: n("before"), limit: n("limit") }; };
  app.get("/api/audit", (c) => c.json(auditLog.query({ kind: "all" }, auditFilter(c))));
  app.get("/api/audit/verify", (c) => c.json(auditLog.verify()));
  app.get("/api/audit/export", (c) => { const p = principalOf(c); auth.requireRecentAuth(p); const fmt = c.req.query("format") === "json" ? "json" : "csv"; const body = auditLog.export({ kind: "all" }, auditFilter(c), fmt); audit(p.username, "audit.exported", { format: fmt });
    return new Response(body, { headers: { "Content-Type": fmt === "json" ? "application/json" : "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="audit.${fmt}"`, "X-Content-Type-Options": "nosniff" } }); });
  app.get("/api/sites/:id/audit-log", (c) => c.json(auditLog.query({ kind: "sites", ids: [c.req.param("id")] }, { ...auditFilter(c), siteId: undefined })));
  app.get("/api/auth/activity", (c) => c.json(auditLog.query({ kind: "user", userId: principalOf(c).userId }, { ...auditFilter(c), userId: undefined, siteId: undefined })));
  const runPurge = () => { try { const days = readSecurityPolicy(db).auditRetentionDays; const n = auditLog.purge(days); if (n) audit("system", "audit.purged", { rows: n, olderThanDays: days }); return n; } catch { return 0; } };
  runPurge(); setInterval(runPurge, 24 * 3600_000).unref();
}
