import { z } from "zod";
import { BgFields, type SectionDef } from "./types.ts";
import { esc, url } from "../util.ts";
import { button, iconSvg, bgParts, IconField, IconPosField, portalSignup } from "./helpers.ts";
import { ratio } from "../contrast.ts";
const CONTRAST = '<svg class="gb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" /><path d="M12 18a6 6 0 0 0 0-12v12z" fill="currentColor" /></svg>';

const HeaderSchema = z.object({
  /** Content: logo, then the buttons (each button's switch, label, icon and look together), then the announcement. */
  logoText: z.string().default(""),
  tagline: z.boolean().default(false).describe("Show the site description under the logo."),
  showSearch: z.boolean().default(true),
  showSubscribe: z.boolean().default(true),
  showSignIn: z.boolean().default(false).describe("A Sign in link for visitors, and an Account link for signed-in members."),
  subscribeLabel: z.string().default("Subscribe"), subscribeIcon: IconField,
  subscribeStyle: z.enum(["filled", "outline", "link"]).default("filled"), subscribeIconPos: IconPosField,
  signInLabel: z.string().default("Sign in"),
  signInStyle: z.enum(["link", "button"]).default("link").describe("link: plain text in the menu's font. button: the same look as the Subscribe button."),
  /** A bar above the header for a short announcement. */
  announcement: z.string().max(200).default("").describe("A short message in a bar above the header. Leave empty for none."),
  announcementUrl: z.string().default(""), announcementTone: z.enum(["brand", "dark", "light"]).default("brand"),
  announcementDismiss: z.boolean().default(true).describe("Let visitors close the bar; their browser remembers it."),
  /** Style: the bar's look, then the menu's. */
  bg: z.enum(["solid", "surface", "brand", "glass", "transparent"]).default("solid").describe("solid: the page colour. surface: the soft panel colour. brand: your brand colour. glass: see-through with a blur. transparent: no background (use with Overlay on a hero picture)."),
  border: z.enum(["line", "none", "shadow"]).default("line").describe("What separates the header from the page."),
  shape: z.enum(["bar", "floating"]).default("bar").describe("bar: edge to edge. floating: a rounded, inset bar with a shadow."),
  lightText: z.boolean().default(false).describe("White header text, for a transparent header over a dark picture."),
  logoHeight: z.number().min(16).max(96).default(32),
  menuStyle: z.enum(["plain", "underline", "pill"]).default("plain").describe("How the current and hovered menu item is marked."),
  menuSize: z.enum(["small", "normal", "large"]).default("normal"),
  menuUppercase: z.boolean().default(false),
  submenuStyle: z.enum(["card", "plain", "accent"]).default("card").describe("The dropdown panel. card: bordered with a shadow. plain: flat, no border. accent: a coloured top edge."),
  submenuIndicator: z.enum(["caret", "chevron", "none"]).default("caret").describe("The little arrow beside a link that has a dropdown. On phones it is always shown."),
  submenuMotion: z.enum(["none", "fade", "slide"]).default("none").describe("How the dropdown appears on larger screens. Off for visitors who prefer less motion."),
  submenuWidth: z.enum(["auto", "wide"]).default("auto"),
  /** Layout: where things sit. */
  /** left: logo then menu; center: menu | logo | actions; stacked: logo above a centred menu. */
  layout: z.enum(["left", "center", "stacked"]).default("left"),
  height: z.enum(["slim", "normal", "tall"]).default("normal"),
  width: z.enum(["narrow", "normal", "wide", "full"]).default("normal").describe("How wide the logo and menu area is: narrow, normal (lines up with the page content), wide, or full (reaches the screen edges)."),
  frame: z.enum(["full", "contained"]).default("full").describe("full: the bar reaches the screen edges. contained: a rounded panel inside the page width, with the page showing around it."),
  menuAlign: z.enum(["end", "start", "center"]).default("end").describe("Where the menu sits in the bar (left layout)."),
  sticky: z.boolean().default(true),
  overlay: z.boolean().default(false).describe("Lay the header over the top of the page (over a hero picture) instead of above it. It scrolls away with the page, so Sticky is ignored."),
});
const hash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
export const header: SectionDef<typeof HeaderSchema> = {
  type: "header", label: "Header", category: "Header", pages: ["*"], global: true,
  schema: HeaderSchema,
  render(s, ctx) {
    const logo = `{{#if @site.logo}}<img class="gb-logo" src="{{@site.logo}}" alt="{{@site.title}}" style="height:${s.logoHeight}px" height="${s.logoHeight}" decoding="sync" fetchpriority="high">{{else}}<span class="gb-logo-text">${s.logoText ? esc(s.logoText) : "{{@site.title}}"}</span>{{/if}}`;
    const toggle = ctx.design.darkMode === "toggle"
      ? `<button class="gb-icon-btn" type="button" data-gb-theme-toggle aria-label="${esc(ctx.t("Toggle dark mode"))}">${CONTRAST}</button>` : "";
    const search = s.showSearch ? `<button class="gb-icon-btn" type="button" data-ghost-search aria-label="${esc(ctx.t("Search"))}">${iconSvg("search")}</button>` : "";
    const sub = s.showSubscribe ? `{{#unless @member}}${button({ label: s.subscribeLabel === "Subscribe" ? ctx.t("Subscribe") : s.subscribeLabel, url: "#/portal/signup", icon: s.subscribeIcon, pos: s.subscribeIconPos, ghost: s.subscribeStyle === "outline", extra: 'data-portal="signup"' })}{{/unless}}` : "";
    const signLabel = s.signInLabel === "Sign in" ? ctx.t("Sign in") : s.signInLabel;
    const signLink = (href: string, portal: string, label: string) => s.signInStyle === "button"
      ? button({ label, url: href, ghost: s.subscribeStyle === "outline", extra: `data-portal="${portal}"` }).replace('class="gb-btn', 'class="gb-signin-btn gb-btn')
      : `<a class="gb-signin" href="${href}" data-portal="${portal}">${esc(label)}</a>`;
    const signin = s.showSignIn ? `{{#if @member}}${signLink("#/portal/account", "account", ctx.t("Account"))}{{else}}${signLink("#/portal/signin", "signin", signLabel)}{{/if}}` : "";
    // On phones the bar keeps only the logo and the menu button; search, dark mode, sign in and subscribe move into the menu panel (hidden on larger screens).
    const subLabel = s.subscribeLabel === "Subscribe" ? ctx.t("Subscribe") : s.subscribeLabel;
    const mSearch = s.showSearch ? `<button class="gb-nav-act" type="button" data-ghost-search>${esc(ctx.t("Search"))}</button>` : "";
    const mToggle = ctx.design.darkMode === "toggle" ? `<button class="gb-nav-act" type="button" data-gb-theme-toggle>${esc(ctx.t("Toggle dark mode"))}</button>` : "";
    const mSign = s.showSignIn ? `{{#if @member}}<a class="gb-nav-act" href="#/portal/account" data-portal="account">${esc(ctx.t("Account"))}</a>{{else}}<a class="gb-nav-act" href="#/portal/signin" data-portal="signin">${esc(signLabel)}</a>{{/if}}` : "";
    const mSub = s.showSubscribe ? `{{#unless @member}}${button({ label: subLabel, url: "#/portal/signup", icon: s.subscribeIcon, pos: s.subscribeIconPos, ghost: s.subscribeStyle === "outline", extra: 'data-portal="signup"' })}{{/unless}}` : "";
    const mActs = [mSearch, mToggle, mSign, mSub].some(Boolean) ? `<div class="gb-nav-actions">${mSearch}${mToggle}${mSign}${mSub}</div>` : "";
    const ann = s.announcement ? `<div class="gb-announce gb-an-${s.announcementTone}" data-gb-announce="${hash(s.announcement)}"><p class="gb-announce-text">${s.announcementUrl ? `<a href="${url(s.announcementUrl)}">${esc(s.announcement)}</a>` : esc(s.announcement)}</p>${s.announcementDismiss ? `<button type="button" class="gb-announce-x" data-gb-ann-close hidden aria-label="${esc(ctx.t("Close"))}">×</button>` : ""}</div>` : "";
    const cls = ["gb-header", `gb-h-${s.height}`, `gb-hl-${s.layout}`, s.sticky && !s.overlay ? "gb-sticky" : "", `gb-hbg-${s.bg}`, `gb-hbd-${s.border}`, `gb-hsh-${s.shape}`, `gb-hw-${s.width}`, `gb-hfr-${s.frame}`, s.overlay ? "gb-hov" : "", s.lightText ? "gb-hlt" : "", `gb-hma-${s.menuAlign}`, `gb-hms-${s.menuStyle}`, `gb-hmz-${s.menuSize}`, s.menuUppercase ? "gb-hmu" : "", `gb-hss-${s.submenuStyle}`, `gb-hsi-${s.submenuIndicator}`, `gb-hsm-${s.submenuMotion}`, `gb-hsw-${s.submenuWidth}`, `gb-hsb-${s.subscribeStyle}`, s.tagline ? "gb-htag" : ""].filter(Boolean).join(" ");
    // The announcement normally sits above the header (and scrolls away); when the header overlays the page it travels with it.
    return `${s.overlay ? "" : ann}<header class="${cls}" ${ctx.preview ? 'data-gb-id="header" data-gb-type="header"' : ""}>${s.overlay ? ann : ""}
<div class="gb-header-inner"><a class="gb-brand" href="{{@site.url}}">${logo}${s.tagline ? `{{#if @site.description}}<span class="gb-brand-tag">{{@site.description}}</span>{{/if}}` : ""}</a>
<button class="gb-menu-btn" type="button" aria-expanded="false" aria-controls="gb-nav" data-gb-menu>☰<span class="gb-sr">Menu</span></button>
<nav id="gb-nav" class="gb-nav" aria-label="Main">{{navigation}}${mActs}</nav>
<div class="gb-actions">${search}${toggle}${signin}${sub}</div></div></header>`;
  },
  css: `.gb-header{position:relative;background:var(--gb-bg);border-bottom:1px solid var(--gb-line);z-index:20}.gb-sticky{position:sticky;top:0}
.gb-header-inner{max-width:var(--gb-page);margin:0 auto;padding-inline:1.25rem;display:flex;align-items:center;gap:1.5rem}
.gb-hl-left .gb-header-inner{justify-content:flex-start}.gb-hl-center .gb-header-inner{display:grid;grid-template-columns:1fr auto 1fr;gap:1rem}.gb-hl-center .gb-brand{grid-column:2;grid-row:1;justify-self:center}.gb-hl-center .gb-nav{grid-column:1;grid-row:1;margin-inline-start:0;justify-self:start}.gb-hl-center .gb-actions{grid-column:3;grid-row:1;justify-self:end}.gb-hl-center .gb-menu-btn{display:none}
.gb-hl-stacked .gb-header-inner{flex-wrap:wrap;justify-content:center;min-height:0!important;padding-block:.5rem!important;row-gap:.5rem}.gb-hl-stacked .gb-brand{flex:1 0 100%;text-align:center}.gb-hl-stacked .gb-nav{margin-inline:0;flex:1 0 100%}.gb-hl-stacked .gb-nav>ul{justify-content:center}.gb-hl-stacked .gb-actions{position:absolute;inset-block-start:1rem;inset-inline-end:1.25rem}.gb-hl-stacked .gb-header-inner{position:relative}
.gb-header .gb-header-inner .gb-btn{padding:.5rem 1.05rem;font-size:.9rem;line-height:1.3}.gb-h-slim .gb-header-inner{min-height:52px}.gb-h-normal .gb-header-inner{min-height:68px}.gb-h-tall .gb-header-inner{min-height:88px}
/* A tall logo keeps its breathing room: the bar grows with it instead of clipping */
.gb-h-slim .gb-brand{padding-block:8px}.gb-h-normal .gb-brand{padding-block:16px}.gb-h-tall .gb-brand{padding-block:26px}
.gb-brand{display:flex;align-items:center;font-family:var(--gb-font-h);font-weight:700;text-decoration:none;color:var(--gb-text);font-size:1.2rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.gb-nav{margin-inline-start:auto;min-width:0}/* The header stays invisible (its space kept) until main.js has built the dropdowns and the logo and fonts have loaded, then fades in. While hidden the nav is held to one row so the header already has its final height. If the script never runs, the animations reveal it after 3s. */.gb-header{opacity:0;visibility:hidden;animation:gb-hd-in 0s 3s forwards}.gb-header.gb-ready{opacity:1;visibility:visible;transition:opacity .35s ease;animation:none}.gb-nav>ul{animation:gb-nav-in 0s 3s forwards}.gb-nav-ready>ul{animation:none}@media(min-width:961px){.gb-nav:not(.gb-nav-ready)>ul{flex-wrap:nowrap;overflow:hidden}}@keyframes gb-hd-in{to{opacity:1;visibility:visible}}@keyframes gb-nav-in{to{flex-wrap:wrap;overflow:visible}}@media(prefers-reduced-motion:reduce){.gb-header:not(.gb-ready){animation:gb-hd-in 0s 3s forwards!important}.gb-nav:not(.gb-nav-ready)>ul{animation:gb-nav-in 0s 3s forwards!important}}.gb-nav ul{display:flex;flex-wrap:wrap;gap:.2rem 1.5rem;list-style:none;margin:0;padding:0}.gb-nav>ul>li>a{white-space:nowrap}
.gb-nav li{position:relative}.gb-has-sub{display:flex;align-items:center;gap:.15rem}.gb-sub-btn{background:none;border:0;color:var(--gb-text);cursor:pointer;padding:.2rem .3rem;font:inherit;line-height:1}
.gb-nav .gb-sub{display:none;position:absolute;top:100%;inset-inline-start:0;flex-direction:column;gap:.1rem;min-width:11rem;margin-top:.4rem;padding:.4rem;background:var(--gb-bg);border:1px solid var(--gb-line);border-radius:var(--gb-radius);box-shadow:var(--gb-shadow);z-index:30}
.gb-nav .gb-sub::before{content:"";position:absolute;inset-inline:0;inset-block-end:100%;block-size:.75rem}/* hover bridge: the pointer can cross the gap to the panel without closing it */
.gb-nav .gb-sub a{display:block;padding:.45rem .7rem;border-radius:calc(var(--gb-radius)/2);transition:background-color .12s,color .12s}.gb-nav .gb-sub a:hover,.gb-nav .gb-sub a:focus-visible{background:color-mix(in srgb,var(--gb-brand) 14%,var(--gb-bg));color:var(--gb-link)}.gb-nav .gb-sub a:focus-visible{outline:2px solid var(--gb-link);outline-offset:-2px}.gb-has-sub.open>.gb-sub{display:flex}.gb-has-sub.open>.gb-sub-btn span:first-child{display:inline-block;transform:rotate(180deg)}
.gb-sub-ico{display:inline-block;line-height:1}.gb-sub-ico::before{content:"\\25BE"}.gb-hsi-caret .gb-sub-ico::before{content:"\\25BE"}.gb-hsi-chevron .gb-sub-ico::before{content:"";display:block;inline-size:.45em;block-size:.45em;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-.12em) rotate(45deg)}.gb-hsi-none .gb-sub-ico::before{opacity:0}.gb-hsi-none .gb-sub-btn:focus-visible .gb-sub-ico::before{opacity:1}
.gb-hss-card .gb-nav .gb-sub{box-shadow:var(--gb-shadow)}.gb-hss-plain .gb-nav .gb-sub{border-color:transparent;box-shadow:none}.gb-hss-accent .gb-nav .gb-sub{border-block-start:3px solid var(--gb-brand);border-radius:0 0 var(--gb-radius) var(--gb-radius)}.gb-hsw-auto .gb-nav .gb-sub{min-width:11rem}.gb-hsw-wide .gb-nav .gb-sub{min-width:18rem}
@media(hover:hover) and (min-width:961px){.gb-has-sub:hover>.gb-sub,.gb-has-sub:focus-within>.gb-sub{display:flex}.gb-nohover .gb-has-sub>.gb-sub{display:none}}
@media(min-width:961px){.gb-hsm-none .gb-nav .gb-sub{animation:none}.gb-hsm-fade .gb-nav .gb-sub,.gb-hsm-slide .gb-nav .gb-sub{animation:gb-sub-in .18s ease-out both}.gb-hsm-slide .gb-nav .gb-sub{--gb-sub-from:translateY(-.4rem)}.gb-hsm-fade .gb-nav .gb-sub{--gb-sub-from:none}}
@media(max-width:960px){.gb-hsi-none .gb-sub-ico::before{opacity:1}}
@keyframes gb-sub-in{from{opacity:0;transform:var(--gb-sub-from,none)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){.gb-hsm-fade .gb-nav .gb-sub,.gb-hsm-slide .gb-nav .gb-sub{animation:none}}
.gb-nav a:not(.gb-btn){color:var(--gb-text);text-decoration:none}.gb-nav a:not(.gb-btn):hover,.gb-nav .nav-current a{color:var(--gb-link)}.gb-nav .gb-btn{text-decoration:none}
.gb-actions{display:flex;flex:none;gap:.5rem;align-items:center}.gb-menu-btn{display:none;margin-inline-start:auto}
.gb-icon-btn,.gb-menu-btn{background:none;border:0;color:var(--gb-text);font-size:1.2rem;cursor:pointer;padding:.4rem;min-width:36px;min-height:36px;border-radius:var(--gb-radius)}.gb-icon-btn{display:inline-flex;align-items:center;justify-content:center}.gb-icon-btn .gb-ico{inline-size:1.25rem;block-size:1.25rem;vertical-align:baseline}
@media(max-width:960px){.gb-header-inner{gap:.5rem;padding-inline:.75rem}.gb-brand{flex:1}.gb-menu-btn{display:block;margin-inline-start:0;order:3}.gb-actions{order:2}.gb-actions .gb-btn{padding:.3rem .7rem;font-size:.85rem;white-space:nowrap}.gb-nav{display:none;position:absolute;top:100%;inset-inline:0;background:var(--gb-bg);border-bottom:1px solid var(--gb-line);padding:1rem 1.25rem;margin:0}
.gb-nav.open{display:block}.gb-nav ul{flex-direction:column;gap:.75rem}.gb-nav .gb-sub::before{display:none}.gb-nav .gb-sub{position:static;margin:.4rem 0 0;padding:0;padding-inline-start:.75rem;border:0;box-shadow:none;background:none;min-width:0}.gb-has-sub{flex-wrap:wrap}.gb-has-sub>.gb-sub{flex-basis:100%}.gb-actions{margin-inline-start:0}}
@media(max-width:960px){.gb-hl-center .gb-header-inner{display:flex}.gb-hl-center .gb-menu-btn{display:block;order:3}.gb-hl-center .gb-brand{justify-self:auto}}
/* Header options */
.gb-hbg-solid{background:var(--gb-bg)}.gb-hbd-line{border-bottom:1px solid var(--gb-line)}.gb-hsh-bar{border-radius:0}.gb-hw-normal .gb-header-inner{max-width:var(--gb-page)}.gb-hw-narrow .gb-header-inner{max-width:var(--gb-narrow)}.gb-hw-wide .gb-header-inner{max-width:90rem}.gb-hma-end:not(.gb-hl-center):not(.gb-hl-stacked) .gb-nav{margin-inline-start:auto}.gb-hms-plain .gb-nav a{text-decoration:none}.gb-hmz-normal .gb-nav a{font-size:1rem}.gb-hsb-filled .gb-actions .gb-btn{white-space:nowrap}
.gb-hbg-surface{background:var(--gb-surface)}.gb-hbg-brand{background:var(--gb-brand);--gb-text:var(--gb-on-brand);--gb-muted:color-mix(in srgb,var(--gb-on-brand) 88%,transparent);--gb-link:var(--gb-on-brand);--gb-line:color-mix(in srgb,var(--gb-on-brand) 35%,transparent);--gb-bg:var(--gb-brand);--gb-surface:color-mix(in srgb,var(--gb-on-brand) 14%,transparent)}.gb-hbg-brand .gb-btn{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}.gb-hbg-brand .gb-btn-ghost{background:transparent;color:var(--gb-on-brand)}
.gb-hbg-glass{background:color-mix(in srgb,var(--gb-bg) 72%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}.gb-hbg-transparent{background:transparent;border-bottom-color:transparent}
.gb-hbd-none{border-bottom:0}.gb-hbd-shadow{border-bottom:0;box-shadow:var(--gb-shadow)}
.gb-hsh-floating{margin-block:.75rem;margin-inline:auto;width:calc(100% - 1.5rem);max-width:calc(var(--gb-page) - 1rem);border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*2);box-shadow:var(--gb-shadow)}.gb-hsh-floating.gb-sticky{top:.5rem}.gb-hsh-floating .gb-header-inner{padding-inline:1.25rem}
.gb-hw-full .gb-header-inner{max-width:none}.gb-hfr-full{--gb-hfr:1}.gb-hfr-contained{width:calc(100% - 2.5rem);max-width:calc(var(--gb-page) - 2.5rem);margin-block-start:.75rem;margin-inline:auto;border-radius:calc(var(--gb-radius)*2)}.gb-hfr-contained.gb-sticky{top:.5rem}.gb-hfr-contained .gb-header-inner{padding-inline:1.25rem}
.gb-hov{position:absolute;inset-inline:0;top:0;width:100%}.gb-hov.gb-hsh-floating{width:calc(100% - 1.5rem);inset-inline:0}
.gb-hlt{--gb-text:#fff;--gb-link:#fff;--gb-muted:rgba(255,255,255,.85);--gb-line:rgba(255,255,255,.35);--gb-bg:#111}.gb-hlt .gb-sub{background:#111;border-color:rgba(255,255,255,.3)}
.gb-hma-start:not(.gb-hl-center):not(.gb-hl-stacked) .gb-nav{margin-inline-start:0}.gb-hma-center:not(.gb-hl-center):not(.gb-hl-stacked) .gb-nav{margin-inline:auto}
.gb-hms-underline .gb-nav>ul>li>a{display:inline-block;padding-block:.35rem;border-bottom:2px solid transparent}.gb-hms-underline .gb-nav>ul>li>a:hover,.gb-hms-underline .gb-nav .nav-current>a{border-bottom-color:currentColor}
.gb-hms-pill .gb-nav>ul>li>a{display:inline-block;padding:.35rem .85rem;border-radius:2rem}.gb-hms-pill .gb-nav>ul>li>a:hover,.gb-hms-pill .gb-nav .nav-current>a{background:color-mix(in srgb,var(--gb-text) 12%,transparent)}
.gb-hmz-small .gb-nav a{font-size:.85rem}.gb-hmz-large .gb-nav a{font-size:1.1rem}.gb-hmu .gb-nav a{text-transform:uppercase;letter-spacing:.06em;font-size:.8rem}.gb-hmu.gb-hmz-large .gb-nav a{font-size:.95rem}
.gb-logo{display:block;max-width:100%}.gb-logo-text{overflow:hidden;text-overflow:ellipsis}.gb-hl-stacked .gb-brand{justify-content:center}.gb-htag .gb-brand{flex-direction:column;align-items:flex-start;justify-content:center;line-height:1.15}.gb-hl-stacked.gb-htag .gb-brand{align-items:center}.gb-brand-tag{font-family:var(--gb-font-b);font-weight:400;font-size:.75rem;color:var(--gb-muted);overflow:hidden;text-overflow:ellipsis}
.gb-hsb-link .gb-actions .gb-btn{background:none;border:0;box-shadow:none;padding-inline:.4rem;color:var(--gb-link);text-decoration:underline}
.gb-signin{color:var(--gb-text);text-decoration:none;font:inherit;font-size:1rem;white-space:nowrap}.gb-signin:hover{color:var(--gb-link)}.gb-hmz-small .gb-signin{font-size:.85rem}.gb-hmz-large .gb-signin{font-size:1.1rem}.gb-hmu .gb-signin{text-transform:uppercase;letter-spacing:.06em;font-size:.8rem}.gb-hmu.gb-hmz-large .gb-signin{font-size:.95rem}.gb-signin-btn{white-space:nowrap}
.gb-announce{position:relative;display:flex;align-items:center;justify-content:center;gap:.75rem;padding:.55rem 2.75rem;text-align:center;font-size:.9rem}.gb-announce[hidden]{display:none}.gb-announce-text{margin:0}.gb-announce a{color:inherit;text-decoration:underline}
.gb-an-brand{background:var(--gb-brand);color:var(--gb-on-brand)}.gb-an-dark{background:#111827;color:#fff}.gb-an-light{background:var(--gb-surface);color:var(--gb-text)}
.gb-announce-x{position:absolute;inset-inline-end:.5rem;inset-block-start:50%;transform:translateY(-50%);width:2rem;height:2rem;border:0;border-radius:50%;background:none;color:inherit;font-size:1.3rem;line-height:1;cursor:pointer}.gb-announce-x:hover{background:color-mix(in srgb,currentColor 18%,transparent)}.gb-announce-x[hidden]{display:none}
.gb-hov .gb-announce{position:relative}
@media(max-width:960px){.gb-hlt .gb-nav{background:#111}.gb-hbg-brand .gb-nav,.gb-hbg-surface .gb-nav,.gb-hbg-glass .gb-nav,.gb-hbg-transparent .gb-nav{background:var(--gb-bg)}.gb-hbg-surface .gb-nav{background:var(--gb-surface)}}
.gb-nav-actions{display:none}
@media(max-width:720px){.gb-hsh-floating{width:calc(100% - 1rem)}.gb-actions{display:none}.gb-nav-actions{display:flex;flex-direction:column;align-items:stretch;gap:.5rem;margin-top:1rem;padding-top:1rem;border-top:1px solid var(--gb-line)}.gb-nav-act{display:flex;align-items:center;width:100%;padding:.55rem 0;border:0;background:none;color:var(--gb-text);font:inherit;text-align:start;text-decoration:none;cursor:pointer;min-height:44px}.gb-nav-act:hover{color:var(--gb-link)}.gb-nav-actions .gb-btn{justify-content:center;text-align:center;width:100%}}`,
};

const SOCIALS = ["twitter", "facebook", "instagram", "youtube", "linkedin", "github", "mastodon", "tiktok", "twitch", "dribbble", "email", "website"] as const;
const SOCIAL_LABEL: Record<string, string> = { twitter: "X", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", linkedin: "LinkedIn", github: "GitHub", mastodon: "Mastodon", tiktok: "TikTok", twitch: "Twitch", dribbble: "Dribbble", email: "Email", website: "Website", rss: "RSS" };
/** Icon-set names for each network (the set has no Mastodon or TikTok marks, so those use a close stand-in). */
const SOCIAL_ICON: Record<string, string> = { twitter: "x-logo", facebook: "facebook", instagram: "instagram", youtube: "youtube", linkedin: "linkedin", github: "github", mastodon: "mastodon", tiktok: "tiktok", twitch: "twitch", dribbble: "dribbble", email: "mail", website: "globe", rss: "rss" };
const FooterSchema = z.object({
  show: z.boolean().default(true).describe("Show the footer. Off: the theme has no footer at all (its menu, social links, newsletter band and Powered by credit go with it; the settings are kept for when you turn it back on)."),
  sticky: z.boolean().default(false).describe("Pin the footer to the bottom of the screen while the page scrolls. On phones only the compact layouts (Simple, Centred, Minimal) pin; Brand, Columns and Newsletter scroll normally."),
  lightText: z.boolean().default(false).describe("White footer text, for a transparent footer over a dark picture."),
  text: z.string().default(""),
  showMenu: z.boolean().default(true),
  poweredBy: z.boolean().default(true),
  /** simple: one row; centered: stacked and centred; columns: text, menu and credit in columns; newsletter: a sign-up band above one row; brand: site name, blurb and links beside menu columns; minimal: one small centred line. */
  layout: z.enum(["simple", "centered", "columns", "newsletter", "brand", "minimal"]).default("simple"),
  bg: z.enum(["page", "surface", "brand", "dark", "color", "gradient", "gradient-custom", "image", "video", "kenburns", "glass", "transparent"]).default("page").describe("glass: see-through with a blur. transparent: no background (use with Sticky, or over a page picture). page: the page colour. surface: the soft panel colour. brand: your brand colour. dark: near-black. color: one colour you choose. gradient: from your brand colour. gradient-custom: your own two colours and angle. image / video: a picture or looping video behind the footer, darkened by Overlay. kenburns: several photos that slowly pan, zoom and fade behind the footer."),
  bgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "A colour like #1f2937").default("#1f2937").describe("The colour (Background: color). Text turns black or white to stay readable."),
  ...BgFields,
  border: z.enum(["line", "none"]).default("line").describe("A thin line above the footer."),
  width: z.enum(["narrow", "normal", "wide", "full"]).default("normal").describe("How wide the footer content is: narrow, normal (lines up with the page content), wide, or full (reaches the screen edges)."),
  frame: z.enum(["full", "contained"]).default("full").describe("full: the footer and its background reach the screen edges. contained: a rounded panel inside the page width, with the page showing around it."),
  spacing: z.enum(["compact", "normal", "roomy"]).default("normal").describe("Space above and below the footer content."),
  spaceAbove: z.number().min(0).max(6).default(1).describe("Space above the footer, in em: 1 is the Design \u2192 Spacing size (80px on Normal). It adds to the last section's own Space below; 0 puts the footer right against it."),
  menuStyle: z.enum(["inline", "stacked"]).default("inline").describe("inline: menu links in a row. stacked: one under another (in the simple, centred and minimal layouts)."),
  description: z.string().default("").describe("A short blurb under the site name (Brand layout). Empty uses the site description."),
  showLogo: z.boolean().default(true).describe("Show the site logo or name above the blurb (Brand layout)."),
  showPrimaryMenu: z.boolean().default(true).describe("Also list the main navigation as a column (Brand layout)."),
  primaryTitle: z.string().default("Explore"), secondaryTitle: z.string().default("More"),
  twitter: z.string().default(""), facebook: z.string().default(""), instagram: z.string().default(""), youtube: z.string().default(""), linkedin: z.string().default(""), github: z.string().default(""), mastodon: z.string().default(""), tiktok: z.string().default(""), twitch: z.string().default(""), dribbble: z.string().default(""),
  email: z.string().default("").describe("An email address; it becomes a mail link."), website: z.string().default(""),
  socialStyle: z.enum(["text", "icons", "both"]).default("text").describe("text: names only. icons: round logos only. both: logo and name."),
  socialShape: z.enum(["plain", "circle", "square"]).default("plain").describe("A background behind each icon."),
  socialSize: z.enum(["small", "normal", "large"]).default("normal"),
  socialTitle: z.string().default("").describe("A small heading above the social links (Brand layout), like Follow us."),
  textAlign: z.enum(["auto", "start", "center", "end"]).default("auto").describe("Where the text sits in the simple, newsletter and minimal layouts."),
  fontSize: z.enum(["small", "normal", "large"]).default("normal"),
  linkStyle: z.enum(["plain", "underline", "hover"]).default("plain").describe("plain: links look like text. underline: always underlined. hover: underlined when pointed at."),
  columnRatio: z.enum(["wide", "equal"]).default("wide").describe("Brand and columns layouts: wide gives the first column twice the room."),
  baseDivider: z.boolean().default(true).describe("A line above the copyright row (Brand layout)."),
  rss: z.boolean().default(false).describe("Add an RSS link to the social links."),
  backToTop: z.boolean().default(false).describe("Add a 'Back to top' link."),
  newsletterTitle: z.string().default("Stay in the loop"), newsletterText: z.string().default("New posts, straight to your inbox."), newsletterButton: z.string().default("Subscribe"),
});
export const footer: SectionDef<typeof FooterSchema> = {
  type: "footer", label: "Footer", category: "Footer", pages: ["*"], global: true,
  schema: FooterSchema,
  render(s, ctx, id) {
    if (!s.show) return "";
    const k = esc(id ?? "footer");
    const band = s.layout === "newsletter" ? `<div class="gb-fnews"><div class="gb-fnews-copy"><p class="gb-fnews-title">${esc(s.newsletterTitle)}</p>${s.newsletterText ? `<p class="gb-muted">${esc(s.newsletterText)}</p>` : ""}</div>${portalSignup("gb-fnews-form", s.newsletterButton)}</div>` : "";
    const text = `<p class="gb-footer-text">${s.text ? esc(s.text) : "&copy; {{date format=\"YYYY\"}} {{@site.title}}"}</p>`;
    const secondary = `{{navigation type="secondary"}}`;
    const soc = (n: string, href: string, ext: boolean) => { const label = ctx.t(SOCIAL_LABEL[n]); const ic = s.socialStyle === "text" ? "" : iconSvg(SOCIAL_ICON[n]); const txt = s.socialStyle === "icons" ? `<span class="gb-sr">${esc(label)}</span>` : esc(label); return `<li><a class="gb-fsl" href="${href}"${ext ? ' rel="me noopener" target="_blank"' : ""}>${ic}${txt}</a></li>`; };
    const links = SOCIALS.filter((n) => s[n].trim()).map((n) => soc(n, n === "email" ? url(/^mailto:/i.test(s.email.trim()) ? s.email : `mailto:${s.email.trim()}`) : url(s[n]), n !== "email")).join("") + (s.rss ? soc("rss", `{{@site.url}}${ctx.feedPath ?? "/rss/"}`, false) : "");
    const social = links ? `${s.socialTitle && s.layout === "brand" ? `<p class="gb-fcol-title gb-fsoc-title">${esc(s.socialTitle)}</p>` : ""}<ul class="gb-fsocial gb-fss-${s.socialStyle} gb-fsh-${s.socialShape} gb-fsz-${s.socialSize}" aria-label="${esc(ctx.t("Follow"))}">${links}</ul>` : "";
    const top = s.backToTop ? `<a class="gb-ftop" href="#top">${esc(ctx.t("Back to top"))}</a>` : "";
    const credit = s.poweredBy ? `<a class="gb-muted" href="https://ghost.org" target="_blank" rel="noopener">Powered by Ghost</a>` : "";
    const bp = bgParts({ ...s, background: s.bg === "color" || s.bg === "gradient" ? "none" : s.bg }, ctx);
    const own = ["page", "surface", "brand", "dark", "glass", "transparent"].includes(s.bg);
    let bgCls = "", bgStyle = bp.style;
    if (s.bg === "color") { bgCls = "gb-bg-brand"; bgStyle = [`--gb-brand:${s.bgColor}`, `--gb-on-brand:${ratio("#ffffff", s.bgColor) >= ratio("#000000", s.bgColor) ? "#ffffff" : "#000000"}`]; }
    else if (s.bg === "gradient") bgCls = "gb-bg-gradient";
    else if (!own) bgCls = `gb-bg-${bp.kind}${bp.media ? " gb-has-bgm" : ""}`;
    const cls = `${bgCls ? bgCls + " " : ""}gb-footer gb-fl-${s.layout} gb-fbg-${s.bg} gb-fbd-${s.border} gb-fw-${s.width} gb-ffr-${s.frame} gb-fsp-${s.spacing} gb-fms-${s.menuStyle} gb-fta-${s.textAlign} gb-ffs-${s.fontSize} gb-fls-${s.linkStyle} gb-fcr-${s.columnRatio}${s.baseDivider ? "" : " gb-fnobase"}${s.sticky ? ` gb-fsticky${["simple", "centered", "minimal"].includes(s.layout) ? "" : " gb-fsticky-big"}` : ""}${s.lightText ? " gb-flt" : ""}`;
    if (s.spaceAbove !== 1) bgStyle = [...bgStyle, `--gb-fgap:${s.spaceAbove}`];
    const attr = `${bgStyle.length ? `style="${bgStyle.join(";")}" ` : ""}${ctx.preview ? 'data-gb-id="footer" data-gb-type="footer"' : ""}`;
    const media = own || s.bg === "color" || s.bg === "gradient" ? "" : bp.media;
    if (s.layout === "brand") {
      const blurb = s.description ? esc(s.description) : "{{@site.description}}";
      const logo = s.showLogo ? `<a class="gb-fbrand" href="{{@site.url}}">{{#if @site.logo}}<img src="{{@site.logo}}" alt="{{@site.title}}" height="32">{{else}}{{@site.title}}{{/if}}</a>` : "";
      const prim = s.showPrimaryMenu ? `<nav class="gb-fcol" aria-label="${esc(s.primaryTitle)}"><p class="gb-fcol-title">${esc(s.primaryTitle)}</p>{{navigation}}</nav>` : "";
      const sec = s.showMenu ? `<nav class="gb-fcol" aria-label="${esc(s.secondaryTitle)}"><p class="gb-fcol-title">${esc(s.secondaryTitle)}</p>${secondary}</nav>` : "";
      return `<footer class="${cls}" ${attr}>${media}<div class="gb-footer-inner"><div class="gb-fabout">${logo}<p class="gb-fblurb">${blurb}</p>${social}</div>${prim}${sec}</div><div class="gb-footer-inner gb-fbase">${text}${top}${credit}</div></footer>`;
    }
    return `<footer class="${cls}" ${attr}>${media}${band}<div class="gb-footer-inner">
${text}
${s.showMenu ? `<nav aria-label="Footer">${secondary}</nav>` : ""}
${social}${top}${credit}</div></footer>`;
  },
  css: `.gb-footer{border-top:1px solid var(--gb-line);margin-top:calc(var(--gb-fgap,1)*var(--gb-space));padding:2rem 0;color:var(--gb-muted)}
.gb-footer-inner{max-width:var(--gb-page);margin:0 auto;padding:0 1.25rem;display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between}
.gb-footer ul{display:flex;gap:1.25rem;list-style:none;margin:0;padding:0}.gb-footer a{color:inherit}.gb-fbg-dark .gb-btn,.gb-fbg-page .gb-btn,.gb-fbg-surface .gb-btn{color:var(--gb-on-brand)}.gb-footer-text{margin:0}
.gb-fl-simple .gb-footer-inner,.gb-fl-newsletter .gb-footer-inner{flex-wrap:wrap}.gb-fl-centered .gb-footer-inner{flex-direction:column;justify-content:center;text-align:center}.gb-fl-centered ul{justify-content:center;flex-wrap:wrap}
.gb-fl-columns .gb-footer-inner{display:grid;grid-template-columns:2fr 1fr 1fr;align-items:start;gap:2rem}.gb-fl-columns ul{flex-direction:column;gap:.5rem}.gb-fl-columns .gb-muted{justify-self:end}
.gb-fnews{max-width:var(--gb-page);margin:0 auto 2rem;padding:1.5rem 1.25rem;display:flex;flex-wrap:wrap;gap:1rem 2rem;align-items:center;justify-content:space-between;border-bottom:1px solid var(--gb-line)}.gb-fnews-title{margin:0;font-family:var(--gb-font-h);font-size:1.3rem;color:var(--gb-text)}.gb-fnews-copy p{margin:.2rem 0 0}.gb-fnews-form{margin:0;flex:1 1 22rem;max-width:30rem}
.gb-fbd-line{border-top:1px solid var(--gb-line)}.gb-fbd-none{border-top:0}.gb-fw-normal .gb-footer-inner{max-width:var(--gb-page)}.gb-fw-narrow .gb-footer-inner{max-width:var(--gb-narrow)}.gb-fw-wide .gb-footer-inner{max-width:90rem}.gb-fw-full .gb-footer-inner{max-width:none}.gb-ffr-full{--gb-ffr:1}.gb-ffr-contained{width:calc(100% - 2.5rem);max-width:calc(var(--gb-page) - 2.5rem);margin-inline:auto;margin-block-end:1.5rem;border:1px solid var(--gb-line);border-radius:calc(var(--gb-radius)*2);overflow:hidden;position:relative}.gb-fsp-normal{padding-block:2rem}.gb-fms-inline ul{flex-wrap:wrap}
.gb-fsp-compact{padding-block:1rem}.gb-fsp-roomy{padding-block:3.5rem}
.gb-fsticky{position:sticky;bottom:0;z-index:30}.gb-fsticky.gb-ffr-contained{bottom:.5rem}
.gb-fbg-glass{background:color-mix(in srgb,var(--gb-bg) 72%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}.gb-fbg-transparent{background:transparent;border-top-color:transparent}.gb-flt{--gb-text:#fff;--gb-muted:#e5e7eb;--gb-link:#fff;--gb-line:rgba(255,255,255,.3);color:#e5e7eb}
@media(max-width:720px){.gb-fsticky-big{position:static}}
.gb-fbg-page{background:transparent}.gb-fbg-surface{background:var(--gb-surface)}
.gb-fbg-brand{background:var(--gb-brand);color:var(--gb-on-brand);--gb-text:var(--gb-on-brand);--gb-muted:color-mix(in srgb,var(--gb-on-brand) 82%,transparent);--gb-link:var(--gb-on-brand);--gb-line:color-mix(in srgb,var(--gb-on-brand) 35%,transparent);--gb-bg:var(--gb-brand);--gb-surface:color-mix(in srgb,var(--gb-on-brand) 14%,transparent)}.gb-fbg-brand .gb-btn{background:var(--gb-on-brand);color:var(--gb-brand);border-color:var(--gb-on-brand)}
.gb-fbg-dark{background:#111827;color:#d1d5db;--gb-text:#fff;--gb-muted:#cbd5e1;--gb-link:#fff;--gb-line:rgba(255,255,255,.22);--gb-bg:#111827;--gb-surface:rgba(255,255,255,.08)}
.gb-fbg-color,.gb-fbg-gradient,.gb-fbg-gradient-custom,.gb-fbg-image,.gb-fbg-video{color:var(--gb-muted)}.gb-footer.gb-has-bgm{border-top-color:transparent}
.gb-fms-stacked ul{flex-direction:column;gap:.5rem}.gb-fl-centered.gb-fms-stacked ul{align-items:center}
.gb-fl-minimal .gb-footer-inner{flex-direction:column;justify-content:center;text-align:center;gap:.5rem;font-size:.9rem}.gb-fl-minimal ul{justify-content:center;flex-wrap:wrap;gap:.5rem 1rem}.gb-fl-minimal.gb-fms-stacked ul{align-items:center}
.gb-fl-brand .gb-footer-inner:not(.gb-fbase){display:grid;grid-template-columns:2fr 1fr 1fr;align-items:start;gap:2rem}.gb-fl-brand ul{flex-direction:column;gap:.5rem}.gb-fl-brand .gb-fsocial{flex-direction:row;flex-wrap:wrap;gap:.5rem 1rem;margin-block-start:1rem}
.gb-fbase{margin-block-start:2rem;padding-block-start:1.25rem;border-top:1px solid var(--gb-line);font-size:.9rem}
.gb-fbrand{display:inline-block;font-family:var(--gb-font-h);font-weight:700;font-size:1.3rem;color:var(--gb-text);text-decoration:none}.gb-fbrand img{display:block;height:32px;width:auto}
.gb-fblurb{margin:.5rem 0 0;max-width:32rem}.gb-fcol-title{margin:0 0 .75rem;font-weight:600;color:var(--gb-text);font-size:.85rem;text-transform:uppercase;letter-spacing:.06em}
.gb-fta-auto{--gb-fta:auto}.gb-fta-start .gb-footer-inner{justify-content:flex-start;text-align:start}.gb-fta-center .gb-footer-inner{justify-content:center;text-align:center}.gb-fta-end .gb-footer-inner{justify-content:flex-end;text-align:end}
.gb-ffs-small{font-size:.85rem}.gb-ffs-normal{font-size:1rem}.gb-ffs-large{font-size:1.1rem}
.gb-fls-plain a{text-decoration:none}.gb-fls-underline a{text-decoration:underline;text-underline-offset:.2em}.gb-fls-hover a{text-decoration:none}.gb-fls-hover a:hover{text-decoration:underline;text-underline-offset:.2em}
.gb-fcr-wide{--gb-fcr:2fr}.gb-fl-brand.gb-fcr-equal .gb-footer-inner:not(.gb-fbase),.gb-fl-columns.gb-fcr-equal .gb-footer-inner{grid-template-columns:1fr 1fr 1fr}.gb-fnobase .gb-fbase{border-top:0;padding-block-start:0}
.gb-fsocial{flex-wrap:wrap;gap:.5rem 1rem}.gb-fsl{display:inline-flex;align-items:center;gap:.45em;text-decoration:none}.gb-fsoc-title{margin-block:1rem .5rem}
.gb-fss-icons,.gb-fss-both{gap:.5rem}.gb-fsocial .gb-ico{width:1.25em;height:1.25em;vertical-align:middle}
.gb-fsz-small .gb-ico{width:1.05em;height:1.05em}.gb-fsz-normal .gb-ico{width:1.25em;height:1.25em}.gb-fsz-large .gb-ico{width:1.6em;height:1.6em}
.gb-fsh-plain .gb-fsl{padding:.25rem}.gb-fss-text.gb-fsh-plain .gb-fsl{padding:0}
.gb-fsh-circle .gb-fsl,.gb-fsh-square .gb-fsl{padding:.55rem;background:var(--gb-surface);border:1px solid var(--gb-line);color:var(--gb-text)}.gb-fsh-circle .gb-fsl{border-radius:50%}.gb-fsh-square .gb-fsl{border-radius:calc(var(--gb-radius)/1.5)}
.gb-fss-both.gb-fsh-circle .gb-fsl,.gb-fss-both.gb-fsh-square .gb-fsl{padding:.4rem .9rem;border-radius:2rem}.gb-fss-both.gb-fsh-square .gb-fsl{border-radius:calc(var(--gb-radius)/1.5)}
.gb-fsh-circle .gb-fsl:hover,.gb-fsh-square .gb-fsl:hover{background:var(--gb-brand);border-color:var(--gb-brand);color:var(--gb-on-brand)}
.gb-fsocial a:hover,.gb-footer ul a:hover,.gb-ftop:hover{color:var(--gb-text)}.gb-ftop{text-decoration:none}
@media(max-width:720px){.gb-fl-columns .gb-footer-inner,.gb-fl-brand .gb-footer-inner:not(.gb-fbase){grid-template-columns:1fr}.gb-fl-columns .gb-muted{justify-self:start}}`,
};
export { url };
