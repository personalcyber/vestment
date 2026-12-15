import type { Context, Hono } from "hono";
import { randomBytes } from "node:crypto";
import { fieldNames, uid, type Section, type Theme } from "@ghost-editor/core";
import { sha256 } from "./crypto.ts";
import { clientIpOf, type TrustProxy } from "./clientip.ts";
import { ghost, GhostError, type GhostConn } from "./ghost.ts";
import { fail } from "./errors.ts";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";

type Row = Record<string, any>;
type Deps = {
  app: Hono; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown) => void; now: () => number;
  kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
  trustProxy: TrustProxy; publicBase?: string; loadTheme: (id: string) => { row: Row; doc: Theme }; conn: (siteId: string) => GhostConn;
};

/**
 * Forms, waitlists and RSVPs, plus the visitor-facing beacon for missing pages: the public endpoints (/f/:formId, /e/missing, origin-checked,
 * size-capped, rate-limited) and the signed-in routes that read, export and delete what people sent. Returns what other modules need.
 */
export function mountFormsRoutes(d: Deps) {
  const { app, access, principalOf, actor, q, one, run, audit, now, kvGet, kvSet, trustProxy, publicBase, loadTheme, conn } = d;
  // ---------- forms & waitlists (FR-FORM, FR-WL) ----------
  // A deployed Ghost theme is static, so forms post here. This is the ONLY public write endpoint: it is origin-checked,
  // size-capped, rate-limited, honeypot-guarded, and validates against the form's own definition.
  const FORM_TYPES = ["form", "contact", "waitlist", "rsvp", "reservation", "appointment", "quote-request", "callback-request"];
  const MAX_FORM_BODY = 20 * 1024; const MAX_SUBMISSIONS = 10_000;
  /** Submissions per minute: per address, per address per form, and across all addresses for one form. */
  const LIMIT_IP = 30, LIMIT_IP_FORM = 5, LIMIT_FORM = 60;
  type FormDef = { themeId: string; siteId: string | null; section: Section };
  const eachSection = (doc: Theme): Section[] => [doc.header, doc.footer, ...Object.values(doc.pages).flat()];
  // Every form in every theme's current version, found in one pass and reused until a theme is saved, undone, relinked or deleted
  // (all of which change themes.head, themes.site_id or the set of ids), so junk requests don't parse every theme document.
  let formCache: { stamp: string; forms: Map<string, FormDef> } | undefined;
  const formStamp = () => String(one("SELECT group_concat(id || ':' || head || ':' || ifnull(site_id, ''), ',') AS s FROM themes ORDER BY id")?.s ?? "");
  const formMap = (): Map<string, FormDef> => {
    const stamp = formStamp(); if (formCache?.stamp === stamp) return formCache.forms;
    const forms = new Map<string, FormDef>();
    for (const r of q("SELECT t.id AS id, t.site_id AS site_id, h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head ORDER BY t.created, t.id")) {
      for (const sec of eachSection(JSON.parse(r.doc) as Theme)) { const id = sec.settings.formId as string; if (FORM_TYPES.includes(sec.type) && /^f_[a-f0-9]{20}$/.test(id ?? "") && !forms.has(id)) forms.set(id, { themeId: r.id, siteId: r.site_id, section: sec }); }
    }
    formCache = { stamp, forms }; return forms;
  };
  const findForm = (formId: string): FormDef | undefined => /^f_[a-f0-9]{20}$/.test(formId) ? formMap().get(formId) : undefined;
  /** The fields a form actually accepts, exactly as the theme renders them. */
  const formFields = (sec: Section): { name: string; label: string; type: string; required: boolean; options: string[] }[] => {
    const st = sec.settings as any;
    const defs: { label: string; type: string; required?: boolean; options?: string[] }[] = sec.type === "waitlist"
      ? [...(st.askName ? [{ label: "Name", type: "text", required: false }] : []), { label: "Email", type: "email", required: true }] : (st.fields ?? []);
    const names = fieldNames(defs);
    return defs.map((f, i) => ({ name: names[i], label: f.label, type: f.type, required: !!f.required, options: f.options ?? [] }));
  };
  /** Every form in every theme's current version, with the site it belongs to (digests and notifications). */
  const listForms = (): { formId: string; title: string; type: string; siteId: string | null; siteName: string; labels: Record<string, string> }[] => {
    const out: ReturnType<typeof listForms> = [];
    for (const r of q("SELECT t.site_id AS site_id, s.name AS site_name, h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head LEFT JOIN sites s ON s.id=t.site_id ORDER BY t.created, t.id")) {
      for (const sec of eachSection(JSON.parse(r.doc) as Theme).filter((x) => FORM_TYPES.includes(x.type))) {
        const formId = sec.settings.formId as string; if (!/^f_[a-f0-9]{20}$/.test(formId ?? "") || out.some((o) => o.formId === formId)) continue;
        out.push({ formId, title: String((sec.settings as any).title ?? ""), type: sec.type, siteId: r.site_id ?? null, siteName: r.site_name ?? "Not linked to a site", labels: Object.fromEntries(formFields(sec).map((f) => [f.name, f.label])) });
      }
    }
    return out;
  };
  const ipSalt = () => { let v = kvGet("ip_salt"); if (!v) { v = randomBytes(16).toString("hex"); kvSet("ip_salt", v); } return v; };
  const clientIp = (c: Context): string => clientIpOf(c, trustProxy);
  // Counters live in SQLite (fixed one-minute windows) so a restart doesn't reset them. The upsert only counts attempts that are let through.
  let lastPurge = 0;
  const limited = (key: string, max: number, windowMs = 60_000) => {
    const t = now(); const win = Math.floor(t / windowMs);
    if (t - lastPurge > windowMs) { lastPurge = t; run("DELETE FROM rate_hits WHERE win < ?", win - 5); }
    return !one("INSERT INTO rate_hits(key,win,n) VALUES(?,?,1) ON CONFLICT(key,win) DO UPDATE SET n=n+1 WHERE n<? RETURNING n", key, win, max);
  };
  /** Counts a refused attempt per form and day ("*" when the form is not yet known). */
  const blocked = (formId: string, kind: "rate_limited" | "honeypot") =>
    run("INSERT INTO form_blocked(form_id,day,kind,n) VALUES(?,?,?,1) ON CONFLICT(form_id,day,kind) DO UPDATE SET n=n+1", formId, new Date(now()).toISOString().slice(0, 10), kind);
  const allowedOrigins = () => new Set<string>([...q("SELECT ghost_url FROM sites").map((r) => { try { return new URL(r.ghost_url).origin; } catch { return ""; } }), ...(publicBase ? [new URL(publicBase).origin] : [])]);
  /** Origin policy: no Origin header (curl, plain form posts in some browsers) is fine; a browser origin must be a connected site or this editor. */
  const originOk = (c: Context) => { const o = c.req.header("origin"); if (!o || o === "null") return true; let host: string; try { host = new URL(o).host; } catch { return false; } return allowedOrigins().has(o) || host === c.req.header("host"); };
  const cors = (c: Context) => { const o = c.req.header("origin"); if (o && originOk(c)) { c.header("Access-Control-Allow-Origin", o); c.header("Vary", "Origin"); c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); c.header("Access-Control-Allow-Headers", "Content-Type, Accept"); c.header("Access-Control-Max-Age", "600"); } };
  app.options("/f/:formId", (c) => { if (!originOk(c)) return c.body(null, 403); cors(c); return c.body(null, 204); });
  // ---------- missing pages (FR-API-02): the theme's 404 page tells us which addresses visitors could not find ----------
  const MAX_MISSING = 2000;
  const siteByOrigin = (o: string) => q("SELECT id, ghost_url FROM sites").find((r) => { try { return new URL(r.ghost_url as string).origin === o; } catch { return false; } });
  app.options("/e/missing", (c) => { if (!originOk(c)) return c.body(null, 403); cors(c); return c.body(null, 204); });
  app.post("/e/missing", async (c) => {
    // Always answer 204: a visitor's browser never learns whether anything was recorded.
    const o = c.req.header("origin"); const site = o ? siteByOrigin(o) : undefined; if (!site) return c.body(null, 204);
    cors(c); if (limited(`m:${clientIp(c)}`, LIMIT_IP)) return c.body(null, 204);
    if (Number(c.req.header("content-length") ?? 0) > 2048) return c.body(null, 204);
    let b: any; try { b = JSON.parse(new TextDecoder().decode(new Uint8Array(await c.req.raw.arrayBuffer()).slice(0, 2048))); } catch { return c.body(null, 204); }
    const path = typeof b?.path === "string" ? b.path.split(/[?#]/)[0].slice(0, 300) : ""; if (!/^\/[^\s\u0000-\u001f]*$/.test(path) || path.startsWith("/ghost/") || path === "/") return c.body(null, 204);
    let ref = ""; try { const u = new URL(String(b?.ref ?? "")); if (/^https?:$/.test(u.protocol)) ref = u.origin.slice(0, 200); } catch { /* none */ }
    // A missing picture/file reported by a page of the site: say which page uses it (a path only, never a query).
    const kind = b?.kind === "asset" ? "asset" : "page"; let page = ""; if (kind === "asset" && typeof b?.page === "string") { const pg = b.page.split(/[?#]/)[0].slice(0, 300); if (/^\/[^\s\u0000-\u001f]*$/.test(pg)) page = pg; }
    const t = now(); const have = one("SELECT 1 FROM missing WHERE site_id=? AND path=?", site.id, path);
    if (have) run("UPDATE missing SET count=count+1, last=?, referrer=CASE WHEN ?<>'' THEN ? ELSE referrer END, page=CASE WHEN ?<>'' THEN ? ELSE page END WHERE site_id=? AND path=?", t, ref, ref, page, page, site.id, path);
    else if (((one("SELECT COUNT(*) AS n FROM missing WHERE site_id=?", site.id)?.n as number) ?? 0) < MAX_MISSING) run("INSERT INTO missing(site_id,path,count,first,last,referrer,kind,page) VALUES(?,?,?,?,?,?,?,?)", site.id, path, 1, t, t, ref, kind, page);
    return c.body(null, 204);
  });
  /** Who ships this address: the theme (its own files and the routes it creates) or somebody else (Ghost, code injection, a plugin, the post itself). */
  const THEME_PATHS = new Set(["/assets/css/screen.css", "/assets/js/main.js", "/assets/icon.svg", "/site.webmanifest/", "/site.webmanifest", "/llms.txt/", "/llms.txt", "/rss/", "/blog/rss/"]);
  const sourceOf = (path: string, kind: string) => kind === "asset" && path.startsWith("/assets/") && !THEME_PATHS.has(path) ? "other" : "theme";
  const missingFor = (sid: string, since = 0, limit = 100) => q("SELECT path,count,first,last,referrer,kind,page FROM missing WHERE site_id=? AND last>? ORDER BY count DESC, last DESC LIMIT ?", sid, since, Math.min(Math.max(limit, 1), 500)).map((r) => ({ ...r, source: sourceOf(String(r.path), String(r.kind)) }));
  // Drop the rows that no longer 404 (the cause was fixed): ask the site itself, one HEAD request per path, never following redirects off-site.
  app.post("/api/sites/:id/missing/recheck", async (c) => {
    const sid = c.req.param("id")!; const site = one("SELECT ghost_url FROM sites WHERE id=?", sid) ?? fail(404, "Site not found");
    let origin: string; try { origin = new URL(String(site.ghost_url)).origin; } catch { return c.json({ cleared: 0 }); }
    const rows = q("SELECT path FROM missing WHERE site_id=? ORDER BY count DESC, last DESC LIMIT 50", sid); let cleared = 0;
    await Promise.all(rows.map(async (r) => {
      try { const res = await fetch(origin + String(r.path), { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5000) }); if (res.status >= 200 && res.status < 400) { run("DELETE FROM missing WHERE site_id=? AND path=?", sid, r.path); cleared++; } }
      catch { /* unreachable: keep the row */ }
    }));
    if (cleared) audit(actor(c), "missing.rechecked", { siteId: sid, cleared });
    return c.json({ cleared });
  });
  app.get("/api/sites/:id/missing", (c) => { const sid = c.req.param("id"); one("SELECT 1 FROM sites WHERE id=?", sid) ?? fail(404, "Site not found"); return c.json(missingFor(sid, 0, Number(c.req.query("limit") ?? 50) || 50)); });
  app.delete("/api/sites/:id/missing", (c) => { const sid = c.req.param("id"); const path = c.req.query("path"); if (path) run("DELETE FROM missing WHERE site_id=? AND path=?", sid, path); else run("DELETE FROM missing WHERE site_id=?", sid); audit(actor(c), "missing.cleared", { siteId: sid, one: !!path }); return c.json({ ok: true }); });
  app.get("/api/v1/missing-pages", (c) => { const sid = c.req.query("siteId") ?? ""; access.assert(principalOf(c), "site.view", sid); one("SELECT 1 FROM sites WHERE id=?", sid) ?? fail(404, "Site not found"); return c.json({ items: missingFor(sid, Number(c.req.query("since") ?? 0) || 0, Number(c.req.query("limit") ?? 100) || 100) }); });
  app.options("/f/:formId/count", (c) => { if (!originOk(c)) return c.body(null, 403); cors(c); return c.body(null, 204); });

  const readFormBody = async (c: Context): Promise<Record<string, string> | { error: string; status: number }> => {
    const len = Number(c.req.header("content-length") ?? 0); if (len > MAX_FORM_BODY) return { error: "Request too large", status: 413 };
    // Read as a stream and stop at the cap, so a chunked body is never buffered whole.
    const parts: Uint8Array[] = []; let size = 0; const reader = c.req.raw.body?.getReader();
    while (reader) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_FORM_BODY) { await reader.cancel().catch(() => {}); return { error: "Request too large", status: 413 }; } parts.push(value); }
    const buf = new Uint8Array(size); let off = 0; for (const p of parts) { buf.set(p, off); off += p.length; }
    const type = (c.req.header("content-type") ?? "").toLowerCase(); const text = new TextDecoder().decode(buf); const out: Record<string, string> = {};
    try {
      if (type.includes("application/json")) { const j = JSON.parse(text); if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("bad"); for (const [k, v] of Object.entries(j)) if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = String(v); }
      else if (type.includes("application/x-www-form-urlencoded")) new URLSearchParams(text).forEach((v, k) => { out[k] = v; });
      else if (type.includes("multipart/form-data")) { const fd = await new Response(buf, { headers: { "content-type": type } }).formData(); fd.forEach((v, k) => { if (typeof v === "string") out[k] = v; }); }
      else return { error: "Unsupported content type", status: 415 };
    } catch { return { error: "Could not read the form data", status: 400 }; }
    return out;
  };
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const validate = (fields: ReturnType<typeof formFields>, data: Record<string, string>) => {
    const clean: Record<string, string> = {}; const errors: Record<string, string> = {};
    for (const f of fields) {
      let v = String(data[f.name] ?? "").trim().slice(0, 2001);
      if (v.length > 2000) { errors[f.name] = "Too long"; continue; }
      if (f.type === "checkbox") v = v === "yes" || v === "on" || v === "true" ? "yes" : "";
      if (!v) { if (f.required) errors[f.name] = `${f.label} is required`; clean[f.name] = ""; continue; }
      if (f.type === "email" && (v.length > 254 || !EMAIL.test(v))) errors[f.name] = "Enter a valid email address";
      else if (f.type === "tel" && !/^[0-9+()\-.\s]{5,30}$/.test(v)) errors[f.name] = "Enter a valid phone number";
      else if (f.type === "date" && !(/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))) errors[f.name] = "Enter a valid date";
      else if (f.type === "time" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) errors[f.name] = "Enter a valid time";
      else if (f.type === "number" && !(/^\d{1,6}$/.test(v) && Number(v) >= 1)) errors[f.name] = "Enter a whole number";
      else if (f.type === "select" && !f.options.includes(v)) errors[f.name] = "Choose one of the options";
      clean[f.name] = v;
    }
    return { clean, errors };
  };
  const wantsJson = (c: Context) => /json/i.test(c.req.header("accept") ?? "") || /json/i.test(c.req.header("content-type") ?? "");
  const esc2 = (t: string) => t.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

  app.post("/f/:formId", async (c) => {
    if (!originOk(c)) return c.json({ error: "Origin not allowed" }, 403);
    cors(c); const formId = c.req.param("formId"); const ip = clientIp(c);
    const tooMany = (form: string) => { blocked(form, "rate_limited"); c.header("Retry-After", "60"); return c.json({ error: "Too many submissions. Please wait a minute and try again." }, 429); };
    if (limited(`ip:${ip}`, LIMIT_IP)) return tooMany("*");
    const form = findForm(formId); if (!form) return c.json({ error: "This form is no longer available" }, 404);
    if (limited(`f:${ip}:${formId}`, LIMIT_IP_FORM) || limited(`g:${formId}`, LIMIT_FORM)) return tooMany(formId);
    const raw = await readFormBody(c); if ("error" in raw) return c.json({ error: raw.error }, raw.status as any);
    const st = form.section.settings as any; const ok = (extra: Record<string, unknown> = {}) => ({ ok: true, message: String(st.successMessage ?? "Thanks!"), ...extra });
    const respond = (extra: Record<string, unknown> = {}) => {
      if (wantsJson(c)) return c.json(ok(extra));
      if (st.redirectUrl && /^(https?:\/\/|\/)/.test(st.redirectUrl)) return c.redirect(st.redirectUrl, 303);
      return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Thank you</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Thank you</h1><p>${esc2(String(st.successMessage ?? "Your message has been sent."))}</p><p>You can close this tab or go back to the site.</p></body>`);
    };
    if (raw._hp) { blocked(formId, "honeypot"); return respond(); } // a bot filled the hidden field: look successful, store nothing
    const fields = formFields(form.section); const { clean, errors } = validate(fields, raw);
    if (Object.keys(errors).length) return c.json({ error: Object.values(errors)[0], fields: errors }, 400);
    const total = (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", formId)?.n as number) ?? 0;
    if (total >= MAX_SUBMISSIONS) return c.json({ error: "This form is not accepting more submissions" }, 429);
    const id = uid(); const ipHash = sha256(ipSalt() + ip).slice(0, 16);
    if (form.section.type === "waitlist") {
      const email = clean[fields.find((f) => f.type === "email")!.name].toLowerCase();
      const dup = one("SELECT position FROM submissions WHERE form_id=? AND email=?", formId, email); if (dup) return respond({ position: dup.position as number }); // already on the list: no duplicate, no second member
      const position = total + 1; run("INSERT INTO submissions(id,form_id,theme_id,data,email,position,member_status,ip_hash,created) VALUES(?,?,?,?,?,?,?,?,?)", id, formId, form.themeId, JSON.stringify(clean), email, position, "pending", ipHash, now());
      let status = "no_site";
      if (form.siteId) { try { await ghost.createMember(conn(form.siteId), { email, name: clean.name, label: String(st.memberLabel ?? "") }); status = "created"; } catch (e) { status = e instanceof GhostError && /already exists/i.test(e.message) ? "exists" : "failed"; } }
      run("UPDATE submissions SET member_status=? WHERE id=?", status, id);
      return respond({ position });
    }
    run("INSERT INTO submissions(id,form_id,theme_id,data,email,position,member_status,ip_hash,created) VALUES(?,?,?,?,?,NULL,NULL,?,?)", id, formId, form.themeId, JSON.stringify(clean), Object.entries(clean).find(([k]) => fields.find((f) => f.name === k)?.type === "email")?.[1]?.toLowerCase() ?? null, ipHash, now());
    return respond();
  });
  /** Public signup count, only when the section opted in with "show count". */
  app.get("/f/:formId/count", (c) => {
    if (!originOk(c)) return c.json({ error: "Origin not allowed" }, 403); cors(c);
    if (limited(`cnt:${clientIp(c)}`, 120)) return c.json({ error: "Too many requests" }, 429);
    const form = findForm(c.req.param("formId")); c.header("Cache-Control", "public, max-age=30");
    if (!form || form.section.type !== "waitlist" || !(form.section.settings as any).showCount) return c.json({ count: null });
    return c.json({ count: (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", form.section.settings.formId as string)?.n as number) ?? 0 });
  });

  // ---- owner-only: see, export and delete what people sent ----
  app.get("/api/config", (c) => c.json({ publicUrl: publicBase ?? null }));
  app.get("/api/themes/:id/forms", (c) => {
    const { doc } = loadTheme(c.req.param("id"));
    return c.json(eachSection(doc).filter((x) => FORM_TYPES.includes(x.type)).map((x) => ({ formId: x.settings.formId, sectionId: x.id, type: x.type, title: String((x.settings as any).title ?? ""), count: (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", x.settings.formId as string)?.n as number) ?? 0 })));
  });
  const formParam = (c: Context) => { const f = c.req.param("formId") ?? ""; if (!/^f_[a-f0-9]{20}$/.test(f)) fail(404, "Form not found"); return f; };
  app.get("/api/forms/:formId/submissions", (c) => {
    const f = formParam(c); const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 100) || 100, 1), 500); const offset = Math.max(Number(c.req.query("offset") ?? 0) || 0, 0);
    const def = findForm(f); const total = (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", f)?.n as number) ?? 0;
    const items = q("SELECT id,data,position,member_status,created FROM submissions WHERE form_id=? ORDER BY created DESC, id LIMIT ? OFFSET ?", f, limit, offset).map((r) => ({ id: r.id, data: JSON.parse(r.data), position: r.position, memberStatus: r.member_status, created: r.created }));
    return c.json({ total, items, fields: def ? formFields(def.section).map((x) => ({ name: x.name, label: x.label })) : [] });
  });
  const csvCell = (v: unknown) => { let s = v === null || v === undefined ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }; // formula-injection safe
  app.get("/api/forms/:formId/export.csv", (c) => {
    const f = formParam(c); const def = findForm(f); const rows = q("SELECT data,position,member_status,created FROM submissions WHERE form_id=? ORDER BY created", f);
    const cols = def ? formFields(def.section) : [...new Set(rows.flatMap((r) => Object.keys(JSON.parse(r.data))))].map((n) => ({ name: n, label: n }));
    const isWl = def?.section.type === "waitlist";
    const lines = [["Submitted", ...(isWl ? ["Position", "Ghost member"] : []), ...cols.map((x) => x.label)].map(csvCell).join(",")];
    for (const r of rows) { const d = JSON.parse(r.data); lines.push([new Date(r.created).toISOString(), ...(isWl ? [r.position, r.member_status] : []), ...cols.map((x) => d[x.name] ?? "")].map(csvCell).join(",")); }
    audit(actor(c), "form.exported", { formId: f, rows: rows.length });
    return new Response("﻿" + lines.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${f}.csv"`, "X-Content-Type-Options": "nosniff" } });
  });
  app.delete("/api/forms/:formId/submissions/:sid", (c) => { const f = formParam(c); run("DELETE FROM submissions WHERE form_id=? AND id=?", f, c.req.param("sid")); audit(actor(c), "form.entry.deleted", { formId: f }); return c.json({ ok: true }); });
  app.delete("/api/forms/:formId/submissions", (c) => { const f = formParam(c); const n = (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", f)?.n as number) ?? 0; run("DELETE FROM submissions WHERE form_id=?", f); audit(actor(c), "form.cleared", { formId: f, removed: n }); return c.json({ removed: n }); });

  return { FORM_TYPES, eachSection, findForm, listForms, ipSalt, formParam, missingFor };
}
