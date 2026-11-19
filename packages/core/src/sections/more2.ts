import { z } from "zod";
import { Common, HeroCommon, type SectionDef } from "./types.ts";
import { wrap, F, button, btnParts, IconField, IconPosField, embedFrame } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, alignOf, HeadAlign } from "./kit.ts";
import { embedSrc } from "./more.ts";

const Align = z.enum(["theme", "start", "center"]).default("theme").describe("Where the text sits. theme: as set in Design → Title alignment.");

// ---- Press mentions ----
const PressSchema = Common.extend({
  title: z.string().default("As featured in"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ outlet: z.string().max(60), quote: z.string().max(240).default(""), url: z.string().default("") })).min(1).max(8)
    .default([{ outlet: "The Weekly", quote: "A calm corner of the internet.", url: "" }, { outlet: "Indie Press", quote: "Smart, kind and consistently useful.", url: "" }, { outlet: "Reader's Digest", quote: "Our favourite newsletter.", url: "" }]),
});
export const pressMentions: SectionDef<typeof PressSchema> = {
  type: "press-mentions", label: "Press mentions", category: "Content", pages: ["*"], schema: PressSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => `<li class="gb-pr"><b class="gb-pr-outlet">${i.url ? `<a href="${url(i.url)}" rel="noopener">${esc(i.outlet)}</a>` : esc(i.outlet)}</b>${i.quote ? `<blockquote class="gb-pr-q">${esc(i.quote)}</blockquote>` : ""}</li>`).join("");
    return wrap("press-mentions", s, ctx, `${head(s, ctx)}<ul class="gb-prs">${li}</ul>`, id);
  },
  css: `.gb-prs{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-pr{text-align:center}.gb-pr-outlet{display:block;font-family:var(--gb-font-h);font-size:1.3rem}.gb-pr-outlet a{color:var(--gb-text);text-decoration:none}.gb-pr-outlet a:hover{color:var(--gb-link)}.gb-pr-q{margin:.5rem 0 0;color:var(--gb-muted);font-style:italic}`,
};

// ---- Values ----
const ValuesSchema = Common.extend({
  title: z.string().default("What we believe"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ title: z.string(), text: z.string().max(300).default("") })).min(2).max(8)
    .default([{ title: "Be useful", text: "Every piece should help someone do something." }, { title: "Be kind", text: "Disagree without being disagreeable." }, { title: "Keep it small", text: "Slow growth beats burnout." }, { title: "Share the credit", text: "Name the people who made it." }]),
});
export const values: SectionDef<typeof ValuesSchema> = {
  type: "values", label: "Values", category: "Content", pages: ["*"], schema: ValuesSchema,
  render(s, ctx, id) {
    return wrap("values", s, ctx, `${head(s, ctx)}<ol class="gb-vls">${s.items.map((i) => `<li class="gb-vl"><h3 class="gb-vl-title">${esc(i.title)}</h3>${i.text ? `<p class="gb-muted">${esc(i.text)}</p>` : ""}</li>`).join("")}</ol>`, id);
  },
  css: `.gb-vls{counter-reset:vl;list-style:none;margin:0;padding:0;display:grid;gap:2rem 3rem;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr))}.gb-vl{counter-increment:vl}.gb-vl::before{content:counter(vl,decimal-leading-zero);display:block;font-family:var(--gb-font-h);font-size:2.5rem;color:var(--gb-link);line-height:1}.gb-vl-title{margin:.4rem 0;font-size:1.3rem}.gb-vl p{margin:0}`,
};

// ---- Job list ----
const JobsSchema = Common.extend({
  title: z.string().default("Open positions"), titleLevel: lvl.default(2), headAlign: HeadAlign, applyLabel: z.string().default("Apply"), emptyText: z.string().default(""),
  items: z.array(z.object({ title: z.string(), team: z.string().max(40).default(""), location: z.string().max(60).default(""), type: z.string().max(30).default(""), url: z.string().default("") })).max(30)
    .default([{ title: "Community manager", team: "Community", location: "Remote", type: "Part-time", url: "" }, { title: "Staff writer", team: "Editorial", location: "London", type: "Full-time", url: "" }]),
});
export const jobList: SectionDef<typeof JobsSchema> = {
  type: "job-list", label: "Job list", category: "Community", pages: ["*"], schema: JobsSchema,
  render(s, ctx, id) {
    const li = s.items.map((j) => `<li class="gb-job"><div class="gb-job-body"><h3 class="gb-job-title">${esc(j.title)}</h3><p class="gb-meta">${[j.team, j.location, j.type].filter(Boolean).map(esc).join(" · ")}</p></div>${j.url ? `<a class="gb-btn gb-btn-ghost" href="${url(j.url)}">${esc(s.applyLabel)}</a>` : ""}</li>`).join("");
    return wrap("job-list", s, ctx, `${head(s, ctx)}${li ? `<ul class="gb-jobs">${li}</ul>` : `<p class="gb-muted gb-align-${alignOf(s.headAlign, ctx)}">${esc(s.emptyText)}</p>`}`, id);
  },
  css: `.gb-jobs{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:.75rem}.gb-job{display:flex;gap:1rem;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-job-body{min-width:0}.gb-job-title{margin:0 0 .15rem;font-size:1.1rem}.gb-job p{margin:0}`,
};

// ---- Hero: newsletter sign-up ----
const HeroNewsSchema = HeroCommon.extend({
  eyebrow: z.string().default(""), title: z.string().default("Good writing, every Friday"), titleLevel: lvl.default(1), subtitle: z.string().default("One thoughtful email a week. No ads, no noise."), note: z.string().default("Join 12,000 readers"),
  placeholder: z.string().default("you@example.com"), buttonLabel: z.string().default("Subscribe"), buttonIcon: IconField, buttonIconPos: IconPosField, success: z.string().default("Check your inbox to confirm."), label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("hero-newsletter"), align: Align,
});
export const heroNewsletter: SectionDef<typeof HeroNewsSchema> = {
  type: "hero-newsletter", label: "Hero · newsletter", category: "Hero", pages: ["home", "posts", "page"], schema: HeroNewsSchema,
  render(s, ctx, id) {
    const p = btnParts(s.buttonLabel, s.buttonIcon, s.buttonIconPos); const k = esc(id ?? "x");
    const form = `<form class="gb-form gb-hn-form" data-members-form="subscribe"${s.label ? ` data-members-label="${esc(s.label)}"` : ""}><label class="gb-sr" for="gb-hn-${k}">Email</label><input id="gb-hn-${k}" data-members-email type="email" required placeholder="${esc(s.placeholder)}" autocomplete="email"><button class="gb-btn${p.cls}" type="submit"><span class="gb-idle">${p.inner}</span><span class="gb-busy">…</span></button><p class="gb-ok">${esc(s.success)}</p><p class="gb-err" data-members-error></p></form>`;
    return wrap("hero-newsletter", { ...s, paddingTop: s.paddingTop ?? 72, paddingBottom: s.paddingBottom ?? 72 }, ctx, `<div class="gb-hn gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}${form}${s.note ? `<p class="gb-meta"${F(ctx, "note")}>${esc(s.note)}</p>` : ""}</div>`, id);
  },
  css: `.gb-hn{display:flex;flex-direction:column;gap:.5rem}.gb-hn.gb-align-center{align-items:center}.gb-hn.gb-align-start .gb-lead{margin-inline:0}.gb-hn-form{margin-inline:auto;width:100%}.gb-hn.gb-align-start .gb-hn-form{margin-inline:0}`,
};

// ---- Hero: with a row of numbers ----
const HeroStatsSchema = HeroCommon.extend({
  eyebrow: z.string().default(""), title: z.string().default("Built by readers, for readers"), titleLevel: lvl.default(1), subtitle: z.string().default("A small publication with a big community."), align: Align,
  primaryLabel: z.string().default("Join us"), primaryUrl: z.string().default("#/portal/signup"), primaryIcon: IconField, primaryIconPos: IconPosField,
  stats: z.array(z.object({ value: z.string().max(12), label: z.string().max(30) })).max(4).default([{ value: "12k", label: "Readers" }, { value: "240", label: "Essays" }, { value: "4.9", label: "Rating" }]),
});
export const heroStats: SectionDef<typeof HeroStatsSchema> = {
  type: "hero-stats", label: "Hero · with numbers", category: "Hero", pages: ["home", "posts", "page"], schema: HeroStatsSchema,
  render(s, ctx, id) {
    return wrap("hero-stats", s, ctx, `<div class="gb-hst gb-align-${alignOf(s.align, ctx)}">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}${s.primaryLabel ? `<div class="gb-btn-row">${button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos })}</div>` : ""}${s.stats.length ? `<ul class="gb-hst-stats">${s.stats.map((x) => `<li><b class="gb-hst-v">${esc(x.value)}</b><span class="gb-muted">${esc(x.label)}</span></li>`).join("")}</ul>` : ""}</div>`, id);
  },
  css: `.gb-hst{display:flex;flex-direction:column;gap:.75rem}.gb-hst.gb-align-start .gb-lead{margin-inline:0}.gb-hst-stats{list-style:none;margin:2rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:2.5rem}.gb-hst.gb-align-center .gb-hst-stats{justify-content:center}.gb-hst-stats li{display:flex;flex-direction:column}.gb-hst-v{font-family:var(--gb-font-h);font-size:2.2rem;line-height:1.1}`,
};

// ---- Hero: with a video ----
const HeroVideoSchema = HeroCommon.extend({
  eyebrow: z.string().default(""), title: z.string().default("See it in action"), titleLevel: lvl.default(1), subtitle: z.string().default("A two-minute tour."), videoUrl: z.string().default(""), caption: z.string().default("Video"),
  primaryLabel: z.string().default("Get started"), primaryUrl: z.string().default("#/portal/signup"), primaryIcon: IconField, primaryIconPos: IconPosField,
});
export const heroVideo: SectionDef<typeof HeroVideoSchema> = {
  type: "hero-video", label: "Hero · video", category: "Hero", pages: ["home", "posts", "page"], schema: HeroVideoSchema,
  render(s, ctx, id) {
    const src = embedSrc(s.videoUrl); const media = src ? `<div class="gb-hv-media">${embedFrame(ctx, { src, title: s.caption || s.title, allow: "fullscreen; picture-in-picture", fullscreen: true })}</div>` : `<div class="gb-hv-media gb-hv-ph" aria-hidden="true">▶</div>`;
    return wrap("hero-video", s, ctx, `<div class="gb-hv"><div class="gb-hv-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-hero-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.subtitle ? `<p class="gb-lead"${F(ctx, "subtitle")}>${esc(s.subtitle)}</p>` : ""}${s.primaryLabel ? `<div class="gb-btn-row">${button({ label: s.primaryLabel, url: s.primaryUrl, icon: s.primaryIcon, pos: s.primaryIconPos })}</div>` : ""}</div>${media}</div>`, id);
  },
  css: `.gb-hv{display:grid;grid-template-columns:1fr 1.1fr;gap:3rem;align-items:center}.gb-hv-copy{min-width:0}.gb-hv .gb-lead{margin-inline:0}.gb-hv-media{position:relative;aspect-ratio:16/9;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface)}.gb-hv-media iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.gb-hv-ph{display:grid;place-items:center;font-size:3rem;color:var(--gb-muted)}@media(max-width:720px){.gb-hv{grid-template-columns:1fr;gap:1.5rem}}`,
};

// ---- CTA bar ----
const CtaBarSchema = Common.extend({ text: z.string().default("Ready to join the conversation?"), buttonLabel: z.string().default("Join now"), buttonUrl: z.string().default("#/portal/signup"), buttonIcon: IconField, buttonIconPos: IconPosField });
export const ctaBar: SectionDef<typeof CtaBarSchema> = {
  type: "cta-bar", label: "CTA bar", category: "Conversion", pages: ["*"], schema: CtaBarSchema,
  render(s, ctx, id) {
    return wrap("cta-bar", s, ctx, `<div class="gb-cb"><p class="gb-cb-text"${F(ctx, "text")}>${esc(s.text)}</p>${s.buttonLabel ? button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos, extra: 'data-portal="signup"' }) : ""}</div>`, id);
  },
  css: `.gb-cb{display:flex;gap:1.5rem;align-items:center;justify-content:space-between;padding:1.25rem 1.75rem;border-radius:var(--gb-radius);background:var(--gb-surface);border:1px solid var(--gb-line)}.gb-cb-text{margin:0;font-family:var(--gb-font-h);font-size:1.3rem}@media(max-width:720px){.gb-cb{flex-direction:column;align-items:flex-start}}`,
};

// ---- CTA with image ----
const CtaImgSchema = Common.extend({
  title: z.string().default("Come to our next gathering"), titleLevel: lvl.default(2), text: z.string().default("Meet the people behind the words over coffee and cake."), image: z.string().default(""), imageSide: z.enum(["left", "right"]).default("right"),
  buttonLabel: z.string().default("See dates"), buttonUrl: z.string().default(""), buttonIcon: IconField, buttonIconPos: IconPosField,
});
export const ctaImage: SectionDef<typeof CtaImgSchema> = {
  type: "cta-image", label: "CTA with image", category: "Conversion", pages: ["*"], schema: CtaImgSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.image); const img = s.image ? `<img class="gb-ci-img" src="${ctx.img(s.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : `<div class="gb-ci-img gb-ci-ph" aria-hidden="true"></div>`;
    return wrap("cta-image", s, ctx, `<div class="gb-cim gb-cim-${s.imageSide}"><div class="gb-cim-copy"><h${s.titleLevel} class="gb-cim-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${s.buttonLabel ? `<p>${button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos })}</p>` : ""}</div>${img}</div>`, id);
  },
  css: `.gb-cim-right{align-items:stretch}.gb-cim{display:grid;grid-template-columns:1fr 1fr;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface)}.gb-cim-left .gb-ci-img{order:-1}.gb-cim-copy{padding:2.5rem;display:flex;flex-direction:column;justify-content:center;min-width:0}.gb-cim-title{margin:0 0 .75rem;font-size:calc(1.8rem*var(--gb-ts,1))}.gb-cim-copy p{margin:.4rem 0}.gb-ci-img{display:block;width:100%;height:100%;min-height:14rem;object-fit:cover}.gb-ci-ph{background:var(--gb-line)}@media(max-width:720px){.gb-cim{grid-template-columns:1fr}.gb-cim-left .gb-ci-img{order:0}.gb-cim-copy{padding:1.5rem}}`,
};

export const MORE2_SECTIONS = [pressMentions, values, jobList, heroNewsletter, heroStats, heroVideo, ctaBar, ctaImage];
