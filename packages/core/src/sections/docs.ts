import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { DateStr, faqLd, fmt, head, lvl, HeadAlign } from "./kit.ts";
import { PROSE_CSS } from "./blog.ts";

// ---- Doc index ----
const DocIdxSchema = Common.extend({
  title: z.string().default("Documentation"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  groups: z.array(z.object({ title: z.string(), text: z.string().max(160).default(""), links: z.array(z.string().max(200)).max(12).describe("One per line: Label | link") })).min(1).max(9)
    .default([{ title: "Getting started", text: "New here? Begin with these.", links: ["Welcome | /welcome/", "How it works | /how-it-works/"] }, { title: "Guides", text: "Step-by-step help.", links: ["Writing a post | /writing/", "Sharing your work | /sharing/"] }]),
});
export const docIndex: SectionDef<typeof DocIdxSchema> = {
  type: "doc-index", label: "Docs index", category: "Docs", pages: ["*"], schema: DocIdxSchema,
  render(s, ctx, id) {
    const li = s.groups.map((g) => `<li class="gb-card gb-di"><h3 class="gb-di-title">${esc(g.title)}</h3>${g.text ? `<p class="gb-muted">${esc(g.text)}</p>` : ""}<ul class="gb-di-links">${g.links.map((l) => { const [label, u] = l.split("|").map((x) => x.trim()); return label ? `<li>${u ? `<a href="${url(u)}">${esc(label)}</a>` : esc(label)}</li>` : ""; }).join("")}</ul></li>`).join("");
    return wrap("doc-index", s, ctx, `${head(s, ctx)}<ul class="gb-dis">${li}</ul>`, id);
  },
  css: `.gb-dis{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-di-title{margin:0 0 .3rem;font-size:1.1rem}.gb-di p{margin:0 0 .6rem}.gb-di-links{list-style:none;margin:0;padding:0;display:grid;gap:.35rem}.gb-di-links a{color:var(--gb-link);text-decoration:none}.gb-di-links a:hover{text-decoration:underline}`,
};

// ---- How-to ----
const HowSchema = Common.extend({
  title: z.string().default("How to set up your account"), titleLevel: lvl.default(2), headAlign: HeadAlign, intro: z.string().default("It takes about five minutes."),
  steps: z.array(z.object({ title: z.string(), text: z.string().max(600).default(""), code: z.string().max(600).default("") })).min(1).max(20)
    .default([{ title: "Create an account", text: "Use your email address.", code: "" }, { title: "Confirm your email", text: "Click the link we send you.", code: "" }, { title: "Pick your topics", text: "You can change them any time.", code: "" }]),
});
export const howTo: SectionDef<typeof HowSchema> = {
  type: "how-to", label: "How-to steps", category: "Docs", pages: ["*"], schema: HowSchema,
  render(s, ctx, id) {
    const li = s.steps.map((st) => `<li class="gb-ht-step"><h3 class="gb-ht-title">${esc(st.title)}</h3>${st.text ? `<p>${esc(st.text)}</p>` : ""}${st.code ? `<pre class="gb-ht-code"><code>${esc(st.code)}</code></pre>` : ""}</li>`).join("");
    return wrap("how-to", s, ctx, `<div class="gb-ht">${head(s, ctx).replace("gb-align-center", "")}${s.intro ? `<p class="gb-lead"${F(ctx, "intro")}>${esc(s.intro)}</p>` : ""}<ol class="gb-hts">${li}</ol></div>`, id);
  },
  css: `.gb-ht{max-width:44rem;margin:0 auto}.gb-ht .gb-lead{margin-inline:0}.gb-hts{counter-reset:ht;list-style:none;margin:1.5rem 0 0;padding:0;display:grid;gap:1.5rem}.gb-ht-step{counter-increment:ht;position:relative;padding-inline-start:3.25rem}.gb-ht-step::before{content:counter(ht);position:absolute;inset-inline-start:0;top:0;display:grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:50%;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}.gb-ht-title{margin:.15rem 0 .3rem;font-size:1.1rem}.gb-ht-step p{margin:.3rem 0}.gb-ht-code{margin:.6rem 0 0;padding:.8rem 1rem;border-radius:var(--gb-radius);background:var(--gb-surface);overflow-x:auto;font-size:.9rem}`,
};

// ---- Changelog ----
const ChangeSchema = Common.extend({
  title: z.string().default("What's new"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  entries: z.array(z.object({ version: z.string().max(20), date: DateStr, added: z.array(z.string().max(200)).max(10).default([]), changed: z.array(z.string().max(200)).max(10).default([]), fixed: z.array(z.string().max(200)).max(10).default([]) })).min(1).max(20)
    .default([{ version: "1.1", date: "2027-02-01", added: ["Dark mode"], changed: [], fixed: ["Search no longer misses new posts"] }, { version: "1.0", date: "2027-01-05", added: ["First release"], changed: [], fixed: [] }]),
});
export const changelog: SectionDef<typeof ChangeSchema> = {
  type: "changelog", label: "Changelog", category: "Docs", pages: ["*"], schema: ChangeSchema,
  render(s, ctx, id) {
    const grp = (k: string, l: string[]) => (l.length ? `<h4 class="gb-cl-k gb-cl-${k}">${esc(k[0].toUpperCase() + k.slice(1))}</h4><ul class="gb-cl-list">${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
    const art = [...s.entries].sort((a, b) => b.date.localeCompare(a.date)).map((e) => `<article class="gb-cl"><h3 class="gb-cl-ver">${esc(e.version)} <time class="gb-meta" datetime="${esc(e.date)}">${esc(fmt(e.date, { month: "long", day: "numeric", year: "numeric" }))}</time></h3>${grp("added", e.added)}${grp("changed", e.changed)}${grp("fixed", e.fixed)}</article>`).join("");
    return wrap("changelog", s, ctx, `${head(s, ctx)}<div class="gb-cls">${art}</div>`, id);
  },
  css: `.gb-cls{max-width:44rem;margin:0 auto;display:grid;gap:2rem}.gb-cl{padding-inline-start:1.25rem;border-inline-start:3px solid var(--gb-line)}.gb-cl-ver{margin:0 0 .5rem;font-size:1.3rem}.gb-cl-k{margin:.75rem 0 .25rem;font-size:.75rem;text-transform:uppercase;letter-spacing:.08em}.gb-cl-added{color:var(--gb-ok)}.gb-cl-changed{color:var(--gb-warn)}.gb-cl-fixed{color:var(--gb-link)}.gb-cl-list{margin:0;padding-inline-start:1.2rem}`,
};

// ---- Code snippet (uses the theme's code-block script: language bar, copy, colours) ----
const CodeSchema = Common.extend({ title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign, language: z.string().regex(/^[a-z0-9+#-]{0,20}$/, "lowercase letters, numbers, + # -").default("js"), code: z.string().max(6000).default("const greeting = \"hello\";\nconsole.log(greeting);"), caption: z.string().default("") });
export const codeSnippet: SectionDef<typeof CodeSchema> = {
  type: "code-snippet", label: "Code snippet", category: "Docs", pages: ["*"], schema: CodeSchema,
  render(s, ctx, id) {
    return wrap("code-snippet", s, ctx, `${head(s, ctx)}<div class="gb-prose gb-cn"><pre><code${s.language ? ` class="language-${esc(s.language)}"` : ""}>${esc(s.code)}</code></pre>${s.caption ? `<p class="gb-meta gb-cn-cap">${esc(s.caption)}</p>` : ""}</div>`, id);
  },
  css: `${PROSE_CSS}.gb-cn{max-width:48rem;margin:0 auto}.gb-cn-cap{text-align:center}`,
};

// ---- Status ----
const STATES = ["operational", "degraded", "outage", "maintenance"] as const;
const StatusSchema = Common.extend({
  title: z.string().default("System status"), titleLevel: lvl.default(2), headAlign: HeadAlign, updated: z.union([DateStr, z.literal("")]).default(""),
  items: z.array(z.object({ name: z.string().max(60), state: z.enum(STATES).default("operational"), note: z.string().max(160).default("") })).min(1).max(20)
    .default([{ name: "Website", state: "operational", note: "" }, { name: "Newsletter delivery", state: "degraded", note: "Some emails are delayed" }]),
});
const STATE_LABEL: Record<string, string> = { operational: "Operational", degraded: "Degraded", outage: "Outage", maintenance: "Maintenance" };
export const status: SectionDef<typeof StatusSchema> = {
  type: "status", label: "Status board", category: "Docs", pages: ["*"], schema: StatusSchema,
  render(s, ctx, id) {
    const worst = (["outage", "degraded", "maintenance"] as const).find((k) => s.items.some((i) => i.state === k)) ?? "operational";
    const li = s.items.map((i) => `<li class="gb-st"><span class="gb-st-name">${esc(i.name)}${i.note ? `<span class="gb-muted gb-st-note">${esc(i.note)}</span>` : ""}</span><span class="gb-st-pill gb-st-${i.state}">${esc(ctx.t(STATE_LABEL[i.state]))}</span></li>`).join("");
    return wrap("status", s, ctx, `${head(s, ctx)}<div class="gb-sts"><p class="gb-st-all gb-st-${worst}" role="status">${esc(ctx.t(STATE_LABEL[worst]))}${s.updated ? ` <span class="gb-meta">· ${esc(fmt(s.updated, { month: "long", day: "numeric", year: "numeric" }))}</span>` : ""}</p><ul class="gb-stl">${li}</ul></div>`, id);
  },
  css: `.gb-sts{max-width:40rem;margin:0 auto}.gb-st-all{margin:0 0 1rem;padding:.8rem 1.1rem;border-radius:var(--gb-radius);font-weight:700;background:var(--gb-surface);border-inline-start:4px solid var(--gb-c,#16a34a)}.gb-stl{list-style:none;margin:0;padding:0}.gb-st{display:flex;justify-content:space-between;gap:1rem;align-items:center;padding:.75rem 0;border-bottom:1px solid var(--gb-line)}.gb-st-name{display:flex;flex-direction:column}.gb-st-note{font-size:.85rem}.gb-st-pill{padding:.15rem .7rem;border-radius:99px;font-size:.8rem;font-weight:700;color:#fff;background:var(--gb-c,#16a34a);white-space:nowrap}.gb-st-operational{--gb-c:#15803d}.gb-st-degraded{--gb-c:#b45309}.gb-st-outage{--gb-c:#b91c1c}.gb-st-maintenance{--gb-c:#1d4ed8}`,
};

// ---- FAQ in groups ----
const FaqGroupsSchema = Common.extend({
  title: z.string().default("Frequently asked questions"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  groups: z.array(z.object({ title: z.string(), items: z.array(z.object({ q: z.string(), a: z.string().max(1000) })).min(1).max(20) })).min(1).max(8)
    .default([{ title: "Membership", items: [{ q: "Can I cancel any time?", a: "Yes, from your account page." }, { q: "Do you offer refunds?", a: "Within 14 days of payment." }] }, { title: "Writing for us", items: [{ q: "How do I pitch?", a: "Email us a short outline." }] }]),
});
export const faqGroups: SectionDef<typeof FaqGroupsSchema> = {
  type: "faq-groups", label: "FAQ (grouped)", category: "Docs", pages: ["*"], schema: FaqGroupsSchema,
  render(s, ctx, id) {
    const out = s.groups.map((g) => `<section class="gb-fqg"><h3 class="gb-fqg-h">${esc(g.title)}</h3>${g.items.map((i) => `<details class="gb-fqd"><summary>${esc(i.q)}</summary><p>${esc(i.a)}</p></details>`).join("")}</section>`).join("");
    return wrap("faq-groups", s, ctx, `${head(s, ctx)}<div class="gb-fqgs">${out}</div>${ctx.design.seo.faqSchema ? faqLd(s.groups.flatMap((g) => g.items)) : ""}`, id);
  },
  css: `.gb-fqg{min-width:0}.gb-fqgs{max-width:44rem;margin:0 auto;display:grid;gap:2rem}.gb-fqg-h{margin:0 0 .5rem;color:var(--gb-link)}.gb-fqd{border-bottom:1px solid var(--gb-line);padding:.8rem 0}.gb-fqd summary{cursor:pointer;font-weight:600}.gb-fqd p{margin:.6rem 0 0;color:var(--gb-muted)}`,
};

// ---- Audio ----
const httpsUrl = (v: string) => (/^https?:\/\//i.test(v.trim()) ? url(v) : "");
const AudioSchema = Common.extend({ title: z.string().default("Listen"), titleLevel: lvl.default(2), headAlign: HeadAlign, src: z.string().default(""), caption: z.string().default(""), transcriptUrl: z.string().default(""), transcriptLabel: z.string().default("Read the transcript") });
export const audioPlayer: SectionDef<typeof AudioSchema> = {
  type: "audio-player", label: "Audio player", category: "Media", pages: ["*"], schema: AudioSchema,
  render(s, ctx, id) {
    const src = httpsUrl(s.src);
    return wrap("audio-player", s, ctx, `${head(s, ctx)}<div class="gb-au-box">${src ? `<audio class="gb-au-el" controls preload="none" src="${src}"></audio>` : `<p class="gb-muted gb-align-center">Paste an audio file link (https) in the settings.</p>`}${s.caption ? `<p class="gb-meta gb-align-center"${F(ctx, "caption")}>${esc(s.caption)}</p>` : ""}${s.transcriptUrl ? `<p class="gb-align-center"><a href="${url(s.transcriptUrl)}">${esc(s.transcriptLabel)}</a></p>` : ""}</div>`, id);
  },
  css: `.gb-au-box{max-width:36rem;margin:0 auto}.gb-au-el{display:block;width:100%}`,
};

// ---- Podcast episodes ----
const PodSchema = Common.extend({
  title: z.string().default("Episodes"), titleLevel: lvl.default(2), headAlign: HeadAlign, notesLabel: z.string().default("Show notes"),
  items: z.array(z.object({ title: z.string(), date: DateStr, duration: z.string().max(12).default(""), text: z.string().max(400).default(""), src: z.string().default(""), notesUrl: z.string().default("") })).min(1).max(20)
    .default([{ title: "Starting out", date: "2027-02-10", duration: "32 min", text: "How the project began.", src: "", notesUrl: "" }, { title: "Growing slowly", date: "2027-01-27", duration: "28 min", text: "", src: "", notesUrl: "" }]),
});
export const podcastEpisodes: SectionDef<typeof PodSchema> = {
  type: "podcast-episodes", label: "Podcast episodes", category: "Media", pages: ["*"], schema: PodSchema,
  render(s, ctx, id) {
    const li = [...s.items].sort((a, b) => b.date.localeCompare(a.date)).map((e) => { const src = httpsUrl(e.src); return `<li class="gb-ep"><p class="gb-meta"><time datetime="${esc(e.date)}">${esc(fmt(e.date, { month: "long", day: "numeric", year: "numeric" }))}</time>${e.duration ? ` · ${esc(e.duration)}` : ""}</p><h3 class="gb-ep-title">${esc(e.title)}</h3>${e.text ? `<p class="gb-muted">${esc(e.text)}</p>` : ""}${src ? `<audio class="gb-ep-audio" controls preload="none" src="${src}"></audio>` : ""}${e.notesUrl ? `<p><a href="${url(e.notesUrl)}">${esc(s.notesLabel)} →</a></p>` : ""}</li>`; }).join("");
    return wrap("podcast-episodes", s, ctx, `${head(s, ctx)}<ul class="gb-eps">${li}</ul>`, id);
  },
  css: `.gb-eps{list-style:none;margin:0 auto;padding:0;max-width:44rem;display:grid;gap:1.5rem}.gb-ep{padding-bottom:1.5rem;border-bottom:1px solid var(--gb-line)}.gb-ep p{margin:.3rem 0}.gb-ep-title{margin:.2rem 0;font-size:1.2rem}.gb-ep-audio{display:block;width:100%;margin:.6rem 0}`,
};

export const DOCS_SECTIONS = [docIndex, howTo, changelog, codeSnippet, status, faqGroups, audioPlayer, podcastEpisodes];
