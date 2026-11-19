import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap } from "./helpers.ts";
import { esc } from "../util.ts";
import { head, lvl, HeadAlign } from "./kit.ts";

/** The look of the tab row and panels (shared by every section built on the same tabs script). */
export const TABS_CSS = `.gb-tabs{max-width:48rem;margin:0 auto}.gb-tablist{display:flex;gap:.25rem;flex-wrap:wrap;border-bottom:1px solid var(--gb-line);margin-bottom:1.25rem}.gb-tablist[hidden]{display:none}.gb-tab{font:inherit;background:none;border:0;border-bottom:3px solid transparent;padding:.6rem 1rem;min-height:44px;cursor:pointer;color:var(--gb-muted);font-weight:600}.gb-tab[aria-selected=true]{color:var(--gb-link);border-bottom-color:var(--gb-brand)}.gb-tab:focus-visible{outline:3px solid var(--gb-text);outline-offset:-3px}.gb-tabpanel{padding:.25rem 0 1rem}.gb-tabpanel[hidden]{display:none}.gb-tp-title{margin:0 0 .4rem}.gb-tabpanel p{margin:0;color:var(--gb-muted)}`;

// ---- Tabs ----
// Without JavaScript every panel simply shows one after the other. The theme script turns them into real tabs
// (roving focus, arrow/Home/End keys, aria-selected) and the panels stay in the page for search engines either way.
const TabsSchema = Common.extend({
  title: z.string().default("One place for everything"), titleLevel: lvl.default(2), headAlign: HeadAlign,
  items: z.array(z.object({ label: z.string().max(30), title: z.string().max(100).default(""), text: z.string().max(600).default("") })).min(2).max(6)
    .default([{ label: "Read", title: "Read anywhere", text: "Posts are fast on every device." }, { label: "Listen", title: "Listen on the go", text: "Audio versions of every essay." }, { label: "Join", title: "Join the conversation", text: "Comment and meet other readers." }]),
});
export const tabs: SectionDef<typeof TabsSchema> = {
  type: "tabs", label: "Tabs", category: "Features", pages: ["*"], schema: TabsSchema,
  render(s, ctx, id) {
    const k = esc(id ?? "x");
    const list = s.items.map((i, n) => `<button class="gb-tab" type="button" role="tab" id="gb-tab-${k}-${n}" aria-controls="gb-panel-${k}-${n}" aria-selected="${n === 0}" tabindex="${n === 0 ? 0 : -1}" data-gb-tab>${esc(i.label)}</button>`).join("");
    const panels = s.items.map((i, n) => `<div class="gb-tabpanel" role="tabpanel" id="gb-panel-${k}-${n}" aria-labelledby="gb-tab-${k}-${n}"${n === 0 ? "" : " data-gb-later"}><h3 class="gb-tp-title">${esc(i.title || i.label)}</h3>${i.text ? `<p>${esc(i.text)}</p>` : ""}</div>`).join("");
    return wrap("tabs", s, ctx, `${head(s, ctx)}<div class="gb-tabs" data-gb-tabs><div class="gb-tablist" role="tablist" aria-label="${esc(s.title || "Tabs")}" hidden>${list}</div>${panels}</div>`, id);
  },
  css: TABS_CSS,
};

// ---- Expandable features ----
const AccSchema = Common.extend({
  title: z.string().default("Everything included"), titleLevel: lvl.default(2), headAlign: HeadAlign, openFirst: z.boolean().default(true), single: z.boolean().default(false),
  items: z.array(z.object({ icon: z.string().max(4).default(""), title: z.string().max(100), text: z.string().max(800).default("") })).min(1).max(10)
    .default([{ icon: "✍", title: "A calm editor", text: "Write without noise, publish when you're ready." }, { icon: "📬", title: "Email built in", text: "Every post can land in an inbox too." }, { icon: "🔒", title: "Members-only content", text: "Free and paid tiers, handled by Ghost." }]),
});
export const featureAccordion: SectionDef<typeof AccSchema> = {
  type: "feature-accordion", label: "Features · expandable", category: "Features", pages: ["*"], schema: AccSchema,
  render(s, ctx, id) {
    const items = s.items.map((i, n) => `<details class="gb-acc-i"${s.openFirst && n === 0 ? " open" : ""}><summary class="gb-acc-s">${i.icon ? `<span class="gb-acc-icon" aria-hidden="true">${esc(i.icon)}</span>` : ""}<span>${esc(i.title)}</span></summary>${i.text ? `<p class="gb-acc-t">${esc(i.text)}</p>` : ""}</details>`).join("");
    return wrap("feature-accordion", s, ctx, `${head(s, ctx)}<div class="gb-acc"${s.single ? " data-gb-single" : ""}>${items}</div>`, id);
  },
  css: `.gb-acc{max-width:44rem;margin:0 auto;display:grid;gap:.6rem}.gb-acc-i{border:1px solid var(--gb-line);border-radius:var(--gb-radius);background:var(--gb-surface)}.gb-acc-s{display:flex;gap:.8rem;align-items:center;padding:1rem 1.25rem;min-height:44px;cursor:pointer;font-weight:600;list-style:none}.gb-acc-s::-webkit-details-marker{display:none}.gb-acc-s::after{content:"+";margin-inline-start:auto;font-size:1.3rem;line-height:1;color:var(--gb-link)}.gb-acc-i[open] .gb-acc-s::after{content:"–"}.gb-acc-s:focus-visible{outline:3px solid var(--gb-text);outline-offset:-3px}.gb-acc-icon{font-size:1.3rem}.gb-acc-t{margin:0;padding:0 1.25rem 1.1rem;color:var(--gb-muted)}`,
};

export const INTERACTIVE_SECTIONS = [tabs, featureAccordion];
