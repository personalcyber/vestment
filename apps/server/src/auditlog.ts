import { createHash } from "node:crypto";

/** One link of the audit chain: hash of the previous row's hash plus this row's fixed-order fields. */
export interface ChainRow { ts: number; actor: string; actor_user_id: string | null; action: string; detail: string | null; site_id: string | null; theme_id: string | null; outcome: string }
export function chainHash(prev: string, r: ChainRow): string {
  return createHash("sha256").update(JSON.stringify([prev, r.ts, r.actor, r.actor_user_id, r.action, r.detail, r.site_id, r.theme_id, r.outcome])).digest("hex");
}
