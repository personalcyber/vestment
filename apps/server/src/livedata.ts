import type { PreviewData } from "@ghost-editor/core";

/** Ghost post HTML is staff-authored but is rendered in our origin's preview: strip active content defensively. */
export function cleanHtml(html: string): string {
  return String(html ?? "")
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[\s\S]*?(<\s*\/\s*\1\s*>|$)/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("|')\s*(javascript|data|vbscript):[^"']*\2/gi, '$1=$2#$2');
}
const readingTime = (html: string) => `${Math.max(1, Math.ceil(String(html).replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length / 265))} min read`;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Map Ghost Admin API responses to the shape our preview renderer expects. */
export function mapLiveData(base: string, postsRes: any, settingsRes: any, recs: { id?: string; title: string; url: string; excerpt: string; image: string; favicon?: string }[] = []): PreviewData {
  const abs = (u: string) => (u ? (/^https?:\/\//.test(u) ? u : base + u) : u);
  const setting = (k: string) => (settingsRes?.settings ?? []).find((x: any) => x.key === k)?.value;
  const path = (u: string) => { try { return new URL(u, base).pathname; } catch { return "/"; } };
  const posts = (postsRes?.posts ?? []).map((p: any) => {
    const a = p.primary_author ?? p.authors?.[0]; const tg = p.primary_tag ?? p.tags?.[0];
    return {
      title: str(p.title), slug: str(p.slug), url: path(str(p.url)), excerpt: str(p.custom_excerpt || p.excerpt),
      feature_image: p.feature_image ? str(p.feature_image) : null, feature_image_alt: str(p.feature_image_alt),
      published_at: str(p.published_at) || new Date().toISOString(), reading_time: readingTime(p.html ?? ""), html: cleanHtml(p.html ?? ""),
      featured: !!p.featured, tags_all: (p.tags ?? []).map((t: any) => str(t.slug)), authors_all: (p.authors ?? []).map((x: any) => str(x.slug)),
      primary_author: a ? { name: str(a.name), slug: str(a.slug), url: path(str(a.url)), bio: str(a.bio), profile_image: a.profile_image ? str(a.profile_image) : null, cover_image: a.cover_image ? str(a.cover_image) : null, location: str(a.location), website: str(a.website), twitter: str(a.twitter), twitter_url: a.twitter ? `https://twitter.com/${str(a.twitter).replace(/^@/, "")}` : "", facebook: str(a.facebook), facebook_url: a.facebook ? `https://www.facebook.com/${str(a.facebook)}` : "", count: { posts: Number(a.count?.posts) || 0 } } : undefined,
      primary_tag: tg ? { visibility: str(tg.visibility) || "public", name: str(tg.name), slug: str(tg.slug), url: path(str(tg.url)), description: str(tg.description), feature_image: tg.feature_image ? str(tg.feature_image) : null, accent_color: /^#[0-9a-f]{6}$/i.test(str(tg.accent_color)) ? tg.accent_color : null } : undefined,
    };
  });
  const nav = (key: string) => (Array.isArray(setting(key)) ? setting(key) : (() => { try { return JSON.parse(setting(key) ?? "[]"); } catch { return []; } })()) as { label: string; url: string }[];
  const mapNav = (items: { label: string; url: string }[]) => items.map((n, i) => ({ label: str(n.label), url: path(str(n.url)), slug: str(n.label).toLowerCase().replace(/[^a-z0-9]+/g, "-"), current: i === 0 }));
  return {
    posts,
    recommendations: recs.filter((r) => /^https?:\/\//i.test(r.url) && r.title).map((r, i) => ({ id: str(r.id) || `rec-${i}`, title: r.title, url: r.url, favicon: r.favicon ? str(r.favicon) : null, featured_image: r.image ? str(r.image) : null, description: r.excerpt })),
    site: { recommendations_enabled: setting("recommendations_enabled") !== false && setting("recommendations_enabled") !== "false", title: str(setting("title")) || "Your site", description: str(setting("description")), url: "/", logo: setting("logo") ? abs(str(setting("logo"))) : null, cover_image: setting("cover_image") ? abs(str(setting("cover_image"))) : null, locale: str(setting("locale")) || "en" },
    navigation: mapNav(nav("navigation")), secondary_navigation: mapNav(nav("secondary_navigation")),
  } as PreviewData;
}

/** Ghost's card stylesheet from the site itself (/public/cards.min.css), as `{{ghost_head}}` adds it on a live site. Plain CSS only: imports and anything that could close the style tag are dropped. Empty when the site does not serve it. */
const cardCache = new Map<string, { at: number; css: string }>();
export async function ghostCardCss(siteUrl: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const base = siteUrl.replace(/\/+$/, ""); const hit = cardCache.get(base);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.css;
  let css = "";
  try {
    const r = await fetchFn(`${base}/public/cards.min.css`, { signal: AbortSignal.timeout(5000), redirect: "error" });
    const text = r.ok && /css/i.test(r.headers.get("content-type") ?? "") ? await r.text() : "";
    css = text.length <= 300_000 ? text.replace(/@import[^;]*;?/gi, "").replace(/<\/?style/gi, "") : "";
  } catch { /* the preview just goes without */ }
  cardCache.set(base, { at: Date.now(), css }); return css;
}
