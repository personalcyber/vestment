import Handlebars from "handlebars";
import type { PageType, Theme } from "./model.ts";
import { PAGE_TEMPLATE, isCustomPage } from "./model.ts";
import { flattenMenu } from "./util.ts";
import { buildTheme, type BuildOptions, type Files } from "./engine.ts";

const svg = (c: string, t: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="338"><rect width="100%" height="100%" fill="${c}"/><text x="50%" y="50%" fill="#fff" font-size="28" font-family="sans-serif" text-anchor="middle">${t}</text></svg>`)}`;
const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#0ea5e9", "#8b5cf6"];
export interface PreviewData { posts: any[]; site: any; navigation: any[]; secondary_navigation?: any[]; /** The site's Ghost recommendations (what `{{recommendations}}` lists). */ /** Ghost's own card stylesheet (cards.min.css) from the connected site: a live Ghost site loads it for every post, so the live-data preview must too. */ cardCss?: string; recommendations?: { id: string; title: string; url: string; favicon: string | null; featured_image: string | null; description: string }[] }

export function sampleData(): PreviewData {
  const author = { name: "Alex Rivera", slug: "alex", url: "/author/alex/", bio: "Writer and editor.", profile_image: svg("#64748b", "AR"), cover_image: svg("#0ea5e9", "Cover"),
    location: "Lisbon, Portugal", website: "https://example.com", twitter: "@alexrivera", twitter_url: "https://twitter.com/alexrivera", facebook: "alexrivera", facebook_url: "https://www.facebook.com/alexrivera", count: { posts: 6 } };
  const INTERNAL_TAG = { name: "#members-only", slug: "hash-members-only", url: "/404/", visibility: "internal", accent_color: null, feature_image: null }; // an internal tag, so the preview proves themes hide them
  const TAGS = [
    { name: "Updates", slug: "updates", url: "/tag/updates/", description: "News and product updates.", accent_color: "#6366f1", feature_image: svg("#6366f1", "U") },
    { name: "Guides", slug: "guides", url: "/tag/guides/", description: "How-tos and walkthroughs.", accent_color: "#059669", feature_image: svg("#059669", "G") },
    { name: "Notes", slug: "notes", url: "/tag/notes/", description: "Short thoughts.", accent_color: "#d97706", feature_image: svg("#d97706", "N") },
  ];
  const tag = TAGS[0]; const author2 = { ...author, name: "Sam Lee", slug: "sam", url: "/author/sam/", bio: "Designer and writer.", profile_image: svg("#0ea5e9", "SL"), count: { posts: 3 } };
  const posts = Array.from({ length: 6 }, (_, i) => ({
    title: ["Welcome to the new site", "How we ship every week", "A guide to calm email", "Designing for dark mode", "Notes on reading time", "What's next"][i],
    id: `post-${i + 1}`, slug: `post-${i + 1}`, url: `/post-${i + 1}/`, excerpt: "A short summary of the post that explains what readers will find inside.",
    feature_image: i === 4 ? null : svg(COLORS[i], `Post ${i + 1}`), feature_image_alt: "", published_at: new Date(Date.UTC(2026, 9, 20 - i * 3)).toISOString(),
    reading_time: `${i + 2} min read`, primary_author: i % 2 ? author2 : author, authors: i === 1 ? [author2, author] : [i % 2 ? author2 : author], primary_tag: TAGS[i % 3], tags: i === 0 ? [TAGS[0], TAGS[1], INTERNAL_TAG] : [TAGS[i % 3]], updated_at: new Date(Date.UTC(2026, 9, 24 - i * 3)).toISOString(), featured: i === 0 || i === 3,
    html: `<p>This is sample content for the preview.</p><h2>A heading</h2><p>More text with a <a href="#">link</a>.</p><pre><code>const x = 1;</code></pre><blockquote>A quote.</blockquote><table><thead><tr><th>Plan</th><th>Price</th></tr></thead><tbody><tr><th scope="row">Basic</th><td>$5</td></tr><tr><th scope="row">Pro</th><td>$15</td></tr></tbody></table>`,
  }));
  const recommendations = [{ id: "r1", title: "The Neighbour Gazette", url: "https://gazette.example/", favicon: null, featured_image: null, description: "Local news we trust." }, { id: "r2", title: "Slow Kitchen", url: "https://www.slowkitchen.example/", favicon: null, featured_image: null, description: "Recipes for unhurried weekends." }, { id: "r3", title: "Field Notes Weekly", url: "https://fieldnotes.example/", favicon: null, featured_image: null, description: "" }];
  return { posts, recommendations, site: { title: "My Publication", description: "Notes and essays", url: "/", recommendations_enabled: true, logo: null, cover_image: svg("#4f46e5", "Publication cover"), locale: "en" },
    navigation: [{ label: "Home", url: "/", slug: "home", current: true }, { label: "Blog", url: "/blog/", slug: "blog" }, { label: "About", url: "/about/", slug: "about" }] };
}

function fmtDate(iso: string, f: string) {
  const d = new Date(iso); const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return f.replace("YYYY", String(d.getUTCFullYear())).replace("MMM", M[d.getUTCMonth()]).replace("MM", String(d.getUTCMonth() + 1).padStart(2, "0"))
    .replace("DD", String(d.getUTCDate()).padStart(2, "0")).replace("D", String(d.getUTCDate()));
}

/** A tiny Ghost-compatible Handlebars environment: only the helpers our generated templates use. */
// A public tag nobody has used yet: tag summaries must leave it out, as they do on a real site.
const EMPTY_TAGS = [{ name: "Archive", slug: "archive", url: "/tag/archive/", visibility: "public", accent_color: null, feature_image: null, count: { posts: 0 } }];
/** Short content hash (FNV-1a), so an asset's URL changes whenever its bytes do and a CDN keyed on the URL cannot serve an old copy. */
function contentHash(f: string | Uint8Array): string {
  let h = 0x811c9dc5;
  if (typeof f === "string") for (let i = 0; i < f.length; i++) { h ^= f.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  else for (let i = 0; i < f.length; i++) { h ^= f[i]!; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
function ghostEnv(assetBase: string, d: PreviewData, pagerTpl = "", recTpl = "", files?: Files) {
  const hb = Handlebars.create();
  hb.registerHelper("asset", (p: string) => {
    const f = files?.get(`assets/${p}`);
    return f === undefined ? `${assetBase}${p}` : new hb.SafeString(`${assetBase}${hb.escapeExpression(p)}?v=${contentHash(f as string | Uint8Array)}`);
  });
  hb.registerHelper("ghost_head", () => new hb.SafeString('<meta name="generator" content="Ghost">' + (d.cardCss ? `<style data-ghost-cards>${d.cardCss.replace(/<\/style/gi, "")}</style>` : "")));
  hb.registerHelper("ghost_foot", () => "");
  hb.registerHelper("body_class", function (this: any) { return this.__page + "-template"; });
  hb.registerHelper("post_class", () => "post");
  // Ghost's {{#is "tag, author, index"}} context check: which of Ghost's page contexts the page being rendered counts as.
  hb.registerHelper("is", function (this: any, want: string, o: any) { const p = String(this?.__page ?? ""); const have = p === "home" ? ["home", "index"] : p === "posts" ? ["index"] : [p]; return String(want).split(",").map((w) => w.trim()).some((w) => have.includes(w)) ? o.fn(this) : o.inverse(this); });
  hb.registerHelper("foreach", function (this: any, ctx: any[], opts: any) {
    if (!Array.isArray(ctx)) return opts.inverse(this);
    const vis = opts.hash?.visibility; const shown = vis === "all" ? ctx : ctx.filter((x) => !(x && typeof x === "object" && x.visibility === "internal" && vis !== "internal"));
    const lim = Number(opts.hash?.limit); const list = lim > 0 ? shown.slice(0, lim) : shown;
    return list.map((item, i) => opts.fn(item, { data: { ...opts.data, first: i === 0, last: i === list.length - 1, index: i, number: i + 1 } })).join("");
  });
  hb.registerHelper("date", function (this: any, ...args: any[]) { const o = args.pop(); const first = args[0]; return fmtDate(typeof first === "string" && first ? first : (this.published_at ?? new Date().toISOString()), o.hash.format ?? "MMM D, YYYY"); });
  hb.registerHelper("link_class", function (this: any, o: any) { return o?.hash?.for && o.hash.for === d.posts[0]?.url ? "nav-current" : ""; });
  hb.registerHelper("navigation", function (o: any) { const list = (o?.hash?.type === "secondary" ? d.secondary_navigation ?? d.navigation.slice(1) : d.navigation) as any[]; return new hb.SafeString(`<ul class="nav">${list.map((n) => `<li class="nav-${n.slug}${n.current ? " nav-current" : ""}"><a href="${hb.escapeExpression(n.url)}">${hb.escapeExpression(n.label)}</a></li>`).join("")}</ul>`); });
  hb.registerHelper("excerpt", function (this: any, o: any) { const w = Number(o.hash.words ?? 50); return String(this.excerpt ?? "").split(/\s+/).slice(0, w).join(" "); });
  hb.registerHelper("reading_time", function (this: any) { return this.reading_time ?? ""; });
  hb.registerHelper("content", function (this: any) { return new hb.SafeString(this.html ?? ""); });
  hb.registerHelper("url", function (this: any) { return this.url ?? ""; });
  hb.registerHelper("encode", (s: string) => encodeURIComponent(String(s ?? "")));
  hb.registerHelper("plural", (n: number, o: any) => (n === 1 ? o.hash.singular : o.hash.plural).replace("%", String(n)));
  // {{#get "posts"|"tags"}}: Ghost fetches from its Content API; the preview serves the sample (or live) data instead.
  hb.registerHelper("get", function (this: any, resource: string, o: any) {
    const limit = o.hash?.limit === "all" ? 50 : Math.min(Math.max(Number(o.hash?.limit ?? 5) || 5, 1), 15);
    const fillF = (t: string) => t.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, path) => String(path.split(".").reduce((x: any, k: string) => x?.[k], this) ?? ""));
    const slugWanted = /(?:^|\+)slug:([\w-]+)/.exec(fillF(String(o.hash?.filter ?? "")))?.[1];
    if (resource === "tags") { const seen = new Map<string, any>(); for (const p of d.posts) for (const t of [p.primary_tag, ...(p.tags ?? [])]) if (t && !seen.has(t.slug)) seen.set(t.slug, { ...t, count: { posts: d.posts.filter((x) => (x.tags ?? [x.primary_tag]).some((y: any) => y?.slug === t.slug) || x.primary_tag?.slug === t.slug).length } }); for (const e of EMPTY_TAGS) if (!seen.has(e.slug)) seen.set(e.slug, e); return o.fn({ tags: [...seen.values()].filter((t) => !slugWanted || t.slug === slugWanted).sort((a: any, b: any) => (o.hash?.order ?? "").startsWith("count.posts") ? (b.count?.posts ?? 0) - (a.count?.posts ?? 0) : 0).slice(0, limit) }); }
    if (resource === "posts") { // honour the filter (featured:true, tag:x, primary_tag:x, author:x, primary_author:x, id:-x, joined with +) like Ghost does
      const ctx0: any = this; const fill = (t: string) => t.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, path) => String(path.split(".").reduce((a: any, k: string) => a?.[k], ctx0) ?? ""));
      const parts = String(o.hash?.filter ?? "").split("+").map((x) => fill(x.trim())).filter(Boolean);
      const keep = (p: any) => parts.every((part) => {
        const i = part.indexOf(":"); const k = part.slice(0, i), v = part.slice(i + 1);
        if (k === "featured") return !!p.featured === (v === "true");
        const neg = v.startsWith("-"), w = neg ? v.slice(1) : v; // a leading - means "not"
        if (k === "tag" || k === "tags") return (p.tags_all ?? [p.primary_tag?.slug]).includes(w) !== neg; if (k === "primary_tag") return (p.primary_tag?.slug === w) !== neg;
        if (k === "author" || k === "authors") return (p.authors_all ?? [p.primary_author?.slug]).includes(w) !== neg; if (k === "primary_author") return (p.primary_author?.slug === w) !== neg;
        if (k === "id") return v.startsWith("-") ? p.slug !== v.slice(1) && p.id !== v.slice(1) : p.slug === v || p.id === v;
        return true;
      });
      return o.fn({ posts: d.posts.filter(keep).slice(0, limit) });
    }
    if (resource === "authors") { const seen = new Map<string, any>(); for (const p of d.posts) for (const au of [p.primary_author, ...(p.authors ?? [])]) if (au && !seen.has(au.slug)) seen.set(au.slug, { ...au, count: { posts: d.posts.filter((x) => x.primary_author?.slug === au.slug).length } }); return o.fn({ authors: [...seen.values()].filter((x) => !slugWanted || x.slug === slugWanted).slice(0, limit) }); }
    return o.inverse(this);
  });
  hb.registerHelper("prev_post", function (this: any, o: any) { return d.posts[1] ? o.fn(d.posts[1]) : o.inverse(this); });
  hb.registerHelper("next_post", function (this: any, o: any) { return d.posts[2] ? o.fn(d.posts[2]) : o.inverse(this); });
  hb.registerHelper("comments", () => new hb.SafeString('<div class="gb-muted" style="padding:1rem;border:1px dashed currentColor;border-radius:8px">Ghost comments appear here on your live site.</div>'));
  hb.registerHelper("img_url", (u: string) => u);
  hb.registerHelper("page_url", (n: number) => `/page/${n}/`);
  // The theme's own partials/pagination.hbs, as Ghost would render it (the helper merges `pagination` into the context).
  // Ghost's {{recommendations}} (the site's own recommendations, rendered through partials/recommendations.hbs), {{readable_url}} and the one-argument form of {{#match}}.
  hb.registerHelper("recommendations", function (this: any, o: any) { const n = Math.max(1, Number(o?.hash?.limit) || 5); return new hb.SafeString(recTpl ? hb.compile(recTpl)({ recommendations: (d.recommendations ?? []).slice(0, n) }) : ""); });
  hb.registerHelper("readable_url", (u: string) => String(u ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
  hb.registerHelper("match", function (this: any, ...args: any[]) { const o = args.pop(); const [a, op, b] = args; const yes = args.length >= 3 ? (op === "!=" ? a != b : op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : op === "<=" ? a <= b : a == b) : args.length === 2 ? a == op : !!a; return yes ? o.fn(this) : o.inverse ? o.inverse(this) : ""; });
  hb.registerHelper("pagination", function (this: any) { return new hb.SafeString(pagerTpl ? hb.compile(pagerTpl)({ ...this, ...(this.pagination ?? {}) }) : ""); });
  return hb;
}

export function renderPage(theme: Theme, page: PageType | `custom-${string}`, opts: BuildOptions & { assetBase?: string; files?: Files; data?: Partial<PreviewData> } = {}): string {
  const files = opts.files ?? buildTheme(theme, { ...opts, preview: true }).files;
  const sample = sampleData();
  const d: PreviewData = { ...sample, ...(opts.data ?? {}) };
  const hb = ghostEnv(opts.assetBase ?? "/assets/", d, String(files.get("partials/pagination.hbs") ?? ""), String(files.get("partials/recommendations.hbs") ?? ""), files);
  if (theme.menu && !opts.data?.navigation) { // the theme's own menu is what deploy will push, so preview it
    const m = (l: { label: string; url: string; dropdown?: boolean }[]) => flattenMenu(l, theme.menu?.marker).map((n, i) => ({ label: n.label, url: n.url, slug: n.label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), current: i === 0 }));
    d.navigation = m(theme.menu.navigation); d.secondary_navigation = m(theme.menu.secondary);
  }
  if (!d.posts.length) d.posts = [];
  const tpl = (files.get(isCustomPage(page) ? `${page}.hbs` : PAGE_TEMPLATE[page]) as string).replace(/^\{\{!< default\}\}\s*/, "");
  const ctx: any = { __page: page, posts: d.posts, navigation: d.navigation, secondary_navigation: d.secondary_navigation ?? d.navigation.slice(1),
    pagination: { page: 1, pages: 3, total: 30, limit: 12, next: 2, prev: null }, meta_title: `${theme.name} — preview`, statusCode: 404 };
  const first = d.posts[0] ?? sample.posts[0];
  if (page === "post" || page === "page" || isCustomPage(page)) ctx.post = first;
  if (page === "tag") ctx.tag = first.primary_tag ?? sample.posts[0].primary_tag;
  if (page === "author") ctx.author = first.primary_author ?? sample.posts[0].primary_author;
  const data = { site: d.site, custom: { brand_color: theme.design.brand }, member: null, page: { show_title_and_feature_image: true } };
  ctx.body = hb.compile(tpl)(ctx, { data });
  return hb.compile(files.get("default.hbs") as string)(ctx, { data });
}

/** Rewrite the stylesheet's viewport-height units (`vh`, `svh`, `dvh`, `lvh`) to fixed pixels as if the window were `windowH` tall. The editor preview can be drawn in a frame much taller than a real window (it is scaled down to fit the pane), and `100vh` sections would otherwise stretch with it. */
export function pinViewportUnits(css: string, windowH: number): string {
  const px = windowH / 100;
  return css.replace(/(^|[^\w-])(\d*\.?\d+)[sdl]?vh\b/g, (_m, pre: string, n: string) => `${pre}calc(${n}*${px}px)`);
}
