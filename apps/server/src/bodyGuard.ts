import type { Context, MiddlewareHandler } from "hono";

/**
 * Request-size guard for `/api/*` and `/mcp` (zod advisories GHSA "Zod can exhaust memory while validating oversized constrained
 * collections"). zod reports one issue per failing array element, so a few million items cost gigabytes before any `.max()` can reject
 * them; the fix upstream is zod 4.6.6, but this project stays on zod 3 (see CLAUDE.md). Two limits stand in front of every route:
 *  1. a body-size cap per route (before this guard there was none: an authenticated caller could send any size), and
 *  2. for JSON bodies, no array may have more than MAX_ARRAY items, checked right after `JSON.parse` and before any schema sees it.
 * Public routes (`/f/*`, `/e/missing`) keep their own, much smaller caps and are not covered here.
 */
export const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
export const MAX_ARRAY = 20_000;

/** First match wins. Sizes are the most a legitimate caller sends to that route. */
export const BODY_LIMITS: { re: RegExp; bytes: number }[] = [
  { re: /^\/api\/(migrate\/import|auth\/setup-import)$/, bytes: 2 * 1024 ** 3 }, // a whole install, pictures included
  { re: /^\/api\/(assets|fonts)$/, bytes: 30 * 1024 * 1024 }, // images are checked at 25 MB after this
  { re: /^\/api\/themes\/[^/]+\/ai\/chat$/, bytes: 24 * 1024 * 1024 }, // up to three 6 MB pictures as text
];
export const limitFor = (path: string) => BODY_LIMITS.find((l) => l.re.test(path))?.bytes ?? DEFAULT_MAX_BYTES;

/** The longest array anywhere in a parsed JSON value (iterative: a deeply nested body must not overflow the stack). */
export function longestArray(v: unknown): number {
  let max = 0; const stack: unknown[] = [v];
  while (stack.length) {
    const x = stack.pop();
    if (Array.isArray(x)) { if (x.length > max) max = x.length; for (const y of x) if (y && typeof y === "object") stack.push(y); }
    else if (x && typeof x === "object") for (const y of Object.values(x)) if (y && typeof y === "object") stack.push(y);
  }
  return max;
}

const tooLarge = (c: Context, what: string) => c.json({ error: what }, 413);

/** Reads at most `limit` bytes of the body; `null` when it is larger. */
async function readCapped(req: Request, limit: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader(); const chunks: Uint8Array[] = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    n += value.length; if (n > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(n); let o = 0; for (const ch of chunks) { out.set(ch, o); o += ch.length; }
  return out;
}

export function bodyGuard(): MiddlewareHandler {
  return async (c, next) => {
    const m = c.req.method; if (m === "GET" || m === "HEAD" || m === "OPTIONS" || m === "DELETE") return next();
    const limit = limitFor(c.req.path);
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > limit) return tooLarge(c, `Request too large (${Math.round(limit / 1048576)} MB max)`);
    const json = /json/i.test(c.req.header("content-type") ?? "");
    if (!json) {
      // Not JSON (pictures, fonts, bundles): a streamed body has no length to check up front, so count it as it arrives.
      if (declared || !c.req.raw.body) return next();
      const bytes = await readCapped(c.req.raw, limit); if (!bytes) return tooLarge(c, `Request too large (${Math.round(limit / 1048576)} MB max)`);
      const req = new Request(c.req.raw, { body: bytes as BodyInit }); c.req.raw = req; return next();
    }
    const bytes = await readCapped(c.req.raw, limit); if (!bytes) return tooLarge(c, `Request too large (${Math.round(limit / 1048576)} MB max)`);
    const text = new TextDecoder().decode(bytes);
    let parsed: unknown; let ok = true; try { parsed = text.trim() ? JSON.parse(text) : undefined; } catch { ok = false; }
    if (ok && parsed !== undefined && longestArray(parsed) > MAX_ARRAY) return tooLarge(c, `A list in the request has more than ${MAX_ARRAY.toLocaleString("en-US")} items`);
    // Hand the already-read body to the route unchanged (invalid JSON still reaches the route, which answers it as before).
    const req = new Request(c.req.raw, { body: bytes as BodyInit }); c.req.raw = req;
    return next();
  };
}
