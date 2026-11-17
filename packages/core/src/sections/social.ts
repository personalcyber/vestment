import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, F } from "./helpers.ts";
import { esc, url } from "../util.ts";

const lvl = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const head = (s: any, ctx: any) => (s.title ? `<h${s.titleLevel} class="gb-title gb-align-center"${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>` : "");

const TestimonialsSchema = Common.extend({
  title: z.string().default("What readers say"), titleLevel: lvl.default(2),
  items: z.array(z.object({ quote: z.string(), name: z.string(), role: z.string().default(""), avatar: z.string().default("") })).max(12)
    .default([{ quote: "The best newsletter I read all week.", name: "Sam Lee", role: "Designer", avatar: "" }, { quote: "Clear, kind and useful.", name: "Priya N.", role: "Founder", avatar: "" }]),
});
export const testimonials: SectionDef<typeof TestimonialsSchema> = {
  type: "testimonials", label: "Testimonials", category: "Content", pages: ["*"], schema: TestimonialsSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="gb-card"><blockquote>${esc(i.quote)}</blockquote><p class="gb-who">${i.avatar ? `<img src="${ctx.img(i.avatar)}" alt="" width="40" height="40" loading="lazy">` : ""}<span><b>${esc(i.name)}</b>${i.role ? `<br><span class="gb-muted">${esc(i.role)}</span>` : ""}</span></p></li>`).join("");
    return wrap("testimonials", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-cols-${Math.min(3, Math.max(1, s.items.length))}">${items}</ul>`, id);
  },
  css: `.gb-card blockquote{margin:0 0 1rem;font-size:1.05rem}.gb-who{display:flex;gap:.75rem;align-items:center;margin:0}.gb-who img{border-radius:50%;object-fit:cover}`,
};

const StatsSchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2),
  items: z.array(z.object({ value: z.string(), label: z.string() })).min(1).max(6).default([{ value: "12k", label: "Subscribers" }, { value: "240", label: "Posts" }, { value: "98%", label: "Open rate" }]),
});
export const stats: SectionDef<typeof StatsSchema> = {
  type: "stats", label: "Stats", category: "Content", pages: ["*"], schema: StatsSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li><span class="gb-stat">${esc(i.value)}</span><span class="gb-muted">${esc(i.label)}</span></li>`).join("");
    return wrap("stats", s, ctx, `${head(s, ctx)}<ul class="gb-stats">${items}</ul>`, id);
  },
  css: `.gb-stats{display:flex;flex-wrap:wrap;gap:2rem;justify-content:center;list-style:none;margin:0;padding:0;text-align:center}.gb-stats li{display:flex;flex-direction:column}.gb-stat{font-size:2.5rem;font-weight:700;font-family:var(--gb-font-h);color:var(--gb-brand)}`,
};

const LogosSchema = Common.extend({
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
  title: z.string().default("How it works"), titleLevel: lvl.default(2),
  items: z.array(z.object({ title: z.string(), text: z.string().default("") })).min(1).max(8).default([{ title: "Subscribe", text: "Enter your email." }, { title: "Confirm", text: "Click the link we send." }, { title: "Read", text: "New posts arrive in your inbox." }]),
});
export const steps: SectionDef<typeof StepsSchema> = {
  type: "steps", label: "Steps", category: "Content", pages: ["*"], schema: StepsSchema,
  render(s, ctx, id) {
    const items = s.items.map((i) => `<li class="gb-step"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join("");
    return wrap("steps", s, ctx, `${head(s, ctx)}<ol class="gb-steps">${items}</ol>`, id);
  },
  css: `.gb-steps{counter-reset:s;list-style:none;margin:0;padding:0;display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}
.gb-step{counter-increment:s;padding:1.25rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius)}.gb-step::before{content:counter(s);display:inline-grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:var(--gb-brand);color:var(--gb-on-brand);font-weight:700}.gb-step p{color:var(--gb-muted);margin:0}`,
};

const NewsletterSchema = Common.extend({
  title: z.string().default("Get new posts by email"), titleLevel: lvl.default(2), text: z.string().default(""),
  placeholder: z.string().default("you@example.com"), buttonLabel: z.string().default("Subscribe"), success: z.string().default("Check your inbox to confirm."),
  label: z.string().regex(/^[A-Za-z0-9 _-]{0,40}$/).default("newsletter-section"),
});
export const newsletter: SectionDef<typeof NewsletterSchema> = {
  type: "newsletter", label: "Newsletter sign-up", category: "Conversion", pages: ["*"], schema: NewsletterSchema,
  render(s, ctx, id) {
    // Ghost's own members form (data-members-form): works with no dependency on the editor (NFR-02).
    const form = `<form class="gb-form" data-members-form="subscribe"${s.label ? ` data-members-label="${esc(s.label)}"` : ""}><label class="gb-sr" for="gb-email-${id ?? "x"}">Email</label><input id="gb-email-${id ?? "x"}" data-members-email type="email" required placeholder="${esc(s.placeholder)}" autocomplete="email"><button class="gb-btn" type="submit"><span class="gb-idle">${esc(s.buttonLabel)}</span><span class="gb-busy">…</span></button><p class="gb-ok">${esc(s.success)}</p><p class="gb-err" data-members-error></p></form>`;
    return wrap("newsletter", s, ctx, `<div class="gb-cta"><h${s.titleLevel}${F(ctx, "title")}>${esc(s.title)}</h${s.titleLevel}>${s.text ? `<p${F(ctx, "text")}>${esc(s.text)}</p>` : ""}${form}</div>`, id);
  },
  css: `.gb-form{display:flex;gap:.5rem;max-width:28rem;margin:1rem auto;flex-wrap:wrap}.gb-form input{flex:1;min-width:12rem;padding:.65rem .8rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg);color:var(--gb-text)}
.gb-ok,.gb-err,.gb-busy{display:none;width:100%;margin:0}.gb-form.success .gb-ok{display:block;color:var(--gb-brand)}.gb-form.error .gb-err{display:block;color:#dc2626}.gb-form.loading .gb-idle{display:none}.gb-form.loading .gb-busy{display:inline}`,
};

const GallerySchema = Common.extend({
  title: z.string().default(""), titleLevel: lvl.default(2), columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  lightbox: z.boolean().default(true),
  items: z.array(z.object({ image: z.string(), alt: z.string().default("") })).max(24).default([]),
});
export const gallery: SectionDef<typeof GallerySchema> = {
  type: "gallery", label: "Image gallery", category: "Content", pages: ["*"], schema: GallerySchema,
  render(s, ctx, id) {
    const items = s.items.filter((i) => ctx.img(i.image)).map((i) => {
      const d = ctx.dims(i.image); const img = `<img src="${ctx.img(i.image)}" alt="${esc(i.alt)}" loading="lazy" decoding="async" width="${d?.w ?? 600}" height="${d?.h ?? 400}">`;
      return `<li>${s.lightbox ? `<a class="gb-lb" href="${ctx.img(i.image)}" data-gb-lb>${img}</a>` : img}</li>`;
    }).join("");
    return wrap("gallery", s, ctx, `${head(s, ctx)}<ul class="gb-grid gb-cols-${s.columns} gb-gallery"${s.lightbox ? " data-gb-lightbox" : ""}>${items || `<li class="gb-muted">Add images in the settings panel.</li>`}</ul>`, id);
  },
  css: `.gb-gallery li{list-style:none}.gb-gallery img{width:100%;height:auto;aspect-ratio:3/2;object-fit:cover;border-radius:var(--gb-radius)}.gb-lb{display:block;cursor:zoom-in}
.gb-lightbox{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center}.gb-lightbox figure{margin:0;max-width:92vw;max-height:92vh;display:flex;flex-direction:column;align-items:center;gap:.6rem}.gb-lightbox img{max-width:92vw;max-height:84vh;width:auto;height:auto;object-fit:contain;border-radius:4px}.gb-lightbox figcaption{color:#e5e7eb;font-size:.9rem;text-align:center}
.gb-lb-btn{position:absolute;background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:50%;width:2.75rem;height:2.75rem;font-size:1.5rem;cursor:pointer}.gb-lb-btn:hover,.gb-lb-btn:focus-visible{background:rgba(255,255,255,.28);outline:2px solid #fff}.gb-lb-close{top:1rem;inset-inline-end:1rem}.gb-lb-prev{inset-inline-start:1rem;top:50%}.gb-lb-next{inset-inline-end:1rem;top:50%}`,
};
