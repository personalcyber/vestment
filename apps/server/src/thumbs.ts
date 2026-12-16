import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import type { Shooter, ShotRequest } from "./screenshots.ts";

/** Width of a stored dashboard thumbnail; the browser is 1280 wide, so this is a 1:2 reduction. */
export const THUMB_WIDTH = 640;
/** A thumbnail page runs no scripts, and the theme keeps its header invisible until its script has run (with a 3 s fallback): show it, and the nav, at once. */
export const THUMB_CSS = ".gb-header{opacity:1!important;visibility:visible!important;animation:none!important;transition:none!important}.gb-nav>ul{animation:none!important;flex-wrap:wrap!important;overflow:visible!important}";

export interface ThumbDeps {
  db: DatabaseSync; dataDir: string; shooter: Shooter;
  /** The page to draw for a theme (home page, preview build) or undefined when the theme is gone. */
  input: (themeId: string) => Omit<ShotRequest, "device" | "scale" | "dark" | "full"> | undefined;
  /** Debounce in ms after the last change (tests pass 0). */
  delayMs?: number;
}

/**
 * PNG previews of each theme's home page for the dashboard. Derived data: the files live in <dataDir>/thumbs, the table `theme_thumbs`
 * remembers which `themes.updated` value each file was drawn from, and nothing here is part of an export (a new install redraws them).
 * Without Playwright/Chromium nothing is drawn and the dashboard keeps its live iframe.
 */
export function createThumbs({ db, dataDir, shooter, input, delayMs = 5000 }: ThumbDeps) {
  const dir = join(dataDir, "thumbs");
  const file = (id: string) => join(dir, `${id.replace(/[^\w-]/g, "_")}.png`);
  const timers = new Map<string, NodeJS.Timeout>(); const running = new Set<string>(); const again = new Set<string>(); const pending = new Set<string>();
  let capable: boolean | undefined; let failedAt = 0; let drawn = 0;
  const upd = (id: string) => (db.prepare("SELECT updated FROM themes WHERE id=?").get(id) as { updated: number } | undefined)?.updated;
  const row = (id: string) => db.prepare("SELECT updated, created, source FROM theme_thumbs WHERE theme_id=?").get(id) as { updated: number; created: number; source: string | null } | undefined;
  const stored = (id: string) => row(id)?.updated;
  /** Stamp for a stored picture: always newer than the one it replaces, so the picture's address changes with it. */
  const stamp = (id: string) => Math.max(Date.now(), (row(id)?.created ?? 0) + 1);
  const put = (id: string, at: number, source: string) => db.prepare("INSERT INTO theme_thumbs(theme_id,updated,created,source) VALUES(?,?,?,?) ON CONFLICT(theme_id) DO UPDATE SET updated=excluded.updated, created=excluded.created, source=excluded.source").run(id, at, stamp(id), source);
  /** Is the stored image drawn from the theme as it is now? */
  const fresh = (id: string) => { const u = upd(id); return u !== undefined && stored(id) === u && existsSync(file(id)); };
  /** Is there any image to show (a stale one is better than a live render)? */
  const has = (id: string) => stored(id) !== undefined && existsSync(file(id));
  const available = async () => { if (capable === undefined) capable = (await shooter.available().catch(() => ({ ok: false }))).ok; return capable; };

  async function draw(id: string): Promise<boolean> {
    if (running.has(id)) { again.add(id); return false; }
    running.add(id);
    try {
      if (!(await available())) return false;
      const at = upd(id); if (at === undefined || fresh(id)) return false; const inp = input(id); if (!inp) return false;
      const raw = await shooter.shoot({ ...inp, device: "desktop", scale: 1, dark: false, full: false });
      const png = await sharp(Buffer.from(raw)).resize({ width: THUMB_WIDTH }).png({ compressionLevel: 9 }).toBuffer();
      if (upd(id) === undefined) return false; // deleted while drawing
      mkdirSync(dir, { recursive: true }); const tmp = `${file(id)}.tmp`; writeFileSync(tmp, png); renameSync(tmp, file(id));
      put(id, at, "server");
      drawn++; return true;
    } catch { failedAt = Date.now(); return false; }
    finally { running.delete(id); if (again.delete(id)) schedule(id); }
  }
  /** Redraw this theme once changes have stopped for a moment. */
  function schedule(id: string) {
    if (capable === false) return;
    clearTimeout(timers.get(id)); pending.add(id);
    const t = setTimeout(() => { timers.delete(id); void draw(id).finally(() => { pending.delete(id); }); }, delayMs); t.unref(); timers.set(id, t);
  }
  /** Keep a picture the editor drew in the browser (installs without Chromium). Re-encoded, so only a real, small image ever lands on disk. */
  async function store(id: string, bytes: Uint8Array, at: number, source: string): Promise<"ok" | "kept" | "stale" | "invalid"> {
    if (upd(id) !== at) return "stale";
    if (fresh(id)) return "kept"; // the first picture for a version stays: a later one for the same version could only be a duplicate (or a worse one)
    let png: Buffer;
    try { const m = await sharp(Buffer.from(bytes)).metadata(); if (m.format !== "png" || !m.width || !m.height || m.width < 100 || m.width > 1600 || m.height > 1600) return "invalid"; png = await sharp(Buffer.from(bytes)).resize({ width: THUMB_WIDTH, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer(); } catch { return "invalid"; }
    if (upd(id) !== at) return "stale";
    mkdirSync(dir, { recursive: true }); const tmp = `${file(id)}.tmp`; writeFileSync(tmp, png); renameSync(tmp, file(id));
    put(id, at, source);
    return "ok";
  }
  return {
    schedule, draw, fresh, has, file, available, store, info: row,
    /** Draw whatever is missing or stale, one theme at a time, newest first (startup, and when the dashboard lists themes). */
    async backfill() { for (const r of db.prepare("SELECT id FROM themes ORDER BY updated DESC").all() as { id: string }[]) { if (!fresh(r.id)) { if (!(await available())) return; await draw(r.id); } } },
    /** Queue the stale ones without waiting (a dashboard load that finds old images). */
    queueStale() { if (capable === false) return; for (const r of db.prepare("SELECT id FROM themes").all() as { id: string }[]) if (!fresh(r.id) && !timers.has(r.id) && !running.has(r.id) && Date.now() - failedAt > 60_000) schedule(r.id); },
    read: (id: string) => readFileSync(file(id)),
    remove(id: string) { clearTimeout(timers.get(id)); timers.delete(id); try { rmSync(file(id), { force: true }); } catch { /* gone already */ } db.prepare("DELETE FROM theme_thumbs WHERE theme_id=?").run(id); },
    /** Tests: wait until nothing is queued or being drawn. */
    async idle() { for (let i = 0; i < 400 && (timers.size || running.size || pending.size); i++) await new Promise((r) => setTimeout(r, 10)); },
    stats: () => ({ drawn }),
  };
}
export type Thumbs = ReturnType<typeof createThumbs>;
