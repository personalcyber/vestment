import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  Command, Theme, ThemeBrief, PAGE_TYPES, emptyBrief, mergeBrief, skipBrief, briefMissing, briefBlocks, antiGenericCheck, DEFAULT_BRIEF_THRESHOLD, REQUIRED_AREAS, AREA_HELP, applyCommand, buildTheme, createFromTemplate, DEFAULT_STRINGS, type Section, describeFields, redirectRegex, templateInfos, TEMPLATES, createTheme, getDef, registry, renderPage, uid, zipFiles,
  type Files, type PageType,
} from "@ghost-editor/core";
import { VERSION } from "./version.ts";
import { dataTables } from "./db.ts";
import { decrypt, hashPassword, newToken, sha256, verifyPassword } from "./crypto.ts";
import { ghost, GhostError } from "./ghost.ts";
import { ensureBlogPage, readBlogPage, BlogMetaIn } from "./blogPage.ts";
import { imageKey } from "./postfix.ts";
import { createCalendarFeed, fetchIcsText, type IcsFetcher } from "./gcal.ts";
import { validateTheme } from "./validate.ts";
import { ghostFont } from "./ghostfonts.ts";
import { ghostCardCss } from "./livedata.ts";
import { applyCalendars, withManifest, readManifest, newFormKey, googleIcsUrl, parseIcs, flattenMenu, parseMenu, markerOf, splitDropdown, menuUrl, isCustomPage, findSectionFor, missingAlts, altCommands, ICONS, ICON_GROUPS, pinViewportUnits } from "@ghost-editor/core";
import { createAccess } from "./access.ts";
import { bodyGuard } from "./bodyGuard.ts";
import { insertForkOf, insertTemplateFrom } from "./splitThemes.ts";
import { lastOwnerGuard, mountUserRoutes } from "./userRoutes.ts";
import { mountMfaRoutes } from "./mfaRoutes.ts";
import { mountTokenRoutes } from "./tokenRoutes.ts";
import { SecurityPolicy, policyProblem, readSecurityPolicy, toAuthPolicy, writeSecurityPolicy } from "./policy.ts";
import { mountPasskeyRoutes } from "./passkeyRoutes.ts";
import { mountMigrateRoutes } from "./migrateRoutes.ts";
import type { TrustProxy } from "./clientip.ts";
import { captchaSettings } from "./captcha.ts";
import { mountFormsRoutes } from "./formsRoutes.ts";
import { mountDigestRoutes } from "./digestRoutes.ts";
import { smtpMailer, type Mailer } from "./mailer.ts";
import type { SlackPoster } from "./slack.ts";
import type { MattermostPoster } from "./mattermost.ts";
import { mountTemplateRoutes } from "./templateRoutes.ts";
import { mountThemeStoreRoutes } from "./themeStoreRoutes.ts";
import { mountAuditLogRoutes } from "./auditLogRoutes.ts";
import { mountSpeedRoutes } from "./speedRoutes.ts";
import { mountAiRoutes } from "./aiRoutes.ts";
import { mountSiteRoutes } from "./siteRoutes.ts";
import { mountResearchRoutes } from "./researchRoutes.ts";
import { mountAuditRoutes } from "./auditRoutes.ts";
import { MIME_BY_EXT, mountImageRoutes } from "./imageRoutes.ts";
import { mountUpdateRoutes, type UpdateOpts } from "./updates.ts";
import { createAuth, requestContext, type Method, type Principal } from "./auth.ts";
import { createAuditLog } from "./auditlog.ts";
import { HttpError, fail } from "./errors.ts";
import { AUTO_INTERVALS, dueThemeIds, getAuto, hashFiles, putAuto, recordHash, runAuto, type AutoDeps } from "./autoDeploy.ts";
import { newId } from "./users.ts";
import { TOOL_ACCESS, buildTools, inputSchema, isToolImage, type Services, type Tool } from "./tools.ts";
import { handleMcpBody } from "./mcp.ts";
import { LlmError, describeImage } from "./llm.ts";
import { copyContent } from "./copyContent.js";
import { DEFAULT_PROVIDERS, cleanAlt, type ImageProviders } from "./images.ts";
import { DEVICES, playwrightShooter, ShotError, type Shooter } from "./screenshots.ts";
import { createThumbs, THUMB_CSS } from "./thumbs.ts";
import { DEFAULT_SPEED, type SpeedConfig } from "./speed.ts";

export interface AppDeps { /** Clock for sessions and sign-in windows (tests). */ clock?: () => number; /** Page screenshots (default: Playwright if installed). */ shooter?: Shooter; /** Google PageSpeed Insights endpoint / key (VESTMENT_PSI_KEY). */ speed?: Partial<SpeedConfig>; db: DatabaseSync; kek: Buffer; dataDir: string; secureCookies?: boolean; /** Public base URL of this editor, used by forms on deployed sites (VESTMENT_PUBLIC_URL). */ publicUrl?: string; /** Trust X-Forwarded-For for rate limiting (only behind your own reverse proxy). */ trustProxy?: TrustProxy; /** Override image-provider endpoints (mirrors, tests). */ imageProviders?: Partial<ImageProviders>; /** Fetches a Google Calendar iCal URL (tests replace it). */ fetchIcs?: IcsFetcher; /** In-app update check and request (see updates.ts). */ updates?: Partial<UpdateOpts>; /** How often the scheduled-deploy timer looks for due themes, in ms (default 60000; 0 switches the timer off, tests call autoDeployTick). */ autoDeployTickMs?: number; /** Sends one email (tests replace it; default: SMTP through nodemailer). */ mailer?: Mailer; /** Posts to Slack webhooks (tests; default: HTTPS POST). */ slackPoster?: SlackPoster; /** Posts to Mattermost webhooks (tests; default: HTTPS POST that refuses internal addresses). */ mattermostPoster?: MattermostPoster; /** How often the form-digest timer looks for due digests, in ms (default 60000; 0 switches the timer off, tests call digestTick). */ digestTickMs?: number; /** Pause between digest send attempts (tests pass a no-op). */ digestSleep?: (ms: number) => Promise<void>; /** Wait after the last change before a theme thumbnail is redrawn, in ms (default 5000; tests pass 0). */ thumbDelayMs?: number; /** Draw missing thumbnails shortly after start (default true; tests turn it off). */ thumbBackfill?: boolean }
type Row = Record<string, any>;

const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;

export function createApp({ db, kek, dataDir, secureCookies = false, publicUrl, trustProxy = false, clock, imageProviders, speed, shooter: shooterDep, fetchIcs, updates, autoDeployTickMs, mailer, slackPoster, mattermostPoster, digestTickMs, digestSleep, thumbDelayMs, thumbBackfill = true }: AppDeps) {
  const shooter: Shooter = shooterDep ?? playwrightShooter();
  const speedCfg: SpeedConfig = { ...DEFAULT_SPEED, ...(speed ?? {}) };
  const providers: ImageProviders = { ...DEFAULT_PROVIDERS, ...(imageProviders ?? {}) };
  const publicBase = publicUrl ? publicUrl.replace(/\/+$/, "") : undefined;
  const app = new Hono();
  const assetDir = join(dataDir, "assets");
  mkdirSync(assetDir, { recursive: true });
  const now = () => Date.now();
  const q = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as Row[];
  const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as Row | undefined;
  const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  const auditLog = createAuditLog({ db, now: clock, stdout: process.env.VESTMENT_AUDIT_STDOUT === "1" });
  const audit = (actor: string, action: string, detail: unknown = null, outcome: "ok" | "denied" | "failed" = "ok") => {
    const ctx = requestContext.getStore(); const d = (detail ?? {}) as Record<string, any>;
    auditLog.append({ outcome, ts: now(), actor, actorUserId: ctx?.principal?.userId ?? null, action, detail, siteId: typeof d.siteId === "string" ? d.siteId : action.startsWith("site.") && typeof d.id === "string" ? d.id : null,
      themeId: typeof d.themeId === "string" ? d.themeId : action.startsWith("theme.") && typeof d.id === "string" ? d.id : null, ipHash: ctx ? auth.ipHash(ctx.info.ip) : null, ua: ctx?.info.ua ?? null });
  };

  // ---------- auth (users, sessions, API tokens: see auth.ts) ----------
  const auth = createAuth({ db, secureCookies, trustProxy, now: clock, policy: () => toAuthPolicy(readSecurityPolicy(db)), ipSalt: () => ipSalt() });
  const authMw = auth.middleware;
  const deniedAt = new Map<string, number>();
  const access = createAccess({ db, onDenied: (p, i) => { const k = `${p.userId}|${i.method}|${i.path}`; const t = now(); if (t - (deniedAt.get(k) ?? 0) < 60_000) return; deniedAt.set(k, t); if (deniedAt.size > 2000) deniedAt.clear();
      audit(p.username, "access.denied", { method: i.method, path: i.path.replace(/[?#].*$/, "").slice(0, 200), need: i.perm, status: i.status }, "denied"); }, formSite: (id) => { const f = findForm(id); return f ? (f.siteId ?? null) : undefined; } });
  app.use("/api/*", authMw);
  app.use("/api/*", access.scopeMw);
  app.use("/api/*", bodyGuard()); // request-size and list-length caps in front of every route, see bodyGuard.ts
  // MCP: refuse browser requests from other origins (DNS-rebinding protection), then require the API token or a session.
  app.use("/mcp", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin) { try { if (new URL(origin).host !== c.req.header("host")) return c.json({ error: "Origin not allowed" }, 403); } catch { return c.json({ error: "Origin not allowed" }, 403); } }
    return next();
  });
  app.use("/mcp", authMw);
  app.use("/mcp", bodyGuard());
  const principalOf = (c: Context) => c.get("principal" as never) as Principal;
  const actor = (c: Context) => { const p = c.get("principal" as never) as Principal | undefined; return p ? (p.method === "token" ? `${p.username} (api)` : p.username) : "anon"; };

  const userRoutes = mountUserRoutes({ app, db, auth, access, audit, principalOf, publicBase });
  mountPasskeyRoutes({ app, db, auth, audit, principalOf, publicUrl: publicBase, env: { rpId: process.env.VESTMENT_RP_ID, origin: process.env.VESTMENT_ORIGIN } });
  mountTokenRoutes({ app, db, auth, audit, principalOf });
  const mfa = mountMfaRoutes({ app, db, kek, auth, audit, principalOf, issuer: "Vestment" });
  mountMigrateRoutes({ app, db, kek, assetDir, auth, audit, principalOf });
  const env = process.env; mountUpdateRoutes({ app, auth, audit, principalOf, opts: { dir: env.VESTMENT_UPDATE_DIR || join(dataDir, "update"), commit: env.VESTMENT_COMMIT, built: env.VESTMENT_BUILT, version: VERSION, release: env.VESTMENT_RELEASE, repo: env.VESTMENT_UPDATE_REPO, branch: env.VESTMENT_UPDATE_BRANCH, api: env.VESTMENT_UPDATE_API, token: env.VESTMENT_UPDATE_TOKEN || undefined, check: env.VESTMENT_UPDATE_CHECK !== "0", ...updates } });

  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: "Validation failed", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    if (err instanceof GhostError) return c.json({ error: err.message }, 502);
    if (err instanceof TypeError && /fetch failed/i.test(err.message)) {
      const cause = (err as any).cause?.code ?? (err as any).cause?.message ?? "network error";
      return c.json({ error: `Could not reach the Ghost site (${cause}). Check the URL and that the site is online.` }, 502);
    }
    if (err instanceof HttpError) {
      try { const j = JSON.parse(err.message); if (j && typeof j === "object" && j.code) return c.json({ error: j.message ?? j.code, ...j }, err.status as any); } catch { /* plain message */ }
      return c.json({ error: err.message, ...(err.code ? { code: err.code } : {}) }, err.status as any);
    }
    console.error(err);
    return c.json({ error: "Internal error" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true }));
  app.get("/api/auth/status", (c) => c.json({ setupRequired: !one("SELECT 1 FROM users") }));

  const Creds = z.object({ username: z.string().min(3).max(64), password: z.string().min(10).max(256) });
  const newApiToken = (userId: string, name: string, scope: "full" | "read" = "full") => { const tok = newToken("gbt_"); run("INSERT INTO api_tokens(id,user_id,name,token_hash,scope,created) VALUES(?,?,?,?,?,?)", newId("t"), userId, name, sha256(tok), scope, now()); return tok; };
  app.post("/api/auth/setup", async (c) => {
    if (one("SELECT 1 FROM users")) return c.json({ error: "Already set up" }, 409);
    const b = Creds.parse(await c.req.json()); const id = newId("u");
    run("INSERT INTO users(id,username,display_name,role,pw_hash,status,created) VALUES(?,?,?,?,?,?,?)", id, b.username, b.username, "owner", await hashPassword(b.password), "active", now());
    const tok = newApiToken(id, "Default");
    const p = auth.issueSession(c, id, "password"); auth.markAuthed(p.sessionId!);
    requestContext.run({ principal: p, info: auth.reqInfo(c) }, () => audit(b.username, "setup"));
    return c.json({ ok: true, apiToken: tok }); // shown once
  });
  const loginDone = (c: Context, userId: string, method: Method) => { const p = auth.issueSession(c, userId, method); auth.markAuthed(p.sessionId!); requestContext.run({ principal: p, info: auth.reqInfo(c) }, () => audit(p.username, "auth.login", { method })); return p; };
  app.post("/api/auth/login", async (c) => {
    const b = z.object({ username: z.string(), password: z.string() }).parse(await c.req.json()); const info = auth.reqInfo(c);
    const r = await auth.startLogin(b.username, b.password, info);
    if (r.status === "denied") { audit("anon", "auth.login.failed", { username: b.username.slice(0, 64) }); return r.locked ? c.json({ error: "Too many attempts, try again later" }, 429) : c.json({ error: "Invalid credentials" }, 401); }
    if (r.status === "mfa") return c.json({ mfaRequired: true, challenge: r.challenge, methods: r.methods });
    loginDone(c, r.userId, "password");
    return c.json({ ok: true });
  });
  app.post("/api/auth/logout", (c) => { const p = c.get("principal" as never) as Principal | undefined; if (p) audit(p.username, "auth.logout"); auth.logout(c); return c.json({ ok: true }); });
  app.get("/api/auth/me", (c) => { const p = c.get("principal" as never) as Principal; return c.json({ userId: p.userId, username: p.username, method: p.method, actor: actor(c), needsEnrolment: !!p.needsEnrolment, ...access.describe(p) }); });
  app.get("/api/settings/security", (c) => c.json(readSecurityPolicy(db)));
  app.put("/api/settings/security", async (c) => {
    const p = principalOf(c); auth.requireRecentAuth(p); const cur = readSecurityPolicy(db); const next = SecurityPolicy.parse({ ...cur, ...z.record(z.string(), z.unknown()).parse(await c.req.json()) });
    const problem = policyProblem(db, next); if (problem) return c.json({ error: problem }, 409);
    writeSecurityPolicy(db, next); const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== cur[k]);
    audit(p.username, "policy.changed", { keys: changed }); return c.json(next);
  });
  /** Prove who you are again before a sensitive action (the recent-sign-in window restarts). */
  app.post("/api/auth/reauth", async (c) => {
    const p = principalOf(c); const b = z.object({ password: z.string(), code: z.string().max(20).optional(), recoveryCode: z.string().max(30).optional() }).parse(await c.req.json()); if (!p.sessionId) return c.json({ error: "Sign in with a session to do this" }, 400);
    if (auth.isLocked(p.username, "reauth")) return c.json({ error: "Too many attempts, try again later" }, 429);
    const u = one("SELECT pw_hash FROM users WHERE id=?", p.userId);
    if (!u?.pw_hash || !(await verifyPassword(b.password, u.pw_hash))) { auth.noteFailure(p.username, "reauth"); audit(p.username, "auth.reauth.failed"); return c.json({ error: "That is not your password" }, 403); }
    if (mfa.hasSecondFactor(p.userId) && !mfa.checkSecondFactor(p.userId, b)) { auth.noteFailure(p.username, "reauth"); return c.json({ error: "Enter a code from your authenticator app", code: "mfa_required" }, 403); }
    auth.markAuthed(p.sessionId); audit(p.username, "auth.reauth"); return c.json({ ok: true });
  });
  app.post("/api/auth/password", async (c) => {
    const p = c.get("principal" as never) as Principal; const b = z.object({ current: z.string(), next: z.string().min(10).max(256) }).parse(await c.req.json());
    const u = one("SELECT pw_hash FROM users WHERE id=?", p.userId);
    if (!u?.pw_hash || !(await verifyPassword(b.current, u.pw_hash))) return c.json({ error: "Current password is wrong" }, 403);
    run("UPDATE users SET pw_hash=? WHERE id=?", await hashPassword(b.next), p.userId);
    auth.revokeAll(p.userId); // every session of this user, here and elsewhere
    audit(actor(c), "password.changed");
    const np = auth.issueSession(c, p.userId, p.method === "token" ? "password" : p.method); auth.markAuthed(np.sessionId!);
    return c.json({ ok: true });
  });
  /** Delete the signed-in account only. The last active owner cannot (use Erase all data). */
  app.post("/api/account/delete", async (c) => {
    const p = principalOf(c); const b = z.object({ password: z.string(), confirm: z.literal("DELETE") }).parse(await c.req.json());
    if (auth.isLocked(p.username, "delete")) return c.json({ error: "Too many attempts, try again later" }, 429);
    const u = one("SELECT pw_hash FROM users WHERE id=?", p.userId);
    if (!u?.pw_hash || !(await verifyPassword(b.password, u.pw_hash))) { auth.noteFailure(p.username, "delete"); return c.json({ error: "Wrong password" }, 403); }
    lastOwnerGuard(db, p.userId, { deleting: true });
    audit(p.username, "user.deleted", { userId: p.userId, self: true }); userRoutes.removeUser(p.userId); deleteCookie(c, "gb_session", { path: "/" });
    return c.json({ ok: true });
  });
  /** Erase every piece of local data and return to first-run (FR-AC-04). Owners only; needs the password, a typed confirmation and a recent sign-in. */
  app.post("/api/account/erase", async (c) => {
    const p = principalOf(c); if (p.role !== "owner") return c.json({ error: "Only an owner can erase everything" }, 403);
    const b = z.object({ password: z.string(), confirm: z.literal("DELETE") }).parse(await c.req.json());
    if (auth.isLocked(p.username, "erase")) return c.json({ error: "Too many attempts, try again later" }, 429);
    const u = one("SELECT pw_hash FROM users WHERE id=?", p.userId);
    if (!u?.pw_hash || !(await verifyPassword(b.password, u.pw_hash))) { auth.noteFailure(p.username, "erase"); return c.json({ error: "Wrong password" }, 403); }
    db.exec("BEGIN"); // every table, found in the database itself; the foreign keys all cascade or null, so the order does not matter
    try { for (const t of dataTables(db)) db.exec(`DELETE FROM ${t}`); db.exec("COMMIT"); }
    catch (e) { db.exec("ROLLBACK"); throw e; }
    for (const f of readdirSync(assetDir)) { try { unlinkSync(join(assetDir, f)); } catch { /* already gone */ } }
    deleteCookie(c, "gb_session", { path: "/" });
    return c.json({ ok: true });
  });
  /** Replace the caller's API token (kept for existing clients): the token used, or the one named Default. */
  app.post("/api/token/rotate", (c) => {
    const p = c.get("principal" as never) as Principal;
    const cur = p.tokenId ? one("SELECT id,name,scope FROM api_tokens WHERE id=?", p.tokenId) : one("SELECT id,name,scope FROM api_tokens WHERE user_id=? AND revoked=0 ORDER BY created LIMIT 1", p.userId);
    if (cur) run("UPDATE api_tokens SET revoked=1 WHERE id=?", cur.id);
    const tok = newApiToken(p.userId, cur?.name ?? "Default", cur?.scope ?? "full");
    audit(actor(c), "token.rotated");
    return c.json({ apiToken: tok });
  });

  const { firecrawl } = mountResearchRoutes({ app, actor, kek, one, run, audit });
  const { conn, siteView, liveData, GhostSettingsIn, donationsStatus } = mountSiteRoutes({ app, access, firecrawl: () => firecrawl(), principalOf, actor, kek, q, one, run, audit, now, staffToken: (id) => staffToken(id), llmConfig: () => llmConfig() });

  mountTemplateRoutes({ app });

  // ---------- themes ----------
  const loadTheme = (id: string): { row: Row; doc: Theme } => {
    const row = one("SELECT * FROM themes WHERE id=?", id) ?? fail(404, "Theme not found");
    const h = one("SELECT doc FROM history WHERE theme_id=? AND seq=?", id, row.head) ?? fail(500, "History missing");
    return { row, doc: Theme.parse(JSON.parse(h.doc)) };
  };
  const themeAccess = (row: Row): string => { const p = requestContext.getStore()?.principal; if (!p) return "manager"; if (row.site_id) return access.siteRole(p, row.site_id) ?? "viewer"; return access.isAdmin(p) ? "manager" : "editor"; };
  const themeView = (row: Row, doc: Theme) => ({ access: themeAccess(row), id: row.id, siteId: row.site_id, originTemplateId: row.origin_template_id || null, originHead: row.origin_head ?? null, originName: row.origin_template_id ? (one("SELECT name FROM themes WHERE id=?", row.origin_template_id)?.name ?? null) : null, head: row.head, thumbFresh: thumbs.fresh(row.id), canUndo: row.head > 0, canRedo: !!one("SELECT 1 FROM history WHERE theme_id=? AND seq=?", row.id, row.head + 1), updated: row.updated, theme: doc });
  const pushDoc = (id: string, doc: Theme) => {
    const row = one("SELECT head FROM themes WHERE id=?", id)!;
    const seq = row.head + 1;
    run("DELETE FROM history WHERE theme_id=? AND seq>?", id, row.head); // drop redo branch
    run("INSERT INTO history(theme_id,seq,doc) VALUES(?,?,?)", id, seq, JSON.stringify(doc));
    run("UPDATE themes SET head=?, name=?, updated=? WHERE id=?", seq, doc.name, now(), id);
    thumbs.schedule(id);
  };

  app.get("/api/strings", (c) => c.json(DEFAULT_STRINGS));
  app.get("/api/icons", (c) => c.json({ groups: ICON_GROUPS, icons: ICONS }, 200, { "Cache-Control": "private, max-age=86400" }));
  app.get("/api/sections", (c) => c.json([...registry.values()].map((d) => ({ type: d.type, label: d.label, category: d.category, pages: d.pages, global: !!d.global, description: d.description ?? "", defaults: d.schema.parse({}), fields: describeFields(d.schema) }))));
  /** Which theme is live where: for each site, the most recent deploy that activated a theme. */
  const liveMap = () => {
    const latest = new Map<string, { themeId: string; at: number }>();
    for (const d of q("SELECT theme_id,site_id,steps,status,created FROM deploys WHERE status IN ('done','done_with_warnings') ORDER BY created ASC")) {
      if (!d.site_id) continue;
      const activated = (JSON.parse(d.steps) as { name: string; status: string }[]).some((x) => x.name === "activating" && x.status === "done");
      if (activated) latest.set(d.site_id, { themeId: d.theme_id, at: d.created });
    }
    return latest;
  };
  app.get("/api/themes", (c) => {
    thumbs.queueStale(); // a dashboard load finds missing or old pictures: draw them in the background
    const live = liveMap(); const p = principalOf(c); const okSites = new Set(access.visibleSiteIds(p)); const siteNames = new Map(q("SELECT id,name FROM sites").filter((r) => okSites.has(r.id)).map((r) => [r.id, r.name]));
    return c.json(q("SELECT id,site_id,name,updated,favorite,created_by,origin_template_id FROM themes ORDER BY updated DESC").filter((r) => access.themeVisible(p, { site_id: r.site_id, created_by: r.created_by })).map((r) => {
      const last = one("SELECT status,created FROM deploys WHERE theme_id=? ORDER BY created DESC LIMIT 1", r.id);
      return { id: r.id, siteId: r.site_id, originTemplateId: r.origin_template_id || null, name: r.name, updated: r.updated, thumb: thumbs.has(r.id), thumbV: thumbs.info(r.id)?.created ?? null, thumbFresh: thumbs.fresh(r.id), favorite: !!r.favorite,
        lastDeploy: last ? { status: last.status, at: last.created } : null,
        liveOn: [...live.entries()].filter(([sid, v]) => v.themeId === r.id && okSites.has(sid)).map(([sid]) => ({ id: sid, name: siteNames.get(sid) ?? "?" })) };
    }));
  });
  /** What the dashboard table and its "Needs attention" list need per site, in one call: last connection test, last finished audit, last speed test, edits not yet deployed, and the latest deploys. Only sites the caller can see. */
  app.get("/api/overview", (c) => {
    const p = principalOf(c); const ok = new Set(access.visibleSiteIds(p)); const live = liveMap();
    const sites = q("SELECT id,name FROM sites ORDER BY created").filter((r) => ok.has(r.id)).map((s) => {
      const parse = <T,>(v: string | undefined): T | null => { try { return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
      const conn = parse<{ ok: boolean; text: string; at: number }>(kvGet(`conn:${s.id}`));
      const a = one("SELECT id,created,report FROM audits WHERE site_id=? AND status='done' ORDER BY created DESC LIMIT 1", s.id);
      const sum = a?.report ? (JSON.parse(a.report) as { summary?: { fix: number; improve: number } }).summary : undefined;
      const sp = parse<{ at: number; score: number | null }>(kvGet(`speed:${s.id}:mobile`));
      const lv = live.get(s.id); const th = lv ? one("SELECT id,name,updated FROM themes WHERE id=?", lv.themeId) : undefined;
      const last = lv ? one("SELECT created FROM deploys WHERE theme_id=? AND status IN ('done','done_with_warnings') ORDER BY created DESC LIMIT 1", lv.themeId) : undefined;
      return { siteId: s.id, deployedAt: lv?.at ?? null, connection: conn, audit: a && sum ? { id: a.id, at: a.created, fix: sum.fix, improve: sum.improve } : null, speed: sp ? { at: sp.at, score: sp.score } : null,
        unpublished: th && last && th.updated > last.created ? { themeId: th.id as string, name: th.name as string, at: th.updated as number } : null };
    });
    const names = new Map(q("SELECT id,name FROM sites").map((r) => [r.id, r.name])); const themeNames = new Map(q("SELECT id,name FROM themes").map((r) => [r.id, r.name]));
    const deploys = q("SELECT theme_id,site_id,status,created FROM deploys WHERE site_id IS NOT NULL ORDER BY created DESC LIMIT 40").filter((d) => ok.has(d.site_id)).slice(0, 5)
      .map((d) => ({ themeId: d.theme_id, themeName: themeNames.get(d.theme_id) ?? "Deleted theme", siteId: d.site_id, siteName: names.get(d.site_id) ?? "?", status: d.status, at: d.created }));
    return c.json({ sites, deploys });
  });
  const createThemeRecord = (name: string, siteId: string | undefined, template: string, by: string) => {
    if (!TEMPLATES.some((t) => t.id === template)) return fail(400, `Unknown template "${template}"`);
    if (siteId) one("SELECT 1 FROM sites WHERE id=?", siteId) ?? fail(404, "Site not found");
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "theme";
    const id = uid(); const doc = createFromTemplate(template, name, slug);
    run("INSERT INTO themes(id,site_id,name,head,created,updated,created_by,origin_template_id) VALUES(?,?,?,0,?,?,?,?)", id, siteId ?? null, name, now(), now(), requestContext.getStore()?.principal?.userId ?? null, siteId ? "" : null); // "" = a site theme with no template (never split)
    run("INSERT INTO history(theme_id,seq,doc) VALUES(?,0,?)", id, JSON.stringify(doc));
    audit(by, "theme.created", { id });
    const l = loadTheme(id); return themeView(l.row, l.doc);
  };
  app.post("/api/themes", async (c) => {
    const b = z.object({ name: z.string().min(1).max(80), siteId: z.string().optional(), template: z.string().default("starter") }).parse(await c.req.json());
    const p = principalOf(c); if (b.siteId) access.assert(p, "theme.edit", b.siteId); else access.assert(p, "library.write");
    return c.json(createThemeRecord(b.name, b.siteId, b.template, actor(c)), 201);
  });
  // ---------- importing a theme that is installed on a mapped site (second editor, recovery) ----------
  const GHOST_OWN_THEMES = new Set(["casper", "source"]);
  const IMPORT_STATUS: Record<string, number> = { "not-a-zip": 422, "no-manifest": 422, unsafe: 422, "too-large": 413, "bad-manifest": 422, "newer-format": 422 };
  const downloadOrFail = async (siteId: string, name: string) => {
    try { return await ghost.downloadTheme(conn(siteId), name); } catch (e) { return fail(e instanceof GhostError && e.status === 413 ? 413 : 502, (e as Error).message); }
  };
  const listSiteThemes = async (siteId: string) => {
    const gc = conn(siteId); const r = await ghost.themes(gc); const out: { name: string; active: boolean; importable: boolean; reason?: string }[] = [];
    for (const t of (r?.themes ?? []) as { name: string; active: boolean }[]) {
      if (GHOST_OWN_THEMES.has(t.name)) continue;
      try { const m = readManifest(await ghost.downloadTheme(gc, t.name), { images: false }); out.push(m.ok ? { name: t.name, active: !!t.active, importable: true } : { name: t.name, active: !!t.active, importable: false, reason: m.message }); }
      catch (e) { out.push({ name: t.name, active: !!t.active, importable: false, reason: (e as Error).message }); }
    }
    return { themes: out };
  };
  const importSiteTheme = async (siteId: string, name: string, by: string) => {
    one("SELECT 1 FROM sites WHERE id=?", siteId) ?? fail(404, "Site not found");
    const m = readManifest(await downloadOrFail(siteId, name)); if (!m.ok) return fail(IMPORT_STATUS[m.reason] ?? 422, m.message);
    const warnings: string[] = [];
    for (const [file, img] of m.images) {
      try { const stored = storeAsset(img.bytes, { alt: img.alt, credit: img.credit, source: "import" }); if (stored.file !== file) warnings.push(`Picture ${file} was stored as ${stored.file}.`); }
      catch (e) { warnings.push(`Picture ${file} was skipped: ${(e as Error).message}`); }
    }
    for (const [file, f] of m.fonts) {
      try { const stored = storeFont(f.bytes); if (stored.file !== file) warnings.push(`Font ${file} was stored as ${stored.file}.`); }
      catch (e) { warnings.push(`Font ${file} was skipped: ${(e as Error).message}`); }
    }
    // A form id names the place its submissions live. Keep one that nothing here uses (recovery: live forms keep working); give a fresh one to any that another theme already has, so two copies never share entries.
    const usedForms = new Set<string>(); for (const r of q("SELECT h.doc AS doc FROM themes t JOIN history h ON h.theme_id=t.id AND h.seq=t.head")) for (const x of eachSection(JSON.parse(r.doc) as Theme)) if (FORM_TYPES.includes(x.type) && typeof x.settings.formId === "string") usedForms.add(x.settings.formId);
    for (const x of eachSection(m.theme)) if (FORM_TYPES.includes(x.type) && typeof x.settings.formId === "string" && usedForms.has(x.settings.formId)) x.settings.formId = newFormKey();
    const taken = new Set((q("SELECT name FROM themes") as Row[]).map((r) => String(r.name)));
    let themeName = m.theme.name; for (let n = 2; taken.has(themeName); n++) themeName = `${m.theme.name} ${n}`;
    const id = uid();
    run("INSERT INTO themes(id,site_id,name,head,created,updated,created_by,origin_template_id) VALUES(?,?,?,0,?,?,?,'')", id, siteId, themeName, now(), now(), requestContext.getStore()?.principal?.userId ?? null);
    run("INSERT INTO history(theme_id,seq,doc) VALUES(?,0,?)", id, JSON.stringify(m.theme));
    audit(by, "theme.imported", { id, site: siteId, from: name });
    const l = loadTheme(id); return { theme: themeView(l.row, l.doc), warnings };
  };
  app.get("/api/sites/:id/themes", async (c) => c.json(await listSiteThemes(c.req.param("id"))));
  app.post("/api/sites/:id/themes/import", async (c) => {
    const b = z.object({ name: z.string().min(1).max(200) }).parse(await c.req.json());
    return c.json(await importSiteTheme(c.req.param("id"), b.name, actor(c)), 201);
  });
  // Images in the theme that have no description (FR-SEO-06): count them, and write them with a model that can see pictures.
  const ASSET_REF = /^asset:([a-f0-9]{8,64}\.[a-z0-9]{2,5})$/;
  const altState = (id: string) => { const doc = loadTheme(id).doc; const all = missingAlts(doc); return { doc, all, describable: all.filter((t) => ASSET_REF.test(t.ref) && readAsset(ASSET_REF.exec(t.ref)![1])) }; };
  app.get("/api/themes/:id/alt-text", (c) => { const s = altState(c.req.param("id")); return c.json({ missing: s.all.length, describable: s.describable.length }); });
  app.post("/api/themes/:id/alt-text", async (c) => {
    const id = c.req.param("id"); const { doc, describable } = altState(id); if (!describable.length) return c.json({ written: 0, failed: 0, remaining: 0 });
    const cfg = llmConfig(); const byRef = new Map<string, string>(); const failed: string[] = [];
    for (const t of describable.slice(0, 20)) {
      if (byRef.has(t.ref)) continue; const a = readAsset(ASSET_REF.exec(t.ref)![1])!;
      if (a.bytes.length > 5 * 1024 * 1024) { failed.push("An image is too large to describe (5 MB max)"); continue; }
      try { const alt = cleanAlt(await describeImage(cfg, `data:${MIME_BY_EXT[a.ext] ?? "image/png"};base64,${Buffer.from(a.bytes).toString("base64")}`)); if (alt) byRef.set(t.ref, alt); else failed.push("The model returned nothing usable"); }
      catch (e) { if (e instanceof LlmError) return fail(502, `${e.message} (describing images needs a model that can see pictures)`); throw e; }
    }
    const cmds = altCommands(doc, describable.filter((t) => byRef.has(t.ref)).map((t) => ({ target: t, alt: byRef.get(t.ref)! })));
    if (cmds.length) applyCommands(id, cmds, actor(c)); // one step: a single undo reverts every description
    audit(actor(c), "alt.written", { themeId: id, images: byRef.size });
    return c.json({ written: byRef.size, failed: failed.length, remaining: altState(id).all.length });
  });
  // Which section of this theme causes an audit issue (FR-SEO-05)? The editor selects it.
  app.post("/api/themes/:id/focus", async (c) => {
    const b = z.object({ page: z.enum(PAGE_TYPES as unknown as [string, ...string[]]), find: z.enum(["placeholder_link", "img_alt_missing", "h1_multiple", "h1_missing"]) }).parse(await c.req.json());
    const hit = findSectionFor(loadTheme(c.req.param("id")).doc, b.page as any, b.find); return c.json(hit ?? { id: null, note: "" });
  });
  app.get("/api/themes/:id", (c) => { const l = loadTheme(c.req.param("id")); return c.json(themeView(l.row, l.doc)); });
  app.delete("/api/themes/:id", (c) => { run("DELETE FROM deploys WHERE theme_id=?", c.req.param("id")); run("DELETE FROM themes WHERE id=?", c.req.param("id")); thumbs.remove(c.req.param("id")); audit(actor(c), "theme.deleted", { id: c.req.param("id") }); return c.json({ ok: true }); });
  // ---------- templates (issue 215): a template is a theme with no site; a site's theme is a copy ----------
  const applyTemplate = (tplId: string, siteId: string, name: string | undefined, by: string) => {
    const { doc, row } = loadTheme(tplId); if (row.site_id) return fail(400, "Only a template can be applied to a site. Save this theme as a template first.");
    one("SELECT 1 FROM sites WHERE id=?", siteId) ?? fail(404, "Site not found");
    const id = insertForkOf(db, { id: tplId, head: row.head, name: row.name }, doc, siteId, (name ?? doc.name ?? row.name).slice(0, 80), requestContext.getStore()?.principal?.userId ?? null);
    audit(by, "theme.template.applied", { id, templateId: tplId, siteId }); const l = loadTheme(id); return themeView(l.row, l.doc);
  };
  const saveAsTemplate = (themeId: string, name: string, by: string) => {
    const { doc, row } = loadTheme(themeId); if (!row.site_id) return fail(400, "This theme is already a template");
    const id = insertTemplateFrom(db, doc, name.slice(0, 80), requestContext.getStore()?.principal?.userId ?? null);
    audit(by, "theme.template.saved", { id, fromThemeId: themeId }); const l = loadTheme(id); return themeView(l.row, l.doc);
  };
  app.post("/api/themes/:id/apply", async (c) => {
    const b = z.object({ siteId: z.string(), name: z.string().min(1).max(80).optional() }).parse(await c.req.json());
    access.assert(principalOf(c), "theme.edit", b.siteId); return c.json(applyTemplate(c.req.param("id"), b.siteId, b.name, actor(c)), 201);
  });
  app.post("/api/themes/:id/save-as-template", async (c) => {
    const b = z.object({ name: z.string().min(1).max(80) }).parse(await c.req.json());
    access.assert(principalOf(c), "library.write"); return c.json(saveAsTemplate(c.req.param("id"), b.name, actor(c)), 201);
  });
  app.patch("/api/themes/:id", async (c) => {
    const id = c.req.param("id"); loadTheme(id);
    const b = z.object({ favorite: z.boolean().optional() }).strict().parse(await c.req.json()); // a linked theme cannot be moved between sites: apply a template or save it as one
    if (b.favorite !== undefined) run("UPDATE themes SET favorite=? WHERE id=?", b.favorite ? 1 : 0, id);
    const l = loadTheme(id); return c.json(themeView(l.row, l.doc));
  });

  // Every surface (UI, AI, MCP, API) mutates a theme through this one command endpoint.
  /** Every surface (UI, AI, MCP, API) mutates a theme through here: atomic, validated, one undo step. */
  const applyCommands = (id: string, commands: unknown[], by: string) => {
    let { doc } = loadTheme(id);
    try { for (const cmd of commands) doc = applyCommand(doc, Command.parse(cmd)); }
    catch (e) { if (e instanceof z.ZodError) throw e; return fail(400, (e as Error).message); }
    pushDoc(id, doc);
    audit(by, "theme.edited", { id, ops: commands.map((x: any) => x?.op) });
    const l = loadTheme(id); return themeView(l.row, l.doc);
  };
  app.post("/api/themes/:id/commands", async (c) => {
    const body = z.object({ commands: z.array(z.unknown()).min(1).max(100) }).parse(await c.req.json());
    return c.json(applyCommands(c.req.param("id"), body.commands, actor(c)));
  });
  app.post("/api/themes/:id/undo", (c) => {
    const id = c.req.param("id"); const { row } = loadTheme(id);
    if (row.head > 0) { run("UPDATE themes SET head=head-1, updated=? WHERE id=?", now(), id); thumbs.schedule(id); }
    const l = loadTheme(id); run("UPDATE themes SET name=? WHERE id=?", l.doc.name, id); return c.json(themeView(l.row, l.doc));
  });
  app.post("/api/themes/:id/redo", (c) => {
    const id = c.req.param("id"); const { row } = loadTheme(id);
    if (one("SELECT 1 FROM history WHERE theme_id=? AND seq=?", id, row.head + 1)) { run("UPDATE themes SET head=head+1, updated=? WHERE id=?", now(), id); thumbs.schedule(id); }
    const l = loadTheme(id); run("UPDATE themes SET name=? WHERE id=?", l.doc.name, id); return c.json(themeView(l.row, l.doc));
  });

  const { snapshot, toolSvc: storeSvc } = mountThemeStoreRoutes({ app, actor, q, one, run, audit, now, loadTheme, pushDoc, themeView });

  const { readAsset, storeAsset, storeFont, integKey, searchPhotos, findLogos, importImage, listImages, ImportIn, photoQuery, integState } = mountImageRoutes({ app, access, principalOf, actor, kek, assetDir, providers, q, one, run, audit, now, kvGet: (k) => kvGet(k), kvSet: (k, v) => kvSet(k, v), conn, llmConfig: () => llmConfig() });

  // ---------- build / preview / export ----------
  const gcal = createCalendarFeed(fetchIcs);
  const withCal = (doc: Theme, _siteId?: string | null) => applyCalendars(doc, gcal.events);
  const warmAll = async (doc: Theme, _siteId: string | null | undefined, force = false): Promise<string[]> => gcal.warm(doc, force).catch(() => []);
  /** Make a built theme importable again: the stored model and its pictures' alt text and credits, in a root-level manifest. */
  const addManifest = (files: Files, doc: Theme) => withManifest(files, doc, (f) => { const r = one("SELECT alt, credit FROM assets WHERE file=?", f); return r ? { alt: String(r.alt ?? ""), credit: String(r.credit ?? "") } : undefined; });
  /** What a theme may know about CAPTCHA: the default provider and the public site keys, never a secret. */
  const captchaBuild = () => { const { default: d, sites } = captchaSettings(integKey, (k) => kvGet(k)); return { default: d, sites }; };
  const build = (doc: Theme, siteId?: string | null, routesApplied = false, manifestRouted?: boolean) => buildTheme(withCal(doc, siteId), { routesApplied, manifestRouted, assets: readAsset, minify: true, formEndpoint: publicBase, captcha: captchaBuild(), siteUrl: siteId ? (one("SELECT ghost_url FROM sites WHERE id=?", siteId)?.ghost_url as string | undefined) : undefined });
  /** Dashboard thumbnails (thumbs.ts): the home page of each theme, drawn in the background and served as a small cached PNG. */
  const shotInput = (id: string) => {
    if (!one("SELECT 1 FROM themes WHERE id=?", id)) return undefined;
    const { doc } = loadTheme(id); const base = `/api/themes/${id}/preview-assets/`;
    const files = buildTheme(doc, { assets: readAsset, preview: true, captcha: captchaBuild() }).files; const html = renderPage(doc, "home", { files, assetBase: base });
    const assets = new Map<string, { bytes: Uint8Array; type: string }>();
    for (const [k, v] of build(doc).files) if (k.startsWith("assets/")) { const p = k.slice(7); assets.set(p, { bytes: typeof v === "string" ? new TextEncoder().encode(v) : v, type: p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "text/javascript" : (MIME_BY_EXT[p.split(".").pop() ?? ""] ?? "application/octet-stream") }); }
    return { html, assets, base };
  };
  const thumbs = createThumbs({ db, dataDir, shooter, input: (id) => shotInput(id), delayMs: thumbDelayMs });
  app.get("/api/themes/:id/thumb.png", (c) => {
    const id = c.req.param("id"); loadTheme(id);
    const info = thumbs.info(id); if (!info || !thumbs.has(id)) return c.text("No thumbnail yet", 404);
    if (!thumbs.fresh(id)) thumbs.schedule(id); // serve the old picture meanwhile, draw a new one
    // The address carries ?v=<when this picture was stored> (the theme list says), so a picture asked for under its own stamp never changes and can be kept for good.
    const own = Number(c.req.query("v")) === info.created;
    return new Response(thumbs.read(id) as BodyInit, { headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "X-Thumb-Source": info.source ?? "unknown", "X-Thumb-Stored": String(info.created), "X-Thumb-Version": String(info.updated), "Cache-Control": own ? "private, max-age=31536000, immutable" : "private, no-store" } });
  });
  /** A picture of the home page that the editor drew in the browser, for installs without a server-side Chromium. Only for the theme as it is now (?v must match). */
  app.put("/api/themes/:id/thumb.png", async (c) => {
    const id = c.req.param("id"); loadTheme(id);
    const v = Number(c.req.query("v")); if (!Number.isSafeInteger(v)) return fail(400, "Missing ?v");
    if (Number(c.req.header("content-length") ?? 0) > 600_000) return fail(413, "Thumbnail too large");
    const body = new Uint8Array(await c.req.arrayBuffer()); if (body.length > 600_000) return fail(413, "Thumbnail too large");
    const src = c.req.query("source"); const r = await thumbs.store(id, body, v, src === "editor" || src === "dashboard" ? src : "dashboard");
    if (r === "invalid") return fail(400, "Not a usable PNG"); if (r === "stale") return fail(409, "The theme changed since this picture was drawn");
    return c.json({ ok: true, kept: r === "kept" });
  });
  if (thumbBackfill) setTimeout(() => { void thumbs.backfill(); }, 2000).unref();
  const row_site = (themeId: string) => one("SELECT site_id FROM themes WHERE id=?", themeId)?.site_id as string | undefined;
  app.get("/api/themes/:id/preview/:page", async (c) => {
    const { doc } = loadTheme(c.req.param("id"));
    const page = c.req.param("page") as PageType;
    if (!PAGE_TYPES.includes(page) && !(isCustomPage(page) && (doc.pages as Record<string, unknown>)[page])) return fail(404, "Unknown page type");
    const base = `/api/themes/${c.req.param("id")}/preview-assets/`;
    await warmAll(doc, row_site(c.req.param("id"))); const cdoc = withCal(doc, row_site(c.req.param("id")));
    const files = buildTheme(cdoc, { assets: readAsset, preview: true, captcha: captchaBuild() }).files;
    let data; // ?data=site renders with the linked Ghost site's real posts/menu; falls back to samples on any failure
    if (c.req.query("data") === "site") { const sid = c.req.query("siteId") || row_site(c.req.param("id")); if (sid) { try { data = { ...(await liveData(sid)), cardCss: await ghostCardCss(conn(sid).url) }; } catch { data = undefined; } } }
    // Sample mode still wears the linked site's identity (logo, title, description) so the header previews as it will look live.
    else { const sid = row_site(c.req.param("id")); if (sid) { try { data = { site: (await liveData(sid)).site }; } catch { data = undefined; } } }
    let html = renderPage(cdoc, page, { files, assetBase: base, data });
    // A scaled preview frame is taller than a real window: the editor passes ?vh=<window height> and the stylesheet is served with its vh units pinned to that.
    const vh = Math.round(Number(c.req.query("vh")));
    if (vh >= 300 && vh <= 3000) html = html.replace(/(css\/screen\.css\?v=[\w-]+)/, `$1&vh=${vh}`);
    // The preview is sandboxed from the editor: no scripts from theme code run with editor privileges.
    if (c.req.query("thumb") === "1") { // dashboard thumbnail: a picture, so no executable scripts at all
      return c.html(html.replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, "").replace("</head>", () => `<style>${THUMB_CSS}</style></head>`), 200, { "Content-Security-Policy": "default-src 'none'; img-src 'self' data: https: http:; style-src 'self' 'unsafe-inline'; font-src 'self' data: https:; media-src 'self' https:" });
    }
    return c.html(html, 200, { "Content-Security-Policy": `default-src 'none'; img-src 'self' data: https: http:; style-src 'self' 'unsafe-inline'; font-src 'self' data: https:; media-src 'self' https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.openstreetmap.org https://calendly.com https://cal.com; script-src 'self'; connect-src 'self'; form-action 'self'` });
  });
  // A picture of one section for the "Add section" picker: the section with its defaults, on a page of this theme, so it wears the theme's own colours and fonts.
  app.get("/api/themes/:id/section-preview/:type", async (c) => {
    const { doc } = loadTheme(c.req.param("id")); const type = c.req.param("type"); const def = registry.get(type);
    if (!def || def.global) return fail(404, "Unknown section");
    const want = c.req.query("page") ?? ""; const custom = isCustomPage(want) && (doc.pages as Record<string, unknown>)[want];
    const allowed = (p: string) => def.pages.includes("*") || def.pages.includes((isCustomPage(p) ? "page" : p) as any);
    const page = ((PAGE_TYPES.includes(want as PageType) || custom) && allowed(want) ? want : (def.pages.includes("*") ? "home" : def.pages[0])) as PageType;
    let t: Theme = doc;
    const cmds: any[] = [...(((t.pages as Record<string, Section[]>)[page] ?? []).map((x) => ({ op: "removeSection", page, id: x.id })))];
    try { for (const cm of cmds) t = applyCommand(t, cm); t = applyCommand(t, { op: "addSection", page, type, settings: {} } as any); } catch (e) { return fail(422, (e as Error).message); }
    const files = buildTheme(t, { assets: readAsset, preview: true, captcha: captchaBuild() }).files;
    const assetBase = `/api/themes/${c.req.param("id")}/preview-assets/`;
    // The temporary theme (this one section on a blank page) has its own CSS, which the theme's stored build does not contain: inline it so the section is drawn with its own styles.
    const css = String(files.get("assets/css/screen.css") ?? "").replace(/url\((['"]?)\.\.\/fonts\//g, (_m, q) => `url(${q}${assetBase}fonts/`);
    const html = renderPage(t, page, { files, assetBase })
      .replace(/<link\b[^>]*rel="stylesheet"[^>]*screen\.css[^>]*>/, () => `<style>${css}</style>`)
      .replace(/<script\b(?![^>]*(?:application\/ld\+json|js\/main\.js))[^>]*>[\s\S]*?<\/script>/gi, "") // only the theme's own script stays, so tabs, carousels and counters look as they do on a page
      .replace("</head>", "<style>.gb-header,.gb-footer,.gb-announce,.gb-consent,.gb-progress{display:none!important}.gb-sc,.gb-sc[hidden]{position:static!important;display:flex!important}html,body{margin:0;overflow:hidden}.gb-reveal-up,.gb-reveal-fade,.gb-reveal-zoom{opacity:1!important;transform:none!important}.gb-main{margin:0}</style></head>");
    return c.html(html, 200, { "Content-Security-Policy": "default-src 'none'; script-src 'self'; img-src 'self' data: https: http:; style-src 'self' 'unsafe-inline'; font-src 'self' data: https:; media-src 'self' https:", "Cache-Control": "private, max-age=120" });
  });
  app.get("/api/themes/:id/preview-assets/*", (c) => {
    const { doc } = loadTheme(c.req.param("id"));
    const path = c.req.path.split("/preview-assets/")[1] ?? "";
    const files = build(doc).files; let f = files.get(`assets/${path}`);
    if (f === undefined) return c.text("Not found", 404);
    const vh = Math.round(Number(c.req.query("vh")));
    if (typeof f === "string" && path.endsWith(".css") && vh >= 300 && vh <= 3000) f = pinViewportUnits(f, vh);
    const type = path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : (MIME_BY_EXT[path.split(".").pop() ?? ""] ?? "application/octet-stream");
    // Built fresh from the stored theme on every request and behind login, at a URL that never changes: a CDN that caches by file extension (Cloudflare does, for 4 hours) would keep serving an old stylesheet, to anyone.
    return new Response(f as BodyInit, { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
  });
  // Screenshots (optional): needs Playwright + Chromium on the server. Capability is probed once and re-checked when asked.
  let shotCap: { ok: boolean; reason?: string } | undefined;
  app.get("/api/capabilities", async (c) => { if (!shotCap || c.req.query("refresh") === "1") shotCap = await shooter.available(); return c.json({ screenshots: shotCap, speedEngine: speedCfg.engine ?? "builtin" }); });
  const ShotIn = z.object({ page: z.string().max(60).default("home"), device: z.enum(["phone", "tablet", "desktop"]).default("phone"), scale: z.union([z.literal(1), z.literal(2)]).default(2), dark: z.boolean().default(false), full: z.boolean().default(true) });
  const shootTheme = async (id: string, b: z.infer<typeof ShotIn>) => {
    const { doc } = loadTheme(id);
    if (!PAGE_TYPES.includes(b.page as PageType) && !(isCustomPage(b.page) && (doc.pages as Record<string, unknown>)[b.page])) return fail(404, "Unknown page type");
    const base = `/api/themes/${id}/preview-assets/`; const files = buildTheme(doc, { assets: readAsset, preview: true, captcha: captchaBuild() }).files; const html = renderPage(doc, b.page as PageType, { files, assetBase: base });
    const assets = new Map<string, { bytes: Uint8Array; type: string }>();
    for (const [k, v] of build(doc).files) if (k.startsWith("assets/")) { const p = k.slice(7); const bytes = typeof v === "string" ? new TextEncoder().encode(v) : v; assets.set(p, { bytes, type: p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "text/javascript" : (MIME_BY_EXT[p.split(".").pop() ?? ""] ?? "application/octet-stream") }); }
    try { return { png: await shooter.shoot({ html, assets, base, device: b.device, scale: b.scale, dark: b.dark, full: b.full }), slug: doc.slug }; }
    catch (e) { if (e instanceof ShotError) return fail(e.status, e.message); throw e; }
  };
  app.post("/api/themes/:id/screenshot", async (c) => {
    const id = c.req.param("id"); const b = ShotIn.parse(await c.req.json());
    const { png, slug } = await shootTheme(id, b);
    audit(actor(c), "screenshot", { themeId: id, page: b.page, device: b.device, scale: b.scale });
    return new Response(png as BodyInit, { headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="${slug}-${b.page}-${b.device}${b.scale === 2 ? "@2x" : ""}.png"`, "Cache-Control": "no-store" } });
  });
  // Check a Google Calendar address from the editor: how many events it has in the next year.
  app.post("/api/calendar/check", async (c) => {
    const b = z.object({ source: z.string().max(400) }).parse(await c.req.json());
    const url = googleIcsUrl(b.source); if (!url) return fail(400, "That is not a calendar ID or a calendar.google.com iCal link");
    try { const text = await (fetchIcs ?? fetchIcsText)(url); const now = new Date(); const to = new Date(now.getTime() + 366 * 86400000).toISOString().slice(0, 10); const ev = parseIcs(text, now.toISOString().slice(0, 10), to); return c.json({ ok: true, upcoming: ev.length, next: ev.slice(0, 3).map((e) => ({ date: e.date, title: e.title })) }); }
    catch (e) { return c.json({ ok: false, error: (e as Error).message }); }
  });
  app.post("/api/themes/:id/validate", async (c) => {
    const { doc, row } = loadTheme(c.req.param("id")); await warmAll(doc, row.site_id); const b = build(doc, row.site_id);
    return c.json({ ...(await validateTheme(b.files)), buildWarnings: b.warnings });
  });
  const exportZip = async (id: string): Promise<{ zip: Uint8Array; slug: string }> => {
    const { doc, row } = loadTheme(id); await warmAll(doc, row.site_id, true); const b = build(doc, row.site_id); addManifest(b.files, doc);
    const report = await validateTheme(b.files);
    if (!report.ok) throw new HttpError(422, `Theme failed Ghost validation: ${report.errors.map((e) => e.rule).join("; ")}`);
    return { zip: zipFiles(b.files), slug: doc.slug };
  };
  app.get("/api/themes/:id/export.zip", async (c) => {
    const { zip, slug } = await exportZip(c.req.param("id"));
    audit(actor(c), "theme.exported", { id: c.req.param("id") });
    return new Response(zip as BodyInit, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${slug}.zip"` } });
  });

  // ---------- deploy (Admin API) ----------
  type Step = { name: string; status: "pending" | "running" | "done" | "failed" | "skipped"; ms?: number; note?: string };
  const running = new Set<string>(); // theme ids with a deploy in flight
  const staffToken = (siteId: string) => { const r = one("SELECT staff_token_enc FROM sites WHERE id=?", siteId); return r?.staff_token_enc ? decrypt(kek, r.staff_token_enc, `site:${siteId}:staff`) : undefined; };

  /** Validates preconditions synchronously (so the caller gets a clear error), then runs the pipeline in the background. */
  const startDeploy = async (themeId: string, siteId: string | undefined, activate: boolean, confirmReplace: boolean, by: string, applyRoutes = false, createPages = false, opts: { doc?: Theme; auto?: boolean } = {}) => {
    const { row, doc: working } = loadTheme(themeId); const doc = opts.doc ?? working; const slug = doc.slug;
    if (!row.site_id) return fail(400, "A template cannot be deployed. Apply it to a site first."); if (siteId && siteId !== row.site_id) return fail(400, "This theme belongs to another site. Apply its template to that site instead."); const sid = row.site_id;
    const c = conn(sid);
    if (running.has(themeId)) return fail(409, "A deploy of this theme is already running");
    running.add(themeId); // taken before the first await, so two deploys starting together cannot both pass
    // FR-DP-04: never silently replace the theme that is live on the site.
    if (activate && !confirmReplace) {
      try {
        const list: { name: string; active: boolean }[] = (await ghost.themes(c)).themes ?? [];
        const live = list.find((t) => t.active);
        if (live && live.name !== slug) throw new HttpError(409, JSON.stringify({ code: "live_theme", liveTheme: live.name, message: `“${live.name}” is live on this site. Deploying will replace it.` }));
      } catch (e) { running.delete(themeId); throw e; }
    }
    const did = uid();
    const names = ["saving", "building", "validating", "uploading", "activating", "menu", "redirects", "routes", "pages", "settings"];
    const steps: Step[] = names.map((name) => ({ name, status: "pending" as const }));
    const save = (status: string, error?: string) => run("INSERT OR REPLACE INTO deploys(id,theme_id,site_id,status,steps,error,created) VALUES(?,?,?,?,?,?,?)", did, themeId, sid, status, JSON.stringify(steps), error ?? null, now());
    const stepOf = (n: string) => steps.find((x) => x.name === n)!;
    const skip = (n: string, note: string) => { const s = stepOf(n); s.status = "skipped"; s.note = note; };
    save("running");
    const pipeline = async () => {
      let zip: Uint8Array | undefined; let built: ReturnType<typeof build> | undefined; let builtHash = ""; let snapId = "";
      const stepRun = async (name: string, fn: () => Promise<void> | void, fatal = true) => {
        const s = stepOf(name); s.status = "running"; save("running"); const t0 = Date.now();
        try { await fn(); s.status = "done"; }
        catch (e) { s.status = "failed"; s.note = (e as Error).message; if (fatal) throw e; }
        finally { s.ms = Date.now() - t0; save("running"); }
      };
      try {
        if (opts.auto) skip("saving", "Automatic run: saved versions are left as they are"); else await stepRun("saving", () => { snapId = snapshot(themeId, "deploy", "Deploy"); });
        await stepRun("building", async () => { const cw = await warmAll(doc, sid, true); // the generated routes are in force if they are being applied now, or were applied by an earlier deploy (an automatic run keeps them)
          let routesIn = applyRoutes; let manifestRouted = applyRoutes; let liveBlogBound = false;
          if (!routesIn) { try { const live = await ghost.getRoutes(c); routesIn = !!live && live.includes("template: home") && live.includes("/blog/:"); manifestRouted = routesIn && !!live && live.includes("/manifest/"); liveBlogBound = !!live && /data:\s*page\.blog\b/.test(live); } catch { /* unreadable: assume not applied */ } }
          built = build(doc, sid, routesIn, manifestRouted); addManifest(built.files, doc); builtHash = hashFiles(built.files); built.warnings.push(...cw); if (doc.design.seo.blogPageMeta && !applyRoutes && !liveBlogBound) built.warnings.push("The /blog/ search title is switched on, but the routes file is not being applied, so the /blog/ title will not change until routes are applied. Tick \u201cAlso apply this theme's routes\u201d when deploying."); if (doc.design.icons.webManifest && !routesIn) built.warnings.push("The web manifest is switched on but the routes file is not being applied, so the manifest link was left out of the theme (it would 404). Tick the routes option when deploying to include it."); else if (doc.design.icons.webManifest && routesIn && !manifestRouted) built.warnings.push("The web manifest is switched on, but the routes file on your site was applied before it was and has no /manifest/ route, so the manifest link was left out (it would 404). Tick \u201cAlso apply this theme's routes\u201d when deploying to add it."); if (built.warnings.length) stepOf("building").note = built.warnings.join(" "); });
        await stepRun("validating", async () => {
          const files = built!.files;
          const r = await validateTheme(files);
          if (!r.ok) throw new Error(`Ghost validator: ${r.errors.map((e) => e.rule).join("; ")}`);
          zip = zipFiles(files);
        });
        await stepRun("uploading", async () => { await ghost.uploadTheme(c, slug, zip!); });
        if (activate) { await stepRun("activating", async () => { await ghost.activateTheme(c, slug); }); if (builtHash && sid === row.site_id) recordHash(db, themeId, builtHash, opts.auto ? undefined : snapId || undefined); /* what is live now: a scheduled run compares against it, and a manual deploy sets its pin */ } else skip("activating", "Activation not requested");
        if (opts.auto) skip("menu", "Automatic run: the site's menu is left as it is"); else if (doc.menu) await stepRun("menu", async () => { await ghost.putSettings(c, { navigation: JSON.stringify(flattenMenu(doc.menu!.navigation, doc.menu!.marker)), secondary_navigation: JSON.stringify(flattenMenu(doc.menu!.secondary, doc.menu!.marker)) }, staffToken(sid)); }, false);
        else skip("menu", "No menu managed by this theme");
        // Skip the redirects step entirely when there are none (no "redirects file" warning, FR-DP-03).
        if (opts.auto) skip("redirects", "Automatic run: redirects are left as they are"); else if (doc.redirects.length) await stepRun("redirects", async () => { await ghost.uploadRedirects(c, JSON.stringify(doc.redirects.map((r) => ({ from: redirectRegex(r.from), to: r.to, permanent: r.permanent })))); }, false);
        else skip("redirects", "Theme has no redirects");
        // routes.yaml replaces the site's whole routing config, so it only runs when asked, and the previous file is kept first.
        if (applyRoutes) await stepRun("routes", async () => {
          // The routes bind /blog/ to the Ghost page "blog", so that page must exist and be published first. If this fails, nothing is uploaded.
          let pageNote = "";
          if (doc.design.seo.blogPageMeta) pageNote = (await ensureBlogPage(ghost, c, { title: doc.design.seo.blogMetaTitle, description: doc.design.seo.blogMetaDescription })).note;
          const prev = await ghost.getRoutes(c); if (prev !== undefined) kvSet(`routes_backup:${sid}`, JSON.stringify({ yaml: prev, at: now() }));
          await ghost.uploadRoutes(c, String(built!.files.get("routes.yaml")));
          stepOf("routes").note = [pageNote, prev !== undefined ? "Previous routes saved as a backup" : ""].filter(Boolean).join(". ") || undefined;
          // First time the /blog/ collection goes live and this theme doesn't manage the menu: add a "Blog" link so the posts list is reachable (FR-GH-07). Once per site.
          if (!doc.menu && !kvGet(`blog_link:${sid}`)) {
            const nav = await readMenu(sid, "navigation");
            if (!nav.some((n) => /^\/?blog\/?$/i.test(n.url.replace(/^https?:\/\/[^/]+/i, "")))) { nav.push({ label: "Blog", url: "/blog/" }); await ghost.putSettings(c, { navigation: JSON.stringify(nav) }, staffToken(sid)); stepOf("routes").note = (stepOf("routes").note ? stepOf("routes").note + ". " : "") + "Added a Blog link to the menu"; }
            kvSet(`blog_link:${sid}`, "1");
          }
        }, false); else skip("routes", "Not requested (it replaces the site's routing settings)");
        // A Ghost page for each custom template, so the design is reachable straight away (FR-GH-07/08). An existing page (for example Ghost's sample About page) keeps its content and just takes the template when it has none.
        const tpls = Object.entries(doc.customTemplates);
        if (createPages && tpls.length) await stepRun("pages", async () => {
          let created = 0, applied = 0, left = 0;
          for (const [tslug, meta] of tpls) {
            const existing = await ghost.findBySlug(c, "pages", tslug);
            if (!existing) { await ghost.createPage(c, { title: meta.name, slug: tslug, html: "<p>Edit this page in Ghost to add your content.</p>", custom_template: `custom-${tslug}` }); created++; }
            else if (!existing.custom_template) { await ghost.updateEntity(c, "pages", existing, { custom_template: `custom-${tslug}` }); applied++; }
            else left++;
          }
          stepOf("pages").note = `${created} created, ${applied} existing page${applied === 1 ? "" : "s"} switched to the template${left ? `, ${left} already had a template (left alone)` : ""}`;
        }, false); else skip("pages", tpls.length ? "Not requested" : "No custom templates");
        // Brand colour → Ghost accent colour and the theme's brand colour setting. Best effort: failure never fails the deploy.
        // The theme's own "brand_color" setting is what the CSS reads; Ghost keeps the value stored by an earlier deploy, so write it too (only the active theme's settings can be written).
        if (opts.auto) skip("settings", "Automatic run: the site's colour and font settings are left as they are"); else await stepRun("settings", async () => {
          const notes: string[] = [];
          await ghost.putSettings(c, { accent_color: doc.design.brand }, staffToken(sid));
          if (activate && doc.ghostSettings.includes("brand_color")) { await ghost.putThemeSettings(c, { brand_color: doc.design.brand }); notes.push("Brand colour set on the site"); }
          else if (!activate) notes.push("Theme not activated, so the theme's brand colour setting was left as it is");
          // Typography: Ghost's Design → Typography settings take a font from Ghost's own list. Save the design's fonts when Ghost has them, otherwise clear the setting so the theme's font applies (a stale Ghost choice would override it).
          const hf = ghostFont(doc.design.fontHeading, "heading"), bf = ghostFont(doc.design.fontBody, "body");
          try { await ghost.putSettings(c, { heading_font: hf, body_font: bf }, staffToken(sid)); notes.push(`Fonts: headings ${hf || "theme font"}, body ${bf || "theme font"}`); }
          catch { notes.push("This Ghost version could not store the typography settings; the theme's fonts still apply"); }
          stepOf("settings").note = notes.join(". ");
        }, false);
        const failedSoft = steps.some((s) => s.status === "failed");
        save(failedSoft ? "done_with_warnings" : "done"); thumbs.schedule(themeId); audit(by, "deploy.done", { themeId, siteId: sid, deployId: did, warnings: failedSoft });
      } catch (e) {
        save("failed", (e as Error).message); audit(by, "deploy.failed", { themeId, siteId: sid, deployId: did, error: (e as Error).message });
      } finally { running.delete(themeId); }
    };
    return { id: did, done: pipeline() };
  };
  const DeployIn = z.object({ siteId: z.string().optional(), activate: z.boolean().default(true), confirmReplace: z.boolean().default(false), applyRoutes: z.boolean().default(false), createPages: z.boolean().default(false), wait: z.boolean().default(true) });
  const deployView = (r: Row) => ({ id: r.id, themeId: r.theme_id, siteId: r.site_id, status: r.status, steps: JSON.parse(r.steps), error: r.error, created: r.created });
  const handleDeploy = async (c: Context) => {
    const b = DeployIn.parse(await c.req.json().catch(() => ({}))); const p = principalOf(c);
    const target = b.siteId ?? (one("SELECT site_id FROM themes WHERE id=?", c.req.param("id")!)?.site_id as string | undefined);
    if (target) { access.assert(p, "theme.deploy", target); if (b.confirmReplace) access.assert(p, "site.manage", target); }
    const d = await startDeploy(c.req.param("id")!, b.siteId, b.activate, b.confirmReplace, actor(c), b.applyRoutes, b.createPages);
    if (!b.wait) { d.done.catch(() => {}); return c.json(deployView(one("SELECT * FROM deploys WHERE id=?", d.id)!), 202); }
    await d.done;
    const v = deployView(one("SELECT * FROM deploys WHERE id=?", d.id)!);
    return c.json(v, v.status === "failed" ? 502 : 200);
  };
  app.post("/api/themes/:id/deploy", handleDeploy);

  // ---------- scheduled deploys (see autoDeploy.ts) ----------
  const autoRun = (themeId: string, at: number) => {
    const sid = one("SELECT site_id FROM themes WHERE id=?", themeId)?.site_id as string | undefined;
    const deps: AutoDeps = {
      source: (mode) => {
        if (mode === "pinned") { const v = one("SELECT v.doc FROM versions v JOIN auto_deploys a ON a.pin_version=v.id WHERE a.theme_id=?", themeId); return v ? Theme.parse(JSON.parse(v.doc)) : null; } // the version last deployed by hand to this theme's own site
        return loadTheme(themeId).doc;
      },
      busy: () => running.has(themeId),
      prepare: async (doc) => { const warnings = await warmAll(doc, sid, true); const b = build(doc, sid); addManifest(b.files, doc); return { hash: hashFiles(b.files), warnings }; },
      deploy: async (doc) => {
        if (!sid) return { result: "no-site" };
        try {
          const d = await startDeploy(themeId, sid, true, false, "system", false, false, { doc, auto: true }); await d.done;
          const r = one("SELECT status,error FROM deploys WHERE id=?", d.id)!;
          return r.status === "failed" ? { result: "failed", error: String(r.error ?? "Deploy failed") } : { result: "done" };
        } catch (e) {
          if (e instanceof HttpError && e.status === 409) { try { const j = JSON.parse(e.message); if (j.code === "live_theme") return { result: "other-live-theme", liveTheme: String(j.liveTheme) }; } catch { /* plain message: a deploy is already running */ } return { result: "busy" }; }
          return { result: "failed", error: (e as Error).message };
        }
      },
      audit: (action, detail) => audit("system", `deploy.auto.${action}`, { ...detail, siteId: sid ?? null }, action === "failed" || action === "paused" ? "failed" : "ok"),
    };
    return runAuto(db, themeId, deps, at);
  };
  const autoBusy = new Set<string>(); // one scheduled run per theme at a time (the timer and Run now share it)
  const autoGuarded = async (themeId: string, at: number) => { if (autoBusy.has(themeId)) return getAuto(db, themeId); autoBusy.add(themeId); try { return await autoRun(themeId, at); } finally { autoBusy.delete(themeId); } };
  const AutoIn = z.object({ enabled: z.boolean().optional(), everyHours: z.number().refine((n) => (AUTO_INTERVALS as readonly number[]).includes(n), "Choose 1, 6, 12, 24 or 168 hours").optional(), mode: z.enum(["pinned", "current"]).optional() });
  app.get("/api/themes/:id/auto-deploy", (c) => { loadTheme(c.req.param("id")); return c.json(getAuto(db, c.req.param("id"))); });
  app.put("/api/themes/:id/auto-deploy", async (c) => {
    loadTheme(c.req.param("id")); const b = AutoIn.parse(await c.req.json().catch(() => ({})));
    const r = putAuto(db, c.req.param("id"), b, now()); audit(actor(c), "deploy.auto.configured", { themeId: r.themeId, enabled: r.enabled, everyHours: r.everyHours, mode: r.mode }); return c.json(r);
  });
  app.post("/api/themes/:id/auto-deploy/run", async (c) => { loadTheme(c.req.param("id")); return c.json(await autoGuarded(c.req.param("id"), now())); });
  let autoTicking = false;
  const autoDeployTick = async (at: number = now()) => {
    if (autoTicking) return; autoTicking = true;
    try { for (const id of dueThemeIds(db, at)) { try { await autoGuarded(id, at); } catch { /* one theme's problem never stops the others */ } } } finally { autoTicking = false; }
  };
  if ((autoDeployTickMs ?? 60_000) > 0) setInterval(() => { void autoDeployTick(); }, autoDeployTickMs ?? 60_000).unref();
  app.get("/api/deploys/:id", (c) => c.json(deployView(one("SELECT * FROM deploys WHERE id=?", c.req.param("id")) ?? fail(404, "Deploy not found"))));
  app.get("/api/themes/:id/deploys", (c) => c.json(q("SELECT * FROM deploys WHERE theme_id=? ORDER BY created DESC LIMIT 50", c.req.param("id")).map(deployView)));
  app.get("/api/sites/:id/routes-backup", (c) => { conn(c.req.param("id")); const v = kvGet(`routes_backup:${c.req.param("id")}`); return v ? c.json(JSON.parse(v)) : fail(404, "No routes backup for this site"); });
  mountAuditLogRoutes({ app, db, auth, auditLog, principalOf, audit });


  // ---------- one set of services behind every automation surface ----------
  const kvGet = (k: string) => one("SELECT value FROM kv WHERE key=?", k)?.value as string | undefined;
  const kvSet = (k: string, v: string | null) => (v === null ? run("DELETE FROM kv WHERE key=?", k) : run("INSERT OR REPLACE INTO kv(key,value) VALUES(?,?)", k, v));
  const themeList = () => {
    const live = liveMap(); const siteNames = new Map(q("SELECT id,name FROM sites").map((r) => [r.id, r.name]));
    return q("SELECT id,site_id,name,updated,favorite,origin_template_id FROM themes ORDER BY updated DESC").map((r) => {
      const last = one("SELECT status,created FROM deploys WHERE theme_id=? ORDER BY created DESC LIMIT 1", r.id);
      return { id: r.id, siteId: r.site_id, originTemplateId: r.origin_template_id || null, name: r.name, updated: r.updated, favorite: !!r.favorite, lastDeploy: last ? { status: last.status, at: last.created } : null,
        liveOn: [...live.entries()].filter(([, v]) => v.themeId === r.id).map(([sid]) => ({ id: sid, name: siteNames.get(sid) ?? "?" })) };
    });
  };
  const undoTheme = (id: string) => { const { row } = loadTheme(id); if (row.head > 0) { run("UPDATE themes SET head=head-1, updated=? WHERE id=?", now(), id); thumbs.schedule(id); } const l = loadTheme(id); return themeView(l.row, l.doc); };
  const validateById = async (id: string) => { const { doc, row } = loadTheme(id); const b = build(doc, row.site_id); return { ...(await validateTheme(b.files)), buildWarnings: b.warnings }; };
  const readable = (e: unknown) => { if (e instanceof HttpError) { try { const j = JSON.parse(e.message); if (j?.message) return new Error(j.message); } catch { /* plain */ } } return e as Error; };
  const callerPrincipal = (): Principal => requestContext.getStore()?.principal ?? fail(401, "Sign in first");
  const importHits = new Map<string, number[]>(); // image imports per caller in the last 10 minutes (MCP/API tools)
  const svc: Services = {
    listSites: () => { const p = requestContext.getStore()?.principal; const ok = p ? new Set(access.visibleSiteIds(p)) : null; return q("SELECT * FROM sites ORDER BY created").filter((r) => !ok || ok.has(r.id)).map(siteView); },
    listThemes: () => { const p = requestContext.getStore()?.principal; const ok = p ? new Set(access.visibleThemeIds(p)) : null; return themeList().filter((t: any) => !ok || ok.has(t.id)); },
    listTemplates: () => templateInfos(),
    listSectionTypes: (type) => {
      const full = (d: any) => ({ type: d.type, label: d.label, category: d.category, pages: d.pages, global: !!d.global,
        fields: describeFields(d.schema).map((f) => ({ key: f.key, kind: f.kind, options: f.options, min: f.min, max: f.max, item: f.item ? { max: f.item.max, min: f.item.min, fields: f.item.fields.map((x) => ({ key: x.key, kind: x.kind, options: x.options })) } : undefined })) });
      if (type) { const d = registry.get(type); if (!d) throw new Error(`Unknown section type "${type}". Call list_section_types without arguments to see them.`); return full(d); }
      const keys = (d: any) => Object.keys(d.schema.shape ?? {}); const pageDefs = [...registry.values()].filter((d) => !d.global);
      const common = new Set(keys(pageDefs[0]).filter((k) => pageDefs.every((d) => keys(d).includes(k)))); // settings every section shares (width, background, padding, …) are described once, not per section
      return [...registry.values()].map((d) => ({ type: d.type, label: d.label, category: d.category, pages: d.pages, global: !!d.global, settings: Object.keys((d.schema as any).shape ?? {}).filter((k) => !common.has(k) || !!d.global) }));
    },
    applyTemplate: (tid, sid, name, by) => { const p = requestContext.getStore()?.principal; if (p) access.assert(p, "theme.edit", sid); return applyTemplate(tid, sid, name, by); },
    saveAsTemplate: (tid, name, by) => saveAsTemplate(tid, name, by),
    createTheme: (name, siteId, template, by) => { const v = createThemeRecord(name, siteId, template, by); return { id: v.id, theme: v.theme }; },
    getTheme: (id) => { const l = loadTheme(id); return themeView(l.row, l.doc); },
    getBrief: (id) => briefApi.state(id),
    startBrief: (id, skip, by) => briefApi.start(id, skip, by),
    updateBrief: (id, input, by) => briefApi.update(id, input, by),
    assertBuildable: (id) => { const why = briefBlocks(loadTheme(id).doc.brief); if (why) throw new Error(why); },
    qualityCheck: (id) => { const { doc } = loadTheme(id); const f = antiGenericCheck(doc, doc.brief); return { ok: !f.some((x) => x.severity === "blocking"), blocking: f.filter((x) => x.severity === "blocking"), advisory: f.filter((x) => x.severity === "advisory") }; },
    applyCommands: (id, cmds, by) => applyCommands(id, cmds, by),
    undo: undoTheme,
    validate: validateById,
    deploy: async (id, o, by) => { try { const d = await startDeploy(id, o.siteId, o.activate, o.confirmReplace, by, !!o.applyRoutes, !!o.createPages); await d.done; return deployView(one("SELECT * FROM deploys WHERE id=?", d.id)!); } catch (e) { throw readable(e); } },
    runSpeedTest: async (sid, strategy) => speedFor(sid, strategy),
    getSiteSettings: async (sid) => {
      const st = await ghost.settings(conn(sid)); const get = (k: string) => { const v = (st?.settings ?? []).find((x: any) => x.key === k)?.value; return typeof v === "string" ? v : ""; };
      let vis: string[] = []; try { const a = JSON.parse(get("announcement_visibility") || "[]"); if (Array.isArray(a)) vis = a.filter((x) => typeof x === "string"); } catch { /* none */ }
      return { title: get("title"), description: get("description"), accent_color: get("accent_color"), twitter: get("twitter"), facebook: get("facebook"), announcement: { text: get("announcement_content").replace(/<[^>]*>/g, "").trim(), visibility: vis, background: get("announcement_background") || "accent" } };
    },
    updateSiteSettings: async (sid, patch, by) => {
      const GS = GhostSettingsIn.omit({ codeinjection_head: true, codeinjection_foot: true }).strict().extend({ announcement: z.object({ text: z.string().max(250), visibility: z.array(z.enum(["visitors", "free_members", "paid_members"])).max(3), background: z.enum(["dark", "light", "accent"]) }).optional() });
      const p = GS.parse(patch); const out: Record<string, string> = {}; const changed: string[] = [];
      for (const [k, v] of Object.entries(p)) { if (v === undefined || k === "announcement") continue; out[k] = v as string; changed.push(k); }
      if (p.announcement) { const text = p.announcement.text.trim();
        out.announcement_content = text ? `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>` : ""; out.announcement_visibility = JSON.stringify(text ? p.announcement.visibility : []); out.announcement_background = p.announcement.background; changed.push("announcement"); }
      if (!changed.length) throw new Error("Nothing to change");
      await ghost.putSettings(conn(sid), out, staffToken(sid)); audit(by, "ghost.settings.changed", { siteId: sid, keys: changed }); // never the values
      return { ok: true, changed };
    },
    getBlogPageMeta: (sid) => readBlogPage(ghost, conn(sid)),
    setBlogPageMeta: async (sid, input, by) => {
      const m = BlogMetaIn.parse(input); if (!m.title && !m.description) throw new Error("Give a title, a description or both");
      const r = await ensureBlogPage(ghost, conn(sid), m); audit(by, "ghost.blogpage.changed", { siteId: sid, action: r.action }); // never the values
      return { ok: true, ...r };
    },
    listSiteThemes: (sid) => listSiteThemes(sid),
    importSiteTheme: (sid, name, by) => importSiteTheme(sid, name, by),
    getSiteMenu: async (sid) => ({ navigation: parseMenu(await readMenu(sid, "navigation")), secondary: parseMenu(await readMenu(sid, "secondary_navigation")) }),
    addMenuLink: (sid, link, by) => addMenuLink(sid, MenuLinkIn.parse(link), by),
    getSmtp: (sid) => digest.svc.smtpGet(sid),
    updateSmtp: (input, by, sid) => digest.svc.smtpPut(input, by, sid),
    sendTestEmail: (to, by, sid) => digest.svc.smtpTest(to, by, sid),
    getSlack: (sid) => digest.svc.slackGet(sid),
    updateSlack: (input, by, sid) => digest.svc.slackPut(input, by, sid),
    sendTestSlack: (by, sid) => digest.svc.slackTest(by, sid),
    getMattermost: (sid) => digest.svc.mattermostGet(sid),
    updateMattermost: (input, by, sid) => digest.svc.mattermostPut(input, by, sid),
    sendTestMattermost: (by, sid) => digest.svc.mattermostTest(by, sid),
    getDigest: () => digest.svc.digestGet(callerPrincipal()),
    updateDigest: (input, by) => digest.svc.digestPut(callerPrincipal(), input, by),
    sendDigestNow: () => digest.svc.digestSendNow(callerPrincipal()),
    listMissingPages: (sid) => { one("SELECT 1 FROM sites WHERE id=?", sid) ?? fail(404, "Site not found"); return missingFor(sid); },
    runAudit: async (sid, by) => { const a = startAudit(sid, by); await a.done; const r = loadAudit(a.id).report; if (!r) throw new Error(loadAudit(a.id).error ?? "Audit failed"); return { auditId: a.id, summary: r.summary, notes: r.notes, issues: r.issues.slice(0, 60).map((i) => ({ severity: i.severity, code: i.code, url: i.url, message: i.message })), truncated: r.issues.length > 60 }; },
    searchPhotos: (a) => searchPhotos(photoQuery.parse(a)),
    searchLogos: (qs) => findLogos(qs),
    listGhostImages: async (sid, qs) => { one("SELECT 1 FROM sites WHERE id=?", sid) ?? fail(404, "Site not found"); return ghost.ownLibrary(conn(sid), qs ?? ""); },
    listImages: (qs) => listImages(qs ?? "", access.visibleThemeIds(callerPrincipal())).map((i: any) => ({ ...i, ref: `asset:${i.file}` })),
    importImage: async (a, by) => {
      const now1 = Date.now(); const hits = (importHits.get(by) ?? []).filter((t) => now1 - t < 600_000); if (hits.length >= 30) throw new HttpError(429, "Too many image imports; try again in a few minutes");
      importHits.set(by, [...hits, now1]);
      const b = ImportIn.parse(Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)));
      const stored = await importImage(b, by); return { ...stored, ref: `asset:${stored.file}` };
    },
    listForms: (tid) => formSvc.formsOfTheme(tid),
    listFormEntries: (fid, o) => formSvc.entriesOf(formSvc.validForm(fid), o),
    markEntrySpam: (fid, eid, by) => formSvc.markSpam(formSvc.validForm(fid), eid, by),
    markEntryNotSpam: (fid, eid, by) => formSvc.markNotSpam(formSvc.validForm(fid), eid, by),
    updateFormEntry: (fid, eid, patch, by) => formSvc.updateEntry(formSvc.validForm(fid), eid, patch, by),
    addFormEntryNote: (fid, eid, body, by) => formSvc.addNote(formSvc.validForm(fid), eid, body, by),
    deleteFormEntry: (fid, eid, by) => formSvc.deleteEntry(formSvc.validForm(fid), eid, by),
    clearFormSpam: (fid, by) => formSvc.clearSpam(formSvc.validForm(fid), by),
    getIntegrationsStatus: () => integState(),
    getThemeScreenshot: async (tid, o, by) => { const { png } = await shootTheme(tid, o); audit(by, "screenshot", { themeId: tid, page: o.page, device: o.device, scale: o.scale, via: "tool" }); return { mimeType: "image/png", base64: Buffer.from(png).toString("base64") }; },
    listThemeVersions: (tid) => storeSvc.listVersions(tid),
    restoreThemeVersion: (tid, vid, by) => storeSvc.restoreVersion(tid, vid, by),
    listMySections: () => storeSvc.listMySections(),
    saveMySection: (name, tid, secId, by) => storeSvc.saveMySection(name, tid, secId, by),
    addMySectionToTheme: (tid, a, by) => { const m: any = storeSvc.getMySection(a.mySectionId); return applyCommands(tid, [{ op: "addSection", page: a.page, type: m.type, settings: m.settings, ...(a.index !== undefined ? { index: a.index } : {}) }], by); },
    getDonationsStatus: (sid) => donationsStatus(sid),
    createPost: async (sid, p, by) => { const r = await ghost.createDraft(conn(sid), { title: p.title, html: p.html, tags: p.tags }); audit(by, "post.created", { siteId: sid, status: "draft" }); const post = r.posts?.[0]; return { id: post?.id, url: post?.url, status: post?.status }; },
  };
  /** Every tool call is checked against the caller (the user behind the session or token) before it runs: same rules as the REST routes. */
  const enforceTool = (p: Principal, t: Tool, a: any) => {
    const spec = TOOL_ACCESS[t.name]; if (!spec) throw new HttpError(403, "This tool is not available");
    if (p.method === "token" && p.tokenScope === "read" && !t.readOnly) throw new HttpError(403, "This API token is read-only");
    if (spec.perm === "authenticated") return;
    if (spec.arg === "formId") { // a form belongs to the site of the theme it is in; one whose section was removed (or whose theme has no site) is for admins only
      if (!/^f_[a-f0-9]{20}$/.test(String(a.formId ?? ""))) throw new HttpError(404, "Form not found");
      const sid = formSiteOf(a.formId); if (!sid) { if (access.isAdmin(p)) return; throw new HttpError(404, "Form not found"); }
      return access.assert(p, spec.perm as any, sid);
    }
    if (spec.perm === "admin.settings") return a.siteId ? access.assert(p, "site.manage", a.siteId) : access.assert(p, "admin.settings"); // the mail tools act on one site when they name it
    let siteId: string | null = null;
    if (spec.arg === "themeId") { const row = one("SELECT site_id, created_by FROM themes WHERE id=?", a.themeId); if (!row || !access.themeVisible(p, row as any)) throw new HttpError(404, "Theme not found"); siteId = row.site_id ?? null; }
    else if (spec.arg === "siteId" && a.siteId) siteId = a.siteId;
    if (t.name === "deploy_theme") { const target = a.siteId ?? siteId; if (!target) throw new HttpError(400, "Choose a site to deploy to"); access.assert(p, "theme.deploy", target); if (a.confirmReplace) access.assert(p, "site.manage", target); return; }
    if (t.name === "save_my_section") { access.assert(p, "library.write"); return; } // the Wardrobe is shared: writing needs library rights; the source theme was checked as visible above
    if (t.name === "import_image" && a.provider === "ghost") { if (!a.siteId) throw new HttpError(400, "siteId is required to import from a Ghost site"); return access.assert(p, "theme.edit", a.siteId); }
    // The image lookups are read-only tools for theme editors: a read-only token keeps its editor's rights for them (writes were refused above).
    const lookup = ["search_photos", "search_logos", "list_images", "list_ghost_images"].includes(t.name); const pe = lookup ? ({ ...p, tokenScope: "full" } as Principal) : p;
    if (t.name === "list_ghost_images") return access.assert(pe, "theme.edit", a.siteId ?? "none");
    if (spec.perm === "library.write" && !spec.arg) return access.assert(pe, "library.write");
    if (t.name === "create_theme" && !a.siteId) return access.assert(p, "library.write");
    if (siteId) access.assert(p, spec.perm as any, siteId); else if (spec.arg === "siteId") access.assert(p, spec.perm as any, a.siteId ?? "none");
  };
  const tools = buildTools(svc).map((t): Tool => ({ ...t, run: (a, by) => { const p = requestContext.getStore()?.principal; if (p) enforceTool(p, t, a); return t.run(a, by); } }));


  const { startAudit, loadAudit } = mountAuditRoutes({ app, actor, q, one, run, audit, now, conn, staffToken, llmConfig: () => llmConfig(), loadTheme, applyCommands });

  // ---------- MCP server (FR-AI-04): external assistants (Claude Code, Hermes Agent, …) connect here with the API token ----------
  app.post("/mcp", async (c) => {
    let body: unknown; try { body = await c.req.json(); } catch { return c.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
    const by = actor(c);
    const r = await handleMcpBody(body, tools, by, (tool, ok) => audit(by, "mcp.tool", { tool, ok }));
    return r.json === undefined ? c.body(null, r.status as any) : c.json(r.json as any, r.status as any);
  });
  app.get("/mcp", (c) => c.json({ error: "This MCP server uses POST (stateless Streamable HTTP)" }, 405));

  const { speedFor } = mountSpeedRoutes({ app, actor, speedCfg, one, audit, kvGet: (k) => kvGet(k), kvSet: (k, v) => kvSet(k, v) });

  // ---------- the theme brief (FR-AI-06): an AI caller interviews the person before it builds ----------
  const briefThreshold = () => { const n = Number(kvGet("ai_brief_threshold")); return Number.isFinite(n) && n > 0 && n <= 1 ? n : DEFAULT_BRIEF_THRESHOLD; };
  const briefApi = {
    state: (id: string) => {
      const { doc } = loadTheme(id); const threshold = briefThreshold(); const b = doc.brief;
      if (!b) return { brief: null, threshold, note: "This theme has no brief (it was made by hand), so nothing is gated. Call update_theme_brief to start one." };
      const missing = briefMissing(b, threshold);
      return { brief: b, threshold, ready: missing.length === 0 || b.skipped, missing, required: REQUIRED_AREAS.map((a) => ({ area: a, help: AREA_HELP[a] })), ...(b.status === "interviewing" ? { next: briefBlocks(b) } : {}) };
    },
    start: (id: string, skip: boolean, by: string) => {
      const { doc } = loadTheme(id); if (!doc.brief) pushDoc(id, applyCommand(doc, { op: "setBrief", brief: skip ? skipBrief(emptyBrief()) : emptyBrief() }));
      audit(by, "theme.brief.started", { id, skipped: skip }); return briefApi.state(id);
    },
    update: (id: string, input: { areas?: Record<string, unknown>; confidence?: number; direction?: string; assumptions?: string[]; approve?: boolean; skipQuestions?: boolean }, by: string) => {
      const { doc } = loadTheme(id); let b = mergeBrief(doc.brief ?? emptyBrief(), input as any);
      if (input.skipQuestions) b = skipBrief(b);
      else if (input.approve) {
        const missing = briefMissing(b, briefThreshold());
        if (missing.length) throw new Error(`The brief is not ready to approve: ${missing.map((m) => (m.area ? m.area + ": " : "") + m.need).join(" | ")}`);
        b = ThemeBrief.parse({ ...b, status: "approved" });
      }
      pushDoc(id, applyCommand(doc, { op: "setBrief", brief: b })); audit(by, "theme.brief.updated", { id, status: b.status, skipped: b.skipped });
      return briefApi.state(id);
    },
  };

  const { llmConfig } = mountAiRoutes({ app, actor, kek, audit, briefStart: (id, by) => briefApi.start(id, false, by), kvGet: (k) => kvGet(k), kvSet: (k, v) => kvSet(k, v), loadTheme, themeView, tools, formInTheme: (tid, fid) => (formSvc.formsOfTheme(tid) as { formId: string }[]).some((f) => f.formId === fid) });


  const { FORM_TYPES, eachSection, findForm, listForms, ipSalt, formParam, missingFor, toolSvc: formSvc, formSiteOf } = mountFormsRoutes({ app, access, principalOf, actor, q, one, run, audit, now, kvGet, kvSet, trustProxy, publicBase, loadTheme, conn, captchaCfg: () => captchaSettings(integKey, (k) => kvGet(k)), mail: { ready: (sid) => digest.mail.ready(sid), send: (to, subject, text, sid) => digest.mail.send(to, subject, text, sid) } });
  const digest = mountDigestRoutes({ app, db, kek, access, principalOf, actor, audit, now, kvGet: (k) => kvGet(k), kvSet: (k, v) => kvSet(k, v), listForms, publicBase, mailer: mailer ?? smtpMailer, slackPoster, mattermostPoster, sleep: digestSleep });
  if ((digestTickMs ?? 60_000) > 0) setInterval(() => { void digest.digestTick(); }, digestTickMs ?? 60_000).unref();

  // ---------- public API v1 (FR-API-01/03): deploy, create+publish post, fetch deploys ----------
  app.get("/api/v1/openapi.json", (c) => c.json(buildOpenApi(tools)));
  app.post("/api/v1/themes/:id/deploy", handleDeploy);
  app.get("/api/v1/deploys", (c) => {
    const since = Number(c.req.query("since") ?? 0) || 0; const ok = new Set(access.visibleSiteIds(principalOf(c)));
    return c.json(q("SELECT * FROM deploys WHERE created>? ORDER BY created DESC LIMIT 100", since).filter((r) => r.site_id && ok.has(r.site_id)).map(deployView));
  });
  // Creates a DRAFT only. `publish` (and anything else unknown) is refused so a client that expects publishing finds out instead of silently getting a draft; publishing and newsletters happen on the Ghost site.
  app.post("/api/v1/sites/:id/posts", async (c) => {
    const b = z.object({ title: z.string().min(1).max(255), html: z.string().max(2_000_000), publish: z.literal(false).optional(), tags: z.array(z.string().max(80)).max(20).optional() }).strict().parse(await c.req.json());
    const r = await ghost.createDraft(conn(c.req.param("id")), { title: b.title, html: b.html, tags: b.tags });
    const post = r.posts?.[0]; audit(actor(c), "post.created", { siteId: c.req.param("id"), status: "draft" });
    return c.json({ id: post?.id, url: post?.url, status: post?.status }, 201);
  });

  // Every tool the MCP server and the assistant use is also a REST call (FR-API-01), so the three can never drift apart.
  app.post("/api/v1/tools/:name", async (c) => {
    const t = tools.find((x) => x.name === c.req.param("name")); if (!t) return fail(404, "Unknown tool. GET /api/v1/openapi.json lists them.");
    let body: unknown = {}; try { const txt = await c.req.text(); if (txt.trim()) body = JSON.parse(txt); } catch { return fail(400, "Body must be JSON"); }
    const parsed = t.schema.safeParse(body); if (!parsed.success) return fail(400, parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
    const by = actor(c);
    try { const result = await t.run(parsed.data, by); audit(by, "api.tool", { tool: t.name, ok: true }); return c.json({ result: isToolImage(result) ? { mimeType: result.__image.mimeType, base64: result.__image.data, note: result.note } : result }); }
    catch (e) { audit(by, "api.tool", { tool: t.name, ok: false }); if (e instanceof HttpError) throw e; return fail(400, e instanceof Error ? e.message : "Tool failed"); }
  });
  // v2: add a link to the Ghost menu (FR-API-03). Dropdown links are stored the way the theme expects ("- Label").
  const MenuLinkIn = z.object({ label: z.string().trim().min(1).max(58), url: z.string().trim().min(1).max(500), secondary: z.boolean().default(false), dropdown: z.boolean().default(false) });
  const readMenu = async (sid: string, key: "navigation" | "secondary_navigation") => {
    const st = await ghost.settings(conn(sid)); const raw = (st?.settings ?? []).find((x: any) => x.key === key)?.value; let list: { label: string; url: string }[] = [];
    try { const a = typeof raw === "string" ? JSON.parse(raw) : raw; if (Array.isArray(a)) list = a.map((n: any) => ({ label: String(n.label ?? "").slice(0, 60), url: String(n.url ?? "").slice(0, 500) })).filter((n) => n.label && n.url); } catch { /* start empty */ }
    return list;
  };
  const addMenuLink = async (sid: string, b: z.infer<typeof MenuLinkIn>, by: string) => {
    let href: string; try { href = menuUrl(b.url); } catch (e) { return fail(400, (e as Error).message); }
    const key = b.secondary ? "secondary_navigation" : "navigation"; const list = await readMenu(sid, key);
    const label = b.dropdown && list.length ? `${markerOf(list)} ${b.label}` : b.label; // a new child uses the prefix the live menu already uses
    if (list.some((n) => n.url === href && splitDropdown(n.label).label === b.label)) return { added: false, count: list.length };
    if (list.length >= 30) return fail(400, "The menu already has 30 links");
    list.push({ label, url: href }); await ghost.putSettings(conn(sid), { [key]: JSON.stringify(list) }, staffToken(sid));
    audit(by, "menu.link.added", { siteId: sid, key }); return { added: true, count: list.length };
  };
  app.post("/api/v1/sites/:id/menu-links", async (c) => { const r = await addMenuLink(c.req.param("id"), MenuLinkIn.parse(await c.req.json()), actor(c)); return c.json(r, r.added ? 201 : 200); });
  // Fetch form entries and waitlist signups (FR-API-02, FR-WL-06).
  app.get("/api/v1/forms/:formId/submissions", (c) => {
    const f = formParam(c); const since = Number(c.req.query("since") ?? 0) || 0; const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 200) || 200, 1), 1000);
    const rows = q("SELECT id,data,position,member_status,created FROM submissions WHERE form_id=? AND status='ok' AND created>? ORDER BY created LIMIT ?", f, since, limit);
    return c.json({ type: findForm(f)?.section.type ?? null, items: rows.map((r) => ({ id: r.id, created: r.created, position: r.position ?? null, member: r.member_status ?? null, data: JSON.parse(r.data) })) });
  });

  return Object.assign(app, { autoDeployTick, digestTick: digest.digestTick });
}

/** One realistic request body per tool, shown in the generated OpenAPI. A test parses every one against the tool's own schema, so they can't go stale. */
export const TOOL_EXAMPLES: Record<string, unknown> = {
  list_sites: {}, list_themes: {}, list_templates: {}, list_section_types: { type: "hero" },
  create_theme: { name: "Spring launch", template: "blank" }, get_theme: { themeId: "THEME_ID" },
  get_theme_brief: { themeId: "THEME_ID" }, check_theme_quality: { themeId: "THEME_ID" },
  update_theme_brief: { themeId: "THEME_ID", areas: { purpose: { value: "A neighbourhood bakery: visitors should order a weekend box", confidence: 0.9, source: "asked" } }, confidence: 0.6 },
  edit_theme: { themeId: "THEME_ID", commands: [{ op: "addSection", page: "home", type: "hero", settings: { title: "Hello", primaryLabel: "Join", primaryUrl: "/join/" } }] },
  undo_theme: { themeId: "THEME_ID" }, validate_theme: { themeId: "THEME_ID" },
  deploy_theme: { themeId: "THEME_ID", activate: true, confirmReplace: false },
  apply_template: { themeId: "TEMPLATE_ID", siteId: "SITE_ID" }, save_as_template: { themeId: "THEME_ID", name: "My template" },
  run_site_audit: { siteId: "SITE_ID" }, run_speed_test: { siteId: "SITE_ID", strategy: "mobile" }, list_missing_pages: { siteId: "SITE_ID" },
  get_site_menu: { siteId: "SITE_ID" }, list_site_themes: { siteId: "SITE_ID" }, import_site_theme: { siteId: "SITE_ID", name: "my-theme" }, add_menu_link: { siteId: "SITE_ID", label: "Events", url: "/events/", dropdown: false },
  get_blog_page_meta: { siteId: "SITE_ID" }, set_blog_page_meta: { siteId: "SITE_ID", title: "Blog | Example Site", description: "Essays, news and updates from Example Site: read the latest posts and browse the archive." },
  get_site_settings: { siteId: "SITE_ID" }, update_site_settings: { siteId: "SITE_ID", accent_color: "#4f46e5", announcement: { text: "Spring sale this weekend", visibility: ["visitors"], background: "accent" } },
  get_smtp_settings: {}, update_smtp_settings: { host: "smtp.example.com", port: 587, security: "starttls", user: "mailer", from: "vestment@example.com", password: "…" }, send_test_email: { to: "you@example.com" },
  get_slack_settings: { siteId: "<site id>" }, update_slack_settings: { siteId: "<site id>", webhookUrl: "https://hooks.slack.com/services/T000/B000/XXXX" }, send_test_slack: { siteId: "<site id>" },
  get_mattermost_settings: { siteId: "<site id>" }, update_mattermost_settings: { siteId: "<site id>", webhookUrl: "https://chat.example.com/hooks/abcdefghijklmnopqrstuvwxyz" }, send_test_mattermost: { siteId: "<site id>" },
  list_forms: { themeId: "THEME_ID" }, list_form_entries: { formId: "f_0123456789abcdef0123", status: "spam", limit: 20 },
  mark_entry_spam: { formId: "f_0123456789abcdef0123", entryId: "ENTRY_ID" }, mark_entry_not_spam: { formId: "f_0123456789abcdef0123", entryId: "ENTRY_ID" },
  delete_form_entry: { formId: "f_0123456789abcdef0123", entryId: "ENTRY_ID" }, update_form_entry: { formId: "f_0123456789abcdef0123", entryId: "ENTRY_ID", stage: "contacted", dueAt: "2026-01-31" }, add_form_entry_note: { formId: "f_0123456789abcdef0123", entryId: "ENTRY_ID", body: "Called back, left a message." }, clear_form_spam: { formId: "f_0123456789abcdef0123" },
  get_integrations_status: {}, get_theme_screenshot: { themeId: "THEME_ID", page: "home", device: "phone", scale: 1 },
  list_theme_versions: { themeId: "THEME_ID" }, restore_theme_version: { themeId: "THEME_ID", versionId: "VERSION_ID" },
  list_my_sections: {}, save_my_section: { name: "Our pricing table", themeId: "THEME_ID", sectionId: "SECTION_ID" }, add_my_section_to_theme: { themeId: "THEME_ID", mySectionId: "MY_SECTION_ID", page: "home" },
  get_donations_status: { siteId: "SITE_ID" },
  get_digest_settings: {}, update_digest_settings: { enabled: true, everyHours: 24, recipient: "you@example.com", detail: "preview", channel: "email" }, send_digest_now: {},
  search_photos: { q: "mountain lake", orientation: "landscape" }, search_logos: { q: "example.com" }, list_ghost_images: { siteId: "SITE_ID" }, list_images: { q: "team" }, import_image: { provider: "unsplash", url: "https://images.unsplash.com/photo-123", author: "Jane Doe", sourceUrl: "https://unsplash.com/photos/123", alt: "A lake at dawn" },
  create_post: { siteId: "SITE_ID", title: "Hello", html: "<p>First post</p>", tags: ["news"] },
};
function buildOpenApi(tools: Tool[]) {
  const toolPaths = Object.fromEntries(tools.map((t) => [`/api/v1/tools/${t.name}`, { post: { operationId: t.name, summary: t.description.split(". ")[0], description: t.description, "x-readOnly": t.readOnly, "x-destructive": t.destructive,
    requestBody: { required: true, content: { "application/json": { schema: inputSchema(t), ...(t.name in TOOL_EXAMPLES ? { example: TOOL_EXAMPLES[t.name] } : {}) } } }, responses: { "200": { description: "The tool's result, as { result }" }, "400": { description: "Invalid arguments or the tool refused" } } } }]));
  return { ...openapi, info: { ...openapi.info, version: "1.2.0", description: "Authenticate every call with `Authorization: Bearer <API token>` (Account → API token). Example: `curl -X POST $EDITOR/api/v1/tools/list_templates -H \"Authorization: Bearer $TOKEN\" -H \"Content-Type: application/json\" -d '{}'`. Tools marked x-destructive change a live site; deploy_theme refuses to replace the live theme unless confirmReplace is true." }, paths: { ...openapi.paths, ...toolPaths,
    "/api/v1/sites/{id}/menu-links": { post: { summary: "Add a link to the Ghost menu", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["label", "url"], properties: { label: { type: "string", maxLength: 58 }, url: { type: "string" }, secondary: { type: "boolean", default: false }, dropdown: { type: "boolean", default: false } } } } } }, responses: { "201": { description: "Added" }, "200": { description: "Already present" } } } },
    "/api/v1/forms/{formId}/submissions": { get: { summary: "Fetch form entries / waitlist signups newer than `since` (epoch ms)", parameters: [{ name: "formId", in: "path", required: true, schema: { type: "string" } }, { name: "since", in: "query", schema: { type: "integer" } }, { name: "limit", in: "query", schema: { type: "integer", maximum: 1000 } }], responses: { "200": { description: "Entries" } } } },
  } };
}
const openapi = {
  openapi: "3.0.3", info: { title: "Vestment API", version: "1.0.0" },
  components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } }, security: [{ bearer: [] }],
  paths: {
    "/api/v1/themes/{id}/deploy": { post: { summary: "Deploy a theme to its Ghost site", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { content: { "application/json": { schema: { type: "object", properties: { siteId: { type: "string" }, activate: { type: "boolean", default: true } } } } } }, responses: { "200": { description: "Deployed" }, "502": { description: "Deploy failed (see steps)" } } } },
    "/api/v1/sites/{id}/posts": { post: { summary: "Create a draft Ghost post (publish it, or send it as a newsletter, on the Ghost site)", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["title", "html"], properties: { title: { type: "string" }, html: { type: "string" }, tags: { type: "array", items: { type: "string" } } } } } } }, responses: { "201": { description: "Created" } } } },
    "/api/v1/deploys": { get: { summary: "Fetch deploys newer than `since` (epoch ms)", parameters: [{ name: "since", in: "query", schema: { type: "integer" } }], responses: { "200": { description: "List of deploys" } } } },
  },
};
export type { Files };
void getDef;
