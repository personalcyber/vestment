import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { imageInfo } from "@ghost-editor/core";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { playwrightShooter, ShotError, type Shooter, type ShotRequest } from "../src/screenshots.ts";

async function boot(shooter: Shooter) {
  const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-shot-")), shooter }); let cookie = "";
  const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const theme = await (await api("POST", "/api/themes", { name: "Shots", template: "starter" })).json() as any;
  return { api, theme };
}
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0x90, 0x77, 0x53, 0xde]);

describe("screenshot endpoint (with a stand-in browser)", () => {
  it("passes the page, device, scale and theme files to the browser, and returns the PNG as a download", async () => {
    const seen: ShotRequest[] = []; const shooter: Shooter = { available: async () => ({ ok: true }), shoot: async (r) => { seen.push(r); return PNG; } };
    const { api, theme } = await boot(shooter);
    const r = await api("POST", `/api/themes/${theme.id}/screenshot`, { page: "home", device: "phone", scale: 2, dark: true }); expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png"); expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="[a-z0-9-]+-home-phone@2x\.png"/); expect(new Uint8Array(await r.arrayBuffer()).slice(0, 4)).toEqual(PNG.slice(0, 4));
    expect(seen[0]).toMatchObject({ device: "phone", scale: 2, dark: true, full: true }); expect(seen[0].html).toContain("gb-hero-title"); expect(seen[0].base).toBe(`/api/themes/${theme.id}/preview-assets/`);
    expect(seen[0].assets.has("css/screen.css") && seen[0].assets.has("js/main.js")).toBe(true); expect(seen[0].assets.get("css/screen.css")!.type).toBe("text/css");
    expect((await api("POST", `/api/themes/${theme.id}/screenshot`, {})).status).toBe(200); expect(seen[1]).toMatchObject({ device: "phone", scale: 2 }); // sensible defaults
  });
  it("validates the request and maps browser problems to clear errors", async () => {
    let mode: "ok" | "none" | "crash" = "ok"; const shooter: Shooter = { available: async () => ({ ok: false, reason: "no chromium" }), shoot: async () => { if (mode === "none") throw new ShotError("Screenshots need Playwright", 501); if (mode === "crash") throw new Error("boom"); return PNG; } };
    const { api, theme } = await boot(shooter);
    for (const bad of [{ scale: 3 }, { device: "watch" }, { page: "x".repeat(80) }]) expect((await api("POST", `/api/themes/${theme.id}/screenshot`, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await api("POST", `/api/themes/${theme.id}/screenshot`, { page: "nope" })).status).toBe(404); expect((await api("POST", `/api/themes/${theme.id}/screenshot`, { page: "custom-missing" })).status).toBe(404); expect((await api("POST", "/api/themes/nope/screenshot", {})).status).toBe(404);
    expect((await api("GET", "/api/capabilities")).status).toBe(200); expect(((await (await api("GET", "/api/capabilities")).json()) as any).screenshots).toEqual({ ok: false, reason: "no chromium" });
    mode = "none"; const r = await api("POST", `/api/themes/${theme.id}/screenshot`, {}); expect(r.status).toBe(501); expect(((await r.json()) as any).error).toMatch(/Playwright/); mode = "crash"; expect((await api("POST", `/api/themes/${theme.id}/screenshot`, {})).status).toBe(500);
  });
  it("without Playwright installed the feature reports itself unavailable instead of failing", async () => {
    const s = playwrightShooter(async () => { throw new Error("Cannot find package"); }); expect(await s.available()).toMatchObject({ ok: false, reason: expect.stringMatching(/Playwright isn't installed/) });
    await expect(s.shoot({ html: "", assets: new Map(), base: "/", device: "phone", scale: 1, dark: false, full: false })).rejects.toMatchObject({ status: 501 });
  });
});

// The real thing, when a browser is available here (the author's machine had one in /opt; elsewhere this is skipped).
const PW = ["/opt/node-tools/node_modules/playwright/index.mjs", "/opt/node-tools/node_modules/playwright/index.js"].find(existsSync);
describe.skipIf(!PW)("screenshots with a real browser", () => {
  let hits: string[] = []; let spy: Server; let spyUrl = "";
  beforeAll(async () => { spy = createServer((req, res) => { hits.push(req.url ?? ""); res.end("x"); }); await new Promise<void>((r) => spy.listen(0, "127.0.0.1", r)); spyUrl = `http://127.0.0.1:${(spy.address() as any).port}`; });
  afterAll(() => spy.close());
  const shooter = () => playwrightShooter(async () => (await import(pathToFileURL(PW!).href)).default ?? (await import(pathToFileURL(PW!).href)), { ...process.env, GHOSTBUILDER_CHROMIUM_NOSANDBOX: "1" });
  it("renders a phone page at 2× with the right size, a taller full page, and a different picture in dark mode", async () => {
    const { api, theme } = await boot(shooter()); await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "updateDesign", patch: { darkMode: "auto" } }] });
    const shot = async (o: object) => new Uint8Array(await (await api("POST", `/api/themes/${theme.id}/screenshot`, { page: "home", ...o })).arrayBuffer());
    const phone = await shot({ device: "phone", scale: 2 }); const info = imageInfo(phone)!; expect(info.kind).toBe("png"); expect(info.width).toBe(780); expect(info.height).toBeGreaterThan(844 * 2); // full page is taller than one screen
    const one = imageInfo(await shot({ device: "phone", scale: 1, full: false }))!; expect([one.width, one.height]).toEqual([390, 844]);
    const dark = await shot({ device: "phone", scale: 1, dark: true, full: false }); const light = await shot({ device: "phone", scale: 1, dark: false, full: false }); expect(Buffer.from(dark).equals(Buffer.from(light))).toBe(false);
    expect(imageInfo(await shot({ device: "desktop", scale: 1, full: false }))!.width).toBe(1280);
  }, 120_000);
  it("never lets the page reach any other address: code injection, images and scripts that call out are blocked", async () => {
    const { api, theme } = await boot(shooter()); hits = [];
    await api("POST", `/api/themes/${theme.id}/commands`, { commands: [{ op: "updateDesign", patch: { headCode: `<script>fetch("${spyUrl}/fetch");new Image().src="${spyUrl}/img";</script><link rel="stylesheet" href="${spyUrl}/css">` } }, { op: "addSection", page: "home", type: "image", settings: { image: `${spyUrl}/pic.png`, alt: "x" } }] });
    const r = await api("POST", `/api/themes/${theme.id}/screenshot`, { page: "home", device: "phone", scale: 1, full: false }); expect(r.status).toBe(200); expect(imageInfo(new Uint8Array(await r.arrayBuffer()))!.kind).toBe("png");
    expect(hits).toEqual([]); // nothing left the browser
  }, 120_000);
});
