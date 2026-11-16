import { createHmac } from "node:crypto";

export interface GhostConn { url: string; adminKey: string }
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

export function normalizeGhostUrl(raw: string): string {
  const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Ghost URL must be http(s)");
  return u.origin + u.pathname.replace(/\/+$/, "");
}

export class GhostError extends Error {
  constructor(msg: string, public status: number) { super(msg); }
}

async function call(c: GhostConn, path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${c.url}/ghost/api/admin${path}`, {
    ...init, redirect: "manual",
    headers: { Authorization: `Ghost ${adminJwt(c.adminKey)}`, "Accept-Version": "v5.0", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let json: any; try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
  if (!res.ok) {
    const m = json?.errors?.[0]; // surface Ghost's own refusal reason (FR-DP-03)
    throw new GhostError(m ? `${m.message}${m.context ? `: ${m.context}` : ""}` : `Ghost responded ${res.status}`, res.status);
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
  themes: (c: GhostConn) => call(c, "/themes/"),
  /** Write settings (navigation, accent_color…). Values are stored by Ghost as strings. */
  async putSettings(c: GhostConn, settings: Record<string, string>, altAuth?: string) {
    const body = JSON.stringify({ settings: Object.entries(settings).map(([key, value]) => ({ key, value })) });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    try { return await call(c, "/settings/", { method: "PUT", body, headers }); }
    catch (e) {
      // Some Ghost versions reserve settings writes for staff tokens; retry once with it if provided.
      if (!(e instanceof GhostError) || e.status !== 403 || !altAuth) throw e;
      const res = await fetch(`${c.url}/ghost/api/admin/settings/`, { method: "PUT", body, redirect: "manual", headers: { ...headers, Authorization: `Ghost ${altAuth}`, "Accept-Version": "v5.0" } });
      if (!res.ok) throw new GhostError(`Ghost refused the settings change (${res.status})`, res.status);
      return res.json().catch(() => ({}));
    }
  },
  uploadRedirects(c: GhostConn, json: string) {
    const fd = new FormData();
    fd.append("redirects", new Blob([json], { type: "application/json" }), "redirects.json");
    return call(c, "/redirects/upload/", { method: "POST", body: fd });
  },
  /** Look up a post, page or tag by slug (returns the entity or undefined). */
  async findBySlug(c: GhostConn, kind: "posts" | "pages" | "tags", slug: string): Promise<any | undefined> {
    try { const r = await call(c, `/${kind}/slug/${encodeURIComponent(slug)}/`); return r?.[kind]?.[0]; } catch (e) { if (e instanceof GhostError && e.status === 404) return undefined; throw e; }
  },
  updateEntity: (c: GhostConn, kind: "posts" | "pages" | "tags", entity: { id: string; updated_at?: string }, patch: Record<string, string>) =>
    call(c, `/${kind}/${entity.id}/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind]: [{ ...patch, ...(entity.updated_at ? { updated_at: entity.updated_at } : {}) }] }) }),
  activateTheme: (c: GhostConn, name: string) => call(c, `/themes/${encodeURIComponent(name)}/activate/`, { method: "PUT" }),
  /** Create (and optionally publish) a post from HTML (FR-API-01). */
  createPost: (c: GhostConn, p: { title: string; html: string; status?: "draft" | "published"; tags?: string[] }) =>
    call(c, "/posts/?source=html", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ posts: [{ title: p.title, html: p.html, status: p.status ?? "draft", tags: (p.tags ?? []).map((name) => ({ name })) }] }),
    }),
};
