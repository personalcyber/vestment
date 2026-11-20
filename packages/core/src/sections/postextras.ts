import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, iconSvg } from "./helpers.ts";
import { esc } from "../util.ts";
import { head, lvl, alignOf, HeadAlign } from "./kit.ts";

// Sections that make a post or page more useful to read. Ghost fills them from the post being shown, so they need no per-post editing.

// ---- Post details bar: authors, dates, reading time ----
const BylineSchema = Common.extend({
  layout: z.enum(["inline", "boxed", "stacked"]).default("inline").describe("inline: one tidy row. boxed: a bordered bar. stacked: authors above the details."),
  showAvatars: z.boolean().default(true), showUpdated: z.boolean().default(true).describe("Add “Updated …” with the date the post was last edited."),
  showReadingTime: z.boolean().default(true), align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const postByline: SectionDef<typeof BylineSchema> = {
  type: "post-byline", label: "Post details bar", category: "Post", pages: ["post", "page"], schema: BylineSchema,
  render(s, ctx, id) {
    const authors = `<span class="gb-bl-authors">{{#foreach authors}}<a class="gb-bl-au" href="{{url}}">${s.showAvatars ? `{{#if profile_image}}<img class="gb-bl-av" src="{{img_url profile_image size="xs"}}" alt="" width="32" height="32" loading="lazy">{{else}}<span class="gb-bl-av gb-bl-ini" aria-hidden="true">{{#if name}}•{{/if}}</span>{{/if}}` : ""}<span>{{name}}</span></a>{{/foreach}}</span>`;
    const facts = `<span class="gb-bl-facts"><time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time>${s.showUpdated ? `{{#if updated_at}}<span class="gb-bl-sep" aria-hidden="true">·</span><span>${esc(ctx.t("Updated"))} <time datetime="{{date updated_at format="YYYY-MM-DD"}}">{{date updated_at format="MMM D, YYYY"}}</time></span>{{/if}}` : ""}${s.showReadingTime ? `{{#if reading_time}}<span class="gb-bl-sep" aria-hidden="true">·</span><span>{{reading_time}}</span>{{/if}}` : ""}</span>`;
    return wrap("post-byline", s, ctx, `{{#post}}<div class="gb-bl gb-bll-${s.layout} gb-align-${alignOf(s.align, ctx)}">${authors}${facts}</div>{{/post}}`, id);
  },
  css: `.gb-bl{display:flex;flex-wrap:wrap;gap:.6rem 1.25rem;align-items:center;color:var(--gb-muted);font-size:.95rem}.gb-bl.gb-align-center{justify-content:center}.gb-bl.gb-align-center .gb-bl-facts{justify-content:center}.gb-bl-authors{display:inline-flex;flex-wrap:wrap;gap:.4rem 1rem}.gb-bl-au{display:inline-flex;align-items:center;gap:.5rem;color:var(--gb-text);text-decoration:none;font-weight:600}.gb-bl-au:hover{color:var(--gb-link)}
.gb-bl-av{width:32px;height:32px;border-radius:50%;object-fit:cover;flex:none;background:var(--gb-surface)}.gb-bl-ini{display:inline-block}.gb-bl-facts{display:inline-flex;flex-wrap:wrap;gap:.25rem .5rem;align-items:center}
.gb-bll-boxed{padding:.75rem 1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-bll-stacked{flex-direction:column;align-items:flex-start;gap:.35rem}.gb-bll-stacked.gb-align-center{align-items:center}.gb-bl-sep{opacity:.6}.gb-bll-inline{gap:.6rem 1.25rem}`,
};

// ---- Tags of this post, in their own colours ----
const PostTagsSchema = Common.extend({
  label: z.string().default("Filed under"), style: z.enum(["pills", "text"]).default("pills").describe("pills: rounded labels in each tag's own colour (set in Ghost). text: plain links."),
  showIcon: z.boolean().default(false).describe("Show each tag's picture (set in Ghost) beside its name."), align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const postTags: SectionDef<typeof PostTagsSchema> = {
  type: "post-tags", label: "Post tags", category: "Post", pages: ["post"], schema: PostTagsSchema,
  render(s, ctx, id) {
    const one = s.style === "pills" ? `<a class="gb-tagpill${s.showIcon ? " gb-tagpill-i" : ""}" href="{{url}}"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}>${s.showIcon ? `{{#if feature_image}}<img src="{{feature_image}}" alt="" width="18" height="18" loading="lazy">{{/if}}` : ""}{{name}}</a>` : `<a class="gb-pt-link" href="{{url}}">{{name}}</a>`;
    return wrap("post-tags", s, ctx, `{{#post}}{{#if tags}}<div class="gb-pt gb-align-${alignOf(s.align, ctx)}">${s.label ? `<span class="gb-pt-label"${F(ctx, "label")}>${esc(s.label)}</span>` : ""}<ul class="gb-pt-list">{{#foreach tags visibility="public"}}<li>${one}</li>{{/foreach}}</ul></div>{{/if}}{{/post}}`, id);
  },
  css: `.gb-pt{display:flex;flex-wrap:wrap;gap:.5rem .75rem;align-items:center}.gb-pt.gb-align-center{justify-content:center}.gb-pt-label{color:var(--gb-muted);font-size:.9rem}.gb-pt-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.4rem .5rem}.gb-pt-link{color:var(--gb-link);text-decoration:none}.gb-pt-link:hover{text-decoration:underline}.gb-pt-link::before{content:"#"}`,
};

// ---- Series navigator: the posts that share this post's first tag ----
const SeriesSchema = Common.extend({
  title: z.string().default("More in this series"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(3).max(20).default(8),
  order: z.enum(["oldest", "newest"]).default("oldest").describe("oldest first suits a numbered series; newest first suits a running topic."), numbered: z.boolean().default(true),
});
export const postSeries: SectionDef<typeof SeriesSchema> = {
  type: "post-series", label: "Series navigator", category: "Post", pages: ["post"], schema: SeriesSchema,
  render(s, ctx, id) {
    const order = s.order === "oldest" ? "published_at asc" : "published_at desc";
    return wrap("post-series", s, ctx, `{{#post}}{{#foreach tags limit="1"}}${head(s, ctx)}{{#get "posts" limit="${s.limit}" filter="tag:{{slug}}" order="${order}"}}<${s.numbered ? "ol" : "ul"} class="gb-sr-list">{{#foreach posts}}<li class="gb-sr-item {{link_class for=(url)}}"><a href="{{url}}">{{title}}</a><time class="gb-meta" datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></li>{{/foreach}}</${s.numbered ? "ol" : "ul"}>{{/get}}{{/foreach}}{{/post}}`, id);
  },
  css: `.gb-sr-list{margin:0;padding:0;list-style:none;display:grid;gap:.5rem;max-width:44rem;margin-inline:auto;counter-reset:sr}ol.gb-sr-list>li{counter-increment:sr}.gb-sr-item{display:flex;gap:.75rem;align-items:baseline;justify-content:space-between;padding:.65rem .9rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}
ol.gb-sr-list>.gb-sr-item::before{content:counter(sr);flex:none;min-width:1.6em;text-align:center;font-weight:700;color:var(--gb-muted)}.gb-sr-item a{flex:1;color:var(--gb-text);text-decoration:none;font-weight:600;min-width:0}.gb-sr-item a:hover{color:var(--gb-link)}.gb-sr-item .gb-meta{margin:0;flex:none}
.gb-sr-item.nav-current{border-color:var(--gb-brand);background:color-mix(in srgb,var(--gb-brand) 12%,var(--gb-bg))}.gb-sr-item.nav-current a{color:var(--gb-text)}`,
};

// ---- Share bar ----
const ShareSchema = Common.extend({
  label: z.string().default("Share"), layout: z.enum(["inline", "rail"]).default("inline").describe("inline: a row where you place it. rail: a floating column beside the text on wide screens (a bottom bar on phones)."),
  display: z.enum(["icons", "text", "both"]).default("icons"), copyLink: z.boolean().default(true).describe("Add a Copy link button."), email: z.boolean().default(true),
  align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const shareBar: SectionDef<typeof ShareSchema> = {
  type: "share-bar", label: "Share bar", category: "Post", pages: ["post", "page"], schema: ShareSchema,
  render(s, ctx, id) {
    const u = `{{url absolute="true"}}`; const t = `{{encode title}}`;
    const nets: [string, string, string][] = [["X", "twitter", `https://twitter.com/intent/tweet?url=${u}&text=${t}`], ["Facebook", "facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`], ["LinkedIn", "linkedin", `https://www.linkedin.com/shareArticle?mini=true&url=${u}`], ...(s.email ? [["Email", "mail", `mailto:?subject=${t}&body=${u}`] as [string, string, string]] : [])];
    const item = (label: string, icon: string, inner: string) => `<li>${inner.replace("%IC%", s.display === "text" ? "" : iconSvg(icon)).replace("%TX%", s.display === "icons" ? `<span class="gb-sr">${esc(label)}</span>` : esc(label))}</li>`;
    const links = nets.map(([n, ic, h]) => item(n, ic, `<a class="gb-sh-btn" href="${h}" rel="noopener" target="_blank">%IC%%TX%</a>`)).join("");
    const copy = s.copyLink ? item(ctx.t("Copy link"), "link", `<button class="gb-sh-btn" type="button" data-gb-copylink data-done="${esc(ctx.t("Link copied"))}">%IC%%TX%</button>`) : "";
    return wrap("share-bar", s, ctx, `{{#post}}<div class="gb-sh gb-shl-${s.layout} gb-shd-${s.display} gb-align-${alignOf(s.align, ctx)}" role="group" aria-label="${esc(s.label || ctx.t("Share"))}">${s.label ? `<span class="gb-sh-label"${F(ctx, "label")}>${esc(s.label)}</span>` : ""}<ul class="gb-sh-list">${links}${copy}</ul><span class="gb-sh-note gb-sr" role="status" aria-live="polite"></span></div>{{/post}}`, id);
  },
  css: `.gb-sh{display:flex;flex-wrap:wrap;gap:.5rem .75rem;align-items:center}.gb-sh.gb-align-center{justify-content:center}.gb-sh-label{color:var(--gb-muted);font-size:.9rem}.gb-sh-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.4rem}
.gb-sh-btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-width:2.5rem;min-height:2.5rem;padding:.35rem .75rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface);color:var(--gb-text);font:inherit;font-size:.9rem;text-decoration:none;cursor:pointer}.gb-sh-btn:hover{border-color:var(--gb-brand);color:var(--gb-link)}.gb-sh-btn .gb-ico{width:1.15em;height:1.15em}.gb-shd-icons .gb-sh-btn{padding:.35rem}
.gb-sh-note{display:block}.gb-sh-btn.gb-sh-done{border-color:var(--gb-ok);color:var(--gb-ok)}
@media(min-width:1100px){.gb-shl-rail{position:fixed;inset-inline-start:max(.75rem,calc((100vw - var(--gb-page))/2 - 4.5rem));inset-block-start:40%;z-index:15;flex-direction:column;align-items:center;width:auto}.gb-shl-rail .gb-sh-list{flex-direction:column}}
.gb-shl-inline{position:static}@media(max-width:1099px){.gb-shl-rail{position:static}}`,
};

// ---- Inline table of contents ----
const TocSchema = Common.extend({
  title: z.string().default("In this article"), includeSub: z.boolean().default(true).describe("Also list the smaller (H3) headings."), minHeadings: z.number().int().min(1).max(10).default(3).describe("Hide the box when the post has fewer headings than this."),
  open: z.boolean().default(true), style: z.enum(["box", "plain"]).default("box"),
});
export const inlineToc: SectionDef<typeof TocSchema> = {
  type: "inline-toc", label: "Table of contents", category: "Post", pages: ["post", "page"], schema: TocSchema,
  render(s, ctx, id) {
    return wrap("inline-toc", s, ctx, `<details class="gb-itoc gb-itoc-${s.style}"${s.open ? " open" : ""} data-gb-itoc data-sub="${s.includeSub ? "1" : "0"}" data-min="${s.minHeadings}" hidden><summary${F(ctx, "title")}>${esc(s.title)}</summary><ol class="gb-itoc-list" data-gb-itoc-list></ol></details>`, id);
  },
  css: `.gb-itoc{max-width:44rem;margin-inline:auto}.gb-itoc[hidden]{display:none}.gb-itoc summary{cursor:pointer;font-weight:700;font-family:var(--gb-font-h);padding-block:.4rem}.gb-itoc-box{padding:.75rem 1.1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}
.gb-itoc-list{margin:.5rem 0 .25rem;padding-inline-start:1.3rem;display:grid;gap:.3rem}.gb-itoc-list a{color:var(--gb-link)}.gb-itoc-list .gb-itoc-sub{margin-inline-start:1rem;list-style:circle;font-size:.95em}`,
};

// ---- Key takeaways ----
const KeySchema = Common.extend({
  title: z.string().default("Key takeaways"), titleLevel: lvl.default(2), style: z.enum(["boxed", "accent", "plain"]).default("boxed"), marker: z.enum(["check", "dot", "number"]).default("check"),
  items: z.array(z.string().max(240)).min(1).max(10).default(["The one thing to remember.", "A second point readers should leave with.", "What to do next."]),
});
export const keyPoints: SectionDef<typeof KeySchema> = {
  type: "key-points", label: "Key takeaways", category: "Post", pages: ["*"], schema: KeySchema,
  render(s, ctx, id) {
    return wrap("key-points", s, ctx, `<div class="gb-kp gb-kps-${s.style} gb-kpm-${s.marker}">${s.title ? `<h${s.titleLevel} class="gb-kp-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>` : ""}<${s.marker === "number" ? "ol" : "ul"} class="gb-kp-list">${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</${s.marker === "number" ? "ol" : "ul"}></div>`, id);
  },
  css: `.gb-kp{max-width:44rem;margin-inline:auto}.gb-kp-title{margin:0 0 .6rem;font-size:1.2rem}.gb-kp-list{margin:0;padding:0;list-style:none;display:grid;gap:.5rem}.gb-kp-list li{position:relative;padding-inline-start:1.75rem}
.gb-kpm-check .gb-kp-list li::before{content:"✓";position:absolute;inset-inline-start:0;font-weight:700;color:var(--gb-ok)}.gb-kpm-dot .gb-kp-list li::before{content:"";position:absolute;inset-inline-start:.35rem;inset-block-start:.6em;width:.5rem;height:.5rem;border-radius:50%;background:var(--gb-brand)}
ol.gb-kp-list{counter-reset:kp}ol.gb-kp-list li{counter-increment:kp}.gb-kpm-number .gb-kp-list li::before{content:counter(kp);position:absolute;inset-inline-start:0;font-weight:700;color:var(--gb-muted)}
.gb-kps-boxed{padding:1.1rem 1.3rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-kps-accent{padding:1.1rem 1.3rem;border-inline-start:5px solid var(--gb-brand);border-radius:var(--gb-radius);background:color-mix(in srgb,var(--gb-brand) 10%,var(--gb-bg))}.gb-kps-plain{}`,
};

// ---- Members call to action ----
const GateSchema = Common.extend({
  when: z.enum(["locked", "visitors"]).default("visitors").describe("visitors: shown to anyone who is not signed in. locked: only when this post is members-only and the visitor can't read it."),
  title: z.string().default("Join to keep reading"), titleLevel: lvl.default(2), text: z.string().default("Sign up free to get every post and the full archive."),
  buttonLabel: z.string().default("Sign up"), signInLabel: z.string().default("Sign in"), showSignIn: z.boolean().default(true), style: z.enum(["card", "banner"]).default("card"),
});
export const memberGate: SectionDef<typeof GateSchema> = {
  type: "member-gate", label: "Members call to action", category: "Conversion", pages: ["post", "page"], schema: GateSchema,
  render(s, ctx, id) {
    const inner = `<div class="gb-mg gb-mgs-${s.style}"><h${s.titleLevel} class="gb-mg-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}<div class="gb-btn-row">${button({ label: s.buttonLabel, url: "#/portal/signup", extra: 'data-portal="signup"' })}${s.showSignIn ? `<a class="gb-mg-in" href="#/portal/signin" data-portal="signin">${esc(s.signInLabel)}</a>` : ""}</div></div>`;
    return wrap("member-gate", s, ctx, s.when === "locked" ? `{{#post}}{{#unless access}}${inner}{{/unless}}{{/post}}` : `{{#unless @member}}${inner}{{/unless}}`, id);
  },
  css: `.gb-mg{max-width:40rem;margin-inline:auto;text-align:center;padding:1.75rem 1.5rem;border-radius:var(--gb-radius)}.gb-mgs-card{border:1px solid var(--gb-line);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-mgs-banner{max-width:none;background:color-mix(in srgb,var(--gb-brand) 12%,var(--gb-bg))}
.gb-mg-title{margin:0 0 .5rem}.gb-mg p{margin:.25rem 0 1rem;color:var(--gb-muted)}.gb-mg .gb-btn-row{justify-content:center;align-items:center;gap:1rem}.gb-mg-in{color:var(--gb-link)}`,
};

// ---- Jump links for a long page ----
const AnchorSchema = Common.extend({
  items: z.array(z.object({ label: z.string().max(40), anchor: z.string().regex(/^[a-z0-9-]*$/, "lowercase letters, numbers and dashes").max(60).describe("The Anchor set on the section to jump to (Advanced group of that section).") })).min(2).max(10)
    .default([{ label: "Overview", anchor: "overview" }, { label: "Details", anchor: "details" }, { label: "Contact", anchor: "contact" }]),
  style: z.enum(["pills", "underline"]).default("pills"), sticky: z.boolean().default(true), align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const anchorNav: SectionDef<typeof AnchorSchema> = {
  type: "anchor-nav", label: "Page jump links", category: "Content", pages: ["*"], schema: AnchorSchema,
  render(s, ctx, id) {
    return wrap("anchor-nav", s, ctx, `<nav class="gb-an gb-ans-${s.style} gb-align-${alignOf(s.align, ctx)}${s.sticky ? " gb-an-sticky" : ""}" aria-label="On this page"><ul>${s.items.map((i) => `<li><a href="#${esc(i.anchor)}">${esc(i.label)}</a></li>`).join("")}</ul></nav>`, id);
  },
  css: `.gb-an ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.5rem}.gb-an.gb-align-center ul{justify-content:center}.gb-an a{display:inline-block;padding:.4rem .9rem;color:var(--gb-text);text-decoration:none;font-weight:600}.gb-an a:hover{color:var(--gb-link)}
.gb-ans-pills a{border:1px solid var(--gb-line);border-radius:99px;background:var(--gb-surface)}.gb-ans-pills a:hover{border-color:var(--gb-brand)}.gb-ans-underline a{border-bottom:2px solid transparent;border-radius:0}.gb-ans-underline a:hover{border-bottom-color:var(--gb-brand)}
.gb-an-sticky{position:sticky;inset-block-start:0;z-index:10;padding-block:.5rem;background:var(--gb-bg)}@media(max-width:720px){.gb-an ul{flex-wrap:nowrap;overflow-x:auto}.gb-an li{flex:none}}`,
};

// ---- Lead paragraph (the post's own excerpt as a standfirst) ----
const LedeSchema = Common.extend({
  source: z.enum(["excerpt", "custom"]).default("excerpt").describe("excerpt: the excerpt written in Ghost's post settings, or the start of the post if none. custom: only the excerpt written in Ghost's post settings."),
  words: z.number().int().min(15).max(80).default(35), size: z.enum(["normal", "large"]).default("large"), align: z.enum(["theme", "start", "center"]).default("theme"),
});
export const postLede: SectionDef<typeof LedeSchema> = {
  type: "post-lede", label: "Lead paragraph", category: "Post", pages: ["post", "page"], schema: LedeSchema,
  render(s, ctx, id) {
    const body = s.source === "custom" ? `{{#if custom_excerpt}}<p class="gb-ld gb-ld-${s.size} gb-align-${alignOf(s.align, ctx)}">{{custom_excerpt}}</p>{{/if}}` : `{{#if custom_excerpt}}<p class="gb-ld gb-ld-${s.size} gb-align-${alignOf(s.align, ctx)}">{{custom_excerpt}}</p>{{else}}<p class="gb-ld gb-ld-${s.size} gb-align-${alignOf(s.align, ctx)}">{{excerpt words="${s.words}"}}</p>{{/if}}`;
    return wrap("post-lede", s, ctx, `{{#post}}${body}{{/post}}`, id);
  },
  css: `.gb-ld{margin:0;max-width:44rem;margin-inline:auto;color:var(--gb-muted);line-height:1.5}.gb-ld-large{font-size:calc(1.35rem*var(--gb-ts,1));font-family:var(--gb-font-h)}.gb-ld-normal{font-size:1.1rem}.gb-ld.gb-align-center{text-align:center}`,
};

export const POST_EXTRA_SECTIONS = [postByline, postTags, postSeries, shareBar, inlineToc, keyPoints, memberGate, anchorNav, postLede];

