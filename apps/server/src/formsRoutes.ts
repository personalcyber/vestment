import type { Context, Hono } from "hono";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { fieldNames, uid, type Section, type Theme } from "@ghost-editor/core";
import { sha256 } from "./crypto.ts";
import { checkSolution, makeChallenge, providerFor, RESPONSE_FIELD, verifyRemote, type CaptchaSettings } from "./captcha.ts";
import { clientIpOf, type TrustProxy } from "./clientip.ts";
import { ghost, GhostError, type GhostConn } from "./ghost.ts";
import { fail } from "./errors.ts";
import { confirmEmail, confirmPage, makeConfirmToken, readConfirmToken, MAIL_LIMIT_ADDRESS_DAY, MAIL_LIMIT_FORM_HOUR, MAIL_LIMIT_IP_HOUR, UNCONFIRMED_KEEP } from "./optin.ts";
import type { Access } from "./access.ts";
import type { Principal } from "./auth.ts";

type Row = Record<string, any>;
type Deps = {
  app: Hono; access: Access; principalOf: (c: Context) => Principal; actor: (c: Context) => string;
  q: (sql: string, ...p: any[]) => Row[]; one: (sql: string, ...p: any[]) => Row | undefined; run: (sql: string, ...p: any[]) => unknown;
  audit: (actor: string, action: string, detail?: unknown) => void; now: () => number;
  kvGet: (k: string) => string | undefined; kvSet: (k: string, v: string | null) => unknown;
  trustProxy: TrustProxy; publicBase?: string; loadTheme: (id: string) => { row: Row; doc: Theme }; conn: (siteId: string) => GhostConn;
  /** The site-wide CAPTCHA setup, read when a form is posted so a change applies at once. */
  captchaCfg: () => CaptchaSettings;
  /** Mail for confirmation emails: whether a mail server can send for this site right now, and sending one message. */
  mail: { ready(siteId: string | null): boolean; send(to: string, subject: string, text: string, siteId: string | null): Promise<void> };
};

/**
 * Forms, waitlists and RSVPs, plus the visitor-facing beacon for missing pages: the public endpoints (/f/:formId, /e/missing, origin-checked,
 * size-capped, rate-limited) and the signed-in routes that read, export and delete what people sent. Returns what other modules need.
 */
export const STAGES = ["new", "contacted", "in_progress", "waiting", "done"] as const; export type Stage = typeof STAGES[number];
const STAGE_LABEL: Record<Stage, string> = { new: "New", contacted: "Contacted", in_progress: "In progress", waiting: "Waiting", done: "Done" };
const PRIORITIES = ["low", "normal", "high"];
export function mountFormsRoutes(d: Deps) {
  const { app, access, principalOf, actor, q, one, run, audit, now, kvGet, kvSet, trustProxy, publicBase, loadTheme, conn, captchaCfg, mail } = d;
  // ---------- forms & waitlists (FR-FORM, FR-WL) ----------
  // A deployed Ghost theme is static, so forms post here. This is the ONLY public write endpoint: it is origin-checked,
  // size-capped, rate-limited, honeypot-guarded, and validates against the form's own definition.
  const FORM_TYPES = ["form", "contact", "waitlist", "rsvp", "reservation", "appointment", "quote-request", "callback-request"];
  const MAX_FORM_BODY = 20 * 1024; const MAX_SUBMISSIONS = 10_000;
  const TOKEN_MAX_AGE = 24 * 3600_000;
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
  const listForms = (): { formId: string; title: string; type: string; siteId: string | null; siteName: string; labels: Record<string, string>; floodAt: number }[] => {
    const out: ReturnType<typeof listForms> = [];
    for (const r of q("SELECT t.site_id AS site_id, s.name AS site_name, h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head LEFT JOIN sites s ON s.id=t.site_id ORDER BY t.created, t.id")) {
      for (const sec of eachSection(JSON.parse(r.doc) as Theme).filter((x) => FORM_TYPES.includes(x.type))) {
        const formId = sec.settings.formId as string; if (!/^f_[a-f0-9]{20}$/.test(formId ?? "") || out.some((o) => o.formId === formId)) continue;
        out.push({ formId, title: String((sec.settings as any).title ?? ""), type: sec.type, siteId: r.site_id ?? null, siteName: r.site_name ?? "Not linked to a site", labels: Object.fromEntries(formFields(sec).map((f) => [f.name, f.label])), floodAt: Number((sec.settings as any).notifyFloodAt) || 20 });
      }
    }
    return out;
  };
  const ipSalt = () => { let v = kvGet("ip_salt"); if (!v) { v = randomBytes(16).toString("hex"); kvSet("ip_salt", v); } return v; };
  const clientIp = (c: Context): string => clientIpOf(c, trustProxy);
  // Time-to-submit token: the theme's script asks for one when the page loads and posts it back as _t. It is an HMAC of the form id and the time, so it can't be forged or reused for another form.
  const tokenMac = (formId: string, ts: number) => createHmac("sha256", ipSalt()).update(`t:${formId}:${ts}`).digest("hex").slice(0, 32);
  const makeToken = (formId: string) => { const ts = now(); return `${ts}.${tokenMac(formId, ts)}`; };
  /** "none" (no token), "bad" (forged, for another form or older than a day), or the age of a good token in ms. */
  const readToken = (formId: string, t: unknown): "none" | "bad" | number => {
    if (typeof t !== "string" || !t) return "none"; const m = /^(\d{10,15})\.([a-f0-9]{32})$/.exec(t); if (!m) return "bad";
    const ts = Number(m[1]); const want = Buffer.from(tokenMac(formId, ts)); const got = Buffer.from(m[2]);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return "bad";
    const age = now() - ts; return age < -60_000 || age > TOKEN_MAX_AGE ? "bad" : Math.max(age, 0);
  };
  const countOf = (formId: string, status = "ok") => (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status=?", formId, status)?.n as number) ?? 0;
  /** Entries that count publicly: waitlist signups that are still unconfirmed are left out (they have no position and no Ghost member). */
  const confirmedCount = (formId: string) => (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status='ok' AND (member_status IS NULL OR member_status<>'unconfirmed')", formId)?.n as number) ?? 0;
  const unconfirmedCount = (formId: string) => (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status='ok' AND member_status='unconfirmed'", formId)?.n as number) ?? 0;
  let lastUnconfirmedPurge = 0;
  const purgeUnconfirmed = () => { const t = now(); if (t - lastUnconfirmedPurge < 3600_000) return; lastUnconfirmedPurge = t; run("DELETE FROM submissions WHERE member_status='unconfirmed' AND created<?", t - UNCONFIRMED_KEEP); };
  /** Whether a waitlist can take signups: it needs a mail server for its site and the public address of this editor (for the link in the email). */
  const optinState = (form: FormDef): "ok" | "no_mail" | "no_public_url" => !publicBase ? "no_public_url" : mail.ready(form.siteId) ? "ok" : "no_mail";
  const siteNameOf = (siteId: string | null) => (siteId ? (one("SELECT name FROM sites WHERE id=?", siteId)?.name as string | undefined) : undefined) ?? "the site";
  /** Why an entry looks like spam, or null. Contact-style forms are checked by default; waitlists only when switched on. */
  const spamReason = (form: FormDef, raw: Record<string, string>, clean: Record<string, string>, json: boolean, ipHash: string): string | null => {
    const st = form.section.settings as any; const mode = String(st.spamChecks ?? "auto");
    if (mode === "off" || (mode === "auto" && form.section.type === "waitlist")) return null;
    const tok = readToken(form.section.settings.formId as string, raw._t);
    if (tok === "bad") return "bad_token";
    if (tok === "none") { if (json) return "no_token"; } // a post without script has no token: accepted, flagged only by the other checks
    else if (tok < Number(st.minSeconds ?? 2) * 1000) return "too_fast";
    const links = Object.values(clean).reduce((n, v) => n + (v.match(/https?:\/\/|\bwww\./gi)?.length ?? 0), 0);
    if (links > Number(st.maxLinks ?? 2)) return "links";
    if (one("SELECT 1 FROM submissions WHERE form_id=? AND ip_hash=? AND data=? AND created>?", form.section.settings.formId, ipHash, JSON.stringify(clean), now() - 3600_000)) return "duplicate";
    return null;
  };
  // Counters live in SQLite (fixed one-minute windows) so a restart doesn't reset them. The upsert only counts attempts that are let through.
  // `win` is the window's start in minutes, whatever the window length (a minute, an hour or a day), so one purge covers every kind.
  let lastPurge = 0;
  const limited = (key: string, max: number, windowMs = 60_000) => {
    const t = now(); const win = Math.floor(t / windowMs) * (windowMs / 60_000);
    if (t - lastPurge > 60_000) { lastPurge = t; run("DELETE FROM rate_hits WHERE win < ?", Math.floor(t / 60_000) - 2 * 24 * 60); }
    return !one("INSERT INTO rate_hits(key,win,n) VALUES(?,?,1) ON CONFLICT(key,win) DO UPDATE SET n=n+1 WHERE n<? RETURNING n", key, win, max);
  };
  /** Counts a refused attempt per form and day ("*" when the form is not yet known). */
  const blocked = (formId: string, kind: "rate_limited" | "honeypot" | "captcha") => {
    run("INSERT INTO form_blocked(form_id,day,kind,n) VALUES(?,?,?,1) ON CONFLICT(form_id,day,kind) DO UPDATE SET n=n+1", formId, new Date(now()).toISOString().slice(0, 10), kind);
    // Per minute as well, so a notification can report exactly the attempts since the previous one (pruned by the digest run).
    run("INSERT INTO form_blocked_minute(form_id,minute,kind,n) VALUES(?,?,?,1) ON CONFLICT(form_id,minute,kind) DO UPDATE SET n=n+1", formId, Math.floor(now() / 60_000), kind);
  };
  const allowedOrigins = () => new Set<string>([...q("SELECT ghost_url FROM sites").map((r) => { try { return new URL(r.ghost_url).origin; } catch { return ""; } }), ...(publicBase ? [new URL(publicBase).origin] : [])]);
  /** Origin policy: no Origin header (curl, plain form posts in some browsers) is fine; a browser origin must be a connected site or this editor. */
  const originOk = (c: Context) => { const o = c.req.header("origin"); if (!o || o === "null") return true; let host: string; try { host = new URL(o).host; } catch { return false; } return allowedOrigins().has(o) || host === c.req.header("host"); };
  const cors = (c: Context) => { const o = c.req.header("origin"); if (o && originOk(c)) { c.header("Access-Control-Allow-Origin", o); c.header("Vary", "Origin"); c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); c.header("Access-Control-Allow-Headers", "Content-Type, Accept"); c.header("Access-Control-Max-Age", "600"); } };
  app.options("/f/:formId/t", (c) => { if (!originOk(c)) return c.body(null, 403); cors(c); return c.body(null, 204); });
  app.get("/f/:formId/t", (c) => {
    if (!originOk(c)) return c.json({ error: "Origin not allowed" }, 403); cors(c); c.header("Cache-Control", "no-store");
    const formId = c.req.param("formId"); if (limited(`tk:${clientIp(c)}`, 120)) return c.json({ error: "Too many requests" }, 429);
    if (!findForm(formId)) return c.json({ error: "This form is no longer available" }, 404);
    return c.json({ t: makeToken(formId) });
  });
  // Self-hosted CAPTCHA: a signed proof-of-work challenge for one form. Nothing is stored until it is solved and posted back (then it is recorded once, so it can't be reused).
  app.options("/f/:formId/captcha", (c) => { if (!originOk(c)) return c.body(null, 403); cors(c); return c.body(null, 204); });
  app.get("/f/:formId/captcha", (c) => {
    if (!originOk(c)) return c.json({ error: "Origin not allowed" }, 403); cors(c); c.header("Cache-Control", "no-store");
    const formId = c.req.param("formId"); if (limited(`cc:${clientIp(c)}`, 60)) return c.json({ error: "Too many requests" }, 429);
    const form = findForm(formId); if (!form) return c.json({ error: "This form is no longer available" }, 404);
    if (providerFor((form.section.settings as any).captcha, captchaCfg()) !== "selfhosted") return c.json({ error: "This form does not use a self-hosted check" }, 404);
    return c.json(makeChallenge(ipSalt(), formId, now()));
  });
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
  const THEME_PATHS = new Set(["/assets/css/screen.css", "/assets/js/main.js", "/assets/icon.svg", "/manifest/", "/site.webmanifest/", "/site.webmanifest", "/llms.txt/", "/llms.txt", "/rss/", "/blog/rss/"]);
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
    if (limited(`f:${ip}:${formId}`, LIMIT_IP_FORM) || limited(`g:${formId}`, Number((form.section.settings as any).rateLimitPerMinute ?? LIMIT_FORM) || LIMIT_FORM)) return tooMany(formId);
    if (form.section.type === "waitlist" && optinState(form) !== "ok") return c.json({ error: "Signups are temporarily unavailable. Please try again later." }, 503); // never accept what can't be confirmed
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
    const cap = Number(st.entryCap ?? MAX_SUBMISSIONS) || MAX_SUBMISSIONS;
    // A full form makes room by removing its oldest spam first, so junk can't close it to real visitors.
    if (total >= cap && !one("DELETE FROM submissions WHERE id=(SELECT id FROM submissions WHERE form_id=? AND status='spam' ORDER BY created, id LIMIT 1) RETURNING id", formId)) return c.json({ error: "This form is not accepting more submissions" }, 429);
    const id = uid(); const ipHash = sha256(ipSalt() + ip).slice(0, 16);
    // CAPTCHA (when the form has one). A missing or wrong answer is turned away so a real visitor can try again; only a provider that can't be reached lets the entry through, flagged.
    let capReason: string | null = null;
    const provider = providerFor(st.captcha, captchaCfg());
    if (provider) {
      const retry = () => { blocked(formId, "captcha"); return c.json({ error: "Please complete the check and try again.", captcha: true }, 400); };
      if (provider === "selfhosted") {
        if (!checkSolution(ipSalt(), formId, raw._cap, now(), (cid, exp) => { run("DELETE FROM captcha_used WHERE exp < ?", now()); return !!one("INSERT INTO captcha_used(id,exp) VALUES(?,?) ON CONFLICT(id) DO NOTHING RETURNING id", cid, exp); })) return retry();
      } else {
        const v = await verifyRemote(provider, captchaCfg().secrets[provider], raw[RESPONSE_FIELD[provider]]);
        if (v === "failed") return retry();
        if (v === "unreachable") capReason = "captcha_unreachable";
      }
    }
    const reason = capReason ?? spamReason(form, raw, clean, /json/i.test(c.req.header("content-type") ?? ""), ipHash);
    if (reason) {
      run("INSERT INTO submissions(id,form_id,theme_id,data,email,position,member_status,ip_hash,created,status,spam_reason) VALUES(?,?,?,?,?,NULL,NULL,?,?,'spam',?)", id, formId, form.themeId, JSON.stringify(clean), null, ipHash, now(), reason);
      return respond(); // the visitor sees a normal success: nothing tells a bot what gave it away
    }
    if (form.section.type === "waitlist") {
      const email = clean[fields.find((f) => f.type === "email")!.name].toLowerCase();
      const wl = (extra: Record<string, unknown> = {}) => respond({ confirm: true, message: String(st.confirmMessage ?? "Almost done! Check your email and click the link to confirm your signup."), ...extra });
      const dup = one("SELECT id, position, member_status FROM submissions WHERE form_id=? AND email=? AND status='ok'", formId, email);
      if (dup && dup.member_status !== "unconfirmed") return respond({ position: dup.position as number }); // already confirmed: no duplicate, no second member
      // Confirmation emails are limited per address, per client and per form. Above a limit the visitor sees the same answer, but nothing is sent or stored.
      if (limited(`oe:${sha256(ipSalt() + email).slice(0, 24)}`, MAIL_LIMIT_ADDRESS_DAY, 24 * 3600_000) || limited(`oi:${ip}`, MAIL_LIMIT_IP_HOUR, 3600_000) || limited(`of:${formId}`, MAIL_LIMIT_FORM_HOUR, 3600_000)) { blocked(formId, "rate_limited"); return wl(); }
      purgeUnconfirmed();
      const entryId = dup ? (dup.id as string) : id;
      if (!dup) run("INSERT INTO submissions(id,form_id,theme_id,data,email,position,member_status,ip_hash,created) VALUES(?,?,?,?,?,NULL,'unconfirmed',?,?)", id, formId, form.themeId, JSON.stringify(clean), email, ipHash, now());
      const link = `${publicBase!.replace(/\/+$/, "")}/f/${formId}/confirm?t=${encodeURIComponent(makeConfirmToken(ipSalt(), formId, entryId, now()))}`;
      const msg = confirmEmail(siteNameOf(form.siteId), link);
      try { await mail.send(email, msg.subject, msg.text, form.siteId); }
      catch { if (!dup) run("DELETE FROM submissions WHERE id=?", id); return c.json({ error: "We couldn't send the confirmation email. Please try again later." }, 503); }
      return wl();
    }
    run("INSERT INTO submissions(id,form_id,theme_id,data,email,position,member_status,ip_hash,created) VALUES(?,?,?,?,?,NULL,NULL,?,?)", id, formId, form.themeId, JSON.stringify(clean), Object.entries(clean).find(([k]) => fields.find((f) => f.name === k)?.type === "email")?.[1]?.toLowerCase() ?? null, ipHash, now());
    return respond();
  });
  // The link in the confirmation email. GET only shows a button (mail scanners that open links change nothing); POST confirms and creates the Ghost member.
  const confirmUrl = (formId: string) => `/f/${formId}/confirm`;
  const noStore = (c: Context) => { c.header("Cache-Control", "no-store"); c.header("Referrer-Policy", "no-referrer"); };
  app.get("/f/:formId/confirm", (c) => {
    noStore(c); const formId = c.req.param("formId"); if (limited(`cf:${clientIp(c)}`, 60)) return c.html(confirmPage("Too many requests", "Please wait a minute and try again."), 429);
    const t = c.req.query("t") ?? ""; const r = readConfirmToken(ipSalt(), formId, t, now());
    if (!findForm(formId) || r === "bad") return c.html(confirmPage("Link not valid", "This confirmation link is not valid."), 400);
    if (r === "expired") return c.html(confirmPage("Link expired", "This confirmation link has expired. Please sign up again to get a new one."), 410);
    return c.html(confirmPage("Confirm your signup", "Press the button to finish joining the waitlist.", { action: confirmUrl(formId), token: t, label: "Confirm my signup" }));
  });
  app.post("/f/:formId/confirm", async (c) => {
    noStore(c); const formId = c.req.param("formId"); if (limited(`cf:${clientIp(c)}`, 60)) return c.html(confirmPage("Too many requests", "Please wait a minute and try again."), 429);
    const body = await c.req.parseBody().catch(() => ({} as Record<string, unknown>)); const form = findForm(formId); const r = readConfirmToken(ipSalt(), formId, body.t, now());
    if (!form || form.section.type !== "waitlist" || r === "bad") return c.html(confirmPage("Link not valid", "This confirmation link is not valid."), 400);
    if (r === "expired") return c.html(confirmPage("Link expired", "This confirmation link has expired. Please sign up again to get a new one."), 410);
    const row = one("SELECT id, data, email, member_status FROM submissions WHERE id=? AND form_id=? AND status='ok'", r.entryId, formId);
    if (!row) return c.html(confirmPage("Link expired", "This signup is no longer waiting for confirmation. Please sign up again."), 410);
    const done = confirmPage("You're on the list", String((form.section.settings as any).successMessage ?? "You're on the list!"));
    // Claim the entry and give it its position in one step, so two clicks create one member.
    const claimed = one("UPDATE submissions SET member_status='confirming', notify_at=?, position=(SELECT COUNT(*)+1 FROM submissions WHERE form_id=? AND status='ok' AND (member_status IS NULL OR member_status<>'unconfirmed')) WHERE id=? AND member_status='unconfirmed' RETURNING position", now(), formId, row.id);
    if (!claimed) return c.html(row.member_status === "confirming" || row.member_status === "unconfirmed" ? confirmPage("One moment", "Your signup is being confirmed.") : done);
    let status = "no_site"; const name = (JSON.parse(row.data as string) as Record<string, string>).name;
    if (form.siteId) { try { await ghost.createMember(conn(form.siteId), { email: row.email as string, name, label: String((form.section.settings as any).memberLabel ?? "") }); status = "created"; } catch (e) { status = e instanceof GhostError && /already exists/i.test(e.message) ? "exists" : "failed"; } }
    run("UPDATE submissions SET member_status=? WHERE id=?", status, row.id);
    return c.html(done);
  });
  /** Public signup count, only when the section opted in with "show count". */
  app.get("/f/:formId/count", (c) => {
    if (!originOk(c)) return c.json({ error: "Origin not allowed" }, 403); cors(c);
    if (limited(`cnt:${clientIp(c)}`, 120)) return c.json({ error: "Too many requests" }, 429);
    const form = findForm(c.req.param("formId")); c.header("Cache-Control", "public, max-age=30");
    if (!form || form.section.type !== "waitlist" || !(form.section.settings as any).showCount) return c.json({ count: null });
    return c.json({ count: confirmedCount(form.section.settings.formId as string) });
  });

  // ---- owner-only: see, export and delete what people sent ----
  app.get("/api/config", (c) => c.json({ publicUrl: publicBase ?? null }));
  /** The forms in one theme with their entry, spam and (waitlist) unconfirmed counts. Shared by the editor route and the list_forms tool. */
  const formsOfTheme = (themeId: string) => {
    const { doc } = loadTheme(themeId);
    return eachSection(doc).filter((x) => FORM_TYPES.includes(x.type)).map((x) => ({ formId: x.settings.formId, sectionId: x.id, type: x.type, title: String((x.settings as any).title ?? ""), count: countOf(x.settings.formId as string), ...(x.type === "waitlist" ? { unconfirmed: unconfirmedCount(x.settings.formId as string), optin: (() => { const fd = findForm(x.settings.formId as string); return fd ? optinState(fd) : "ok"; })() } : {}), spam: countOf(x.settings.formId as string, "spam") }));
  };
  app.get("/api/themes/:id/forms", (c) => c.json(formsOfTheme(c.req.param("id"))));
  const formParam = (c: Context) => { const f = c.req.param("formId") ?? ""; if (!/^f_[a-f0-9]{20}$/.test(f)) fail(404, "Form not found"); return f; };
  const validForm = (f: string) => { if (!/^f_[a-f0-9]{20}$/.test(f)) fail(404, "Form not found"); return f; };
  /** One page of a form's entries (ok or spam), newest first. Shared by the editor route and the list_form_entries tool. */
  const entriesOf = (f: string, o: { status?: string; limit?: number; offset?: number }) => {
    const limit = Math.min(Math.max(o.limit || 100, 1), 500); const offset = Math.max(o.offset || 0, 0);
    const status = o.status === "spam" ? "spam" : "ok";
    const def = findForm(f); const total = countOf(f, status); const spam = countOf(f, "spam");
    const items = q("SELECT s.id,s.data,s.position,s.member_status,s.created,s.spam_reason,s.stage,s.stage_at,s.assignee,s.due_at,s.priority,u.display_name AS a_name,u.username AS a_user,(SELECT COUNT(*) FROM submission_notes n WHERE n.submission_id=s.id) AS notes FROM submissions s LEFT JOIN users u ON u.id=s.assignee WHERE s.form_id=? AND s.status=? ORDER BY s.created DESC, s.id LIMIT ? OFFSET ?", f, status, limit, offset).map((r) => ({ id: r.id, data: JSON.parse(r.data), position: r.position, memberStatus: r.member_status, created: r.created, stage: r.stage, stageAt: r.stage_at ?? r.created, assignee: r.assignee ? { id: r.assignee, name: r.a_name || r.a_user || "Removed user" } : null, dueAt: r.due_at ?? null, priority: r.priority, notes: r.notes, ...(status === "spam" ? { reason: r.spam_reason } : {}) }));
    return { total, spam, items, fields: def ? formFields(def.section).map((x) => ({ name: x.name, label: x.label })) : [] };
  };
  app.get("/api/forms/:formId/submissions", (c) => c.json(entriesOf(formParam(c), { status: c.req.query("status"), limit: Number(c.req.query("limit") ?? 100), offset: Number(c.req.query("offset") ?? 0) })));
  const csvCell = (v: unknown) => { let s = v === null || v === undefined ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }; // formula-injection safe
  app.get("/api/forms/:formId/export.csv", (c) => {
    const f = formParam(c); const def = findForm(f); const withSpam = c.req.query("spam") === "1"; const rows = q(`SELECT s.data,s.position,s.member_status,s.created,s.stage,s.due_at,s.priority,COALESCE(NULLIF(u.display_name,''),u.username,'') AS assignee,(SELECT group_concat(n.body, ' | ') FROM submission_notes n WHERE n.submission_id=s.id) AS notes FROM submissions s LEFT JOIN users u ON u.id=s.assignee WHERE s.form_id=?${withSpam ? "" : " AND s.status='ok'"} ORDER BY s.created`, f);
    const cols = def ? formFields(def.section) : [...new Set(rows.flatMap((r) => Object.keys(JSON.parse(r.data))))].map((n) => ({ name: n, label: n }));
    const isWl = def?.section.type === "waitlist";
    const lines = [["Submitted", ...(isWl ? ["Position", "Ghost member"] : []), ...cols.map((x) => x.label), "Stage", "Priority", "Assignee", "Due", "Notes"].map(csvCell).join(",")];
    for (const r of rows) { const d = JSON.parse(r.data); lines.push([new Date(r.created).toISOString(), ...(isWl ? [r.position, r.member_status] : []), ...cols.map((x) => d[x.name] ?? ""), STAGE_LABEL[r.stage as Stage] ?? r.stage, r.priority, r.assignee, r.due_at ? new Date(r.due_at).toISOString().slice(0, 10) : "", r.notes ?? ""].map(csvCell).join(",")); }
    audit(actor(c), "form.exported", { formId: f, rows: rows.length });
    return new Response("﻿" + lines.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${f}.csv"`, "X-Content-Type-Options": "nosniff" } });
  });
  /** Entry actions, shared by the editor routes and the form tools. `sid` must belong to the form. */
  const entryExists = (f: string, sid: string) => { if (!one("SELECT 1 AS x FROM submissions WHERE form_id=? AND id=?", f, sid)) fail(404, "Entry not found"); };
  /** Who can be given an entry of this form: admins, and people with editor or manager access to its site. */
  const assignable = (f: string): { id: string; name: string }[] => {
    const def = listForms().find((x) => x.formId === f);
    return q(def?.siteId ? "SELECT id, display_name, username FROM users WHERE status='active' AND (role IN ('owner','admin') OR id IN (SELECT user_id FROM site_members WHERE site_id=? AND role IN ('editor','manager'))) ORDER BY username" : "SELECT id, display_name, username FROM users WHERE status='active' AND role IN ('owner','admin') ORDER BY username", ...(def?.siteId ? [def.siteId] : [])).map((u) => ({ id: u.id as string, name: (u.display_name as string) || (u.username as string) }));
  };
  const formActions = {
    deleteEntry(f: string, sid: string, by: string) { run("DELETE FROM submissions WHERE form_id=? AND id=?", f, sid); audit(by, "form.entry.deleted", { formId: f }); return { ok: true }; },
    markSpam(f: string, sid: string, by: string) { entryExists(f, sid); run("UPDATE submissions SET status='spam', spam_reason='manual' WHERE form_id=? AND id=?", f, sid); audit(by, "form.entry.spam", { formId: f }); return { ok: true }; },
    markNotSpam(f: string, sid: string, by: string) { entryExists(f, sid); run("UPDATE submissions SET status='ok', spam_reason=NULL WHERE form_id=? AND id=?", f, sid); audit(by, "form.entry.notspam", { formId: f }); return { ok: true }; },
    /** Follow-up fields. Only the keys present change; `assignee` and `dueAt` take null to clear. */
    updateEntry(f: string, sid: string, patch: { stage?: unknown; assignee?: unknown; dueAt?: unknown; priority?: unknown }, by: string) {
      entryExists(f, sid); const sets: string[] = []; const args: (string | number | null)[] = []; const changed: Record<string, unknown> = {};
      if (patch.stage !== undefined) { if (!STAGES.includes(patch.stage as Stage)) fail(400, `stage must be one of ${STAGES.join(", ")}`); sets.push("stage=?", "stage_at=?"); args.push(patch.stage as string, now()); changed.stage = patch.stage; }
      if (patch.priority !== undefined) { if (!PRIORITIES.includes(patch.priority as string)) fail(400, `priority must be one of ${PRIORITIES.join(", ")}`); sets.push("priority=?"); args.push(patch.priority as string); changed.priority = patch.priority; }
      if (patch.assignee !== undefined) {
        if (patch.assignee !== null && !assignable(f).some((u) => u.id === patch.assignee)) fail(400, "That person cannot be assigned: they have no access to this form's site");
        sets.push("assignee=?"); args.push(patch.assignee as string | null); changed.assignee = patch.assignee;
      }
      if (patch.dueAt !== undefined) { const t = patch.dueAt === null ? null : Number(patch.dueAt); if (t !== null && (!Number.isFinite(t) || t < 0 || t > 4102444800000)) fail(400, "dueAt must be a time in milliseconds, or null"); sets.push("due_at=?"); args.push(t); changed.dueAt = t; }
      if (!sets.length) fail(400, "Nothing to change");
      run(`UPDATE submissions SET ${sets.join(",")} WHERE form_id=? AND id=?`, ...args, f, sid); audit(by, "form.entry.updated", { formId: f, ...changed }); return { ok: true };
    },
    addNote(f: string, sid: string, body: unknown, by: string) {
      entryExists(f, sid); const text = typeof body === "string" ? body.trim() : ""; if (!text) fail(400, "The note is empty"); if (text.length > 2000) fail(400, "Keep a note under 2000 characters");
      const id = `n_${randomBytes(8).toString("hex")}`; const at = now(); run("INSERT INTO submission_notes(id,submission_id,author,body,created) VALUES(?,?,?,?,?)", id, sid, by, text, at); audit(by, "form.entry.note", { formId: f }); return { id, author: by, body: text, created: at };
    },
    clearSpam(f: string, by: string) { const n = countOf(f, "spam"); run("DELETE FROM submissions WHERE form_id=? AND status='spam'", f); audit(by, "form.spam.cleared", { formId: f, removed: n }); return { removed: n }; },
  };
  app.delete("/api/forms/:formId/submissions/:sid", (c) => c.json(formActions.deleteEntry(formParam(c), c.req.param("sid"), actor(c))));
  app.patch("/api/forms/:formId/submissions/:sid", async (c) => c.json(formActions.updateEntry(formParam(c), c.req.param("sid"), (await c.req.json().catch(() => ({}))) as Record<string, unknown>, actor(c))));
  app.get("/api/forms/:formId/assignees", (c) => c.json({ users: assignable(formParam(c)) }));
  app.get("/api/forms/:formId/submissions/:sid/notes", (c) => { const f = formParam(c); entryExists(f, c.req.param("sid")); return c.json({ notes: q("SELECT id,author,body,created FROM submission_notes WHERE submission_id=? ORDER BY created, id", c.req.param("sid")) }); });
  app.post("/api/forms/:formId/submissions/:sid/notes", async (c) => c.json(formActions.addNote(formParam(c), c.req.param("sid"), ((await c.req.json().catch(() => ({}))) as { body?: unknown }).body, actor(c))));
  app.post("/api/forms/:formId/submissions/:sid/spam", (c) => c.json(formActions.markSpam(formParam(c), c.req.param("sid"), actor(c))));
  app.post("/api/forms/:formId/submissions/:sid/not-spam", (c) => c.json(formActions.markNotSpam(formParam(c), c.req.param("sid"), actor(c))));
  app.delete("/api/forms/:formId/spam", (c) => c.json(formActions.clearSpam(formParam(c), actor(c))));
  app.delete("/api/forms/:formId/submissions", (c) => { const f = formParam(c); const n = (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=?", f)?.n as number) ?? 0; run("DELETE FROM submissions WHERE form_id=?", f); audit(actor(c), "form.cleared", { formId: f, removed: n }); return c.json({ removed: n }); });

  // ---- the dashboard inbox: what is new on every form the caller may read ----
  // "New" means an entry that arrived after the person last read that form here. The first time someone asks, the baseline is that moment, so entries from before the feature do not flood the count.
  const inboxBase = (uid: string) => { const k = `inboxbase:${uid}`; let v = Number(kvGet(k)); if (!v) { v = now(); kvSet(k, String(v)); } return v; };
  const inboxSeen = (uid: string, formId: string, base: number) => Math.max(base, Number(kvGet(`inboxseen:${uid}:${formId}`)) || 0);
  // Forms in a template (a theme with no site) are not collecting anything, so the inbox leaves them out.
  const readableForms = (p: Principal) => listForms().filter((f) => f.siteId && access.can(p, "submissions.view", f.siteId));
  const previewOf = (f: { labels: Record<string, string> }, data: Record<string, string>) => Object.keys(f.labels).map((k) => String(data[k] ?? "").trim()).filter(Boolean).slice(0, 3).join(" · ").slice(0, 140);
  const inboxOf = (p: Principal) => {
    const base = inboxBase(p.userId);
    const forms = readableForms(p).map((f) => {
      const since = inboxSeen(p.userId, f.formId, base);
      const newCount = (one("SELECT COUNT(*) AS n FROM submissions WHERE form_id=? AND status='ok' AND stage='new' AND created>? AND (member_status IS NULL OR member_status<>'unconfirmed')", f.formId, since)?.n as number) ?? 0;
      const last = one("SELECT data,created FROM submissions WHERE form_id=? AND status='ok' AND (member_status IS NULL OR member_status<>'unconfirmed') ORDER BY created DESC, id LIMIT 1", f.formId);
      let data: Record<string, string> = {}; try { data = last ? JSON.parse(last.data) : {}; } catch { /* keep empty */ }
      return { formId: f.formId, title: f.title, type: f.type, siteId: f.siteId, siteName: f.siteName, newCount, total: countOf(f.formId), seenAt: since, latest: last ? { at: last.created as number, preview: previewOf(f, data) } : null };
    }).sort((a, b) => b.newCount - a.newCount || (b.latest?.at ?? 0) - (a.latest?.at ?? 0));
    return { forms, newTotal: forms.reduce((n, f) => n + f.newCount, 0) };
  };
  app.get("/api/inbox", (c) => c.json(inboxOf(principalOf(c))));
  /** Mark one form (`formId`) or every form the caller can read as read, up to now. */
  app.post("/api/inbox/read", async (c) => {
    const p = principalOf(c); const b = (await c.req.json().catch(() => ({}))) as { formId?: unknown };
    const ids = typeof b.formId === "string" ? readableForms(p).filter((f) => f.formId === b.formId).map((f) => f.formId) : readableForms(p).map((f) => f.formId);
    if (typeof b.formId === "string" && !ids.length) return fail(404, "Form not found");
    inboxBase(p.userId); const t = now(); for (const id of ids) kvSet(`inboxseen:${p.userId}:${id}`, String(t));
    return c.json(inboxOf(p));
  });

  /** What the MCP / API form tools call (access is checked by the caller through formSiteOf). */
  const toolSvc = { formsOfTheme, entriesOf, validForm, ...formActions };
  const formSiteOf = (formId: string): string | null | undefined => { const f = findForm(formId); return f ? (f.siteId ?? null) : undefined; };
  return { FORM_TYPES, eachSection, findForm, listForms, ipSalt, formParam, missingFor, toolSvc, formSiteOf };
}
