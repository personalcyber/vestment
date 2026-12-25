import { z } from "zod";
import { ghost, type GhostConn } from "./ghost.ts";

/** The Ghost page that the /blog/ collection is bound to (`data: page.blog` in the generated routes.yaml). */
export const BLOG_SLUG = "blog";
export const BlogMetaIn = z.object({
  title: z.string().trim().min(10, "The search title needs at least 10 characters").max(60, "The search title can be at most 60 characters").optional(),
  description: z.string().trim().min(50, "The meta description needs at least 50 characters").max(160, "The meta description can be at most 160 characters").optional(),
}).strict();
export type BlogMeta = z.infer<typeof BlogMetaIn>;

type GhostApi = Pick<typeof ghost, "findBySlug" | "createPage" | "updateEntity">;

/**
 * Makes sure a published Ghost page with the slug `blog` exists, and sets its search title and description.
 * - Missing: it is created (published) with a one-line placeholder body.
 * - Existing: only meta_title and meta_description change (never the body), and only to non-empty values; a draft is published, because Ghost binds only published pages.
 * Throws when anything fails, so a caller never applies routes that point at a page that is not there.
 */
export async function ensureBlogPage(api: GhostApi, c: GhostConn, input: { title?: string; description?: string }): Promise<{ action: "created" | "updated" | "unchanged"; note: string }> {
  const m = BlogMetaIn.parse({ ...(input.title?.trim() ? { title: input.title } : {}), ...(input.description?.trim() ? { description: input.description } : {}) });
  const existing = await api.findBySlug(c, "pages", BLOG_SLUG);
  if (!existing) {
    await api.createPage(c, { title: "Blog", slug: BLOG_SLUG, html: "<p>The posts list is shown automatically on this address.</p>", ...(m.title ? { meta_title: m.title } : {}), ...(m.description ? { meta_description: m.description } : {}) });
    return { action: "created", note: "Created the published “blog” page" };
  }
  const patch: Record<string, string> = {};
  if (m.title && m.title !== (existing.meta_title ?? "")) patch.meta_title = m.title;
  if (m.description && m.description !== (existing.meta_description ?? "")) patch.meta_description = m.description;
  const publish = existing.status !== "published";
  if (publish) patch.status = "published";
  if (!Object.keys(patch).length) return { action: "unchanged", note: "The “blog” page is already up to date" };
  await api.updateEntity(c, "pages", existing, patch);
  return { action: "updated", note: `Updated the “blog” page (${Object.keys(patch).map((k) => k.replace("_", " ")).join(", ")}); its content was left alone` };
}

export async function readBlogPage(api: Pick<typeof ghost, "findBySlug" | "getRoutes">, c: GhostConn) {
  const p = await api.findBySlug(c, "pages", BLOG_SLUG);
  let routesBound = false; try { routesBound = /data:\s*page\.blog\b/.test((await api.getRoutes(c)) ?? ""); } catch { /* unreadable */ }
  return { exists: !!p, published: p?.status === "published", title: String(p?.meta_title ?? ""), description: String(p?.meta_description ?? ""), routesBound };
}
