import { describe, it, expect } from "vitest";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import type { Shooter, ShotRequest } from "../src/screenshots.ts";

async function boot(shooter: Shooter) {
  const dataDir = mkdtempSync(join(tmpdir(), "gb-thumb-")); const db = openDb(":memory:");
  const app = createApp({ db, kek: randomBytes(32), dataDir, shooter, thumbDelayMs: 0, thumbBackfill: false, autoDeployTickMs: 0, digestTickMs: 0 }); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  const csrf = await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" }); void csrf;
  return { api, dataDir, db };
}
const tick = () => new Promise((r) => setTimeout(r, 250));
const png = () => sharp({ create: { width: 1280, height: 800, channels: 3, background: "#fff" } }).png().toBuffer();
const mk = (ok = true) => { const seen: ShotRequest[] = []; let fail = false; const s: Shooter = { available: async () => ({ ok }), shoot: async (r) => { seen.push(r); if (fail) throw new Error("boom"); return new Uint8Array(await png()); } }; return { s, seen, setFail: (v: boolean) => { fail = v; } }; };
const create = async (api: any, name: string) => await (await api("POST", "/api/themes", { name, template: "starter" })).json() as any;
const list = async (api: any) => await (await api("GET", "/api/themes")).json() as any[];

describe("theme thumbnails", () => {
  it("draws the home page once after changes stop, stores a small PNG, and serves it with long caching", async () => {
    const m = mk(); const { api, dataDir } = await boot(m.s); const t = await create(api, "One");
    await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "One b" }] }); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "One c" }] });
    await tick();
    expect(m.seen.length).toBeGreaterThan(0); expect(m.seen[0]).toMatchObject({ device: "desktop", scale: 1, dark: false, full: false }); expect(m.seen[0].html).toContain("gb-hero-title");
    expect(existsSync(join(dataDir, "thumbs", `${t.id}.png`))).toBe(true);
    const cur = (await list(api)).find((x) => x.id === t.id); expect(cur.thumb).toBe(true);
    const r = await api("GET", `/api/themes/${t.id}/thumb.png?v=${cur.updated}`); expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("image/png"); expect(r.headers.get("cache-control")).toMatch(/immutable/);
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); expect(meta.width).toBe(640);
  });
  it("marks a thumbnail stale after a change, serves the old one without long caching, then replaces it", async () => {
    const m = mk(); const { api } = await boot(m.s); const t = await create(api, "Two"); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two b" }] }); await tick();
    m.setFail(true); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two c" }] }); await tick();
    const r = await api("GET", `/api/themes/${t.id}/thumb.png`); expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect((await list(api)).find((x) => x.id === t.id).thumb).toBe(true); // an old picture still beats a live render
    m.setFail(false); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two d" }] }); await tick();
    expect((await api("GET", `/api/themes/${t.id}/thumb.png`)).headers.get("cache-control")).toMatch(/immutable/);
  });
  it("falls back to no thumbnail (the live preview) when the browser is missing or drawing fails", async () => {
    const none = mk(false); const a = await boot(none.s); const t = await create(a.api, "Three"); await a.api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Three b" }] }); await tick();
    expect(none.seen.length).toBe(0); expect((await list(a.api)).find((x) => x.id === t.id).thumb).toBe(false); expect((await a.api("GET", `/api/themes/${t.id}/thumb.png`)).status).toBe(404);
    const bad = mk(); bad.setFail(true); const b = await boot(bad.s); const u = await create(b.api, "Four"); await b.api("POST", `/api/themes/${u.id}/commands`, { commands: [{ op: "rename", name: "Four b" }] }); await tick();
    expect((await list(b.api)).find((x) => x.id === u.id).thumb).toBe(false); expect((await b.api("GET", "/api/themes")).status).toBe(200);
  });
  it("draws missing thumbnails when the dashboard lists themes, and removes the file and row with the theme", async () => {
    const m = mk(); const { api, dataDir, db } = await boot(m.s); const t = await create(api, "Five"); await list(api); await tick(); await tick();
    expect(existsSync(join(dataDir, "thumbs", `${t.id}.png`))).toBe(true); expect(db.prepare("SELECT 1 FROM theme_thumbs WHERE theme_id=?").get(t.id)).toBeTruthy();
    expect((await api("DELETE", `/api/themes/${t.id}`)).status).toBe(200);
    expect(existsSync(join(dataDir, "thumbs", `${t.id}.png`))).toBe(false); expect(db.prepare("SELECT 1 FROM theme_thumbs WHERE theme_id=?").get(t.id)).toBeUndefined();
  });
});
