import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { gzipSync } from "node:zlib";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { buildLabReport, runSpeed } from "../src/speed.ts";
import { playwrightLab, LabError, type LabData, type LabRunner } from "../src/speedLab.ts";

const ADMIN_KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
const lab = (o: Partial<LabData> = {}): LabData => ({ fcp: 1200, lcp: 2000, cls: 0.02, tbt: 100, ttfb: 300, dom: 600, lcpElement: null, shifted: 0, renderBlocking: 1, resources: [], images: [], ...o });

describe("built-in speed test: from measurements to a report", () => {
  it("scores a fast page high and rates each vital by Google's published thresholds", () => {
    const r = buildLabReport("https://x.example", "mobile", lab());
    expect(r).toMatchObject({ engine: "builtin", strategy: "mobile", field: null, fixes: [] }); expect(r.score).toBeGreaterThanOrEqual(90);
    expect(Object.fromEntries(r.metrics.map((m) => [m.id, m.rating]))).toEqual({ lcp: "good", cls: "good", tbt: "good", fcp: "good" });
    expect(r.metrics.find((m) => m.id === "lcp")!.display).toBe("2.0 s");
  });
  it("scores a slow page low and gives plain-words fixes, biggest first, only for what it saw", () => {
    const big = "https://x.example/hero.jpg";
    const r = buildLabReport("https://x.example", "mobile", lab({
      fcp: 4200, lcp: 7000, cls: 0.4, tbt: 1500, ttfb: 1500, dom: 2000, renderBlocking: 9, shifted: 3,
      lcpElement: { tag: "img", url: big, lazy: true },
      resources: [{ url: "https://x.example/app.js", type: "script", bytes: 60_000, status: 200, encoding: "", thirdParty: false }, { url: "https://t.example/a.js", type: "script", bytes: 500_000, status: 200, encoding: "br", thirdParty: true }],
      images: [{ url: big, naturalWidth: 4000, renderedWidth: 400, sized: false, lazy: true, bytes: 900_000 }],
    }));
    expect(r.score).toBeLessThan(30); expect(Object.fromEntries(r.metrics.map((m) => [m.id, m.rating]))).toEqual({ lcp: "poor", cls: "poor", tbt: "poor", fcp: "poor" });
    const ids = r.fixes.map((f) => f.id); expect(ids).toEqual(["modern-image-formats", "server-response-time", "largest-contentful-paint-element", "render-blocking-resources", "uses-responsive-images", "unsized-images"]); // ten things were wrong; the short list keeps six
    const rest = buildLabReport("https://x.example", "mobile", lab({ cls: 0.4, dom: 2000, resources: [{ url: "https://x.example/app.js", type: "script", bytes: 60_000, status: 200, encoding: "", thirdParty: false }, { url: "https://t.example/a.js", type: "script", bytes: 500_000, status: 200, encoding: "br", thirdParty: true }] })).fixes.map((f) => f.id);
    expect(rest).toEqual(["layout-shift-elements", "uses-text-compression", "third-party-summary", "dom-size"]);
    expect(r.fixes.length).toBeLessThanOrEqual(6); expect(r.fixes[0].id).toBe("modern-image-formats"); // the one with a time saving sorts first
  });
  it("refuses to invent a report for a page that never painted", () => {
    expect(() => buildLabReport("https://x.example", "mobile", lab({ fcp: null, lcp: null }))).toThrow(/never painted/);
  });
});

describe("built-in speed test: the route", () => {
  const fake = (run: LabRunner["run"]): LabRunner => ({ available: async () => ({ ok: true }), run });
  async function boot(l: LabRunner, engine?: "google") {
    const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-lab-")), speed: { psiApi: "http://127.0.0.1:1/psi", lab: l, ...(engine ? { engine } : {}) } });
    let cookie = ""; const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
    await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await api("POST", "/api/sites", { name: "Blog", ghostUrl: "https://blog.example", adminKey: ADMIN_KEY })).json() as any;
    return { api, site };
  }
  it("is the default: it measures with the browser, never calls Google, and remembers the result", async () => {
    const seen: string[] = []; const { api, site } = await boot(fake(async (u, s) => { seen.push(`${u} ${s}`); return lab(); }));
    const r = await (await api("POST", `/api/sites/${site.id}/speed?strategy=desktop`)).json() as any;
    expect(seen).toEqual(["https://blog.example desktop"]); expect(r).toMatchObject({ engine: "builtin", strategy: "desktop" });
    expect(((await (await api("GET", `/api/sites/${site.id}/speed`)).json()) as any).desktop.engine).toBe("builtin");
    expect(((await (await api("GET", "/api/capabilities")).json()) as any).speedEngine).toBe("builtin");
    const t = await (await api("POST", "/api/v1/tools/run_speed_test", { siteId: site.id })).json() as any; expect(t.result.engine).toBe("builtin");
  });
  it("turns a browser failure into a clear message with the right status, and lets a request pick Google", async () => {
    const { api, site } = await boot(fake(async () => { throw new LabError("Chromium can't start: nope", 501); }));
    const r = await api("POST", `/api/sites/${site.id}/speed`); expect(r.status).toBe(501); expect(((await r.json()) as any).error).toMatch(/Chromium can't start/);
    const g = await api("POST", `/api/sites/${site.id}/speed?engine=google`); expect(g.status).toBe(502); expect(((await g.json()) as any).error).toMatch(/Could not reach Google/);
    expect((await api("POST", `/api/sites/${site.id}/speed?engine=bing`)).status).toBe(400);
  });
  it("without Playwright it says so instead of failing oddly", async () => {
    const l = playwrightLab(async () => { throw new Error("Cannot find package"); });
    expect(await l.available()).toMatchObject({ ok: false, reason: expect.stringMatching(/Playwright isn't installed/) });
    await expect(runSpeed({ psiApi: "", lab: l }, "https://x.example", "mobile")).rejects.toMatchObject({ status: 501 });
  });
});

// The real thing, when a browser is available here (elsewhere this is skipped).
const PW = ["/opt/node-tools/node_modules/playwright/index.mjs", "/opt/node-tools/node_modules/playwright/index.js"].find(existsSync);
describe.skipIf(!PW)("built-in speed test with a real browser", () => {
  let site: Server; let spy: Server; let base = ""; let spyBase = ""; const spyHits: string[] = [];
  const html = (spyUrl: string) => `<!doctype html><html><head><title>t</title><link rel="stylesheet" href="/a.css"><script src="/a.js"></script></head><body><h1>Hello</h1><img src="/pic.png" alt="" width="40" height="40"><img src="${spyUrl}/internal.png" alt=""></body></html>`;
  beforeAll(async () => {
    spy = createServer((req, res) => { spyHits.push(req.url ?? ""); res.end("x"); }); await new Promise<void>((r) => spy.listen(0, "127.0.0.1", r)); spyBase = `http://127.0.0.1:${(spy.address() as any).port}`;
    site = createServer((req, res) => {
      if (req.url === "/") { res.setHeader("content-type", "text/html"); return res.end(html(spyBase)); }
      if (req.url === "/a.css") { res.setHeader("content-type", "text/css"); res.setHeader("content-encoding", "gzip"); return res.end(gzipSync("body{font:16px sans-serif}".repeat(300))); }
      if (req.url === "/a.js") { res.setHeader("content-type", "text/javascript"); return res.end("var x=1;"); }
      if (req.url === "/pic.png") { res.setHeader("content-type", "image/png"); return res.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")); }
      res.statusCode = 404; res.end("no");
    });
    await new Promise<void>((r) => site.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(site.address() as any).port}/`;
  });
  afterAll(() => { site.close(); spy.close(); });
  const real = () => playwrightLab(async () => (await import(pathToFileURL(PW!).href)).default ?? (await import(pathToFileURL(PW!).href)), { ...process.env, VESTMENT_CHROMIUM_NOSANDBOX: "1" });
  it("measures a real page on a phone profile, counts what it downloaded, and refuses to touch another internal address", async () => {
    const d = await real().run(base, "mobile");
    expect(d.fcp).toBeGreaterThan(0); expect(d.lcp).toBeGreaterThan(0); expect(d.dom).toBeGreaterThan(4); expect(d.renderBlocking).toBe(2); // the stylesheet and the plain script
    const css = d.resources.find((r) => r.url.endsWith("/a.css"))!; expect(css).toMatchObject({ type: "stylesheet", encoding: "gzip", thirdParty: false }); expect(css.bytes).toBeGreaterThan(0);
    expect(d.images.find((i) => i.url.endsWith("/pic.png"))).toMatchObject({ sized: true });
    expect(spyHits).toEqual([]); // the page's picture on another private address was never requested
    const r = buildLabReport(base, "mobile", d); expect(r.score).not.toBeNull(); expect(r.metrics).toHaveLength(4);
  }, 60_000);
  it("says so when the site can't be opened or answers an error", async () => {
    await expect(real().run(base + "missing", "desktop")).rejects.toThrow(/answered 404/);
    await expect(real().run("http://127.0.0.1:1/", "desktop")).rejects.toThrow(/couldn't open/);
  }, 60_000);
});
