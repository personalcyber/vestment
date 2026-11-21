import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, button } from "./helpers.ts";
import { esc, url } from "../util.ts";
import { head, lvl, HeadAlign } from "./kit.ts";
import { evalFormula } from "../calc.ts";

// Interactive tools: a calculator, a find-your-fit quiz and image hotspots. Visitors' answers and inputs never leave the page.
const num = (n: number) => (Number.isFinite(n) ? String(n) : "0");
const fmt = (n: number, dec: number) => n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });

// ---- Calculator ----
const InputZ = z.object({
  label: z.string().max(60).default("Amount"), kind: z.enum(["slider", "number", "choice"]).default("number"),
  min: z.number().default(0), max: z.number().default(100), step: z.number().positive().default(1), default: z.number().default(1),
  prefix: z.string().max(8).default(""), suffix: z.string().max(12).default(""),
  options: z.array(z.string().max(80)).max(12).default([]).describe("Choice only: one option per line as Label = value, for example Standard = 90."),
});
const OutputZ = z.object({
  label: z.string().max(60).default("Result"), formula: z.string().max(200).default("a"),
  prefix: z.string().max(8).default(""), suffix: z.string().max(12).default(""), decimals: z.number().int().min(0).max(4).default(0),
});
const CalcSchema = Common.extend({
  title: z.string().default("Estimate your trip"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  intro: z.string().max(300).default("Move the sliders to see a quick estimate."),
  inputs: z.array(InputZ).min(1).max(6).default([
    { label: "Guests", kind: "slider", min: 1, max: 20, step: 1, default: 4, prefix: "", suffix: "", options: [] },
    { label: "Nights", kind: "number", min: 1, max: 30, step: 1, default: 3, prefix: "", suffix: "", options: [] },
    { label: "Room", kind: "choice", min: 0, max: 100, step: 1, default: 140, prefix: "$", suffix: "", options: ["Standard = 90", "Deluxe = 140"] },
  ]).describe("Up to six inputs. They are called a, b, c, d, e and f in the order listed; use those names in the formulas."),
  outputs: z.array(OutputZ).min(1).max(3).default([{ label: "Estimated total", formula: "ceil(a / 2) * b * c", prefix: "$", suffix: "", decimals: 0 }])
    .describe("Formulas use the input names, numbers, + - * / ( ) and min, max, round, ceil, floor, abs. A formula that cannot be worked out shows a dash."),
  note: z.string().max(200).default("An estimate only; the final price is confirmed when you book."),
  buttonLabel: z.string().default("Book now"), buttonUrl: z.string().default("#/portal/signup"),
});
export const calculator: SectionDef<typeof CalcSchema> = {
  type: "calculator", label: "Calculator", category: "Conversion", pages: ["*"], schema: CalcSchema,
  render(s, ctx, id) {
    const names = "abcdef"; const vars: Record<string, number> = {};
    const controls = s.inputs.map((i, n) => {
      const v = names[n]; const opts = i.kind === "choice" ? i.options.map((l) => { const m = /^(.*?)\s*=\s*(-?[0-9.]+)\s*$/.exec(l.trim()); return m ? { label: m[1] || m[2], value: Number(m[2]) } : null; }).filter((o): o is { label: string; value: number } => !!o && Number.isFinite(o.value)) : [];
      const chosen = i.kind === "choice" ? (opts.find((o) => o.value === i.default) ?? opts[0]) : undefined;
      vars[v] = i.kind === "choice" ? chosen?.value ?? 0 : Math.min(Math.max(i.default, Math.min(i.min, i.max)), Math.max(i.min, i.max));
      const attrs = `class="gb-calc-c" data-var="${v}" data-pre="${esc(i.prefix)}" data-suf="${esc(i.suffix)}"`;
      const control = i.kind === "choice" ? `<select ${attrs}>${opts.map((o) => `<option value="${num(o.value)}"${o === chosen ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`
        : `<input ${attrs} type="${i.kind === "slider" ? "range" : "number"}" min="${num(i.min)}" max="${num(i.max)}" step="${num(i.step)}" value="${num(vars[v])}" inputmode="decimal">`;
      const readout = i.kind === "slider" ? `<output class="gb-calc-v">${esc(i.prefix)}${num(vars[v])}${esc(i.suffix)}</output>` : "";
      return `<label class="gb-calc-f"><span class="gb-calc-l">${esc(i.label)}${ctx.preview ? ` <small class="gb-muted">(${v})</small>` : ""}</span>${control}${readout}</label>`;
    }).join("");
    // A formula "works" if it gives a number for some plausible inputs (division by zero at the starting values is fine), using only the inputs that exist.
    const have = names.slice(0, s.inputs.length).split("");
    const works = (f: string) => [() => 1, () => 2, (i: number) => i + 2, (i: number) => 7 - i].some((val) => evalFormula(f, Object.fromEntries(have.map((c, i) => [c, val(i)]))) !== null);
    const outs = s.outputs.map((o) => {
      const ok = works(o.formula); if (!ok && !ctx.preview) return ""; // a formula that can never work is not shown on the live site
      const r = evalFormula(o.formula, vars);
      return `<p class="gb-calc-o" data-formula="${esc(o.formula)}" data-pre="${esc(o.prefix)}" data-suf="${esc(o.suffix)}" data-dec="${o.decimals}"><span class="gb-calc-ol">${esc(o.label)}</span> <b class="gb-calc-ov">${r === null ? "\u2014" : `${esc(o.prefix)}${fmt(r, o.decimals)}${esc(o.suffix)}`}</b>${ok ? "" : ` <span class="gb-calc-bad">Check the formula</span>`}</p>`;
    }).join("");
    const cta = s.buttonLabel ? `<div class="gb-btn-row">${button({ label: s.buttonLabel, url: s.buttonUrl })}</div>` : "";
    return wrap("calculator", s, ctx, `${head(s, ctx)}<div class="gb-calc" data-gb-calc>${s.intro ? `<p class="gb-muted gb-calc-intro">${esc(s.intro)}</p>` : ""}<div class="gb-calc-in">${controls}</div><div class="gb-calc-out" aria-live="polite">${outs}</div>${s.note ? `<p class="gb-muted gb-calc-note">${esc(s.note)}</p>` : ""}${cta}</div>`, id);
  },
  css: `.gb-calc{max-width:40rem;margin-inline:auto;padding:1.5rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-calc-intro{margin-block:0 1.25rem}.gb-calc-in{display:grid;gap:1rem}.gb-calc-f{display:grid;gap:.35rem;font-weight:600}.gb-calc-l small{font-weight:400}.gb-calc-c{width:100%;font:inherit}.gb-calc-c[type=range]{accent-color:var(--gb-brand)}.gb-calc-v{font-weight:400;color:var(--gb-muted)}
.gb-calc-out{margin-block:1.25rem 0;padding:1rem 1.25rem;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line)}.gb-calc-o{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:.25rem 1rem;margin:0}.gb-calc-o+.gb-calc-o{margin-block-start:.6rem}.gb-calc-ol{color:var(--gb-muted)}.gb-calc-ov{font-family:var(--gb-font-h);font-size:1.9rem;line-height:1.1;color:var(--gb-link)}.gb-calc-bad{font-size:.8rem;color:var(--gb-bad)}.gb-calc-note{margin-block:.9rem 0;font-size:.85rem}.gb-calc .gb-btn-row{margin-block-start:1rem}`,
};

// ---- Find-your-fit quiz ----
const AnswerZ = z.object({ text: z.string().max(120).default("An answer"), result: z.number().int().min(1).max(4).default(1).describe("Which result this answer points to (1 to 4, in the order of the results).") });
const QuestionZ = z.object({ question: z.string().max(160).default("A question?"), answers: z.array(AnswerZ).min(2).max(4).default([{ text: "Answer one", result: 1 }, { text: "Answer two", result: 2 }]) });
const ResultZ = z.object({ title: z.string().max(80).default("Result"), text: z.string().max(400).default(""), image: z.string().default(""), buttonLabel: z.string().max(40).default(""), buttonUrl: z.string().default("") });
const QuizSchema = Common.extend({
  title: z.string().default("Find your fit"), titleLevel: lvl.default(2), headAlign: HeadAlign, intro: z.string().max(300).default("Answer a few quick questions and we will point you to the right place to start."),
  questions: z.array(QuestionZ).min(1).max(6).default([
    { question: "What are you hoping to get from us?", answers: [{ text: "Free, regular reading", result: 1 }, { text: "Everything, including members-only posts", result: 2 }, { text: "To back the work and join the community", result: 3 }] },
    { question: "How often would you like to hear from us?", answers: [{ text: "Now and then", result: 1 }, { text: "Every week", result: 2 }, { text: "Whenever there is news, plus events", result: 3 }] },
    { question: "How do you like to read?", answers: [{ text: "A quick skim", result: 1 }, { text: "Long reads, properly", result: 2 }, { text: "Together, with others", result: 3 }] },
  ]),
  results: z.array(ResultZ).min(2).max(4).default([
    { title: "The free newsletter", text: "A friendly, no-pressure start: our best posts in your inbox.", image: "", buttonLabel: "Sign up free", buttonUrl: "#/portal/signup" },
    { title: "A full membership", text: "All posts, the archive and the members-only writing.", image: "", buttonLabel: "Become a member", buttonUrl: "#/portal/signup" },
    { title: "Supporter", text: "Everything in membership, plus events and a place in the community.", image: "", buttonLabel: "Join as a supporter", buttonUrl: "#/portal/signup" },
  ]),
});
export const quiz: SectionDef<typeof QuizSchema> = {
  type: "quiz", label: "Find-your-fit quiz", category: "Conversion", pages: ["*"], schema: QuizSchema,
  render(s, ctx, id) {
    const qs = s.questions.map((q) => `<li class="gb-quiz-q"><p class="gb-quiz-qt">${esc(q.question)}</p><ul class="gb-quiz-as">${q.answers.map((a) => `<li class="gb-quiz-a" data-r="${a.result}">${esc(a.text)}</li>`).join("")}</ul></li>`).join("");
    const rs = s.results.map((r, i) => { const dm = ctx.dims(r.image); return `<article class="gb-quiz-r" data-r="${i + 1}"><p class="gb-eyebrow">${esc(ctx.t("Your result"))}</p>${r.image ? `<img class="gb-quiz-img" src="${ctx.img(r.image)}" alt="" width="${dm?.w ?? 600}" height="${dm?.h ?? 400}" loading="lazy">` : ""}<h3 class="gb-quiz-rt">${esc(r.title)}</h3>${r.text ? `<p>${esc(r.text)}</p>` : ""}${r.buttonLabel ? `<div class="gb-btn-row">${button({ label: r.buttonLabel, url: r.buttonUrl || "#" })}</div>` : ""}</article>`; }).join("");
    return wrap("quiz", s, ctx, `${head(s, ctx)}<div class="gb-quiz" data-gb-quiz data-q="${esc(ctx.t("Question"))}" data-of="${esc(ctx.t("of"))}">${s.intro ? `<p class="gb-muted gb-quiz-intro">${esc(s.intro)}</p>` : ""}<div class="gb-quiz-bar" hidden><span class="gb-quiz-fill"></span></div><p class="gb-quiz-step gb-muted" aria-live="polite" hidden></p><ol class="gb-quiz-qs">${qs}</ol><div class="gb-quiz-rs">${rs}</div><button type="button" class="gb-btn gb-btn-ghost gb-quiz-again" hidden>${esc(ctx.t("Start again"))}</button></div>`, id);
  },
  css: `.gb-quiz{max-width:40rem;margin-inline:auto;padding:1.5rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-quiz [hidden]{display:none!important}.gb-quiz-intro{margin-block:0 1rem}.gb-quiz-qs,.gb-quiz-as{list-style:none;margin:0;padding:0}.gb-quiz-q+.gb-quiz-q{margin-block-start:1.25rem}.gb-quiz-qt{margin:0 0 .75rem;font-family:var(--gb-font-h);font-size:1.3rem;line-height:1.25}.gb-quiz-as{display:grid;gap:.6rem}
.gb-quiz-a{padding:.8rem 1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-bg)}.gb-quiz-live .gb-quiz-a{cursor:pointer}.gb-quiz-live .gb-quiz-a:hover,.gb-quiz-live .gb-quiz-a:focus-visible{border-color:var(--gb-brand);outline:2px solid color-mix(in srgb,var(--gb-brand) 45%,transparent);outline-offset:1px}.gb-quiz-bar{block-size:.4rem;margin-block-end:.6rem;border-radius:99px;background:var(--gb-line);overflow:hidden}.gb-quiz-fill{display:block;block-size:100%;inline-size:0;background:var(--gb-brand);transition:inline-size .3s}.gb-quiz-step{margin:0 0 .5rem;font-size:.85rem}
.gb-quiz-rs{display:grid;gap:1rem}.gb-quiz-r{padding:1.25rem;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line)}.gb-quiz-r:focus{outline:none}.gb-quiz-rt{margin:.2rem 0 .5rem;font-size:1.5rem}.gb-quiz-img{display:block;max-width:100%;height:auto;border-radius:var(--gb-radius);margin-block:.5rem}.gb-quiz-again{margin-block-start:1rem}@media(prefers-reduced-motion:reduce){.gb-quiz-fill{transition:none}}`,
};

// ---- Image hotspots ----
const SpotZ = z.object({ x: z.number().min(0).max(100).default(50).describe("Distance from the left of the picture, in percent."), y: z.number().min(0).max(100).default(50).describe("Distance from the top of the picture, in percent."), title: z.string().max(60).default("A point of interest"), text: z.string().max(240).default(""), url: z.string().default(""), urlLabel: z.string().max(40).default("") });
const HotspotSchema = Common.extend({
  title: z.string().default("Take a look around"), titleLevel: lvl.default(2), headAlign: HeadAlign, image: z.string().default(""), imageAlt: z.string().default(""),
  ratio: z.enum(["wide", "standard", "square"]).default("wide").describe("wide 16:9, standard 3:2, square 1:1."),
  spots: z.array(SpotZ).min(1).max(12).default([{ x: 24, y: 38, title: "The counter", text: "Order here: everything is made fresh each morning.", url: "", urlLabel: "" }, { x: 68, y: 30, title: "The window seats", text: "The best light in the building.", url: "", urlLabel: "" }, { x: 55, y: 72, title: "The garden", text: "Open from spring; dogs welcome.", url: "", urlLabel: "" }]),
});
export const imageHotspots: SectionDef<typeof HotspotSchema> = {
  type: "image-hotspots", label: "Image hotspots", category: "Media", pages: ["*"], schema: HotspotSchema,
  render(s, ctx, id) {
    const dm = ctx.dims(s.image);
    const pic = s.image ? `<img class="gb-hs-img" src="${ctx.img(s.image)}" alt="${esc(s.imageAlt)}" width="${dm?.w ?? 1200}" height="${dm?.h ?? 675}" loading="lazy" decoding="async">` : `<div class="gb-hs-ph" aria-hidden="true"></div>`;
    const link = (sp: z.infer<typeof SpotZ>) => (sp.url ? `<a href="${url(sp.url)}">${esc(sp.urlLabel || sp.title)}</a>` : "");
    const pins = s.spots.map((sp, i) => `<span class="gb-hs-pin${sp.x > 60 ? " gb-hs-r" : sp.x < 25 ? " gb-hs-l" : ""}${sp.y > 55 ? " gb-hs-b" : ""}" style="--x:${num(sp.x)}%;--y:${num(sp.y)}%"><button type="button" class="gb-hs-btn" aria-label="${i + 1}: ${esc(sp.title)}">${i + 1}</button><span class="gb-hs-tip" aria-hidden="true"><b>${esc(sp.title)}</b>${sp.text ? ` ${esc(sp.text)}` : ""}</span></span>`).join("");
    const list = s.spots.map((sp) => `<li><b>${esc(sp.title)}</b>${sp.text ? ` ${esc(sp.text)}` : ""} ${link(sp)}</li>`).join("");
    return wrap("image-hotspots", s, ctx, `${head(s, ctx)}<div class="gb-hs"><div class="gb-hs-stage gb-hsr-${s.ratio}">${pic}${pins}</div><ol class="gb-hs-list">${list}</ol></div>`, id);
  },
  css: `.gb-hs{max-width:60rem;margin-inline:auto}.gb-hs-stage{position:relative;border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-hsr-wide{aspect-ratio:16/9}.gb-hsr-standard{aspect-ratio:3/2}.gb-hsr-square{aspect-ratio:1/1}.gb-hs-img,.gb-hs-ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:var(--gb-radius);display:block}.gb-hs-ph{background:linear-gradient(135deg,var(--gb-surface),var(--gb-line))}
.gb-hs-pin{display:contents}.gb-hs-btn{position:absolute;inset-inline-start:var(--x);inset-block-start:var(--y);margin-inline-start:-1rem;margin-block-start:-1rem}.gb-hs-btn{display:grid;place-items:center;inline-size:2rem;block-size:2rem;padding:0;border-radius:50%;border:2px solid #fff;background:var(--gb-brand);color:var(--gb-on-brand);font:700 .85rem/1 var(--gb-font-b);box-shadow:0 2px 8px rgba(0,0,0,.4);cursor:pointer}.gb-hs-btn:hover,.gb-hs-btn:focus-visible{outline:3px solid color-mix(in srgb,var(--gb-brand) 50%,#fff);outline-offset:2px}
.gb-hs-tip{position:absolute;z-index:3;inset-inline:.5rem;inset-block-end:.5rem;padding:.65rem .8rem;border-radius:var(--gb-radius);background:#111827;color:#f9fafb;font-size:.85rem;line-height:1.4;box-shadow:0 6px 20px rgba(0,0,0,.35);opacity:0;visibility:hidden;transition:opacity .15s;pointer-events:none}@media(min-width:720px){.gb-hs-pin{display:block;position:absolute;inset-inline-start:var(--x);inset-block-start:var(--y);margin-inline-start:-1rem;margin-block-start:-1rem}.gb-hs-btn{position:static;margin:0}.gb-hs-tip{inset-inline:auto;inset-block-end:auto;inset-block-start:calc(100% + .5rem);inset-inline-start:50%;margin-inline-start:-8rem;inline-size:16rem}.gb-hs-r .gb-hs-tip{inset-inline-start:auto;inset-inline-end:-.5rem;margin-inline-start:0}.gb-hs-l .gb-hs-tip{inset-inline-start:-.5rem;margin-inline-start:0}.gb-hs-b .gb-hs-tip{inset-block-start:auto;inset-block-end:calc(100% + .5rem)}}
.gb-hs-pin:hover .gb-hs-tip,.gb-hs-pin:focus-within .gb-hs-tip{opacity:1;visibility:visible}.gb-hs-list{margin:1rem 0 0;padding-inline-start:1.4rem;display:grid;gap:.4rem;color:var(--gb-muted)}.gb-hs-list b{color:var(--gb-text)}@media(prefers-reduced-motion:reduce){.gb-hs-tip{transition:none}}`,
};

export const TOOLS_SECTIONS: SectionDef<any>[] = [calculator, quiz, imageHotspots];
