import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, HeadAlign } from "./kit.ts";

// ---- Project grid ----
const ProjSchema = Common.extend({
  title: z.string().default("Selected work"), titleLevel: lvl.default(2), headAlign: HeadAlign, columns: z.union([z.literal(2), z.literal(3)]).default(3),
  items: z.array(z.object({ image: z.string().default(""), title: z.string(), tag: z.string().max(40).default(""), year: z.string().max(10).default(""), url: z.string().default("") })).min(1).max(24)
    .default([{ image: "", title: "Brand refresh", tag: "Identity", year: "2026", url: "" }, { image: "", title: "Magazine redesign", tag: "Editorial", year: "2025", url: "" }, { image: "", title: "Field guide", tag: "Print", year: "2025", url: "" }]),
});
export const projectGrid: SectionDef<typeof ProjSchema> = {
  type: "project-grid", label: "Project grid", category: "Portfolio", pages: ["*"], schema: ProjSchema,
  render(s, ctx, id) {
    const li = s.items.map((p) => { const d = ctx.dims(p.image); const inner = `${p.image ? `<img class="gb-prj-img" src="${ctx.img(p.image)}" alt=""${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : `<span class="gb-prj-img gb-prj-ph"></span>`}<span class="gb-prj-cap"><b class="gb-prj-title">${esc(p.title)}</b><span class="gb-muted">${[p.tag, p.year].filter(Boolean).map(esc).join(" · ")}</span></span>`; return `<li class="gb-prj">${p.url ? `<a class="gb-prj-link" href="${url(p.url)}">${inner}</a>` : inner}</li>`; }).join("");
    return wrap("project-grid", s, ctx, `${head(s, ctx)}<ul class="gb-prjs gb-prjs-${s.columns}">${li}</ul>`, id);
  },
  css: `.gb-prj{min-width:0}.gb-prjs{list-style:none;margin:0;padding:0;display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-prjs-2{grid-template-columns:repeat(auto-fit,minmax(22rem,1fr))}.gb-prjs-3{grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-prj-link{display:block;color:inherit;text-decoration:none}.gb-prj-img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--gb-radius);transition:transform .2s}.gb-prj-ph{background:var(--gb-surface)}.gb-prj-link:hover .gb-prj-img{transform:scale(1.02)}.gb-prj-cap{display:flex;flex-direction:column;gap:.15rem;margin-top:.7rem}.gb-prj-title{font-size:1.05rem}`,
};

// ---- Case study ----
const CaseSchema = Common.extend({
  eyebrow: z.string().default("Case study"), title: z.string().default("Redesigning a neighbourhood newsletter"), titleLevel: lvl.default(2), summary: z.string().default("How a volunteer-run newsletter doubled its readership in a year."),
  challenge: z.string().default("Hard to read, inconsistent, and rarely opened."), approach: z.string().default("A clear structure, calmer type and a regular schedule."), result: z.string().default("Twice the readers and a waiting list of contributors."),
  metrics: z.array(z.object({ value: z.string().max(12), label: z.string().max(40) })).max(4).default([{ value: "2×", label: "Readers" }, { value: "58%", label: "Open rate" }]),
  linkLabel: z.string().default(""), linkUrl: z.string().default(""), linkIcon: IconField, linkIconPos: IconPosField,
});
export const caseStudy: SectionDef<typeof CaseSchema> = {
  type: "case-study", label: "Case study", category: "Portfolio", pages: ["*"], schema: CaseSchema,
  render(s, ctx, id) {
    const col = (h: string, t: string) => (t ? `<div class="gb-cs-col"><h3>${esc(h)}</h3><p>${esc(t)}</p></div>` : "");
    return wrap("case-study", s, ctx, `<div class="gb-cs">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-cs-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.summary ? `<p class="gb-lead"${F(ctx, "summary")}>${esc(s.summary)}</p>` : ""}<div class="gb-cs-cols">${col("Challenge", s.challenge)}${col("Approach", s.approach)}${col("Result", s.result)}</div>${s.metrics.length ? `<ul class="gb-cs-metrics">${s.metrics.map((m) => `<li><b class="gb-cs-v">${esc(m.value)}</b><span class="gb-muted">${esc(m.label)}</span></li>`).join("")}</ul>` : ""}${s.linkLabel ? `<p>${button({ label: s.linkLabel, url: s.linkUrl, icon: s.linkIcon, pos: s.linkIconPos })}</p>` : ""}</div>`, id);
  },
  css: `.gb-cs{max-width:56rem;margin:0 auto}.gb-cs-title{margin:.25rem 0 .75rem;font-size:calc(2rem*var(--gb-ts,1))}.gb-cs .gb-lead{margin-inline:0}.gb-cs-cols{display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));margin:1.5rem 0}.gb-cs-col h3{margin:0 0 .4rem;color:var(--gb-link);font-size:1rem;text-transform:uppercase;letter-spacing:.06em}.gb-cs-col p{margin:0}.gb-cs-metrics{list-style:none;margin:1.5rem 0;padding:1.25rem 0;border-block:1px solid var(--gb-line);display:flex;flex-wrap:wrap;gap:2rem}.gb-cs-metrics li{display:flex;flex-direction:column}.gb-cs-v{font-family:var(--gb-font-h);font-size:2.4rem;line-height:1.1}`,
};

// ---- Skills ----
const SkillSchema = Common.extend({
  title: z.string().default("Skills"), titleLevel: lvl.default(2), headAlign: HeadAlign, style: z.enum(["bars", "tags"]).default("bars"),
  items: z.array(z.object({ name: z.string().max(40), level: z.number().int().min(0).max(100).default(80) })).min(1).max(20).default([{ name: "Editing", level: 90 }, { name: "Typography", level: 80 }, { name: "Illustration", level: 60 }]),
});
export const skills: SectionDef<typeof SkillSchema> = {
  type: "skills", label: "Skills", category: "Portfolio", pages: ["*"], schema: SkillSchema,
  render(s, ctx, id) {
    const li = s.style === "tags" ? s.items.map((i) => `<li class="gb-sk-tag">${esc(i.name)}</li>`).join("") : s.items.map((i) => `<li class="gb-sk-row"><span class="gb-sk-name">${esc(i.name)}</span><span class="gb-sk-bar" role="img" aria-label="${i.level}%"><span class="gb-sk-fill" style="width:${i.level}%"></span></span></li>`).join("");
    return wrap("skills", s, ctx, `${head(s, ctx)}<ul class="gb-sks gb-sks-${s.style}">${li}</ul>`, id);
  },
  css: `.gb-sks{list-style:none;margin:0 auto;padding:0;max-width:40rem}.gb-sks-bars{display:grid;gap:.9rem}.gb-sk-name{min-width:0}.gb-sk-row{display:grid;grid-template-columns:9rem 1fr;gap:1rem;align-items:center}.gb-sk-bar{display:block;height:.6rem;border-radius:99px;background:var(--gb-surface);overflow:hidden}.gb-sk-fill{display:block;height:100%;background:var(--gb-brand);border-radius:99px}.gb-sks-tags{display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;max-width:none}.gb-sk-tag{padding:.35rem .9rem;border:1px solid var(--gb-line);border-radius:99px;background:var(--gb-surface)}@media(max-width:520px){.gb-sk-row{grid-template-columns:1fr;gap:.3rem}}`,
};

// ---- Experience ----
const XpSchema = Common.extend({
  title: z.string().default("Experience"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ role: z.string(), org: z.string().max(80).default(""), dates: z.string().max(40).default(""), text: z.string().max(400).default(""), highlights: z.array(z.string().max(160)).max(6).default([]) })).min(1).max(12)
    .default([{ role: "Editor", org: "The Daily", dates: "2022 – now", text: "Lead a team of five.", highlights: ["Relaunched the weekend edition"] }, { role: "Writer", org: "Freelance", dates: "2018 – 2022", text: "", highlights: [] }]),
});
export const experience: SectionDef<typeof XpSchema> = {
  type: "experience", label: "Experience", category: "Portfolio", pages: ["*"], schema: XpSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => `<li class="gb-xp"><p class="gb-xp-dates gb-meta">${esc(i.dates)}</p><div><h3 class="gb-xp-role">${esc(i.role)}${i.org ? ` <span class="gb-muted">· ${esc(i.org)}</span>` : ""}</h3>${i.text ? `<p>${esc(i.text)}</p>` : ""}${i.highlights.length ? `<ul class="gb-xp-list">${i.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}</div></li>`).join("");
    return wrap("experience", s, ctx, `${head(s, ctx)}<ol class="gb-xps">${li}</ol>`, id);
  },
  css: `.gb-xps{list-style:none;margin:0 auto;padding:0;max-width:48rem;display:grid;gap:1.5rem}.gb-xp{display:grid;grid-template-columns:8rem 1fr;gap:1.25rem}.gb-xp-dates{margin:.35rem 0 0}.gb-xp-role{margin:0 0 .3rem;font-size:1.1rem}.gb-xp p{margin:.3rem 0}.gb-xp-list{margin:.4rem 0;padding-inline-start:1.2rem;color:var(--gb-muted)}@media(max-width:600px){.gb-xp{grid-template-columns:1fr;gap:.2rem}}`,
};

// ---- Services ----
const SvcSchema = Common.extend({
  title: z.string().default("What I do"), titleLevel: lvl.default(2), headAlign: HeadAlign, linkLabel: z.string().default("Enquire"),
  items: z.array(z.object({ title: z.string(), text: z.string().max(300).default(""), price: z.string().max(30).default(""), url: z.string().default("") })).min(1).max(10)
    .default([{ title: "Editing", text: "Developmental and line edits for long-form writing.", price: "from $400", url: "" }, { title: "Design", text: "Layout and identity for print and web.", price: "from $900", url: "" }]),
});
export const servicesList: SectionDef<typeof SvcSchema> = {
  type: "services-list", label: "Services", category: "Portfolio", pages: ["*"], schema: SvcSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => `<li class="gb-sv"><div class="gb-sv-body"><h3 class="gb-sv-title">${esc(i.title)}</h3>${i.text ? `<p class="gb-muted">${esc(i.text)}</p>` : ""}</div>${i.price ? `<span class="gb-sv-price">${esc(i.price)}</span>` : ""}${i.url ? `<a class="gb-sv-link" href="${url(i.url)}">${esc(s.linkLabel)} →</a>` : ""}</li>`).join("");
    return wrap("services-list", s, ctx, `${head(s, ctx)}<ol class="gb-svs">${li}</ol>`, id);
  },
  css: `.gb-svs{counter-reset:sv;list-style:none;margin:0 auto;padding:0;max-width:52rem}.gb-sv{counter-increment:sv;display:grid;grid-template-columns:3rem 1fr auto auto;gap:1rem;align-items:center;padding:1.1rem 0;border-bottom:1px solid var(--gb-line)}.gb-sv::before{content:counter(sv,decimal-leading-zero);color:var(--gb-link);font-weight:700}.gb-sv-body{min-width:0}.gb-sv-title{margin:0 0 .2rem;font-size:1.2rem}.gb-sv p{margin:0}.gb-sv-price{font-weight:700;white-space:nowrap}.gb-sv-link{white-space:nowrap}@media(max-width:600px){.gb-sv{grid-template-columns:2.5rem 1fr;row-gap:.3rem}.gb-sv-price,.gb-sv-link{grid-column:2}}`,
};

// ---- Project meta ----
const MetaSchema = Common.extend({ items: z.array(z.object({ label: z.string().max(30), value: z.string().max(80) })).min(1).max(6).default([{ label: "Client", value: "Acme Co." }, { label: "Role", value: "Art direction" }, { label: "Year", value: "2026" }, { label: "Tools", value: "InDesign, Figma" }]) });
export const projectMeta: SectionDef<typeof MetaSchema> = {
  type: "project-meta", label: "Project details", category: "Portfolio", pages: ["*"], schema: MetaSchema,
  render(s, ctx, id) {
    return wrap("project-meta", s, ctx, `<dl class="gb-pm">${s.items.map((i) => `<div class="gb-pm-i"><dt>${esc(i.label)}</dt><dd>${esc(i.value)}</dd></div>`).join("")}</dl>`, id);
  },
  css: `.gb-pm{display:grid;gap:1rem 2rem;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));margin:0;padding:1.25rem 0;border-block:1px solid var(--gb-line)}.gb-pm-i{min-width:0}.gb-pm dt{font-size:.8rem;text-transform:uppercase;letter-spacing:.08em;color:var(--gb-muted)}.gb-pm dd{margin:.2rem 0 0;font-weight:600}`,
};

// ---- Awards ----
const AwardSchema = Common.extend({
  title: z.string().default("Recognition"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ year: z.string().max(10), name: z.string(), org: z.string().max(80).default(""), url: z.string().default("") })).min(1).max(20)
    .default([{ year: "2026", name: "Best newsletter", org: "Independent Media Awards", url: "" }, { year: "2024", name: "Community champion", org: "Local Press Club", url: "" }]),
});
export const awards: SectionDef<typeof AwardSchema> = {
  type: "awards", label: "Awards & press", category: "Portfolio", pages: ["*"], schema: AwardSchema,
  render(s, ctx, id) {
    const li = s.items.map((a) => `<li class="gb-aw"><span class="gb-aw-year">${esc(a.year)}</span><span class="gb-aw-name">${a.url ? `<a href="${url(a.url)}">${esc(a.name)}</a>` : esc(a.name)}</span>${a.org ? `<span class="gb-muted gb-aw-org">${esc(a.org)}</span>` : ""}</li>`).join("");
    return wrap("awards", s, ctx, `${head(s, ctx)}<ul class="gb-aws">${li}</ul>`, id);
  },
  css: `.gb-aws{list-style:none;margin:0 auto;padding:0;max-width:44rem}.gb-aw{display:grid;grid-template-columns:4.5rem 1fr auto;gap:1rem;padding:.8rem 0;border-bottom:1px solid var(--gb-line)}.gb-aw-year{font-weight:700;color:var(--gb-link);font-variant-numeric:tabular-nums}.gb-aw-name a{color:var(--gb-text);text-decoration:none}.gb-aw-name a:hover{color:var(--gb-link)}@media(max-width:600px){.gb-aw{grid-template-columns:4rem 1fr}.gb-aw-org{grid-column:2}}`,
};

export const PORTFOLIO_SECTIONS = [projectGrid, caseStudy, skills, experience, servicesList, projectMeta, awards];
