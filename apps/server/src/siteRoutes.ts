import type { Context, Hono } from "hono";
import { z } from "zod";
import { uid } from "@ghost-editor/core";
import { decrypt, encrypt } from "./crypto.ts";
import { ghost, normalizeGhostUrl, checkStaffToken, type GhostConn } from "./ghost.ts";
import { fail } from "./errors.ts";
import { mapLiveData } from "./livedata.ts";
import { newId } from "./users.ts";
import { INTERNAL_TAG, TOPIC_TAG, samplePosts } from "./sample.ts";
import { LlmError, describeImage, draftExcerpt, draftPost, simpleCompletion, type LlmConfig } from "./llm.ts";
import { cleanExcerpt, cleanPostHtmlReport, findPlaceholders, MAX_REFERENCES, MAX_WEB_REFERENCES, TITLE_MAX, trimReferences, type PostReference } from "./postDraft.ts";
import { createHmac, timingSafeEqual } from "node:crypto";
import { checkResearchUrlResolved } from "./urlGuard.ts";
import { FirecrawlError, httpUrl, webRead, webSearch, type FirecrawlConfig } from "./firecrawl.ts";
import { copyContent } from "./copyContent.js";
import { applyBulk, undoBulk, plan as planBulk, describeChanges, seoProblems, EXCERPT_MAX, SEO_LIMITS, type BulkChanges, type BulkItemResult, type SeoValues } from "./bulkContent.js";
import { cleanAlt } from "./images.ts";
import { cleanSuggestion, LIMITS } from "./audit.ts";
import { httpImage } from "./auditRoutes.ts";
import { imageInfo, markerOf, parseMenu } from "@ghost-editor/core";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";

type Row = Record<string, any>;
type Deps = {
  app: Hono; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string; kek: Buffer;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown, outcome?: "ok" | "denied" | "failed") => void; now: () => number;
  staffToken: (siteId: string) => string | undefined; llmConfig: () => LlmConfig; firecrawl: () => FirecrawlConfig | undefined;
};

/**
 * Connected Ghost sites and what can be done to them without opening Ghost Admin: add, change, test and remove a connection, live data for the
 * preview, site settings, bulk editing and copying of posts and pages, and sample content. Returns the connection lookup and a few helpers
 * that themes, deploys and the services layer need.
 */
export function mountSiteRoutes(d: Deps) {
  const { app, access, principalOf, actor, kek, q, one, run, audit, now, staffToken, llmConfig } = d;
  // ---------- sites (Ghost connections) ----------
  const siteView = (r: Row) => ({ id: r.id, name: r.name, ghostUrl: r.ghost_url, hasAdminKey: !!r.admin_key_enc, hasStaffToken: !!r.staff_token_enc, created: r.created });
  const conn = (siteId: string): GhostConn => {
    const r = one("SELECT * FROM sites WHERE id=?", siteId) ?? fail(404, "Site not found");
    return { url: r.ghost_url, adminKey: decrypt(kek, r.admin_key_enc, `site:${r.id}:admin`), staffToken: r.staff_token_enc ? decrypt(kek, r.staff_token_enc, `site:${r.id}:staff`) : undefined };
  };
  const SiteIn = z.object({ name: z.string().min(1).max(80), ghostUrl: z.string().min(1), adminKey: z.string().regex(/^[0-9a-f]+:[0-9a-f]+$/i, "Admin API key looks like <id>:<secret>"), staffToken: z.string().max(512).optional() });
  app.get("/api/sites", (c) => { const ok = new Set(access.visibleSiteIds(principalOf(c))); return c.json(q("SELECT * FROM sites ORDER BY created").filter((r) => ok.has(r.id)).map(siteView)); });
  app.post("/api/sites", async (c) => {
    const b = SiteIn.parse(await c.req.json());
    const id = uid();
    let url: string; try { url = normalizeGhostUrl(b.ghostUrl); } catch (e: any) { return fail(400, e.message); }
    run("INSERT INTO sites(id,name,ghost_url,admin_key_enc,staff_token_enc,created) VALUES(?,?,?,?,?,?)", id, b.name, url,
      encrypt(kek, b.adminKey, `site:${id}:admin`), b.staffToken ? encrypt(kek, b.staffToken, `site:${id}:staff`) : null, now());
    audit(actor(c), "site.created", { id, url });
    return c.json(siteView(one("SELECT * FROM sites WHERE id=?", id)!), 201);
  });
  app.patch("/api/sites/:id", async (c) => {
    const id = c.req.param("id"); one("SELECT 1 FROM sites WHERE id=?", id) ?? fail(404, "Site not found");
    const b = SiteIn.partial().parse(await c.req.json());
    if (b.name) run("UPDATE sites SET name=? WHERE id=?", b.name, id);
    if (b.ghostUrl) { try { run("UPDATE sites SET ghost_url=? WHERE id=?", normalizeGhostUrl(b.ghostUrl), id); } catch (e: any) { fail(400, e.message); } }
    if (b.adminKey) run("UPDATE sites SET admin_key_enc=? WHERE id=?", encrypt(kek, b.adminKey, `site:${id}:admin`), id);
    if (b.staffToken !== undefined) run("UPDATE sites SET staff_token_enc=? WHERE id=?", b.staffToken ? encrypt(kek, b.staffToken, `site:${id}:staff`) : null, id);
    audit(actor(c), "site.updated", { id, keyChanged: !!b.adminKey || b.staffToken !== undefined });
    return c.json(siteView(one("SELECT * FROM sites WHERE id=?", id)!));
  });
  app.delete("/api/sites/:id", (c) => { run("DELETE FROM sites WHERE id=?", c.req.param("id")); run("DELETE FROM kv WHERE key IN (?,?,?,?)", `smtp:site:${c.req.param("id")}`, `smtp_pass:site:${c.req.param("id")}`, `slack:site:${c.req.param("id")}`, `mattermost:site:${c.req.param("id")}`); // the site's own mail server goes with it
    audit(actor(c), "site.deleted", { id: c.req.param("id") }); return c.json({ ok: true }); });
  app.post("/api/sites/:id/test", async (c) => {
    const gc = conn(c.req.param("id")); const s = await ghost.site(gc);
    return c.json({ ok: true, title: s?.site?.title, version: s?.site?.version, staff: gc.staffToken ? await checkStaffToken(gc.url, gc.staffToken) : null });
  });

  // ---------- live Ghost data for the preview (FR-GH-02) ----------
  const liveCache = new Map<string, { at: number; data: ReturnType<typeof mapLiveData> }>();
  const liveData = async (siteId: string, fresh = false) => {
    const hit = liveCache.get(siteId);
    if (hit && !fresh && now() - hit.at < 60_000) return hit.data;
    const c = conn(siteId);
    const [p, st, recs] = await Promise.all([ghost.posts(c), ghost.settings(c).catch(() => ({})), ghost.recommendations(c).catch(() => [])]);
    const data = mapLiveData(c.url, p, st, recs); liveCache.set(siteId, { at: now(), data }); return data;
  };
  app.get("/api/sites/:id/preview-data", async (c) => {
    const d = await liveData(c.req.param("id"), true);
    return c.json({ posts: d.posts.length, title: d.site.title, navigation: d.navigation.length });
  });

  // ---------- Ghost site settings without opening Ghost Admin (FR-GH-09) ----------
  const GS_KEYS = ["title", "description", "accent_color", "twitter", "facebook", "codeinjection_head", "codeinjection_foot"] as const;
  const GhostSettingsIn = z.object({
    title: z.string().max(150), description: z.string().max(200),
    accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb"),
    twitter: z.string().regex(/^(@?[A-Za-z0-9_]{1,15})?$/, "a handle like @name"),
    facebook: z.string().regex(/^[A-Za-z0-9._-]{0,50}$/, "a page name, not a URL"),
    codeinjection_head: z.string().max(65000), codeinjection_foot: z.string().max(65000),
  }).partial();
  app.get("/api/sites/:id/ghost-settings", async (c) => {
    const st = await ghost.settings(conn(c.req.param("id")));
    const out: Record<string, string> = {};
    for (const k of [...GS_KEYS, "icon", "logo", "cover_image"]) { const v = (st?.settings ?? []).find((x: any) => x.key === k)?.value; out[k] = typeof v === "string" ? v : ""; }
    return c.json(out);
  });
  /** Whether the connected site can take Ghost tips and donations (Stripe connected, Tips and donations on). null means Ghost did not say, so the editor shows the plain note instead of a warning. */
  app.get("/api/sites/:id/donations-status", async (c) => {
    const st = await ghost.settings(conn(c.req.param("id")));
    const rows: any[] = st?.settings ?? [];
    const has = (k: string) => rows.some((x) => x.key === k), val = (k: string) => rows.find((x) => x.key === k)?.value;
    const stripe = has("stripe_connect_account_id") ? String(val("stripe_connect_account_id") ?? "").trim() !== "" : null;
    const don = has("donations_enabled") ? val("donations_enabled") !== false && val("donations_enabled") !== "false" : null;
    return c.json({ stripe, donations: don });
  });
  /** Copy posts, pages and tags from another connected site into this one (the destination), uploading their pictures. Skips what already exists unless told to replace. */
  app.post("/api/sites/:id/copy-content", async (c) => {
    const id = c.req.param("id"); const b = z.object({ fromSiteId: z.string().min(1), posts: z.boolean().default(true), pages: z.boolean().default(true), tags: z.boolean().default(true), replaceExisting: z.boolean().default(false) }).parse(await c.req.json());
    if (b.fromSiteId === id) return fail(400, "Choose a different site to copy from");
    access.assert(principalOf(c), "site.view", b.fromSiteId); const from = conn(b.fromSiteId); const to = conn(id);
    let report; try { report = await copyContent(from, to, b); } catch (e) { return fail(502, `Could not copy: ${(e as Error).message}`); }
    audit(actor(c), "site.content_copied", { from: b.fromSiteId, to: id, created: report.created, replaced: report.replaced, skipped: report.skipped.length, images: report.images.copied });
    return c.json(report);
  });
  // ---- Bulk editor for the live site's posts and pages: tags, access (visibility and tiers), status and featured. Review first, apply, and undo. ----
  const BulkBody = z.object({
    kind: z.enum(["posts", "pages"]), ids: z.array(z.string().min(1).max(64)).min(1).max(500),
    changes: z.object({
      tags: z.object({ add: z.array(z.string().max(191)).max(50).optional(), remove: z.array(z.string().max(191)).max(50).optional(), set: z.array(z.string().max(191)).max(50).optional() }).optional(),
      visibility: z.object({ value: z.enum(["public", "members", "paid", "tiers"]), tierIds: z.array(z.string().max(64)).max(50).optional() }).optional(),
      status: z.enum(["published", "draft"]).optional(), featured: z.boolean().optional(),
      excerpts: z.record(z.string().max(64), z.string().max(EXCERPT_MAX)).refine((r) => Object.keys(r).length <= 500, "Too many excerpts").optional(),
      seo: z.record(z.string().max(64), z.object({ meta_title: z.string().max(300).optional(), meta_description: z.string().max(500).optional(), og_image: z.string().max(500).optional(), image_alt: z.string().max(125).optional() })).refine((r) => Object.keys(r).length <= 500, "Too many SEO changes").optional(),
    }).refine((c) => c.tags || c.visibility || c.status || c.featured !== undefined || (c.excerpts && Object.keys(c.excerpts).length) || (c.seo && Object.keys(c.seo).length), "Choose at least one change"),
  });
  app.get("/api/sites/:id/content", async (c) => {
    const gc = conn(c.req.param("id")); const kind = c.req.query("kind") === "pages" ? "pages" : "posts";
    try {
      const [items, tags, tiers] = await Promise.all([ghost.listContent(gc, kind), ghost.tagList(gc), ghost.tierList(gc)]);
      return c.json({ kind, items: items.map((e) => ({ id: String(e.id), title: String(e.title ?? ""), slug: String(e.slug ?? ""), status: String(e.status ?? ""), visibility: String(e.visibility ?? "public"), featured: !!e.featured, excerpt: String(e.custom_excerpt ?? ""), metaTitle: String(e.meta_title ?? ""), metaDescription: String(e.meta_description ?? ""), ogImage: String(e.og_image ?? ""), featureImage: String(e.feature_image ?? ""), imageAlt: String(e.feature_image_alt ?? ""), seo: seoProblems(e), tags: (e.tags ?? []).map((t: any) => ({ name: String(t.name), slug: String(t.slug), visibility: String(t.visibility ?? "public") })), tiers: (e.tiers ?? []).map((t: any) => String(t.id)), updated_at: e.updated_at ?? null, published_at: e.published_at ?? null, url: e.url ?? "" })), tags: tags.filter((t) => t.visibility === "public").map((t) => ({ name: t.name, slug: t.slug, count: t.count })), tiers });
    } catch (e) { return fail(502, `Could not read the site's ${kind}: ${(e as Error).message}`); }
  });
  /** What the changes would do to each chosen item, worked out from what is on the site right now. Writes nothing. */
  app.post("/api/sites/:id/content-bulk/preview", async (c) => {
    const gc = conn(c.req.param("id")); const b = BulkBody.parse(await c.req.json());
    try {
      const known = await ghost.tagList(gc); const tiers = await ghost.tierList(gc); const names = new Map(tiers.map((t) => [t.id, t.name])); const rows: any[] = [];
      for (const id of b.ids) { const e = await ghost.getContent(gc, b.kind, id); if (!e) { rows.push({ id, title: id, slug: "", missing: true, changes: [] }); continue; } const p = planBulk(e, b.changes as BulkChanges, known, names); rows.push({ id, title: String(e.title ?? ""), slug: String(e.slug ?? ""), status: String(e.status ?? ""), changes: p.changes }); }
      return c.json({ summary: describeChanges(b.changes as BulkChanges, names), rows, willChange: rows.filter((r) => r.changes.length).length, unchanged: rows.filter((r) => !r.changes.length && !r.missing).length, missing: rows.filter((r) => r.missing).length });
    } catch (e) { return fail(400, (e as Error).message); }
  });
  /** Apply the changes to the live site, one item at a time, and keep what each item was so the batch can be undone. */
  app.post("/api/sites/:id/content-bulk", async (c) => {
    const id = c.req.param("id"); const gc = conn(id); const b = BulkBody.parse(await c.req.json());
    let rep; try { rep = await applyBulk(gc, b.kind, b.ids, b.changes as BulkChanges); } catch (e) { return fail(502, `Could not update the site: ${(e as Error).message}`); }
    const names = new Map((await ghost.tierList(gc)).map((t) => [t.id, t.name])); const summary = describeChanges(b.changes as BulkChanges, names); const batchId = newId("bk");
    if (rep.changed.length) run("INSERT INTO bulk_changes(id,site_id,kind,actor,created,summary,items) VALUES(?,?,?,?,?,?,?)", batchId, id, b.kind, actor(c), now(), summary, JSON.stringify(rep.changed));
    audit(actor(c), "site.content_bulk", { siteId: id, kind: b.kind, summary, changed: rep.changed.length, unchanged: rep.unchanged, failed: rep.failed.length, batch: rep.changed.length ? batchId : null }, rep.failed.length && !rep.changed.length ? "failed" : "ok");
    return c.json({ batchId: rep.changed.length ? batchId : null, summary, changed: rep.changed.map((x) => ({ id: x.id, title: x.title, fields: x.fields })), unchanged: rep.unchanged, missing: rep.missing, failed: rep.failed });
  });
  app.get("/api/sites/:id/content-bulk", (c) => c.json(q("SELECT id,kind,actor,created,summary,items,undone FROM bulk_changes WHERE site_id=? ORDER BY created DESC LIMIT 20", c.req.param("id")).map((r: any) => ({ id: r.id, kind: r.kind, actor: r.actor, created: r.created, summary: r.summary, count: (JSON.parse(r.items) as unknown[]).length, undone: !!r.undone }))));
  app.post("/api/sites/:id/content-bulk/:batch/undo", async (c) => {
    const id = c.req.param("id"); const row = q("SELECT kind,items,undone FROM bulk_changes WHERE id=? AND site_id=?", c.req.param("batch"), id)[0] as any;
    if (!row) return fail(404, "That bulk change was not found"); if (row.undone) return fail(409, "That bulk change was already undone");
    let rep; try { rep = await undoBulk(conn(id), row.kind, JSON.parse(row.items) as BulkItemResult[]); } catch (e) { return fail(502, `Could not undo: ${(e as Error).message}`); }
    run("UPDATE bulk_changes SET undone=1 WHERE id=?", c.req.param("batch"));
    audit(actor(c), "site.content_bulk_undone", { siteId: id, batch: c.req.param("batch"), restored: rep.restored, skipped: rep.skipped.length, failed: rep.failed.length });
    return c.json(rep);
  });
  // ---- AI-drafted excerpts for live posts and pages (the text, and the featured image when the model can see pictures) ----
  const stripHtml = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  /** A picture served by the Ghost site itself, as a data URL for a model that can see pictures. Anything else (another host, too big, not an image) gives undefined. */
  const ownImageData = async (gc: GhostConn, image: string): Promise<string | undefined> => {
    try { const own = new Set([new URL(gc.url).origin]); try { own.add(new URL((await ghost.site(gc))?.site?.url).origin); } catch { /* no public address */ }
      const u = new URL(image, gc.url); if (!own.has(u.origin)) return undefined; const r = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(10_000) }); if (!r.ok) return undefined;
      const bytes = new Uint8Array(await r.arrayBuffer()); const info = bytes.byteLength <= 5 * 1024 * 1024 ? imageInfo(bytes) : null; return info ? `data:${info.mime};base64,${Buffer.from(bytes).toString("base64")}` : undefined; } catch { return undefined; }
  };
  const draftFor = async (gc: GhostConn, kind: "posts" | "pages", id: string, cfg: LlmConfig): Promise<{ title: string; draft: string } | { title: string; error: string }> => {
    const src = await ghost.getForExcerpt(gc, kind, id); if (!src) return { title: id, error: "No longer exists" };
    const text = stripHtml(src.html); if (!text && !src.image) return { title: src.title, error: "There is no content to summarise yet" };
    const imageDataUrl = src.image ? await ownImageData(gc, src.image) : undefined;
    const draft = await draftExcerpt(cfg, { title: src.title, text, imageDataUrl, imageAlt: src.imageAlt }); return draft ? { title: src.title, draft } : { title: src.title, error: "The model returned nothing usable" };
  };
  app.post("/api/sites/:id/content-excerpt/draft", async (c) => {
    const gc = conn(c.req.param("id")); const b = z.object({ kind: z.enum(["posts", "pages"]), id: z.string().min(1).max(64) }).parse(await c.req.json());
    try { const r = await draftFor(gc, b.kind, b.id, llmConfig()); if ("error" in r) return fail(422, r.error); return c.json({ draft: r.draft }); } catch (e) { return fail(502, e instanceof LlmError ? `${e.message} (check Account → AI)` : `Could not draft an excerpt: ${(e as Error).message}`); }
  });
  app.post("/api/sites/:id/content-excerpt/drafts", async (c) => {
    const gc = conn(c.req.param("id")); const b = z.object({ kind: z.enum(["posts", "pages"]), ids: z.array(z.string().min(1).max(64)).min(1).max(20), overwrite: z.boolean().default(false) }).parse(await c.req.json()); const cfg = llmConfig();
    const out: { id: string; title: string; current: string; draft?: string; skipped?: string; error?: string }[] = [];
    for (const id of b.ids) {
      let cur: any; try { cur = await ghost.getContent(gc, b.kind, id); } catch (e) { out.push({ id, title: id, current: "", error: (e as Error).message }); continue; }
      if (!cur) { out.push({ id, title: id, current: "", error: "No longer exists" }); continue; }
      const current = String(cur.custom_excerpt ?? ""); if (current.trim() && !b.overwrite) { out.push({ id, title: String(cur.title ?? ""), current, skipped: "already has an excerpt" }); continue; }
      try { const r = await draftFor(gc, b.kind, id, cfg); out.push("error" in r ? { id, title: String(cur.title ?? ""), current, error: r.error } : { id, title: String(cur.title ?? ""), current, draft: r.draft }); }
      catch (e) { if (e instanceof LlmError && !out.some((x) => x.draft)) return fail(502, `${e.message} (check Account → AI)`); out.push({ id, title: String(cur.title ?? ""), current, error: (e as Error).message }); }
    }
    return c.json({ drafts: out });
  });
  // ---- post creator: the AI writes a first draft (title, excerpt, body with placeholders); Vestment saves it to Ghost as a DRAFT and nothing else ----
  // Publishing, scheduling and sending as a newsletter are not offered here or anywhere in the editor: they happen on the Ghost site. The body schemas are strict, so a request that names a status, publish date or newsletter is refused.
  // Posts and pages from the site itself, offered as background for the AI. Only titles, addresses and status are listed here; the text is read when the draft is written.
  app.get("/api/sites/:id/post-draft/references", async (c) => {
    const gc = conn(c.req.param("id")); const kind = c.req.query("kind") === "pages" ? "pages" : "posts"; const q = String(c.req.query("q") ?? "").trim().toLowerCase().slice(0, 100);
    try { const items = (await ghost.listContent(gc, kind)).filter((e) => !q || String(e.title ?? "").toLowerCase().includes(q)).slice(0, 40);
      return c.json({ kind, items: items.map((e) => ({ id: String(e.id), title: String(e.title ?? ""), status: String(e.status ?? ""), url: String(e.url ?? ""), updated: String(e.updated_at ?? "") })) });
    } catch (e) { return fail(502, `Could not read the site's ${kind}: ${(e as Error).message}`); }
  });
  const MAX_WEB = MAX_WEB_REFERENCES;
  // Only a page that a search returned can be read: each result carries a signature that this server made, so a typed-in address (an internal host, say) is refused.
  const webSig = (url: string) => createHmac("sha256", kek).update(`post-draft-web:${url}`).digest("base64url");
  const webSigOk = (url: string, sig: string) => { const a = Buffer.from(webSig(url)), b = Buffer.from(sig); return a.length === b.length && timingSafeEqual(a, b); };
  app.get("/api/sites/:id/post-draft/research", (c) => { conn(c.req.param("id")); return c.json({ enabled: !!d.firecrawl(), max: MAX_WEB }); });
  app.post("/api/sites/:id/post-draft/research", async (c) => {
    conn(c.req.param("id")); const cfg = d.firecrawl(); if (!cfg) return fail(400, "Web research is not set up. An admin can add the Firecrawl server under Integrations");
    const b = z.object({ query: z.string().trim().min(3, "Type what to look up").max(200) }).strict().parse(await c.req.json());
    try { return c.json({ results: (await webSearch(cfg, b.query)).map((r) => ({ ...r, sig: webSig(r.url) })) }); } catch (e) { if (e instanceof FirecrawlError) return fail(502, e.message); throw e; }
  });
  // A pasted address is not a search result, so it has no signature yet. It gets one only after it passes the same kind of check a search result implies: a public http(s) address.
  app.post("/api/sites/:id/post-draft/research/url", async (c) => {
    conn(c.req.param("id")); if (!d.firecrawl()) return fail(400, "Web research is not set up. An admin can add the Firecrawl server under Integrations");
    const b = z.object({ url: z.string().trim().min(4, "Paste a web address").max(2000) }).strict().parse(await c.req.json());
    const r = await checkResearchUrlResolved(b.url); if (!r.ok) return fail(400, r.reason);
    const u = new URL(r.url); return c.json({ result: { title: u.hostname + (u.pathname === "/" ? "" : u.pathname), url: r.url, description: "", sig: webSig(r.url) } });
  });
  app.post("/api/sites/:id/post-draft/generate", async (c) => {
    const gc = conn(c.req.param("id"));
    const b = z.object({ brief: z.string().trim().min(10, "Describe the post in a sentence or two").max(4000), audience: z.string().trim().max(200).optional(), tone: z.string().trim().max(100).optional(), length: z.enum(["short", "medium", "long"]).default("medium"),
      references: z.array(z.object({ kind: z.enum(["posts", "pages"]), id: z.string().min(1).max(64) }).strict()).max(MAX_REFERENCES, `Choose at most ${MAX_REFERENCES} references`).default([]),
      web: z.array(z.object({ url: z.string().trim().max(2000), sig: z.string().max(100) }).strict()).max(MAX_WEB, `Choose at most ${MAX_WEB} web pages`).default([]) }).strict().parse(await c.req.json());
    let siteTitle: string | undefined; try { siteTitle = String((await ghost.site(gc))?.site?.title ?? "") || undefined; } catch { /* the title only adds context */ }
    const references: PostReference[] = []; const skipped: string[] = [];
    let readErr: Error | undefined;
    const got = await Promise.all(b.references.map(async (r) => { try { const e = await ghost.getForReference(gc, r.kind, r.id); const text = e ? stripHtml(e.html) : ""; return e && text ? { ref: { title: e.title, url: e.url, text } as PostReference } : { skip: e?.title || r.id }; } catch (err) { readErr ??= err as Error; return { skip: r.id }; } }));
    for (const g of got) { if (g.ref) references.push(g.ref); else skipped.push(g.skip!); }
    if (b.references.length && !references.length && readErr && !b.web.length) return fail(502, `Could not read the chosen posts from Ghost: ${readErr.message}`); // every read failed: say why, instead of writing without the context
    const fc = d.firecrawl();
    if (b.web.length) {
      if (!fc) return fail(400, "Web research is not set up. An admin can add the Firecrawl server under Integrations");
      const read = await Promise.all(b.web.map(async (w) => { const u = httpUrl(w.url); if (!u || !webSigOk(u, w.sig)) return { skip: w.url.slice(0, 80) }; try { const r = await webRead(fc, u); return r.text ? { ref: { title: r.title, url: r.url, text: r.text } as PostReference } : { skip: r.title }; } catch { return { skip: u }; } }));
      for (const r of read) { if (r.ref) references.push(r.ref); else if (r.skip) skipped.push(r.skip); }
    }
    try { const used = trimReferences(references); return c.json({ draft: await draftPost(llmConfig(), { brief: b.brief, audience: b.audience, tone: b.tone, length: b.length, siteTitle, references: used }), references: used.map((r) => ({ title: r.title, url: r.url })), skipped }); }
    catch (e) { return fail(e instanceof LlmError ? 502 : 500, e instanceof LlmError ? `${e.message} (check Account → AI)` : `Could not draft the post: ${(e as Error).message}`); }
  });
  app.post("/api/sites/:id/post-draft", async (c) => {
    const id = c.req.param("id"); const gc = conn(id);
    const b = z.object({ title: z.string().trim().min(1, "Add a title").max(TITLE_MAX), excerpt: z.string().max(2000).default(""), html: z.string().max(500_000).default("") }).strict().parse(await c.req.json());
    const { html, removed } = cleanPostHtmlReport(b.html); if (!html.replace(/<[^>]+>/g, "").trim()) return fail(400, "Add some text to the post first");
    let r: any; try { r = await ghost.createDraft(gc, { title: b.title, html, custom_excerpt: cleanExcerpt(b.excerpt) || undefined }); } catch (e) { return fail(502, `Ghost did not accept the draft: ${(e as Error).message}`); }
    const post = r?.posts?.[0]; if (!post?.id) return fail(502, "Ghost did not return the new draft");
    if (post.status !== "draft") return fail(502, `Ghost saved the post as “${post.status}” instead of a draft. Open it in Ghost to check it`);
    const placeholders = findPlaceholders(html).length; audit(actor(c), "post.draft_created", { siteId: id, postId: post.id, placeholders });
    return c.json({ id: post.id, status: "draft", title: post.title ?? b.title, editUrl: `${gc.url.replace(/\/+$/, "")}/ghost/#/editor/post/${post.id}`, placeholders, removed }, 201);
  });
  /** AI drafts for the SEO problems of live posts and pages: meta title, meta description, a sharing image (the site's own cover, logo or icon) and alt text for the featured image. Writes nothing. */
  app.post("/api/sites/:id/content-seo/drafts", async (c) => {
    const gc = conn(c.req.param("id")); const b = z.object({ kind: z.enum(["posts", "pages"]), ids: z.array(z.string().min(1).max(64)).min(1).max(10) }).parse(await c.req.json()); const cfg = llmConfig();
    const out: { id: string; title: string; seo?: SeoValues; problems?: string[]; notes?: string[]; skipped?: string; error?: string }[] = []; let siteImage: string | undefined;
    const system = "You write concise SEO metadata for web pages. Reply with ONLY the requested text: no quotes, no label, no explanation. Use only facts that appear in the content provided. Never invent features, prices, statistics, names or claims. Write in the same language as the content.";
    for (const id of b.ids) {
      let cur: any; try { cur = await ghost.getContent(gc, b.kind, id); } catch (e) { out.push({ id, title: id, error: (e as Error).message }); continue; }
      if (!cur) { out.push({ id, title: id, error: "No longer exists" }); continue; }
      const title = String(cur.title ?? ""); const problems = seoProblems(cur); if (!problems.length) { out.push({ id, title, skipped: "no SEO problems" }); continue; }
      const seo: SeoValues = {}; const notes: string[] = [];
      try {
        const src = await ghost.getForExcerpt(gc, b.kind, id); const text = src ? stripHtml(src.html).slice(0, 6000) : ""; const ctx = `Title: ${title}\nExcerpt: ${String(cur.custom_excerpt ?? "") || "(none)"}\n\nContent:\n${text || "(no text)"}`;
        if (problems.includes("title_long") || problems.includes("title_short")) {
          const v = cleanSuggestion(await simpleCompletion(cfg, system, `Write a page title for search results of at most ${LIMITS.titleMax} characters (aim for ${LIMITS.titleMin + 20}–${LIMITS.titleMax}). Keep the main subject of the current title.\n\n${ctx}`), "title");
          if (v && v !== (String(cur.meta_title ?? "").trim() || title)) seo.meta_title = v; else notes.push("could not improve the title");
        }
        if (problems.some((p) => p.startsWith("description_"))) {
          const v = cleanSuggestion(await simpleCompletion(cfg, system, `Write a meta description of at most ${LIMITS.descMax} characters (aim for ${LIMITS.descMin + 50}–${LIMITS.descMax}) that tells a searcher what they will get.\n\n${ctx}`), "meta_description");
          if (v) seo.meta_description = v; else notes.push("the model returned no usable description");
        }
        if (problems.includes("no_image")) {
          if (siteImage === undefined) { try { const st = await ghost.settings(gc); const get = (k: string) => httpImage(String((st?.settings ?? []).find((x: any) => x.key === k)?.value ?? "")); siteImage = get("cover_image") || get("logo") || get("icon"); } catch { siteImage = ""; } }
          if (siteImage) seo.og_image = siteImage; else notes.push("no sharing image: add a featured image, or a cover, logo or icon in Ghost's settings");
        }
        if (problems.includes("alt_missing")) {
          const data = await ownImageData(gc, String(cur.feature_image)); if (!data) notes.push("alt text not drafted: the picture is not on this site, or could not be read");
          else { try { const alt = cleanAlt(await describeImage(cfg, data)); if (alt) seo.image_alt = alt.slice(0, SEO_LIMITS.altMax); else notes.push("the model returned no usable alt text"); } catch (e) { if (e instanceof LlmError && Object.keys(seo).length) notes.push("alt text not drafted: the model cannot see pictures"); else throw e; } }
        }
        out.push({ id, title, seo, problems, notes });
      } catch (e) { if (e instanceof LlmError && !out.some((x) => x.seo && Object.keys(x.seo).length)) return fail(502, `${e.message} (check Account → AI)`); out.push({ id, title, problems, error: (e as Error).message }); }
    }
    return c.json({ drafts: out });
  });
  /** Pictures already on the Ghost site (posts, pages, tags, authors, settings), newest first, so they can be saved to the library and reused. */
  app.get("/api/sites/:id/ghost-library", async (c) => {
    const id = c.req.param("id"); const gc = conn(id); const items = await ghost.library(gc);
    let publicOrigin = ""; try { publicOrigin = new URL((await ghost.site(gc))?.site?.url).origin; } catch { /* no public address */ }
    const own = new Set([new URL(gc.url).origin, publicOrigin].filter(Boolean)); const term = (c.req.query("q") ?? "").trim().toLowerCase();
    return c.json(items.filter((i) => { try { return own.has(new URL(i.url).origin) && /^\/content\/(images|media)\//.test(new URL(i.url).pathname); } catch { return false; } })
      .filter((i) => /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(i.url)).filter((i) => !term || `${i.where} ${i.alt} ${i.url}`.toLowerCase().includes(term)).slice(0, 300));
  });
  // Publication icon, logo and cover (FR-GH-10). The file is checked here (magic bytes, size, icon shape) before Ghost sees it.
  const IMG_KEYS = { icon: "icon", logo: "logo", cover: "cover_image" } as const;
  app.post("/api/sites/:id/ghost-images/:kind", async (c) => {
    const kind = c.req.param("kind") as keyof typeof IMG_KEYS; if (!(kind in IMG_KEYS)) return fail(404, "Unknown image kind");
    const id = c.req.param("id"); const gc = conn(id);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (!buf.length) return fail(400, "Empty upload"); if (buf.length > 5 * 1024 * 1024) return fail(413, "Image too large (5 MB max)");
    const info = imageInfo(buf); if (!info) return fail(415, "Unsupported image type (png, jpeg, gif, webp)");
    const warnings: string[] = [];
    if (kind === "icon") {
      if (info.kind !== "png" && info.kind !== "jpg") return fail(415, "The icon must be a PNG or JPEG");
      if (info.width !== info.height) return fail(400, `The icon must be square (this one is ${info.width}×${info.height})`);
      if (info.width < 60) return fail(400, `The icon is too small (${info.width}px); use at least 60px`);
      if (info.width < 512) warnings.push(`For sharp favicons on every device, upload at least 512×512 (this is ${info.width}×${info.height}).`);
    }
    const url = await ghost.uploadImage(gc, buf, `${kind}.${info.kind === "jpg" ? "jpg" : info.kind}`, info.mime, kind === "icon" ? "icon" : "image");
    await ghost.putSettings(gc, { [IMG_KEYS[kind]]: url }, staffToken(id));
    audit(actor(c), "ghost.image.set", { siteId: id, kind });
    return c.json({ url, width: info.width, height: info.height, warnings });
  });
  app.delete("/api/sites/:id/ghost-images/:kind", async (c) => {
    const kind = c.req.param("kind") as keyof typeof IMG_KEYS; if (!(kind in IMG_KEYS)) return fail(404, "Unknown image kind");
    const id = c.req.param("id"); await ghost.putSettings(conn(id), { [IMG_KEYS[kind]]: "" }, staffToken(id));
    audit(actor(c), "ghost.image.removed", { siteId: id, kind }); return c.json({ ok: true });
  });
  app.put("/api/sites/:id/ghost-settings", async (c) => {
    const id = c.req.param("id"); const b = GhostSettingsIn.parse(await c.req.json());
    const entries = Object.entries(b).filter(([, v]) => v !== undefined) as [string, string][];
    if (!entries.length) return fail(400, "Nothing to change");
    await ghost.putSettings(conn(id), Object.fromEntries(entries), staffToken(id));
    audit(actor(c), "ghost.settings.changed", { siteId: id, keys: entries.map(([k]) => k) }); // never log the values (may hold scripts/keys)
    return c.json({ ok: true, changed: entries.map(([k]) => k) });
  });

  // ---------- sample content (FR-GH-11): add demo posts to judge every page, remove them in one click ----------
  app.get("/api/sites/:id/sample-content", async (c) => c.json({ count: (await ghost.idsByTag(conn(c.req.param("id")), INTERNAL_TAG.slug)).length }));
  app.post("/api/sites/:id/sample-content", async (c) => {
    const id = c.req.param("id"); const gc = conn(id);
    const b = z.object({ count: z.number().int().min(1).max(12).default(6) }).parse(await c.req.json().catch(() => ({})));
    if ((await ghost.idsByTag(gc, INTERNAL_TAG.slug)).length) return fail(409, "Sample content is already on this site. Remove it first to add it again.");
    let created = 0;
    try { for (const p of samplePosts(b.count)) { await ghost.createPublished(gc, { ...p, tags: [TOPIC_TAG, INTERNAL_TAG] }); created++; } }
    catch (e) { return fail(502, `${(e as Error).message} (${created} of ${b.count} sample posts were created; use Remove to clean up)`); }
    audit(actor(c), "sample.added", { siteId: id, created }); return c.json({ created }, 201);
  });
  app.delete("/api/sites/:id/sample-content", async (c) => {
    const id = c.req.param("id"); const gc = conn(id);
    const ids = await ghost.idsByTag(gc, INTERNAL_TAG.slug); let removed = 0;
    for (const pid of ids) { await ghost.deleteEntity(gc, "posts", pid); removed++; }
    // Delete only tags that are unmistakably ours: matching slug AND exact name (never a user's own tag).
    for (const mine of [TOPIC_TAG, INTERNAL_TAG]) { const t = await ghost.findBySlug(gc, "tags", mine.slug); if (t && t.name === mine.name) await ghost.deleteEntity(gc, "tags", t.id); }
    audit(actor(c), "sample.removed", { siteId: id, removed }); return c.json({ removed });
  });

  // Current navigation as stored in Ghost, to start a managed menu from (FR-MN-01).
  app.get("/api/sites/:id/menu", async (c) => {
    const st = await ghost.settings(conn(c.req.param("id")));
    const get = (k: string) => { const v = (st?.settings ?? []).find((x: any) => x.key === k)?.value; try { const a = typeof v === "string" ? JSON.parse(v) : v; return Array.isArray(a) ? a.map((n: any) => ({ label: String(n.label ?? "").slice(0, 60), url: String(n.url ?? "").slice(0, 500) })).filter((n: any) => n.label && n.url) : []; } catch { return []; } };
    return c.json({ navigation: parseMenu(get("navigation")), secondary: parseMenu(get("secondary_navigation")), marker: markerOf(get("navigation")) });
  });

  return { conn, siteView, liveData, GhostSettingsIn };
}
