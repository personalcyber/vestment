import type { Hono } from "hono";
import { z } from "zod";
import { decrypt, encrypt } from "./crypto.ts";
import { fail } from "./errors.ts";
import { FirecrawlError, httpUrl, webSearch, type FirecrawlConfig } from "./firecrawl.ts";

type Row = Record<string, any>;
type Deps = { app: Hono; actor: (c: any) => string; kek: Buffer; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown; audit: (actor: string, action: string, detail?: unknown) => void };

/** Where the self-hosted Firecrawl server is (admin only). Returns the config reader the post creator uses. */
export function mountResearchRoutes({ app, actor, kek, one, run, audit }: Deps) {
  const kvGet = (k: string) => one("SELECT value FROM kv WHERE key=?", k)?.value as string | undefined;
  const kvSet = (k: string, v: string | null) => (v === null ? run("DELETE FROM kv WHERE key=?", k) : run("INSERT OR REPLACE INTO kv(key,value) VALUES(?,?)", k, v));
  const firecrawl = (): FirecrawlConfig | undefined => { const url = kvGet("research_firecrawl_url"); if (!url) return undefined; const k = kvGet("research_firecrawl_key"); return { url, key: k ? decrypt(kek, k, "research:firecrawl") : undefined }; };
  const view = () => ({ url: kvGet("research_firecrawl_url") ?? "", hasKey: !!kvGet("research_firecrawl_key") });
  app.get("/api/research", (c) => c.json(view()));
  app.put("/api/research", async (c) => {
    const b = z.object({ url: z.string().trim().max(300).nullable().optional(), key: z.string().trim().min(4).max(300).nullable().optional() }).strict().parse(await c.req.json());
    if (b.url !== undefined) { if (b.url === null || b.url === "") { kvSet("research_firecrawl_url", null); kvSet("research_firecrawl_key", null); } else { const u = httpUrl(b.url); if (!u) return fail(400, "Enter the server address, for example http://firecrawl:3002"); const next = u.replace(/\/+$/, ""); if (next !== kvGet("research_firecrawl_url") && b.key === undefined) kvSet("research_firecrawl_key", null); /* a saved key belongs to the old server: never send it to a new address */ kvSet("research_firecrawl_url", next); } }
    if (b.key !== undefined) kvSet("research_firecrawl_key", b.key === null ? null : encrypt(kek, b.key, "research:firecrawl"));
    audit(actor(c), "research.changed", { url: !!view().url, key: view().hasKey }); // never the values
    return c.json(view());
  });
  app.post("/api/research/test", async (c) => {
    const cfg = firecrawl(); if (!cfg) return fail(400, "No Firecrawl address saved");
    try { const r = await webSearch(cfg, "test", 1); return c.json({ ok: true, results: r.length }); } catch (e) { if (e instanceof FirecrawlError) return fail(502, `${e.message}. Search needs a search backend (SearXNG) set up on the Firecrawl server`); throw e; }
  });
  return { firecrawl };
}
