// Copy posts, pages and tags from one connected Ghost site to another, uploading their pictures to the destination.
import { imageInfo } from "@ghost-editor/core";
import { ghost, type GhostConn } from "./ghost.js";
import { downloadImage } from "./images.js";

export interface CopyOptions { posts: boolean; pages: boolean; tags: boolean; replaceExisting: boolean }
export interface CopyReport { created: Record<string, number>; replaced: Record<string, number>; skipped: { kind: string; slug: string; reason: string }[]; images: { copied: number; failed: string[] }; notes: string[] }

const FIELDS = ["title", "slug", "status", "published_at", "featured", "feature_image", "feature_image_alt", "feature_image_caption", "custom_excerpt", "meta_title", "meta_description", "og_image", "og_title", "og_description", "twitter_image", "twitter_title", "twitter_description", "canonical_url", "custom_template", "codeinjection_head", "codeinjection_foot"];
const TAG_FIELDS = ["name", "slug", "description", "feature_image", "visibility", "meta_title", "meta_description", "og_image", "og_title", "og_description", "twitter_image", "twitter_title", "twitter_description", "canonical_url", "accent_color", "codeinjection_head", "codeinjection_foot"];
const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => o[k] !== null && o[k] !== undefined && o[k] !== "").map((k) => [k, o[k]]));
const NOT_PICTURE = /\/content\/(files|media)\/|\.(pdf|mp3|mp4|m4a|mov|webm|ogg|wav|zip|docx?|xlsx?|pptx?|svg)(\?|$)/i; // files and media cards stay as they are
const isPublicHttps = (u: URL) => u.protocol === "https:" && !/^(localhost|\[.*\])$/i.test(u.hostname) && !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname);

export async function copyContent(from: GhostConn, to: GhostConn, o: CopyOptions): Promise<CopyReport> {
  const rep: CopyReport = { created: {}, replaced: {}, skipped: [], images: { copied: 0, failed: [] }, notes: [] };
  const fromOrigin = new URL(from.url).origin, toOrigin = new URL(to.url).origin;
  const memo = new Map<string, string | null>();
  /** Copy one picture across; the original address is kept (and reported) if it cannot be fetched. */
  const move = async (url: string): Promise<string> => {
    if (memo.has(url)) return memo.get(url) ?? url;
    let out: string | null = null;
    try {
      const u = new URL(url); if (u.origin === toOrigin) { memo.set(url, null); return url; }
      const bytes = await downloadImage(url, (x) => x.origin === fromOrigin || isPublicHttps(x)); const info = imageInfo(bytes)!;
      const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" } as Record<string, string>)[info.mime] ?? "img";
      const base = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "image").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 60) || "image";
      out = await ghost.uploadImage(to, bytes, `${base}.${ext}`, info.mime); rep.images.copied++;
    } catch { rep.images.failed.push(url); }
    memo.set(url, out); return out ?? url;
  };
  const rewrite = async (text: string): Promise<string> => {
    // Only picture slots: image/gallery cards ("src"), bookmark thumbnails, and <img src> in HTML.
    const urls = [...new Set([...text.matchAll(/(?:"(?:src|thumbnail|thumbnailSrc)"\s*:\s*"|\bsrc=")(https?:\/\/[^"\\]+)/g)].map((m) => m[1]).filter((u) => !NOT_PICTURE.test(u)))];
    for (const u of urls) { const n = await move(u); if (n !== u) text = text.split(u).join(n); }
    return text;
  };
  const count = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };

  if (o.tags) {
    const have = new Set((await ghost.listAll(to, "tags")).map((t) => t.slug));
    for (const t of await ghost.listAll(from, "tags")) {
      if (have.has(t.slug)) { rep.skipped.push({ kind: "tag", slug: t.slug, reason: "already exists" }); continue; }
      const e: Record<string, any> = pick(t, TAG_FIELDS); for (const k of ["feature_image", "og_image", "twitter_image"]) if (e[k]) e[k] = await move(e[k]);
      try { await ghost.createEntity(to, "tags", e); count(rep.created, "tags"); } catch (x) { rep.skipped.push({ kind: "tag", slug: t.slug, reason: (x as Error).message }); }
    }
  }
  for (const kind of ["posts", "pages"] as const) {
    if (!o[kind]) continue;
    for (const src of await ghost.listAll(from, kind)) {
      const one = kind === "posts" ? "post" : "page";
      try {
        const e: Record<string, any> = pick(src, FIELDS);
        for (const k of ["feature_image", "og_image", "twitter_image"]) if (e[k]) e[k] = await move(e[k]);
        if (src.lexical) e.lexical = await rewrite(src.lexical); else if (src.html) { e.html = await rewrite(src.html); }
        e.visibility = src.visibility === "tiers" ? "members" : src.visibility ?? "public";
        if (src.tags?.length) e.tags = src.tags.map((t: any) => ({ name: t.name, slug: t.slug }));
        if (e.status === "scheduled" && new Date(e.published_at) <= new Date()) e.status = "published"; // a past schedule would be refused
        const existing = await ghost.findBySlug(to, kind, src.slug);
        if (existing) {
          if (!o.replaceExisting) { rep.skipped.push({ kind: one, slug: src.slug, reason: "already exists on the destination" }); continue; }
          await ghost.replaceEntity(to, kind, existing.id, { ...e, updated_at: existing.updated_at }); count(rep.replaced, kind);
        } else { await ghost.createEntity(to, kind, e); count(rep.created, kind); }
      } catch (x) { rep.skipped.push({ kind: one, slug: src.slug, reason: (x as Error).message.slice(0, 200) }); }
    }
  }
  if (rep.images.failed.length) rep.notes.push(`${rep.images.failed.length} picture${rep.images.failed.length > 1 ? "s" : ""} could not be copied and still point at the original address.`);
  rep.notes.push("Posts keep the destination's default author; members, comments and the original authors are not copied. No emails are sent.");
  return rep;
}
