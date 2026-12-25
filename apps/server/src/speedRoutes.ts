import type { Context, Hono } from "hono";
import { z } from "zod";
import { fail } from "./errors.ts";
import { runSpeed, SpeedError, type Engine, type SpeedConfig } from "./speed.ts";

type Row = Record<string, any>;
type Deps = {
  app: Hono; actor: (c: Context) => string; speedCfg: SpeedConfig;
  one: (sql: string, ...p: any[]) => Row | undefined; audit: (actor: string, action: string, detail?: unknown) => void;
  kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
};

/** Page-speed test of a connected site (Core Web Vitals, with plain-words fixes; measured by the server's own browser by default, or by Google PageSpeed Insights); the last result per device is kept. Returns `speedFor` for the services layer. */
export function mountSpeedRoutes(d: Deps) {
  const { app, actor, speedCfg, one, audit, kvGet, kvSet } = d;
  // ---------- speed test (FR-SEO-13 / FR-PERF-02): Core Web Vitals from Google, with plain-words fixes ----------
  const speedFor = async (sid: string, strategy: "mobile" | "desktop", engine?: Engine) => {
    const site = one("SELECT ghost_url FROM sites WHERE id=?", sid) ?? fail(404, "Site not found");
    try { const r = await runSpeed(speedCfg, site.ghost_url as string, strategy, engine); kvSet(`speed:${sid}:${strategy}`, JSON.stringify(r)); return r; }
    catch (e) { if (e instanceof SpeedError) return fail(e.status, e.message); throw e; }
  };
  const Strategy = z.enum(["mobile", "desktop"]).default("mobile"); const EngineQ = z.enum(["builtin", "google"]).optional();
  app.post("/api/sites/:id/speed", async (c) => { const r = await speedFor(c.req.param("id"), Strategy.parse(c.req.query("strategy") ?? undefined), EngineQ.parse(c.req.query("engine") ?? undefined)); audit(actor(c), "speed.run", { siteId: c.req.param("id"), strategy: r.strategy, engine: r.engine }); return c.json(r); });
  app.get("/api/sites/:id/speed", (c) => { const out: Record<string, unknown> = {}; for (const s of ["mobile", "desktop"]) { const v = kvGet(`speed:${c.req.param("id")}:${s}`); if (v) { try { out[s] = JSON.parse(v); } catch { /* ignore */ } } } return c.json(out); });

  return { speedFor };
}
