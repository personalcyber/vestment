import type { Context, Hono } from "hono";
import { z } from "zod";
import { headingCommands, imageInfo, uid, type PageType, type Theme } from "@ghost-editor/core";
import { ghost, type GhostConn } from "./ghost.ts";
import { HttpError, fail } from "./errors.ts";
import { cleanSuggestion, LIMITS, runAudit, suggestRedirect, type Report } from "./audit.ts";
import { buildFixReport, fixReportMarkdown } from "./auditReport.ts";
import { cleanAlt } from "./images.ts";
import { LlmError, describeImage, simpleCompletion, type LlmConfig } from "./llm.ts";
import { lexicalImages, parseLexical, planHeadings, setLexicalAlts } from "./postfix.ts";

type Row = Record<string, any>;
/** An http(s) address as written, or empty. Used for sharing images chosen by an audit fix and by the bulk editor. */
export const httpImage = (v: string) => { try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ""; } catch { return ""; } };

type Deps = {
  app: Hono; actor: (c: Context) => string;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown) => void; now: () => number;
  conn: (siteId: string) => GhostConn; staffToken: (siteId: string) => string | undefined; llmConfig: () => LlmConfig;
  loadTheme: (id: string) => { row: Row; doc: Theme }; applyCommands: (id: string, commands: unknown[], by: string) => unknown;
};

/**
 * SEO audit of a connected site: start and read audits, draft fixes with the model, and apply approved fixes (to Ghost settings, to the linked
 * theme, or inside a post's own content). Nothing is written until the owner approves. Returns what the services layer needs to run an audit.
 */
export function mountAuditRoutes(d: Deps) {
  const { app, actor, q, one, run, audit, now, conn, staffToken, llmConfig, loadTheme, applyCommands } = d;
  // ---------- SEO / site audit (FR-SEO-01..04) ----------
  const auditRunning = new Set<string>();
  const loadAudit = (id: string): { row: Row; report?: Report; error?: string } => {
    const row = one("SELECT * FROM audits WHERE id=?", id) ?? fail(404, "Audit not found");
    return { row, report: row.report ? (JSON.parse(row.report) as Report) : undefined, error: row.error ?? undefined };
  };
  const auditView = (id: string, full = true) => {
    const { row, report, error } = loadAudit(id);
    return { id: row.id, siteId: row.site_id, status: row.status, progress: { done: row.done, total: row.total }, error, created: row.created, summary: report?.summary, ...(full ? { report } : {}) };
  };
  const startAudit = (siteId: string, by: string) => {
    const site = one("SELECT * FROM sites WHERE id=?", siteId) ?? fail(404, "Site not found");
    if (auditRunning.has(siteId)) return fail(409, "An audit is already running for this site");
    const id = uid(); auditRunning.add(siteId);
    run("INSERT INTO audits(id,site_id,status,created) VALUES(?,?,'running',?)", id, siteId, now());
    const done = (async () => {
      try {
        const r = await runAudit(site.ghost_url, { onProgress: (d, t) => run("UPDATE audits SET done=?, total=? WHERE id=?", d, t, id) });
        run("UPDATE audits SET status='done', report=? WHERE id=?", JSON.stringify(r), id);
        audit(by, "audit.done", { siteId, id, fix: r.summary.fix, improve: r.summary.improve });
      } catch (e) { run("UPDATE audits SET status='failed', error=? WHERE id=?", (e as Error).message.slice(0, 300), id); }
      finally { auditRunning.delete(siteId); // keep the 10 most recent audits per site
        run("DELETE FROM audits WHERE site_id=? AND id NOT IN (SELECT id FROM audits WHERE site_id=? ORDER BY created DESC LIMIT 10)", siteId, siteId); }
    })();
    return { id, done };
  };
  app.post("/api/sites/:id/audit", (c) => { const a = startAudit(c.req.param("id"), actor(c)); a.done.catch(() => {}); return c.json(auditView(a.id, false), 202); });
  app.get("/api/sites/:id/audits", (c) => c.json(q("SELECT id FROM audits WHERE site_id=? ORDER BY created DESC LIMIT 10", c.req.param("id")).map((r) => auditView(r.id, false))));
  app.get("/api/audits/:id", (c) => c.json(auditView(c.req.param("id"))));
  // A download for an agent or harness: every open finding with the page's current text and what to do about it. Built from the saved audit only.
  app.get("/api/audits/:id/export", (c) => {
    const { row, report } = loadAudit(c.req.param("id"));
    if (!report) return fail(409, "This audit has not finished, so there is nothing to export yet.");
    const vm = q("SELECT path,count,last,referrer,kind,page FROM missing WHERE site_id=? ORDER BY count DESC, last DESC LIMIT 50", row.site_id) as { path: string; count: number; last: number; referrer?: string; kind?: string; page?: string }[];
    const f = buildFixReport(report, false, vm); const json = c.req.query("format") === "json";
    const host = new URL(report.siteUrl).hostname.replace(/[^a-z0-9.-]/gi, "-");
    c.header("Content-Type", json ? "application/json; charset=utf-8" : "text/markdown; charset=utf-8");
    c.header("Content-Disposition", `attachment; filename="seo-fix-report-${host}.${json ? "json" : "md"}"`);
    audit(actor(c), "audit.export", { auditId: row.id, items: f.items.length });
    return c.body(json ? JSON.stringify(f, null, 2) : fixReportMarkdown(f));
  });

  const FIX_MAX = { title: LIMITS.titleMax, meta_description: LIMITS.descMax, site_description: LIMITS.descMax, og_image: 500, redirect: 300 } as const;
  const issueOf = (report: Report, id: string) => report.issues.find((i) => i.id === id);
  /** AI drafts text for fixable issues. Nothing is written anywhere until the owner approves and applies it. */
  app.post("/api/audits/:id/suggest", async (c) => {
    const b = z.object({ issueIds: z.array(z.string()).min(1).max(20) }).parse(await c.req.json());
    const { report, row } = loadAudit(c.req.param("id")); if (!report) return fail(409, "The audit has not finished");
    const cfg = llmConfig(); const out: { issueId: string; value?: string; current?: string; error?: string }[] = [];
    const home = report.pages.find((p) => p.type === "home");
    for (const id of b.issueIds) {
      const issue = issueOf(report, id); if (!issue || !issue.fixable) { out.push({ issueId: id, error: "This issue can't be fixed with AI text" }); continue; }
      const pg = report.pages.find((p) => p.url === issue.url);
      const kind = issue.fixable; if (kind === "post_alt" || kind === "post_heading") { out.push({ issueId: id, error: "Use the post fix for this one" }); continue; } const max = FIX_MAX[kind];
      if (kind === "redirect") { // no AI: the closest page the site really serves, only when the match is convincing
        const m = suggestRedirect(issue.url, report.pages); out.push(m ? { issueId: id, value: m.to, current: "" } : { issueId: id, error: "No page on the site looks like a match. You can type where it should go." }); continue;
      }
      if (kind === "og_image") { // no AI: use a picture the site already has (its cover, then logo, then icon), for the owner to approve
        try { const st = await ghost.settings(conn(row.site_id)); const get = (k: string) => httpImage(String((st?.settings ?? []).find((x: any) => x.key === k)?.value ?? "")); const pick = get("cover_image") || get("logo") || get("icon");
          out.push(pick ? { issueId: id, value: pick, current: "" } : { issueId: id, error: "The site has no cover image, logo or icon to use. Upload one in Ghost's settings first." }); }
        catch (e) { out.push({ issueId: id, error: e instanceof HttpError ? e.message : "Could not read the site's settings" }); }
        continue;
      }
      const system = "You write concise SEO metadata for web pages. Reply with ONLY the requested text: no quotes, no label, no explanation. Use only facts that appear in the page content provided. Never invent features, prices, statistics, names or claims. Write in the same language as the page.";
      const user = `Write a ${kind === "title" ? "page title" : kind === "site_description" ? "site description (what the site is and who it is for)" : "meta description"} of at most ${max} characters${kind === "title" ? "" : " (aim for " + LIMITS.descMin + "–" + max + ")"}.\n\nSite description: ${home?.description || "(none)"}\nPage URL path: ${pg?.path ?? new URL(issue.url).pathname}\nPage heading: ${pg?.h1 || "(none)"}\nCurrent ${kind === "title" ? "title" : "description"}: ${issue.detail || "(none)"}\n${pg?.type === "tag" || pg?.type === "author" ? `This page lists posts${pg.type === "author" ? " by one author" : " under one tag"}; describe what they cover, based on the titles and excerpts below.\n` : ""}Page content:\n${pg?.excerpt || home?.excerpt || "(not available)"}`;
      try { const raw = await simpleCompletion(cfg, system, user); const value = cleanSuggestion(raw, kind); out.push(value ? { issueId: id, value, current: issue.detail } : { issueId: id, error: "The model returned nothing usable" }); }
      catch (e) { out.push({ issueId: id, error: e instanceof LlmError ? e.message : "Could not draft this" }); if (e instanceof LlmError) break; }
    }
    audit(actor(c), "audit.suggest", { auditId: row.id, count: b.issueIds.length });
    return c.json({ suggestions: out });
  });
  /** Heading problems live in the theme, not in Ghost: fix them in the linked theme (one undo step), live on the next deploy. */
  app.post("/api/audits/:id/heading-fix", async (c) => {
    const b = z.object({ issueId: z.string() }).parse(await c.req.json()); const { report, row } = loadAudit(c.req.param("id")); if (!report) return fail(409, "The audit has not finished");
    const issue = issueOf(report, b.issueId); if (!issue || (issue.code !== "h1_missing" && issue.code !== "h1_multiple")) return fail(400, "This isn't a heading problem");
    if (!(["home", "posts", "post", "page", "tag", "author"] as string[]).includes(issue.type)) return fail(400, `Heading levels on ${issue.type} pages can't be fixed here`);
    const theme = one("SELECT id FROM themes WHERE site_id=? ORDER BY updated DESC LIMIT 1", row.site_id); if (!theme) return fail(400, "No theme is linked to this site, so there is nothing to change.");
    const { commands, notes } = headingCommands(loadTheme(theme.id as string).doc, issue.type as PageType, issue.code);
    if (!commands.length) return fail(409, "Nothing in the theme explains this heading. It may come from a post's own content or a section that has no heading level.");
    applyCommands(theme.id as string, commands, actor(c)); issue.resolved = true; run("UPDATE audits SET report=? WHERE id=?", JSON.stringify(report), row.id);
    audit(actor(c), "audit.heading", { auditId: row.id, themeId: theme.id, changed: commands.length }); return c.json({ ok: true, notes });
  });
  /** Write approved text to Ghost. The server maps each issue to the exact Ghost field; the client only supplies the text. */
  app.post("/api/audits/:id/apply", async (c) => {
    const b = z.object({ fixes: z.array(z.object({ issueId: z.string(), value: z.string().trim().min(1).max(500) })).min(1).max(50) }).parse(await c.req.json());
    const { report, row } = loadAudit(c.req.param("id")); if (!report) return fail(409, "The audit has not finished");
    const gc = conn(row.site_id); const sid = row.site_id as string; const results: { issueId: string; ok: boolean; error?: string }[] = [];
    for (const f of b.fixes) {
      const issue = issueOf(report, f.issueId);
      try {
        if (!issue || !issue.fixable) throw new Error("This issue can't be fixed automatically");
        if (issue.fixable === "post_alt" || issue.fixable === "post_heading") throw new Error("Use the post fix for this one"); const max = FIX_MAX[issue.fixable]; if (f.value.length > max) throw new Error(`Too long: ${f.value.length}/${max} characters`);
        const field = issue.fixable === "title" ? "meta_title" : "meta_description";
        if (issue.fixable === "redirect") {
          const theme = one("SELECT id FROM themes WHERE site_id=? ORDER BY updated DESC LIMIT 1", sid); if (!theme) throw new Error("No theme is linked to this site, so there is nowhere to keep the redirect.");
          let from: string; try { from = new URL(issue.url).pathname; } catch { throw new Error("This address can't be redirected"); }
          if (!/^(\/|https?:\/\/)\S*$/.test(f.value)) throw new Error("Send visitors to a path like /new-page/ or a full http(s) address");
          const cur = loadTheme(theme.id as string).doc.redirects ?? [];
          applyCommands(theme.id as string, [{ op: "setRedirects", redirects: [...cur.filter((r) => r.from !== from), { from, to: f.value, permanent: true }] }], actor(c));
        } else if (issue.fixable === "og_image") { const img = httpImage(f.value); if (!img) throw new Error("The sharing image must be an http(s) address"); await ghost.putSettings(gc, { og_image: img }, staffToken(sid)); }
        else if (issue.fixable === "site_description") await ghost.putSettings(gc, { description: f.value }, staffToken(sid));
        else if (issue.type === "home") await ghost.putSettings(gc, { [field]: f.value }, staffToken(sid));
        else if ((issue.type === "post" || issue.type === "page" || issue.type === "tag" || issue.type === "author") && issue.slug) {
          const kind = issue.type === "post" ? "posts" : issue.type === "page" ? "pages" : issue.type === "author" ? "users" : "tags";
          const ent = await ghost.findBySlug(gc, kind, issue.slug); if (!ent) throw new Error(`“${issue.slug}” is not a ${kind === "users" ? "author" : kind.slice(0, -1)} in Ghost, so there is nothing to write to. A page that only your theme produces (such as a blog index) gets its description from the theme`);
          await ghost.updateEntity(gc, kind, ent, { [field]: f.value });
        } else throw new Error(`Fixing ${issue.type} pages isn't supported`);
        issue.resolved = true; results.push({ issueId: f.issueId, ok: true });
      } catch (e) { results.push({ issueId: f.issueId, ok: false, error: (e as Error).message }); }
    }
    run("UPDATE audits SET report=? WHERE id=?", JSON.stringify(report), row.id);
    audit(actor(c), "audit.apply", { auditId: row.id, ok: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }); // not the text itself
    return c.json({ results });
  });

  // ---------- fixes inside a post's own content (alt text on its images, heading levels) ----------
  // The page's body is written in Ghost, not in the theme, so these edit the post's Lexical document. Only missing descriptions are filled and
  // only heading levels change; every other card and word is left as it is. Nothing is written until the owner presses Apply.
  const postIssue = (auditId: string, issueId: string) => {
    const { report, row } = loadAudit(auditId); if (!report) return fail(409, "The audit has not finished");
    const issue = issueOf(report, issueId); if (!issue || (issue.fixable !== "post_alt" && issue.fixable !== "post_heading") || !issue.slug || (issue.type !== "post" && issue.type !== "page")) return fail(400, "This isn't a fix inside a post");
    return { report, row, issue, kind: (issue.type === "post" ? "posts" : "pages") as "posts" | "pages", sid: row.site_id as string };
  };
  const loadBody = async (sid: string, kind: "posts" | "pages", slug: string) => {
    const ent = await ghost.getWithLexical(conn(sid), kind, slug); if (!ent) return fail(404, `“${slug}” was not found in Ghost`);
    const doc = parseLexical(ent.lexical); if (!doc) return fail(409, "This post was written in an older editor format (or has no content Ghost can edit this way). Fix it in Ghost's editor.");
    return { ent, doc };
  };
  app.post("/api/audits/:id/post-fix/plan", async (c) => {
    const b = z.object({ issueId: z.string() }).parse(await c.req.json()); const { issue, kind, sid } = postIssue(c.req.param("id"), b.issueId);
    const { doc } = await loadBody(sid, kind, issue.slug!);
    if (issue.fixable === "post_heading") return c.json({ kind: "heading", changes: planHeadings(doc).changes });
    return c.json({ kind: "alt", images: lexicalImages(doc).filter((i) => !i.alt.trim()).map((i) => i.src) });
  });
  // Describe the post's pictures with a model that can see them. Only pictures served by the site itself are fetched.
  app.post("/api/audits/:id/post-fix/suggest-alt", async (c) => {
    const b = z.object({ issueId: z.string(), srcs: z.array(z.string().max(2000)).min(1).max(10) }).parse(await c.req.json()); const { row } = postIssue(c.req.param("id"), b.issueId);
    const origin = new URL(one("SELECT ghost_url FROM sites WHERE id=?", row.site_id)!.ghost_url as string).origin; const cfg = llmConfig();
    const out: { src: string; value?: string; error?: string }[] = [];
    for (const src of b.srcs) {
      let u: URL; try { u = new URL(src.replace(/^__GHOST_URL__/, origin), origin); } catch { out.push({ src, error: "Not a usable address" }); continue; }
      if (u.origin !== origin) { out.push({ src, error: "This picture is hosted elsewhere, so it is not fetched. Type its description." }); continue; }
      try {
        const r = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw new Error(`The site answered ${r.status}`);
        const bytes = new Uint8Array(await r.arrayBuffer()); if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("The picture is too large to describe (5 MB max)");
        const info = imageInfo(bytes); if (!info) throw new Error("That isn't a picture the model can read");
        const alt = cleanAlt(await describeImage(cfg, `data:${info.mime};base64,${Buffer.from(bytes).toString("base64")}`)); out.push(alt ? { src, value: alt } : { src, error: "The model returned nothing usable" });
      } catch (e) { if (e instanceof LlmError) return fail(502, `${e.message} (describing pictures needs a model that can see them)`); out.push({ src, error: (e as Error).message }); }
    }
    return c.json({ suggestions: out });
  });
  app.post("/api/audits/:id/post-fix/apply", async (c) => {
    const b = z.object({ issueId: z.string(), alts: z.array(z.object({ src: z.string().max(2000), alt: z.string().trim().min(1).max(250) })).max(20).optional() }).parse(await c.req.json());
    const { report, row, issue, kind, sid } = postIssue(c.req.param("id"), b.issueId);
    const { ent, doc } = await loadBody(sid, kind, issue.slug!); let next = doc; let changed = 0;
    if (issue.fixable === "post_heading") { const r = planHeadings(doc); next = r.doc; changed = r.changes.length; }
    else { const r = setLexicalAlts(doc, new Map((b.alts ?? []).map((a) => [a.src, a.alt.replace(/\s+/g, " ")]))); next = r.doc; changed = r.changed; }
    if (!changed) return fail(409, "Nothing needed changing (it may already be fixed in Ghost).");
    await ghost.updateEntity(conn(sid), kind, ent, { lexical: JSON.stringify(next) });
    issue.resolved = true; run("UPDATE audits SET report=? WHERE id=?", JSON.stringify(report), row.id);
    audit(actor(c), "audit.post_fix", { auditId: row.id, what: issue.fixable, changed }); // not the text
    return c.json({ ok: true, changed });
  });

  return { startAudit, loadAudit };
}
