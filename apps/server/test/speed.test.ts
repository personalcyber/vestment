import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { runSpeed, DEFAULT_SPEED } from "../src/speed.ts";

const ADMIN_KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
let mock: Server; let base = ""; const seen: string[] = []; let mode: "ok" | "429" | "400" | "500" | "junk" | "empty" = "ok";
const audit = (score: number | null, numericValue?: number, extra: object = {}) => ({ score, numericValue, displayValue: numericValue === undefined ? undefined : String(numericValue), ...extra });
const PSI = () => ({
  lighthouseResult: { categories: { performance: { score: 0.62 } }, audits: {
    "largest-contentful-paint": audit(0.3, 4200, { displayValue: "4.2 s" }), "cumulative-layout-shift": audit(0.9, 0.05, { displayValue: "0.05" }), "total-blocking-time": audit(0.5, 350, { displayValue: "350 ms" }), "first-contentful-paint": audit(0.9, 1500, { displayValue: "1.5 s" }),
    "modern-image-formats": audit(0.2, undefined, { details: { overallSavingsMs: 900 } }), "unused-javascript": audit(0.5, undefined, { details: { overallSavingsMs: 300 } }), "render-blocking-resources": audit(0.95), "font-display": audit(0.4),
    "uses-text-compression": audit(null), "some-unlisted-audit": audit(0) } },
  loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { category: "SLOW" }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { category: "FAST" }, INTERACTION_TO_NEXT_PAINT: { category: "AVERAGE" } } },
});
beforeAll(async () => {
  mock = createServer(async (req, res) => { for await (const _ of req) { /* drain */ } seen.push(req.url ?? ""); res.setHeader("content-type", "application/json");
    if (req.url?.startsWith("/psi")) { if (mode === "429") { res.statusCode = 429; return res.end("{}"); } if (mode === "400") { res.statusCode = 400; return res.end("{}"); } if (mode === "500") { res.statusCode = 500; return res.end("{}"); } if (mode === "junk") return res.end("not json"); if (mode === "empty") return res.end("{}"); return res.end(JSON.stringify(PSI())); }
    res.end("{}"); });
  await new Promise<void>((r) => mock.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(mock.address() as any).port}`;
});
afterAll(() => mock.close());
beforeEach(() => { seen.length = 0; mode = "ok"; });
async function boot() {
  const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-sp-")), speed: { psiApi: `${base}/psi`, apiKey: "psi-key-1", engine: "google" } });
  let cookie = ""; const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return res; };
  await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
  const site = await (await api("POST", "/api/sites", { name: "Blog", ghostUrl: base, adminKey: ADMIN_KEY })).json() as any;
  return { api, site };
}

describe("speed test", () => {
  it("reports score, vitals with Google's thresholds, field data and only the few listed fixes, biggest saving first", async () => {
    const { api, site } = await boot(); const r = await (await api("POST", `/api/sites/${site.id}/speed`)).json() as any;
    expect(r).toMatchObject({ engine: "google", strategy: "mobile", score: 62, field: { lcp: "poor", cls: "good", inp: "needs-work" } });
    expect(Object.fromEntries(r.metrics.map((m: any) => [m.id, m.rating]))).toEqual({ lcp: "poor", cls: "good", tbt: "needs-work", fcp: "good" });
    expect(r.metrics.find((m: any) => m.id === "lcp")).toMatchObject({ value: 4200, display: "4.2 s" });
    expect(r.fixes.map((f: any) => f.id)).toEqual(["modern-image-formats", "unused-javascript", "font-display"]); // passing, null-score and unlisted audits are left out
    expect(r.fixes[0].plain).toMatch(/WebP/);
    const q = new URL("http://x" + seen.find((s) => s.startsWith("/psi"))!).searchParams; expect([q.get("url"), q.get("strategy"), q.get("key")]).toEqual([base, "mobile", "psi-key-1"]);
  });
  it("tests mobile or desktop, remembers the last result of each, and rejects other strategies", async () => {
    const { api, site } = await boot(); await api("POST", `/api/sites/${site.id}/speed?strategy=desktop`);
    expect(new URL("http://x" + seen.find((s) => s.startsWith("/psi"))!).searchParams.get("strategy")).toBe("desktop");
    const saved = await (await api("GET", `/api/sites/${site.id}/speed`)).json() as any; expect(saved.desktop.score).toBe(62); expect(saved.mobile).toBeUndefined();
    expect((await api("POST", `/api/sites/${site.id}/speed?strategy=tablet`)).status).toBe(400); expect((await api("POST", "/api/sites/nope/speed")).status).toBe(404);
  });
  it("turns Google's failures into clear, honest messages", async () => {
    const { api, site } = await boot();
    for (const [m, status, text] of [["429", 429, /rate-limited/], ["400", 400, /public site/], ["500", 502, /answered 500/], ["junk", 502, /unreadable/], ["empty", 502, /no results/]] as const) {
      mode = m; const r = await api("POST", `/api/sites/${site.id}/speed`); expect(r.status, m).toBe(status); expect(((await r.json()) as any).error, m).toMatch(text);
    }
    await expect(runSpeed({ psiApi: "http://127.0.0.1:1/x" }, "https://x.example", "mobile", "google")).rejects.toThrow(/Could not reach Google/);
    expect(DEFAULT_SPEED.engine).toBe("builtin"); expect(DEFAULT_SPEED.psiApi).toBe("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  });
  it("is also a read-only tool for MCP, REST and the assistant", async () => {
    const { api, site } = await boot(); const r = await (await api("POST", "/api/v1/tools/run_speed_test", { siteId: site.id, strategy: "mobile" })).json() as any;
    expect(r.result.score).toBe(62); const oa = await (await api("GET", "/api/v1/openapi.json")).json() as any; expect(oa.paths["/api/v1/tools/run_speed_test"].post["x-readOnly"]).toBe(true);
  });
});
