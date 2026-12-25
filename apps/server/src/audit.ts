import { createHash } from "node:crypto";
import { load } from "cheerio";

export type PageType = "home" | "post" | "page" | "tag" | "author" | "other";
export interface AuditPage { url: string; path: string; type: PageType; slug?: string; status: number; title: string; h1: string; description: string; excerpt: string }
export type Severity = "fix" | "improve";
export interface Issue {
  id: string; severity: Severity; code: string; url: string; type: PageType | "site"; slug?: string;
  message: string; detail?: string;
  /** Text we can draft with AI and write back to Ghost. The server (not the client) decides what a fix touches. */
  fixable?: "title" | "meta_description" | "site_description" | "og_image" | "redirect" | "post_alt" | "post_heading";
  /** Image addresses (post_alt) the fix applies to. */
  items?: string[];
  resolved?: boolean;
}
export interface Report { siteUrl: string; started: number; finished: number; pages: AuditPage[]; issues: Issue[]; summary: { pages: number; fix: number; improve: number }; notes: string[] }

export const LIMITS = { titleMin: 10, titleMax: 60, descMin: 50, descMax: 160 };
const UA = "GhostEditorAudit/0.1";
const MAX_BODY = 2 * 1024 * 1024;

interface Got { status: number; url: string; text: string; redirectedOffSite?: string; contentType?: string }
type Fetcher = typeof fetch;

/** GET with a timeout, a body cap, and manual same-origin redirects (never follows a redirect to another site). */
async function get(f: Fetcher, url: string, origin: string, method = "GET", hops = 0): Promise<Got> {
  const res = await f(url, { method, redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": UA, Accept: "text/html,application/xml,text/plain,*/*" } });
  if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
    const next = new URL(res.headers.get("location")!, url);
    if (next.origin !== origin) return { status: res.status, url, text: "", redirectedOffSite: next.origin };
    if (hops >= 4) return { status: 310, url, text: "" };
    return get(f, next.href, origin, method, hops + 1);
  }
  if (method === "HEAD") return { status: res.status, url, text: "" };
  const reader = res.body?.getReader(); let n = 0; const chunks: Uint8Array[] = [];
  if (reader) for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX_BODY) { await reader.cancel(); break; } chunks.push(value); }
  return { status: res.status, url, text: Buffer.concat(chunks).toString("utf8"), contentType: res.headers.get("content-type") ?? undefined };
}
const safe = async <T,>(p: Promise<T>): Promise<T | undefined> => { try { return await p; } catch { return undefined; } };
const issueId = (code: string, url: string, detail = "") => createHash("sha256").update(`${code}|${url}|${detail}`).digest("hex").slice(0, 12);

function pageMeta(path: string, from: string | undefined): { type: PageType; slug?: string } {
  if (path === "/" || path === "") return { type: "home" };
  const seg = path.split("/").filter(Boolean);
  if (from === "tags" || seg[0] === "tag") return { type: "tag", slug: seg[seg.length - 1] };
  if (from === "authors" || seg[0] === "author") return { type: "author", slug: seg[seg.length - 1] };
  if (from === "pages") return { type: "page", slug: seg[seg.length - 1] };
  if (from === "posts") return { type: "post", slug: seg[seg.length - 1] };
  return { type: "other", slug: seg[seg.length - 1] };
}
const sitemapKind = (u: string) => /sitemap-(posts|pages|tags|authors)/.exec(u)?.[1];

/** Parse a sitemap or sitemap index into [url, kind] pairs. */
export async function collectUrls(f: Fetcher, base: URL, notes: string[], issues: Issue[]): Promise<[string, string | undefined][]> {
  const out: [string, string | undefined][] = []; const seen = new Set<string>();
  const toLocal = (loc: string) => { try { const u = new URL(loc, base); return base.origin + u.pathname + u.search; } catch { return undefined; } }; // trust only the owner's origin
  const read = async (url: string, depth: number) => {
    const r = await safe(get(f, url, base.origin));
    if (!r || r.status >= 400 || !r.text.trim()) { if (depth === 0) issues.push({ id: issueId("sitemap_missing", url), severity: "fix", code: "sitemap_missing", url, type: "site", message: "The sitemap could not be read, so search engines can't discover your pages.", detail: r ? `HTTP ${r.status}` : "unreachable" }); return; }
    const $ = load(r.text, { xmlMode: true });
    if (!$("urlset, sitemapindex").length) { issues.push({ id: issueId("sitemap_invalid", url), severity: "fix", code: "sitemap_invalid", url, type: "site", message: "The sitemap is not valid XML sitemap content." }); return; }
    if ($("sitemapindex").length && depth < 2) { for (const el of $("sitemap > loc").toArray().slice(0, 12)) { const l = toLocal($(el).text().trim()); if (l) await read(l, depth + 1); } return; }
    const kind = sitemapKind(url);
    for (const el of $("url > loc").toArray()) { const l = toLocal($(el).text().trim()); if (l && !seen.has(l)) { seen.add(l); out.push([l, kind]); } }
  };
  await read(base.origin + "/sitemap.xml", 0);
  if (!out.length) { out.push([base.origin + "/", undefined]); notes.push("No pages found in the sitemap; only the home page was checked."); }
  else if (!out.some(([u]) => new URL(u).pathname === "/")) out.unshift([base.origin + "/", undefined]);
  return out;
}

export async function runAudit(siteUrl: string, o: { fetchImpl?: Fetcher; maxPages?: number; maxLinks?: number; concurrency?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<Report> {
  const f = o.fetchImpl ?? fetch; const base = new URL(siteUrl); const maxPages = o.maxPages ?? 150; const maxLinks = o.maxLinks ?? 200;
  const started = Date.now(); const notes: string[] = []; const issues: Issue[] = []; const pages: AuditPage[] = [];
  const add = (i: Omit<Issue, "id">, key = "") => issues.push({ ...i, id: issueId(i.code, i.url, key || i.detail || "") });

  const urls = (await collectUrls(f, base, notes, issues)).slice(0, maxPages);
  if (urls.length >= maxPages) notes.push(`Only the first ${maxPages} pages were checked.`);
  let manifestHref: string | undefined; // the home page's <link rel="manifest">, if any
  const links = new Map<string, Set<string>>(); // internal link -> pages that link to it
  let done = 0;
  const check = async ([url, from]: [string, string | undefined]) => {
    const path = new URL(url).pathname; const m = pageMeta(path, from);
    const r = await safe(get(f, url, base.origin));
    done++; o.onProgress?.(done, urls.length);
    if (!r || r.status >= 400 || r.redirectedOffSite) {
      add({ severity: "fix", code: "page_error", url, type: m.type, slug: m.slug, message: "This page is listed in your sitemap but could not be loaded.", detail: r?.redirectedOffSite ? `redirects to ${r.redirectedOffSite}` : r ? `HTTP ${r.status}` : "unreachable" });
      return;
    }
    // A route that serves data (the web manifest, a text file) is listed in the sitemap but is not a page: it has no title, heading or sharing picture to check.
    if (r.contentType && !/html|xml/i.test(r.contentType)) { notes.push(`${path} is not a web page (${r.contentType.split(";")[0]}), so it was not checked.`); return; }
    const $ = load(r.text);
    if (m.type === "home") manifestHref = $('link[rel="manifest"]').attr("href") || undefined;
    const title = $("head > title").first().text().replace(/\s+/g, " ").trim();
    const desc = ($('meta[name="description"]').attr("content") ?? "").replace(/\s+/g, " ").trim();
    const h1s = $("h1").toArray().map((e) => $(e).text().replace(/\s+/g, " ").trim());
    $("script,style,noscript,nav,header,footer").remove();
    const excerpt = $("main, article, body").first().text().replace(/\s+/g, " ").trim().slice(0, 1500);
    const page: AuditPage = { url, path, type: m.type, slug: m.slug, status: r.status, title, h1: h1s[0] ?? "", description: desc, excerpt }; pages.push(page);
    const at = (code: string, severity: Severity, message: string, extra: Partial<Issue> = {}) => add({ severity, code, url, type: m.type, slug: m.slug, message, ...extra });
    // title
    if (!title) at("title_missing", "fix", "This page has no title.", { fixable: "title" });
    else if (title.length > LIMITS.titleMax) at("title_long", "improve", `The title is ${title.length} characters; search results cut it off after about ${LIMITS.titleMax}.`, { detail: title, fixable: "title" });
    else if (title.length < LIMITS.titleMin) at("title_short", "improve", `The title is only ${title.length} characters; a fuller title ranks and reads better.`, { detail: title, fixable: "title" });
    // description
    // The home page's description is the site description in Ghost; it is reported once, below, as site_description_short.
    if (m.type === "home" && desc.length < LIMITS.descMax) { /* covered by the site-level check */ }
    else if (!desc) at("meta_description_missing", "fix", "This page has no meta description, so search engines pick a random snippet.", { fixable: "meta_description" });
    else if (desc.length > LIMITS.descMax) at("meta_description_long", "improve", `The description is ${desc.length} characters; it will be cut off after about ${LIMITS.descMax}.`, { detail: desc, fixable: "meta_description" });
    else if (desc.length < LIMITS.descMin) at("meta_description_short", "improve", `The description is only ${desc.length} characters; aim for ${LIMITS.descMin}–${LIMITS.descMax}.`, { detail: desc, fixable: "meta_description" });
    // headings
    if (h1s.length === 0) at("h1_missing", "fix", "This page has no main heading (H1).");
    else if (h1s.length > 1) at("h1_multiple", "improve", `This page has ${h1s.length} main headings (H1); there should be one.`, { detail: h1s.slice(0, 3).join(" | ") });
    // sharing image + indexing
    if (!$('meta[property="og:image"]').attr("content")) at("og_image_missing", "improve", "No sharing image: links to this page will show no picture on social networks.", m.type === "home" ? { fixable: "og_image" } : {});
    if (/noindex/i.test($('meta[name="robots"]').attr("content") ?? "")) at("page_noindex", "improve", "This page is set to 'noindex' but is listed in your sitemap.");
    // images and links (use the original DOM again: re-parse since we removed nav/header for the excerpt)
    const $d = load(r.text);
    // A post's or page's own body is edited in Ghost, not in the theme: report its images and headings separately, with a fix that writes to the post.
    const body = m.type === "post" || m.type === "page" ? $d(".gb-prose, .gh-content, .post-content").first() : $d("#__none__");
    const bodyEls = new Set<any>(body.length ? body.find("img, h1, h2, h3, h4, h5, h6").toArray() : []); const inBody = (e: any) => bodyEls.has(e);
    // Ghost link cards (kg-bookmark-card) hold a site icon and thumbnail inside a link that already has the card's title as text: an empty alt is right there, and Ghost's editor has no field for one.
    const bodyImgs = body.find("img").toArray().filter((e) => !($d(e).attr("alt") ?? "").trim() && !$d(e).closest(".kg-bookmark-card").length);
    const noAlt = $d("img").toArray().filter((e) => $d(e).attr("alt") === undefined && !inBody(e)).length;
    if (noAlt) at("img_alt_missing", "improve", `${noAlt} image${noAlt > 1 ? "s have" : " has"} no alt text, which hurts accessibility and image search.`, { detail: String(noAlt) });
    if (bodyImgs.length && m.slug) { const srcs = [...new Set(bodyImgs.map((e) => { try { return new URL($d(e).attr("src") ?? "", url).href; } catch { return ""; } }).filter(Boolean))].slice(0, 20);
      at("post_img_alt_missing", "improve", `${srcs.length} image${srcs.length > 1 ? "s" : ""} inside this ${m.type}'s content ${srcs.length > 1 ? "have" : "has"} no alt text.`, { detail: String(srcs.length), items: srcs, fixable: "post_alt" }); }
    if (body.length && m.slug) {
      const levels = $d("h1,h2,h3,h4,h5,h6").toArray().filter(inBody).map((e) => +(e as any).tagName[1]); let prev = 1; let bad = 0;
      for (const l of levels) { if (l === 1 || l > prev + 1) bad++; prev = l === 1 ? 2 : Math.min(l, prev + 1); }
      if (bad) at("post_heading_levels", "improve", `${bad} heading${bad > 1 ? "s" : ""} inside this ${m.type}'s content ${bad > 1 ? "use" : "uses"} the wrong level (a second main heading, or a skipped level).`, { detail: String(bad), fixable: "post_heading" }); }
    let placeholders = 0; const where: string[] = [];
    // Which link it is: its words (or picture / label) and the part of the page it sits in, so the owner can find it.
    const describe = (el: any) => {
      const a = $d(el); const text = a.text().replace(/\s+/g, " ").trim() || (a.attr("aria-label") ?? "").trim() || (a.find("img").first().attr("alt") ?? "").trim() || (a.find("img").length ? "(picture)" : "(no text)");
      const sec = a.closest("[data-gb-type]").attr("data-gb-type"); const part = a.closest(".gb-prose, .gh-content, .post-content").length ? "the post's own content" : sec ? `the "${sec}" section` : a.closest("header").length ? "the header" : a.closest("footer").length ? "the footer" : a.closest("nav").length ? "a menu" : "the page";
      return `“${text.length > 50 ? text.slice(0, 49) + "…" : text}” in ${part}`;
    };
    for (const el of $d("a[href]").toArray()) {
      const href = ($d(el).attr("href") ?? "").trim();
      if (href === "" || href === "#") { placeholders++; if (where.length < 20) where.push(describe(el)); continue; }
      if (/^(mailto:|tel:|javascript:|data:)/i.test(href) || href.startsWith("#")) continue;
      let u: URL; try { u = new URL(href, url); } catch { continue; }
      if (u.origin !== base.origin) continue; u.hash = "";
      // Cloudflare injects these (email obfuscation, bot-trap links); they are not authored content and are not served by the site itself
      if (u.pathname.startsWith("/cdn-cgi/")) continue;
      if (/\bnofollow\b/i.test($d(el).attr("rel") ?? "") && ($d(el).attr("aria-hidden") ?? "").trim().toLowerCase() === "true") continue; // hidden crawler trap
      if (/\.(png|jpe?g|gif|webp|svg|css|js|ico|pdf|zip|woff2?)(\?|$)/i.test(u.pathname)) continue;
      const key = u.pathname + u.search; if (!links.has(key)) links.set(key, new Set()); links.get(key)!.add(url);
    }
    if (placeholders) at("placeholder_link", "improve", `${placeholders} link${placeholders > 1 ? "s point" : " points"} nowhere (empty or "#").`, { detail: String(placeholders), items: [...new Set(where)] });
  };
  const queue = [...urls]; const workers = Array.from({ length: Math.min(o.concurrency ?? 4, queue.length) }, async () => { for (let u = queue.shift(); u; u = queue.shift()) await check(u); });
  await Promise.all(workers);

  // broken internal links (skip pages we already fetched OK)
  const okPaths = new Set(pages.map((p) => p.path)); const toCheck = [...links.keys()].filter((k) => !okPaths.has(k.split("?")[0])).slice(0, maxLinks);
  if (links.size - okPaths.size > maxLinks) notes.push(`Only ${maxLinks} internal links were checked.`);
  const lq = [...toCheck];
  await Promise.all(Array.from({ length: Math.min(o.concurrency ?? 4, lq.length) }, async () => {
    for (let k = lq.shift(); k; k = lq.shift()) {
      const url = base.origin + k; let r = await safe(get(f, url, base.origin, "HEAD"));
      if (r && (r.status === 405 || r.status === 501)) r = await safe(get(f, url, base.origin, "GET"));
      if (r && r.status < 400) continue;
      const from = [...(links.get(k) ?? [])]; const detail = r ? `HTTP ${r.status}` : "unreachable";
      add({ severity: "fix", code: "broken_link", url, type: "other", fixable: "redirect", items: from.slice(0, 20), message: `Broken link (${detail}), used on ${from.length} page${from.length > 1 ? "s" : ""}: ${from.slice(0, 3).map((u) => new URL(u).pathname).join(", ")}${from.length > 3 ? "…" : ""}`, detail }, k);
    }
  }));

  // duplicates across the site
  for (const [field, code, label] of [["title", "duplicate_title", "title"], ["description", "duplicate_description", "meta description"]] as const) {
    const groups = new Map<string, AuditPage[]>(); for (const p of pages) { const v = p[field].toLowerCase(); if (v) groups.set(v, [...(groups.get(v) ?? []), p]); }
    for (const [, g] of groups) if (g.length > 1) for (const p of g) add({ severity: "improve", code, url: p.url, type: p.type, slug: p.slug, message: `The same ${label} is used on ${g.length} pages (${g.slice(0, 3).map((x) => x.path).join(", ")}${g.length > 3 ? "…" : ""}); each page needs its own.`, detail: p[field], fixable: field === "title" ? "title" : "meta_description" });
  }

  // site level
  const home = pages.find((p) => p.type === "home");
  const robots = await safe(get(f, base.origin + "/robots.txt", base.origin));
  if (!robots || robots.status >= 400) add({ severity: "improve", code: "robots_missing", url: base.origin + "/robots.txt", type: "site", message: "There is no robots.txt file." });
  else if (!/sitemap:/i.test(robots.text)) add({ severity: "improve", code: "robots_no_sitemap", url: base.origin + "/robots.txt", type: "site", message: "robots.txt doesn't point to your sitemap." });
  if (home && home.description.length < LIMITS.descMin) add({ severity: "improve", code: "site_description_short", url: home.url, type: "site", message: home.description ? `The site description is only ${home.description.length} characters.` : "The site has no description.", detail: home.description, fixable: "site_description" });
  // web app manifest: optional, but a page that links one must be able to load it, and without one the site can't be installed to a home screen
  {
    const mUrl = manifestHref ? (() => { try { return new URL(manifestHref, base.origin + "/").href; } catch { return undefined; } })() : undefined;
    const target = mUrl ?? base.origin + "/manifest/";
    const r = new URL(target).origin === base.origin ? await safe(get(f, target, base.origin)) : undefined;
    let ok = !!r && r.status < 400; if (ok) { try { const j = JSON.parse(r!.text); ok = !!(j && typeof j === "object" && (j.name || j.short_name)); } catch { ok = false; } }
    if (!ok && mUrl) add({ severity: "fix", code: "manifest_broken", url: mUrl, type: "site", message: "Your pages link a web app manifest, but it can't be loaded (or isn't a valid manifest), so browsers report an error.", detail: r ? `HTTP ${r.status}` : "unreachable" });
    else if (!ok && home) add({ severity: "improve", code: "manifest_missing", url: target, type: "site", message: "The site has no web app manifest, so it can't be installed to a home screen. Turn on “Web app manifest” in the theme's Design settings and deploy with “Also apply this theme's routes” ticked." });
  }
  // https / www variants (skipped for localhost and IPs, where they don't apply)
  if (base.protocol === "https:" && !/^(localhost|\d+\.\d+\.\d+\.\d+|\[)/.test(base.hostname)) {
    const alt = new URL(base.href); alt.hostname = base.hostname.startsWith("www.") ? base.hostname.slice(4) : "www." + base.hostname;
    const r = await safe(f(alt.origin + "/", { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": UA } }));
    if (!r || (r.status < 300 || r.status >= 400) || !(r.headers.get("location") ?? "").includes(base.hostname)) add({ severity: "improve", code: "www_variant", url: alt.origin + "/", type: "site", message: `${alt.hostname} doesn't redirect to ${base.hostname}, so search engines may treat them as two sites.` });
    const http = new URL(base.href); http.protocol = "http:";
    const h = await safe(f(http.origin + "/", { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": UA } }));
    if (h && !(h.status >= 300 && h.status < 400 && (h.headers.get("location") ?? "").startsWith("https:"))) add({ severity: "improve", code: "http_no_redirect", url: http.origin + "/", type: "site", message: "The http:// version of your site doesn't redirect to https://." });
  }

  // stable order: fixes first, then by page
  issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "fix" ? -1 : 1) || a.url.localeCompare(b.url) || a.code.localeCompare(b.code));
  return { siteUrl: base.origin, started, finished: Date.now(), pages, issues, notes, summary: { pages: pages.length, fix: issues.filter((i) => i.severity === "fix").length, improve: issues.filter((i) => i.severity === "improve").length } };
}

/** Trim model output to a usable title/description: strip quotes/labels, cut at a word boundary within the limit. */
export function cleanSuggestion(raw: string, kind: "title" | "meta_description" | "site_description"): string {
  let s = raw.trim().replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "").replace(/^(title|meta description|description)\s*:\s*/i, "").replace(/\s+/g, " ").trim();
  const max = kind === "title" ? LIMITS.titleMax : LIMITS.descMax;
  if (s.length > max) { s = s.slice(0, max + 1); s = s.slice(0, Math.max(s.lastIndexOf(" "), Math.floor(max * 0.6))).replace(/[\s,;:–-]+$/, ""); }
  return s;
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const bigrams = (s: string) => { const t = s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); const out = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); out.set(g, (out.get(g) ?? 0) + 1); } return out; };
/** Sørensen–Dice similarity of two strings (0..1). */
export function dice(a: string, b: string): number {
  const A = bigrams(a), B = bigrams(b); let inter = 0, total = 0; for (const [g, n] of A) { inter += Math.min(n, B.get(g) ?? 0); total += n; } for (const n of B.values()) total += n;
  return total ? (2 * inter) / total : 0;
}
/**
 * Where did a broken address most likely move to? Compares the last part of its path with the pages the site really serves,
 * and returns that page's path only when the match is convincing (never a guess for the sake of an answer).
 */
export function suggestRedirect(brokenUrl: string, pages: AuditPage[], min = 0.5): { to: string; score: number } | null {
  let path: string; try { path = new URL(brokenUrl).pathname; } catch { return null; }
  const slug = path.split("/").filter(Boolean).pop() ?? ""; if (!slug) return null;
  const words = tokens(slug); let best: { to: string; score: number } | null = null;
  for (const p of pages) {
    if (p.status >= 400 || p.path === path || p.type === "home") continue;
    const cand = p.path.split("/").filter(Boolean).pop() ?? ""; if (!cand) continue;
    const shared = tokens(cand).filter((w) => words.includes(w)).length / Math.max(words.length, tokens(cand).length, 1);
    const score = Math.max(dice(slug, cand), shared * 0.9, dice(slug, p.title) * 0.8);
    if (!best || score > best.score) best = { to: p.path, score };
  }
  return best && best.score >= min ? best : null;
}
