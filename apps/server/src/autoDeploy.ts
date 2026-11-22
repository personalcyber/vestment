import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Files, Theme } from "@ghost-editor/core";

/** Scheduled deploys: the per-theme schedule row and the decision logic. Every side effect (building, uploading, auditing) is injected, so this file never touches Ghost. */
export const AUTO_INTERVALS = [1, 6, 12, 24, 168] as const;
export type AutoMode = "pinned" | "current";
export type AutoStatus = "done" | "unchanged" | "skipped" | "failed" | "paused";
export interface AutoRow { themeId: string; enabled: boolean; everyHours: number; mode: AutoMode; lastRun: number | null; lastHash: string | null; pinVersion: string | null; lastStatus: AutoStatus | null; lastNote: string | null; fails: number; nextDue: number | null }
export interface AutoDeps {
  /** True while a deploy of this theme is in flight (checked before any work is done). */
  busy?(): boolean;
  /** The theme document to deploy: the version pinned by the last successful manual deploy to the linked site (pinned; null when there is none) or the working copy (current). */
  source(mode: AutoMode): Theme | null;
  /** Build with a fresh calendar fetch. `warnings` are problems reading feeds. */
  prepare(doc: Theme): Promise<{ hash: string; warnings: string[] }>;
  /** Runs the deploy pipeline. It records the new hash itself (`recordHash`). */
  deploy(doc: Theme): Promise<{ result: "done" } | { result: "other-live-theme"; liveTheme: string } | { result: "busy" } | { result: "no-site" } | { result: "failed"; error: string }>;
  audit(action: string, detail: Record<string, unknown>): void;
}

const HOUR = 3600_000, MAX_FAILS = 3;

export function hashFiles(files: Files): string {
  const h = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const v = files.get(path)!; const b = typeof v === "string" ? Buffer.from(v, "utf8") : Buffer.from(v);
    h.update(`${path}\0${b.length}\0`); h.update(b);
  }
  return h.digest("hex");
}

const view = (r: Record<string, any>): AutoRow => ({ themeId: r.theme_id, enabled: !!r.enabled, everyHours: r.every_hours, mode: r.mode, lastRun: r.last_run ?? null, lastHash: r.last_hash ?? null, pinVersion: r.pin_version ?? null, lastStatus: r.last_status ?? null, lastNote: r.last_note ?? null, fails: r.fails, nextDue: r.next_due ?? null });
const row = (db: DatabaseSync, id: string) => db.prepare("SELECT * FROM auto_deploys WHERE theme_id=?").get(id) as Record<string, any> | undefined;

export function getAuto(db: DatabaseSync, themeId: string): AutoRow {
  const r = row(db, themeId);
  return r ? view(r) : { themeId, enabled: false, everyHours: 24, mode: "pinned", lastRun: null, lastHash: null, pinVersion: null, lastStatus: null, lastNote: null, fails: 0, nextDue: null };
}

export function putAuto(db: DatabaseSync, themeId: string, patch: Partial<{ enabled: boolean; everyHours: number; mode: AutoMode }>, now: number): AutoRow {
  if (patch.everyHours !== undefined && !(AUTO_INTERVALS as readonly number[]).includes(patch.everyHours)) throw new Error("Choose 1, 6, 12, 24 or 168 hours");
  if (patch.mode !== undefined && patch.mode !== "pinned" && patch.mode !== "current") throw new Error("Mode must be pinned or current");
  const cur = getAuto(db, themeId); const next = { ...cur, ...patch };
  const reschedule = (patch.enabled === true && !cur.enabled) || (patch.everyHours !== undefined && patch.everyHours !== cur.everyHours);
  const nextDue = next.enabled ? (reschedule || cur.nextDue === null ? now + next.everyHours * HOUR : cur.nextDue) : cur.nextDue;
  const fails = patch.enabled === true && !cur.enabled ? 0 : cur.fails;
  db.prepare("INSERT INTO auto_deploys(theme_id,enabled,every_hours,mode,fails,next_due) VALUES(?,?,?,?,?,?) ON CONFLICT(theme_id) DO UPDATE SET enabled=excluded.enabled, every_hours=excluded.every_hours, mode=excluded.mode, fails=excluded.fails, next_due=excluded.next_due")
    .run(themeId, next.enabled ? 1 : 0, next.everyHours, next.mode, fails, nextDue);
  return getAuto(db, themeId);
}

/** Remember what is live. A manual deploy also passes the saved version it deployed, which becomes the pin. */
export function recordHash(db: DatabaseSync, themeId: string, hash: string, pinVersion?: string): void {
  db.prepare("INSERT INTO auto_deploys(theme_id,last_hash,pin_version) VALUES(?,?,?) ON CONFLICT(theme_id) DO UPDATE SET last_hash=excluded.last_hash, pin_version=COALESCE(excluded.pin_version, auto_deploys.pin_version)").run(themeId, hash, pinVersion ?? null);
}

export function dueThemeIds(db: DatabaseSync, now: number): string[] {
  return (db.prepare("SELECT theme_id FROM auto_deploys WHERE enabled=1 AND next_due IS NOT NULL AND next_due<=? ORDER BY next_due").all(now) as { theme_id: string }[]).map((r) => r.theme_id);
}

export async function runAuto(db: DatabaseSync, themeId: string, deps: AutoDeps, now: number): Promise<AutoRow> {
  if (!row(db, themeId)) putAuto(db, themeId, {}, now);
  const cur = getAuto(db, themeId);
  // Write only this run's own columns, against the row as it is now: the user may have switched the schedule off or changed the interval while it ran.
  const finish = (status: AutoStatus, note: string | null, o: { fails?: "add" | "reset"; pause?: boolean } = {}) => {
    const live = getAuto(db, themeId);
    const fails = o.fails === "add" ? live.fails + 1 : o.fails === "reset" ? 0 : live.fails;
    const pause = o.pause === true || (o.fails === "add" && fails >= MAX_FAILS);
    const shown: AutoStatus = pause ? "paused" : status;
    const text = pause && status === "failed" ? `Paused after ${fails} failed runs. Last error: ${note}` : note;
    db.prepare("UPDATE auto_deploys SET last_run=?, last_status=?, last_note=?, fails=?, next_due=?" + (pause ? ", enabled=0" : "") + " WHERE theme_id=?")
      .run(now, shown, text, fails, live.enabled ? now + live.everyHours * HOUR : live.nextDue, themeId);
    deps.audit(shown, { themeId, note: text });
    return getAuto(db, themeId);
  };
  if (deps.busy?.()) return finish("skipped", "Another deploy of this theme was running");
  let doc: Theme | null;
  try { doc = deps.source(cur.mode); } catch (e) { return finish("skipped", `Could not read the theme: ${(e as Error).message}`); }
  if (!doc) return finish("skipped", cur.mode === "pinned" ? "Nothing to refresh yet: deploy this theme to its site by hand once, or choose “Publish my latest edits too”" : "The theme has no saved document to deploy");
  let prep: { hash: string; warnings: string[] };
  try { prep = await deps.prepare(doc); } catch (e) { return finish("failed", (e as Error).message, { fails: "add" }); }
  if (prep.warnings.length) return finish("skipped", `Kept the live page as it is. ${prep.warnings.join(" ")}`);
  // A manual deploy may have finished while this was building; the document in hand is then old.
  if (getAuto(db, themeId).lastHash !== cur.lastHash) return finish("skipped", "A deploy finished while this run was preparing, so it was left for the next check");
  if (cur.lastHash && prep.hash === cur.lastHash) return finish("unchanged", "Nothing changed since the last deploy", { fails: "reset" });
  const out = await deps.deploy(doc);
  switch (out.result) {
    case "done": return finish("done", "Deployed", { fails: "reset" });
    case "busy": return finish("skipped", "Another deploy of this theme was running");
    case "no-site": return finish("skipped", "The theme is not linked to a site");
    case "other-live-theme": return finish("skipped", `Another theme (“${out.liveTheme}”) is live on the site, so nothing was replaced`);
    case "failed": return finish("failed", out.error, { fails: "add" });
  }
}
