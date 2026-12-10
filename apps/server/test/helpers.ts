import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { hashPassword, sha256 } from "../src/crypto.ts";
import { newId } from "../src/users.ts";

/** An app on an in-memory database plus a tiny cookie-jar client per signed-in user. */
export function boot(opts: { trustProxy?: boolean; publicUrl?: string; clock?: () => number; updates?: import("../src/updates.ts").UpdateOpts extends infer U ? Partial<U> : never; app?: Partial<import("../src/app.ts").AppDeps> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gb-auth-")); const db = openDb(":memory:"); const kek = randomBytes(32);
  const app = createApp({ db, kek, dataDir: dir, trustProxy: opts.trustProxy, publicUrl: opts.publicUrl, clock: opts.clock, updates: opts.updates, ...opts.app });
  const client = () => {
    let cookie = "";
    const req = async (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => {
      const headers: Record<string, string> = { ...extra }; if (cookie) { headers.cookie = cookie; headers["x-gb-csrf"] = "1"; }
      if (body !== undefined) headers["content-type"] = "application/json";
      const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
      return res;
    };
    return { req, cookie: () => cookie, setCookie: (c: string) => { cookie = c; }, json: async (method: string, path: string, body?: unknown) => (await req(method, path, body)).json() };
  };
  return { app, db, kek, dir, client };
}
export type Booted = ReturnType<typeof boot>;

export const PW = "correct horse battery";
/** Create the first owner through the real setup route and return the signed-in client and API token. */
export async function setupOwner(b: Booted, username = "owner") {
  const c = b.client(); const r = await c.req("POST", "/api/auth/setup", { username, password: PW }); const j = await r.json();
  return { c, apiToken: j.apiToken as string, id: (b.db.prepare("SELECT id FROM users WHERE username=?").get(username) as any).id as string };
}
/** Insert a user directly (the admin routes come later in the plan) and return a signed-in client. */
export async function addUser(b: Booted, username: string, role: "owner" | "admin" | "user" = "user", opts: { password?: string; status?: string } = {}) {
  const id = newId("u"); b.db.prepare("INSERT INTO users(id,username,display_name,role,pw_hash,status,created) VALUES(?,?,?,?,?,?,?)").run(id, username, username, role, opts.password === undefined ? await hashPassword(PW) : await hashPassword(opts.password), opts.status ?? "active", Date.now());
  const c = b.client(); await c.req("POST", "/api/auth/login", { username, password: opts.password ?? PW });
  return { c, id };
}
export const grant = (b: Booted, userId: string, siteId: string, role: "viewer" | "editor" | "manager") => b.db.prepare("INSERT OR REPLACE INTO site_members(user_id,site_id,role) VALUES(?,?,?)").run(userId, siteId, role);
export { sha256 };
