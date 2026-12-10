import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField, iconSvg } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { CardImg, ciClass, FeaturedOnly, AuthorFilter, postFilter, responsiveSrc, head, HeadAlign } from "./kit.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/** A compact post card used by related / tagged lists (inside a Ghost {{#foreach posts}} block). */
const pcard = `<li class="gb-pc gb-card"><a class="gb-pc-link" href="{{url}}">{{#if feature_image}}<img class="gb-pc-img" ${responsiveSrc("feature_image", "(min-width:900px) 33vw, (min-width:560px) 50vw, 100vw")} alt="" loading="lazy">{{else}}<span class="gb-pc-img gb-pc-ph"></span>{{/if}}<span class="gb-pc-body"><b class="gb-pc-title">{{title}}</b><time class="gb-meta" datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></span></a></li>`;
const ptile = `<li class="gb-pt"><a class="gb-pt-link" href="{{url}}">{{#if feature_image}}<img class="gb-pt-img" ${responsiveSrc("feature_image", "(min-width:900px) 33vw, 100vw")} alt="" loading="lazy">{{/if}}<span class="gb-pt-body">{{#if primary_tag}}<span class="gb-pt-tag">{{primary_tag.name}}</span>{{/if}}<b class="gb-pt-title">{{title}}</b></span></a></li>`;
const PT_CSS = `.gb-pt-grid{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))}.gb-pt{margin:0}.gb-pt-link{position:relative;display:flex;align-items:flex-end;min-height:18rem;height:100%;padding:1.6rem;overflow:hidden;color:#fff;text-decoration:none;background:#071626;border-radius:calc(var(--gb-radius)*.4);box-shadow:0 .6rem 1.6rem rgba(0,0,0,.18)}.gb-pt-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55;transition:transform .5s ease,opacity .3s}.gb-pt-link::before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(to top,rgba(5,14,26,.88),rgba(5,14,26,.15))}.gb-pt-link:hover .gb-pt-img,.gb-pt-link:focus-visible .gb-pt-img{transform:scale(1.05);opacity:.7}.gb-pt-body{position:relative;z-index:2;display:flex;flex-direction:column;gap:.5rem}.gb-pt-tag{font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;color:#d9e2ec}.gb-pt-title{font-family:var(--gb-font-h);font-size:1.6rem;line-height:1.2}.gb-pt-more .gb-pt-link{align-items:center;justify-content:flex-start}.gb-pt-more .gb-pt-title{font-size:1.8rem}.gb-pt-all{font-weight:700;text-decoration:underline;text-underline-offset:.25em}@media(prefers-reduced-motion:reduce){.gb-pt-img{transition:none}}`;
const PC_CSS = `.gb-pc-grid{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))}.gb-pc{padding:0;overflow:hidden}.gb-pc-link{display:block;color:inherit;text-decoration:none;height:100%}.gb-pc-link:hover .gb-pc-title{color:var(--gb-link)}.gb-pc-img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.gb-pc-ph{background:var(--gb-surface)}.gb-pc-body{display:flex;flex-direction:column;gap:.3rem;padding:1rem 1.2rem}`;

// ---- Related posts (post page) ----
const RelatedSchema = Common.extend({ title: z.string().default("Keep reading"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(2).max(6).default(3), cardImage: CardImg, style: z.enum(["cards", "tiles"]).default("cards").describe("cards: picture above the title. tiles: dark picture tiles with the title over them, and a last tile linking to the post\u2019s tag."), relatedBy: z.enum(["tag", "author", "any"]).default("tag").describe("What makes a post related: the same main tag, the same main author, or nothing (latest posts)."), featuredOnly: FeaturedOnly });
export const relatedPosts: SectionDef<typeof RelatedSchema> = {
  type: "related-posts", label: "Related posts", category: "Post", pages: ["post"], schema: RelatedSchema,
  render(s, ctx, id) {
    const tiles = s.style === "tiles";
    const items = (filter: string) => `{{#get "posts" limit="${s.limit}" filter="${filter}"}}{{#foreach posts}}${tiles ? ptile : pcard}{{/foreach}}{{/get}}`;
    const more = tiles && s.relatedBy === "tag" ? `{{#if primary_tag}}<li class="gb-pt gb-pt-more"><a class="gb-pt-link" href="{{primary_tag.url}}"><span class="gb-pt-body"><b class="gb-pt-title">{{primary_tag.name}}</b><span class="gb-pt-all">${esc(ctx.t("See all articles"))} \u2192</span></span></a></li>{{/if}}` : "";
    const grid = (inner: string, cap = false) => tiles ? `<ul class="gb-pt-grid${cap ? ` gb-pt-cap-${s.limit}` : ""}">${inner}${more}</ul>` : `<ul class="gb-pc-grid ${ciClass(s, ctx)}${cap ? ` gb-pc-cap-${s.limit}` : ""}">${inner}</ul>`;
    const feat = s.featuredOnly ? "+featured:true" : "";
    // Related by tag or author uses the current post's own. If it has fewer matches than the number asked for, the list is topped up with the latest other posts (never the same post twice), and the grid shows no more than the configured number. A post without a tag or author gets the latest posts.
    const topUp = (key: string, slug: string) => grid(`${items(`${key}:${slug}+id:-{{id}}` + feat)}${items(`${key}:-${slug}+id:-{{id}}` + feat)}`, true);
    const latest = grid(items("id:-{{id}}" + feat));
    const by = s.relatedBy === "author" ? `{{#if primary_author}}${topUp("primary_author", "{{primary_author.slug}}")}{{else}}${latest}{{/if}}`
      : s.relatedBy === "tag" ? `{{#if primary_tag}}${topUp("primary_tag", "{{primary_tag.slug}}")}{{else}}${latest}{{/if}}` : latest;
    return wrap("related-posts", s, ctx, `${head(s, ctx)}{{#post}}${by}{{/post}}`, id);
  },
  css: PC_CSS + PT_CSS + [2, 3, 4, 5, 6].map((n) => `.gb-pt-cap-${n}>:nth-child(n+${n + 1}):not(.gb-pt-more){display:none}`).join("") + [2, 3, 4, 5, 6].map((n) => `.gb-pc-cap-${n}>:nth-child(n+${n + 1}){display:none}`).join(""),
};

// ---- Previous / next post (post page) ----
const NavSchema = Common.extend({});
export const postNav: SectionDef<typeof NavSchema> = {
  type: "post-nav", label: "Previous / next post", category: "Post", pages: ["post"], schema: NavSchema,
  render(s, ctx, id) {
    const one = (helper: string, label: string, cls: string) => `{{#${helper}}}<a class="gb-pn ${cls}" href="{{url}}"><span class="gb-meta">${esc(label)}</span><b>{{title}}</b></a>{{/${helper}}}`;
    return wrap("post-nav", s, ctx, `{{#post}}<nav class="gb-pn-row" aria-label="${esc(ctx.t("Posts"))}">${one("prev_post", ctx.t("Previous"), "gb-pn-prev")}${one("next_post", ctx.t("Next"), "gb-pn-next")}</nav>{{/post}}`, id);
  },
  css: `.gb-pn-row{display:flex;gap:1rem;justify-content:space-between}.gb-pn{flex:1 1 0;display:flex;flex-direction:column;gap:.2rem;padding:1rem 1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);color:var(--gb-text);text-decoration:none}.gb-pn:hover{border-color:var(--gb-brand)}.gb-pn-prev{margin-inline-end:auto}.gb-pn-next{text-align:end;margin-inline-start:auto}@media(max-width:720px){.gb-pn-row{flex-direction:column}.gb-pn-next{text-align:start}}`,
};

// ---- Author box (post page) ----
const AuthorBoxSchema = Common.extend({ showBio: z.boolean().default(true), showLink: z.boolean().default(true) });
export const authorBox: SectionDef<typeof AuthorBoxSchema> = {
  type: "author-box", label: "Author box", category: "Post", pages: ["post"], schema: AuthorBoxSchema,
  render(s, ctx, id) {
    return wrap("author-box", s, ctx, `{{#post}}{{#primary_author}}<div class="gb-ab">{{#if profile_image}}<img class="gb-ab-img" src="{{img_url profile_image size="s"}}" alt="" width="64" height="64" loading="lazy">{{/if}}<div><p class="gb-ab-name"><b>{{name}}</b></p>${s.showBio ? `{{#if bio}}<p class="gb-muted">{{bio}}</p>{{/if}}` : ""}${s.showLink ? `<a href="{{url}}">${esc(ctx.t("Posts"))} →</a>` : ""}</div></div>{{/primary_author}}{{/post}}`, id);
  },
  css: `.gb-ab{display:flex;gap:1rem;align-items:center;padding:1.25rem;background:var(--gb-surface);border-radius:var(--gb-radius)}.gb-ab-img{width:64px;height:64px;border-radius:50%;object-fit:cover;flex:none}.gb-ab p{margin:0 0 .3rem}.gb-ab-name{font-size:1.1rem}`,
};

// ---- Comments (Ghost's native comments) ----
const CommentsSchema = Common.extend({ headAlign: HeadAlign, title: z.string().default("Discussion"), titleLevel: lvl.default(2) });
export const comments: SectionDef<typeof CommentsSchema> = {
  type: "comments", label: "Comments", category: "Post", pages: ["post"], schema: CommentsSchema,
  render(s, ctx, id) { return wrap("comments", s, ctx, `${head(s, ctx)}{{#post}}{{comments}}{{/post}}`, id); },
  css: `.gb-s-comments .gb-title{margin-bottom:1rem}`,
};

// ---- Authors grid ----
const AuthorsSchema = Common.extend({ title: z.string().default("Our writers"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(1).max(24).default(8), cardImage: CardImg,
  style: z.enum(["plain", "profile"]).default("plain").describe("plain: a round picture and a name. profile: a large dark card with the picture, name, bio and links (website, Facebook, X / Twitter) set in each author\u2019s Ghost profile."),
  columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2).describe("Profile style only: cards per row on wide screens."),
  linkStyle: z.enum(["text", "icons", "both"]).default("icons").describe("Profile style only, links: names only, service logos only, or both."),
});
export const authorsGrid: SectionDef<typeof AuthorsSchema> = {
  type: "authors-grid", label: "Authors", category: "Blog", pages: ["*"], schema: AuthorsSchema,
  render(s, ctx, id) {
    if (s.style === "profile") {
      const ic = (n: string) => (s.linkStyle === "text" ? "" : iconSvg(n)); const lbl = (name: string) => (s.linkStyle === "icons" ? `<span class="gb-sr">${name}</span>` : name);
      const links = `{{#if website}}<a href="{{website}}" rel="noopener">${ic("globe")}${lbl("Website")}</a>{{/if}}{{#if facebook}}<a href="{{facebook_url}}" rel="noopener">${ic("facebook")}${lbl("Facebook")}</a>{{/if}}{{#if twitter}}<a href="{{twitter_url}}" rel="noopener">${ic("twitter")}${lbl("X")}</a>{{/if}}`;
      return wrap("authors-grid", s, ctx, `${head(s, ctx)}{{#get "authors" limit="${s.limit}"}}<ul class="gb-aup gb-aup-${s.columns}">{{#foreach authors}}<li class="gb-aup-card"><a class="gb-aup-pic" href="{{url}}">{{#if profile_image}}<img src="{{profile_image}}" alt="" loading="lazy" width="150" height="150">{{else}}<span class="gb-aup-ph" aria-hidden="true"></span>{{/if}}</a><h3 class="gb-aup-name"><a href="{{url}}">{{name}}</a></h3>{{#if bio}}<p class="gb-aup-bio">{{bio}}</p>{{/if}}<p class="gb-aup-links">${links}</p></li>{{/foreach}}</ul>{{/get}}`, id);
    }
    return wrap("authors-grid", s, ctx, `${head(s, ctx)}{{#get "authors" limit="${s.limit}" include="count.posts"}}<ul class="gb-au ${ciClass(s, ctx)}">{{#foreach authors}}<li class="gb-card"><a class="gb-au-link" href="{{url}}">{{#if profile_image}}<img class="gb-au-img" src="{{profile_image}}" alt="" loading="lazy">{{/if}}<b>{{name}}</b>{{#if count.posts}}<span class="gb-muted">{{plural count.posts empty="" singular="% post" plural="% posts"}}</span>{{/if}}</a></li>{{/foreach}}</ul>{{/get}}`, id);
  },
  css: `.gb-au{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))}.gb-au-link{display:flex;flex-direction:column;align-items:center;gap:.4rem;text-align:center;color:inherit;text-decoration:none}.gb-au-img{width:88px;height:88px;border-radius:50%;object-fit:cover}.gb-au-link:hover b{color:var(--gb-link)}.gb-aup{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem;grid-template-columns:1fr}.gb-aup-2,.gb-aup-3{grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}@media(min-width:900px){.gb-aup-2{grid-template-columns:repeat(2,1fr)}.gb-aup-3{grid-template-columns:repeat(3,1fr)}}.gb-aup-card{display:flex;flex-direction:column;align-items:center;gap:1rem;padding:2.2rem 1.8rem;text-align:center;border-radius:calc(var(--gb-radius)*.5);color:#f1f5f9;background:linear-gradient(135deg,color-mix(in srgb,var(--gb-brand) 22%,#06182a),#06101c);box-shadow:0 .75rem 2rem rgba(0,0,0,.16)}.gb-aup-pic{display:block;width:9rem;height:9rem;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.1)}.gb-aup-pic img,.gb-aup-ph{display:block;width:100%;height:100%;object-fit:cover}.gb-aup-name{margin:.4rem 0 0;font-size:1.8rem}.gb-aup-name a{color:#fff;text-decoration:none}.gb-aup-name a:hover{text-decoration:underline}.gb-aup-bio{margin:0;max-width:30rem;color:#dbe4ee;line-height:1.7}.gb-aup-links{display:flex;gap:1rem;margin:0;min-height:1.4rem}.gb-aup-links a{color:#d6c28a;display:inline-flex;align-items:center;gap:.4rem}.gb-aup-links{flex-wrap:wrap}.gb-aup-links a:hover,.gb-aup-links a:focus-visible{color:#fff}.gb-aup-links .gb-ico{width:1.3rem;height:1.3rem}`,
};

// ---- Posts with a given tag ----
const TaggedSchema = Common.extend({ title: z.string().default("From the archive"), titleLevel: lvl.default(2), headAlign: HeadAlign, tag: z.string().regex(/^[a-z0-9-]*$/, "A tag slug: lowercase letters, numbers and dashes").max(80).default("").describe("Only posts with this tag (its slug). Leave empty for all tags."), author: AuthorFilter, featuredOnly: FeaturedOnly, limit: z.number().int().min(1).max(12).default(3), cardImage: CardImg });
export const taggedPosts: SectionDef<typeof TaggedSchema> = {
  type: "tagged-posts", label: "Posts (filtered)", category: "Blog", pages: ["*"], schema: TaggedSchema,
  render(s, ctx, id) {
    return wrap("tagged-posts", s, ctx, `${head(s, ctx)}{{#get "posts" limit="${s.limit}"${postFilter(s) ? ` filter="${postFilter(s)}"` : ""}}}<ul class="gb-pc-grid ${ciClass(s, ctx)}">{{#foreach posts}}${pcard}{{/foreach}}</ul>{{/get}}`, id);
  },
  css: PC_CSS,
};

// ---- Text columns ----
const ColumnsSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ heading: z.string(), text: z.string() })).min(2).max(4).default([{ heading: "Our story", text: "How it started and why it matters." }, { heading: "Our approach", text: "What we do differently, and how." }, { heading: "Our promise", text: "What you can expect from us." }]),
});
export const columns: SectionDef<typeof ColumnsSchema> = {
  type: "columns", label: "Text columns", category: "Content", pages: ["*"], schema: ColumnsSchema,
  render(s, ctx, id) {
    return wrap("columns", s, ctx, `${head(s, ctx)}<div class="gb-cols gb-cols-n-${s.items.length}">${s.items.map((i) => `<div><h3>${esc(i.heading)}</h3><p>${esc(i.text)}</p></div>`).join("")}</div>`, id);
  },
  css: `.gb-cols{display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-cols h3{margin:0 0 .5rem}.gb-cols p{margin:0;color:var(--gb-muted)}.gb-cols-n-2,.gb-cols-n-3,.gb-cols-n-4{align-items:start}`,
};

// ---- Rating summary ----
const RatingSchema = Common.extend({ score: z.number().min(0).max(5).default(4.8), count: z.string().default("from 1,200 reviews"), label: z.string().default("Rated by readers") });
export const rating: SectionDef<typeof RatingSchema> = {
  type: "rating", label: "Rating summary", category: "Community", pages: ["*"], schema: RatingSchema,
  render(s, ctx, id) {
    const pct = Math.round((s.score / 5) * 100);
    return wrap("rating", s, ctx, `<div class="gb-rt"><p class="gb-rt-score"><b>${esc(s.score.toFixed(1))}</b><span class="gb-muted"> / 5</span></p><span class="gb-stars" role="img" aria-label="${esc(s.score.toFixed(1))} / 5" style="--gb-fill:${pct}%">★★★★★</span><p class="gb-muted"${F(ctx, "count")}>${esc(s.label)}${s.count ? ` · ${esc(s.count)}` : ""}</p></div>`, id);
  },
  css: `.gb-rt{text-align:center}.gb-rt p{margin:.25rem 0}.gb-rt-score b{font-size:2.5rem;font-family:var(--gb-font-h)}.gb-stars{display:inline-block;font-size:1.6rem;letter-spacing:.1em;background:linear-gradient(90deg,#f59e0b var(--gb-fill),var(--gb-line) var(--gb-fill));-webkit-background-clip:text;background-clip:text;color:transparent}`,
};

// ---- Single offer card ----
const OfferSchema = Common.extend({
  badge: z.string().default("Most popular"), name: z.string().default("Membership"), price: z.string().default("$8"), period: z.string().default("per month"),
  features: z.array(z.string()).max(10).default(["Every post, in your inbox", "Members-only archive", "Cancel any time"]), buttonLabel: z.string().default("Join now"), buttonUrl: z.string().default("#/portal/signup"), buttonIcon: IconField, buttonIconPos: IconPosField,
});
export const offer: SectionDef<typeof OfferSchema> = {
  type: "offer", label: "Single offer", category: "Pricing", pages: ["*"], schema: OfferSchema,
  render(s, ctx, id) {
    return wrap("offer", s, ctx, `<div class="gb-offer gb-card">${s.badge ? `<span class="gb-badge">${esc(s.badge)}</span>` : ""}<h2 class="gb-offer-name"${F(ctx, "name")}>${esc(s.name)}</h2><p class="gb-offer-price"><b${F(ctx, "price")}>${esc(s.price)}</b> <span class="gb-muted">${esc(s.period)}</span></p><ul class="gb-offer-list">${s.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>${s.buttonLabel ? `${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}` : ""}</div>`, id);
  },
  css: `.gb-offer{max-width:26rem;margin:0 auto;text-align:center;display:flex;flex-direction:column;align-items:center;gap:.5rem}.gb-offer-name{margin:.5rem 0 0}.gb-offer-price b{font-size:2.5rem;font-family:var(--gb-font-h)}.gb-offer-list{list-style:none;margin:.75rem 0 1rem;padding:0;display:grid;gap:.5rem}.gb-offer-list li::before{content:"✓ ";color:var(--gb-link);font-weight:700}`,
};

export const EXTRA2_SECTIONS = [relatedPosts, postNav, authorBox, comments, authorsGrid, taggedPosts, columns, rating, offer];
