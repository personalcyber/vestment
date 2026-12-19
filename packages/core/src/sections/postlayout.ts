import { z } from "zod";
import { Common, type SectionDef } from "./types.ts";
import { wrap, button, IconField, IconPosField, portalSignup } from "./helpers.ts";
import { PROSE_CSS, articleClasses, shareLinks, LinkStyle, LinkShape, LinkSize } from "./blog.ts";
import { esc, url } from "../util.ts";
import { tagShown } from "./kit.ts";
import { donationHtml, DON_CSS, DON_COMPACT_CSS } from "./extra3.ts";

const Widget = z.object({
  type: z.enum(["about", "recent", "tags", "subscribe", "share", "toc", "note", "button", "donate"]).default("note"),
  title: z.string().max(80).default(""), text: z.string().max(400).default(""), label: z.string().max(60).default(""), url: z.string().max(500).default(""), icon: IconField, iconPos: IconPosField,
  donStyle: z.enum(["plain", "tidy", "card", "bold"]).default("tidy").describe("Donate widget. plain: buttons under the title. tidy: amount tiles on a soft panel. card: a raised card with a highlighted amount and a reassurance line. bold: a brand-coloured panel with a goal bar."),
  donMode: z.enum(["custom", "ghost"]).default("custom").describe("Donate widget. custom: each amount goes to its own link (a Stripe Payment Link, PayPal…). ghost: one button opens Ghost's own tips and donations form, paid through your site's Stripe account (needs Stripe connected and Tips and donations on in Ghost Admin, Settings, Growth). The Button label above names that button."),
  donAmounts: z.array(z.string().max(500)).max(6).default(["$5", "$10", "$25"]).describe("Donate widget, custom links. One amount per line: the label, then | and its link, then | and an optional monthly link, for example $10 | https://buy.stripe.com/abc | https://buy.stripe.com/abc-monthly"),
  donOtherLabel: z.string().max(40).default("Other amount").describe("Donate widget: the last, outlined button. Empty hides it."), donOtherUrl: z.string().max(500).default(""), donOtherMonthlyUrl: z.string().max(500).default(""),
  donFrequency: z.boolean().default(false).describe("Donate widget, custom links: show a One-off / Monthly choice that switches each amount between its link and its monthly link."),
  donSuggested: z.number().int().min(0).max(6).default(0).describe("Donate widget, card and bold: which amount gets the \"Most popular\" badge (1 is the first amount, 0 is none)."),
  donNote: z.string().max(160).default("").describe("Donate widget, card and bold: a short reassurance line under the buttons."),
  donGoalTarget: z.number().min(0).default(0).describe("Donate widget, bold: the amount you are raising (0 hides the goal). You type the numbers yourself; nothing reads totals from a payment provider."),
  donGoalRaised: z.number().min(0).default(0), donGoalSupporters: z.number().int().min(0).default(0), donGoalCurrency: z.string().max(4).default("$"),
  donMotion: z.boolean().default(true).describe("Donate widget, bold: fill the goal bar and count up the number when it scrolls into view."),
  linkStyle: LinkStyle.describe("Share widget: names only, service logos only, or both."), linkShape: LinkShape, linkSize: LinkSize,
});
const SidebarSchema = Common.extend({
  side: z.enum(["right", "left"]).default("right"),
  sticky: z.boolean().default(true),
  phone: z.enum(["below", "hide"]).default("below"),
  tocPhone: z.enum(["hide", "fold", "open"]).default("fold"),
  progressBar: z.boolean().default(true),
  codeTheme: z.enum(["auto", "dark", "light"]).default("auto"), codeLineNumbers: z.boolean().default(false), codeWrap: z.boolean().default(false),
  widgets: z.array(Widget).max(8).default([{ type: "about", title: "", text: "", label: "", url: "" }, { type: "recent", title: "Recent posts", text: "", label: "", url: "" }, { type: "subscribe", title: "Stay in the loop", text: "New posts by email.", label: "Subscribe", url: "" }]),
});

/** A sidebar widget's flat settings as the Donations section's settings, so the card is the very same markup in a narrow column. */
const donSettings = (w: z.infer<typeof Widget>): Parameters<typeof donationHtml>[0] => ({
  style: w.donStyle, linkMode: w.donMode, title: w.title, titleLevel: 2, headAlign: "start", text: w.text,
  amounts: w.donAmounts.map((l) => { const [label = "", u = "", m = ""] = l.split("|").map((x) => x.trim()); return { label, url: u, monthlyUrl: m, icon: "", iconPos: "before" as const }; }).filter((a) => a.label),
  otherLabel: w.donOtherLabel, otherUrl: w.donOtherUrl, otherMonthlyUrl: w.donOtherMonthlyUrl, otherIcon: "", otherIconPos: "before",
  frequency: w.donFrequency, donateLabel: w.label || "Donate", donateIcon: w.icon, donateIconPos: w.iconPos, suggested: w.donSuggested, image: "", imageAlt: "", note: w.donNote,
  goalTarget: w.donGoalTarget, goalRaised: w.donGoalRaised, goalSupporters: w.donGoalSupporters, goalCurrency: w.donGoalCurrency, motion: w.donMotion,
} as Parameters<typeof donationHtml>[0]);
export const postSidebar: SectionDef<typeof SidebarSchema> = {
  type: "post-sidebar", label: "Post with sidebar", category: "Post", pages: ["post", "page"], schema: SidebarSchema,
  render(s, ctx, id) {
    const toc = s.widgets.some((w) => w.type === "toc");
    const widget = (w: z.infer<typeof Widget>, i: number) => {
      if (w.type === "donate") return `<section class="gb-widget gb-widget-donate${w.donStyle === "plain" ? "" : " gb-widget-donate-panel"}">${donationHtml(donSettings(w), ctx, `${id ?? "sb"}-${i}`, { compact: true, fields: false })}</section>`;
      const title = w.title ? `<h2 class="gb-w-title">${esc(w.title)}</h2>` : "";
      let body = "";
      switch (w.type) {
        case "about": body = `<p class="gb-w-site"><b>{{@site.title}}</b></p><p class="gb-muted">{{@site.description}}</p>`; break;
        case "recent": body = `{{#get "posts" limit="5" filter="id:-{{id}}"}}<ul class="gb-w-list">{{#foreach posts}}<li><a href="{{url}}">{{title}}</a><time class="gb-meta" datetime="{{date format="YYYY-MM-DD"}}">{{date format="MMM D, YYYY"}}</time></li>{{/foreach}}</ul>{{/get}}`; break;
        case "tags": body = `{{#get "tags" limit="all" include="count.posts" order="count.posts desc"}}<ul class="gb-tagcloud">{{#foreach tags visibility="public" limit="12"}}${tagShown(`<li><a href="{{url}}">{{name}}</a></li>`)}{{/foreach}}</ul>{{/get}}`; break;
        case "subscribe": body = `${w.text ? `<p class="gb-muted">${esc(w.text)}</p>` : ""}${portalSignup("gb-form-stack", w.label || ctx.t("Subscribe"))}`; break;
        case "share": body = shareLinks(ctx, false, w.linkStyle, w.linkShape, w.linkSize); break;
        case "toc": body = `<details class="gb-toc-box" open data-gb-toc-box data-phone="${s.tocPhone}"><summary>${esc(w.title || ctx.t("On this page"))}</summary><ol class="gb-toc-list" data-gb-toc-list></ol></details>`; break;
        case "note": body = `<p class="gb-muted">${esc(w.text)}</p>`; break;
        case "button": body = `${button({ label: w.label || "Learn more", url: w.url, icon: w.icon, pos: w.iconPos })}`; break;
      }
      return `<section class="gb-widget gb-widget-${w.type}">${w.type === "toc" ? "" : title}${body}</section>`;
    };
    const cls = `gb-post-layout gb-side-${s.side}${s.sticky ? " gb-sticky-side" : ""}${s.phone === "hide" ? " gb-side-hide-phone" : ""}`;
    return wrap("post-sidebar", s, ctx, `${s.progressBar ? `<div class="gb-progress" data-gb-progress aria-hidden="true"></div>` : ""}{{#post}}<div class="${cls}"><article class="${articleClasses(s, toc ? " gb-has-toc" : "")}">{{content}}</article><aside class="gb-sidebar" aria-label="Sidebar">${s.widgets.map(widget).join("")}</aside></div>{{/post}}`, id);
  },
  cssFor: (s) => (s.widgets.some((w) => w.type === "donate") ? `${DON_CSS}${DON_COMPACT_CSS}.gb-widget-donate-panel{padding-bottom:0;border-bottom:0}` : ""),
  css: `${PROSE_CSS}
.gb-post-layout{display:grid;grid-template-columns:minmax(0,1fr) 19rem;gap:3rem;align-items:start}.gb-side-left{grid-template-columns:19rem minmax(0,1fr)}.gb-side-left .gb-sidebar{order:-1}
.gb-sidebar{display:flex;flex-direction:column;gap:1.75rem}.gb-sticky-side .gb-sidebar{position:sticky;inset-block-start:var(--gb-sb-top,calc(var(--gb-hdr,0px) + 1.25rem))}
/* the article text and the sidebar start on the same line: no top margin on the first thing in either column */
.gb-post-layout>article>:first-child,.gb-sidebar>.gb-widget:first-child>:first-child{margin-block-start:0}
.gb-widget{padding-bottom:1.25rem;border-bottom:1px solid var(--gb-line)}.gb-widget:last-child{border-bottom:0}.gb-w-title{font-size:1rem;text-transform:uppercase;letter-spacing:.06em;color:var(--gb-muted);margin:0 0 .75rem}.gb-w-site{margin:0 0 .25rem}
.gb-w-list,.gb-tagcloud{list-style:none;margin:0;padding:0}.gb-w-list li{padding:.4rem 0}.gb-w-list a{color:var(--gb-text);text-decoration:none}.gb-w-list a:hover{color:var(--gb-link)}.gb-w-list .gb-meta{display:block;margin:.1rem 0 0}
.gb-tagcloud{display:flex;flex-wrap:wrap;gap:.4rem}.gb-tagcloud a{display:inline-block;padding:.15rem .65rem;border:1px solid var(--gb-line);border-radius:99px;text-decoration:none;color:var(--gb-text);font-size:.85rem}.gb-tagcloud a:hover{border-color:var(--gb-brand);color:var(--gb-link)}
.gb-form-stack{display:flex;flex-direction:column;margin:.5rem 0 0;max-width:none}.gb-widget .gb-btn{text-align:center}
.gb-toc-box summary{cursor:pointer;font-weight:600;margin-bottom:.5rem}.gb-toc-list{list-style:none;margin:0;padding:0;max-height:45vh;overflow:auto}.gb-toc-list a{display:block;padding:.25rem .6rem;border-inline-start:2px solid var(--gb-line);color:var(--gb-muted);text-decoration:none;font-size:.9rem}
.gb-toc-list .gb-toc-sub a{padding-inline-start:1.4rem}.gb-toc-list a:hover{color:var(--gb-text)}.gb-toc-list a[aria-current=true]{border-inline-start-color:var(--gb-brand);color:var(--gb-link);font-weight:600}
@media(max-width:900px){.gb-post-layout,.gb-side-left{grid-template-columns:minmax(0,1fr);gap:2rem}.gb-side-left .gb-sidebar{order:0}.gb-sticky-side .gb-sidebar{position:static}}
@media(max-width:720px){.gb-side-hide-phone .gb-sidebar{display:none}}`,
};
