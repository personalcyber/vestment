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
  return Number(info.lastInsertRowid);
}
