import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, iconSvg } from "./helpers.ts";
import { tagPill, CardImg, ciClass, FeaturedOnly, TagFilter, AuthorFilter, postFilter, responsiveSrc, alignOf, HeadAlign } from "./kit.ts";
import { esc } from "../util.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const FeedSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2).describe("Heading level of the title: 1 when this is the page's main heading (the blog page has no other). The post titles sit one level below it."), headAlign: HeadAlign,
  layout: z.enum(["grid", "list", "zigzag"]).default("grid").describe("grid: cards in columns. list: one card per row. zigzag: one large entry per row, the picture alternating left and right and sticking out of the page edge."),
  columns: z.union([z.literal(2), z.literal(3)]).default(3), cardImage: CardImg,
  /** How many posts to show on the home page (there Ghost gives the template no post list, so the section fetches the latest itself, and has no page links). Also used when a filter is set.. */
  limit: z.number().int().min(1).max(24).default(6),
  /** Filters: with any of these set the feed fetches its own posts (limit above) and has no page links. */
  featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  showImage: z.boolean().default(true), showExcerpt: z.boolean().default(true),
  showAuthor: z.boolean().default(true), showDate: z.boolean().default(true),
  /** The post's main tag as a pill painted with the tag's own colour in Ghost, and the tag's image as a small round icon on the post picture (FR-GH-05). */
  showTag: z.boolean().default(false), tagIcon: z.boolean().default(false),
  pagination: z.enum(["pages", "loadmore", "infinite", "none"]).default("pages").describe("pages: Newer / Older buttons with the page number. loadmore: a Load more button. infinite: loads more as you scroll. Paging works on the Blog, tag and author pages; the home page shows the latest posts only."),
});
/** The Newer / Older pager, written into the template from Ghost's `pagination` object. (Ghost's own {{pagination}} helper ignores a theme's partials/pagination.hbs on current versions and prints its plain default, so the theme never relies on it.) */
export const pagerHtml = (ctx: { t: (s: string) => string }): string => `<div class="gb-pager">{{#if pagination.prev}}<a class="gb-pg gb-pg-prev" href="{{page_url pagination.prev}}" rel="prev"><span aria-hidden="true">←</span> ${esc(ctx.t("Newer posts"))}</a>{{else}}<span class="gb-pg gb-pg-prev gb-pg-off" aria-hidden="true">←</span>{{/if}}<span class="gb-pg-info">${esc(ctx.t("Page"))} {{pagination.page}} ${esc(ctx.t("of"))} {{pagination.pages}}</span>{{#if pagination.next}}<a class="gb-pg gb-pg-next" href="{{page_url pagination.next}}" rel="next">${esc(ctx.t("Older posts"))} <span aria-hidden="true">→</span></a>{{else}}<span class="gb-pg gb-pg-next gb-pg-off" aria-hidden="true">→</span>{{/if}}</div>`;
export const postFeed: SectionDef<typeof FeedSchema> = {
  type: "post-feed", label: "Post feed", category: "Blog", pages: ["home", "posts", "tag", "author"], schema: FeedSchema,
  render(s, ctx, id) {
    const lcp = ctx.page === "tag" || ctx.page === "author" || ctx.page === "posts"; // the first card is what these pages open on: do not lazy-load it
    const cl = s.title ? s.titleLevel + 1 : 2; // cards sit one level under the section heading; with none they follow the page title
    const card = `<li class="gb-post gb-card {{post_class}}">{{#if feature_image}}${s.showImage ? `<a class="gb-post-media" href="{{url}}"><img class="gb-post-img" ${responsiveSrc("feature_image", "(min-width:900px) 33vw, (min-width:560px) 50vw, 100vw")} alt="{{#if feature_image_alt}}{{feature_image_alt}}{{else}}{{title}}{{/if}}" ${lcp ? `{{#if @first}}fetchpriority="high" decoding="async"{{else}}loading="lazy"{{/if}}` : `loading="lazy"`} width="600" height="338">${s.tagIcon ? `{{#primary_tag}}{{#match visibility "internal"}}{{else}}{{#if feature_image}}<span class="gb-tagicon"><img src="{{feature_image}}" alt="" width="28" height="28" loading="lazy"></span>{{/if}}{{/match}}{{/primary_tag}}` : ""}</a>` : ""}{{else}}<div class="gb-post-img gb-placeholder" ${"style=\"background:{{#if primary_tag.accent_color}}{{primary_tag.accent_color}}{{else}}var(--gb-surface){{/if}}\""}></div>{{/if}}${s.layout === "zigzag" ? `<div class="gb-post-body">` : ""}
${s.showTag ? `<p class="gb-post-tag">${tagPill(s.tagIcon || false)}</p>` : ""}<h${cl} class="gb-post-title"><a href="{{url}}">{{title}}</a></h${cl}>
${s.showExcerpt ? `<p class="gb-post-excerpt">{{excerpt words="24"}}</p>` : ""}
<p class="gb-meta">${s.showAuthor ? `{{#primary_author}}${esc(ctx.t("By"))} {{name}}{{/primary_author}} ` : ""}${s.showDate ? `<time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time>` : ""} · {{reading_time}}</p>${s.layout === "zigzag" ? "</div>" : ""}</li>`;
    // "Load more" / infinite scroll are enhancements: without JavaScript the plain page links inside <noscript> still work.
    const pag = s.pagination === "pages" ? `{{#match pagination.pages ">" 1}}<nav class="gb-pagination" aria-label="Pagination">${pagerHtml(ctx)}</nav>{{/match}}`
      : s.pagination === "none" ? ""
      : `{{#if pagination.next}}<div class="gb-more-wrap"><button type="button" class="gb-btn gb-loadmore" data-gb-more data-next="{{page_url pagination.next}}"${s.pagination === "infinite" ? " data-infinite" : ""}${ctx.preview ? " data-gb-demo" : ""} hidden>${esc(ctx.t("Load more"))}</button><noscript><nav class="gb-pagination" aria-label="Pagination">{{pagination}}</nav></noscript></div>{{/if}}`;
    // On the home page Ghost's static "/" route gives the template no `posts` (only the /blog/ collection and tag/author pages have them), so fetch the latest posts directly.
    const list = `<ul class="gb-grid ${s.layout === "grid" ? `gb-cols-${s.columns}` : s.layout === "zigzag" ? "gb-zz" : "gb-list"} ${s.layout === "zigzag" ? "" : ciClass(s, ctx)}" data-gb-feed>{{#foreach posts}}${card}{{/foreach}}</ul>`;
    const filter = postFilter(s);
    const body = ctx.page === "home" || filter ? `{{#get "posts" limit="${s.limit}" include="authors,tags"${filter ? ` filter="${filter}"` : ""}}}${list}{{/get}}` : `${list}${pag}`;
    return wrap("post-feed", s, ctx, `${s.title ? `<h${s.titleLevel} class="gb-title gb-align-${alignOf(s.headAlign, ctx)}">${esc(s.title)}</h${s.titleLevel}>` : ""}${body}`, id);
  },
  css: `.gb-post-media{position:relative;display:block}.gb-tagicon{position:absolute;top:.6rem;inset-inline-start:.6rem;width:2rem;height:2rem;border-radius:50%;overflow:hidden;background:var(--gb-bg);border:2px solid var(--gb-bg);box-shadow:0 1px 4px rgba(0,0,0,.3)}.gb-tagicon img{display:block;width:100%;height:100%;object-fit:cover}.gb-post .gb-post-tag{margin:.9rem 1.25rem 0}.gb-post{padding:0;overflow:hidden;list-style:none}.gb-post-img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;height:auto}.gb-placeholder{background:var(--gb-surface)}
.gb-post .gb-post-title,.gb-post .gb-post-excerpt,.gb-post .gb-meta{margin:.75rem 1.25rem}.gb-post-title{font-size:1.15rem}.gb-post-title a{color:var(--gb-text);text-decoration:none}.gb-post-excerpt{color:var(--gb-muted)}.gb-post .gb-meta{padding-bottom:1rem}
.gb-zz{--gb-zzo:min(clamp(.5rem,3vw,2.5rem),max(1.25rem,calc((100vw - 92rem)/2)));display:flex;flex-direction:column;gap:clamp(2rem,6vw,4.5rem);list-style:none;margin:0;padding:0}.gb-zz .gb-post{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:clamp(1.5rem,4vw,3rem);background:transparent;box-shadow:none;border:0;overflow:visible}.gb-zz .gb-post-media{grid-column:2;grid-row:1}.gb-zz .gb-post-img{aspect-ratio:1/1.1;width:100%;height:auto;object-fit:cover;box-shadow:0 .75rem 2rem rgba(0,0,0,.22);border-radius:calc(var(--gb-radius)*.4);transition:transform .35s ease,box-shadow .35s ease}.gb-zz .gb-post-media:hover .gb-post-img{transform:translateY(-.35rem);box-shadow:0 1rem 2.4rem rgba(0,0,0,.28)}.gb-zz .gb-post-media{margin-inline-end:calc(-1*var(--gb-zzo))}.gb-zz .gb-post-body{grid-column:1;grid-row:1;text-align:end}.gb-zz .gb-post:nth-child(even) .gb-post-media{grid-column:1;margin-inline-end:0;margin-inline-start:calc(-1*var(--gb-zzo))}.gb-zz .gb-post:nth-child(even) .gb-post-body{grid-column:2;text-align:start}.gb-zz .gb-post-body>*{margin-inline:0}.gb-zz .gb-post-title{font-size:clamp(1.6rem,3vw,2.3rem);line-height:1.15}.gb-zz .gb-post-excerpt{font-size:.95rem}.gb-zz .gb-post-tag{font-size:.75rem;text-transform:uppercase;letter-spacing:.08em}@media(max-width:700px){.gb-zz .gb-post,.gb-zz .gb-post:nth-child(even){grid-template-columns:1fr}.gb-zz .gb-post-media,.gb-zz .gb-post:nth-child(even) .gb-post-media{grid-column:1;grid-row:1;margin-inline:0}.gb-zz .gb-post-body,.gb-zz .gb-post:nth-child(even) .gb-post-body{grid-column:1;grid-row:2;text-align:start}}@media(prefers-reduced-motion:reduce){.gb-zz .gb-post-img{transition:none}}.gb-list{grid-template-columns:1fr}.gb-more-wrap{text-align:center;margin:2rem 0}.gb-loadmore[hidden]{display:none}.gb-loadmore:disabled{opacity:.6;cursor:wait}.gb-pagination{margin:2rem 0;color:var(--gb-muted)}`,
};

const PostHeaderSchema = Common.extend({
  showTags: z.boolean().default(true), showAuthor: z.boolean().default(true), showImage: z.boolean().default(true),
  align: z.enum(["theme", "left", "center"]).default("theme"),
  layout: z.enum(["classic", "image-top", "split", "split-left", "cover", "cover-center", "card", "tinted", "dark", "magazine", "framed", "minimal", "split-card"]).default("classic").describe("classic: text, then the picture. image-top: the picture first. split / split-left: text beside the picture (picture on the right / left). cover: the picture behind the title, text at the bottom. cover-center: the same with the text in the middle. card: the title on a card over the picture's lower edge. tinted: the title in a soft coloured panel. dark: the title in a dark panel with the picture inside. magazine: a very large title between rules. framed: the picture like a printed photo. minimal: title only, no picture. split-card: one rounded card with the picture filling its left side and a small tag line, the title, intro, a rule, the author line and the other tags on the right."),
  titleSize: z.enum(["small", "normal", "large"]).default("normal").describe("How big the title is: small is about 20% smaller than normal, large about 25% bigger."),
  dek: z.boolean().default(false).describe("Show the post's excerpt as an intro line under the title: the one written in Ghost's post settings, or else the first words of the post."),
  byline: z.enum(["text", "avatar"]).default("text").describe("text: By Alex · date. avatar: the author's picture and name, with the date under."),
  imageShape: z.enum(["wide", "cinema", "standard", "square", "auto"]).default("wide").describe("Picture proportions in every layout that shows one: wide 16:9, cinema 21:9, standard 3:2, square 1:1, auto the picture's own shape (nothing cropped). In split-card the picture fills the card, so auto fills it too. The cover layouts use the cover height setting instead."),
  coverHeight: z.enum(["medium", "large", "full"]).default("large").describe("Cover layout: how tall the picture area is."),
  overlay: z.number().int().min(0).max(90).default(60).describe("Cover layout: darkening over the picture so the title stays readable."),
  breadcrumbs: z.boolean().default(true),
  tagStyle: z.enum(["eyebrow", "pill"]).default("eyebrow").describe("eyebrow: small coloured text. pill: a rounded label painted in the tag's own colour from Ghost's tag settings."),
  tagIcon: z.boolean().default(false).describe("Show the tag's picture (set in Ghost) as a small round icon beside its name."),
});
export const postHeader: SectionDef<typeof PostHeaderSchema> = {
  type: "post-header", label: "Post header", category: "Post", pages: ["post", "page"], schema: PostHeaderSchema,
  render(s, ctx, id) {
    const L = s.layout; const showImg = s.showImage && L !== "minimal";
    const tag = s.showTags ? (s.tagStyle === "pill" ? `<p class="gb-ph-tag">${tagPill(s.tagIcon)}</p>` : `{{#primary_tag}}{{#match visibility "internal"}}{{else}}<a class="gb-eyebrow gb-ph-eb${s.tagIcon ? " gb-ph-eb-i" : ""}" href="{{url}}"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}>${s.tagIcon ? `{{#if feature_image}}<img class="gb-ph-ico" src="{{feature_image}}" alt="" width="20" height="20" loading="lazy">{{/if}}` : ""}{{name}}</a>{{/match}}{{/primary_tag}}`) : "";
    const dateLine = `<time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time>{{#if reading_time}} · {{reading_time}}{{/if}}`;
    const by = s.byline === "avatar" && s.showAuthor ? `<div class="gb-ph-byline">{{#primary_author}}<a class="gb-ph-by" href="{{url}}">{{#if profile_image}}<img class="gb-ph-av" src="{{img_url profile_image size="xs"}}" alt="" width="40" height="40" loading="lazy">{{/if}}<span class="gb-ph-by-name">{{name}}</span></a>{{/primary_author}}<span class="gb-meta">${dateLine}</span></div>` : `<p class="gb-meta">${s.showAuthor ? `{{#primary_author}}${esc(ctx.t("By"))} <a href="{{url}}">{{name}}</a>{{/primary_author}} · ` : ""}${dateLine}</p>`;
    const dek = s.dek ? `<p class="gb-ph-dek">{{#if custom_excerpt}}{{custom_excerpt}}{{else}}{{excerpt words="40"}}{{/if}}</p>` : "";
    const SC = L === "split-card";
    const others = s.showTags ? `{{#foreach tags visibility="public"}}{{#unless @first}}<a class="gb-ph-chip" href="{{url}}">{{name}}</a>{{/unless}}{{/foreach}}` : "";
    const scBy = `<div class="gb-ph-byline gb-ph-sc-by">${s.showAuthor ? `{{#primary_author}}<a class="gb-ph-by" href="{{url}}">{{#if profile_image}}<img class="gb-ph-av" src="{{img_url profile_image size="xs"}}" alt="" width="28" height="28" loading="lazy">{{/if}}<span class="gb-ph-by-name">{{name}}</span></a>{{/primary_author}}` : ""}<span class="gb-meta">${dateLine}</span></div>`;
    const scText = `<div class="gb-ph-text gb-ph-sc-text">${tag}<h1 class="gb-hero-title">{{title}}</h1>${dek}${scBy}${others ? `<p class="gb-ph-chips">${others}</p>` : ""}</div>`;
    const text = SC ? scText : `<div class="gb-ph-text">${s.breadcrumbs ? `<nav class="gb-crumbs" aria-label="Breadcrumb"><a href="{{@site.url}}">${esc(ctx.t("Back to home"))}</a></nav>` : ""}${tag}<h1 class="gb-hero-title">{{title}}</h1>${dek}${by}</div>`;
    const alt = `alt="{{#if feature_image_alt}}{{feature_image_alt}}{{else}}{{title}}{{/if}}"`;
    const img = showImg ? `{{#if feature_image}}<img class="gb-hero-img gb-phs-${s.imageShape}" ${responsiveSrc("feature_image", L === "split" ? "(min-width:720px) 50vw, 100vw" : "(min-width:1240px) 1200px, 100vw", "l")} ${alt} width="1200" height="675" fetchpriority="high">{{/if}}` : "";
    const cls = `gb-post-header gb-align-${SC ? "start" : L === "cover-center" || L === "magazine" && alignOf(s.align, ctx) === "center" ? "center" : alignOf(s.align, ctx)} gb-phl-${L} gb-pht-${s.titleSize}`;
    let inner: string;
    if (SC) inner = `<header class="${cls}"><div class="gb-ph-sc {{#if feature_image}}gb-ph-sc-has{{/if}}">${showImg ? `{{#if feature_image}}<div class="gb-ph-sc-media gb-pho-${s.imageShape}">${img}</div>{{/if}}` : ""}${text}</div></header>`;
    else if (L === "image-top") inner = `<header class="${cls}">${img}${text}</header>`;
    else if (L === "split") inner = `<header class="${cls}"><div class="gb-ph-grid">${text}<div class="gb-ph-media gb-pho-${s.imageShape}">${img}</div></div></header>`;
    else if (L === "split-left") inner = `<header class="${cls}"><div class="gb-ph-grid"><div class="gb-ph-media gb-pho-${s.imageShape}">${img}</div>${text}</div></header>`;
    else if (L === "tinted") inner = `<header class="${cls}"><div class="gb-ph-panel">${text}</div>${img}</header>`;
    else if (L === "dark") inner = `<header class="${cls}"><div class="gb-ph-panel gb-ph-dark">${text}${img}</div></header>`;
    else if (L === "framed") inner = `<header class="${cls}">${text}<div class="gb-ph-frame">${img}</div></header>`;
    else if (L === "card") inner = `<header class="${cls}"><div class="gb-ph-media">${img}</div><div class="gb-ph-cardbox">${text}</div></header>`;
    else if (L === "cover" || L === "cover-center") inner = `<header class="${cls} gb-ph-ch-${s.coverHeight} {{#if feature_image}}gb-bg-image gb-has-bgm{{else}}gb-bg-brand{{/if}}" style="--gb-brand:#111111;--gb-on-brand:#ffffff;--gb-ov:${s.overlay / 100}">${showImg ? `{{#if feature_image}}<div class="gb-bgm" aria-hidden="true"><img class="gb-bgm-img" ${responsiveSrc("feature_image", "100vw", "xl")} alt="" width="1600" height="900" fetchpriority="high"><div class="gb-bgm-shade"></div></div>{{/if}}` : ""}<div class="gb-ph-cover-in">${text}</div></header>`;
    else inner = `<header class="${cls}">${text}${img}</header>`;
    // On Ghost pages, honour the editor's "show title and feature image" setting (gscan GS110).
    const body = ctx.page === "page" ? `{{#if @page.show_title_and_feature_image}}${inner}{{/if}}` : inner;
    return wrap("post-header", s, ctx, `{{#post}}${body}{{/post}}`, id);
  },
  css: `.gb-phl-split-card{padding-block:1.5rem}.gb-ph-sc{display:grid;grid-template-columns:1fr;border:1px solid var(--gb-line);border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-bg);box-shadow:var(--gb-shadow)}.gb-ph-sc-has{grid-template-columns:minmax(0,5fr) minmax(0,6fr)}.gb-ph-sc-media{min-width:0;position:relative}.gb-ph-sc-media::before,.gb-ph-grid .gb-ph-media::before{content:"";display:block;padding-block-start:calc(100%/var(--gbr,1.7778))}.gb-pho-cinema{--gbr:2.3333}.gb-pho-standard{--gbr:1.5}.gb-pho-square{--gbr:1}.gb-pho-wide{--gbr:1.7778}.gb-ph-sc-media.gb-pho-auto{min-height:16rem}.gb-pho-auto::before{display:none}.gb-ph-grid .gb-ph-media{position:relative;align-self:stretch}.gb-ph-grid .gb-ph-media .gb-hero-img{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;object-fit:cover}.gb-ph-grid .gb-ph-media.gb-pho-auto{align-self:center}.gb-ph-grid .gb-ph-media.gb-pho-auto .gb-hero-img{position:static;height:auto;object-fit:initial}.gb-ph-grid .gb-ph-media.gb-pho-auto::before{display:none}.gb-phl-split-card .gb-ph-sc-media .gb-hero-img{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;object-fit:cover}.gb-ph-sc-text{padding:2.5rem 2.75rem;align-self:center}.gb-phl-split-card .gb-ph-sc-text .gb-eyebrow,.gb-phl-split-card .gb-ph-sc-text .gb-eyebrow.gb-ph-eb{text-transform:uppercase;letter-spacing:.12em;font-size:.78rem;color:var(--gb-muted);text-decoration:none;margin:0 0 1rem}.gb-ph-sc-text .gb-ph-eb::before{display:none}.gb-ph-sc-text .gb-hero-title{margin:0 0 1rem}.gb-ph-sc-text .gb-ph-dek{margin:0 0 1.5rem;font-size:1.15rem}.gb-ph-sc-by{margin:0;padding-block-start:1.25rem;border-block-start:1px solid var(--gb-line);gap:.5rem .6rem}.gb-ph-sc-by .gb-ph-by{font-weight:400;font-size:.9rem;color:var(--gb-muted)}.gb-ph-sc-by .gb-ph-av{width:28px;height:28px}.gb-ph-sc-by .gb-meta{font-size:.9rem}.gb-ph-sc-by .gb-meta::before{content:"·";margin-inline-end:.6rem;display:none}.gb-ph-sc-by .gb-ph-by+.gb-meta::before{display:inline}.gb-ph-chips{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0 0}.gb-ph-chip{display:inline-block;padding:.2rem .7rem;border-radius:99px;background:var(--gb-surface);color:var(--gb-text);font-size:.8rem;text-decoration:none}.gb-ph-chip:hover{color:var(--gb-link)}@media(max-width:720px){.gb-ph-sc-by,.gb-ph-sc-by .gb-meta,.gb-ph-sc-by .gb-ph-by{font-size:.82rem}.gb-ph-sc-by{gap:.4rem .45rem}.gb-ph-sc-by .gb-ph-by+.gb-meta::before{display:none}.gb-ph-sc-has{grid-template-columns:1fr}.gb-ph-sc-media.gb-pho-auto{min-height:0;aspect-ratio:16/9}.gb-ph-sc-text{padding:1.5rem 1.25rem}}
.gb-post-header{padding:2rem 0}.gb-post-header .gb-meta{margin:.5rem 0 1.5rem}.gb-crumbs{font-size:.85rem;margin-bottom:1rem}.gb-crumbs a{color:var(--gb-muted)}.gb-align-start .gb-eyebrow{display:block}.gb-ph-tag{margin:0 0 .75rem}.gb-align-start .gb-eyebrow.gb-ph-eb,.gb-ph-eb{display:inline-flex;align-items:center;gap:.4rem;color:var(--gb-link)}.gb-ph-eb::before{content:"";flex:none;width:.55rem;height:.55rem;border-radius:50%;background:var(--gb-tag,var(--gb-brand))}.gb-ph-eb-i::before{display:none}.gb-ph-ico{width:20px;height:20px;border-radius:50%;object-fit:cover}
.gb-phl-classic{padding-block:2rem}.gb-post-header .gb-hero-img{display:block;width:100%;object-fit:cover}.gb-phs-wide{aspect-ratio:16/9}.gb-phs-cinema{aspect-ratio:21/9}.gb-phs-standard{aspect-ratio:3/2}.gb-phs-square{aspect-ratio:1/1}.gb-phl-classic .gb-phs-square,.gb-phl-image-top .gb-phs-square,.gb-phl-card .gb-phs-square,.gb-phl-tinted .gb-phs-square,.gb-phl-dark .gb-phs-square,.gb-phl-framed .gb-phs-square{max-width:min(100%,40rem);margin-inline:auto}.gb-phl-cover .gb-ph-dek{color:inherit;opacity:.92}.gb-post-header .gb-phs-auto{aspect-ratio:auto;height:auto;object-fit:initial}
.gb-phl-image-top{padding-block-start:0}.gb-phl-image-top .gb-hero-img{margin-block-end:1.5rem}
.gb-ph-grid{display:grid;grid-template-columns:1fr 1fr;gap:2.5rem;align-items:center}.gb-ph-text{min-width:0}@media(max-width:720px){.gb-ph-grid{grid-template-columns:1fr;gap:1.25rem}.gb-ph-grid .gb-ph-media{align-self:auto}}
.gb-phl-card .gb-ph-cardbox{position:relative;margin-block-start:-4.5rem;margin-inline:auto;max-width:44rem;padding:1.5rem 1.75rem;background:var(--gb-bg);border:1px solid var(--gb-line);border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-phl-card .gb-ph-cardbox .gb-meta{margin-block-end:0}.gb-phl-card .gb-hero-img{border-radius:var(--gb-radius)}
.gb-phl-cover{display:grid;align-items:end;padding:0;border-radius:var(--gb-radius);overflow:hidden}.gb-ph-ch-medium{min-height:22rem}.gb-ph-ch-large{min-height:34rem}.gb-ph-ch-full{min-height:min(100vh,56rem)}.gb-ph-cover-in{width:100%;padding:4rem 1.5rem 2.25rem}.gb-phl-cover .gb-crumbs a{color:inherit}.gb-phl-cover .gb-meta{color:inherit;margin-block-end:0}.gb-phl-cover.gb-align-center .gb-ph-cover-in{text-align:center}
.gb-phl-minimal{padding-block:1rem}
.gb-post-header .gb-hero-title{overflow-wrap:break-word;font-size:calc(clamp(2rem,5vw,3.75rem)*var(--phf,1)*var(--gb-ts,1))}.gb-pht-small{--phf:.8}.gb-pht-normal{--phf:1}.gb-pht-large{--phf:1.25}
.gb-phl-dark{--gb-phd:1}.gb-ph-media{min-width:0}.gb-ph-by-name{font-weight:700}
.gb-ph-dek{margin:.25rem 0 1rem;font-size:1.25rem;line-height:1.5;color:var(--gb-muted);max-width:44rem}.gb-align-center .gb-ph-dek{margin-inline:auto}
.gb-ph-byline{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;margin:.75rem 0 1.5rem}.gb-align-center .gb-ph-byline{justify-content:center}.gb-ph-by{display:inline-flex;align-items:center;gap:.6rem;color:var(--gb-text);text-decoration:none;font-weight:700}.gb-ph-by:hover{color:var(--gb-link)}.gb-ph-av{width:40px;height:40px;border-radius:50%;object-fit:cover}.gb-ph-byline .gb-meta{margin:0}
.gb-phl-split .gb-ph-grid,.gb-phl-split-left .gb-ph-grid{align-items:center}.gb-phl-cover-center .gb-ph-cover-in{align-self:center}.gb-phl-cover-center.gb-phl-cover{align-items:center}
.gb-ph-panel{padding:2.5rem 2rem;border-radius:calc(var(--gb-radius)*1.5);background:color-mix(in srgb,var(--gb-brand) 9%,var(--gb-bg));border:1px solid color-mix(in srgb,var(--gb-brand) 28%,transparent);margin-block-end:1.5rem}.gb-phl-tinted .gb-ph-panel .gb-meta{margin-bottom:0}
.gb-ph-dark{background:#111827;border-color:#111827;--gb-text:#f9fafb;--gb-muted:#cbd5e1;--gb-link:#fff;--gb-line:rgba(255,255,255,.25);--gb-bg:#111827;color:#f9fafb;margin-block-end:0}.gb-ph-dark .gb-hero-img{margin-block-start:1.5rem;border-radius:var(--gb-radius)}.gb-ph-dark .gb-meta,.gb-ph-dark .gb-crumbs a{color:#cbd5e1}.gb-ph-dark .gb-ph-by{color:#fff}
.gb-phl-magazine .gb-hero-title{font-size:calc(clamp(2.8rem,7vw,5rem)*var(--phf,1)*var(--gb-ts,1));line-height:1.02;letter-spacing:-.02em;margin-block:.5rem}.gb-phl-magazine .gb-eyebrow{text-transform:uppercase;letter-spacing:.12em}.gb-phl-magazine .gb-meta,.gb-phl-magazine .gb-ph-byline{padding-block:.75rem;border-block:1px solid var(--gb-line);margin-block:1.25rem 1.75rem}.gb-phl-magazine .gb-ph-byline .gb-meta{border:0;padding:0;margin:0}
.gb-ph-frame{margin-block-start:2rem;padding:.75rem;overflow:hidden}.gb-phl-framed .gb-hero-img{border:12px solid #fff;border-radius:4px;box-shadow:0 10px 30px rgba(0,0,0,.28);transform:rotate(-.8deg);background:#fff}@media(prefers-reduced-motion:reduce){.gb-phl-framed .gb-hero-img{transform:none}}
.gb-phl-minimal .gb-hero-title{font-size:calc(clamp(1.8rem,4vw,2.6rem)*var(--phf,1)*var(--gb-ts,1))}`,
};

/** Prose + code-block styles, shared by every section that renders a post body (identical text is emitted once). */
export const PROSE_CSS = `/* Ghost's members paywall box (gh-post-upgrade-cta), added by Ghost's content output on a post the visitor may not read. Ghost puts its accent colour inline on the box and on the button; the box is re-coloured from the brand token so the text always has contrast, and it works in a narrow column or a sidebar layout. */
.gb-prose .gh-post-upgrade-cta{margin-block:2.5rem 1rem;margin-inline:0;clear:both}.gb-prose .gh-post-upgrade-cta-content{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:1rem;padding:clamp(1.5rem,5vw,2.5rem);border-radius:var(--gb-radius);text-align:center;background:var(--gb-brand)!important;color:var(--gb-on-brand)}
.gb-prose .gh-post-upgrade-cta-content h2{margin:0;color:inherit;font-size:clamp(1.35rem,3.5vw,1.9rem);line-height:1.25}.gb-prose .gh-post-upgrade-cta-content p{margin:0;color:inherit}.gb-prose .gh-post-upgrade-cta-content small{font-size:.9rem;opacity:.95}
.gb-prose .gh-post-upgrade-cta-content a{color:inherit;text-decoration:underline;text-underline-offset:.15em}.gb-prose .gh-post-upgrade-cta-content .gh-btn{display:inline-flex;align-items:center;justify-content:center;min-block-size:44px;padding-block:.6rem;padding-inline:1.5rem;border-radius:var(--gb-radius);background:var(--gb-on-brand)!important;color:var(--gb-off-brand)!important;font-weight:600;text-decoration:none}
.gb-prose .gh-post-upgrade-cta-content .gh-btn:hover{filter:brightness(.95)}.gb-prose .gh-post-upgrade-cta-content :focus-visible{outline:2px solid currentColor;outline-offset:3px}
.gb-prose{font-size:calc(1.1rem*var(--gb-ts,1));line-height:1.75}.gb-prose figure{margin-block:1.5rem;margin-inline:0}.gb-prose figure>img,.gb-prose .kg-image{display:block;margin-inline:auto}.gb-prose .kg-image-card,.gb-prose .kg-gallery-card{text-align:center}.gb-prose figcaption{text-align:center}.gb-prose .kg-embed-card{display:flex;flex-direction:column;align-items:center}.gb-prose iframe{max-width:100%}.gb-prose .kg-embed-card iframe[width="200"][height="113"]{width:100%;height:auto;aspect-ratio:16/9}.gb-prose .kg-card.kg-embed-card iframe[src]:is([src*="tiktok.com"],[src*="instagram.com"],[src*="youtube.com/shorts"],.gb-embed-portrait){width:100%;max-width:min(100%,26rem);height:auto;aspect-ratio:9/16}.gb-prose .kg-embed-card:has(blockquote.tiktok-embed){min-height:46rem}.gb-prose .gb-vid-portrait{max-width:min(100%,24rem);margin-inline:auto}.gb-prose img,.gb-prose video{max-width:100%;height:auto;border-radius:var(--gb-radius)}.gb-prose a{color:var(--gb-link)}
.gb-prose{--gb-code-bg:#0d1117;--gb-code-fg:#e6edf3;--gb-code-bar:#161b22;--tk-k:#ff7b72;--tk-s:#a5d6ff;--tk-c:#8b949e;--tk-n:#79c0ff;--tk-f:#d2a8ff}
.gb-code-light{--gb-code-bg:#f6f8fa;--gb-code-fg:#24292f;--gb-code-bar:#eaeef2;--tk-k:#cf222e;--tk-s:#0a3069;--tk-c:#6e7781;--tk-n:#0550ae;--tk-f:#8250df}
.gb-code-auto{--gb-code-bg:#f6f8fa;--gb-code-fg:#24292f;--gb-code-bar:#eaeef2;--tk-k:#cf222e;--tk-s:#0a3069;--tk-c:#6e7781;--tk-n:#0550ae;--tk-f:#8250df}
:root[data-theme=dark] .gb-code-auto{--gb-code-bg:color-mix(in srgb,var(--gb-surface) 85%,#fff);--gb-code-fg:#e6edf3;--gb-code-bar:var(--gb-surface);--tk-k:#ff7b72;--tk-s:#a5d6ff;--tk-c:#8b949e;--tk-n:#79c0ff;--tk-f:#d2a8ff}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .gb-code-auto{--gb-code-bg:color-mix(in srgb,var(--gb-surface) 85%,#fff);--gb-code-fg:#e6edf3;--gb-code-bar:var(--gb-surface);--tk-k:#ff7b72;--tk-s:#a5d6ff;--tk-c:#8b949e;--tk-n:#79c0ff;--tk-f:#d2a8ff}}
:root[data-theme=dark] .gb-bg-brand .gb-code-auto,:root[data-theme=dark] .gb-bg-gradient .gb-code-auto,:root[data-theme=dark] .gb-bg-gradient-custom .gb-code-auto,:root[data-theme=dark] .gb-bg-image .gb-code-auto,:root[data-theme=dark] .gb-bg-video .gb-code-auto{--gb-code-bg:#0d1117;--gb-code-bar:#161b22}@media(prefers-color-scheme:dark){:root:not([data-theme=light]) .gb-bg-brand .gb-code-auto,:root:not([data-theme=light]) .gb-bg-gradient .gb-code-auto,:root:not([data-theme=light]) .gb-bg-gradient-custom .gb-code-auto,:root:not([data-theme=light]) .gb-bg-image .gb-code-auto,:root:not([data-theme=light]) .gb-bg-video .gb-code-auto{--gb-code-bg:#0d1117;--gb-code-bar:#161b22}}/* code blocks on a colour or picture keep the plain dark code colours */

.gb-prose pre{background:var(--gb-code-bg);color:var(--gb-code-fg);padding:1rem;border-radius:var(--gb-radius);overflow:auto;position:relative;line-height:1.55;font-size:.9rem}.gb-prose pre code{background:none;padding:0;color:inherit}
.gb-code{margin:1.5rem 0;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-code-bg)}.gb-code pre{margin:0;border-radius:0}.gb-code-bar{display:flex;justify-content:space-between;align-items:center;padding:.3rem .75rem;background:var(--gb-code-bar);color:var(--gb-code-fg);font-size:.75rem}.gb-code-lang{text-transform:uppercase;letter-spacing:.06em;opacity:.8}
.gb-code-bar .gb-copy{position:static;background:none;border:1px solid currentColor;color:inherit;border-radius:4px;padding:.2rem .6rem;min-height:24px;min-width:24px;cursor:pointer;opacity:.8}.gb-code-bar .gb-copy:hover{opacity:1}
.gb-tk-k{color:var(--tk-k)}.gb-tk-s{color:var(--tk-s)}.gb-tk-c{color:var(--tk-c);font-style:italic}.gb-tk-n{color:var(--tk-n)}.gb-tk-f{color:var(--tk-f)}
.gb-code-wrap pre{white-space:pre-wrap;overflow-wrap:anywhere}.gb-ln{display:block}.gb-code-ln pre code{counter-reset:ln}.gb-code-ln .gb-ln::before{counter-increment:ln;content:counter(ln);display:inline-block;min-width:2.2em;margin-inline-end:1em;text-align:end;opacity:.45;user-select:none}
.gb-prose :not(pre)>code{background:var(--gb-surface);padding:.1em .35em;border-radius:4px}.gb-prose blockquote{border-inline-start:4px solid var(--gb-brand);margin-inline:0;padding-inline-start:1rem;color:var(--gb-muted)}
.gb-prose table{display:block;box-sizing:border-box;inline-size:max-content;min-inline-size:100%;max-inline-size:100%;overflow-x:auto;margin-block:1.5rem;border-collapse:collapse;font-size:.95em;line-height:1.5}.gb-prose caption{caption-side:bottom;padding-block:.6rem;text-align:start;color:var(--gb-muted);font-size:.9em}.gb-prose th,.gb-prose td{padding-block:.7rem;padding-inline:.9rem;text-align:start;vertical-align:top;border-block-end:1px solid var(--gb-line)}.gb-prose thead th{background:var(--gb-surface);font-weight:700;border-block-end-width:2px}.gb-prose tbody th{font-weight:600}.gb-prose tbody tr:hover>*{background:var(--gb-surface)}.gb-prose tr:first-child>:first-child{border-start-start-radius:var(--gb-radius)}.gb-prose tr:first-child>:last-child{border-start-end-radius:var(--gb-radius)}.gb-prose tr:last-child>:first-child{border-end-start-radius:var(--gb-radius)}.gb-prose tr:last-child>:last-child{border-end-end-radius:var(--gb-radius)}
.gb-progress{position:fixed;top:0;inset-inline-start:0;height:3px;width:0;background:var(--gb-brand);z-index:50}.gb-share{margin-top:2rem;color:var(--gb-muted)}.gb-share a{color:var(--gb-link)}.gb-share-icons,.gb-share-both{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem}.gb-share-icons a,.gb-share-both a{display:inline-flex;align-items:center;gap:.4rem}.gb-share-icons a{min-inline-size:2.5rem;min-block-size:2.5rem;justify-content:center}
.gb-copy{position:absolute;top:.4rem;inset-inline-end:.4rem;font-size:.75rem;cursor:pointer;min-height:24px;min-width:24px}.kg-width-wide{max-width:var(--gb-wide);margin-inline:auto}.kg-width-full{width:100%}
.gb-prose .kg-product-card{max-width:none}.gb-prose .kg-product-card-container{display:grid;grid-template-columns:minmax(0,12rem) minmax(0,1fr);column-gap:1.25rem;align-items:start;max-width:none;width:100%;text-align:start}
.gb-prose .kg-product-card-container>*{grid-column:2;margin-block:0}.gb-prose .kg-product-card-container>*+*{margin-block-start:.6rem}.gb-prose .kg-product-card-image{grid-column:1;grid-row:1/span 4;width:100%;height:auto;margin:0;object-fit:cover}
.gb-prose .kg-product-card-container:not(:has(.kg-product-card-image)){grid-template-columns:minmax(0,1fr)}.gb-prose .kg-product-card-container:not(:has(.kg-product-card-image))>*{grid-column:1}
.gb-prose .kg-product-card-button{justify-self:start;width:auto}
@media(max-width:36rem){.gb-prose .kg-product-card-container{grid-template-columns:minmax(0,1fr)}.gb-prose .kg-product-card-container>*,.gb-prose .kg-product-card-image{grid-column:1;grid-row:auto}.gb-prose .kg-product-card-container>*+*{margin-block-start:.6rem}}`;

/** How a list of social/share links is drawn: names only, the service's logo only, or both. */
export const LinkStyle = z.enum(["text", "icons", "both"]).default("text").describe("text: names only. icons: logos only. both: logo and name.");
/** Optional background and size for icon links, matching the Footer's social icons. Only used when logos are shown. */
export const LinkShape = z.enum(["plain", "circle", "square"]).default("plain").describe("Logos only or logo and name: a background behind each link. Has no effect on names only.");
export const LinkSize = z.enum(["small", "normal", "large"]).default("normal").describe("Logo size. Has no effect on names only.");
/** Classes for a container of social/share links ("" for today's look) and for each link in it; the CSS is in SHARED_CSS (css.ts). */
export function linkLook(display: string, shape = "plain", size = "normal") {
  if (display === "text" || (shape === "plain" && size === "normal")) return { box: "", a: "" };
  return { box: ` gb-lkh-${shape} gb-lkz-${size}${display === "both" ? " gb-lkb" : ""}`, a: ' class="gb-lka"' };
}
/** Share links for the current post. Must be used inside {{#post}}. */
export function shareLinks(ctx: { t(k: string): string }, label = true, display: "text" | "icons" | "both" = "text", shape = "plain", size = "normal") {
  const u = `{{url absolute="true"}}`; const t = `{{encode title}}`;
  const links: [string, string, string][] = [["X", "x-logo", `https://twitter.com/intent/tweet?url=${u}&text=${t}`], ["LinkedIn", "linkedin", `https://www.linkedin.com/shareArticle?mini=true&url=${u}`], ["Facebook", "facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["Threads", "threads", `https://www.threads.net/intent/post?text=${t}%20${u}`], ["Bluesky", "bluesky", `https://bsky.app/intent/compose?text=${t}%20${u}`], ["Reddit", "reddit", `https://www.reddit.com/submit?url=${u}&title=${t}`]];
  const look = linkLook(display, shape, size);
  const item = ([n, ic, h]: [string, string, string]) => `<a${look.a} href="${h}" rel="noopener" target="_blank">${display === "text" ? "" : iconSvg(ic)}${display === "icons" ? `<span class="gb-sr">${n}</span>` : n}</a>`;
  return `<p class="gb-share${display === "text" ? "" : ` gb-share-${display}`}${look.box}">${label ? `${esc(ctx.t("Share"))}: ` : ""}${links.map(item).join(display === "icons" ? "" : " · ")}</p>`;
}
/** Classes for the <article> that holds a post body. */
export const articleClasses = (s: { codeTheme: string; codeLineNumbers: boolean; codeWrap: boolean }, extra = "") => `gb-prose gb-code-${s.codeTheme}${s.codeLineNumbers ? " gb-code-ln" : ""}${s.codeWrap ? " gb-code-wrap" : ""}${extra}`;

const PostContentSchema = Common.extend({
  showShare: z.boolean().default(true), shareStyle: LinkStyle, shareShape: LinkShape, shareSize: LinkSize, progressBar: z.boolean().default(true), toc: z.boolean().default(false),
  codeTheme: z.enum(["auto", "dark", "light"]).default("auto"), codeLineNumbers: z.boolean().default(false), codeWrap: z.boolean().default(false),
});
export const postContent: SectionDef<typeof PostContentSchema> = {
  type: "post-content", label: "Post content", category: "Post", pages: ["post", "page"], schema: PostContentSchema,
  render(s, ctx, id) {
    const share = s.showShare ? shareLinks(ctx, true, s.shareStyle, s.shareShape, s.shareSize) : "";
    return wrap("post-content", s, ctx, `${s.progressBar ? `<div class="gb-progress" data-gb-progress aria-hidden="true"></div>` : ""}{{#post}}<article class="${articleClasses(s, s.toc ? " gb-has-toc" : "")}" ${s.toc ? "data-gb-toc" : ""}>{{content}}</article>${share}{{/post}}`, id);
  },
  css: PROSE_CSS,
};

const ArchiveHeaderSchema = Common.extend({
  align: z.enum(["theme", "left", "center"]).default("theme"), showCount: z.boolean().default(true),
  /** Tag pages: the colour and picture set on the tag in Ghost. */
  tagAccent: z.enum(["none", "bar", "tint"]).default("bar").describe("Tag pages: paint the header with the tag's own colour. bar: a coloured edge. tint: a soft coloured background."),
  tagImage: z.enum(["none", "icon", "cover"]).default("icon").describe("Tag pages: the tag's picture from Ghost. icon: a small round picture beside the name. cover: a wide banner above."),
  /** Author pages: the details set on the author in Ghost. */
  authorCover: z.boolean().default(true).describe("Author pages: the cover photo above the author."),
  authorLocation: z.boolean().default(true).describe("Author pages: where the author is."),
  authorWebsite: z.boolean().default(true), authorSocial: z.boolean().default(true).describe("Author pages: X and Facebook links."),
  authorLinkStyle: z.enum(["text", "icons", "both"]).default("both").describe("Author pages, social links: names only, service logos only, or both."),
});
export const archiveHeader: SectionDef<typeof ArchiveHeaderSchema> = {
  type: "archive-header", label: "Tag / author header", category: "Blog", pages: ["tag", "author"], schema: ArchiveHeaderSchema,
  render(s, ctx, id) {
    const count = s.showCount ? ` <span class="gb-meta">{{plural pagination.total empty="No posts" singular="% post" plural="% posts"}}</span>` : "";
    const tag = `{{#tag}}<div class="gb-ah-tag gb-aha-${s.tagAccent}"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}>${s.tagImage === "cover" ? `{{#if feature_image}}<img class="gb-ah-cover" ${responsiveSrc("feature_image", "100vw", "l")} alt="" width="1200" height="400" loading="lazy">{{/if}}` : ""}<div class="gb-ah-row">${s.tagImage === "icon" ? `{{#if feature_image}}<img class="gb-ah-icon" src="{{feature_image}}" alt="" width="64" height="64" loading="lazy">{{/if}}` : ""}<div><h1 class="gb-hero-title">{{name}}</h1>{{#if description}}<p class="gb-lead">{{description}}</p>{{/if}}</div></div></div>{{/tag}}`;
    const ls = s.authorLinkStyle; const lbl = (text: string, name: string) => (ls === "icons" ? `<span class="gb-sr">${name}</span>` : text);
    const facts = [
      s.authorLocation ? `{{#if location}}<li class="gb-ah-fact">${iconSvg("map-pin")}<span>{{location}}</span></li>{{/if}}` : "",
      s.authorWebsite ? `{{#if website}}<li class="gb-ah-fact">${iconSvg("globe")}<a href="{{website}}" rel="me noopener" target="_blank">{{website}}</a></li>{{/if}}` : "",
      s.authorSocial ? `{{#if twitter}}<li class="gb-ah-fact">${ls === "text" ? "" : iconSvg("x-logo")}<a href="{{twitter_url}}" rel="me noopener" target="_blank">${lbl("{{twitter}}", "X")}</a></li>{{/if}}{{#if facebook}}<li class="gb-ah-fact">${ls === "text" ? "" : iconSvg("facebook")}<a href="{{facebook_url}}" rel="me noopener" target="_blank">${lbl("Facebook", "Facebook")}</a></li>{{/if}}` : "",
    ].join("");
    const author = `{{#author}}${s.authorCover ? `{{#if cover_image}}<img class="gb-ah-cover" src="{{cover_image}}" alt="" width="1200" height="400" loading="lazy">{{/if}}` : ""}<div class="gb-ah-row">{{#if profile_image}}<img class="gb-avatar" src="{{profile_image}}" alt="{{name}}" width="96" height="96" loading="lazy">{{/if}}<div><h1 class="gb-hero-title">{{name}}</h1>{{#if bio}}<p class="gb-lead">{{bio}}</p>{{/if}}${facts ? `<ul class="gb-ah-facts">${facts}</ul>` : ""}</div></div>{{/author}}`;
    // {{#author}} is only valid in author.hbs and {{#tag}} in tag.hbs, so emit per-page markup.
    const body = ctx.page === "author" ? author : ctx.page === "tag" ? tag : "";
    return wrap("archive-header", s, ctx, `<header class="gb-archive-header gb-align-${alignOf(s.align, ctx)}">${body}${count}</header>`, id);
  },
  css: `.gb-archive-header{padding:2rem 0}.gb-avatar{border-radius:50%;width:96px;height:96px;object-fit:cover;flex:none}
.gb-ah-tag{min-width:0}.gb-ah-row{display:flex;gap:1.25rem;align-items:center}.gb-align-center .gb-ah-row{flex-direction:column;text-align:center}.gb-ah-row .gb-hero-title{margin-block-start:0}
.gb-ah-cover{display:block;width:100%;aspect-ratio:3/1;object-fit:cover;border-radius:var(--gb-radius);margin-block-end:1.25rem}
.gb-ah-icon{width:64px;height:64px;border-radius:50%;object-fit:cover;flex:none;border:2px solid var(--gb-tag,var(--gb-line))}
.gb-aha-none{padding:0}.gb-aha-bar{padding-inline-start:1.25rem;border-inline-start:6px solid var(--gb-tag,var(--gb-brand))}.gb-aha-tint{padding:1.5rem;border-radius:var(--gb-radius);background:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 14%,var(--gb-bg));border:1px solid color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 40%,transparent)}
.gb-ah-facts{list-style:none;margin:.75rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:.4rem 1.25rem;color:var(--gb-muted);font-size:.95rem}.gb-align-center .gb-ah-facts{justify-content:center}.gb-ah-fact{display:inline-flex;align-items:center;gap:.4rem}.gb-ah-fact a{color:var(--gb-link);overflow-wrap:anywhere}.gb-ah-fact .gb-ico{width:1.1em;height:1.1em}`,
};

const NotFoundSchema = Common.extend({ title: z.string().default("Page not found"), text: z.string().default("The page you're looking for doesn't exist.") });
export const notFound: SectionDef<typeof NotFoundSchema> = {
  type: "not-found", label: "Not found", category: "Error", pages: ["error"], schema: NotFoundSchema,
  render(s, ctx, id) {
    return wrap("not-found", s, ctx, `<div class="gb-cta"><p class="gb-eyebrow">{{statusCode}}</p><h1 class="gb-hero-title">${esc(s.title)}</h1><p>${esc(s.text)}</p><a class="gb-btn" href="{{@site.url}}">${esc(ctx.t("Back to home"))}</a></div>`, id);
  },
  css: "",
};
