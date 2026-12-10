import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, iconSvg } from "./helpers.ts";
import { LinkStyle, LinkShape, LinkSize, linkLook } from "./blog.ts";
import { esc, url } from "../util.ts";
import { head, lvl, FeaturedOnly, TagFilter, AuthorFilter, postFilter, responsiveSrc, tagPill, HeadAlign, tagShown } from "./kit.ts";

// More ways to show a publication's posts and the people and tags behind them. Ghost fills them from the site, so they stay current.
export const get = (limit: number, s: { featuredOnly?: boolean; tag?: string; author?: string }, inner: string, order = "") => { const f = postFilter(s); return `{{#get "posts" limit="${limit}"${f ? ` filter="${f}"` : ""}${order ? ` order="${order}"` : ""} include="authors,tags"}}${inner}{{/get}}`; };
export const dateMeta = `<time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time>`;
export const alt = `alt="{{#if feature_image_alt}}{{feature_image_alt}}{{else}}{{title}}{{/if}}"`;

// ---- Compact post list ----
const PostListSchema = Common.extend({
  title: z.string().default("Latest"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(3).max(20).default(6), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  style: z.enum(["plain", "numbered", "thumbs"]).default("plain").describe("plain: titles with dates. numbered: a ranked list, 1 to 10. thumbs: a small picture beside each title."),
  showDate: z.boolean().default(true), showAuthor: z.boolean().default(false), showTag: z.boolean().default(false), showExcerpt: z.boolean().default(false),
});
export const postList: SectionDef<typeof PostListSchema> = {
  type: "post-list", label: "Post list (compact)", category: "Blog", pages: ["*"], schema: PostListSchema,
  render(s, ctx, id) {
    const tag = s.showTag ? `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-pl-tag">{{name}}</span>{{/match}}{{/primary_tag}}` : "";
    const meta = [s.showDate ? dateMeta : "", s.showAuthor ? `{{#primary_author}}<span>${esc(ctx.t("By"))} {{name}}</span>{{/primary_author}}` : ""].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    const li = `<li class="gb-pl-item">${s.style === "thumbs" ? `{{#if feature_image}}<a class="gb-pl-thumb" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "96px", "s")} alt="" width="96" height="96" loading="lazy"></a>{{else}}<span class="gb-pl-thumb gb-pl-ph" aria-hidden="true"></span>{{/if}}` : ""}<div class="gb-pl-body">${tag}<a class="gb-pl-title" href="{{url}}">{{title}}</a>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-pl-ex">{{excerpt words="22"}}</p>{{/if}}` : ""}${meta ? `<p class="gb-meta">${meta}</p>` : ""}</div></li>`;
    const el = s.style === "numbered" ? "ol" : "ul";
    return wrap("post-list", s, ctx, `${head(s, ctx)}${get(s.limit, s, `<${el} class="gb-pl gb-pls-${s.style}">{{#foreach posts}}${li}{{/foreach}}</${el}>`)}`, id);
  },
  css: `.gb-pl{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:.25rem}.gb-pl-item{display:flex;gap:1rem;align-items:flex-start;padding:.75rem 0;border-bottom:1px solid var(--gb-line)}.gb-pl-body{flex:1;min-width:0}.gb-pl-title{font-weight:700;font-size:1.05rem;color:var(--gb-text);text-decoration:none}.gb-pl-title:hover{color:var(--gb-link)}
.gb-pl .gb-meta{margin:.25rem 0 0}.gb-pl-ex{margin:.25rem 0 0;color:var(--gb-muted)}.gb-pl-tag{display:block;font-size:.75rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--gb-muted);margin-bottom:.15rem}
ol.gb-pls-numbered{counter-reset:pl}ol.gb-pls-numbered>.gb-pl-item{counter-increment:pl}ol.gb-pls-numbered>.gb-pl-item::before{content:counter(pl);flex:none;min-width:2rem;font-family:var(--gb-font-h);font-size:1.6rem;font-weight:800;line-height:1.1;color:var(--gb-muted)}
.gb-pl-thumb{flex:none;width:72px;height:72px;border-radius:calc(var(--gb-radius)/1.5);overflow:hidden;background:var(--gb-surface)}.gb-pl-thumb img{display:block;width:100%;height:100%;object-fit:cover}.gb-pls-plain,.gb-pls-thumbs{margin-inline:auto}`,
};

// ---- Editorial grid: one big story and a few smaller ones ----
const EditorialSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  layout: z.enum(["lead-left", "lead-right", "lead-top", "overlay"]).default("lead-left").describe("lead-left / lead-right: the big story beside the small ones, on that side. lead-top: the big story across the top, the small ones below. overlay: the big story as a picture with its title written over it."),
  sideCount: z.number().int().min(2).max(6).default(4).describe("How many small stories sit with the big one."),
  sideStyle: z.enum(["thumbs", "numbered", "text", "cards"]).default("thumbs").describe("thumbs: a small picture beside each title. numbered: large numbers 1, 2, 3 instead of pictures. text: titles only. cards: a picture above each title."),
  leadShape: z.enum(["wide", "standard", "square", "portrait", "cinema"]).default("wide").describe("The big story's picture proportions: wide 16:10, standard 4:3, square, portrait 4:5, cinema 21:9. (overlay: the picture's height.)"),
  leadSize: z.enum(["normal", "large", "xl"]).default("normal").describe("How big the big story's title is."),
  thumbSize: z.enum(["small", "medium", "large"]).default("medium").describe("Size of the small pictures (thumbs and numbered styles)."),
  thumbShape: z.enum(["rounded", "round"]).default("rounded").describe("rounded: softly rounded squares. round: circles."),
  showExcerpt: z.boolean().default(true).describe("A short excerpt under the big story's title."), sideExcerpt: z.boolean().default(false).describe("A short excerpt under each small story's title."),
  showTag: z.boolean().default(true), showDate: z.boolean().default(true), showAuthor: z.boolean().default(false), showReadingTime: z.boolean().default(false),
  dividers: z.boolean().default(true).describe("A thin line between the small stories."), rule: z.boolean().default(false).describe("A vertical line between the big story and the small ones (when they sit side by side)."),
  moreLabel: z.string().max(40).default("").describe("Text of a link under the grid, such as All stories. Leave empty for none."), moreUrl: z.string().default("/blog/"),
});
export const editorialGrid: SectionDef<typeof EditorialSchema> = {
  type: "editorial-grid", label: "Editorial grid", category: "Blog", pages: ["*"], schema: EditorialSchema,
  render(s, ctx, id) {
    const meta = [s.showDate ? dateMeta : "", s.showAuthor ? `{{#primary_author}}<span>${esc(ctx.t("By"))} {{name}}</span>{{/primary_author}}` : "", s.showReadingTime ? `{{#if reading_time}}<span>{{reading_time}}</span>{{/if}}` : ""].filter(Boolean).join('<span aria-hidden="true"> · </span>');
    const metaP = meta ? `<p class="gb-meta">${meta}</p>` : "";
    const tag = s.showTag ? `<p class="gb-eg-tag">${tagPill(false)}</p>` : "";
    const leadImg = `{{#if feature_image}}<a class="gb-eg-img" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", s.layout === "lead-top" ? "(min-width:900px) 1100px, 100vw" : "(min-width:900px) 55vw, 100vw", "l")} alt="" width="1200" height="750" loading="lazy"></a>{{/if}}`;
    const lead = `<article class="gb-eg-lead{{#if feature_image}} gb-eg-has{{/if}}">${leadImg}<div class="gb-eg-body">${tag}<h3 class="gb-eg-title"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-eg-ex">{{excerpt words="30"}}</p>{{/if}}` : ""}${metaP}</div></article>`;
    const pic = s.sideStyle === "thumbs" ? `{{#if feature_image}}<a class="gb-eg-thumb" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "160px", "s")} alt="" width="160" height="160" loading="lazy"></a>{{/if}}`
      : s.sideStyle === "cards" ? `{{#if feature_image}}<a class="gb-eg-cardimg" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "(min-width:900px) 22vw, 100vw", "m")} alt="" width="600" height="375" loading="lazy"></a>{{/if}}` : "";
    const item = `<article class="gb-eg-item">${pic}<div class="gb-eg-body">${s.showTag ? `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-eg-kick">{{name}}</span>{{/match}}{{/primary_tag}}` : ""}<h3 class="gb-eg-sub"><a href="{{url}}">{{title}}</a></h3>${s.sideExcerpt ? `{{#if excerpt}}<p class="gb-eg-sex">{{excerpt words="14"}}</p>{{/if}}` : ""}${metaP}</div></article>`;
    const cls = `gb-eg gb-egl-${s.layout} gb-egh-${s.leadShape} gb-egz-${s.leadSize} gb-egs-${s.sideStyle} gb-egt-${s.thumbSize} gb-egp-${s.thumbShape}${s.dividers ? " gb-egd" : ""}${s.rule ? " gb-egv" : ""}`;
    const more = s.moreLabel ? `<p class="gb-eg-more"><a class="gb-eg-morelink" href="${url(s.moreUrl)}">${esc(s.moreLabel)} <span aria-hidden="true">→</span></a></p>` : "";
    return wrap("editorial-grid", s, ctx, `${head(s, ctx)}${get(1 + s.sideCount, s, `<div class="${cls}">{{#foreach posts}}{{#if @first}}${lead}<div class="gb-eg-side">{{else}}${item}{{/if}}{{#if @last}}</div>{{/if}}{{/foreach}}</div>`)}${more}`, id);
  },
  css: `.gb-eg{display:grid;gap:2rem;align-items:start;--gb-ar:16/10;--gb-egz:1;--gb-egt:84px}.gb-egl-lead-left,.gb-egl-overlay{grid-template-columns:1.4fr 1fr}.gb-egl-lead-right{grid-template-columns:1fr 1.4fr}.gb-egl-lead-right .gb-eg-lead{order:2}.gb-egl-lead-top{grid-template-columns:1fr}.gb-egl-lead-top .gb-eg-side{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}
.gb-egh-wide{--gb-ar:16/10}.gb-egh-standard{--gb-ar:4/3}.gb-egh-square{--gb-ar:1/1}.gb-egh-portrait{--gb-ar:4/5}.gb-egh-cinema{--gb-ar:21/9}.gb-egz-normal{--gb-egz:1}.gb-egz-large{--gb-egz:1.25}.gb-egz-xl{--gb-egz:1.5}.gb-egt-small{--gb-egt:64px}.gb-egt-medium{--gb-egt:84px}.gb-egt-large{--gb-egt:120px}
.gb-eg-lead{min-width:0}.gb-eg-img{display:block;border-radius:var(--gb-radius);overflow:hidden;margin-bottom:1rem}.gb-eg-img img{display:block;width:100%;aspect-ratio:var(--gb-ar);object-fit:cover}.gb-eg-title{margin:.25rem 0 .5rem;font-size:calc(1.9rem*var(--gb-egz)*var(--gb-ts,1));line-height:1.15;overflow-wrap:break-word}.gb-eg-title a,.gb-eg-sub a{color:var(--gb-text);text-decoration:none}.gb-eg-title a:hover,.gb-eg-sub a:hover{color:var(--gb-link)}.gb-eg-ex{margin:0 0 .5rem;color:var(--gb-muted)}.gb-eg-tag{margin:0}
.gb-eg-side{display:grid;gap:1rem;min-width:0;counter-reset:gbeg}.gb-eg-item{display:flex;gap:.9rem;align-items:center;min-width:0}.gb-egd .gb-eg-item{padding-bottom:1rem;border-bottom:1px solid var(--gb-line)}.gb-egd .gb-eg-item:last-child{border-bottom:0;padding-bottom:0}.gb-eg-thumb{flex:none;width:var(--gb-egt);height:var(--gb-egt);border-radius:calc(var(--gb-radius)/1.5);overflow:hidden}.gb-egp-rounded{--gb-egp:1}.gb-egs-thumbs{--gb-egsx:1}.gb-egp-round .gb-eg-thumb{border-radius:50%}.gb-eg-thumb img{display:block;width:100%;height:100%;object-fit:cover}.gb-eg-body{min-width:0}.gb-eg-sub{margin:.1rem 0;font-size:1.05rem;line-height:1.25;overflow-wrap:break-word}.gb-eg-kick{font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--gb-muted)}.gb-eg-sex{margin:.2rem 0 0;font-size:.9rem;color:var(--gb-muted)}.gb-eg .gb-meta{margin:.25rem 0 0}
.gb-egs-numbered .gb-eg-item{counter-increment:gbeg}.gb-egs-numbered .gb-eg-item::before{content:counter(gbeg);flex:none;min-inline-size:calc(var(--gb-egt)*.5);font-family:var(--gb-font-h);font-size:calc(var(--gb-egt)*.6);font-weight:800;line-height:1;color:var(--gb-muted);font-variant-numeric:tabular-nums}
.gb-egs-cards .gb-eg-side{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1.25rem}.gb-egs-cards .gb-eg-item{flex-direction:column;align-items:stretch;gap:.6rem;border-bottom:0;padding-bottom:0}.gb-eg-cardimg{display:block;border-radius:var(--gb-radius);overflow:hidden}.gb-eg-cardimg img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover}
.gb-egl-overlay .gb-eg-lead{align-self:stretch;position:relative;display:grid;align-items:end;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface);min-height:calc(26rem*var(--gb-egz,1))}.gb-egl-overlay .gb-eg-has .gb-eg-img{position:absolute;inset:0;margin:0;border-radius:0}.gb-egl-overlay .gb-eg-has .gb-eg-img img{height:100%;aspect-ratio:auto}.gb-egl-overlay .gb-eg-has .gb-eg-body{position:relative;padding:6rem 1.5rem 1.5rem;color:#fff;background-image:linear-gradient(to top,rgba(0,0,0,.88) 35%,rgba(0,0,0,.55) 70%,rgba(0,0,0,0))}.gb-egl-overlay .gb-eg-has .gb-eg-title a,.gb-egl-overlay .gb-eg-has .gb-eg-ex,.gb-egl-overlay .gb-eg-has .gb-meta{color:#fff}.gb-egl-overlay .gb-eg-lead:not(.gb-eg-has) .gb-eg-body{padding:1.5rem}
.gb-egv.gb-egl-lead-left .gb-eg-side,.gb-egv.gb-egl-overlay .gb-eg-side{padding-inline-start:2rem;border-inline-start:1px solid var(--gb-line)}.gb-egv.gb-egl-lead-right .gb-eg-side{padding-inline-end:2rem;border-inline-end:1px solid var(--gb-line)}
.gb-eg-more{margin:1.5rem 0 0;text-align:end}.gb-eg-morelink{font-weight:700;color:var(--gb-link);text-decoration:none}.gb-eg-morelink:hover{text-decoration:underline}
@media(max-width:800px){.gb-egl-lead-left,.gb-egl-lead-right,.gb-egl-overlay{grid-template-columns:1fr}.gb-egl-lead-right .gb-eg-lead{order:0}.gb-egv .gb-eg-side{padding-inline:0!important;border-inline:0!important}.gb-egl-overlay .gb-eg-lead{min-height:20rem}}`,
};

// ---- Author spotlight ----
const AuthorSpotSchema = Common.extend({
  author: z.string().regex(/^[a-z0-9-]*$/, "the author's slug").default("").describe("The author's slug (the last part of their address). Empty shows the author with the most posts."),
  eyebrow: z.string().default("Meet the author"), posts: z.number().int().min(0).max(6).default(3).describe("How many of their latest posts to list (0 for none)."), linkStyle: LinkStyle.describe("Social links: names only, service logos only, or both."), linkShape: LinkShape, linkSize: LinkSize, showLinks: z.boolean().default(true).describe("Website, location and social links set in Ghost."),
  buttonLabel: z.string().default("All posts"),
});
export const authorSpotlight: SectionDef<typeof AuthorSpotSchema> = {
  type: "author-spotlight", label: "Author spotlight", category: "Blog", pages: ["*"], schema: AuthorSpotSchema,
  render(s, ctx, id) {
    const look = linkLook(s.linkStyle, s.linkShape, s.linkSize); const ic = (n: string) => (s.linkStyle === "text" ? "" : iconSvg(n)); const lbl = (text: string, name: string) => (s.linkStyle === "icons" ? `<span class="gb-sr">${name}</span>` : text);
    const facts = s.showLinks ? `<ul class="gb-as-facts${look.box}">{{#if location}}<li>{{location}}</li>{{/if}}{{#if website}}<li><a href="{{website}}" rel="me noopener" target="_blank">{{website}}</a></li>{{/if}}{{#if twitter}}<li><a${look.a} href="{{twitter_url}}" rel="me noopener" target="_blank">${ic("twitter")}${lbl("{{twitter}}", "X")}</a></li>{{/if}}{{#if facebook}}<li><a${look.a} href="{{facebook_url}}" rel="me noopener" target="_blank">${ic("facebook")}${lbl("Facebook", "Facebook")}</a></li>{{/if}}</ul>` : "";
    const posts = s.posts ? `{{#get "posts" limit="${s.posts}" filter="authors:{{slug}}"}}<ul class="gb-as-posts">{{#foreach posts}}<li><a href="{{url}}">{{title}}</a><time class="gb-meta" datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></li>{{/foreach}}</ul>{{/get}}` : "";
    const body = `<div class="gb-as">{{#if profile_image}}<img class="gb-as-img" src="{{img_url profile_image size="m"}}" alt="" width="160" height="160" loading="lazy">{{else}}<span class="gb-as-img gb-as-ph" aria-hidden="true"></span>{{/if}}<div class="gb-as-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h2 class="gb-as-name">{{name}}</h2>{{#if bio}}<p class="gb-as-bio">{{bio}}</p>{{/if}}${facts}${posts}<p><a class="gb-btn" href="{{url}}">${esc(s.buttonLabel)}</a></p></div></div>`;
    const q = s.author ? `filter="slug:${s.author}" limit="1"` : `order="count.posts desc" limit="1"`;
    return wrap("author-spotlight", s, ctx, `{{#get "authors" ${q}}}{{#foreach authors}}${body}{{/foreach}}{{/get}}`, id);
  },
  css: `.gb-as{display:grid;grid-template-columns:auto 1fr;gap:2rem;align-items:start;max-width:52rem;margin-inline:auto}.gb-as-img{width:160px;height:160px;border-radius:50%;object-fit:cover;background:var(--gb-surface)}.gb-as-copy{min-width:0}.gb-as-ph{display:block}.gb-as-name{margin:.1rem 0 .5rem}.gb-as-bio{margin:0 0 .75rem;color:var(--gb-muted)}
.gb-as-facts{list-style:none;margin:0 0 .75rem;padding:0;display:flex;flex-wrap:wrap;gap:.25rem 1rem;font-size:.9rem;color:var(--gb-muted)}.gb-as-facts a{color:var(--gb-link);display:inline-flex;align-items:center;gap:.4rem}.gb-as-posts{list-style:none;margin:0 0 1rem;padding:0;display:grid;gap:.35rem}.gb-as-posts li{display:flex;gap:.75rem;justify-content:space-between;align-items:baseline;padding-block:.3rem;border-bottom:1px solid var(--gb-line)}.gb-as-posts a{color:var(--gb-text);text-decoration:none;font-weight:600}.gb-as-posts a:hover{color:var(--gb-link)}.gb-as-posts .gb-meta{margin:0;flex:none}
@media(max-width:640px){.gb-as{grid-template-columns:1fr;text-align:center}.gb-as-img{margin-inline:auto}.gb-as-facts,.gb-as-posts li{justify-content:center}}`,
};

// ---- Tag spotlight ----
const TagSpotSchema = Common.extend({
  tag: z.string().regex(/^[a-z0-9-]*$/, "the tag's slug").default("").describe("The tag's slug (the last part of its address). Empty shows the tag with the most posts."),
  eyebrow: z.string().default("Tag"), posts: z.number().int().min(0).max(6).default(3), buttonLabel: z.string().default("See everything"),
});
export const tagSpotlight: SectionDef<typeof TagSpotSchema> = {
  type: "tag-spotlight", label: "Tag spotlight", category: "Blog", pages: ["*"], schema: TagSpotSchema,
  render(s, ctx, id) {
    const posts = s.posts ? `{{#get "posts" limit="${s.posts}" filter="tag:{{slug}}"}}<ul class="gb-ts-posts">{{#foreach posts}}<li><a href="{{url}}">{{#if feature_image}}<img ${responsiveSrc("feature_image", "(min-width:900px) 20vw, 50vw", "m")} alt="" width="320" height="200" loading="lazy">{{/if}}<span>{{title}}</span></a></li>{{/foreach}}</ul>{{/get}}` : "";
    const body = `<div class="gb-ts"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}><div class="gb-ts-head">{{#if feature_image}}<img class="gb-ts-ico" src="{{feature_image}}" alt="" width="56" height="56" loading="lazy">{{/if}}<div>${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h2 class="gb-ts-name">{{name}}</h2>{{#if description}}<p class="gb-ts-desc">{{description}}</p>{{/if}}</div><a class="gb-btn" href="{{url}}">${esc(s.buttonLabel)}</a></div>${posts}</div>`;
    const q = s.tag ? `filter="slug:${s.tag}" limit="1" include="count.posts"` : `order="count.posts desc" limit="all" include="count.posts"`;
    return wrap("tag-spotlight", s, ctx, `{{#get "tags" ${q}}}{{#foreach tags visibility="public" limit="1"}}${tagShown(body)}{{/foreach}}{{/get}}`, id);
  },
  css: `.gb-ts{padding:1.5rem;border-radius:var(--gb-radius);border:1px solid color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 45%,transparent);background:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 9%,var(--gb-bg))}.gb-ts-head{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;margin-bottom:1.25rem}.gb-ts-head>div{flex:1 1 16rem;min-width:0}.gb-ts-ico{width:56px;height:56px;border-radius:50%;object-fit:cover}.gb-ts-name{margin:0}.gb-ts-desc{margin:.25rem 0 0;color:var(--gb-muted)}
.gb-ts-posts{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:1rem}.gb-ts-posts a{display:flex;flex-direction:column;gap:.5rem;color:var(--gb-text);text-decoration:none;font-weight:600}.gb-ts-posts a:hover{color:var(--gb-link)}.gb-ts-posts img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:calc(var(--gb-radius)/1.5)}`,
};

// ---- Headline ticker ----
const TickerSchema = Common.extend({
  label: z.string().default("Latest"), limit: z.number().int().min(4).max(12).default(8), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  speed: z.enum(["slow", "normal", "fast"]).default("normal"), tone: z.enum(["surface", "brand", "dark"]).default("surface"),
});
export const headlineTicker: SectionDef<typeof TickerSchema> = {
  type: "headline-ticker", label: "Headline ticker", category: "Blog", pages: ["*"], schema: TickerSchema,
  render(s, ctx, id) {
    const list = (hidden: boolean) => get(s.limit, s, `<ul class="gb-tk-list"${hidden ? ' aria-hidden="true"' : ""}>{{#foreach posts}}<li><a href="{{url}}"${hidden ? ' tabindex="-1"' : ""}>{{title}}</a></li>{{/foreach}}</ul>`);
    return wrap("headline-ticker", s, ctx, `<div class="gb-tk gb-tkt-${s.tone} gb-tks-${s.speed}" role="region" aria-label="${esc(s.label || ctx.t("Latest"))}">${s.label ? `<span class="gb-tk-label"${F(ctx, "label")}>${esc(s.label)}</span>` : ""}<div class="gb-tk-view"><div class="gb-tk-track">${list(false)}${list(true)}</div></div></div>`, id);
  },
  css: `.gb-tk{display:flex;align-items:center;gap:1rem;border-radius:var(--gb-radius);overflow:hidden;padding-inline-start:1rem;background:var(--gb-surface);border:1px solid var(--gb-line)}.gb-tkt-surface{background:var(--gb-surface)}.gb-tkt-brand{background:var(--gb-brand);color:var(--gb-on-brand);border-color:transparent;--gb-text:var(--gb-on-brand);--gb-link:var(--gb-on-brand)}.gb-tkt-dark{background:#111827;color:#f9fafb;border-color:transparent;--gb-text:#f9fafb;--gb-link:#f9fafb}
.gb-tk-label{flex:none;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.8rem}.gb-tk-view{flex:1;min-width:0;overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 3%,#000 97%,transparent)}.gb-tk-track{display:flex;width:max-content;animation:gb-tk var(--gb-tkd,40s) linear infinite}.gb-tk:hover .gb-tk-track,.gb-tk:focus-within .gb-tk-track{animation-play-state:paused}.gb-tks-slow{--gb-tkd:70s}.gb-tks-normal{--gb-tkd:40s}.gb-tks-fast{--gb-tkd:22s}
.gb-tk-list{display:flex;list-style:none;margin:0;padding:0;flex:none}.gb-tk-list li{flex:none;padding:.75rem 1.5rem;white-space:nowrap}.gb-tk-list li::before{content:"•";margin-inline-end:1.5rem;opacity:.5}.gb-tk-list a{color:var(--gb-text);text-decoration:none;font-weight:600}.gb-tk-list a:hover{text-decoration:underline}
@keyframes gb-tk{to{transform:translateX(-50%)}}[dir=rtl] .gb-tk-track{animation-direction:reverse}@media(prefers-reduced-motion:reduce){.gb-tk-track{animation:none}.gb-tk-view{overflow-x:auto;mask-image:none}.gb-tk-list[aria-hidden]{display:none}}`,
};

/** Previous / next buttons the theme script adds to any [data-gb-strip] row. */
export const STRIP_BTN_CSS = `.gb-ps-btn{position:absolute;inset-block-start:38%;z-index:2;width:2.5rem;height:2.5rem;border-radius:50%;border:1px solid var(--gb-line);background:var(--gb-bg);color:var(--gb-text);box-shadow:var(--gb-shadow);font-size:1.2rem;line-height:1;cursor:pointer}.gb-ps-prev{inset-inline-start:-.5rem}.gb-ps-next{inset-inline-end:-.5rem}.gb-ps-btn:disabled{opacity:0;pointer-events:none}@media(max-width:720px){.gb-ps-btn{display:none}}`;

// ---- Post strip: a row of posts to swipe through ----
const StripSchema = Common.extend({
  title: z.string().default("More to read"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(4).max(16).default(8), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  cardWidth: z.enum(["small", "medium", "large"]).default("medium"), showExcerpt: z.boolean().default(false), showTag: z.boolean().default(true),
});
export const postStrip: SectionDef<typeof StripSchema> = {
  type: "post-strip", label: "Post strip (swipe row)", category: "Blog", pages: ["*"], schema: StripSchema,
  render(s, ctx, id) {
    const card = `<li class="gb-ps-card gb-card">{{#if feature_image}}<a class="gb-ps-img" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "320px", "m")} ${alt} width="400" height="250" loading="lazy"></a>{{/if}}<div class="gb-ps-body">${s.showTag ? `<p class="gb-ps-tag">${tagPill(false)}</p>` : ""}<h3 class="gb-ps-title"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-ps-ex">{{excerpt words="18"}}</p>{{/if}}` : ""}<p class="gb-meta">${dateMeta}</p></div></li>`;
    return wrap("post-strip", s, ctx, `${head(s, ctx)}${get(s.limit, s, `<div class="gb-ps gb-psw-${s.cardWidth}" data-gb-strip data-prev="${esc(ctx.t("Previous"))}" data-next="${esc(ctx.t("Next"))}"><ul class="gb-ps-track" tabindex="0" aria-label="${esc(s.title || ctx.t("Posts"))}">{{#foreach posts}}${card}{{/foreach}}</ul></div>`)}`, id);
  },
  css: `.gb-ps{position:relative}.gb-ps-track{display:flex;gap:1rem;list-style:none;margin:0;padding:.25rem .1rem 1rem;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:thin;overscroll-behavior-x:contain}.gb-ps-card{flex:0 0 var(--gb-psw,17rem);scroll-snap-align:start;padding:0;overflow:hidden;display:flex;flex-direction:column}.gb-psw-small{--gb-psw:13rem}.gb-psw-medium{--gb-psw:17rem}.gb-psw-large{--gb-psw:22rem}
.gb-ps-img img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover}.gb-ps-body{padding:.9rem 1rem 1rem}.gb-ps-tag{margin:0 0 .4rem}.gb-ps-title{margin:0;font-size:1.05rem;line-height:1.25}.gb-ps-title a{color:var(--gb-text);text-decoration:none}.gb-ps-title a:hover{color:var(--gb-link)}.gb-ps-ex{margin:.4rem 0 0;color:var(--gb-muted);font-size:.9rem}.gb-ps .gb-meta{margin:.5rem 0 0}
${STRIP_BTN_CSS}`,
};

// ---- Before / after picture ----
const CompareSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, before: z.string().default(""), beforeAlt: z.string().default(""), after: z.string().default(""), afterAlt: z.string().default(""),
  beforeLabel: z.string().default("Before"), afterLabel: z.string().default("After"), start: z.number().int().min(0).max(100).default(50).describe("Where the divider starts, in percent from the left."),
  ratio: z.enum(["wide", "standard", "square"]).default("wide").describe("wide 16:9, standard 3:2, square 1:1."),
});
export const imageCompare: SectionDef<typeof CompareSchema> = {
  type: "image-compare", label: "Before / after slider", category: "Media", pages: ["*"], schema: CompareSchema,
  render(s, ctx, id) {
    const pic = (ref: string, a: string, cls: string, lbl: string) => { const dm = ctx.dims(ref); return ref ? `<img class="gb-ic-img ${cls}" src="${ctx.img(ref)}" alt="${esc(a)}" width="${dm?.w ?? 1200}" height="${dm?.h ?? 675}" loading="lazy" decoding="async">` : `<div class="gb-ic-img gb-ic-ph ${cls}" role="img" aria-label="${esc(lbl)}"></div>`; };
    return wrap("image-compare", s, ctx, `${head(s, ctx)}<div class="gb-ic gb-icr-${s.ratio}" data-gb-compare style="--gb-pos:${s.start}%">${pic(s.after, s.afterAlt, "gb-ic-after", s.afterLabel)}${pic(s.before, s.beforeAlt, "gb-ic-before", s.beforeLabel)}${s.beforeLabel ? `<span class="gb-ic-tag gb-ic-tb"${F(ctx, "beforeLabel")}>${esc(s.beforeLabel)}</span>` : ""}${s.afterLabel ? `<span class="gb-ic-tag gb-ic-ta"${F(ctx, "afterLabel")}>${esc(s.afterLabel)}</span>` : ""}<span class="gb-ic-handle" aria-hidden="true"></span><input class="gb-ic-range" type="range" min="0" max="100" value="${s.start}" aria-label="${esc(ctx.t("Compare"))}"></div>`, id);
  },
  css: `.gb-ic{position:relative;overflow:hidden;border-radius:var(--gb-radius);background:var(--gb-surface);max-width:60rem;margin-inline:auto;user-select:none}.gb-icr-wide{aspect-ratio:16/9}.gb-icr-standard{aspect-ratio:3/2}.gb-icr-square{aspect-ratio:1/1}
.gb-ic-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}.gb-ic-ph{background:linear-gradient(135deg,var(--gb-surface),var(--gb-line))}.gb-ic-after.gb-ic-ph{background:linear-gradient(135deg,var(--gb-brand),var(--gb-surface))}.gb-ic-before{clip-path:inset(0 calc(100% - var(--gb-pos)) 0 0)}[dir=rtl] .gb-ic-before{clip-path:inset(0 0 0 calc(100% - var(--gb-pos)))}
.gb-ic-handle{position:absolute;inset-block:0;inset-inline-start:var(--gb-pos);width:3px;margin-inline-start:-1.5px;background:#fff;box-shadow:0 0 6px rgba(0,0,0,.5);pointer-events:none}.gb-ic-handle::after{content:"↔";position:absolute;inset-block-start:50%;inset-inline-start:50%;transform:translate(-50%,-50%);width:2.4rem;height:2.4rem;border-radius:50%;background:#fff;color:#111;display:grid;place-items:center;font-size:1rem;box-shadow:0 1px 6px rgba(0,0,0,.45)}
.gb-ic-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}.gb-ic:focus-within{outline:3px solid var(--gb-link);outline-offset:2px}.gb-ic-tag{position:absolute;inset-block-end:.75rem;padding:.2rem .6rem;border-radius:99px;background:#1f2937;color:#fff;font-size:.8rem;font-weight:600;pointer-events:none}.gb-ic-tb{inset-inline-start:.75rem}.gb-ic-ta{inset-inline-end:.75rem}`,
};

// ---- Pros and cons ----
const ProsConsSchema = Common.extend({
  title: z.string().default("The verdict"), titleLevel: lvl.default(2), headAlign: HeadAlign, prosTitle: z.string().default("What we like"), consTitle: z.string().default("What could be better"),
  pros: z.array(z.string().max(200)).max(10).default(["Easy to set up", "Great value for money", "Clear instructions"]), cons: z.array(z.string().max(200)).max(10).default(["Limited colour choices", "No offline mode"]),
  verdict: z.string().default("").describe("An optional closing line under both lists."), style: z.enum(["cards", "plain"]).default("cards"),
});
export const prosCons: SectionDef<typeof ProsConsSchema> = {
  type: "pros-cons", label: "Pros and cons", category: "Content", pages: ["*"], schema: ProsConsSchema,
  render(s, ctx, id) {
    const col = (cls: string, t: string, items: string[], mark: string, label: string) => `<div class="gb-pc2 gb-pc2-${cls}"><h3 class="gb-pc2-title">${esc(t)}</h3><ul class="gb-pc2-list" aria-label="${esc(label)}">${items.map((i) => `<li><span class="gb-pc2-mark" aria-hidden="true">${mark}</span>${esc(i)}</li>`).join("")}</ul></div>`;
    return wrap("pros-cons", s, ctx, `${head(s, ctx)}<div class="gb-pc2g gb-pc2s-${s.style}">${col("pro", s.prosTitle, s.pros, "✓", s.prosTitle)}${col("con", s.consTitle, s.cons, "✕", s.consTitle)}</div>${s.verdict ? `<p class="gb-pc2-verdict"${F(ctx, "verdict")}>${esc(s.verdict)}</p>` : ""}`, id);
  },
  css: `.gb-pc2g{display:grid;grid-template-columns:1fr 1fr;gap:1.25rem;max-width:52rem;margin-inline:auto}.gb-pc2{min-width:0}.gb-pc2s-cards .gb-pc2{padding:1.1rem 1.3rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-pc2s-plain .gb-pc2{padding:0}
.gb-pc2-title{margin:0 0 .6rem;font-size:1.1rem}.gb-pc2-list{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}.gb-pc2-list li{display:flex;gap:.6rem;align-items:flex-start}.gb-pc2-mark{flex:none;width:1.3rem;height:1.3rem;border-radius:50%;display:grid;place-items:center;font-size:.75rem;font-weight:800;margin-top:.1rem}
.gb-pc2-pro .gb-pc2-mark{background:color-mix(in srgb,var(--gb-ok) 18%,transparent);color:var(--gb-ok)}.gb-pc2-con .gb-pc2-mark{background:color-mix(in srgb,var(--gb-bad) 18%,transparent);color:var(--gb-bad)}.gb-pc2-verdict{max-width:52rem;margin:1.25rem auto 0;text-align:center;font-weight:600}@media(max-width:640px){.gb-pc2g{grid-template-columns:1fr}}`,
};

// ---- Bar chart ----
const BarSchema = Common.extend({
  title: z.string().default("How we compare"), titleLevel: lvl.default(2), headAlign: HeadAlign, unit: z.string().max(8).default("%"), showValues: z.boolean().default(true), scale: z.enum(["largest", "hundred"]).default("largest").describe("largest: the longest bar fills the row. hundred: values are percentages of 100."),
  items: z.array(z.object({ label: z.string().max(60), value: z.number().min(0).max(1_000_000) })).min(2).max(12).default([{ label: "Option A", value: 72 }, { label: "Option B", value: 54 }, { label: "Option C", value: 31 }]),
  note: z.string().default("").describe("A source or footnote under the chart."),
});
export const barChart: SectionDef<typeof BarSchema> = {
  type: "bar-chart", label: "Bar chart", category: "Content", pages: ["*"], schema: BarSchema,
  render(s, ctx, id) {
    const max = s.scale === "hundred" ? 100 : Math.max(1, ...s.items.map((i) => i.value));
    const rows = s.items.map((i) => `<li class="gb-bc-row"><span class="gb-bc-label">${esc(i.label)}</span><span class="gb-bc-bar" role="presentation"><span class="gb-bc-fill" style="--gb-w:${Math.min(100, (i.value / max) * 100).toFixed(1)}%"></span></span>${s.showValues ? `<span class="gb-bc-val">${esc(String(i.value))}${esc(s.unit)}</span>` : `<span class="gb-sr">${esc(String(i.value))}${esc(s.unit)}</span>`}</li>`).join("");
    return wrap("bar-chart", s, ctx, `${head(s, ctx)}<ul class="gb-bc">${rows}</ul>${s.note ? `<p class="gb-bc-note gb-meta"${F(ctx, "note")}>${esc(s.note)}</p>` : ""}`, id);
  },
  css: `.gb-bc{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:.7rem}.gb-bc-row{display:grid;grid-template-columns:minmax(6rem,28%) 1fr auto;gap:.75rem;align-items:center}.gb-bc-label{font-weight:600;min-width:0;overflow-wrap:anywhere}.gb-bc-bar{height:.9rem;border-radius:99px;background:var(--gb-surface);border:1px solid var(--gb-line);overflow:hidden}.gb-bc-fill{display:block;height:100%;width:var(--gb-w);border-radius:99px;background:var(--gb-brand)}.gb-bc-val{font-variant-numeric:tabular-nums;color:var(--gb-muted);min-width:3.2rem;text-align:end}.gb-bc-note{max-width:44rem;margin:.9rem auto 0}
@media(max-width:560px){.gb-bc-row{grid-template-columns:1fr auto}.gb-bc-bar{grid-column:1/-1;grid-row:2}}`,
};

export const BLOG_EXTRA_SECTIONS = [postList, editorialGrid, authorSpotlight, tagSpotlight, headlineTicker, postStrip, imageCompare, prosCons, barChart];
