/**
 * Web research through the owner's own self-hosted Firecrawl server. Vestment never fetches a web page itself: it asks that server to search
 * and to read pages, so what can be reached is decided by the server's own network. Search results are only titles, addresses and a snippet;
 * a page's text is read only for addresses the person picked.
 */
export type FirecrawlConfig = { url: string; key?: string };
export type WebResult = { title: string; url: string; description: string };
export class FirecrawlError extends Error { notFound = false; }

/** Kept well under what a reverse proxy or tunnel in front of Vestment will wait, so the person gets our message and not a bare 502. */
export const SEARCH_TIMEOUT_MS = 25_000, READ_TIMEOUT_MS = 40_000;
const post = async (cfg: FirecrawlConfig, path: string, body: unknown, timeout: number, f: typeof fetch = fetch): Promise<any> => {
  let res: Response;
  try {
    res = await f(`${cfg.url.replace(/\/+$/, "")}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout), redirect: "error" });
  } catch (e) { if ((e as Error).name === "TimeoutError") throw new FirecrawlError(`The Firecrawl server did not answer within ${Math.round(timeout / 1000)} seconds. A slow search engine behind it is the usual cause`); throw new FirecrawlError(`Could not reach the Firecrawl server (${(e as Error).message}${(e as any).cause?.code ? `, ${(e as any).cause.code}` : ""}). Check the address under Integrations`); }
  const text = await res.text(); let j: any; try { j = JSON.parse(text); } catch { /* handled below */ }
  if (res.status === 404) { const n = new FirecrawlError("The Firecrawl server does not have that endpoint"); n.notFound = true; throw n; }
  if (!res.ok) throw new FirecrawlError(res.status === 401 || res.status === 403 ? "The Firecrawl server refused the request (it may need an API key)" : `The Firecrawl server answered ${res.status}${j?.error ? `: ${String(j.error).slice(0, 200)}` : ""}`);
  if (!j || j.success === false) throw new FirecrawlError(`The Firecrawl server could not do that${j?.error ? `: ${String(j.error).slice(0, 200)}` : ""}`);
  return j;
};
/** Newer Firecrawl servers answer on /v2, older ones on /v1: try v2 and fall back when the server says the endpoint does not exist. */
const call = async (cfg: FirecrawlConfig, what: "search" | "scrape", body: unknown, timeout: number, f?: typeof fetch): Promise<any> => {
  try { return await post(cfg, `/v2/${what}`, body, timeout, f); }
  catch (e) { if (e instanceof FirecrawlError && (e as any).notFound) return post(cfg, `/v1/${what}`, body, timeout, f); throw e; }
};
const httpUrl = (s: unknown): string | undefined => { try { const u = new URL(String(s)); return u.protocol === "http:" || u.protocol === "https:" ? u.href : undefined; } catch { return undefined; } };

/** Search the web. Understands both the v1 answer (`data: [...]`) and v2 (`data: { web: [...] }`). */
export const webSearch = async (cfg: FirecrawlConfig, query: string, limit = 6, f?: typeof fetch): Promise<WebResult[]> => {
  const j = await call(cfg, "search", { query, limit }, SEARCH_TIMEOUT_MS, f);
  const rows: any[] = Array.isArray(j.data) ? j.data : Array.isArray(j.data?.web) ? j.data.web : [];
  const out: WebResult[] = [];
  for (const r of rows) { const url = httpUrl(r?.url); if (url) out.push({ url, title: String(r.title ?? url).slice(0, 200), description: String(r.description ?? "").slice(0, 400) }); }
  return out.slice(0, limit);
};

/** Read one page as plain text (Firecrawl's markdown of the main content). */
export const webRead = async (cfg: FirecrawlConfig, url: string, f?: typeof fetch): Promise<{ title: string; url: string; text: string }> => {
  const j = await call(cfg, "scrape", { url, formats: ["markdown"], onlyMainContent: true }, READ_TIMEOUT_MS, f);
  const d = j.data ?? {}; const text = String(d.markdown ?? "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+\n/g, "\n").trim();
  return { title: String(d.metadata?.title ?? url).slice(0, 200), url: httpUrl(d.metadata?.sourceURL ?? d.metadata?.url) ?? url, text };
};
export { httpUrl };
