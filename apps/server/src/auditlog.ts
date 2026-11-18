import { createHash } from "node:crypto";

/** One link of the audit chain: hash of the previous row's hash plus this row's fixed-order fields. */
export interface ChainRow { ts: number; actor: string; actor_user_id: string | null; action: string; detail: string | null; site_id: string | null; theme_id: string | null; outcome: string }
export function chainHash(prev: string, r: ChainRow): string {
  return createHash("sha256").update(JSON.stringify([prev, r.ts, r.actor, r.actor_user_id, r.action, r.detail, r.site_id, r.theme_id, r.outcome])).digest("hex");
}

import type { DatabaseSync } from "node:sqlite";

export interface NewAuditRow { ts: number; actor: string; actorUserId?: string | null; action: string; detail?: unknown; siteId?: string | null; themeId?: string | null; outcome?: "ok" | "denied" | "failed"; ipHash?: string | null; ua?: string | null }
/** Append one chained row. `detail` is stored as JSON; callers must never put secrets in it. */
export function appendAudit(db: DatabaseSync, r: NewAuditRow): number {
  const prev = (db.prepare("SELECT hash FROM audit WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1").get() as { hash: string } | undefined)?.hash ?? "";
  const detail = r.detail == null ? null : JSON.stringify(r.detail); const outcome = r.outcome ?? "ok";
  const row: ChainRow = { ts: r.ts, actor: r.actor, actor_user_id: r.actorUserId ?? null, action: r.action, detail, site_id: r.siteId ?? null, theme_id: r.themeId ?? null, outcome };
  const info = db.prepare("INSERT INTO audit(ts,actor,actor_user_id,action,detail,site_id,theme_id,outcome,ip_hash,ua,prev_hash,hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(row.ts, row.actor, row.actor_user_id, row.action, row.detail, row.site_id, row.theme_id, outcome, r.ipHash ?? null, r.ua ?? null, prev, chainHash(prev, row));
  setAuditHead(db, chainHash(prev, row));
  return Number(info.lastInsertRowid);
}
/** The newest hash is also kept in `kv`, so removing the newest rows (which leaves the chain itself consistent) is noticed too. */
export const setAuditHead = (db: DatabaseSync, hash: string) => { db.prepare("INSERT INTO kv(key,value) VALUES('audit_head',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(hash); };

// ---- reading, verifying, exporting and trimming the log ----
export interface AuditItem { id: number; ts: number; actor: string; userId: string | null; action: string; detail: unknown; siteId: string | null; themeId: string | null; outcome: string; ipHash?: string | null; ua?: string | null }
export interface AuditFilter { siteId?: string; userId?: string; action?: string; from?: number; to?: number; outcome?: string; before?: number; limit?: number }
/** Whose rows a reader may see: everything, the rows of some sites, or their own. */
export type AuditScope = { kind: "all" } | { kind: "sites"; ids: string[] } | { kind: "user"; userId: string };

const MAX_DETAIL = 4000;
export function createAuditLog(deps: { db: DatabaseSync; now?: () => number; stdout?: boolean }) {
  const { db } = deps; const now = deps.now ?? Date.now;
  const view = (r: any, full: boolean): AuditItem => ({ id: r.id, ts: r.ts, actor: r.actor, userId: r.actor_user_id, action: r.action, detail: r.detail ? (() => { try { return JSON.parse(r.detail); } catch { return null; } })() : null, siteId: r.site_id, themeId: r.theme_id, outcome: r.outcome ?? "ok", ...(full ? { ipHash: r.ip_hash, ua: r.ua } : {}) });

  function append(r: Omit<NewAuditRow, "ts"> & { ts?: number }): number {
    let detail = r.detail; if (detail != null && JSON.stringify(detail).length > MAX_DETAIL) detail = { truncated: true };
    const row = { ...r, ts: r.ts ?? now(), detail, ua: r.ua ? r.ua.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 200) : null };
    const id = appendAudit(db, row);
    if (deps.stdout) console.log(JSON.stringify({ audit: true, id, ts: row.ts, actor: row.actor, userId: row.actorUserId ?? null, action: row.action, siteId: row.siteId ?? null, themeId: row.themeId ?? null, outcome: row.outcome ?? "ok", detail: row.detail ?? null }));
    return id;
  }

  function query(scope: AuditScope, f: AuditFilter = {}): { items: AuditItem[]; next: number | null } {
    const where: string[] = []; const args: any[] = [];
    if (scope.kind === "user") { where.push("actor_user_id=?"); args.push(scope.userId); }
    if (scope.kind === "sites") { if (!scope.ids.length) return { items: [], next: null }; where.push(`site_id IN (${scope.ids.map(() => "?").join(",")})`); args.push(...scope.ids); }
    if (f.siteId) { where.push("site_id=?"); args.push(f.siteId); } if (f.userId) { where.push("actor_user_id=?"); args.push(f.userId); }
    if (f.action) { where.push("action LIKE ? ESCAPE '\\'"); args.push(f.action.replace(/[%_\\]/g, "\\$&") + "%"); }
    if (f.from !== undefined) { where.push("ts>=?"); args.push(f.from); } if (f.to !== undefined) { where.push("ts<=?"); args.push(f.to); }
    if (f.outcome) { where.push("outcome=?"); args.push(f.outcome); } if (f.before !== undefined) { where.push("id<?"); args.push(f.before); }
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
    const rows = db.prepare(`SELECT * FROM audit ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT ?`).all(...args, limit + 1) as any[];
    const more = rows.length > limit; const items = rows.slice(0, limit).map((r) => view(r, scope.kind === "all"));
    return { items, next: more ? items[items.length - 1].id : null };
  }

  /** Recompute the chain from the oldest remaining row. `brokenAt` is the first row whose content or link does not match. */
  function verify(): { ok: boolean; checked: number; brokenAt?: number } {
    let prev = (db.prepare("SELECT value FROM kv WHERE key='audit_anchor'").get() as { value: string } | undefined)?.value ?? ""; let checked = 0;
    for (const r of db.prepare("SELECT * FROM audit ORDER BY id").iterate() as Iterable<any>) {
      checked++; if (r.prev_hash !== prev || r.hash !== chainHash(prev, { ts: r.ts, actor: r.actor, actor_user_id: r.actor_user_id, action: r.action, detail: r.detail, site_id: r.site_id, theme_id: r.theme_id, outcome: r.outcome ?? "ok" })) return { ok: false, checked, brokenAt: r.id };
      prev = r.hash;
    }
    const head = (db.prepare("SELECT value FROM kv WHERE key='audit_head'").get() as { value: string } | undefined)?.value;
    if (head !== undefined && head !== prev) return { ok: false, checked, brokenAt: ((db.prepare("SELECT MAX(id) AS m FROM audit").get() as { m: number | null }).m ?? 0) + 1 };
    return { ok: true, checked };
  }

  const csvCell = (v: unknown) => { let s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // a spreadsheet must not run a cell as a formula
  function exportAll(scope: AuditScope, f: AuditFilter, format: "csv" | "json"): string {
    const items: AuditItem[] = []; let before = f.before; for (let i = 0; i < 250; i++) { const r = query(scope, { ...f, before, limit: 200 }); items.push(...r.items); if (r.next === null) break; before = r.next; }
    if (format === "json") return JSON.stringify(items, null, 1);
    const head = ["id", "time", "actor", "user_id", "action", "outcome", "site_id", "theme_id", "detail"];
    return [head.join(","), ...items.map((i) => [i.id, new Date(i.ts).toISOString(), i.actor, i.userId, i.action, i.outcome, i.siteId, i.themeId, i.detail].map(csvCell).join(","))].join("\n") + "\n";
  }

  /** Delete rows older than N days (0 = keep everything), keeping the chain checkable by remembering the last removed hash. */
  function purge(olderThanDays: number): number {
    if (olderThanDays <= 0) return 0; const cutoff = now() - olderThanDays * 86_400_000;
    const last = db.prepare("SELECT id, hash FROM audit WHERE ts<? ORDER BY id DESC LIMIT 1").get(cutoff) as { id: number; hash: string } | undefined; if (!last) return 0;
    const r = db.prepare("DELETE FROM audit WHERE id<=?").run(last.id);
    db.prepare("INSERT INTO kv(key,value) VALUES('audit_anchor',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(last.hash); return Number(r.changes);
  }
  return { append, query, verify, export: exportAll, purge };
}
export type AuditLog = ReturnType<typeof createAuditLog>;
