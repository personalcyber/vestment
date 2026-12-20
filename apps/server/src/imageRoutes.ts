import { DEFAULT_CHOICES } from "./captcha.ts";
import type { Context, Hono } from "hono";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { imageInfo, type Section, type Theme } from "@ghost-editor/core";
import { decrypt, encrypt, sha256 } from "./crypto.ts";
import { ghost, type GhostConn } from "./ghost.ts";
import { fail } from "./errors.ts";
import { LlmError, describeImage, type LlmConfig } from "./llm.ts";
import { COLORS, cleanAlt, DownloadError, ProviderError, downloadImage, optimizeImage, isDomain, logoUrl, searchLogos, searchPexels, searchUnsplash, supportsColor, type ImageProviders, type Photo } from "./images.ts";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";

type Row = Record<string, any>;
const MAX_ASSET = 10 * 1024 * 1024;
const MAGIC: [string, string, (b: Uint8Array) => boolean][] = [
  ["png", "image/png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["jpg", "image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["gif", "image/gif", (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38],
  ["webp", "image/webp", (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50],
];
const FONT_MAGIC: [string, string, (b: Uint8Array) => boolean][] = [
  ["woff2", "font/woff2", (b) => b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x32],
  ["woff", "font/woff", (b) => b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x46],
  ["otf", "font/otf", (b) => b[0] === 0x4f && b[1] === 0x54 && b[2] === 0x54 && b[3] === 0x4f],
  ["ttf", "font/ttf", (b) => (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || (b[0] === 0x74 && b[1] === 0x72 && b[2] === 0x75 && b[3] === 0x65)],
];
const MIME_BY_EXT = Object.fromEntries([...MAGIC, ...FONT_MAGIC].map(([e, m]) => [e, m]));

export { MIME_BY_EXT };

type Deps = {
  app: Hono; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string; kek: Buffer; assetDir: string; providers: ImageProviders;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown) => void; now: () => number; kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
  conn: (siteId: string) => GhostConn; llmConfig: () => LlmConfig;
};

/**
 * The image and font library: content-addressed storage (magic-byte checked, SVG refused), the routes that upload, serve, list, describe and
 * delete, the stock-photo and logo providers with their API keys, and importing a picture from a provider or a Ghost site.
 * Returns the storage functions that building and importing themes use.
 */
export function mountImageRoutes(d: Deps) {
  const { app, access, principalOf, actor, kek, assetDir, providers, q, one, run, audit, now, kvGet, kvSet, conn, llmConfig } = d;
  // ---------- assets (content-addressed; images travel with the theme) ----------
  const readAsset = (file: string) => {
    if (!/^[a-f0-9]{8,64}\.[a-z0-9]{2,5}$/.test(file)) return undefined;
    const p = join(assetDir, file); if (!existsSync(p)) return undefined;
    return { bytes: new Uint8Array(readFileSync(p)), ext: file.split(".")[1], credit: (one("SELECT credit FROM assets WHERE file=?", file)?.credit as string | undefined) || undefined };
  };
  /** Store an image once by content hash; the library keeps its alt text, credit and size. */
  const storeAsset = (buf: Uint8Array, meta: { alt?: string; credit?: string; source?: string } = {}) => {
    if (!buf.length) return fail(400, "Empty upload");
    if (buf.length > MAX_ASSET) return fail(413, "Image too large (10 MB max)");
    const info = imageInfo(buf); const kind = info && MAGIC.find(([e]) => e === info.kind);
    if (!info || !kind) return fail(415, "Unsupported image type (png, jpeg, gif, webp)"); // SVG intentionally rejected: can carry script
    const file = `${sha256(buf).slice(0, 32)}.${kind[0]}`; const existing = one("SELECT file FROM assets WHERE file=?", file);
    if (!existsSync(join(assetDir, file))) writeFileSync(join(assetDir, file), buf);
    if (!existing) run("INSERT INTO assets(file,mime,size,created,alt,credit,source,width,height) VALUES(?,?,?,?,?,?,?,?,?)", file, kind[1], buf.length, now(), meta.alt ?? "", meta.credit ?? "", meta.source ?? "", info.width, info.height);
    else { if (meta.alt) run("UPDATE assets SET alt=? WHERE file=? AND (alt IS NULL OR alt='')", meta.alt, file); if (meta.credit) run("UPDATE assets SET credit=? WHERE file=? AND (credit IS NULL OR credit='')", meta.credit, file); }
    return { ...assetView(one("SELECT * FROM assets WHERE file=?", file)!), existing: !!existing };
  };
  /** Store a font once by content hash (the same check for an upload and for an imported theme). */
  const storeFont = (buf: Uint8Array) => {
    if (!buf.length) return fail(400, "Empty upload");
    if (buf.length > 3 * 1024 * 1024) return fail(413, "Font too large (3 MB max)");
    const kind = FONT_MAGIC.find(([, , t]) => t(buf)); if (!kind) return fail(415, "Unsupported font (woff2, woff, ttf or otf)");
    const file = `${sha256(buf).slice(0, 32)}.${kind[0]}`;
    if (!existsSync(join(assetDir, file))) writeFileSync(join(assetDir, file), buf);
    if (!one("SELECT 1 FROM assets WHERE file=?", file)) run("INSERT INTO assets(file,mime,size,created,alt,credit,source,width,height) VALUES(?,?,?,?,?,?,?,?,?)", file, kind[1], buf.length, now(), "", "", "font", 0, 0);
    return { file, ref: `asset:${file}`, mime: kind[1], size: buf.length };
  };
  app.post("/api/fonts", async (c) => c.json(storeFont(new Uint8Array(await c.req.arrayBuffer())), 201));
  const assetView = (r: Row) => ({ file: r.file, ref: `asset:${r.file}`, mime: r.mime, size: r.size, width: r.width ?? 0, height: r.height ?? 0, alt: r.alt ?? "", credit: r.credit ?? "", source: r.source ?? "", created: r.created });
  app.post("/api/assets", async (c) => {
    const alt = (c.req.query("alt") ?? "").slice(0, 300);
    const raw = new Uint8Array(await c.req.arrayBuffer());
    if (raw.length > 25 * 1024 * 1024) return fail(413, "Image too large (25 MB max)");
    const opt = await optimizeImage(raw); // camera originals are shrunk for the web before they are stored
    const r = storeAsset(opt.bytes, { alt, source: "upload" });
    return c.json({ ...r, optimized: opt.changed ? { before: opt.before, after: opt.after, resized: opt.resized } : undefined }, 201);
  });
  const serveAsset = (file: string) => {
    const a = readAsset(file); if (!a) return new Response("Not found", { status: 404 });
    return new Response(a.bytes as BodyInit, { headers: { "Content-Type": MIME_BY_EXT[a.ext] ?? "application/octet-stream", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  };
  app.get("/api/assets/:file", (c) => serveAsset(c.req.param("file")));


  // ---------- image library (FR-IMG): Your images / Photos / Logos / Ghost ----------
  const INTEG = ["unsplash", "pexels", "logodevPublishable", "logodevSecret", "turnstileSite", "turnstileSecret", "hcaptchaSite", "hcaptchaSecret"] as const;
  const integKey = (n: string) => { const v = kvGet(`integration_${n}`); return v ? decrypt(kek, v, `integration:${n}`) : undefined; };
  const integState = () => ({ ...Object.fromEntries(INTEG.map((n) => [n, !!kvGet(`integration_${n}`)])), captchaDefault: kvGet("captcha_default") ?? "off" }); // which keys are saved, never their values
  app.get("/api/integrations", (c) => c.json(integState()));
  app.put("/api/integrations", async (c) => {
    const key = z.string().trim().regex(/^[\w.\-]{8,200}$/, "That doesn't look like an API key").nullable().optional();
    const b = z.object({ unsplash: key, pexels: key, logodevPublishable: key, logodevSecret: key, turnstileSite: key, turnstileSecret: key, hcaptchaSite: key, hcaptchaSecret: key, captchaDefault: z.enum(DEFAULT_CHOICES).optional() }).parse(await c.req.json());
    const changed: string[] = [];
    if (b.captchaDefault !== undefined) { kvSet("captcha_default", b.captchaDefault === "off" ? null : b.captchaDefault); changed.push("captchaDefault"); }
    for (const n of INTEG) { const v = b[n]; if (v === undefined) continue; kvSet(`integration_${n}`, v === null ? null : encrypt(kek, v, `integration:${n}`)); changed.push(n); }
    audit(actor(c), "integrations.changed", { changed }); // names only, never values
    return c.json(integState());
  });
  const probe = async (name: string) => {
    const base = { q: "test", page: 1, perPage: 1 };
    if (name === "unsplash") { const k = integKey("unsplash"); if (!k) return fail(400, "No Unsplash key saved"); await searchUnsplash(providers, k, base); }
    else if (name === "pexels") { const k = integKey("pexels"); if (!k) return fail(400, "No Pexels key saved"); await searchPexels(providers, k, base); }
    else if (name === "logodev") { const k = integKey("logodevSecret"); if (!k) return fail(400, "No Logo.dev secret key saved"); await searchLogos(providers, k, "test"); }
    else return fail(404, "Unknown integration");
  };
  app.post("/api/integrations/:name/test", async (c) => { try { await probe(c.req.param("name")); return c.json({ ok: true }); } catch (e) { if (e instanceof ProviderError) return fail(502, e.message); throw e; } });

  const photoQuery = z.object({ q: z.string().trim().min(1).max(100), page: z.coerce.number().int().min(1).max(50).default(1), orientation: z.enum(["landscape", "portrait", "square"]).optional(), color: z.enum(COLORS).optional() });
  const searchPhotos = async (p: z.infer<typeof photoQuery>) => {
    const perPage = 15; const query = { ...p, perPage };
    const uk = integKey("unsplash"), pk = integKey("pexels"); const errors: { provider: string; message: string }[] = []; const notes: string[] = [];
    if (!uk && !pk) return { results: [] as Photo[], errors: [{ provider: "setup", message: "Add an Unsplash or Pexels API key in Integrations to search free photos." }], notes, page: p.page };
    const jobs: Promise<Photo[]>[] = [];
    const run1 = (provider: "unsplash" | "pexels", key: string | undefined, fn: () => Promise<Photo[]>) => {
      if (!key) return; if (!supportsColor(provider, p.color)) { notes.push(`${provider === "unsplash" ? "Unsplash" : "Pexels"} can't filter by "${p.color}", so it was left out.`); return; }
      jobs.push(fn().catch((e) => { errors.push({ provider, message: e instanceof ProviderError ? e.message : "Search failed" }); return [] as Photo[]; }));
    };
    run1("unsplash", uk, () => searchUnsplash(providers, uk!, query)); run1("pexels", pk, () => searchPexels(providers, pk!, query));
    const lists = await Promise.all(jobs); const results: Photo[] = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) results.push(l[i]); // interleave the providers
    return { results, errors, notes, page: p.page };
  };
  app.get("/api/images/photos", async (c) => c.json(await searchPhotos(photoQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams)))));
  const findLogos = async (raw: string) => {
    const q = raw.trim().slice(0, 100); if (!q) return fail(400, "Type a company name or website");
    const secret = integKey("logodevSecret"), pub = integKey("logodevPublishable");
    if (!pub) return { results: [] as { name: string; domain: string }[], errors: [{ provider: "setup", message: "Add your Logo.dev publishable key in Integrations to use logos." }] };
    const direct = q.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0]; const out: { name: string; domain: string }[] = []; const errors: { provider: string; message: string }[] = [];
    if (isDomain(direct)) out.push({ name: direct, domain: direct }); // a pasted website needs no search
    if (secret) { try { for (const h of await searchLogos(providers, secret, q)) if (!out.some((x) => x.domain === h.domain)) out.push(h); } catch (e) { errors.push({ provider: "logodev", message: e instanceof ProviderError ? e.message : "Search failed" }); } }
    else if (!isDomain(direct)) errors.push({ provider: "setup", message: "Searching by company name needs your Logo.dev secret key in Integrations. You can still paste a website address (example.com)." });
    return { results: out.slice(0, 24), errors };
  };
  app.get("/api/images/logos", async (c) => c.json(await findLogos(c.req.query("q") ?? "")));
  /** Logo previews go through the server so the Logo.dev token never reaches the browser. */
  app.get("/api/images/logo/:domain", async (c) => {
    const domain = c.req.param("domain").toLowerCase(); const pub = integKey("logodevPublishable");
    if (!isDomain(domain)) return fail(400, "Invalid domain"); if (!pub) return fail(404, "Logo.dev is not configured");
    const url = logoUrl(providers, domain, pub, { greyscale: c.req.query("greyscale") === "1", dark: c.req.query("dark") === "1", size: Number(c.req.query("size") ?? 256) || 256 });
    try { const bytes = await downloadImage(url, (u) => providers.allowedHosts.includes(u.hostname), 2 * 1024 * 1024); return new Response(bytes as BodyInit, { headers: { "Content-Type": imageInfo(bytes)!.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } }); }
    catch (e) { if (e instanceof DownloadError) return fail(e.status === 502 ? 502 : 404, "No logo found for that domain"); throw e; }
  });

  const ImportIn = z.discriminatedUnion("provider", [
    z.object({ provider: z.literal("unsplash"), url: z.string().url(), alt: z.string().max(300).default(""), author: z.string().max(100).default(""), sourceUrl: z.string().max(500).default(""), downloadLocation: z.string().url().optional() }),
    z.object({ provider: z.literal("pexels"), url: z.string().url(), alt: z.string().max(300).default(""), author: z.string().max(100).default(""), sourceUrl: z.string().max(500).default("") }),
    z.object({ provider: z.literal("logodev"), domain: z.string().max(253), greyscale: z.boolean().default(false), dark: z.boolean().default(false), alt: z.string().max(300).default("") }),
    z.object({ provider: z.literal("ghost"), url: z.string().url(), siteId: z.string(), alt: z.string().max(300).default("") }),
  ]);
  /** Copy a picture into the editor's own library so it travels with the theme and never depends on a third party at runtime. */
  const importImage = async (b: z.infer<typeof ImportIn>, by: string) => {
    let url: string; let allow: (u: URL) => boolean; let credit = ""; let source: string = b.provider;
    if (b.provider === "logodev") {
      const pub = integKey("logodevPublishable"); if (!pub) return fail(400, "Add your Logo.dev publishable key in Integrations"); const d = b.domain.toLowerCase(); if (!isDomain(d)) return fail(400, "Invalid domain");
      url = logoUrl(providers, d, pub, { greyscale: b.greyscale, dark: b.dark, size: 512 }); allow = (u) => providers.allowedHosts.includes(u.hostname); credit = `Logo: ${d} (Logo.dev)`;
    } else if (b.provider === "ghost") {
      const site = one("SELECT ghost_url FROM sites WHERE id=?", b.siteId) ?? fail(404, "Site not found"); const origin = new URL(site.ghost_url).origin;
      let target: URL; try { target = new URL(b.url); } catch { return fail(400, "Invalid image URL"); }
      // Ghost stores image addresses with the site's public address (and some, like a cover, may live on another host), which can differ
      // from the address this editor reaches Ghost on. Accept the site's own pictures, and any address Ghost itself lists in its settings.
      const gc = conn(b.siteId); const known = new Set<string>(); let publicOrigin = "";
      try { const st = await ghost.settings(gc); for (const k of ["logo", "icon", "cover_image", "og_image", "twitter_image"]) { const v = (st?.settings ?? []).find((x: any) => x.key === k)?.value; if (typeof v === "string" && v) known.add(v); } } catch { /* settings unreadable: only the site's own origin is accepted */ }
      try { const si = await ghost.site(gc); publicOrigin = new URL(si?.site?.url).origin; } catch { /* no public address */ }
      if (target.origin === origin) { url = b.url; allow = (u) => u.origin === origin; }
      else if (!!publicOrigin && target.origin === publicOrigin && /^\/content\/(images|media)\//.test(target.pathname)) { url = origin + target.pathname + target.search; allow = (u) => u.origin === origin; } // fetch through the address we can reach
      else if (known.has(b.url) && /^https?:$/.test(target.protocol)) { url = b.url; allow = (u) => u.origin === target.origin; }
      else return fail(400, "That image is not on this Ghost site");
      credit = "";
    } else {
      url = b.url; allow = (u) => providers.allowedHosts.includes(u.hostname); credit = b.author ? `Photo by ${b.author} on ${b.provider === "unsplash" ? "Unsplash" : "Pexels"}` : "";
      if (!allow(new URL(url))) return fail(400, "That image host is not allowed");
    }
    let bytes: Uint8Array; try { bytes = await downloadImage(url, allow); } catch (e) { if (e instanceof DownloadError) return fail(e.status, e.message); throw e; }
    const opt = await optimizeImage(bytes);
    const stored = { ...storeAsset(opt.bytes, { alt: b.alt, credit, source }), optimized: opt.changed ? { before: opt.before, after: opt.after, resized: opt.resized } : undefined };
    if (b.provider === "unsplash" && b.downloadLocation) { // Unsplash asks API users to report each use (non-fatal)
      const k = integKey("unsplash"); try { const u = new URL(b.downloadLocation); if (k && u.origin === new URL(providers.unsplashApi).origin) await fetch(u.href, { headers: { Authorization: `Client-ID ${k}` }, signal: AbortSignal.timeout(5000) }); } catch { /* best effort */ }
    }
    audit(by, "image.imported", { provider: b.provider, file: stored.file });
    return stored;
  };
  app.post("/api/images/import", async (c) => { const stored = await importImage(ImportIn.parse(await c.req.json()), actor(c)); return c.json(stored, stored.existing ? 200 : 201); });

  /** Where each library image is used, found by scanning every theme's current settings. */
  const assetUsage = () => {
    const usage = new Map<string, { themeId: string; themeName: string; page: string; sectionId: string; section: string }[]>();
    for (const r of q("SELECT t.id AS id, t.name AS name, h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head")) {
      const doc = JSON.parse(r.doc) as Theme; const where: [string, Section][] = [["header", doc.header], ["footer", doc.footer], ...Object.entries(doc.pages).flatMap(([pg, list]) => (list as Section[]).map((x) => [pg, x] as [string, Section]))];
      for (const [page, sec] of where) for (const m of JSON.stringify(sec.settings).matchAll(/asset:([a-f0-9]{8,64}\.[a-z0-9]{2,5})/g)) {
        const arr = usage.get(m[1]) ?? []; if (!arr.some((u) => u.sectionId === sec.id && u.themeId === r.id)) arr.push({ themeId: r.id, themeName: r.name, page, sectionId: sec.id, section: sec.type }); usage.set(m[1], arr);
      }
    }
    return usage;
  };
  const listImages = (termRaw: string, visible: string[]) => {
    const use = assetUsage(); const term = termRaw.trim().toLowerCase(); const seen = new Set(visible); // where a picture is used is only shown for themes the caller can see
    return (q("SELECT * FROM assets WHERE mime LIKE 'image/%' ORDER BY created DESC").map((r) => ({ ...assetView(r), usage: (use.get(r.file) ?? []).filter((u) => seen.has(u.themeId)) })).filter((x) => !term || `${x.alt} ${x.credit} ${x.source}`.toLowerCase().includes(term)));
  };
  app.get("/api/images", (c) => c.json(listImages(c.req.query("q") ?? "", access.visibleThemeIds(principalOf(c)))));
  const fileParam = (c: Context) => { const f = c.req.param("file") ?? ""; if (!/^[a-f0-9]{8,64}\.[a-z0-9]{2,5}$/.test(f) || !one("SELECT 1 FROM assets WHERE file=? AND mime LIKE 'image/%'", f)) fail(404, "Image not found"); return f; };
  app.patch("/api/images/:file", async (c) => { const f = fileParam(c); const b = z.object({ alt: z.string().max(300) }).parse(await c.req.json()); run("UPDATE assets SET alt=? WHERE file=?", b.alt.trim(), f); return c.json(assetView(one("SELECT * FROM assets WHERE file=?", f)!)); });
  app.delete("/api/images/:file", (c) => {
    const f = fileParam(c); const use = assetUsage().get(f) ?? [];
    if (use.length && c.req.query("force") !== "1") return c.json({ error: `This image is used on ${use.length} section${use.length > 1 ? "s" : ""}. Remove it from your pages first, or delete it anyway.`, code: "in_use", usage: use }, 409);
    run("DELETE FROM assets WHERE file=?", f); try { unlinkSync(join(assetDir, f)); } catch { /* already gone */ }
    audit(actor(c), "image.deleted", { file: f, wasUsed: use.length > 0 }); return c.json({ ok: true });
  });
  app.post("/api/images/:file/describe", async (c) => {
    const f = fileParam(c); const a = readAsset(f)!; if (a.bytes.length > 5 * 1024 * 1024) return fail(413, "This image is too large to describe (5 MB max)");
    const mime = MIME_BY_EXT[a.ext] ?? "image/png"; const dataUrl = `data:${mime};base64,${Buffer.from(a.bytes).toString("base64")}`;
    try {
      const alt = cleanAlt(await describeImage(llmConfig(), dataUrl));
      if (!alt) return fail(502, "The model returned nothing usable");
      return c.json({ alt });
    } catch (e) { if (e instanceof LlmError) return fail(502, `${e.message} (describing images needs a model that can see pictures)`); throw e; }
  });

  return { readAsset, storeAsset, storeFont, integKey, searchPhotos, findLogos, importImage, listImages, ImportIn, photoQuery, integState };
}
