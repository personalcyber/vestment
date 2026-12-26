import type { Context, MiddlewareHandler } from "hono";
import type { DatabaseSync } from "node:sqlite";
import type { Principal } from "./auth.ts";
import { HttpError } from "./errors.ts";

export type SiteRole = "viewer" | "editor" | "manager";
export type Perm = "site.view" | "submissions.view" | "theme.edit" | "theme.deploy" | "site.manage" | "site.create" | "library.write" | "admin.users" | "admin.settings" | "admin.audit";
const RANK: Record<SiteRole, number> = { viewer: 1, editor: 2, manager: 3 };
/** The lowest site role that holds each site-level permission. */
const SITE_PERMS: Partial<Record<Perm, SiteRole>> = { "site.view": "viewer", "submissions.view": "editor", "theme.edit": "editor", "theme.deploy": "manager", "site.manage": "manager" };
const READ_ONLY_PERMS = new Set<Perm>(["site.view", "submissions.view"]);

type Scope = "site" | "theme" | "form" | "audit" | "deploy" | "none";
interface Rule { m: "GET" | "WRITE" | "ANY"; re: RegExp; scope: Scope; perm: Perm | "authenticated" }
const R = (m: Rule["m"], re: RegExp, scope: Scope, perm: Rule["perm"]): Rule => ({ m, re, scope, perm });
/**
 * The one table that decides who may call what. First match wins; a route that matches nothing is refused (fail closed), so a new route
 * cannot ship unguarded. Group 1 of each pattern is the resource id (site, theme, form, audit or deploy id).
 */
export const ROUTE_RULES: Rule[] = [
  // ---- sign-in, own account (the handlers check the caller themselves) ----
  R("ANY", /^\/api\/(auth|account|token|tokens)(\/|$)/, "none", "authenticated"),
  // ---- one site ----
  R("GET", /^\/api\/sites\/([^/]+)\/(members|audit-log)$/, "site", "site.manage"),
  R("WRITE", /^\/api\/users\/[^/]+\/sites\/([^/]+)$/, "site", "site.manage"),
  R("GET", /^\/api\/sites\/([^/]+)\/(ghost-settings|donations-status|routes-backup)$/, "site", "site.manage"),
  R("GET", /^\/api\/sites\/([^/]+)(\/(preview-data|missing|audits|speed|menu|sample-content|ghost-library))?$/, "site", "site.view"),
  R("WRITE", /^\/api\/sites\/([^/]+)\/(audit|speed)$/, "site", "theme.edit"),
  R("WRITE", /^\/api\/sites\/([^/]+)\/themes\/import$/, "site", "theme.edit"),
  R("ANY", /^\/api\/sites\/([^/]+)(\/.*)?$/, "site", "site.manage"),
  R("GET", /^\/api\/overview$/, "none", "authenticated"), // the handler lists only the sites the caller can see
  R("GET", /^\/api\/sites$/, "none", "authenticated"), R("WRITE", /^\/api\/sites$/, "none", "site.create"),
  // ---- one theme ----
  R("GET", /^\/api\/themes\/([^/]+)\/forms$/, "theme", "submissions.view"),
  R("GET", /^\/api\/themes\/([^/]+)\/auto-deploy$/, "theme", "theme.deploy"),
  R("GET", /^\/api\/themes\/([^/]+)(\/.*)?$/, "theme", "site.view"),
  R("WRITE", /^\/api\/themes\/([^/]+)\/(validate|screenshot|focus)$/, "theme", "site.view"),
  R("WRITE", /^\/api\/themes\/([^/]+)\/(apply|save-as-template)$/, "theme", "site.view"), // the handler checks the rest: edit rights on the target site (apply) or library.write (save as template)
  R("WRITE", /^\/api\/themes\/([^/]+)\/deploy$/, "theme", "theme.deploy"),
  R("WRITE", /^\/api\/themes\/([^/]+)\/auto-deploy(\/run)?$/, "theme", "theme.deploy"),
  R("WRITE", /^\/api\/themes\/([^/]+)(\/.*)?$/, "theme", "theme.edit"),
  R("GET", /^\/api\/themes$/, "none", "authenticated"), R("WRITE", /^\/api\/themes$/, "none", "authenticated"), // creation is checked against the target site in the handler
  // ---- forms and what visitors sent ----
  R("GET", /^\/api\/(?:v1\/)?forms\/([^/]+)\/(submissions|export\.csv)$/, "form", "submissions.view"),
  R("GET", /^\/api\/forms\/([^/]+)\/(assignees|submissions\/[^/]+\/notes)$/, "form", "submissions.view"),
  R("WRITE", /^\/api\/forms\/([^/]+)\/submissions(\/.*)?$/, "form", "theme.edit"),
  R("WRITE", /^\/api\/forms\/([^/]+)\/spam$/, "form", "theme.edit"),
  R("WRITE", /^\/api\/forms\/([^/]+)\/spam$/, "form", "theme.edit"),
  // ---- SEO audits and deploy results ----
  R("GET", /^\/api\/audits\/([^/]+)(\/export)?$/, "audit", "site.view"),
  R("WRITE", /^\/api\/audits\/([^/]+)\/(apply|post-fix\/apply)$/, "audit", "site.manage"),
  R("WRITE", /^\/api\/audits\/([^/]+)(\/.*)?$/, "audit", "theme.edit"),
  R("GET", /^\/api\/deploys\/([^/]+)$/, "deploy", "site.view"),
  // ---- public API v1 ----
  R("GET", /^\/api\/v1\/(openapi\.json|deploys)$/, "none", "authenticated"),
  R("GET", /^\/api\/v1\/missing-pages$/, "none", "authenticated"), // the handler checks ?siteId=
  R("WRITE", /^\/api\/v1\/sites\/([^/]+)\/(menu-links|posts)$/, "site", "site.manage"),
  R("WRITE", /^\/api\/v1\/themes\/([^/]+)\/deploy$/, "theme", "theme.deploy"),
  R("WRITE", /^\/api\/v1\/tools\/[^/]+$/, "none", "authenticated"), // each tool checks the caller (tools.ts)
  // ---- shared library: readable by everyone signed in, writable by editors and above ----
  R("GET", /^\/api\/(assets|images|my-sections|sections|icons|strings|templates|capabilities|config|ai\/config)(\/.*)?$/, "none", "authenticated"),
  R("WRITE", /^\/api\/(assets|fonts|images|my-sections)(\/.*)?$/, "none", "library.write"),
  R("WRITE", /^\/api\/calendar\/check$/, "none", "authenticated"),
  R("ANY", /^\/api\/inbox(\/.*)?$/, "none", "authenticated"), // the dashboard inbox; the handlers only list forms the caller may read
  R("ANY", /^\/api\/digest(\/.*)?$/, "none", "authenticated"), // a user's own digest subscription; the handlers only offer forms the caller may read
  // ---- instance administration ----
  R("ANY", /^\/api\/(integrations|research|ai\/(config|test|models))(\/.*)?$/, "none", "admin.settings"),
  R("ANY", /^\/api\/settings(\/.*)?$/, "none", "admin.settings"),
  R("ANY", /^\/api\/users(\/.*)?$/, "none", "admin.users"),
  R("ANY", /^\/api\/update(\/.*)?$/, "none", "admin.settings"), // the handlers narrow this to the owner
  R("ANY", /^\/api\/migrate(\/.*)?$/, "none", "admin.settings"), // the handlers narrow this to the owner
  R("ANY", /^\/api\/audit(\/.*)?$/, "none", "admin.audit"),
];

/** The rule that decides a request, or undefined when none does (the middleware then refuses it). Exported so a test can prove every route has one. */
export const ruleFor = (method: string, path: string): Rule | undefined => { const write = !['GET', 'HEAD', 'OPTIONS'].includes(method); return ROUTE_RULES.find((r) => (r.m === "ANY" || (r.m === "GET") === !write) && r.re.test(path)); };

export function createAccess(deps: { db: DatabaseSync; formSite: (formId: string) => string | null | undefined; onDenied?: (p: Principal, info: { method: string; path: string; status: number; perm: string }) => void }) {
  const { db } = deps; const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as any | undefined;
  const isAdmin = (p: Principal) => p.role === "owner" || p.role === "admin";
  const siteExists = (id: string) => !!one("SELECT 1 FROM sites WHERE id=?", id);

  /** The role a principal holds on a site, or null (owners and admins are managers everywhere). */
  const siteRole = (p: Principal, siteId: string): SiteRole | null => {
    if (isAdmin(p)) return siteExists(siteId) ? "manager" : null;
    return (one("SELECT role FROM site_members WHERE user_id=? AND site_id=?", p.userId, siteId)?.role as SiteRole | undefined) ?? null;
  };
  const anyEditor = (p: Principal) => isAdmin(p) || !!one("SELECT 1 FROM site_members WHERE user_id=? AND role IN ('editor','manager') LIMIT 1", p.userId);
  const can = (p: Principal, perm: Perm, siteId?: string): boolean => {
    if (p.method === "token" && p.tokenScope === "read" && !READ_ONLY_PERMS.has(perm)) return false;
    if (perm === "site.create" || perm === "admin.users" || perm === "admin.settings" || perm === "admin.audit") return isAdmin(p);
    if (perm === "library.write") return anyEditor(p);
    const need = SITE_PERMS[perm]; if (!need) return false;
    if (!siteId) return isAdmin(p) || (need === "editor" ? anyEditor(p) : false);
    const r = siteRole(p, siteId); return !!r && RANK[r] >= RANK[need];
  };
  const visibleSiteIds = (p: Principal): string[] => (isAdmin(p) ? db.prepare("SELECT id FROM sites").all() : db.prepare("SELECT site_id AS id FROM site_members WHERE user_id=?").all(p.userId) as any[]).map((r: any) => r.id);
  /** Themes the principal may see: those on a visible site, plus unlinked ones they created (owners/admins see every unlinked one). */
  const themeVisible = (p: Principal, t: { site_id: string | null; created_by: string | null }) => (t.site_id ? siteRole(p, t.site_id) !== null : isAdmin(p) || t.created_by === p.userId);
  const visibleThemeIds = (p: Principal): string[] => (db.prepare("SELECT id, site_id, created_by FROM themes").all() as any[]).filter((t) => themeVisible(p, t)).map((t) => t.id);
  const describe = (p: Principal) => ({ role: p.role, sites: isAdmin(p) ? (db.prepare("SELECT id FROM sites").all() as any[]).map((s) => ({ siteId: s.id, role: "manager" })) : (db.prepare("SELECT site_id, role FROM site_members WHERE user_id=?").all(p.userId) as any[]).map((m) => ({ siteId: m.site_id, role: m.role })),
    perms: (["site.create", "library.write", "admin.users", "admin.settings", "admin.audit"] as Perm[]).filter((x) => can(p, x)) });

  /** Resolve the site a rule's resource belongs to. `undefined` = unknown resource (answer 404). */
  type Resolved = { siteId: string | null; visible: boolean } | undefined;
  const resolve = (p: Principal, scope: Scope, id: string): Resolved => {
    if (scope === "site") return siteExists(id) ? { siteId: id, visible: siteRole(p, id) !== null } : undefined;
    if (scope === "theme") { const t = one("SELECT site_id, created_by FROM themes WHERE id=?", id); return t ? { siteId: t.site_id, visible: themeVisible(p, t) } : undefined; }
    if (scope === "audit") { const a = one("SELECT site_id FROM audits WHERE id=?", id); return a ? { siteId: a.site_id, visible: siteRole(p, a.site_id) !== null } : undefined; }
    if (scope === "deploy") { const d = one("SELECT d.site_id, d.theme_id, t.created_by, t.site_id AS tsite FROM deploys d LEFT JOIN themes t ON t.id=d.theme_id WHERE d.id=?", id); if (!d) return undefined; const sid = d.site_id ?? d.tsite; return { siteId: sid ?? null, visible: sid ? siteRole(p, sid) !== null : isAdmin(p) || d.created_by === p.userId }; }
    const sid = deps.formSite(id); if (sid === undefined) return { siteId: null, visible: isAdmin(p) };   // a form whose section was removed: its entries stay readable by admins only
    return { siteId: sid, visible: sid ? siteRole(p, sid) !== null : isAdmin(p) };
  };

  const scopeMw: MiddlewareHandler = async (c, next) => {
    const path = c.req.path; if (!path.startsWith("/api/")) return next();
    if (/^\/api\/(health|auth\/(setup|setup-import|login|login\/mfa|status)|auth\/passkeys\/(status|login\/.*)|invites\/.*)$/.test(path)) return next();
    const p = c.get("principal" as never) as Principal | undefined; if (!p) return next();
    const write = !["GET", "HEAD", "OPTIONS"].includes(c.req.method);
    const rule = ROUTE_RULES.find((r) => (r.m === "ANY" || (r.m === "GET") === !write) && r.re.test(path));
    if (!rule) return c.json({ error: "Not found" }, 404);
    if (p.method === "token" && p.tokenScope === "read" && write && !/^\/api\/v1\/tools\//.test(path)) return c.json({ error: "This API token is read-only" }, 403);
    if (rule.perm === "authenticated") return next();
    if (rule.scope === "none") { if (can(p, rule.perm)) return next(); deps.onDenied?.(p, { method: c.req.method, path, status: 403, perm: String(rule.perm) }); return c.json({ error: "You do not have access to this" }, 403); }
    const id = decodeURIComponent(rule.re.exec(path)![1]); const res = resolve(p, rule.scope, id);
    if (!res || !res.visible) { deps.onDenied?.(p, { method: c.req.method, path, status: 404, perm: String(rule.perm) }); return c.json({ error: "Not found" }, 404); }   // a resource you cannot see does not exist for you
    if (!can(p, rule.perm, res.siteId ?? undefined) && !(res.siteId === null && rule.perm !== "theme.deploy" && rule.perm !== "site.manage")) { deps.onDenied?.(p, { method: c.req.method, path, status: 403, perm: String(rule.perm) }); return c.json({ error: "You do not have permission to do this" }, 403); }
    return next();
  };
  const assert = (p: Principal, perm: Perm, siteId?: string) => { if (!can(p, perm, siteId)) throw new HttpError(siteId && siteRole(p, siteId) === null ? 404 : 403, siteId && siteRole(p, siteId) === null ? "Not found" : "You do not have permission to do this"); };
  return { siteRole, can, assert, visibleSiteIds, visibleThemeIds, themeVisible, describe, scopeMw, isAdmin };
}
export type Access = ReturnType<typeof createAccess>;
