import type { Context, Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import type { Auth, Principal } from "./auth.ts";
import { HttpError } from "./errors.ts";
import { DEFAULT_GROUPS, GROUPS, collect, countOf, exportBundle, importBundle, type Groups } from "./migrate.ts";

type Deps = { app: Hono; db: DatabaseSync; kek: Buffer; assetDir: string; auth: Auth; audit: (actor: string, action: string, detail?: unknown) => void; principalOf: (c: Context) => Principal };
export const MAX_BUNDLE_BYTES = 512 * 1024 * 1024;
const GroupsIn = z.object(Object.fromEntries(GROUPS.map((g) => [g, z.boolean().optional()]))).partial();

export function mountMigrateRoutes({ app, db, kek, assetDir, auth, audit, principalOf }: Deps) {
  const ctx = { db, kek, assetDir };
  const ownerOnly = (c: Context) => { const p = principalOf(c); if (p.role !== "owner") throw new HttpError(403, "Only the owner can export or import an installation."); auth.requireRecentAuth(p); return p; };

  /** What an export would contain, for the form. */
  app.get("/api/migrate/summary", (c) => { ownerOnly(c); const out: Record<string, Record<string, number>> = {};
    for (const g of GROUPS) out[g] = countOf(collect(ctx, { ...Object.fromEntries(GROUPS.map((x) => [x, false])), [g]: true } as Groups).data);
    return c.json({ groups: out, defaults: DEFAULT_GROUPS }); });

  app.post("/api/migrate/export", async (c) => {
    const p = ownerOnly(c); const b = z.object({ passphrase: z.string().max(512), groups: GroupsIn.optional() }).parse(await c.req.json());
    const groups = { ...DEFAULT_GROUPS, ...(b.groups ?? {}) } as Groups; const file = await exportBundle(ctx, groups, b.passphrase);
    audit(p.username, "migrate.export", { groups: GROUPS.filter((g) => groups[g]), bytes: file.length });
    return new Response(new Uint8Array(file), { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="vestment-${new Date().toISOString().slice(0, 10)}.vestment-bundle"`, "cache-control": "no-store" } });
  });

  /** Read the multipart upload: a `file`, the `passphrase`, optional `dryRun` ("1") and `groups` (JSON of booleans to leave out). */
  const readUpload = async (c: Context) => {
    if (Number(c.req.header("content-length") ?? 0) > MAX_BUNDLE_BYTES) throw new HttpError(413, "That file is larger than the importer accepts (512 MB).");
    const fd = await c.req.formData().catch(() => { throw new HttpError(400, "Send the bundle as a form upload."); });
    const f = fd.get("file"); if (!(f instanceof File)) throw new HttpError(400, "Choose a bundle file.");
    const pass = String(fd.get("passphrase") ?? ""); if (!pass) throw new HttpError(400, "Enter the passphrase you set when exporting.");
    let groups: Partial<Groups> | undefined; const g = fd.get("groups"); if (typeof g === "string" && g) { try { groups = GroupsIn.parse(JSON.parse(g)); } catch { throw new HttpError(400, "Bad group selection."); } }
    return { bytes: new Uint8Array(await f.arrayBuffer()), pass, dryRun: fd.get("dryRun") === "1", groups };
  };

  app.post("/api/migrate/import", async (c) => {
    const p = ownerOnly(c); const u = await readUpload(c); const r = await importBundle(ctx, u.bytes, u.pass, { dryRun: u.dryRun, groups: u.groups });
    if (!u.dryRun) audit(p.username, "migrate.import", { inserted: r.inserted, skipped: r.skipped });
    return c.json(r);
  });

  /** First-run restore: open only while the install has no users at all. The owner account arrives with the bundle, so sign in afterwards. */
  app.post("/api/auth/setup-import", async (c) => {
    if (db.prepare("SELECT 1 FROM users").get()) return c.json({ error: "Already set up" }, 409);
    const u = await readUpload(c); const r = await importBundle(ctx, u.bytes, u.pass, { dryRun: u.dryRun, groups: u.groups });
    if (!u.dryRun) { if (!db.prepare("SELECT 1 FROM users WHERE role='owner'").get()) throw new HttpError(400, "That bundle has no owner account. Export it again with Users included, or create the owner on the setup screen and import from Administration."); audit("setup", "migrate.import", { inserted: r.inserted, skipped: r.skipped }); }
    return c.json(r);
  });
}
