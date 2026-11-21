import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, button, IconField, IconPosField } from "./helpers.ts";
import { esc } from "../util.ts";
import { head, lvl, HeadAlign, TagFilter, FeaturedOnly, postFilter } from "./kit.ts";

// More interactive tools: a package builder, a study deck and a "surprise me" post picker. Choices and cards stay in the visitor's browser.
const fmt = (n: number, dec: number) => n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const num = (n: number) => (Number.isFinite(n) ? String(n) : "0");

// ---- Package builder ----
const ItemZ = z.object({ label: z.string().max(80).default("Add-on"), note: z.string().max(160).default(""), price: z.number().min(0).max(1_000_000).default(100), checked: z.boolean().default(false), required: z.boolean().default(false).describe("Always included: ticked and locked.") });
const PackageSchema = Common.extend({
  title: z.string().default("Build your package"), titleLevel: lvl.default(2), headAlign: HeadAlign, intro: z.string().max(300).default("Tick what you would like and see the total as you go."),
  items: z.array(ItemZ).min(1).max(12).default([
    { label: "Planning call", note: "An hour together to shape the day", price: 150, checked: true, required: true },
    { label: "Half-day coverage", note: "Four hours on location", price: 450, checked: true, required: false },
    { label: "Full-day coverage", note: "Up to eight hours", price: 800, checked: false, required: false },
    { label: "Printed album", note: "Twenty layflat pages", price: 220, checked: false, required: false },
  ]),
  prefix: z.string().max(8).default("$"), suffix: z.string().max(12).default(""), decimals: z.number().int().min(0).max(2).default(0),
  totalLabel: z.string().max(40).default("Estimated total"), selectionLabel: z.string().max(40).default("Your selection"), note: z.string().max(200).default("An estimate only; we confirm the details together."),
  buttonLabel: z.string().default("Ask about this package").describe("Where the visitor goes next. A mailto: link gets the summary filled in as the message."), buttonUrl: z.string().default("#/portal/signup"),
});
export const packageBuilder: SectionDef<typeof PackageSchema> = {
  type: "package-builder", label: "Package builder", category: "Conversion", pages: ["*"], schema: PackageSchema,
  render(s, ctx, id) {
    const money = (n: number) => `${s.prefix}${fmt(n, s.decimals)}${s.suffix}`;
    const chosen = s.items.filter((i) => i.checked || i.required); const total = chosen.reduce((t, i) => t + i.price, 0);
    const rows = s.items.map((i) => { const on = i.checked || i.required; return `<label class="gb-pkg-i${on ? " is-on" : ""}"><input type="checkbox" data-price="${num(i.price)}" data-label="${esc(i.label)}"${on ? " checked" : ""}${i.required ? " disabled" : ""}><span class="gb-pkg-t"><b>${esc(i.label)}</b>${i.note ? `<small class="gb-muted">${esc(i.note)}</small>` : ""}</span><span class="gb-pkg-p">${i.required ? `<span class="gb-pkg-inc">${esc(ctx.t("Included"))}</span> ` : ""}${esc(money(i.price))}</span></label>`; }).join("");
    const sum = chosen.map((i) => `<li>${esc(i.label)} <span class="gb-muted">${esc(money(i.price))}</span></li>`).join("");
    const cta = s.buttonLabel ? `${button({ label: s.buttonLabel, url: s.buttonUrl, extra: "data-gb-quote" })}` : "";
    return wrap("package-builder", s, ctx, `${head(s, ctx)}<div class="gb-pkg" data-gb-pkg data-pre="${esc(s.prefix)}" data-suf="${esc(s.suffix)}" data-dec="${s.decimals}" data-total-label="${esc(s.totalLabel)}">${s.intro ? `<p class="gb-muted gb-pkg-intro">${esc(s.intro)}</p>` : ""}<fieldset class="gb-pkg-items"><legend class="gb-sr">${esc(s.title)}</legend>${rows}</fieldset><div class="gb-pkg-box" aria-live="polite"><p class="gb-pkg-total"><span class="gb-pkg-tl">${esc(s.totalLabel)}</span> <b class="gb-pkg-tv">${esc(money(total))}</b></p><p class="gb-pkg-st">${esc(s.selectionLabel)}</p><ul class="gb-pkg-sum">${sum}</ul></div><div class="gb-btn-row">${cta}<button type="button" class="gb-btn gb-btn-ghost gb-pkg-copy" data-copied="${esc(ctx.t("Copied"))}" hidden>${esc(ctx.t("Copy summary"))}</button></div>${s.note ? `<p class="gb-muted gb-pkg-note">${esc(s.note)}</p>` : ""}</div>`, id);
  },
  css: `.gb-pkg{max-width:42rem;margin-inline:auto}.gb-pkg-intro{margin-block:0 1rem}.gb-pkg-items{border:0;margin:0;padding:0;display:grid;gap:.6rem}.gb-pkg-i{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:.85rem;padding:.85rem 1rem;border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface);cursor:pointer;transition:border-color .15s,background .15s,box-shadow .15s}.gb-pkg-i:hover{border-color:color-mix(in srgb,var(--gb-brand) 55%,var(--gb-line))}.gb-pkg-i.is-on{border-color:var(--gb-brand);background:color-mix(in srgb,var(--gb-brand) 8%,var(--gb-surface));box-shadow:0 0 0 1px var(--gb-brand) inset}.gb-pkg-i:focus-within{outline:3px solid color-mix(in srgb,var(--gb-brand) 45%,transparent);outline-offset:2px}.gb-pkg-i input{inline-size:1.25rem;block-size:1.25rem;margin:0;accent-color:var(--gb-brand)}.gb-pkg-i input:disabled{cursor:not-allowed}
.gb-pkg-t{display:grid;gap:.15rem;min-width:0;overflow-wrap:anywhere}.gb-pkg-t small{font-size:.85rem}.gb-pkg-p{font-weight:700;white-space:nowrap}.gb-pkg-inc{margin-inline-end:.35rem;padding:.1rem .45rem;border-radius:99px;background:color-mix(in srgb,var(--gb-brand) 14%,transparent);color:var(--gb-link);font-size:.7rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em}.gb-pkg-box{margin-block:1.1rem 0;padding:1.1rem 1.25rem;border-radius:var(--gb-radius);background:var(--gb-bg);border:1px solid var(--gb-line)}.gb-pkg-total{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:.25rem 1rem;margin:0}.gb-pkg-tl{color:var(--gb-muted)}.gb-pkg-tv{font-family:var(--gb-font-h);font-size:2.1rem;line-height:1.1;color:var(--gb-link)}.gb-pkg-st{margin:.9rem 0 .35rem;font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;color:var(--gb-muted)}.gb-pkg-sum{margin:0;padding-inline-start:1.1rem;display:grid;gap:.2rem}.gb-pkg-sum>li{min-inline-size:0;overflow-wrap:anywhere}.gb-pkg-sum:empty::before{content:"\\2014";color:var(--gb-muted)}.gb-pkg .gb-btn-row{margin-block-start:1rem}.gb-pkg-copy[hidden]{display:none}.gb-pkg-note{margin-block:.9rem 0;font-size:.85rem}@media(max-width:480px){.gb-pkg-i{grid-template-columns:auto 1fr}.gb-pkg-p{grid-column:2}}@media(prefers-reduced-motion:reduce){.gb-pkg-i{transition:none}}`,
};

// ---- Study deck ----
const CardZ = z.object({ front: z.string().max(240).default("Question"), back: z.string().max(400).default("Answer") });
const DeckSchema = Common.extend({
  title: z.string().default("Test yourself"), titleLevel: lvl.default(2), headAlign: HeadAlign, intro: z.string().max(300).default("Flip each card, then mark whether you knew it. Cards you miss come round again."),
  cards: z.array(CardZ).min(1).max(40).default([{ front: "Bonjour", back: "Hello" }, { front: "Merci", back: "Thank you" }, { front: "S'il vous plaît", back: "Please" }, { front: "Au revoir", back: "Goodbye" }, { front: "Excusez-moi", back: "Excuse me" }]),
});
export const studyDeck: SectionDef<typeof DeckSchema> = {
  type: "study-deck", label: "Study deck", category: "Content", pages: ["*"], schema: DeckSchema,
  render(s, ctx, id) {
    const t = (k: string) => esc(ctx.t(k));
    const list = s.cards.map((c) => `<li class="gb-sd-li"><b class="gb-sd-q">${esc(c.front)}</b> <span class="gb-sd-a">${esc(c.back)}</span></li>`).join("");
    return wrap("study-deck", s, ctx, `${head(s, ctx)}<div class="gb-sd" data-gb-deck data-s-flip="${t("Flip card")}" data-s-got="${t("Got it")}" data-s-again="${t("Again")}" data-s-shuffle="${t("Shuffle")}" data-s-restart="${t("Start over")}" data-s-card="${t("Card {n} of {total}")}" data-s-done="${t("Done! {total} cards, {again} needed another look.")}">${s.intro ? `<p class="gb-muted gb-sd-intro">${esc(s.intro)}</p>` : ""}<ol class="gb-sd-list">${list}</ol></div>`, id);
  },
  css: `.gb-sd{max-width:36rem;margin-inline:auto}.gb-sd-intro{margin-block:0 1rem}.gb-sd-list{margin:0;padding-inline-start:1.4rem;display:grid;gap:.5rem}.gb-sd-list[hidden]{display:none}.gb-sd-li{display:list-item}.gb-sd-q{display:inline}.gb-sd-a{color:var(--gb-muted)}.gb-sd-a::before{content:"\\2014\\00a0"}.gb-sd-live .gb-sd-intro{margin-block-end:1rem}.gb-sd-ui{display:grid;gap:.9rem}.gb-sd-ui>*{min-inline-size:0}.gb-sd-live-msg{margin:0}.gb-sd-prog{margin:0;font-size:.85rem;color:var(--gb-muted)}.gb-sd-bar{block-size:.35rem;border-radius:99px;background:var(--gb-line);overflow:hidden}.gb-sd-fill{display:block;block-size:100%;inline-size:0;background:var(--gb-brand);transition:inline-size .3s}
.gb-sd-card{display:grid;place-items:center;min-block-size:13rem;inline-size:100%;padding:1.5rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);box-shadow:var(--gb-shadow);color:var(--gb-text);font:inherit;font-family:var(--gb-font-h);font-size:clamp(1.3rem,4vw,1.8rem);line-height:1.3;text-align:center;overflow-wrap:anywhere;cursor:pointer;transition:background .2s,transform .2s}.gb-sd-card{position:relative}.gb-sd-face{display:block;overflow-wrap:anywhere}.gb-sd-hint{position:absolute;inset-inline:0;inset-block-end:.7rem;font:600 .7rem/1 var(--gb-font-b);text-transform:uppercase;letter-spacing:.08em;color:var(--gb-muted);opacity:.8}.gb-sd-card:hover{border-color:var(--gb-brand)}.gb-sd-card:focus-visible{outline:3px solid color-mix(in srgb,var(--gb-brand) 50%,transparent);outline-offset:3px}.gb-sd-card.is-back{background:color-mix(in srgb,var(--gb-brand) 10%,var(--gb-surface));border-color:var(--gb-brand);font-family:var(--gb-font-b);font-size:clamp(1.1rem,3.4vw,1.4rem)}
.gb-sd-row{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}.gb-sd-tools{display:flex;justify-content:space-between;gap:1rem}.gb-sd-link{padding:.2rem 0;border:0;background:none;color:var(--gb-link);font:inherit;font-size:.85rem;text-decoration:underline;text-underline-offset:.2em;cursor:pointer}.gb-sd-done{margin:0;padding:2rem 1rem;text-align:center;font-family:var(--gb-font-h);font-size:1.5rem;border:1px dashed var(--gb-line);border-radius:var(--gb-radius)}.gb-sd-restart{justify-self:center}@media(prefers-reduced-motion:reduce){.gb-sd-fill,.gb-sd-card{transition:none}}`,
};

// ---- Surprise me ----
const SurpriseSchema = Common.extend({
  title: z.string().default("Not sure what to read?"), titleLevel: lvl.default(2), headAlign: HeadAlign, text: z.string().max(240).default("Let us pick something for you."),
  buttonLabel: z.string().default("Surprise me"), buttonIcon: IconField.default("sparkles"), buttonIconPos: IconPosField, fallbackUrl: z.string().default("/blog/").describe("Where the button goes for visitors without JavaScript."),
  limit: z.number().int().min(5).max(50).default(30).describe("How many of your latest posts are in the pool the button picks from."), tag: TagFilter, featuredOnly: FeaturedOnly,
  style: z.enum(["inline", "card"]).default("card").describe("inline: just the words and the button. card: a raised panel."),
});
export const surpriseMe: SectionDef<typeof SurpriseSchema> = {
  type: "surprise-me", label: "Surprise me", category: "Blog", pages: ["*"], schema: SurpriseSchema,
  render(s, ctx, id) {
    const f = postFilter(s);
    const pool = `{{#get "posts" limit="${s.limit}"${f ? ` filter="${f}"` : ""}}}{{#if posts}}<details class="gb-sp-more"><summary>${esc(ctx.t("Browse these posts"))}</summary><ul class="gb-sp-list">{{#foreach posts}}<li><a href="{{url}}">{{title}}</a></li>{{/foreach}}</ul></details>{{/if}}{{/get}}`;
    return wrap("surprise-me", s, ctx, `${head(s, ctx)}<div class="gb-sp gb-sps-${s.style}" data-gb-surprise>${s.text ? `<p class="gb-sp-text">${esc(s.text)}</p>` : ""}<div class="gb-btn-row">${button({ label: s.buttonLabel, url: s.fallbackUrl, icon: s.buttonIcon, pos: s.buttonIconPos, extra: "data-gb-go" })}</div>${pool}</div>`, id);
  },
  css: `.gb-sp{max-width:34rem;margin-inline:auto;text-align:center}.gb-sps-card{padding:1.75rem 1.5rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*1.5);background:var(--gb-surface);box-shadow:var(--gb-shadow)}.gb-sp-text{margin:0 0 1rem;color:var(--gb-muted);font-size:1.1rem}.gb-sp .gb-btn-row{justify-content:center}.gb-sp-more{margin-block-start:1.1rem;font-size:.85rem;color:var(--gb-muted)}.gb-sp-more summary{cursor:pointer;display:inline-block}.gb-sp-list{list-style:none;margin:.6rem 0 0;padding:0;display:grid;gap:.25rem;text-align:start;max-block-size:11rem;overflow:auto}.gb-sp-list a{color:var(--gb-link)}`,
};

export const TOOLS2_SECTIONS: SectionDef<any>[] = [packageBuilder, studyDeck, surpriseMe];
