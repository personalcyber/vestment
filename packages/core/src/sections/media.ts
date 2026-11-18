import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, SecHead } from "./kit.ts";

// Five original media sections: a deck of photos you flip through, story circles that open a full-screen viewer, a record that spins while
// the audio plays, a photographer's contact sheet with grease-pencil picks, and a drag-to-turn image scrubber. Each shows its pictures
// without scripts (a grid, a link, a plain audio control) and keeps motion off for visitors who ask for less. With no picture chosen yet they
// show coloured placeholders so they look right in the editor from the start.
const PH = (i: number) => (i * 67 + 205) % 360;
const ph = (cls: string, i: number) => `<span class="${cls}" aria-hidden="true" style="--gb-ph:${PH(i)}"><b>${i + 1}</b></span>`;
const PH_CSS = (c: string) => `.${c}{display:flex;align-items:center;justify-content:center;inline-size:100%;block-size:100%;background:linear-gradient(135deg,hsl(var(--gb-ph) 75% 82%),hsl(calc(var(--gb-ph) + 45) 70% 68%));color:#1a1a1a}.${c} b{font-family:var(--gb-font-h);font-size:clamp(2rem,8vw,4rem);opacity:.55}`;
const pic = (ctx: any, ref: string, alt: string, cls: string, i: number, eager = false) => {
  const src = ctx.img(ref); if (!src) return ph(`${cls}-ph`, i); const d = ctx.dims(ref);
  return `<img class="${cls}" src="${src}" alt="${esc(alt)}"${eager ? "" : ' loading="lazy"'} decoding="async" width="${d?.w ?? 800}" height="${d?.h ?? 600}">`;
};
const ITEM = z.object({ image: z.string().default(""), alt: z.string().max(200).default(""), caption: z.string().max(120).default("") });
const sample = (caps: string[]) => caps.map((caption) => ({ image: "", alt: "", caption }));
const httpsUrl = (v: string) => (/^https?:\/\//i.test(v.trim()) ? url(v) : "");

// ---- 1. Photo deck ----
const DeckSchema = Common.extend({
  ...SecHead, title: z.string().default("A little pile of moments"), titleLevel: lvl.default(2), headAlign: z.enum(["center", "start"]).default("center"),
  items: z.array(ITEM).min(2).max(20).default(sample(["Saturday market", "First frost", "The long table", "Harbour at six", "Last light"])),
  ratio: z.enum(["landscape", "square", "portrait"]).default("landscape"), cardStyle: z.enum(["print", "plain"]).default("print").describe("print: a white photo-print border with the caption underneath. plain: the picture alone."),
  nextLabel: z.string().max(30).default("Next photo"), prevLabel: z.string().max(30).default("Back"),
});
export const photoDeck: SectionDef<typeof DeckSchema> = {
  type: "photo-deck", label: "Photo deck", category: "Media", pages: ["*"], schema: DeckSchema,
  render(s, ctx, id) {
    const cards = s.items.map((it, i) => `<li class="gb-pdk-card" data-n="${i + 1}" style="--r:${[-2.5, 3, -1, 2, -3.5, 1.5][i % 6]}"><figure class="gb-pdk-fig"><span class="gb-pdk-pic">${pic(ctx, it.image, it.alt || it.caption, "gb-pdk-img", i)}</span>${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ""}</figure></li>`).join("");
    return wrap("photo-deck", s, ctx, `${head(s, ctx)}<div class="gb-pdk gb-pdk-${s.ratio} gb-pdk-f-${s.cardStyle}" data-gb-deck><ol class="gb-pdk-stack">${cards}</ol><div class="gb-pdk-bar"><button type="button" class="gb-pdk-btn" data-gb-deck-prev>${esc(s.prevLabel)}</button><p class="gb-pdk-count" aria-live="polite"></p><button type="button" class="gb-pdk-btn gb-pdk-go" data-gb-deck-next>${esc(s.nextLabel)}</button></div></div>`, id);
  },
  css: `${PH_CSS("gb-pdk-img-ph")}.gb-pdk{max-inline-size:34rem;margin-inline:auto;overflow-x:clip;padding-inline-end:1.4rem}.gb-pdk-stack{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(10rem,1fr));gap:1rem}
.gb-pdk-fig{margin:0;display:flex;flex-direction:column;block-size:100%}.gb-pdk-pic{display:block;flex:1;min-block-size:0;overflow:hidden;background:var(--gb-surface)}.gb-pdk-img{display:block;inline-size:100%;block-size:100%;object-fit:cover}.gb-pdk-fig figcaption{padding-block:.55rem .1rem;font-family:var(--gb-font-h);font-size:.95rem;text-align:center;color:#222}
.gb-pdk-f-print .gb-pdk-card{padding:.7rem .7rem .55rem;background:#fff;box-shadow:0 10px 24px -10px rgba(0,0,0,.45),0 1px 2px rgba(0,0,0,.2)}.gb-pdk-f-plain .gb-pdk-card{border-radius:var(--gb-radius);overflow:hidden;box-shadow:0 8px 20px -10px rgba(0,0,0,.4)}.gb-pdk-f-plain figcaption{position:absolute;inset-inline:0;inset-block-end:0;padding:.6rem;background:linear-gradient(transparent,rgba(0,0,0,.65));color:#fff}
.gb-pdk-landscape .gb-pdk-card{aspect-ratio:4/3}.gb-pdk-square .gb-pdk-card{aspect-ratio:1}.gb-pdk-portrait .gb-pdk-card{aspect-ratio:3/4}.gb-pdk-bar{display:none}
.gb-pdk-js .gb-pdk-stack{display:block;position:relative;aspect-ratio:4/3;padding:0 0 .8rem}.gb-pdk-js.gb-pdk-square .gb-pdk-stack{aspect-ratio:1}.gb-pdk-js.gb-pdk-portrait .gb-pdk-stack{aspect-ratio:3/4}
.gb-pdk-js .gb-pdk-card{position:absolute;inset:0;aspect-ratio:auto;cursor:pointer;z-index:calc(40 - var(--z,0));transform:translate(calc(var(--i,0) * .55rem),calc(var(--i,0) * .45rem)) rotate(calc(var(--r,0) * 1deg));transition:transform .38s ease,opacity .38s ease}.gb-pdk-js .gb-pdk-card.is-top{transform:rotate(calc(var(--r,0) * .4deg))}
.gb-pdk-js .gb-pdk-card.is-far{opacity:0;pointer-events:none}
.gb-pdk-js .gb-pdk-card.is-out{transform:translate(110%,-8%) rotate(18deg);opacity:0}.gb-pdk-js .gb-pdk-bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-block-start:1.2rem}.gb-pdk-count{margin:0;font-size:.9rem;color:var(--gb-muted)}
.gb-pdk-btn{min-block-size:2.75rem;padding-inline:1.2rem;border:1px solid var(--gb-line);border-radius:999px;background:var(--gb-surface);color:var(--gb-text);font:inherit;font-weight:700;cursor:pointer}.gb-pdk-btn:hover{border-color:var(--gb-brand)}.gb-pdk-go{background:var(--gb-brand);border-color:var(--gb-brand);color:var(--gb-on-brand)}.gb-pdk-btn:focus-visible{outline:3px solid var(--gb-link);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.gb-pdk-js .gb-pdk-card{transition:none}}`,
};

// ---- 2. Story circles ----
const StorySchema = Common.extend({
  ...SecHead, title: z.string().default("Behind the scenes"), titleLevel: lvl.default(2), headAlign: z.enum(["center", "start"]).default("start"),
  stories: z.array(z.object({ label: z.string().max(24), cover: z.string().default(""), slides: z.array(ITEM).min(1).max(12) })).min(1).max(14)
    .default([{ label: "Studio", cover: "", slides: sample(["Where it starts", "Coffee first"]) }, { label: "Travel", cover: "", slides: sample(["Off we go", "Somewhere new", "Home again"]) }, { label: "Makers", cover: "", slides: sample(["Meet the team"]) }, { label: "Events", cover: "", slides: sample(["Doors open", "Full house"]) }, { label: "Recipes", cover: "", slides: sample(["Ingredients", "Method", "Done"]) }]),
  seconds: z.number().int().min(3).max(15).default(6).describe("How long each slide stays before moving on. Visitors who ask for less motion get no automatic advance."),
});
export const storyCircles: SectionDef<typeof StorySchema> = {
  type: "story-circles", label: "Story circles", category: "Media", pages: ["*"], schema: StorySchema,
  render(s, ctx, id) {
    const li = s.stories.map((st, i) => { const first = st.slides[0]; const href = ctx.img(first.image) || "#";
      const slides = st.slides.map((sl, k) => `<li data-src="${ctx.img(sl.image)}" data-alt="${esc(sl.alt || sl.caption)}" data-ph="${PH(i + k)}">${esc(sl.caption)}</li>`).join("");
      return `<li class="gb-stc-i"><a class="gb-stc-ring" href="${href}" data-gb-story><span class="gb-stc-disc">${pic(ctx, st.cover || first.image, st.label, "gb-stc-cover", i, true)}</span><span class="gb-stc-lab">${esc(st.label)}</span></a><ul class="gb-stc-slides" hidden>${slides}</ul></li>`; }).join("");
    return wrap("story-circles", s, ctx, `${head(s, ctx)}<ul class="gb-stc" data-gb-stories data-sec="${s.seconds}" data-t-close="${esc(ctx.t("Close"))}" data-t-prev="${esc(ctx.t("Previous"))}" data-t-next="${esc(ctx.t("Next"))}" data-t-pause="${esc(ctx.t("Pause"))}" data-t-play="${esc(ctx.t("Resume"))}">${li}</ul>`, id);
  },
  css: `${PH_CSS("gb-stc-cover-ph")}.gb-stc{list-style:none;margin:0;padding:.3rem .2rem .6rem;display:flex;gap:1.1rem;overflow-x:auto;scroll-snap-type:x proximity}.gb-stc-i{flex:none;scroll-snap-align:start}.gb-stc-slides{display:none}
.gb-stc-ring{display:flex;flex-direction:column;align-items:center;gap:.5rem;inline-size:5.6rem;text-decoration:none;color:var(--gb-text)}.gb-stc-disc{display:block;inline-size:4.9rem;block-size:4.9rem;padding:3px;border-radius:50%;background:conic-gradient(var(--gb-brand),var(--gb-link),var(--gb-brand));box-sizing:border-box}.gb-stc-disc>*{display:block;inline-size:100%;block-size:100%;border-radius:50%;object-fit:cover;border:3px solid var(--gb-bg);box-sizing:border-box;overflow:hidden}.gb-stc-disc>.gb-stc-cover-ph{display:flex}
.gb-stc-lab{font-size:.82rem;font-weight:600;text-align:center;line-height:1.2;overflow-wrap:anywhere}.gb-stc-ring:hover .gb-stc-disc{filter:brightness(1.08)}.gb-stc-ring:focus-visible{outline:3px solid var(--gb-link);outline-offset:4px;border-radius:12px}.gb-stc-ring.is-seen .gb-stc-disc{background:var(--gb-line)}
.gb-stc-dlg{inline-size:min(26rem,100vw);max-inline-size:100vw;block-size:min(46rem,100dvh);max-block-size:100dvh;padding:0;border:0;border-radius:16px;background:#111;color:#fff;overflow:hidden}.gb-stc-dlg::backdrop{background:rgba(0,0,0,.78)}
.gb-stc-bars{position:absolute;inset-block-start:.6rem;inset-inline:.7rem;display:flex;gap:4px;z-index:3}.gb-stc-bars i{flex:1;block-size:3px;border-radius:2px;background:rgba(255,255,255,.35);overflow:hidden}.gb-stc-bars b{display:block;block-size:100%;inline-size:0;background:#fff}.gb-stc-bars i.is-done b{inline-size:100%}.gb-stc-bars i.is-cur b{animation:gb-stc-fill var(--gb-stc-s,6s) linear forwards}.gb-stc-paused .gb-stc-bars i.is-cur b{animation-play-state:paused}
@keyframes gb-stc-fill{to{inline-size:100%}}.gb-stc-top{position:absolute;inset-block-start:1.2rem;inset-inline:.8rem;display:flex;align-items:center;justify-content:space-between;z-index:3;font-weight:700;text-shadow:0 1px 3px rgba(0,0,0,.6)}.gb-stc-top button{min-inline-size:2.75rem;min-block-size:2.75rem;border:0;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;font-size:1.2rem;cursor:pointer}.gb-stc-ctl{display:flex;gap:.3rem}
.gb-stc-stage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,hsl(var(--gb-ph,230) 55% 38%),hsl(calc(var(--gb-ph,230) + 45) 55% 24%))}.gb-stc-img{inline-size:100%;block-size:100%;object-fit:contain}.gb-stc-cap{position:absolute;inset-inline:0;inset-block-end:0;margin:0;padding:3rem 1.1rem 1.2rem;background:linear-gradient(transparent,rgba(0,0,0,.75));font-size:1.05rem}
.gb-stc-prev,.gb-stc-next{position:absolute;inset-block:4.6rem 5rem;inline-size:38%;border:0;background:transparent;cursor:pointer;z-index:2}.gb-stc-prev{inset-inline-start:0}.gb-stc-next{inset-inline-end:0}.gb-stc-prev:focus-visible,.gb-stc-next:focus-visible,.gb-stc-top button:focus-visible{outline:3px solid #fff;outline-offset:-3px}
@media(prefers-reduced-motion:reduce){.gb-stc-bars i.is-cur b{animation:none;inline-size:100%}}`,
};

// ---- 3. Vinyl player ----
const VinylSchema = Common.extend({
  ...SecHead, title: z.string().default(""), titleLevel: lvl.default(2), headAlign: z.enum(["center", "start"]).default("center"),
  eyebrow: z.string().max(40).default("Now spinning"), track: z.string().max(100).default("Slow Mornings"), artist: z.string().max(100).default("The Quiet Hours"), note: z.string().max(240).default("Press play on the player and the record starts to turn."),
  src: z.string().default("").describe("A link (https) to an audio file such as an MP3."), cover: z.string().default("").describe("The picture on the record's label. Leave empty for a plain brand-coloured label."),
  vinyl: z.enum(["black", "brand", "clear"]).default("black").describe("The colour of the record."), transcriptUrl: z.string().default(""), transcriptLabel: z.string().max(40).default("Read the transcript"),
});
export const vinylPlayer: SectionDef<typeof VinylSchema> = {
  type: "vinyl-player", label: "Vinyl player", category: "Media", pages: ["*"], schema: VinylSchema,
  render(s, ctx, id) {
    const src = httpsUrl(s.src); const lab = ctx.img(s.cover);
    const rec = `<div class="gb-vnl-deck" aria-hidden="true"><div class="gb-vnl-rec"><span class="gb-vnl-label">${lab ? `<img src="${lab}" alt="" width="160" height="160" loading="lazy">` : `<i>${esc((s.track || "♪").slice(0, 1))}</i>`}</span></div><span class="gb-vnl-arm"></span></div>`;
    const info = `<div class="gb-vnl-info">${s.eyebrow ? `<p class="gb-vnl-eb">${esc(s.eyebrow)}</p>` : ""}<h3 class="gb-vnl-t">${esc(s.track)}</h3>${s.artist ? `<p class="gb-vnl-ar">${esc(s.artist)}</p>` : ""}${s.note ? `<p class="gb-vnl-n">${esc(s.note)}</p>` : ""}${src ? `<audio class="gb-vnl-au" controls preload="none" src="${src}"></audio>` : `<p class="gb-vnl-n">Paste an audio file link (https) in the settings.</p>`}${s.transcriptUrl ? `<p><a href="${url(s.transcriptUrl)}">${esc(s.transcriptLabel)}</a></p>` : ""}</div>`;
    return wrap("vinyl-player", s, ctx, `${head(s, ctx)}<div class="gb-vnl gb-vnl-${s.vinyl}" data-gb-vinyl>${rec}${info}</div>`, id);
  },
  css: `.gb-vnl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:clamp(1.2rem,4vw,2.5rem);align-items:center;max-inline-size:46rem;margin-inline:auto}.gb-vnl-deck{position:relative;inline-size:clamp(9rem,28vw,15rem);aspect-ratio:1;padding:.6rem;border-radius:14px;background:var(--gb-surface);border:1px solid var(--gb-line);box-sizing:content-box}
.gb-vnl-rec{position:relative;inline-size:100%;block-size:100%;border-radius:50%;box-shadow:0 8px 20px -8px rgba(0,0,0,.6)}.gb-vnl-black .gb-vnl-rec{background:repeating-radial-gradient(circle,#1b1b1f 0 2px,#26262b 2px 4px)}.gb-vnl-info{min-width:0}.gb-vnl-brand .gb-vnl-rec{background:repeating-radial-gradient(circle,var(--gb-brand) 0 2px,color-mix(in srgb,var(--gb-brand) 80%,#000) 2px 4px)}.gb-vnl-clear .gb-vnl-rec{background:repeating-radial-gradient(circle,rgba(160,170,190,.45) 0 2px,rgba(120,130,150,.35) 2px 4px);border:1px solid var(--gb-line)}
.gb-vnl-rec::after{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 20deg,transparent 0 20%,rgba(255,255,255,.18) 25%,transparent 30% 70%,rgba(255,255,255,.14) 75%,transparent 80%)}.gb-vnl-label{position:absolute;inset:32%;border-radius:50%;overflow:hidden;background:var(--gb-brand);color:var(--gb-on-brand);display:flex;align-items:center;justify-content:center;z-index:1}.gb-vnl-label img{inline-size:100%;block-size:100%;object-fit:cover}.gb-vnl-label i{font-style:normal;font-family:var(--gb-font-h);font-weight:900;font-size:1.6rem}
.gb-vnl-label::after{content:"";position:absolute;inset:44%;border-radius:50%;background:var(--gb-bg)}.gb-vnl-arm{position:absolute;inset-block-start:.9rem;inset-inline-end:1rem;inline-size:42%;block-size:4px;border-radius:4px;background:linear-gradient(90deg,#9aa0aa,#d5d9e0);transform-origin:100% 50%;transform:rotate(-38deg);transition:transform .6s ease;z-index:2}.gb-vnl-arm::after{content:"";position:absolute;inset-inline-start:-3px;inset-block-start:-3px;inline-size:10px;block-size:10px;border-radius:2px;background:#555}
.is-playing .gb-vnl-rec{animation:gb-vnl-spin 3.2s linear infinite}.is-playing .gb-vnl-arm{transform:rotate(-12deg)}@keyframes gb-vnl-spin{to{transform:rotate(360deg)}}
.gb-vnl-eb{margin:0 0 .3rem;font-size:.75rem;font-weight:800;text-transform:uppercase;letter-spacing:.12em;color:var(--gb-link)}.gb-vnl-t{margin:0;font-family:var(--gb-font-h);font-size:clamp(1.5rem,4vw,2.2rem);line-height:1.15;overflow-wrap:anywhere}.gb-vnl-ar{margin:.2rem 0 0;font-weight:600}.gb-vnl-n{margin:.6rem 0 0;color:var(--gb-muted)}.gb-vnl-au{display:block;inline-size:100%;margin-block-start:1rem}
@media(max-width:560px){.gb-vnl{grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center}}@media(prefers-reduced-motion:reduce){.is-playing .gb-vnl-rec{animation:none}.gb-vnl-arm{transition:none}}`,
};

// ---- 4. Contact sheet ----
const SheetSchema = Common.extend({
  ...SecHead, title: z.string().default("The contact sheet"), titleLevel: lvl.default(2), headAlign: z.enum(["center", "start"]).default("start"),
  items: z.array(ITEM.extend({ pick: z.boolean().default(false).describe("Circle this frame in red grease pencil, like a photographer's favourite.") })).min(1).max(36)
    .default(sample(["Arrival", "Market", "Quiet street", "Lunch", "Rooftops", "Dusk", "Night bus", "Morning again"]).map((x, i) => ({ ...x, pick: i === 1 || i === 5 }))),
  film: z.string().max(24).default("PAN 400").describe("The film name printed along the edge."), columns: z.union([z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).default(4),
  openLabel: z.string().max(30).default("View frame"),
});
export const contactSheet: SectionDef<typeof SheetSchema> = {
  type: "contact-sheet", label: "Contact sheet", category: "Media", pages: ["*"], schema: SheetSchema,
  render(s, ctx, id) {
    const key = `gb-csh-${String(id ?? "x").replace(/[^\w-]/g, "")}`;
    const frames = s.items.map((it, i) => `<li class="gb-csh-f"><a class="gb-csh-a" href="#${key}-${i + 1}" aria-label="${esc(`${s.openLabel} ${i + 1}${it.caption ? `: ${it.caption}` : ""}`)}"><span class="gb-csh-pic">${pic(ctx, it.image, it.alt || it.caption, "gb-csh-img", i)}</span><span class="gb-csh-no" aria-hidden="true">${i + 1}</span>${it.pick ? '<svg class="gb-csh-pen" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M8 34C6 14 40 4 68 7c24 3 33 17 24 33-9 15-42 19-66 11C12 47 6 40 8 31" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>' : ""}</a></li>`).join("");
    const boxes = s.items.map((it, i) => `<div class="gb-csh-lb" id="${key}-${i + 1}" role="dialog" aria-label="${esc(it.caption || `${i + 1}`)}"><a class="gb-csh-x" href="#${key}" aria-label="${esc(ctx.t("Close"))}">&times;</a><figure class="gb-csh-big">${pic(ctx, it.image, it.alt || it.caption, "gb-csh-full", i)}${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ""}</figure></div>`).join("");
    return wrap("contact-sheet", s, ctx, `${head(s, ctx)}<div class="gb-csh gb-csh-c${s.columns}" id="${key}"><p class="gb-csh-edge" aria-hidden="true">${esc(s.film)} &#9656; ${esc(s.film)} &#9656; ${esc(s.film)} &#9656; ${esc(s.film)}</p><ol class="gb-csh-grid">${frames}</ol><p class="gb-csh-edge" aria-hidden="true">${esc(s.film)} &#9656; ${esc(s.film)} &#9656; ${esc(s.film)} &#9656; ${esc(s.film)}</p></div>${boxes}`, id);
  },
  css: `${PH_CSS("gb-csh-img-ph")}${PH_CSS("gb-csh-full-ph")}.gb-csh{padding:.8rem 1rem 1rem;background:#16161a;border-radius:6px;box-shadow:0 14px 30px -16px rgba(0,0,0,.6)}.gb-csh-edge{margin:0 0 .6rem;font-family:ui-monospace,monospace;font-size:.7rem;letter-spacing:.3em;white-space:nowrap;overflow:hidden;color:#f5a524;opacity:.9}.gb-csh-edge:last-child{margin:.6rem 0 0}
.gb-csh-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.55rem}.gb-csh-c4 .gb-csh-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.gb-csh-f{min-width:0}.gb-csh-c3 .gb-csh-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.gb-csh-c5 .gb-csh-grid{grid-template-columns:repeat(5,minmax(0,1fr))}.gb-csh-c6 .gb-csh-grid{grid-template-columns:repeat(6,minmax(0,1fr))}
.gb-csh-a{position:relative;display:block;color:var(--gb-bad);text-decoration:none}.gb-csh-pic{display:block;aspect-ratio:3/2;overflow:hidden;background:#000;outline:2px solid #000}.gb-csh-img{display:block;inline-size:100%;block-size:100%;object-fit:cover;filter:grayscale(.15)}.gb-csh-a:hover .gb-csh-img{filter:none}.gb-csh-a:focus-visible{outline:3px solid #fff;outline-offset:2px}
.gb-csh-no{position:absolute;inset-inline-end:.3rem;inset-block-end:.15rem;font-family:ui-monospace,monospace;font-size:.7rem;font-weight:700;color:#f5a524;text-shadow:0 1px 2px #000}.gb-csh-pen{position:absolute;inset:-10% -6%;inline-size:112%;block-size:120%;color:#ff4d5e;pointer-events:none;filter:drop-shadow(0 0 1px rgba(0,0,0,.6))}
.gb-csh-lb{display:none}.gb-csh-lb:target{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(0,0,0,.88)}.gb-csh-big{margin:0;max-inline-size:min(60rem,100%);display:flex;flex-direction:column;align-items:center;gap:.7rem;color:#fff}.gb-csh-full{display:block;max-inline-size:100%;max-block-size:78vh;inline-size:auto;block-size:auto;border-radius:6px}.gb-csh-full-ph{inline-size:min(34rem,90vw);aspect-ratio:3/2;block-size:auto;border-radius:6px}.gb-csh-big figcaption{font-size:1.05rem}
.gb-csh-x{position:absolute;inset-block-start:.8rem;inset-inline-end:.8rem;display:flex;align-items:center;justify-content:center;inline-size:2.9rem;block-size:2.9rem;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;font-size:1.7rem;text-decoration:none}.gb-csh-x:hover{background:rgba(255,255,255,.28)}.gb-csh-x:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media(max-width:640px){.gb-csh-grid,.gb-csh-c5 .gb-csh-grid,.gb-csh-c6 .gb-csh-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.gb-csh-c3 .gb-csh-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}`,
};

// ---- 5. Image scrubber ----
const ScrubSchema = Common.extend({
  ...SecHead, title: z.string().default("Turn it around"), titleLevel: lvl.default(2), headAlign: z.enum(["center", "start"]).default("center"),
  frames: z.array(ITEM).min(3).max(60).default(sample(["Front", "Three-quarter", "Side", "Back", "Other side"])).describe("The pictures, in order: shots from different angles, or the steps of a process."),
  hint: z.string().max(60).default("Drag the picture or use the slider"), loop: z.boolean().default(true).describe("Wrap round from the last picture to the first, like turning something through 360°."),
  spin: z.boolean().default(false).describe("Play through the pictures once when the section scrolls into view (not for visitors who ask for less motion)."), showCaption: z.boolean().default(true),
  ratio: z.enum(["landscape", "square", "portrait"]).default("landscape"),
});
export const imageScrubber: SectionDef<typeof ScrubSchema> = {
  type: "image-scrubber", label: "Image scrubber", category: "Media", pages: ["*"], schema: ScrubSchema,
  render(s, ctx, id) {
    const fr = s.frames.map((f, i) => `<li class="gb-isc-fr${i === 0 ? " is-on" : ""}" data-cap="${esc(f.caption)}">${pic(ctx, f.image, f.alt || f.caption, "gb-isc-img", i, i === 0)}${f.caption ? `<span class="gb-isc-fc">${esc(f.caption)}</span>` : ""}</li>`).join("");
    return wrap("image-scrubber", s, ctx, `${head(s, ctx)}<div class="gb-isc gb-isc-${s.ratio}" data-gb-scrub${s.loop ? " data-loop" : ""}${s.spin ? " data-spin" : ""}><ol class="gb-isc-stage">${fr}</ol><div class="gb-isc-ui"><input class="gb-isc-range" type="range" min="0" max="${s.frames.length - 1}" step="1" value="0" aria-label="${esc(s.hint)}"><p class="gb-isc-hint">${esc(s.hint)}</p>${s.showCaption ? `<p class="gb-isc-cap" aria-live="polite">${esc(s.frames[0]?.caption ?? "")}</p>` : ""}</div></div>`, id);
  },
  css: `${PH_CSS("gb-isc-img-ph")}.gb-isc{max-inline-size:40rem;margin-inline:auto}.gb-isc-stage{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));gap:.7rem}.gb-isc-landscape .gb-isc-fr{aspect-ratio:4/3}.gb-isc-fr{position:relative;aspect-ratio:4/3;border-radius:var(--gb-radius);overflow:hidden;background:var(--gb-surface)}.gb-isc-square .gb-isc-fr{aspect-ratio:1}.gb-isc-portrait .gb-isc-fr{aspect-ratio:3/4}
.gb-isc-img{display:block;inline-size:100%;block-size:100%;object-fit:cover}.gb-isc-fc{position:absolute;inset-inline:0;inset-block-end:0;padding:.35rem .6rem;font-size:.8rem;background:rgba(0,0,0,.6);color:#fff}.gb-isc-ui{display:none}
.gb-isc-js .gb-isc-stage{display:block;position:relative;aspect-ratio:4/3;border-radius:calc(var(--gb-radius)*1.5);overflow:hidden;cursor:ew-resize;touch-action:pan-y;user-select:none;box-shadow:0 12px 28px -14px rgba(0,0,0,.5)}.gb-isc-js.gb-isc-square .gb-isc-stage{aspect-ratio:1}.gb-isc-js.gb-isc-portrait .gb-isc-stage{aspect-ratio:3/4}
.gb-isc-js .gb-isc-fr{position:absolute;inset:0;aspect-ratio:auto;border-radius:0;visibility:hidden}.gb-isc-js .gb-isc-fr.is-on{visibility:visible}.gb-isc-js .gb-isc-fc{display:none}.gb-isc-js .gb-isc-ui{display:block;margin-block-start:1rem;text-align:center}
.gb-isc-range{inline-size:100%;accent-color:var(--gb-brand);min-block-size:2.75rem;cursor:pointer}.gb-isc-hint{margin:.1rem 0 0;font-size:.85rem;color:var(--gb-muted)}.gb-isc-cap{margin:.4rem 0 0;font-family:var(--gb-font-h);font-size:1.15rem;min-block-size:1.5em}`,
};

export const MEDIA_SECTIONS: SectionDef<any>[] = [photoDeck, storyCircles, vinylPlayer, contactSheet, imageScrubber];
