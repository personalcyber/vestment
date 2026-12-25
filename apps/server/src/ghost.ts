import { createHmac } from "node:crypto";

export interface GhostConn { url: string; adminKey: string; /** Optional staff access token (<id>:<secret>): Ghost reserves some endpoints (settings, routes, redirects) for staff users and refuses Admin API keys there. */ staffToken?: string }
const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Ghost Admin API JWT (HS256, 5 min, aud /admin/). Key format "<id>:<hexsecret>". */
export function adminJwt(adminKey: string, now = Math.floor(Date.now() / 1000)): string {
  const [id, secret] = adminKey.split(":");
  if (!id || !/^[0-9a-f]+$/i.test(secret ?? "")) throw new Error("Admin API key must look like <id>:<secret>");
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT", kid: id }));
  const body = b64u(JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" }));
  const sig = createHmac("sha256", Buffer.from(secret, "hex")).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

/** A staff access token from a Ghost user profile is "<id>:<hexsecret>" and, like the Admin API key, must be sent as a signed JWT (Ghost answers "Invalid token" to the raw key). Anything else is sent as given. */
export const staffAuth = (token: string): string => (/^[0-9a-f]+:[0-9a-f]+$/i.test(token) ? adminJwt(token) : token);

/** Does Ghost accept this staff token? Reads the staff user it belongs to; never throws. */
export async function checkStaffToken(url: string, token: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${url}/ghost/api/admin/users/me/`, { redirect: "manual", headers: { Authorization: `Ghost ${staffAuth(token)}`, "Accept-Version": "v5.0" } });
    if (res.ok) { const j: any = await res.json().catch(() => ({})); return { ok: true, message: `Staff token accepted${j?.users?.[0]?.name ? ` (acts as ${j.users[0].name})` : ""}` }; }
    const j: any = await res.json().catch(() => ({})); const m = j?.errors?.[0]?.message;
    return { ok: false, message: `Ghost rejected the staff token${m ? `: ${m}` : ` (${res.status})`}` };
  } catch (e) { return { ok: false, message: `Could not reach Ghost to check the staff token: ${(e as Error).message}` }; }
}

export function normalizeGhostUrl(raw: string): string {
  const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Ghost URL must be http(s)");
  return u.origin + u.pathname.replace(/\/+$/, "");
}

export class GhostError extends Error {
  constructor(msg: string, public status: number) { super(msg); }
}

const NEEDS_STAFF = "Ghost only lets a staff access token do this, not the Admin API key. Add this site's staff access token (Ghost Admin → your profile → Staff access token) in the editor under the site's settings";
async function call(c: GhostConn, path: string, init: RequestInit = {}): Promise<any> {
  const send = (auth: string) => fetch(`${c.url}/ghost/api/admin${path}`, { ...init, redirect: "manual", headers: { Authorization: `Ghost ${auth}`, "Accept-Version": "v5.0", ...(init.headers ?? {}) } });
  let res = await send(adminJwt(c.adminKey));
  // Some endpoints refuse API keys outright (403); retry once as the staff user if we have a staff token.
  if (res.status === 403 && c.staffToken) res = await send(staffAuth(c.staffToken));
  const text = await res.text();
  let json: any; try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
  if (!res.ok) {
    const m = json?.errors?.[0]; // surface Ghost's own refusal reason (FR-DP-03)
    const msg = m ? `${m.message}${m.context ? `: ${m.context}` : ""}` : `Ghost responded ${res.status}`;
    throw new GhostError(res.status === 403 && /API tokens do not have permission|do not have permission to edit users|Permission error/i.test(msg) && !c.staffToken ? `${msg}. ${NEEDS_STAFF}.` : msg, res.status);
  }
  return json;
}

export const ghost = {
  site: (c: GhostConn) => call(c, "/site/"),
  async uploadTheme(c: GhostConn, name: string, zip: Uint8Array) {
    const fd = new FormData();
    fd.append("file", new Blob([zip as BlobPart], { type: "application/zip" }), `${name}.zip`);
    return call(c, "/themes/upload/", { method: "POST", body: fd });
  },
  posts: (c: GhostConn, limit = 9) => call(c, `/posts/?limit=${limit}&include=authors,tags&formats=html&filter=${encodeURIComponent("status:published")}&order=${encodeURIComponent("published_at desc")}`),
  settings: (c: GhostConn) => call(c, "/settings/"),
  /** Pictures already on the site, gathered from what uses them: Ghost's Admin API has no media-library listing. Each entry says where it is used. */
  async library(c: GhostConn): Promise<{ url: string; alt: string; where: string }[]> {
    const found = new Map<string, { url: string; alt: string; where: string }>();
    const add = (url: unknown, alt: unknown, where: string) => { if (typeof url === "string" && /^https?:\/\//.test(url) && !found.has(url)) found.set(url, { url, alt: typeof alt === "string" ? alt : "", where }); };
    const get = async (path: string) => { try { return await call(c, path); } catch { return {}; } }; // one unreadable kind must not hide the rest
    const [posts, pages, tags, users, st] = await Promise.all([
      get(`/posts/?limit=100&formats=html&fields=title,feature_image,feature_image_alt,og_image,twitter_image,html&order=${encodeURIComponent("published_at desc")}`),
      get(`/pages/?limit=50&formats=html&fields=title,feature_image,feature_image_alt,og_image,twitter_image,html`),
      get(`/tags/?limit=100&fields=name,feature_image,og_image,twitter_image`), get(`/users/?limit=50&fields=name,profile_image,cover_image`), this.settings(c).catch(() => ({}))]);
    for (const [kind, list] of [["Post", posts.posts], ["Page", pages.pages]] as const) for (const e of list ?? []) {
      add(e.feature_image, e.feature_image_alt, `${kind}: ${e.title}`); add(e.og_image, "", `${kind} social image: ${e.title}`); add(e.twitter_image, "", `${kind} social image: ${e.title}`);
      for (const m of String(e.html ?? "").matchAll(/<img\b[^>]*>/gi)) { const src = /\bsrc="([^"]+)"/i.exec(m[0])?.[1]; const alt = /\balt="([^"]*)"/i.exec(m[0])?.[1]; add(src, alt, `${kind}: ${e.title}`); }
    }
    for (const t of tags.tags ?? []) { add(t.feature_image, "", `Tag: ${t.name}`); add(t.og_image, "", `Tag: ${t.name}`); add(t.twitter_image, "", `Tag: ${t.name}`); }
    for (const u of users.users ?? []) { add(u.profile_image, u.name, `Author: ${u.name}`); add(u.cover_image, "", `Author: ${u.name}`); }
    for (const k of ["logo", "icon", "cover_image", "og_image", "twitter_image"]) add(((st as any)?.settings ?? []).find((x: any) => x.key === k)?.value, "", `Site ${k.replace(/_/g, " ")}`);
    return [...found.values()];
  },
  /** The site's own pictures (not other hosts), images only, optionally filtered by a word. Shared by the editor's picker and the MCP tool. */
  async ownLibrary(c: GhostConn, term = ""): Promise<{ url: string; alt: string; where: string }[]> {
    const items = await this.library(c); let publicOrigin = "";
    try { publicOrigin = new URL((await this.site(c))?.site?.url).origin; } catch { /* no public address */ }
    const own = new Set([new URL(c.url).origin, publicOrigin].filter(Boolean)); const w = term.trim().toLowerCase();
    return items.filter((i) => { try { return own.has(new URL(i.url).origin) && /^\/content\/(images|media)\//.test(new URL(i.url).pathname); } catch { return false; } })
      .filter((i) => /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(i.url)).filter((i) => !w || `${i.where} ${i.alt} ${i.url}`.toLowerCase().includes(w)).slice(0, 300);
  },
  /** Upload an image to Ghost's media storage; returns the public URL. */
  async uploadImage(c: GhostConn, bytes: Uint8Array, filename: string, mime: string, purpose: "image" | "icon" = "image"): Promise<string> {
    const fd = new FormData();
    fd.append("file", new Blob([bytes as BlobPart], { type: mime }), filename); fd.append("purpose", purpose);
    const r = await call(c, "/images/upload/", { method: "POST", body: fd });
    const url = r?.images?.[0]?.url; if (typeof url !== "string") throw new GhostError("Ghost did not return an image URL", 502);
    return url;
  },
  /** The site's current routes.yaml as text, or undefined if Ghost has none. */
  async getRoutes(c: GhostConn): Promise<string | undefined> {
    const res = await fetch(`${c.url}/ghost/api/admin/settings/routes/yaml/`, { redirect: "manual", headers: { Authorization: `Ghost ${adminJwt(c.adminKey)}`, "Accept-Version": "v5.0" } });
    if (res.status === 404) return undefined; if (!res.ok) throw new GhostError(`Ghost responded ${res.status} reading routes`, res.status);
    return res.text();
  },
  uploadRoutes(c: GhostConn, yaml: string) {
    const fd = new FormData(); fd.append("routes", new Blob([yaml], { type: "application/x-yaml" }), "routes.yaml");
    return call(c, "/settings/routes/yaml/", { method: "POST", body: fd });
  },
  /** Publish a post directly. No `newsletter` parameter is sent, so nobody is emailed. */
  createPublished: (c: GhostConn, p: { title: string; html: string; custom_excerpt?: string; published_at?: string; tags: { name: string; slug?: string }[] }) =>
    call(c, "/posts/?source=html", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ posts: [{ ...p, status: "published" }] }) }),
  async idsByTag(c: GhostConn, tagSlug: string): Promise<string[]> {
    const r = await call(c, `/posts/?filter=${encodeURIComponent("tag:" + tagSlug)}&limit=all&fields=id`);
    return (r?.posts ?? []).map((p: any) => String(p.id));
  },
  deleteEntity: (c: GhostConn, kind: "posts" | "tags", id: string) => call(c, `/${kind}/${encodeURIComponent(id)}/`, { method: "DELETE" }),
  /** Add a member (e.g. a waitlist signup) with a label so they can be emailed from Ghost later. */
  createMember: (c: GhostConn, m: { email: string; name?: string; label: string }) =>
    call(c, "/members/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ members: [{ email: m.email, ...(m.name ? { name: m.name } : {}), labels: m.label ? [{ name: m.label }] : [] }] }) }),
  themes: (c: GhostConn) => call(c, "/themes/"),
  /** The zip of an installed theme (GET /themes/<name>/download/). Not JSON, so it does not go through call(). Capped at 50 MB. */
  async downloadTheme(c: GhostConn, name: string): Promise<Uint8Array> {
    const send = (auth: string) => fetch(`${c.url}/ghost/api/admin/themes/${encodeURIComponent(name)}/download/`, { redirect: "manual", signal: AbortSignal.timeout(60_000), headers: { Authorization: `Ghost ${auth}`, "Accept-Version": "v5.0" } });
    let res = await send(adminJwt(c.adminKey));
    if (res.status === 403 && c.staffToken) res = await send(staffAuth(c.staffToken));
    if (!res.ok) throw new GhostError(`The site did not allow the theme download (Ghost responded ${res.status}).`, res.status);
    const MAX = 50 * 1024 * 1024; if (Number(res.headers.get("content-length")) > MAX) throw new GhostError("The theme download is larger than the importer accepts.", 413);
    const buf = new Uint8Array(await res.arrayBuffer()); if (buf.length > MAX) throw new GhostError("The theme download is larger than the importer accepts.", 413);
    return buf;
  },
  /** Write settings (navigation, accent_color…). Values are stored by Ghost as strings. */
  async putSettings(c: GhostConn, settings: Record<string, string>, altAuth?: string) {
    const body = JSON.stringify({ settings: Object.entries(settings).map(([key, value]) => ({ key, value })) });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    try { return await call(c, "/settings/", { method: "PUT", body, headers }); }
    catch (e) {
      // Some Ghost versions reserve settings writes for staff tokens; retry once with it if provided.
      if (!(e instanceof GhostError) || e.status !== 403 || !altAuth) throw e;
      const res = await fetch(`${c.url}/ghost/api/admin/settings/`, { method: "PUT", body, redirect: "manual", headers: { ...headers, Authorization: `Ghost ${staffAuth(altAuth)}`, "Accept-Version": "v5.0" } });
      if (!res.ok) throw new GhostError(`Ghost refused the settings change (${res.status})`, res.status);
      return res.json().catch(() => ({}));
    }
  },
  /** Set the active theme's custom settings (e.g. brand_color). Ghost keeps the value stored from the first install and ignores a changed theme default, so a redeploy must write it. Staff-only on Ghost 6. */
  putThemeSettings: (c: GhostConn, settings: Record<string, string>) =>
    call(c, "/custom_theme_settings/", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ custom_theme_settings: Object.entries(settings).map(([key, value]) => ({ key, value })) }) }),
  uploadRedirects(c: GhostConn, json: string) {
    const fd = new FormData();
    fd.append("redirects", new Blob([json], { type: "application/json" }), "redirects.json");
    return call(c, "/redirects/upload/", { method: "POST", body: fd });
  },
  /** Create and publish a page from HTML (used for custom-template pages on deploy). Nobody is emailed: pages never are. */
  createPage: (c: GhostConn, p: { title: string; slug: string; html: string; custom_template?: string; meta_title?: string; meta_description?: string }) =>
    call(c, "/pages/?source=html", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages: [{ ...p, status: "published" }] }) }),
  /** Look up a post, page or tag by slug (returns the entity or undefined). */
  async findBySlug(c: GhostConn, kind: "posts" | "pages" | "tags" | "users", slug: string): Promise<any | undefined> {
    try { const r = await call(c, `/${kind}/slug/${encodeURIComponent(slug)}/`); return r?.[kind]?.[0]; } catch (e) { if (e instanceof GhostError && e.status === 404) return undefined; throw e; }
  },
  /** A post or page with its Lexical body (the format Ghost 5+ edits in). */
  async getWithLexical(c: GhostConn, kind: "posts" | "pages", slug: string): Promise<any | undefined> {
    try { const r = await call(c, `/${kind}/slug/${encodeURIComponent(slug)}/?formats=lexical`); return r?.[kind]?.[0]; } catch (e) { if (e instanceof GhostError && e.status === 404) return undefined; throw e; }
  },
  /** `users` are the site's authors (staff): Ghost's Admin API keeps them under /users/. */
  updateEntity: (c: GhostConn, kind: "posts" | "pages" | "tags" | "users", entity: { id: string; updated_at?: string }, patch: Record<string, string>) =>
    call(c, `/${kind}/${entity.id}/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind]: [{ ...patch, ...(entity.updated_at ? { updated_at: entity.updated_at } : {}) }] }) }),
  /** The site's recommendations (Ghost Admin → Settings → Growth → Recommendations). Needs a Ghost that has the feature (5.x and newer). */
  async recommendations(c: GhostConn): Promise<{ id: string; title: string; url: string; excerpt: string; image: string; favicon: string }[]> {
    const r = await call(c, "/recommendations/?limit=all&order=" + encodeURIComponent("created_at desc"));
    return (r?.recommendations ?? []).map((x: any) => ({ id: String(x.id ?? ""), favicon: String(x.favicon ?? ""), title: String(x.title ?? ""), url: String(x.url ?? ""), excerpt: String(x.excerpt ?? x.description ?? ""), image: String(x.featured_image ?? x.favicon ?? "") }));
  },
  /** Every post, page or tag with its body, tags and status, for copying between sites. */
  async listAll(c: GhostConn, kind: "posts" | "pages" | "tags"): Promise<any[]> {
    const q = kind === "tags" ? "" : "&include=tags&formats=html,lexical"; const out: any[] = [];
    for (let page = 1; page <= 50; page++) { const r = await call(c, `/${kind}/?limit=50&page=${page}${q}&order=${encodeURIComponent(kind === "tags" ? "name asc" : "published_at asc")}`); out.push(...(r?.[kind] ?? [])); if (!r?.meta?.pagination?.next) break; }
    return out;
  },
  /** Posts or pages for the bulk editor: the fields it shows, with tags and tiers, newest edit first. */
  async listContent(c: GhostConn, kind: "posts" | "pages"): Promise<any[]> {
    const out: any[] = [];
    for (let page = 1; page <= 50; page++) { const r = await call(c, `/${kind}/?limit=100&page=${page}&include=tags,tiers&order=${encodeURIComponent("updated_at desc")}&fields=${encodeURIComponent("id,title,slug,status,visibility,featured,custom_excerpt,updated_at,published_at,url,meta_title,meta_description,og_image,feature_image,feature_image_alt")}`); out.push(...(r?.[kind] ?? [])); if (!r?.meta?.pagination?.next) break; }
    return out;
  },
  /** One post or page as it is on the site right now, with its tags and tiers. */
  async getContent(c: GhostConn, kind: "posts" | "pages", id: string): Promise<any | undefined> {
    try { const r = await call(c, `/${kind}/${encodeURIComponent(id)}/?include=tags,tiers`); return r?.[kind]?.[0]; } catch (e) { if (e instanceof GhostError && e.status === 404) return undefined; throw e; }
  },
  /** The post or page text (HTML) and picture address, for drafting an excerpt. */
  async getForExcerpt(c: GhostConn, kind: "posts" | "pages", id: string): Promise<{ title: string; html: string; image: string; imageAlt: string } | undefined> {
    try { const r = await call(c, `/${kind}/${encodeURIComponent(id)}/?formats=html`); const e = r?.[kind]?.[0]; return e ? { title: String(e.title ?? ""), html: String(e.html ?? ""), image: String(e.feature_image ?? ""), imageAlt: String(e.feature_image_alt ?? "") } : undefined; } catch (err) { if (err instanceof GhostError && err.status === 404) return undefined; throw err; }
  },
  /** A post or page as background for the AI: title, text (HTML), public address and status. */
  async getForReference(c: GhostConn, kind: "posts" | "pages", id: string): Promise<{ title: string; html: string; url: string; status: string } | undefined> {
    try { const r = await call(c, `/${kind}/${encodeURIComponent(id)}/?formats=html&fields=${encodeURIComponent("title,html,url,status")}`); const e = r?.[kind]?.[0]; return e ? { title: String(e.title ?? ""), html: String(e.html ?? ""), url: String(e.url ?? ""), status: String(e.status ?? "") } : undefined; } catch (err) { if (err instanceof GhostError && err.status === 404) return undefined; throw err; }
  },
  async tagList(c: GhostConn): Promise<{ id: string; name: string; slug: string; visibility: string; count: number }[]> {
    const out: any[] = []; for (let page = 1; page <= 20; page++) { const r = await call(c, `/tags/?limit=100&page=${page}&include=count.posts&order=${encodeURIComponent("name asc")}`); out.push(...(r?.tags ?? [])); if (!r?.meta?.pagination?.next) break; }
    return out.map((t) => ({ id: String(t.id), name: String(t.name), slug: String(t.slug), visibility: String(t.visibility ?? "public"), count: Number(t.count?.posts) || 0 }));
  },
  /** Membership tiers (for "specific tiers" access). A site without tiers, or a key that may not read them, gives an empty list. */
  async tierList(c: GhostConn): Promise<{ id: string; name: string; type: string; active: boolean }[]> {
    try { const r = await call(c, "/tiers/?limit=all"); return (r?.tiers ?? []).map((t: any) => ({ id: String(t.id), name: String(t.name), type: String(t.type ?? ""), active: t.active !== false })); } catch { return []; }
  },
  createEntity: (c: GhostConn, kind: "posts" | "pages" | "tags", e: Record<string, unknown>) => call(c, `/${kind}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind]: [e] }) }),
  replaceEntity: (c: GhostConn, kind: "posts" | "pages" | "tags", id: string, e: Record<string, unknown>) => call(c, `/${kind}/${id}/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind]: [e] }) }),
  activateTheme: (c: GhostConn, name: string) => call(c, `/themes/${encodeURIComponent(name)}/activate/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" }), // Ghost refuses a body-less PUT: "Request body must be JSON, sent with a Content-Type of application/json"
  /** Create a DRAFT post from HTML. There is deliberately no status, publish date or newsletter here: a draft can only be published, scheduled or emailed from the Ghost site itself. */
  createDraft: (c: GhostConn, p: { title: string; html: string; custom_excerpt?: string; tags?: string[] }) =>
    call(c, "/posts/?source=html", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ posts: [{ title: p.title, html: p.html, ...(p.custom_excerpt ? { custom_excerpt: p.custom_excerpt } : {}), ...(p.tags?.length ? { tags: p.tags.map((name) => ({ name })) } : {}), status: "draft" }] }),
    }),
};
