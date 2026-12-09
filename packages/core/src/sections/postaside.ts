import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead, FeaturedOnly, TagFilter, AuthorFilter, DateStr, asFormat, fmt, responsiveSrc, HeadAlign, ADD_EVENT_URL, ADD_EVENT_LABEL, ADD_EVENT_CSS, addEventLink } from "./kit.ts";
import { get, dateMeta, alt } from "./blogextras.ts";

// Five "posts on the left, sidebar on the right" sections. The post list is filled by Ghost; the sidebar is yours: an events list,
// recommendations, a sign-up card, a notice board or all three behind tabs. Every one is two columns on a wide screen and one on a phone,
// and every class carries its section's own prefix so the styles never collide.
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const portal = (u: string) => (/^#\/portal\//.test(u) ? ' data-portal="signup"' : "");
const FEED = {
  limit: z.number().int().min(3).max(12).default(5).describe("How many posts to list."), featuredOnly: FeaturedOnly, tag: TagFilter, author: AuthorFilter,
  showExcerpt: z.boolean().default(true), showAuthor: z.boolean().default(false),
  sidebarSide: z.enum(["end", "start"]).default("end").describe("end: the sidebar on the right (the left in right-to-left languages). start: on the other side."),
  sticky: z.boolean().default(true).describe("Keep the sidebar in view while the post list scrolls past (large screens only)."),
};
export const EVENTS = z.array(z.object({ date: DateStr, time: asFormat(z.string().max(40), "time-text").default(""), title: z.string(), place: z.string().max(120).default(""), url: z.string().default(""), addUrl: ADD_EVENT_URL })).max(100);
export const EVENT_OPTS = {
  eventCount: z.number().int().min(1).max(12).default(4).describe("The most upcoming events to show. Past events are hidden automatically."),
  useSiteCalendar: z.boolean().default(true).describe("Also list the events from the Google Calendar set under Design → Events calendar (if there is one)."),
};
const PICKS = z.array(z.object({ kind: z.string().max(30).default("Book"), title: z.string(), by: z.string().max(80).default(""), note: z.string().max(200).default(""), url: z.string().default("") })).max(40);
const PICK_OPTS = {
  picksSource: z.enum(["ghost", "both", "manual"]).default("ghost").describe("Where the list comes from. ghost: your Ghost site's own recommendations (Ghost Admin → Settings → Growth → Recommendations), read live by Ghost, or the list below when the site has none or Recommendations is switched off. both: the list below, then the Ghost recommendations. manual: only the list below."),
  pickCount: z.number().int().min(1).max(12).default(5).describe("The most items to show from each list."),
};
export const DEF_EVENTS = [{ date: "2026-12-05", time: "10:00", title: "Winter market", place: "Town square", url: "" }, { date: "2026-12-12", time: "18:30", title: "Open mic night", place: "The Reading Room", url: "" }, { date: "2026-12-19", time: "14:00", title: "Community potluck", place: "Library hall", url: "" }];
const DEF_PICKS = [{ kind: "Book", title: "The Long Way Home", by: "A. Writer", note: "Slow, kind and quietly funny.", url: "" }, { kind: "Podcast", title: "Small Hours", by: "Night Shift Radio", note: "Best on a late walk.", url: "" }, { kind: "Tool", title: "A good notebook", by: "", note: "We have bought three this year.", url: "" }];

/** The wide/narrow two column frame, with the sidebar on either side. `p` is the section's class prefix. */
const frame = (p: string, s: any, ctx: any, feed: string, aside: string) =>
  `${head(s, ctx)}<div class="gb-${p} gb-${p}-${s.sidebarSide}${s.sticky ? ` gb-${p}-sticky` : ""}"><div class="gb-${p}-main">${feed}</div><aside class="gb-${p}-side" aria-label="${esc(ctx.t("Sidebar"))}">${aside}</aside></div>`;
const frameCss = (p: string) => `.gb-${p}{display:grid;grid-template-columns:minmax(0,1fr) minmax(15rem,22rem);gap:clamp(1.5rem,4vw,3rem);align-items:start}.gb-${p}-end{grid-template-columns:minmax(0,1fr) minmax(15rem,22rem)}.gb-${p}-start{grid-template-columns:minmax(15rem,22rem) minmax(0,1fr)}.gb-${p}-start .gb-${p}-side{order:-1}
.gb-${p}-main,.gb-${p}-side{min-width:0}.gb-${p}-sticky .gb-${p}-side{position:sticky;inset-block-start:var(--gb-sb-top,calc(var(--gb-hdr,0px) + 1.25rem))}
@media(max-width:860px){.gb-${p},.gb-${p}-start{grid-template-columns:minmax(0,1fr)}.gb-${p}-start .gb-${p}-side{order:0}.gb-${p}-sticky .gb-${p}-side{position:static}}`;
const meta = (s: any, ctx: any) => { const m = [dateMeta, s.showAuthor ? `{{#primary_author}}<span>${esc(ctx.t("By"))} {{name}}</span>{{/primary_author}}` : ""].filter(Boolean).join('<span aria-hidden="true"> · </span>'); return `<p class="gb-meta">${m}</p>`; };
const thumb = (c: string) => `{{#if feature_image}}<a class="${c}" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "9rem", "s")} ${alt} width="144" height="144" loading="lazy"></a>{{/if}}`;

// ---- Reusable sidebar widgets (each one's classes use the calling section's prefix) ----
const eventsHtml = (p: string, items: any[], max: number, ctx: any, addLabel = "") => `<ul class="gb-${p}-ev" data-gb-hidepast data-gb-max="${max}" data-t-today="${esc(ctx.t("Today"))}" data-t-tomorrow="${esc(ctx.t("Tomorrow"))}" data-t-in="${esc(ctx.t("In {n} days"))}">${[...items].sort((a, b) => a.date.localeCompare(b.date)).map((e) => `<li class="gb-${p}-evi" data-gb-date="${esc(e.date)}"><time class="gb-${p}-d" datetime="${esc(e.date)}"><span>${esc(fmt(e.date, { month: "short" }))}</span><b>${esc(fmt(e.date, { day: "numeric" }))}</b></time><div class="gb-${p}-evb"><p class="gb-${p}-evt">${e.url ? `<a href="${url(e.url)}">${esc(e.title)}</a>` : esc(e.title)}</p><p class="gb-${p}-evm">${[fmt(e.date, { weekday: "long" }), e.time].filter(Boolean).map(esc).join(" · ")}<span class="gb-${p}-evr" data-gb-rel></span></p>${e.place ? `<p class="gb-${p}-evp">${esc(e.place)}</p>` : ""}</div>${addEventLink(e, addLabel, `gb-${p}-add`, { iconOnly: true, name: `${addLabel}: ${e.title}` })}</li>`).join("")}</ul><p class="gb-ev-empty gb-${p}-none" hidden>${esc(ctx.t("No upcoming events"))}</p>`;
const eventsCss = (p: string) => `${ADD_EVENT_CSS}.gb-${p}-ev .gb-btn.gb-${p}-add{position:relative;z-index:1;flex:none;box-sizing:border-box;margin:0;padding:0;inline-size:2.75rem;block-size:2.75rem;min-inline-size:0;border-radius:50%}/* above the row-wide title link */.gb-${p}-ev{list-style:none;margin:0;padding:0}.gb-${p}-evi{position:relative;display:flex;gap:.9rem;align-items:center;padding-block:.8rem}.gb-${p}-evi:first-child{padding-block-start:0}.gb-${p}-evi:last-child{padding-block-end:0}.gb-${p}-evi:not([hidden])~.gb-${p}-evi:not([hidden]){border-block-start:1px solid var(--gb-line)}.gb-${p}-evi[hidden]{display:none}
.gb-${p}-d{flex:none;display:flex;flex-direction:column;align-items:stretch;text-align:center;inline-size:3.5rem;overflow:hidden;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line);line-height:1}.gb-${p}-d span{padding-block:.2rem;font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.08em;background:var(--gb-brand);color:var(--gb-on-brand)}.gb-${p}-d b{padding-block:.3rem .35rem;font-family:var(--gb-font-h);font-size:1.45rem;color:var(--gb-text)}.gb-${p}-evi[data-gb-next] .gb-${p}-d{border-color:var(--gb-brand);box-shadow:0 0 0 1px var(--gb-brand)}
.gb-${p}-evb{flex:1;min-width:0}.gb-${p}-evt{margin:0;font-weight:700;line-height:1.3;overflow-wrap:anywhere}.gb-${p}-evt a{color:var(--gb-text);text-decoration:none}.gb-${p}-evt a::after{content:"";position:absolute;inset:0}.gb-${p}-evi:hover .gb-${p}-evt a,.gb-${p}-evt a:hover{color:var(--gb-link);text-decoration:underline}.gb-${p}-evt a:focus-visible{outline:2px solid var(--gb-link);outline-offset:2px;border-radius:2px}
.gb-${p}-evm,.gb-${p}-evp{margin:.15rem 0 0;font-size:.85rem;color:var(--gb-muted)}.gb-${p}-evp::before{content:"\\2022";margin-inline-end:.4rem;opacity:.6}.gb-${p}-evr{margin-inline-start:.5rem;padding:.05rem .5rem;display:inline-block;white-space:nowrap;border-radius:999px;font-size:.72rem;font-weight:700;background:color-mix(in srgb,var(--gb-brand) 14%,transparent);color:var(--gb-link)}.gb-${p}-evr:empty{display:none}
.gb-${p}-none.gb-ev-empty{margin:0;padding:.4rem 0;color:var(--gb-muted)}.gb-${p}-none.gb-ev-empty[hidden]{display:none}`;
const picksHtml = (p: string, items: any[]) => `<ol class="gb-${p}-pk">${items.map((x, i) => `<li class="gb-${p}-pki"><span class="gb-${p}-n" aria-hidden="true">${i + 1}</span><div class="gb-${p}-pkb"><p class="gb-${p}-pkk">${esc(x.kind)}</p><p class="gb-${p}-pkt">${x.url ? `<a href="${url(x.url)}">${esc(x.title)}</a>` : esc(x.title)}</p>${x.by ? `<p class="gb-${p}-pkw">${esc(x.by)}</p>` : ""}${x.note ? `<p class="gb-${p}-pkn">${esc(x.note)}</p>` : ""}</div></li>`).join("")}</ol>`;
const picksCss = (p: string) => `.gb-${p}-fromghost:has(.gb-rec-i) .gb-${p}-typed{display:none}.gb-${p}-recs>.gb-rec{margin-block-start:1rem}.gb-${p}-recs>.gb-rec:first-child{margin-block-start:0}.gb-${p}-pk{list-style:none;margin:0;padding:0;display:grid;gap:1rem}.gb-${p}-pki{display:flex;gap:.8rem;align-items:flex-start}.gb-${p}-n{flex:none;min-inline-size:1.8rem;font-family:var(--gb-font-h);font-size:1.9rem;font-weight:900;line-height:1;color:transparent;-webkit-text-stroke:1.5px var(--gb-muted)}
.gb-${p}-pkb{min-width:0}.gb-${p}-pkk{margin:0;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-${p}-pkt{margin:.1rem 0 0;font-weight:700;line-height:1.3;overflow-wrap:anywhere}.gb-${p}-pkt a{color:var(--gb-text);text-decoration:none}.gb-${p}-pkt a:hover{color:var(--gb-link);text-decoration:underline}.gb-${p}-pkw{margin:0;font-size:.85rem;color:var(--gb-muted)}.gb-${p}-pkn{margin:.25rem 0 0;font-size:.9rem;font-style:italic}`;
/** The reading list: typed picks, Ghost's live recommendations (the {{recommendations}} helper), or both. */
const picksBlock = (p: string, s: any) => {
  const typed = s.picks.length ? picksHtml(p, s.picks.slice(0, s.pickCount)) : ""; const n = s.picks.length ? Math.min(s.picks.length, s.pickCount) : 0;
  if (s.picksSource === "manual") return typed;
  const ghost = `{{#match @site.recommendations_enabled}}{{recommendations limit="${s.pickCount}"}}{{/match}}`;
  if (s.picksSource === "both") return `<div class="gb-${p}-recs" style="--gb-rec-start:${n}">${typed}${ghost}</div>`;
  return `<div class="gb-${p}-recs gb-${p}-fromghost">${ghost}<div class="gb-${p}-typed">${typed}</div></div>`;
};
const ctaHtml = (p: string, c: { title: string; text: string; perks?: string; label: string; url: string; note?: string }) => `<div class="gb-${p}-cta"><h3 class="gb-${p}-ct">${esc(c.title)}</h3>${c.text ? `<p class="gb-${p}-cx">${esc(c.text)}</p>` : ""}${c.perks && lines(c.perks).length ? `<ul class="gb-${p}-perks">${lines(c.perks).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${c.label ? `<a class="gb-${p}-btn" href="${url(c.url)}"${portal(c.url)}>${esc(c.label)}</a>` : ""}${c.note ? `<p class="gb-${p}-note">${esc(c.note)}</p>` : ""}</div>`;
const ctaCss = (p: string) => `.gb-${p}-cta{padding:1.4rem;border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-brand);color:var(--gb-on-brand)}.gb-${p}-ct{margin:0 0 .4rem;font-family:var(--gb-font-h);font-size:1.4rem;line-height:1.2;color:inherit}.gb-${p}-cx{margin:0 0 .8rem;color:inherit;opacity:.92}
.gb-${p}-perks{list-style:none;margin:0 0 1rem;padding:0;display:grid;gap:.35rem}.gb-${p}-perks li{display:flex;gap:.5rem;align-items:flex-start}.gb-${p}-perks li::before{content:"\\2713";flex:none;font-weight:900}
.gb-${p}-btn{display:flex;align-items:center;justify-content:center;min-block-size:2.75rem;padding-inline:1.2rem;border-radius:999px;background:var(--gb-on-brand);color:var(--gb-brand);font-weight:700;text-decoration:none}.gb-${p}-btn:hover{filter:brightness(.95)}.gb-${p}-btn:focus-visible{outline:3px solid var(--gb-on-brand);outline-offset:3px}.gb-${p}-note{margin:.6rem 0 0;font-size:.8rem;text-align:center;color:inherit;opacity:.85}`;
const widgetTitle = (p: string, t: string, ctx: any, field?: string) => (t ? `<h3 class="gb-${p}-wt"${field ? F(ctx, field) : ""}>${esc(t)}</h3>` : "");
const widgetCss = (p: string) => `.gb-${p}-wt{margin:0 0 .9rem;font-family:var(--gb-font-h);font-size:1.15rem;line-height:1.2}.gb-${p}-card{padding:1.2rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface)}.gb-${p}-more{display:inline-block;margin-block-start:1rem;font-weight:700;color:var(--gb-link)}`;

// ---- 1. Posts + what's on ----
const EvSchema = Common.extend({
  ...SecHead, title: z.string().default("Latest from the blog"), titleLevel: lvl.default(2), headAlign: HeadAlign, ...FEED,
  eventsTitle: z.string().max(60).default("What's on"), events: EVENTS.default(DEF_EVENTS), ...EVENT_OPTS, addLabel: ADD_EVENT_LABEL, moreLabel: z.string().max(40).default("All events"), moreUrl: z.string().default(""),
  ctaTitle: z.string().max(80).default("Never miss a post"), ctaText: z.string().max(200).default("One short email when something new goes up."), ctaLabel: z.string().max(40).default("Subscribe"), ctaUrl: z.string().default("#/portal/signup"),
});
export const feedEventsAside: SectionDef<typeof EvSchema> = {
  type: "feed-events-aside", label: "Posts + events sidebar", category: "Blog", pages: ["*"], schema: EvSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-pe-item">${thumb("gb-pe-thumb")}<div class="gb-pe-body">{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-pe-tag">{{name}}</span>{{/match}}{{/primary_tag}}<h3 class="gb-pe-t"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-pe-ex">{{excerpt words="24"}}</p>{{/if}}` : ""}${meta(s, ctx)}</div></li>`;
    const feed = get(s.limit, s, `<ul class="gb-pe-list">{{#foreach posts}}${li}{{/foreach}}</ul>`);
    const aside = `<div class="gb-pe-card">${widgetTitle("pe", s.eventsTitle, ctx)}${s.events.length ? eventsHtml("pe", s.events, s.eventCount, ctx, s.addLabel) : ""}${s.moreLabel && s.moreUrl ? `<a class="gb-pe-more" href="${url(s.moreUrl)}">${esc(s.moreLabel)}</a>` : ""}</div>${s.ctaLabel ? `<div class="gb-pe-ctawrap">${ctaHtml("pe", { title: s.ctaTitle, text: s.ctaText, label: s.ctaLabel, url: s.ctaUrl })}</div>` : ""}`;
    return wrap("feed-events-aside", s, ctx, frame("pe", s, ctx, feed, aside), id);
  },
  css: `${frameCss("pe")}${widgetCss("pe")}${eventsCss("pe")}${ctaCss("pe")}
.gb-pe-list{list-style:none;margin:0;padding:0}.gb-pe-item{display:flex;gap:1.1rem;align-items:flex-start;padding-block:1.1rem;border-block-end:1px solid var(--gb-line)}.gb-pe-item:first-child{padding-block-start:0}.gb-pe-thumb{flex:none;inline-size:7.5rem;aspect-ratio:1;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface)}.gb-pe-thumb img{display:block;inline-size:100%;block-size:100%;object-fit:cover}
.gb-pe-body{flex:1;min-width:0}.gb-pe-tag{display:block;margin-block-end:.2rem;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-pe-t{margin:0;font-family:var(--gb-font-h);font-size:1.3rem;line-height:1.25;overflow-wrap:anywhere}.gb-pe-t a{color:var(--gb-text);text-decoration:none}.gb-pe-t a:hover{color:var(--gb-link)}.gb-pe-ex{margin:.4rem 0 0;color:var(--gb-muted)}.gb-pe-body .gb-meta{margin:.5rem 0 0}
.gb-pe-ctawrap{margin-block-start:1.1rem}@media(max-width:520px){.gb-pe-thumb{inline-size:5.5rem}}`,
};

// ---- 2. Posts (one big, the rest compact) + recommendations ----
const PkSchema = Common.extend({
  ...SecHead, title: z.string().default("Fresh reads"), titleLevel: lvl.default(2), headAlign: HeadAlign, ...FEED,
  picksTitle: z.string().max(60).default("We recommend"), picks: PICKS.default(DEF_PICKS), ...PICK_OPTS, suggestLabel: z.string().max(60).default("Suggest something"), suggestUrl: z.string().default(""),
});
export const feedPicksAside: SectionDef<typeof PkSchema> = {
  type: "feed-picks-aside", label: "Posts + recommendations sidebar", category: "Blog", pages: ["*"], schema: PkSchema,
  render(s, ctx, id) {
    const lead = `{{#if @first}}<article class="gb-pk-lead">{{#if feature_image}}<a class="gb-pk-img" href="{{url}}" tabindex="-1" aria-hidden="true"><img ${responsiveSrc("feature_image", "(min-width:860px) 40rem, 100vw", "l")} ${alt} width="1000" height="560" loading="lazy"></a>{{/if}}{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-pk-tag">{{name}}</span>{{/match}}{{/primary_tag}}<h3 class="gb-pk-lt"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-pk-ex">{{excerpt words="34"}}</p>{{/if}}` : ""}${meta(s, ctx)}</article>{{/if}}`;
    const rest = `{{#if @first}}{{else}}<li class="gb-pk-item"><a class="gb-pk-it" href="{{url}}">{{title}}</a>${meta(s, ctx)}</li>{{/if}}`;
    const feed = get(s.limit, s, `{{#foreach posts}}${lead}{{/foreach}}<ul class="gb-pk-list">{{#foreach posts}}${rest}{{/foreach}}</ul>`);
    const aside = `<div class="gb-pk-card">${widgetTitle("pk", s.picksTitle, ctx)}${picksBlock("pk", s)}${s.suggestLabel && s.suggestUrl ? `<a class="gb-pk-more" href="${url(s.suggestUrl)}">${esc(s.suggestLabel)}</a>` : ""}</div>`;
    return wrap("feed-picks-aside", s, ctx, frame("pk", s, ctx, feed, aside), id);
  },
  css: `${frameCss("pk")}${widgetCss("pk")}${picksCss("pk")}
.gb-pk-lead{margin-block-end:1.4rem}.gb-pk-img{display:block;aspect-ratio:16/9;border-radius:calc(var(--gb-radius)*1.5);overflow:hidden;background:var(--gb-surface);margin-block-end:.9rem}.gb-pk-img img{display:block;inline-size:100%;block-size:100%;object-fit:cover}.gb-pk-tag{display:block;margin-block-end:.25rem;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}
.gb-pk-lt{margin:0;font-family:var(--gb-font-h);font-size:clamp(1.6rem,3.5vw,2.3rem);line-height:1.15;letter-spacing:-.01em;overflow-wrap:anywhere}.gb-pk-lt a{color:var(--gb-text);text-decoration:none}.gb-pk-lt a:hover{color:var(--gb-link)}.gb-pk-ex{margin:.6rem 0 0;color:var(--gb-muted);font-size:1.05rem}.gb-pk-lead .gb-meta{margin:.6rem 0 0}
.gb-pk-list{list-style:none;margin:0;padding:0;border-block-start:2px solid var(--gb-text)}.gb-pk-item{padding-block:.85rem;border-block-end:1px solid var(--gb-line)}.gb-pk-it{font-weight:700;font-size:1.1rem;line-height:1.3;color:var(--gb-text);text-decoration:none;overflow-wrap:anywhere}.gb-pk-it:hover{color:var(--gb-link)}.gb-pk-item .gb-meta{margin:.2rem 0 0}
.gb-pk-card{padding:1.3rem;border:2px solid var(--gb-text);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-bg);box-shadow:6px 6px 0 var(--gb-brand)}.gb-pk-card .gb-pk-pki:first-child{padding:.8rem;margin-inline:-.4rem;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-pk-card .gb-pk-pki:first-child .gb-pk-n{color:var(--gb-brand);-webkit-text-stroke:0}.gb-pk-recs>.gb-rec:first-child .gb-rec-i:first-child .gb-rec-a{padding:.8rem;margin-inline:-.4rem;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-pk-recs>.gb-rec:first-child .gb-rec-i:first-child .gb-rec-a::before{color:var(--gb-brand);-webkit-text-stroke:0}`,
};

// ---- 3. Posts as a numbered ledger + a join card ----
const JnSchema = Common.extend({
  ...SecHead, title: z.string().default("The ledger"), titleLevel: lvl.default(2), headAlign: HeadAlign, ...FEED,
  ctaTitle: z.string().max(80).default("Join the list"), ctaText: z.string().max(240).default("Free, weekly, and easy to leave."), perks: z.string().max(400).default("A short Friday email\nMember-only posts\nNo ads, ever"),
  ctaLabel: z.string().max(40).default("Subscribe free"), ctaUrl: z.string().default("#/portal/signup"), ctaNote: z.string().max(100).default("Join readers like you."),
  waysTitle: z.string().max(60).default("Other ways to help"), ways: z.array(z.object({ label: z.string(), url: z.string().default("") })).max(6).default([{ label: "Volunteer", url: "" }, { label: "Donate", url: "" }, { label: "Tell a friend", url: "" }]),
});
export const feedJoinAside: SectionDef<typeof JnSchema> = {
  type: "feed-join-aside", label: "Posts + join card sidebar", category: "Blog", pages: ["*"], schema: JnSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-pj-item"><span class="gb-pj-no" aria-hidden="true">{{@number}}</span><div class="gb-pj-body"><h3 class="gb-pj-t"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-pj-ex">{{excerpt words="22"}}</p>{{/if}}` : ""}${meta(s, ctx)}</div></li>`;
    const feed = get(s.limit, s, `<ol class="gb-pj-list">{{#foreach posts}}${li}{{/foreach}}</ol>`);
    const ways = s.ways.filter((w: any) => w.label); const aside = `${ctaHtml("pj", { title: s.ctaTitle, text: s.ctaText, perks: s.perks, label: s.ctaLabel, url: s.ctaUrl, note: s.ctaNote })}${ways.length ? `<div class="gb-pj-ways">${widgetTitle("pj", s.waysTitle, ctx)}<ul class="gb-pj-wl">${ways.map((w: any) => `<li><a href="${url(w.url)}">${esc(w.label)}</a></li>`).join("")}</ul></div>` : ""}`;
    return wrap("feed-join-aside", s, ctx, frame("pj", s, ctx, feed, aside), id);
  },
  css: `${frameCss("pj")}${widgetCss("pj")}${ctaCss("pj")}
.gb-pj-list{list-style:none;margin:0;padding:0}.gb-pj-item{display:flex;gap:1.1rem;align-items:flex-start;padding-block:1.1rem;border-block-start:1px solid var(--gb-line)}.gb-pj-item:first-child{border-block-start:2px solid var(--gb-text)}.gb-pj-no{flex:none;min-inline-size:3.2rem;font-family:var(--gb-font-h);font-size:clamp(2.6rem,6vw,3.8rem);font-weight:900;line-height:.95;color:transparent;-webkit-text-stroke:2px var(--gb-muted)}
.gb-pj-body{flex:1;min-width:0}.gb-pj-t{margin:0;font-family:var(--gb-font-h);font-size:1.35rem;line-height:1.25;overflow-wrap:anywhere}.gb-pj-t a{color:var(--gb-text);text-decoration:none}.gb-pj-t a:hover{color:var(--gb-link)}.gb-pj-ex{margin:.35rem 0 0;color:var(--gb-muted)}.gb-pj-body .gb-meta{margin:.45rem 0 0}
.gb-pj-ways{margin-block-start:1.25rem;padding:1.1rem 1.2rem;border:1px dashed var(--gb-line);border-radius:calc(var(--gb-radius)*1.5)}.gb-pj-wl{list-style:none;margin:0;padding:0;display:grid}.gb-pj-wl a{display:flex;justify-content:space-between;align-items:center;min-block-size:2.75rem;font-weight:700;color:var(--gb-link);text-decoration:none;border-block-end:1px solid var(--gb-line)}.gb-pj-wl li:last-child a{border-block-end:0}.gb-pj-wl a::after{content:"\\2192";transition:transform .15s}.gb-pj-wl a:hover::after{transform:translateX(3px)}
@media(prefers-reduced-motion:reduce){.gb-pj-wl a::after{transition:none}.gb-pj-wl a:hover::after{transform:none}}`,
};

// ---- 4. Posts as clippings + a cork notice board ----
const NoteSchema = z.object({ kind: z.enum(["event", "news", "action"]).default("news"), label: z.string().max(24).default("Notice"), when: z.string().max(40).default(""), title: z.string(), text: z.string().max(240).default(""), linkLabel: z.string().max(40).default(""), url: z.string().default("") });
const NbSchema = Common.extend({
  ...SecHead, title: z.string().default("From the newsroom"), titleLevel: lvl.default(2), headAlign: HeadAlign, ...FEED,
  boardTitle: z.string().max(60).default("Notice board"),
  notes: z.array(NoteSchema).max(8).default([{ kind: "event", label: "Event", when: "Sat 6 Dec", title: "Winter market", text: "Stalls, music and hot cider on the square.", linkLabel: "Details", url: "" }, { kind: "news", label: "News", when: "", title: "New opening hours", text: "We are open an hour later on weekdays.", linkLabel: "", url: "" }, { kind: "action", label: "Join in", when: "", title: "Help wanted", text: "Two hours a month makes a real difference.", linkLabel: "Sign up", url: "" }]),
});
export const feedNoticeboardAside: SectionDef<typeof NbSchema> = {
  type: "feed-noticeboard-aside", label: "Posts + notice board sidebar", category: "Blog", pages: ["*"], schema: NbSchema,
  render(s, ctx, id) {
    const li = `<li class="gb-fnb-item"><time class="gb-fnb-date" datetime="{{date format="YYYY-MM-DD"}}"><b>{{date format="D"}}</b><span>{{date format="MMM"}}</span></time><div class="gb-fnb-body">{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-fnb-tag">{{name}}</span>{{/match}}{{/primary_tag}}<h3 class="gb-fnb-t"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-fnb-ex">{{excerpt words="26"}}</p>{{/if}}` : ""}${s.showAuthor ? `<p class="gb-meta">{{#primary_author}}${esc(ctx.t("By"))} {{name}}{{/primary_author}}</p>` : ""}</div></li>`;
    const feed = get(s.limit, s, `<ul class="gb-fnb-list">{{#foreach posts}}${li}{{/foreach}}</ul>`);
    const notes = s.notes.map((n: any) => `<li class="gb-fnb-note gb-fnb-k-${n.kind}"><span class="gb-fnb-pin" aria-hidden="true"></span><p class="gb-fnb-kind">${esc(n.label)}${n.when ? ` · ${esc(n.when)}` : ""}</p><h3 class="gb-fnb-nt">${esc(n.title)}</h3>${n.text ? `<p class="gb-fnb-nx">${esc(n.text)}</p>` : ""}${n.linkLabel ? `<a class="gb-fnb-go" href="${url(n.url)}">${esc(n.linkLabel)}</a>` : ""}</li>`).join("");
    const aside = `<div class="gb-fnb-cork">${widgetTitle("fnb", s.boardTitle, ctx)}<ul class="gb-fnb-board">${notes}</ul></div>`;
    return wrap("feed-noticeboard-aside", s, ctx, frame("fnb", s, ctx, feed, aside), id);
  },
  css: `${frameCss("fnb")}
.gb-fnb-list{list-style:none;margin:0;padding:0}.gb-fnb-item{display:flex;gap:1.1rem;padding-block:1.1rem;border-block-end:1px solid var(--gb-line)}.gb-fnb-item:first-child{padding-block-start:0}.gb-fnb-date{flex:none;inline-size:3.2rem;display:flex;flex-direction:column;align-items:center;padding-inline-end:1rem;border-inline-end:2px solid var(--gb-text);line-height:1}.gb-fnb-date b{font-family:var(--gb-font-h);font-size:2rem;font-weight:900}.gb-fnb-date span{margin-block-start:.2rem;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--gb-muted)}
.gb-fnb-body{flex:1;min-width:0}.gb-fnb-tag{display:block;margin-block-end:.15rem;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-fnb-t{margin:0;font-family:var(--gb-font-h);font-size:1.3rem;line-height:1.25;overflow-wrap:anywhere}.gb-fnb-t a{color:var(--gb-text);text-decoration:none}.gb-fnb-t a:hover{color:var(--gb-link);text-decoration:underline}.gb-fnb-ex{margin:.35rem 0 0;color:var(--gb-muted)}.gb-fnb-body .gb-meta{margin:.4rem 0 0}
.gb-fnb-cork{padding:1.1rem;border-radius:calc(var(--gb-radius)*1.5);border:6px solid color-mix(in srgb,var(--gb-warn) 45%,var(--gb-text));background:color-mix(in srgb,var(--gb-warn) 28%,var(--gb-surface));background-image:radial-gradient(color-mix(in srgb,var(--gb-warn) 40%,transparent) 1.5px,transparent 1.5px);background-size:14px 14px}.gb-fnb-wt{margin:0 0 1rem;font-family:var(--gb-font-h);font-size:1.15rem;color:var(--gb-text)}
.gb-fnb-board{list-style:none;margin:0;padding:0;display:grid;gap:1.1rem}.gb-fnb-note{position:relative;padding:1.25rem 1rem 1rem;background:var(--gb-bg);color:var(--gb-text);border-radius:3px;box-shadow:0 2px 0 rgba(0,0,0,.12),0 6px 14px rgba(0,0,0,.14);border-block-start:5px solid var(--gb-muted);transform:rotate(-1.2deg);transition:transform .2s}.gb-fnb-note:nth-child(even){transform:rotate(1.1deg)}.gb-fnb-note:hover,.gb-fnb-note:focus-within{transform:rotate(0)}
.gb-fnb-k-event{border-block-start-color:var(--gb-info)}.gb-fnb-k-news{border-block-start-color:var(--gb-warn)}.gb-fnb-k-action{border-block-start-color:var(--gb-brand)}.gb-fnb-pin{position:absolute;inset-block-start:-.7rem;inset-inline-start:50%;inline-size:.9rem;block-size:.9rem;margin-inline-start:-.45rem;border-radius:50%;background:var(--gb-bad);box-shadow:0 2px 3px rgba(0,0,0,.35)}
.gb-fnb-kind{margin:0 0 .25rem;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-fnb-nt{margin:0;font-size:1.1rem;line-height:1.25;color:var(--gb-text)}.gb-fnb-nx{margin:.35rem 0 0;font-size:.92rem}.gb-fnb-go{display:inline-block;margin-block-start:.5rem;font-weight:700;color:var(--gb-link)}
@media(prefers-reduced-motion:reduce){.gb-fnb-note{transition:none}}`,
};

// ---- 5. Posts as cards + a sidebar with tabs (events / reading / join), no script needed ----
const TbSchema = Common.extend({
  ...SecHead, title: z.string().default("Read, then join in"), titleLevel: lvl.default(2), headAlign: HeadAlign, ...FEED,
  tabEvents: z.string().max(24).default("Events"), events: EVENTS.default(DEF_EVENTS), ...EVENT_OPTS, addLabel: ADD_EVENT_LABEL, tabPicks: z.string().max(24).default("Reading list"), picks: PICKS.default(DEF_PICKS), ...PICK_OPTS,
  tabJoin: z.string().max(24).default("Join"), ctaTitle: z.string().max(80).default("Get involved"), ctaText: z.string().max(240).default("Tell us you are in and we will do the rest."), ctaLabel: z.string().max(40).default("Count me in"), ctaUrl: z.string().default("#/portal/signup"),
});
export const feedTabsAside: SectionDef<typeof TbSchema> = {
  type: "feed-tabs-aside", label: "Posts + tabbed sidebar", category: "Blog", pages: ["*"], schema: TbSchema,
  render(s, ctx, id) {
    const card = `<li class="gb-ftb-card"><a class="gb-ftb-img" href="{{url}}" tabindex="-1" aria-hidden="true">{{#if feature_image}}<img ${responsiveSrc("feature_image", "(min-width:860px) 16rem, 90vw", "m")} ${alt} width="600" height="375" loading="lazy">{{/if}}</a><div class="gb-ftb-body">{{#primary_tag}}{{#match visibility "internal"}}{{else}}<span class="gb-ftb-tag">{{name}}</span>{{/match}}{{/primary_tag}}<h3 class="gb-ftb-t"><a href="{{url}}">{{title}}</a></h3>${s.showExcerpt ? `{{#if excerpt}}<p class="gb-ftb-ex">{{excerpt words="18"}}</p>{{/if}}` : ""}${meta(s, ctx)}</div></li>`;
    const feed = get(s.limit, s, `<ul class="gb-ftb-grid">{{#foreach posts}}${card}{{/foreach}}</ul>`);
    const n = `gb-ftb-${String(id ?? "x").replace(/[^\w-]/g, "")}`; const tabs = ([[s.tabEvents, s.events.length ? eventsHtml("ftb", s.events, s.eventCount, ctx, s.addLabel) : ""], [s.tabPicks, picksBlock("ftb", s)], [s.tabJoin, ctaHtml("ftb", { title: s.ctaTitle, text: s.ctaText, label: s.ctaLabel, url: s.ctaUrl })]] as [string, string][]).filter((t) => t[0]);
    const aside = `<div class="gb-ftb-tabs">${tabs.map((_, i) => `<input class="gb-ftb-r gb-ftb-r${i + 1}" type="radio" name="${n}" id="${n}-${i + 1}"${i === 0 ? " checked" : ""}>`).join("")}<div class="gb-ftb-bar">${tabs.map((t, i) => `<label for="${n}-${i + 1}">${esc(t[0])}</label>`).join("")}</div>${tabs.map((t, i) => `<div class="gb-ftb-p gb-ftb-p${i + 1}">${t[1]}</div>`).join("")}</div>`;
    return wrap("feed-tabs-aside", s, ctx, frame("ftb", s, ctx, feed, aside), id);
  },
  css: `${frameCss("ftb")}${eventsCss("ftb")}${picksCss("ftb")}${ctaCss("ftb")}
.gb-ftb-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:1.4rem}.gb-ftb-card{display:flex;flex-direction:column;min-width:0}.gb-ftb-img{display:block;aspect-ratio:8/5;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface);margin-block-end:.7rem}.gb-ftb-img img{display:block;inline-size:100%;block-size:100%;object-fit:cover}
.gb-ftb-tag{display:block;margin-block-end:.15rem;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--gb-muted)}.gb-ftb-t{margin:0;font-family:var(--gb-font-h);font-size:1.2rem;line-height:1.25;overflow-wrap:anywhere}.gb-ftb-t a{color:var(--gb-text);text-decoration:none}.gb-ftb-t a:hover{color:var(--gb-link)}.gb-ftb-ex{margin:.3rem 0 0;font-size:.95rem;color:var(--gb-muted)}.gb-ftb-body .gb-meta{margin:.4rem 0 0}
.gb-ftb-tabs{border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);overflow:hidden}.gb-ftb-r{position:absolute;inline-size:1px;block-size:1px;opacity:0;pointer-events:none}.gb-ftb-bar{display:flex;border-block-end:1px solid var(--gb-line);background:var(--gb-bg)}.gb-ftb-bar label{flex:1;display:flex;align-items:center;justify-content:center;min-block-size:2.9rem;padding-inline:.5rem;text-align:center;font-size:.9rem;font-weight:700;color:var(--gb-muted);cursor:pointer;border-block-end:3px solid transparent;margin-block-end:-1px}.gb-ftb-bar label:hover{color:var(--gb-text)}
.gb-ftb-p{display:none;padding:1.15rem}.gb-ftb-r1:checked~.gb-ftb-p1,.gb-ftb-r2:checked~.gb-ftb-p2,.gb-ftb-r3:checked~.gb-ftb-p3{display:block}
.gb-ftb-r1:checked~.gb-ftb-bar label:nth-child(1),.gb-ftb-r2:checked~.gb-ftb-bar label:nth-child(2),.gb-ftb-r3:checked~.gb-ftb-bar label:nth-child(3){color:var(--gb-link);border-block-end-color:var(--gb-brand)}
.gb-ftb-r1:focus-visible~.gb-ftb-bar label:nth-child(1),.gb-ftb-r2:focus-visible~.gb-ftb-bar label:nth-child(2),.gb-ftb-r3:focus-visible~.gb-ftb-bar label:nth-child(3){outline:2px solid var(--gb-link);outline-offset:-4px}`,
};

export const POST_ASIDE_SECTIONS: SectionDef<any>[] = [feedEventsAside, feedPicksAside, feedJoinAside, feedNoticeboardAside, feedTabsAside];
