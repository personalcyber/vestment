import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F, btnParts, IconField, IconPosField, portalSignup } from "./helpers.ts";
import { head, SecHead } from "./kit.ts";
import { esc, url } from "../util.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const TestimonialsSchema = Common.extend({
  ...SecHead,
  title: z.string().default("What readers say"), titleLevel: lvl.default(2),
  layout: z.enum(["cards", "big", "plain"]).default("cards").describe("cards: a card for each. big: one large centred quote at a time layout, stacked. plain: quotes with a quotation mark, no card."),
  quoteMark: z.boolean().default(false).describe("A large opening quotation mark on each."), showStars: z.boolean().default(false).describe("Show each person's star rating (set below)."),
  items: z.array(z.object({ quote: z.string(), name: z.string(), role: z.string().default(""), avatar: z.string().default(""), stars: z.number().int().min(0).max(5).default(5) })).max(12)
    .default([{ quote: "The best newsletter I read all week.", name: "Sam Lee", role: "Designer", avatar: "", stars: 5 }, { quote: "Clear, kind and useful.", name: "Priya N.", role: "Founder", avatar: "", stars: 5 }]),
});
export const testimonials: SectionDef<typeof TestimonialsSchema> = {
  type: "testimonials", label: "Testimonials", category: "Community", pages: ["*"], schema: TestimonialsSchema,
  render(s, ctx, id) {
    const who = (i: (typeof s.items)[number]) => `<p class="gb-who">${i.avatar ? `<img src="${ctx.img(i.avatar)}" alt="" width="44" height="44" loading="lazy">` : `<span class="gb-who-ini" aria-hidden="true">${esc(i.name.slice(0, 1))}</span>`}<span><b>${esc(i.name)}</b>${i.role ? `<br><span class="gb-muted">${esc(i.role)}</span>` : ""}</span></p>`;
    const stars = (i: (typeof s.items)[number]) => s.showStars && i.stars ? `<span class="gb-tm-stars" role="img" aria-label="${i.stars} / 5">${"★".repeat(i.stars)}<span class="gb-tm-off">${"★".repeat(5 - i.stars)}</span></span>` : "";
    const items = s.items.map((i) => `<li class="${s.layout === "cards" ? "gb-card " : ""}gb-tm${s.quoteMark ? " gb-tm-q" : ""}">${stars(i)}<blockquote>${esc(i.quote)}</blockquote>${who(i)}</li>`).join("");
    return wrap("testimonials", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-tml-${s.layout} gb-cols-${s.layout === "big" ? 1 : Math.min(3, Math.max(1, s.items.length))}">${items}</ul>`, id);
  },
  css: `.gb-card blockquote{margin:0 0 1rem;font-size:1.05rem}.gb-who{display:flex;gap:.75rem;align-items:center;margin:0}.gb-who img,.gb-who-ini{width:44px;height:44px;border-radius:50%;object-fit:cover;flex:none}.gb-who-ini{display:grid;place-items:center;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}
.gb-tm{list-style:none;display:flex;flex-direction:column}.gb-tm blockquote{margin:0 0 1rem;flex:1}.gb-tm-stars{color:var(--gb-text);letter-spacing:.1em;margin-bottom:.5rem}.gb-tm-off{color:var(--gb-line)}.gb-tm-q{position:relative}.gb-tm-q blockquote::before{content:"“";display:block;font-family:var(--gb-font-h);font-size:3rem;line-height:.8;color:var(--gb-brand);margin-bottom:.25rem}
.gb-tml-big{max-width:46rem;margin-inline:auto}.gb-tml-big .gb-tm{text-align:center;align-items:center}.gb-tml-big blockquote{font-size:calc(1.5rem*var(--gb-ts,1));font-family:var(--gb-font-h);line-height:1.35}.gb-tml-plain .gb-tm blockquote{font-size:1.1rem}.gb-tml-cards{--gb-tml:cards}`,
};

const StatsSchema = Common.extend({
  ...SecHead,
  title: z.string().default(""), titleLevel: lvl.default(2),
  layout: z.enum(["inline", "cards", "dividers"]).default("inline").describe("inline: big numbers in a row. cards: each in a card. dividers: a line between them."),
  size: z.enum(["normal", "large"]).default("normal"),
  items: z.array(z.object({ value: z.string(), label: z.string(), note: z.string().max(80).default("") })).min(1).max(6).default([{ value: "12k", label: "Subscribers", note: "" }, { value: "240", label: "Posts", note: "" }, { value: "98%", label: "Open rate", note: "" }]),
});
export const stats: SectionDef<typeof StatsSchema> = {
  type: "stats", label: "Stats", category: "Features", pages: ["*"], schema: StatsSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="${s.layout === "cards" ? "gb-card " : ""}gb-st"><span class="gb-stat">${esc(i.value)}</span><span class="gb-st-label gb-muted">${esc(i.label)}</span>${i.note ? `<span class="gb-st-note gb-muted">${esc(i.note)}</span>` : ""}</li>`).join("");
    return wrap("stats", s, ctx, `${head(s, ctx)}<ul class="gb-stats gb-stl-${s.layout} gb-sts-${s.size}">${items}</ul>`, id);
  },
  css: `.gb-stats{display:flex;flex-wrap:wrap;gap:2rem 3rem;justify-content:center;list-style:none;margin:0;padding:0;text-align:center}.gb-stats li{display:flex;flex-direction:column;gap:.15rem}.gb-stat{font-size:2.5rem;font-weight:700;font-family:var(--gb-font-h);color:var(--gb-link);line-height:1.1}.gb-sts-large .gb-stat{font-size:3.6rem}.gb-st-label{font-size:1rem}.gb-st-note{font-size:.85rem}
.gb-stl-inline{row-gap:2rem}.gb-sts-normal{--gb-sts:normal}.gb-stl-cards{gap:1rem}.gb-stl-cards .gb-st{flex:1 1 10rem;padding:1.25rem 1rem}.gb-stl-dividers{gap:0}.gb-stl-dividers .gb-st{padding:.5rem 2rem}.gb-stl-dividers .gb-st+.gb-st{border-inline-start:1px solid var(--gb-line)}@media(max-width:720px){.gb-stl-dividers .gb-st{padding:.5rem 1rem}}`,
};

const LogosSchema = Common.extend({
  ...SecHead,
  title: z.string().default("As seen in"), titleLevel: lvl.default(2),
  grayscale: z.boolean().default(true),
  items: z.array(z.object({ name: z.string(), image: z.string().default(""), url: z.string().default("") })).max(12).default([{ name: "Acme", image: "", url: "" }, { name: "Globex", image: "", url: "" }, { name: "Initech", image: "", url: "" }]),
});
export const logos: SectionDef<typeof LogosSchema> = {
  type: "logos", label: "Logo cloud", category: "Content", pages: ["*"], schema: LogosSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => {
      const inner = i.image ? `<img src="${ctx.img(i.image)}" alt="${esc(i.name)}" height="32" loading="lazy">` : `<span>${esc(i.name)}</span>`;
      return `<li>${i.url ? `<a href="${url(i.url)}" rel="noopener">${inner}</a>` : inner}</li>`;
    }).join("");
    return wrap("logos", s, ctx, `${head(s, ctx)}<ul class="gb-logos${s.grayscale ? " gb-gray" : ""}">${items}</ul>`, id);
  },
  css: `.gb-logos{display:flex;flex-wrap:wrap;gap:2rem 3rem;justify-content:center;align-items:center;list-style:none;margin:0;padding:0;font-weight:700;color:var(--gb-muted)}.gb-logos img{height:32px;width:auto}.gb-gray img{filter:grayscale(1);opacity:.7}[data-theme=dark] .gb-gray img{filter:grayscale(1) invert(1)}`,
};

const StepsSchema = Common.extend({
  ...SecHead,
  title: z.string().default("How it works"), titleLevel: lvl.default(2),
  layout: z.enum(["cards", "line", "vertical"]).default("cards").describe("cards: a card for each step. line: numbered circles joined by a line. vertical: a numbered list down the page."),
  items: z.array(z.object({ title: z.string(), text: z.string().default("") })).min(1).max(8).default([{ title: "Subscribe", text: "Enter your email." }, { title: "Confirm", text: "Click the link we send." }, { title: "Read", text: "New posts arrive in your inbox." }]),
});
export const steps: SectionDef<typeof StepsSchema> = {
  type: "steps", label: "Steps", category: "Features", pages: ["*"], schema: StepsSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="gb-step"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join("");
    return wrap("steps", s, ctx, `${head(s, ctx)}<ol class="gb-steps gb-stp-${s.layout}">${items}</ol>`, id);
  },
  css: `.gb-steps{counter-reset:s;list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}
.gb-step{counter-increment:s;padding:1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-step::before{content:counter(s);display:inline-grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}.gb-step p{color:var(--gb-muted);margin:0}.gb-step h3{margin:.6rem 0 .3rem}
.gb-stp-cards{--gb-stp:cards}.gb-stp-line .gb-step{border:0;padding:0;position:relative;text-align:center}.gb-stp-line .gb-step::before{position:relative;z-index:1;width:2.5rem;height:2.5rem}.gb-stp-line .gb-step::after{content:"";position:absolute;inset-block-start:1.25rem;inset-inline-start:calc(50% + 1.5rem);inset-inline-end:calc(-50% + 1.5rem);height:2px;background:var(--gb-line)}.gb-stp-line .gb-step:last-child::after{display:none}
.gb-stp-vertical{grid-template-columns:1fr;max-width:40rem;margin-inline:auto;gap:0}.gb-stp-vertical .gb-step{border:0;border-radius:0;display:grid;grid-template-columns:2.5rem 1fr;gap:0 1rem;padding:0 0 1.5rem;position:relative}.gb-stp-vertical .gb-step::before{grid-row:1/3;width:2.5rem;height:2.5rem}.gb-stp-vertical .gb-step::after{content:"";position:absolute;inset-inline-start:1.2rem;inset-block:2.75rem 0;width:2px;background:var(--gb-line)}.gb-stp-vertical .gb-step:last-child::after{display:none}.gb-stp-vertical .gb-step h3{margin:.4rem 0 .2rem}
@media(max-width:720px){.gb-stp-line .gb-step::after{display:none}.gb-stp-line .gb-step{text-align:start}}`,
};

const NewsletterSchema = Common.extend({
  eyebrow: z.string().max(60).default(""),
  title: z.string().default("Get new posts by email"), titleLevel: lvl.default(2), text: z.string().default(""),
  placeholder: z.string().default("you@example.com").describe("@unused"), buttonLabel: z.string().default("Subscribe"), buttonIcon: IconField, buttonIconPos: IconPosField, success: z.string().default("Check your inbox to confirm.").describe("@unused"),
  label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("newsletter-section").describe("@unused"),
  layout: z.enum(["center", "split", "panel"]).default("center").describe("center: centred. split: the words on the left, the sign-up form on the right. panel: centred inside a tinted, rounded panel."),
  typed: z.string().max(400).default("").describe("Optional: one ending per line. The text line is then typed out with each ending after it, like \u201cGet the latest updates delivered right to your\u201d + inbox / phone / door. Shows the first ending when motion is off."),
  note: z.string().max(160).default("").describe("A small line under the form, like “No spam. Unsubscribe any time.”"),
});
export const newsletter: SectionDef<typeof NewsletterSchema> = {
  type: "newsletter", label: "Newsletter sign-up", category: "Conversion", pages: ["*"], schema: NewsletterSchema,
  render(s, ctx, id) {
    // Ghost's own members form (data-members-form): works with no dependency on the editor (NFR-02).
    const form = portalSignup("", s.buttonLabel, s.buttonIcon, s.buttonIconPos);
    return wrap("newsletter", s, ctx, `<div class="gb-cta gb-ctl-${s.layout}"><div class="gb-cta-copy">${s.eyebrow ? `<p class="gb-eyebrow"${F(ctx, "eyebrow")}>${esc(s.eyebrow)}</p>` : ""}<h${s.titleLevel}${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? (() => { const ws = s.typed.split("\n").map((w) => w.replace(/[|]/g, " ").trim()).filter(Boolean).slice(0, 8); return ws.length ? `<p class="gb-nl-typed"><span class="gb-sr">${esc(s.text)} ${esc(ws.join(", "))}</span><span aria-hidden="true"><span${F(ctx, "text")}>${esc(s.text)}</span> <span class="gb-nl-tw" data-gb-type="${esc(ws.join("|"))}" data-speed="normal">${esc(ws[0])}</span><span class="gb-nl-caret"></span></span></p>` : `<p${F(ctx, "text")}>${esc(s.text)}</p>`; })() : ""}</div><div class="gb-nl-action">${form}${s.note ? `<p class="gb-nl-note gb-meta"${F(ctx, "note")}>${esc(s.note)}</p>` : ""}</div></div>`, id);
  },
  css: `.gb-nl-typed{min-block-size:1.6em}.gb-nl-tw{color:var(--gb-link)}.gb-nl-caret{display:inline-block;inline-size:.07em;block-size:.95em;margin-inline:.06em;vertical-align:-.1em;background:currentColor;animation:gb-nltw 1s steps(1) infinite}@keyframes gb-nltw{50%{opacity:0}}@media(prefers-reduced-motion:reduce){.gb-nl-caret{animation:none}}.gb-nl-action{min-width:0}.gb-nl-action .gb-form{margin-inline:auto}.gb-ctl-split .gb-nl-action{flex:1 1 22rem;max-width:32rem}.gb-ctl-split .gb-nl-action .gb-form{margin-inline:0;text-align:start}.gb-nl-note{margin:.6rem 0 0;text-align:center}.gb-ctl-split .gb-nl-note{text-align:start}`,
};

/** The picture viewer opened by the theme script from any [data-gb-lightbox] list (shared by every section that offers it). */
export const LIGHTBOX_CSS = `.gb-gallery li{list-style:none}.gb-gallery img{width:100%;height:auto;aspect-ratio:3/2;object-fit:cover;border-radius:var(--gb-radius)}.gb-lb{display:block;cursor:zoom-in}
.gb-lightbox{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center}.gb-lightbox figure{margin:0;max-width:92vw;max-height:92vh;display:flex;flex-direction:column;align-items:center;gap:.6rem}.gb-lightbox img{max-width:92vw;max-height:84vh;width:auto;height:auto;object-fit:contain;border-radius:4px}.gb-lightbox figcaption{color:#e5e7eb;font-size:.9rem;text-align:center}
.gb-lb-btn{position:absolute;background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:50%;width:2.75rem;height:2.75rem;font-size:1.5rem;cursor:pointer}.gb-lb-btn:hover,.gb-lb-btn:focus-visible{background:rgba(255,255,255,.28);outline:2px solid #fff}.gb-lb-close{top:1rem;inset-inline-end:1rem}.gb-lb-prev{inset-inline-start:1rem;top:50%}.gb-lb-next{inset-inline-end:1rem;top:50%}`;

const GallerySchema = Common.extend({
  ...SecHead,
  title: z.string().default(""), titleLevel: lvl.default(2), columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  lightbox: z.boolean().default(true),
  ratio: z.enum(["landscape", "square", "portrait", "wide"]).default("landscape").describe("Shape of each picture: landscape 3:2, square, portrait 4:5 or wide 16:9."), gap: z.enum(["small", "normal", "large"]).default("normal"), captions: z.boolean().default(false).describe("Show each picture's caption under it."),
  items: z.array(z.object({ image: z.string(), alt: z.string().default(""), caption: z.string().max(120).default("") })).max(24).default([]),
});
export const gallery: SectionDef<typeof GallerySchema> = {
  type: "gallery", label: "Image gallery", category: "Content", pages: ["*"], schema: GallerySchema,
  render(s, ctx, id) {
    const items = s.items.filter((i) => ctx.img(i.image)).map((i) => {
      const d = ctx.dims(i.image); const img = `<img src="${ctx.img(i.image)}" alt="${esc(i.alt)}" loading="lazy" decoding="async" width="${d?.w ?? 600}" height="${d?.h ?? 400}">`;
      const cr = ctx.credit(i.image); return `<li>${s.lightbox ? `<a class="gb-lb" href="${ctx.img(i.image)}" data-gb-lb${cr ? ` data-credit="${esc(cr)}"` : ""}>${img}</a>` : img}${s.captions && i.caption ? `<p class="gb-gal-cap">${esc(i.caption)}</p>` : ""}${cr ? `<p class="gb-credit">${esc(cr)}</p>` : ""}</li>`;
    }).join("");
    const empty = ctx.preview ? Array.from({ length: s.columns * 2 }, () => `<li><span class="gb-gal-ph" aria-hidden="true"></span></li>`).join("") + `<li class="gb-gal-hint gb-muted">Add images in the settings panel.</li>` : "";
    return wrap("gallery", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-cols-${s.columns} gb-gallery gb-gar-${s.ratio} gb-gag-${s.gap}"${s.lightbox ? " data-gb-lightbox" : ""}>${items || empty}</ul>`, id);
  },
  css: LIGHTBOX_CSS + `.gb-gar-landscape img,.gb-gar-landscape .gb-gal-ph{aspect-ratio:3/2}.gb-gar-square img,.gb-gar-square .gb-gal-ph{aspect-ratio:1/1}.gb-gar-portrait img,.gb-gar-portrait .gb-gal-ph{aspect-ratio:4/5}.gb-gar-wide img,.gb-gar-wide .gb-gal-ph{aspect-ratio:16/9}.gb-gag-small{gap:.5rem}.gb-gag-normal{gap:1rem}.gb-gag-large{gap:1.75rem}
.gb-gal-ph{display:block;width:100%;border-radius:var(--gb-radius);background:linear-gradient(135deg,var(--gb-surface),var(--gb-line))}.gb-gal-cap{margin:.4rem 0 0;font-size:.9rem;color:var(--gb-muted)}.gb-gal-hint{grid-column:1/-1;text-align:center}`,
};
