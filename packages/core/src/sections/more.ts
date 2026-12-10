import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, IconField, IconPosField, embedFrame, iconSvg } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { CardImg, ciClass, head, SecHead, alignOf } from "./kit.ts";
import { LinkStyle } from "./blog.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const SplitSchema = Common.extend({
  eyebrow: z.string().default(""), title: z.string().default("A story told well"), titleLevel: lvl.default(2),
  text: z.string().default("Explain what you do and who it is for in a couple of sentences."),
  points: z.array(z.string().max(160)).max(8).default([]).describe("Short bullet points under the text."),
  buttonLabel: z.string().default(""), buttonUrl: z.string().default(""), buttonIcon: IconField, buttonIconPos: IconPosField,
  secondaryLabel: z.string().max(40).default(""), secondaryUrl: z.string().default(""),
  image: z.string().default(""), imageAlt: z.string().default(""), imageSide: z.enum(["left", "right"]).default("right"),
  imageShape: z.enum(["rounded", "square", "round"]).default("rounded").describe("rounded: soft corners. square: sharp corners. round: a circle (best for portraits)."),
  copyAlign: z.enum(["top", "center", "bottom"]).default("center").describe("Where the text sits next to a tall picture."),
});
export const split: SectionDef<typeof SplitSchema> = {
  type: "split", label: "Text + image", category: "Features", pages: ["*"], schema: SplitSchema,
  render(s, ctx, id) {
    const dm = ctx.dims(s.image); const img = s.image ? `<img src="${ctx.img(s.image)}" alt="${esc(s.imageAlt)}" width="${dm?.w ?? 800}" height="${dm?.h ?? 600}" loading="lazy" decoding="async">${ctx.credit(s.image) ? `<p class="gb-credit">${esc(ctx.credit(s.image))}</p>` : ""}` : `<div class="gb-split-ph" aria-hidden="true"></div>`;
    const pts = s.points.filter((x) => x.trim()).length ? `<ul class="gb-split-pts">${s.points.filter((x) => x.trim()).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
    const btns = s.buttonLabel || s.secondaryLabel ? `<div class="gb-btn-row">${s.buttonLabel ? button({ label: s.buttonLabel, url: s.buttonUrl, icon: s.buttonIcon, pos: s.buttonIconPos }) : ""}${s.secondaryLabel ? button({ label: s.secondaryLabel, url: s.secondaryUrl, ghost: true }) : ""}</div>` : "";
    return wrap("split", s, ctx, `<div class="gb-split gb-img-${s.imageSide} gb-spa-${s.copyAlign} gb-sps-${s.imageShape}"><div class="gb-split-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}><p class="gb-lead"${F(ctx, "text")}>${esc(s.text)}</p>${pts}${btns}</div><div class="gb-split-media">${img}</div></div>`, id);
  },
  css: `.gb-split{display:grid;grid-template-columns:1fr 1fr;gap:3rem;align-items:center}.gb-spa-top{align-items:start}.gb-spa-center{align-items:center}.gb-spa-bottom{align-items:end}.gb-img-left .gb-split-media{order:-1}.gb-split .gb-title{margin-top:0}.gb-split .gb-lead{margin-inline:0}
.gb-split-media img{width:100%;height:auto;border-radius:var(--gb-radius);box-shadow:var(--gb-shadow)}.gb-sps-square img,.gb-sps-square .gb-split-ph{border-radius:0}.gb-sps-round img,.gb-sps-round .gb-split-ph{border-radius:50%;aspect-ratio:1/1;object-fit:cover}.gb-sps-rounded{--gb-sps:rounded}.gb-split-ph{aspect-ratio:4/3;background:radial-gradient(circle at 28% 24%,color-mix(in srgb,var(--gb-brand) 32%,transparent),transparent 58%),radial-gradient(circle at 78% 82%,color-mix(in srgb,var(--gb-brand) 18%,transparent),transparent 52%),linear-gradient(135deg,var(--gb-surface),var(--gb-line));border-radius:var(--gb-radius)}
.gb-split-pts{list-style:none;margin:0 0 1.25rem;padding:0;display:grid;gap:.5rem}.gb-split-pts li{padding-inline-start:1.6rem;position:relative}.gb-split-pts li::before{content:"✓";position:absolute;inset-inline-start:0;color:var(--gb-ok);font-weight:700}@media(max-width:720px){.gb-split{grid-template-columns:1fr;gap:1.5rem}.gb-img-left .gb-split-media{order:0}}`,
};

const TeamSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Meet the team"), titleLevel: lvl.default(2), cardImage: CardImg, linkStyle: LinkStyle.describe("Member links: names only, service logos only, or both."),
  items: z.array(z.object({ name: z.string(), role: z.string().default(""), photo: z.string().default(""), bio: z.string().default(""), x: z.string().default(""), linkedin: z.string().default(""), website: z.string().default(""), email: z.string().default("") })).max(12)
    .default([{ name: "Alex Rivera", role: "Editor", photo: "", bio: "", x: "", linkedin: "", website: "", email: "" }, { name: "Sam Lee", role: "Designer", photo: "", bio: "", x: "", linkedin: "", website: "", email: "" }, { name: "Priya N.", role: "Writer", photo: "", bio: "", x: "", linkedin: "", website: "", email: "" }]),
});
export const team: SectionDef<typeof TeamSchema> = {
  type: "team", label: "Team", category: "Community", pages: ["*"], schema: TeamSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="gb-card gb-member">${i.photo ? `<img src="${ctx.img(i.photo)}" alt="${esc(i.name)}" width="96" height="96" loading="lazy">` : `<span class="gb-initial" aria-hidden="true">${esc(i.name.slice(0, 1))}</span>`}<h3>${esc(i.name)}</h3>${i.role ? `<p class="gb-muted">${esc(i.role)}</p>` : ""}${i.bio ? `<p>${esc(i.bio)}</p>` : ""}${(() => { const l = [i.x && ["X", i.x, "twitter"], i.linkedin && ["LinkedIn", i.linkedin, "linkedin"], i.website && ["Website", i.website, "globe"], i.email && ["Email", /^mailto:/i.test(i.email) ? i.email : `mailto:${i.email}`, "mail"]].filter(Boolean) as [string, string, string][]; return l.length ? `<p class="gb-member-links${s.linkStyle === "text" ? "" : ` gb-ml-${s.linkStyle}`}">${l.map(([n, h, ic]) => `<a href="${url(h)}" rel="me noopener">${s.linkStyle === "text" ? "" : iconSvg(ic)}${s.linkStyle === "icons" ? `<span class="gb-sr">${n}</span>` : n}</a>`).join("")}</p>` : ""; })()}</li>`).join("");
    return wrap("team", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-cols-${Math.min(4, Math.max(2, s.items.length))} ${ciClass(s, ctx)}">${items}</ul>`, id);
  },
  css: `.gb-member{text-align:center}.gb-member img,.gb-initial{width:96px;height:96px;border-radius:50%;object-fit:cover;display:inline-grid;place-items:center;background:var(--gb-brand);color:var(--gb-on-brand);font-size:2rem;font-weight:700}.gb-member-links{display:flex;flex-wrap:wrap;gap:.25rem .75rem;justify-content:center;margin-top:.5rem!important;font-size:.9rem}.gb-member-links a{color:var(--gb-link)}.gb-ml-icons a,.gb-ml-both a{display:inline-flex;align-items:center;gap:.4rem}.gb-ml-icons a{min-inline-size:2.5rem;min-block-size:2.5rem;justify-content:center}.gb-member h3{margin:.75rem 0 .1rem}.gb-member p{margin:.2rem 0}`,
};

const TimelineSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Our story"), titleLevel: lvl.default(2),
  layout: z.enum(["left", "alternating"]).default("left").describe("left: a line down the left. alternating: entries on both sides of a centre line (wide screens)."),
  items: z.array(z.object({ when: z.string(), title: z.string(), text: z.string().default("") })).max(12)
    .default([{ when: "2022", title: "Started writing", text: "" }, { when: "2024", title: "Launched the newsletter", text: "" }, { when: "2026", title: "10,000 readers", text: "" }]),
});
export const timeline: SectionDef<typeof TimelineSchema> = {
  type: "timeline", label: "Timeline", category: "Info", pages: ["*"], schema: TimelineSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li><span class="gb-when">${esc(i.when)}</span><h3>${esc(i.title)}</h3>${i.text ? `<p class="gb-muted">${esc(i.text)}</p>` : ""}</li>`).join("");
    return wrap("timeline", s, ctx, `${head(s, ctx)}<ol class="gb-timeline gb-tll-${s.layout}">${items}</ol>`, id);
  },
  css: `.gb-timeline{list-style:none;margin:0 auto;padding:0;padding-inline-start:1.5rem;max-width:40rem;border-inline-start:2px solid var(--gb-line)}.gb-timeline li{position:relative;padding:0;padding-block-end:1.75rem;padding-inline-start:1rem}
.gb-timeline li::before{content:"";position:absolute;inset-inline-start:-1.95rem;top:.35rem;width:.75rem;height:.75rem;border-radius:50%;background:var(--gb-brand)}.gb-when{color:var(--gb-link);font-weight:700}.gb-timeline h3{margin:.2rem 0}.gb-tll-left{--gb-tll:left}
@media(min-width:721px){.gb-tll-alternating{max-width:46rem;padding-inline-start:0;border-inline-start:0;position:relative}.gb-tll-alternating::before{content:"";position:absolute;inset-block:0;inset-inline-start:50%;width:2px;margin-inline-start:-1px;background:var(--gb-line)}.gb-tll-alternating li{width:50%;padding-inline:0 2rem;text-align:end}.gb-tll-alternating li::before{inset-inline-start:auto;inset-inline-end:-.375rem}.gb-tll-alternating li:nth-child(even){margin-inline-start:50%;padding-inline:2rem 0;text-align:start}.gb-tll-alternating li:nth-child(even)::before{inset-inline-end:auto;inset-inline-start:-.375rem}}`,
};

/** Only privacy-friendly embeds from an allow-list; the URL is parsed, never interpolated. */
export function embedSrc(raw: string): string | null {
  let u: URL; try { u = new URL(raw); } catch { return null; }
  const h = u.hostname.replace(/^www\./, "");
  if (h === "youtube.com" || h === "m.youtube.com") { const v = u.searchParams.get("v"); return v && /^[\w-]{6,15}$/.test(v) ? `https://www.youtube-nocookie.com/embed/${v}` : null; }
  if (h === "youtu.be") { const v = u.pathname.slice(1); return /^[\w-]{6,15}$/.test(v) ? `https://www.youtube-nocookie.com/embed/${v}` : null; }
  if (h === "vimeo.com") { const v = u.pathname.slice(1); return /^\d{5,12}$/.test(v) ? `https://player.vimeo.com/video/${v}?dnt=1` : null; }
  return null;
}
const VideoSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2), url: z.string().default(""), caption: z.string().default(""), ratio: z.enum(["16:9", "21:9", "4:3", "1:1"]).default("16:9") });
export const video: SectionDef<typeof VideoSchema> = {
  type: "video", label: "Video", category: "Content", pages: ["*"], schema: VideoSchema,
  render(s, ctx, id) {
    const src = embedSrc(s.url);
    const body = src ? `<div class="gb-video gb-vr-${s.ratio.replace(":", "x")}">${embedFrame(ctx, { src, title: s.caption || s.title || "Video", allow: "fullscreen; picture-in-picture", fullscreen: true })}</div>`
      : `<div class="gb-video gb-vr-${s.ratio.replace(":", "x")} gb-video-ph"><span class="gb-video-play" aria-hidden="true">▶</span><span>${s.url ? "Unsupported video URL. Use a YouTube or Vimeo link." : "Paste a YouTube or Vimeo link in the settings panel."}</span></div>`;
    return wrap("video", s, ctx, `${head(s, ctx)}${body}${s.caption ? `<p class="gb-muted gb-align-${alignOf(s.headAlign, ctx)}">${esc(s.caption)}</p>` : ""}`, id);
  },
  css: `.gb-video{position:relative;aspect-ratio:16/9;max-width:100%;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface)}.gb-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.gb-vr-16x9{aspect-ratio:16/9}.gb-vr-21x9{aspect-ratio:21/9}.gb-vr-4x3{aspect-ratio:4/3}.gb-vr-1x1{aspect-ratio:1/1}.gb-video-play{display:grid;place-items:center;width:4rem;height:4rem;border-radius:50%;background:var(--gb-brand);color:var(--gb-on-brand);font-size:1.4rem;padding-inline-start:.2rem}.gb-video-ph{display:grid;gap:.75rem;align-content:center;justify-items:center;color:var(--gb-muted);padding:1rem;text-align:center}`,
};

const ComparisonSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Compare plans"), titleLevel: lvl.default(2), zebra: z.boolean().default(false).describe("Shade every other row."),
  columns: z.array(z.object({ name: z.string(), badge: z.string().default("") })).min(2).max(4).default([{ name: "Free", badge: "" }, { name: "Pro", badge: "Best choice" }]),
  rows: z.array(z.object({ label: z.string(), values: z.string().default("✓|✓") })).max(20).default([{ label: "Public posts", values: "✓|✓" }, { label: "Members-only posts", values: "—|✓" }]),
});
export const comparison: SectionDef<typeof ComparisonSchema> = {
  type: "comparison", label: "Comparison table", category: "Pricing", pages: ["*"], schema: ComparisonSchema,
  render(s, ctx, id) {
    const th = s.columns.map((c) => `<th scope="col"${c.badge ? ' class="gb-cmp-hl"' : ""}>${esc(c.name)}${c.badge ? ` <span class="gb-badge gb-badge-inline">${esc(c.badge)}</span>` : ""}</th>`).join("");
    const rows = s.rows.map((r) => { const v = r.values.split("|"); return `<tr><th scope="row">${esc(r.label)}</th>${s.columns.map((_, i) => `<td${s.columns[i].badge ? ' class="gb-cmp-hl"' : ""}>${esc((v[i] ?? "").trim())}</td>`).join("")}</tr>`; }).join("");
    return wrap("comparison", s, ctx, `${head(s, ctx)}<div class="gb-table-wrap"><table class="gb-table${s.zebra ? " gb-table-zebra" : ""}"><thead><tr><td></td>${th}</tr></thead><tbody>${rows}</tbody></table></div>`, id);
  },
  css: `.gb-table-wrap{overflow-x:auto}.gb-table{width:100%;border-collapse:collapse;text-align:center}.gb-table th,.gb-table td{padding:.75rem 1rem;border-bottom:1px solid var(--gb-line)}.gb-table tbody th{text-align:start;font-weight:500}.gb-badge-inline{display:inline-block;font-size:.7rem;padding:.1rem .5rem}.gb-cmp-hl{background:color-mix(in srgb,var(--gb-brand) 9%,var(--gb-bg))}.gb-table-zebra tbody tr:nth-child(even){background:var(--gb-surface)}.gb-table thead th{font-weight:700}`,
};

const TextSchema = Common.extend({ title: z.string().default("About this site"), titleLevel: lvl.default(2), text: z.string().default("Write a few paragraphs here.\n\nBlank lines start a new paragraph."), align: z.enum(["theme", "left", "center"]).default("theme"), size: z.enum(["normal", "large"]).default("normal"), columns: z.union([z.literal(1), z.literal(2)]).default(1).describe("Two columns on wide screens (long text).") });
export const text: SectionDef<typeof TextSchema> = {
  type: "text", label: "Text block", category: "Content", pages: ["*"], schema: TextSchema,
  render(s, ctx, id) {
    const paras = s.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
    return wrap("text", s, ctx, `<div class="gb-text gb-align-${alignOf(s.align, ctx)} gb-txs-${s.size} gb-txc-${s.columns}">${s.title ? `<h${s.titleLevel} class="gb-title"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>` : ""}<div class="gb-prose">${paras}</div></div>`, id);
  },
  css: `.gb-text{max-width:var(--gb-narrow);margin-inline:auto}.gb-text.gb-align-center{text-align:center}.gb-txs-large .gb-prose{font-size:1.3rem;line-height:1.6}.gb-txs-normal{--gb-txs:normal}.gb-txc-1{--gb-txc:1}@media(min-width:900px){.gb-txc-2{max-width:60rem}.gb-txc-2 .gb-prose{columns:2;column-gap:2.5rem}}`,
};

const SpacerSchema = Common.extend({ height: z.number().min(8).max(400).default(48), divider: z.boolean().default(false) });
export const spacer: SectionDef<typeof SpacerSchema> = {
  type: "spacer", label: "Spacer / divider", category: "Content", pages: ["*"], schema: SpacerSchema,
  render(s, ctx, id) { return wrap("spacer", { ...s, spaceAbove: 0, spaceBelow: 0 }, ctx, `<div style="height:${s.height}px" class="gb-spacer">${s.divider ? `<hr>` : ""}</div>`, id); },
  css: `.gb-spacer{display:flex;align-items:center}.gb-spacer hr{width:100%;border:0;border-top:1px solid var(--gb-line)}`,
};

const BannerSchema = Common.extend({ tone: z.enum(["brand", "dark", "light"]).default("brand"), text: z.string().default("New: the autumn issue is out."), linkLabel: z.string().default("Read it"), linkUrl: z.string().default("") });
export const banner: SectionDef<typeof BannerSchema> = {
  type: "banner", label: "Announcement strip", category: "Conversion", pages: ["*"], schema: BannerSchema,
  render(s, ctx, id) { return wrap("banner", { ...s, background: s.tone === "brand" ? "brand" : s.tone === "light" ? "surface" : "gradient-custom", bgFrom: "#111827", bgTo: "#111827", paddingTop: 12, paddingBottom: 12 }, ctx, `<p class="gb-banner gb-bnt-${s.tone}"><span${F(ctx, "text")}>${esc(s.text)}</span>${s.linkLabel ? ` <a href="${url(s.linkUrl)}">${esc(s.linkLabel)}</a>` : ""}</p>`, id); },
  css: `.gb-banner{margin:0;text-align:center}.gb-banner a{color:inherit;font-weight:700}.gb-bnt-brand{--gb-bnt:brand}.gb-bnt-dark{--gb-bnt:dark}.gb-bnt-light{--gb-bnt:light}`,
};
