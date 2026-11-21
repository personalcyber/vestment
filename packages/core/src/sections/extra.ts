import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, button, iconSvg, IconField, IconPosField } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { CardImg, ciClass, TagFilter, AuthorFilter, postFilter, responsiveSrc, head, SecHead, alignOf, HeadAlign, tagShown } from "./kit.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);

// ---- Pull quote ----
const QuoteSchema = Common.extend({ quote: z.string().default("Design is not just what it looks like. Design is how it works."), by: z.string().default("Someone wise"), role: z.string().default(""), align: z.enum(["theme", "start", "center"]).default("theme"),
  style: z.enum(["plain", "bar", "panel"]).default("plain").describe("plain: just the words. bar: a coloured bar beside them. panel: a tinted panel."), size: z.enum(["normal", "large"]).default("normal"), photo: z.string().default("").describe("A small round picture of who said it.") });
export const quote: SectionDef<typeof QuoteSchema> = {
  type: "quote", label: "Pull quote", category: "Content", pages: ["*"], schema: QuoteSchema,
  render(s, ctx, id) {
    const who = s.by || s.photo ? `<figcaption>${s.photo ? `<img class="gb-pq-ph" src="${ctx.img(s.photo)}" alt="" width="44" height="44" loading="lazy">` : ""}<span>${s.by ? `<b${F(ctx, "by")}>${esc(s.by)}</b>` : ""}${s.role ? ` <span class="gb-muted">· ${esc(s.role)}</span>` : ""}</span></figcaption>` : "";
    return wrap("quote", s, ctx, `<figure class="gb-pq gb-pq-${alignOf(s.align, ctx)} gb-pqs-${s.style} gb-pqz-${s.size}"><blockquote${F(ctx, "quote")}>${esc(s.quote)}</blockquote>${who}</figure>`, id);
  },
  css: `.gb-pq{margin:0}.gb-pq blockquote{margin:0;font-family:var(--gb-font-h);font-size:calc(clamp(1.4rem,3vw,2.1rem)*var(--gb-ts,1));line-height:1.3}.gb-pqz-large blockquote{font-size:calc(clamp(1.8rem,4.5vw,3rem)*var(--gb-ts,1))}.gb-pqz-normal{--gb-pqz:normal}.gb-pq blockquote::before{content:"“";display:block;color:var(--gb-link);font-size:3rem;line-height:1}.gb-pq figcaption{margin-top:1rem;display:flex;gap:.75rem;align-items:center}.gb-pq-center{text-align:center}.gb-pq-center figcaption{justify-content:center}.gb-pq-start{text-align:start}.gb-pq-ph{width:44px;height:44px;border-radius:50%;object-fit:cover}
.gb-pqs-bar{padding-inline-start:1.5rem;border-inline-start:5px solid var(--gb-brand)}.gb-pqs-panel{padding:2rem;border-radius:calc(var(--gb-radius)*1.5);background:color-mix(in srgb,var(--gb-brand) 9%,var(--gb-bg));border:1px solid var(--gb-line)}.gb-pqs-plain{--gb-pqs:plain}`,
};

// ---- Callout ----
const CalloutSchema = Common.extend({ kind: z.enum(["info", "tip", "warning", "danger"]).default("info"), title: z.string().default("Good to know"), text: z.string().default("A short note that deserves attention.") });
export const callout: SectionDef<typeof CalloutSchema> = {
  type: "callout", label: "Callout box", category: "Content", pages: ["*"], schema: CalloutSchema,
  render(s, ctx, id) {
    const icon = iconSvg({ info: "info", tip: "lightbulb", warning: "triangle-alert", danger: "octagon-alert" }[s.kind]);
    return wrap("callout", s, ctx, `<aside class="gb-callout gb-callout-${s.kind}" role="note"><span class="gb-callout-icon" aria-hidden="true">${icon}</span><div>${s.title ? `<p class="gb-callout-title"${F(ctx, "title")}>${esc(s.title)}</p>` : ""}<p${F(ctx, "text")}>${esc(s.text)}</p></div></aside>`, id);
  },
  css: `.gb-callout{display:flex;gap:.9rem;padding:1rem 1.25rem;border-radius:var(--gb-radius);border:1px solid var(--gb-line);border-inline-start:4px solid var(--gb-c,var(--gb-brand));background:var(--gb-surface)}.gb-callout p{margin:0}.gb-callout-title{font-weight:700;margin-bottom:.2rem!important}.gb-callout-icon{font-size:1.3rem;line-height:1.4}
.gb-callout-info{--gb-c:var(--gb-brand)}.gb-callout-tip{--gb-c:var(--gb-ok)}.gb-callout-warning{--gb-c:var(--gb-warn)}.gb-callout-danger{--gb-c:var(--gb-bad)}`,
};

// ---- Single image ----
const ImageSchema = Common.extend({ image: z.string().default(""), alt: z.string().default(""), caption: z.string().default(""), link: z.string().default(""), rounded: z.boolean().default(true), ratio: z.enum(["auto", "16:9", "21:9", "4:3", "1:1"]).default("auto").describe("Crop to a shape, or keep the picture as it is."), shadow: z.boolean().default(false) });
export const image: SectionDef<typeof ImageSchema> = {
  type: "image", label: "Image", category: "Content", pages: ["*"], schema: ImageSchema,
  render(s, ctx, id) {
    if (!s.image) return wrap("image", s, ctx, `<figure class="gb-fig"><div class="gb-fig-ph gb-fir-${s.ratio === "auto" ? "16x9" : s.ratio.replace(":", "x")}"><span>Choose an image in the settings.</span></div></figure>`, id);
    const d = ctx.dims(s.image); const credit = ctx.credit(s.image);
    const img = `<img class="gb-fig-img${s.rounded ? " gb-round" : ""}${s.ratio !== "auto" ? ` gb-fir-${s.ratio.replace(":", "x")}` : ""}${s.shadow ? " gb-fig-sh" : ""}" src="${ctx.img(s.image)}" alt="${esc(s.alt)}"${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">`;
    return wrap("image", s, ctx, `<figure class="gb-fig">${s.link ? `<a href="${url(s.link)}">${img}</a>` : img}${s.caption || credit ? `<figcaption>${esc(s.caption)}${credit ? `${s.caption ? " · " : ""}<span class="gb-credit-inline">${esc(credit)}</span>` : ""}</figcaption>` : ""}</figure>`, id);
  },
  css: `.gb-fig{margin:0}.gb-fig-img{display:block;width:100%;height:auto}.gb-fir-16x9{aspect-ratio:16/9;object-fit:cover}.gb-fir-21x9{aspect-ratio:21/9;object-fit:cover}.gb-fir-4x3{aspect-ratio:4/3;object-fit:cover}.gb-fir-1x1{aspect-ratio:1/1;object-fit:cover}.gb-fig-sh{box-shadow:var(--gb-shadow)}.gb-fig-ph{display:grid;place-items:center;border-radius:var(--gb-radius);background:linear-gradient(135deg,var(--gb-surface),var(--gb-line));color:var(--gb-muted)}.gb-fig-img.gb-round{border-radius:var(--gb-radius)}.gb-fig figcaption{margin-top:.6rem;color:var(--gb-muted);font-size:.9rem;text-align:center}`,
};

// ---- Link cards ----
const CardsSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Start here"), titleLevel: lvl.default(2), columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3), cardImage: CardImg,
  items: z.array(z.object({ image: z.string().default(""), title: z.string(), text: z.string().default(""), link: z.string().default("") })).min(1).max(12)
    .default([{ image: "", title: "Guides", text: "Step-by-step help.", link: "/guides/" }, { image: "", title: "Stories", text: "Longer reads.", link: "/stories/" }, { image: "", title: "Notes", text: "Quick thoughts.", link: "/notes/" }]),
});
export const cards: SectionDef<typeof CardsSchema> = {
  type: "cards", label: "Link cards", category: "Content", pages: ["*"], schema: CardsSchema,
  render(s, ctx, id) {
    const li = s.items.map((i) => { const inner = `${i.image ? `<img class="gb-lc-img" src="${ctx.img(i.image)}" alt="" loading="lazy">` : ""}<span class="gb-lc-body"><b class="gb-lc-title">${esc(i.title)}</b>${i.text ? `<span class="gb-muted">${esc(i.text)}</span>` : ""}</span>`; return `<li class="gb-card gb-lc">${i.link ? `<a class="gb-lc-link" href="${url(i.link)}">${inner}</a>` : `<span class="gb-lc-link">${inner}</span>`}</li>`; }).join("");
    return wrap("cards", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-lc-grid gb-lc-${s.columns} ${ciClass(s, ctx)}">${li}</ul>`, id);
  },
  css: `.gb-lc-grid{list-style:none;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-lc-3{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.gb-lc-2{grid-template-columns:repeat(auto-fit,minmax(20rem,1fr))}.gb-lc-4{grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))}
.gb-lc{padding:0;overflow:hidden}.gb-lc-link{display:block;color:inherit;text-decoration:none;height:100%}.gb-lc-link:hover .gb-lc-title{color:var(--gb-link)}.gb-lc-img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.gb-lc-body{display:flex;flex-direction:column;gap:.3rem;padding:1.1rem 1.25rem}`,
};

// ---- Divider ----
const DividerSchema = Common.extend({ spaceAbove: z.number().min(0).max(6).default(0.2).describe("Space above this divider, in em: 1 is the Design \u2192 Spacing size (80px on Normal). A divider starts at 0.2 so a thin line is not surrounded by a full section's worth of air."), spaceBelow: z.number().min(0).max(6).default(0.2).describe("Space below this divider, in em: 1 is the Design \u2192 Spacing size. Starts at 0.2."), style: z.enum(["line", "dots", "wave", "ornament"]).default("line"), label: z.string().default("") });
export const divider: SectionDef<typeof DividerSchema> = {
  type: "divider", label: "Divider", category: "Content", pages: ["*"], schema: DividerSchema,
  render(s, ctx, id) {
    return wrap("divider", s, ctx, s.label ? `<div class="gb-div gb-div-${s.style}" role="separator"><span${F(ctx, "label")}>${esc(s.label)}</span></div>` : `<hr class="gb-div gb-div-${s.style}">`, id);
  },
  css: `.gb-div{border:0;margin:0;color:var(--gb-muted)}hr.gb-div-line{border-top:1px solid var(--gb-line)}hr.gb-div-dots{height:1rem;text-align:center;overflow:visible}hr.gb-div-dots::before{content:"• • •";letter-spacing:.6em;color:var(--gb-muted)}
hr.gb-div-ornament{height:1.5rem;text-align:center;overflow:visible}hr.gb-div-ornament::before{content:"❦";font-size:1.4rem;color:var(--gb-muted)}hr.gb-div-wave{height:12px;background:radial-gradient(circle at 50% 0,transparent 5px,var(--gb-line) 6px,var(--gb-line) 7px,transparent 8px) 0 0/16px 12px repeat-x}
div.gb-div{display:flex;align-items:center;gap:1rem;font-size:.85rem;text-transform:uppercase;letter-spacing:.08em}div.gb-div::before,div.gb-div::after{content:"";flex:1;border-top:1px solid var(--gb-line)}div.gb-div-dots::before,div.gb-div-dots::after{border-top-style:dotted;border-top-width:3px}div.gb-div-wave::before,div.gb-div-wave::after{border-top-style:double;border-top-width:4px}`,
};

// ---- Profile / bio ----
const ProfileSchema = Common.extend({ photo: z.string().default(""), name: z.string().default("Your name"), role: z.string().default("Writer & maker"), bio: z.string().default("A few sentences about who you are and what this site is about."), linkLabel: z.string().default(""), linkUrl: z.string().default(""), linkIcon: IconField, linkIconPos: IconPosField, side: z.enum(["start", "end"]).default("start") });
export const profile: SectionDef<typeof ProfileSchema> = {
  type: "profile", label: "Profile / bio", category: "Content", pages: ["*"], schema: ProfileSchema,
  render(s, ctx, id) {
    const d = ctx.dims(s.photo);
    const ph = s.photo ? `<img class="gb-pf-photo" src="${ctx.img(s.photo)}" alt="${esc(s.name)}"${d ? ` width="${d.w}" height="${d.h}"` : ""} loading="lazy">` : "";
    return wrap("profile", s, ctx, `<div class="gb-pf gb-pf-${s.side}">${ph}<div class="gb-pf-text"><h2 class="gb-pf-name"${F(ctx, "name")}>${esc(s.name)}</h2>${s.role ? `<p class="gb-eyebrow"${F(ctx, "role")}>${esc(s.role)}</p>` : ""}<p${F(ctx, "bio")}>${esc(s.bio)}</p>${s.linkLabel ? `<p>${button({ label: s.linkLabel, url: s.linkUrl, icon: s.linkIcon, pos: s.linkIconPos })}</p>` : ""}</div></div>`, id);
  },
  css: `.gb-pf{display:flex;gap:2rem;align-items:center}.gb-pf-start{flex-direction:row}.gb-pf-end{flex-direction:row-reverse}.gb-pf-photo{width:min(14rem,38%);aspect-ratio:1;object-fit:cover;border-radius:50%;flex:none}.gb-pf-name{margin:0 0 .25rem}.gb-pf-text p{margin:.5rem 0}@media(max-width:720px){.gb-pf,.gb-pf-end{flex-direction:column;text-align:center}.gb-pf-photo{width:9rem}}`,
};

// ---- Social links ----
const SOCIALS = ["x", "mastodon", "bluesky", "threads", "instagram", "facebook", "linkedin", "youtube", "tiktok", "github", "twitch", "pinterest", "email", "website"] as const;
const SocialSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Follow along"), titleLevel: lvl.default(2), display: z.enum(["text", "icons", "both"]).default("both").describe("text: names only. icons: logos only. both: logo and name."),
  items: z.array(z.object({ network: z.enum(SOCIALS).default("website"), url: z.string().default("") })).max(10).default([{ network: "x", url: "https://x.com/" }, { network: "github", url: "https://github.com/" }]),
});
const NETWORK_NAME: Record<string, string> = { x: "X", mastodon: "Mastodon", bluesky: "Bluesky", threads: "Threads", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", youtube: "YouTube", tiktok: "TikTok", github: "GitHub", twitch: "Twitch", pinterest: "Pinterest", email: "Email", website: "Website" };
const SOCIAL_ICON: Record<string, string> = { x: "twitter", instagram: "instagram", facebook: "facebook", linkedin: "linkedin", youtube: "youtube", github: "github", twitch: "twitch", email: "mail", website: "globe", mastodon: "at-sign", bluesky: "cloud", threads: "message-circle", tiktok: "music", pinterest: "bookmark" };
export const socialLinks: SectionDef<typeof SocialSchema> = {
  type: "social-links", label: "Social links", category: "Community", pages: ["*"], schema: SocialSchema,
  render(s, ctx, id) {
    const li = s.items.filter((i) => i.url).map((i) => { const name = NETWORK_NAME[i.network]; const ic = s.display === "text" ? "" : iconSvg(SOCIAL_ICON[i.network] ?? "globe"); const tx = s.display === "icons" ? `<span class="gb-sr">${name}</span>` : name;
      return `<li><a class="gb-soc" href="${i.network === "email" && !/^mailto:/i.test(i.url) ? "mailto:" + esc(i.url) : url(i.url)}" rel="me noopener">${ic}${tx}</a></li>`; }).join("");
    return wrap("social-links", s, ctx, `${head(s, ctx)}<ul class="gb-socs gb-socd-${s.display}">${li}</ul>`, id);
  },
  css: `.gb-socs{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center}.gb-soc{display:inline-flex;align-items:center;gap:.5rem;padding:.45rem 1rem;border:1px solid var(--gb-line);border-radius:99px;color:var(--gb-text);text-decoration:none}.gb-soc:hover{border-color:var(--gb-brand);color:var(--gb-link)}.gb-soc .gb-ico{width:1.2em;height:1.2em}.gb-socd-icons .gb-soc{padding:.65rem;border-radius:50%}.gb-socd-text{--gb-socd:text}.gb-socd-both{--gb-socd:both}`,
};

// ---- Checklist ----
const ChecklistSchema = Common.extend({
  ...SecHead, marker: z.enum(["check", "dot", "arrow"]).default("check"), title: z.string().default("What's included"), titleLevel: lvl.default(2), items: z.array(z.string()).min(1).max(20).default(["Weekly essays", "Member-only posts", "Cancel any time"]), columns: z.union([z.literal(1), z.literal(2)]).default(1) });
export const checklist: SectionDef<typeof ChecklistSchema> = {
  type: "checklist", label: "Checklist", category: "Info", pages: ["*"], schema: ChecklistSchema,
  render(s, ctx, id) {
    return wrap("checklist", s, ctx, `${head(s, ctx)}<ul class="gb-ck gb-ck-${s.columns} gb-ckm-${s.marker}">${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`, id);
  },
  css: `.gb-ck{list-style:none;margin:0 auto;padding:0;max-width:40rem;display:grid;gap:.6rem}.gb-ck-1{max-width:40rem}.gb-ck-2{max-width:none;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.gb-ck li{display:flex;gap:.7rem}.gb-ck li::before{content:"✓";color:var(--gb-link);font-weight:700}.gb-ckm-dot li::before{content:"•";font-size:1.4em;line-height:1}.gb-ckm-arrow li::before{content:"→"}[dir=rtl] .gb-ckm-arrow li::before{content:"←"}.gb-ckm-check{--gb-ckm:check}`,
};

// ---- Contact details ----
const InfoSchema = Common.extend({
  ...SecHead,
  title: z.string().default("Visit or get in touch"), titleLevel: lvl.default(2),
  address: z.string().default("12 Example Street\nSpringfield"), email: z.string().default(""), phone: z.string().default(""), hours: z.string().default("Mon–Fri 9:00–17:00"),
});
export const contactInfo: SectionDef<typeof InfoSchema> = {
  type: "contact-info", label: "Contact details", category: "Info", pages: ["*"], schema: InfoSchema,
  render(s, ctx, id) {
    const nl = (t: string) => esc(t).replace(/\r?\n/g, "<br>");
    const cell = (label: string, inner: string, icon = "") => (inner ? `<div class="gb-ci-cell"><dt>${icon ? `<span class="gb-ci-ico" aria-hidden="true">${iconSvg(icon)}</span>` : ""}${label}</dt><dd>${inner}</dd></div>` : "");
    const tel = s.phone.replace(/[^\d+]/g, "");
    return wrap("contact-info", s, ctx, `${head(s, ctx)}<dl class="gb-ci">${cell("Address", s.address ? `<address>${nl(s.address)}</address>` : "", "map-pin")}${cell("Email", s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : "", "mail")}${cell("Phone", s.phone ? `<a href="tel:${esc(tel)}">${esc(s.phone)}</a>` : "", "phone")}${cell("Hours", s.hours ? nl(s.hours) : "", "clock")}</dl>`, id);
  },
  css: `.gb-ci{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1.5rem;margin:0}.gb-ci-cell{min-width:0}.gb-ci dt{display:flex;align-items:center;gap:.6rem}.gb-ci-ico{flex:none;display:inline-grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:color-mix(in srgb,var(--gb-brand) 14%,var(--gb-bg));color:var(--gb-link)}.gb-ci-ico svg{width:1.05rem;height:1.05rem}.gb-ci dd{padding-inline-start:2.6rem}.gb-ci dt{font-weight:700;color:var(--gb-link);margin-bottom:.3rem}.gb-ci dd{margin:0}.gb-ci address{font-style:normal}`,
};

// ---- Featured post (home / any page; Ghost fetches it) ----
const FeaturedSchema = Common.extend({ label: z.string().default("Featured"), showExcerpt: z.boolean().default(true), tag: TagFilter, author: AuthorFilter });
export const featuredPost: SectionDef<typeof FeaturedSchema> = {
  type: "featured-post", label: "Featured post", category: "Blog", pages: ["home", "posts", "page", "tag", "author", "error"], schema: FeaturedSchema,
  render(s, ctx, id) {
    return wrap("featured-post", s, ctx, `{{#get "posts" filter="${postFilter({ featuredOnly: true, tag: s.tag, author: s.author })}" limit="1"}}{{#foreach posts}}<article class="gb-fp">{{#if feature_image}}<a href="{{url}}" class="gb-fp-img"><img ${responsiveSrc("feature_image", "(min-width:720px) 55vw, 100vw", "l")} alt="{{#if feature_image_alt}}{{feature_image_alt}}{{else}}{{title}}{{/if}}" width="1200" height="750" loading="lazy"></a>{{/if}}<div class="gb-fp-body">${s.label ? `<p class="gb-eyebrow"${F(ctx, "label")}>${esc(s.label)}</p>` : ""}<h2 class="gb-fp-title"><a href="{{url}}">{{title}}</a></h2>${s.showExcerpt ? `<p class="gb-lead">{{excerpt words="30"}}</p>` : ""}<p class="gb-meta"><time datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></p></div></article>{{/foreach}}{{/get}}`, id);
  },
  css: `.gb-fp{display:grid;grid-template-columns:1.1fr 1fr;gap:2rem;align-items:center}.gb-fp-body{min-width:0}.gb-fp-img img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:var(--gb-radius)}.gb-fp-title{font-size:calc(2rem*var(--gb-ts,1));margin:.25rem 0 .75rem}.gb-fp-title a{color:var(--gb-text);text-decoration:none}.gb-fp-title a:hover{color:var(--gb-link)}@media(max-width:720px){.gb-fp{grid-template-columns:1fr}}`,
};

// ---- Tags ----
const TagsSchema = Common.extend({
  title: z.string().default("Browse by tag"), titleLevel: lvl.default(2), headAlign: HeadAlign, limit: z.number().int().min(3).max(30).default(12),
  layout: z.enum(["pills", "grid", "list"]).default("pills").describe("pills: a row of small tag labels. grid: a card for each tag with its picture and description. list: one row per tag, like the post feed's list."),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3).describe("Cards per row in the grid layout."),
  order: z.enum(["posts", "name"]).default("posts").describe("posts: tags with the most posts first. name: A to Z."),
  showImage: z.boolean().default(true).describe("Grid and list: the tag's picture (set in Ghost). Tags without one get a block in the tag's colour."),
  showDescription: z.boolean().default(true).describe("Grid and list: the tag's description (set in Ghost)."),
  showCount: z.boolean().default(true),
  colorStyle: z.enum(["none", "dot", "pill"]).default("pill").describe("Pills layout: use each tag's own colour from Ghost's tag settings. dot: a coloured dot. pill: a tinted, outlined label. none: plain."),
  showIcon: z.boolean().default(false).describe("Pills layout: show each tag's picture (set in Ghost) as a small round icon."),
});
export const tags: SectionDef<typeof TagsSchema> = {
  type: "tags", label: "Tags", category: "Blog", pages: ["*"], schema: TagsSchema,
  render(s, ctx, id) {
    const get = (inner: string) => `{{#get "tags" limit="all" include="count.posts" order="${s.order === "name" ? "name asc" : "count.posts desc"}"}}${inner}{{/get}}`;
    if (s.layout === "pills")
      return wrap("tags", s, ctx, `${head(s, ctx)}${get(`<ul class="gb-tp gb-tpc-${s.colorStyle}">{{#foreach tags visibility="public" limit="${s.limit}"}}${tagShown(`<li><a href="{{url}}"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}>${s.colorStyle === "dot" ? `<span class="gb-tp-dot" aria-hidden="true"></span>` : ""}${s.showIcon ? `{{#if feature_image}}<img class="gb-tp-ico" src="{{feature_image}}" alt="" width="20" height="20" loading="lazy">{{/if}}` : ""}{{name}}${s.showCount ? `{{#if count.posts}} <span class="gb-muted">{{count.posts}}</span>{{/if}}` : ""}</a></li>`)}{{/foreach}}</ul>`)}`, id);
    // Cards and rows: the tag's picture is decorative (its name is right beside it), so it carries an empty alt.
    const img = s.showImage ? `{{#if feature_image}}<img class="gb-tg-img" src="{{img_url feature_image size="m"}}" alt="" width="600" height="338" loading="lazy">{{else}}<span class="gb-tg-img gb-tg-ph" aria-hidden="true"></span>{{/if}}` : "";
    const item = `<li class="gb-tg-item"{{#if accent_color}} style="--gb-tag:{{accent_color}}"{{/if}}><a class="gb-tg-link" href="{{url}}">${img}<span class="gb-tg-body"><b class="gb-tg-name">{{name}}</b>${s.showDescription ? `{{#if description}}<span class="gb-tg-desc">{{description}}</span>{{/if}}` : ""}${s.showCount ? `{{#if count.posts}}<span class="gb-meta">{{plural count.posts empty="No posts" singular="% post" plural="% posts"}}</span>{{/if}}` : ""}</span></a></li>`;
    const cls = s.layout === "grid" ? `gb-tg-grid gb-tgc-${s.columns}` : "gb-tg-list";
    return wrap("tags", s, ctx, `${head(s, ctx)}${get(`<ul class="${cls}">{{#foreach tags visibility="public" limit="${s.limit}"}}${tagShown(item)}{{/foreach}}</ul>`)}`, id);
  },
  css: `.gb-tp{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center}.gb-tp a{display:inline-block;padding:.35rem .9rem;border:1px solid var(--gb-line);border-radius:99px;color:var(--gb-text);text-decoration:none;background:var(--gb-surface)}.gb-tp a:hover{border-color:var(--gb-brand);color:var(--gb-link)}.gb-tp a{display:inline-flex;align-items:center;gap:.4rem}
.gb-tpc-none a{text-decoration:none}.gb-tpc-dot .gb-tp-dot{width:.6rem;height:.6rem;border-radius:50%;background:var(--gb-tag,var(--gb-brand));flex:none}
.gb-tpc-pill a{background:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 14%,var(--gb-bg));border-color:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 55%,transparent)}.gb-tp-ico{width:20px;height:20px;border-radius:50%;object-fit:cover;flex:none}
.gb-tg-grid,.gb-tg-list{list-style:none;margin:0;padding:0;display:grid;gap:1.25rem}.gb-tg-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.gb-tgc-2{grid-template-columns:repeat(2,minmax(0,1fr))}.gb-tgc-3{grid-template-columns:repeat(3,minmax(0,1fr))}.gb-tgc-4{grid-template-columns:repeat(4,minmax(0,1fr))}.gb-s-tags .gb-inner{container-type:inline-size}@container(max-width:879px){.gb-tgc-4{grid-template-columns:repeat(3,minmax(0,1fr))}}@container(max-width:639px){.gb-tgc-3,.gb-tgc-4{grid-template-columns:repeat(2,minmax(0,1fr))}}@container(max-width:419px){.gb-tg-grid,.gb-tgc-2,.gb-tgc-3,.gb-tgc-4{grid-template-columns:1fr}}.gb-tg-list{grid-template-columns:1fr;gap:.75rem}
.gb-tg-item{min-width:0;overflow:hidden;background:var(--gb-surface);border-radius:var(--gb-radius);box-shadow:var(--gb-shadow);border-block-start:3px solid var(--gb-tag,var(--gb-brand))}.gb-tg-link{display:flex;flex-direction:column;height:100%;color:var(--gb-text);text-decoration:none}.gb-tg-link:hover .gb-tg-name{color:var(--gb-link)}
.gb-tg-img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;height:auto}.gb-tg-ph{background:color-mix(in srgb,var(--gb-tag,var(--gb-brand)) 22%,var(--gb-surface))}.gb-tg-body{display:flex;flex-direction:column;gap:.35rem;padding:1rem 1.25rem 1.25rem;min-width:0}.gb-tg-name{font-size:1.1rem}.gb-tg-desc{color:var(--gb-muted)}
.gb-tg-list .gb-tg-item{border-block-start:0;border-inline-start:4px solid var(--gb-tag,var(--gb-brand))}.gb-tg-list .gb-tg-link{flex-direction:row;align-items:center}.gb-tg-list .gb-tg-img{flex:none;width:7.5rem;height:5rem;aspect-ratio:auto}.gb-tg-list .gb-tg-body{padding:.75rem 1.25rem}@media(max-width:560px){.gb-tg-list .gb-tg-img{width:5rem;height:4rem}}`,
};

// ---- Table ----
const TableSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), headAlign: HeadAlign,
  header: z.string().default("Item | Detail"), rows: z.array(z.string()).max(40).default(["Delivery | 2 days", "Returns | 30 days"]),
});
export const table: SectionDef<typeof TableSchema> = {
  type: "table", label: "Table", category: "Info", pages: ["*"], schema: TableSchema,
  render(s, ctx, id) {
    const cells = (l: string) => l.split("|").slice(0, 8).map((c) => c.trim());
    const hd = s.header ? `<thead><tr>${cells(s.header).map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>` : "";
    const body = s.rows.filter((r) => r.trim()).map((r) => { const c = cells(r); return `<tr>${c.map((x, i) => (i === 0 ? `<th scope="row">${esc(x)}</th>` : `<td>${esc(x)}</td>`)).join("")}</tr>`; }).join("");
    return wrap("table", s, ctx, `${head(s, ctx)}<div class="gb-tbl-wrap" tabindex="0" role="region" aria-label="${esc(s.title || "Table")}"><table class="gb-tbl">${hd}<tbody>${body}</tbody></table></div>`, id);
  },
  css: `.gb-tbl-wrap{overflow-x:auto}.gb-tbl{width:100%;border-collapse:collapse}.gb-tbl th,.gb-tbl td{padding:.7rem .9rem;text-align:start;border-bottom:1px solid var(--gb-line)}.gb-tbl thead th{background:var(--gb-surface);font-weight:700}.gb-tbl tbody th{font-weight:600}`,
};

export const EXTRA_SECTIONS = [quote, callout, image, cards, divider, profile, socialLinks, checklist, contactInfo, featuredPost, tags, table];
