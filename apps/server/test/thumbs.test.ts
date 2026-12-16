import { describe, it, expect } from "vitest";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import type { Shooter, ShotRequest } from "../src/screenshots.ts";
import { THUMB_CSS } from "../src/thumbs.ts";

async function boot(shooter: Shooter) {
  const dataDir = mkdtempSync(join(tmpdir(), "gb-thumb-")); const db = openDb(":memory:");
  const app = createApp({ db, kek: randomBytes(32), dataDir, shooter, thumbDelayMs: 0, thumbBackfill: false, autoDeployTickMs: 0, digestTickMs: 0 }); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; const rawBody = body instanceof Uint8Array; if (body !== undefined) h["content-type"] = rawBody ? "image/png" : "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : rawBody ? (body as Uint8Array as unknown as BodyInit) : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  const csrf = await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" }); void csrf;
  return { api, dataDir, db };
}
const tick = () => new Promise((r) => setTimeout(r, 250));
const png = () => sharp({ create: { width: 1280, height: 800, channels: 3, background: "#fff" } }).png().toBuffer();
const mk = (ok = true) => { const seen: ShotRequest[] = []; let fail = false; const s: Shooter = { available: async () => ({ ok }), shoot: async (r) => { seen.push(r); if (fail) throw new Error("boom"); return new Uint8Array(await png()); } }; return { s, seen, setFail: (v: boolean) => { fail = v; } }; };
/** PUT a raw body through the same signed-in session the other helpers use. */
const rawPutVia = (api: any, id: string, v: number, body: Uint8Array, source = "") => api("PUT", `/api/themes/${id}/thumb.png?v=${v}${source ? `&source=${source}` : ""}`, body);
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
    const r = await api("GET", `/api/themes/${t.id}/thumb.png?v=${cur.thumbV}`); expect(r.status).toBe(200); expect(r.headers.get("content-type")).toBe("image/png"); expect(r.headers.get("cache-control")).toMatch(/immutable/); expect(r.headers.get("x-thumb-source")).toBe("server");
    expect((await api("GET", `/api/themes/${t.id}/thumb.png?v=1`)).headers.get("cache-control")).toBe("private, no-store"); // asked for under another stamp: never kept for good
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); expect(meta.width).toBe(640);
  });
  it("marks a thumbnail stale after a change, serves the old one without long caching, then replaces it", async () => {
    const m = mk(); const { api } = await boot(m.s); const t = await create(api, "Two"); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two b" }] }); await tick();
    m.setFail(true); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two c" }] }); await tick();
    const r = await api("GET", `/api/themes/${t.id}/thumb.png`); expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect((await list(api)).find((x) => x.id === t.id).thumbFresh).toBe(false);
    expect((await list(api)).find((x) => x.id === t.id).thumb).toBe(true); // an old picture still beats a live render
    m.setFail(false); await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Two d" }] }); await tick();
    const cur = (await list(api)).find((x) => x.id === t.id); expect(cur.thumbFresh).toBe(true);
    expect((await api("GET", `/api/themes/${t.id}/thumb.png?v=${cur.thumbV}`)).headers.get("cache-control")).toMatch(/immutable/);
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
  it("accepts a picture drawn by the editor for the current version only, and re-encodes it small", async () => {
    const none = mk(false); const { api, dataDir } = await boot(none.s); const t = await create(api, "Six"); const cur = () => list(api).then((l) => l.find((x) => x.id === t.id));
    const big = new Uint8Array(await png()); const before = await cur(); expect(before.thumb).toBe(false); expect(before.thumbFresh).toBe(false);
    expect((await rawPutVia(api, t.id, before.updated, new Uint8Array([1, 2, 3]))).status).toBe(400); // not an image
    expect((await rawPutVia(api, t.id, before.updated, new Uint8Array(700_000))).status).toBe(413);
    const first = await rawPutVia(api, t.id, before.updated, big, "editor"); expect(first.status).toBe(200); expect(((await first.json()) as any).kept).toBe(false);
    const after = await cur(); expect(after.thumb).toBe(true); expect(after.thumbFresh).toBe(true);
    expect(((await (await api("GET", `/api/themes/${t.id}`)).json()) as any).thumbFresh).toBe(true); // the editor reads this to know whether to draw on open
    const got = await api("GET", `/api/themes/${t.id}/thumb.png?v=${after.thumbV}`); expect(got.headers.get("x-thumb-source")).toBe("editor");
    const second = await rawPutVia(api, t.id, before.updated, big, "dashboard"); expect(second.status).toBe(200); expect(((await second.json()) as any).kept).toBe(true); // the first picture for a version stays
    const again = await cur(); expect(again.thumbV).toBe(after.thumbV); expect((await api("GET", `/api/themes/${t.id}/thumb.png?v=${again.thumbV}`)).headers.get("x-thumb-source")).toBe("editor");
    expect((await sharp(join(dataDir, "thumbs", `${t.id}.png`)).metadata()).width).toBe(640);
    expect((await rawPutVia(api, t.id, before.updated - 1, big)).status).toBe(409); // another version
    await api("POST", `/api/themes/${t.id}/commands`, { commands: [{ op: "rename", name: "Six b" }] }); const old = await cur(); expect(old.thumbFresh).toBe(false); // the theme changed: the picture is old
    expect((await rawPutVia(api, t.id, old.updated, big, "dashboard")).status).toBe(200); const nu = await cur(); expect(nu.thumbFresh).toBe(true); expect(nu.thumbV).toBeGreaterThan(after.thumbV); // a new version gets a new picture and a new address
  });
  it("the thumbnail version of the home page runs no scripts but shows the header at once", async () => {
    const { api } = await boot(mk(false).s); const t = await create(api, "Seven");
    const thumb = await (await api("GET", `/api/themes/${t.id}/preview/home?thumb=1`)).text(); const live = await (await api("GET", `/api/themes/${t.id}/preview/home`)).text();
    expect(thumb).not.toMatch(/<script src=/); expect(thumb).toContain(THUMB_CSS);
    expect(live).not.toContain(THUMB_CSS); // the editor's own preview keeps the theme's behaviour
  });
});
